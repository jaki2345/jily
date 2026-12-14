import { db, fmtDT } from './db';
import { embed } from './ai';
import { getSettings } from './settings';
import { parseTimeQuery } from '../shared/timeparse';
import { hourlyContext, longTermContext } from './extras';

const STOP = new Set('the a an and or of to in on at for with was were what did do i me my you is are it this that about when where how which who from have has had been'.split(' '));

export const formatEvent = (r: any) => `[${fmtDT(r.ts)}] ${r.app || '?'} — ${r.title || ''}: ${r.summary || r.activity || '(not analyzed yet)'}${r.ocr ? ` | on-screen text: ${String(r.ocr).slice(0, 140)}` : ''}`;
export function snippet(text: string, q: string, n = 90) { const t = (text || '').replace(/\s+/g, ' '); const w = q.toLowerCase().split(/\s+/).find((x) => x.length > 2 && t.toLowerCase().includes(x)); if (!w) return ''; const i = t.toLowerCase().indexOf(w); return (i > 20 ? '…' : '') + t.slice(Math.max(0, i - 20), i + n); }

// ---- embeddings (stored in SQLite, cosine similarity in JS: no native vector DB needed) ----
const toBlob = (v: number[]) => Buffer.from(new Float32Array(v).buffer);
const fromBlob = (b: Buffer) => new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
function cosine(a: Float32Array, b: Float32Array) {
  let d = 0, x = 0, y = 0; const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; }
  return d / (Math.sqrt(x * y) || 1);
}
let embBusy = false; let vecCache: { uid: number; v: Float32Array }[] | null = null;
function loadVecs() { if (!vecCache) vecCache = (db.prepare('SELECT uid, vec FROM embeddings ORDER BY uid DESC LIMIT 12000').all() as any[]).map((r) => ({ uid: r.uid, v: new Float32Array(fromBlob(r.vec)) })); return vecCache; }
export async function embedPending(limit = 16) {
  const s = getSettings().ai;
  if (!s.embeddingsEnabled || embBusy) return;
  embBusy = true;
  try {
    const rows = db.prepare("SELECT u.id, u.app, u.title, u.activity, u.summary FROM understandings u LEFT JOIN embeddings e ON e.uid=u.id WHERE u.status='done' AND e.uid IS NULL ORDER BY u.ts DESC LIMIT ?").all(limit) as any[];
    if (!rows.length) return;
    const vecs = await embed(rows.map((r) => `${r.app} | ${r.title} | ${r.activity}. ${r.summary}`.slice(0, 1500)), 'passage');
    const model = s.localOnly ? s.localEmbedModel : s.embedModel;
    const ins = db.prepare('INSERT OR REPLACE INTO embeddings(uid,model,vec) VALUES(?,?,?)');
    db.transaction(() => rows.forEach((r, i) => vecs[i] && ins.run(r.id, model, toBlob(vecs[i]))))(); vecCache = null;
  } catch { /* retried on next tick; keyword recall still works */ }
  finally { embBusy = false; }
}
export async function semanticSearch(q: string, k = 8): Promise<any[]> {
  if (!getSettings().ai.embeddingsEnabled) return [];
  const [qv] = await embed([q], 'query');
  const qa = new Float32Array(qv);
  const top = loadVecs().map((r) => ({ uid: r.uid, s: cosine(qa, r.v) })).sort((a, b) => b.s - a.s).slice(0, k).filter((x) => x.s > 0.2);
  return top.map((t) => db.prepare('SELECT * FROM understandings WHERE id=?').get(t.uid)).filter(Boolean);
}
export function keywordSearch(q: string, k = 12): any[] {
  const terms = q.toLowerCase().split(/[^\p{L}\p{N}.]+/u).filter((t) => t.length >= 3 && !STOP.has(t)).slice(0, 8);
  if (!terms.length) return [];
  const where = terms.map(() => '(LOWER(summary) LIKE ? OR LOWER(title) LIKE ? OR LOWER(app) LIKE ? OR LOWER(activity) LIKE ? OR LOWER(tags) LIKE ? OR LOWER(ocr) LIKE ?)').join(' OR ');
  const args = terms.flatMap((t) => Array(6).fill(`%${t}%`));
  const rows = db.prepare(`SELECT * FROM understandings WHERE ${where} ORDER BY ts DESC LIMIT 80`).all(...args) as any[];
  const score = (r: any) => terms.filter((t) => `${r.summary} ${r.title} ${r.app} ${r.activity} ${r.tags} ${r.ocr || ''}`.toLowerCase().includes(t)).length;
  return rows.sort((a, b) => score(b) - score(a) || b.ts - a.ts).slice(0, k);
}

export async function buildContext(q: string): Promise<{ text: string; used: number[] }> {
  const tw = parseTimeQuery(q);
  const map = new Map<number, any>();
  const longRange = !!tw && tw.to - tw.from > 3 * 864e5;
  if (tw && !longRange) for (const r of db.prepare('SELECT * FROM understandings WHERE ts BETWEEN ? AND ? ORDER BY ts LIMIT 80').all(tw.from, tw.to) as any[]) map.set(r.id, r);
  let sem: any[] = [];
  try { sem = await semanticSearch(q, 8); } catch { /* offline or no embeddings: keyword fallback */ }
  for (const r of [...sem, ...keywordSearch(q, 10)]) map.set(r.id, r);
  if (!tw) for (const r of db.prepare('SELECT * FROM understandings WHERE ts > ? ORDER BY ts DESC LIMIT 12').all(Date.now() - 3 * 3600_000) as any[]) map.set(r.id, r);
  const rows = [...map.values()].sort((a, b) => a.ts - b.ts).slice(-60);
  const tasks = db.prepare("SELECT title FROM tasks WHERE status='open' ORDER BY created DESC LIMIT 10").all() as any[];
  const text = [
    `Current local time: ${new Date().toString()}`,
    tw ? `The question refers to the time range ${fmtDT(tw.from)} to ${fmtDT(tw.to)}.` : '',
    longTermContext(q, longRange ? tw : null).join('\n') ? 'LONG-TERM SUMMARIES:\n' + longTermContext(q, longRange ? tw : null).join('\n') : '',
    !tw ? (hourlyContext(q).length ? 'HOURLY SUMMARIES (older memory):\n' + hourlyContext(q).join('\n') : '') : '',
    rows.length ? 'ACTIVITY CONTEXT:\n' + rows.map(formatEvent).join('\n') : 'ACTIVITY CONTEXT: (no matching records)',
    tasks.length ? 'OPEN TASKS: ' + tasks.map((t) => t.title).join('; ') : '',
  ].filter(Boolean).join('\n\n');
  return { text, used: rows.map((r) => r.id) };
}
