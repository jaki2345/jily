import { getSettings } from './settings';
import { getSecret } from './secrets';
import { db, dayKey } from './db';
import { bus } from './bus';

export type Part = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
export interface Msg { role: 'system' | 'user' | 'assistant'; content: string | Part[] }
export type Purpose = 'understand' | 'chat' | 'report' | 'test' | 'suggest';

export class AIError extends Error {
  constructor(msg: string, public kind: 'rate' | 'auth' | 'nokey' | 'http' | 'timeout' | 'network' | 'aborted' = 'http', public status?: number, public retryAfter?: number) { super(msg); }
}

export const PROVIDER_BASES: Record<string, string> = {
  nvidia: 'https://integrate.api.nvidia.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai',
};

interface Resolved { id: string; base: string; model: string; key: string }

function resolve(which: 'primary' | 'fallback'): Resolved {
  const s = getSettings().ai;
  if (s.localOnly) return { id: 'ollama', base: s.ollamaUrl, model: s.localModel, key: '' };
  const id = which === 'primary' ? s.provider : s.fallbackProvider;
  const model = which === 'primary' ? s.model : s.fallbackModel || s.model;
  const base = id === 'ollama' ? s.ollamaUrl : id === 'custom' ? s.baseUrl : PROVIDER_BASES[id] || s.baseUrl;
  return { id, base: base.replace(/\/+$/, ''), model, key: getSecret(id) };
}

// ---- usage bookkeeping (shown in Settings > AI) ----
export function recordUsage(tokens: number) {
  const d = dayKey();
  db.prepare('INSERT INTO usage(day,calls,tokens) VALUES(?,1,?) ON CONFLICT(day) DO UPDATE SET calls=calls+1, tokens=tokens+?').run(d, tokens, tokens);
}
export function recordError(msg: string, rate: boolean) {
  const d = dayKey();
  db.prepare(`INSERT INTO usage(day,errors,rate_limits,last_error,last_error_ts) VALUES(?,1,?,?,?)
    ON CONFLICT(day) DO UPDATE SET errors=errors+1, rate_limits=rate_limits+?, last_error=?, last_error_ts=?`)
    .run(d, rate ? 1 : 0, msg, Date.now(), rate ? 1 : 0, msg, Date.now());
  if (rate) lastRateLimit = Date.now();
}
export function getUsage() {
  return db.prepare('SELECT * FROM usage WHERE day=?').get(dayKey()) || { day: dayKey(), calls: 0, tokens: 0, rate_limits: 0, errors: 0, last_error: null, last_error_ts: null };
}
let lastRateLimit = 0;
export const recentlyRateLimited = () => Date.now() - lastRateLimit < 10 * 60_000;

const stripThink = (t: string) => t.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^\s+/, '');

async function request(p: Resolved, o: CallOpts): Promise<string> {
  const s = getSettings().ai;
  if (p.id !== 'ollama' && !p.key) throw new AIError(`No API key set for provider "${p.id}". Add it in Settings > AI provider.`, 'nokey');
  if (!p.base) throw new AIError('No base URL configured for this provider.', 'http');
  if (!p.model) throw new AIError('No model name configured for this provider.', 'http');
  const stream = !!(o.stream && s.streaming);
  const body: any = {
    model: p.model, messages: o.messages, temperature: s.temperature,
    max_tokens: o.maxTokens ?? (o.purpose === 'understand' || o.purpose === 'test' ? s.maxTokens : s.chatMaxTokens), stream,
  };
  if (p.id === 'nvidia') body.reasoning_effort = o.purpose === 'understand' || o.purpose === 'test' ? s.reasoningEffort : s.chatReasoningEffort;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (p.key) headers.Authorization = `Bearer ${p.key}`;

  const ctrl = new AbortController(); let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, s.timeoutSec * 1000);
  o.signal?.addEventListener('abort', () => ctrl.abort());
  try {
    const res = await fetch(`${p.base}/chat/completions`, { method: 'POST', headers, body: JSON.stringify(body), signal: ctrl.signal });
    if (!res.ok) {
      const txt = (await res.text().catch(() => '')).slice(0, 400);
      if (res.status === 429) throw new AIError(`Rate limited by ${p.id} (429). ${txt}`, 'rate', 429, Number(res.headers.get('retry-after')) || 30);
      if (res.status === 401 || res.status === 403) throw new AIError(`Authentication failed for ${p.id} (${res.status}). Check the API key. ${txt}`, 'auth', res.status);
      throw new AIError(`${p.id} returned HTTP ${res.status}: ${txt}`, 'http', res.status);
    }
    if (!stream) {
      const j: any = await res.json();
      const c = j.choices?.[0]?.message?.content;
      const text = typeof c === 'string' ? c : Array.isArray(c) ? c.map((x: any) => x.text || '').join('') : '';
      recordUsage(j.usage?.total_tokens ?? Math.ceil((JSON.stringify(o.messages).length + text.length) / 4));
      return stripThink(text);
    }
    const reader = res.body!.getReader(); const dec = new TextDecoder();
    let buf = '', full = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') continue;
        try {
          const d = JSON.parse(data).choices?.[0]?.delta?.content;
          if (typeof d === 'string' && d) { full += d; o.onToken?.(d); }
        } catch { /* partial json line */ }
      }
    }
    recordUsage(Math.ceil((JSON.stringify(o.messages).length + full.length) / 4));
    return stripThink(full);
  } catch (e: any) {
    if (e instanceof AIError) throw e;
    if (e?.name === 'AbortError') throw new AIError(timedOut ? `Request timed out after ${s.timeoutSec}s.` : 'Request cancelled.', timedOut ? 'timeout' : 'aborted');
    throw new AIError(`Network error talking to ${p.id}: ${e?.message || e}`, 'network');
  } finally { clearTimeout(timer); }
}

export interface CallOpts { purpose: Purpose; messages: Msg[]; stream?: boolean; onToken?: (t: string) => void; signal?: AbortSignal; maxTokens?: number }

let busy = 0;
export async function complete(o: CallOpts): Promise<string> {
  bus.emit('ai-busy', ++busy > 0);
  try {
    try { return await request(resolve('primary'), o); }
    catch (e: any) {
      recordError(e.message, e.kind === 'rate');
      const s = getSettings().ai;
      if (s.fallbackEnabled && !s.localOnly && e.kind !== 'aborted') {
        bus.emit('notify', 'AI fallback', `Primary provider failed (${e.message.slice(0, 90)}). Switching to ${s.fallbackProvider}.`);
        try { return await request(resolve('fallback'), o); } catch (e2: any) { recordError(e2.message, e2.kind === 'rate'); throw e2; }
      }
      throw e;
    }
  } finally { bus.emit('ai-busy', --busy > 0); }
}

export async function embed(texts: string[], kind: 'passage' | 'query' = 'passage'): Promise<number[][]> {
  const s = getSettings().ai;
  const p = resolve('primary');
  const model = s.localOnly ? s.localEmbedModel : s.embedModel;
  if (p.id !== 'ollama' && !p.key) throw new AIError('No API key for embeddings.', 'nokey');
  const body: any = { model, input: texts, encoding_format: 'float' };
  if (p.id === 'nvidia') { body.input_type = kind; body.truncate = 'END'; }
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 60_000);
  try {
    const res = await fetch(`${p.base}/embeddings`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(p.key ? { Authorization: `Bearer ${p.key}` } : {}) }, body: JSON.stringify(body), signal: ctrl.signal });
    if (!res.ok) throw new AIError(`Embeddings HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`, res.status === 429 ? 'rate' : 'http', res.status);
    const j: any = await res.json();
    return (j.data as any[]).sort((a, b) => a.index - b.index).map((d) => d.embedding as number[]);
  } catch (e: any) {
    if (e instanceof AIError) throw e;
    throw new AIError(`Embeddings failed: ${e?.message || e}`, 'network');
  } finally { clearTimeout(t); }
}

export async function listModels(provider: string): Promise<string[]> {
  const s = getSettings().ai;
  const base = (provider === 'ollama' ? s.ollamaUrl : provider === 'custom' ? s.baseUrl : PROVIDER_BASES[provider] || '').replace(/\/+$/, '');
  const key = getSecret(provider);
  const res = await fetch(`${base}/models`, { headers: key ? { Authorization: `Bearer ${key}` } : {} });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const j: any = await res.json();
  return (j.data || j.models || []).map((m: any) => String(m.id || m.name).replace(/^models\//, '')).slice(0, 300);
}

export async function testConnection(which: 'primary' | 'fallback') {
  const t0 = Date.now();
  try {
    const out = await request(resolve(which), { purpose: 'test', messages: [{ role: 'user', content: 'Reply with the single word: OK' }], maxTokens: 20 });
    return { ok: true, ms: Date.now() - t0, text: out.slice(0, 80) };
  } catch (e: any) { recordError(e.message, e.kind === 'rate'); return { ok: false, ms: Date.now() - t0, error: e.message as string }; }
}
