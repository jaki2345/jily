import { useCallback, useEffect, useRef, useState } from 'react';
import { inv } from '../api';

export type VoiceState = 'off' | 'connecting' | 'listening' | 'speaking' | 'error';
const WS = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';

const TOOLS = [{ functionDeclarations: [
  { name: 'recall_activity', description: "Look up what the user was doing on their computer (screen activity memory). Use for any question about past activity, e.g. 'what was I doing at 11:00'.", parameters: { type: 'OBJECT', properties: { query: { type: 'STRING', description: 'the user question, including any time reference' } }, required: ['query'] } },
  { name: 'list_tasks', description: "List the user's open tasks.", parameters: { type: 'OBJECT', properties: {} } },
  { name: 'add_task', description: 'Add a task to the to-do list.', parameters: { type: 'OBJECT', properties: { title: { type: 'STRING' } }, required: ['title'] } },
  { name: 'set_reminder', description: 'Set a reminder in N minutes.', parameters: { type: 'OBJECT', properties: { minutes: { type: 'NUMBER' }, text: { type: 'STRING' } }, required: ['minutes', 'text'] } },
] }];

const b64 = (u8: Uint8Array) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };

/** Real Gemini Live voice session over WebSocket: mic -> 16 kHz PCM up, 24 kHz PCM down, with tool calls into the local memory. */
export function useGeminiLive(onText: (role: 'user' | 'model', text: string) => void, onTurn: () => void) {
  const [state, setState] = useState<VoiceState>('off');
  const [err, setErr] = useState('');
  const ref = useRef<{ ws?: WebSocket; mic?: MediaStream; ctx?: AudioContext; out?: AudioContext; proc?: ScriptProcessorNode; next: number; srcs: AudioBufferSourceNode[]; idle?: number; model?: string }>({ next: 0, srcs: [] });
  const cb = useRef({ onText, onTurn }); cb.current = { onText, onTurn };

  const cleanup = useCallback(() => {
    const r = ref.current; window.clearTimeout(r.idle);
    r.proc?.disconnect(); r.mic?.getTracks().forEach((t) => t.stop()); void r.ctx?.close().catch(() => undefined); void r.out?.close().catch(() => undefined);
    r.srcs.forEach((s) => { try { s.stop(); } catch { /* ended */ } }); r.srcs = [];
    try { r.ws?.close(); } catch { /* closed */ }
    ref.current = { next: 0, srcs: [] }; void inv('voice:mood', null);
  }, []);
  const stop = useCallback(() => { cleanup(); setState('off'); }, [cleanup]);
  useEffect(() => cleanup, [cleanup]);

  const connect = (key: string, model: string, setup: any): Promise<WebSocket> => new Promise((resolve, reject) => {
    const ws = new WebSocket(`${WS}?key=${encodeURIComponent(key)}`);
    let ready = false;
    const t = window.setTimeout(() => { if (!ready) { try { ws.close(); } catch { /* */ } reject(new Error('Connection timed out')); } }, 12000);
    ws.onopen = () => ws.send(JSON.stringify({ setup: { model: `models/${model}`, ...setup } }));
    ws.onmessage = async (ev) => {
      const txt = typeof ev.data === 'string' ? ev.data : await (ev.data as Blob).text();
      let m: any; try { m = JSON.parse(txt); } catch { return; }
      if (!ready && m.setupComplete) { ready = true; window.clearTimeout(t); resolve(ws); return; }
      if (ready) void handle(m);
    };
    ws.onerror = () => { if (!ready) { window.clearTimeout(t); reject(new Error('WebSocket error')); } };
    ws.onclose = (e) => { if (!ready) { window.clearTimeout(t); reject(new Error(e.reason || `Closed (${e.code})`)); } else { cleanup(); setState('off'); } };
  });

  const play = (b: string) => {
    const r = ref.current; if (!r.out) return;
    const i16 = new Int16Array(unb64(b).buffer); const f = new Float32Array(i16.length); for (let i = 0; i < i16.length; i++) f[i] = i16[i] / 32768;
    const buf = r.out.createBuffer(1, f.length, 24000); buf.copyToChannel(f, 0);
    const src = r.out.createBufferSource(); src.buffer = buf; src.connect(r.out.destination);
    r.next = Math.max(r.next, r.out.currentTime + 0.03); src.start(r.next); r.next += buf.duration; r.srcs.push(src);
    src.onended = () => { r.srcs = r.srcs.filter((x) => x !== src); if (!r.srcs.length) { setState((s) => (s === 'speaking' ? 'listening' : s)); void inv('voice:mood', 'listening'); } };
  };

  const handle = async (m: any) => {
    const r = ref.current; const sc = m.serverContent;
    if (sc) {
      if (sc.interrupted) { r.srcs.forEach((s) => { try { s.stop(); } catch { /* */ } }); r.srcs = []; r.next = 0; }
      for (const p of sc.modelTurn?.parts || []) if (p.inlineData?.data) { setState('speaking'); void inv('voice:mood', 'speaking'); play(p.inlineData.data); }
      if (sc.inputTranscription?.text) cb.current.onText('user', sc.inputTranscription.text);
      if (sc.outputTranscription?.text) cb.current.onText('model', sc.outputTranscription.text);
      if (sc.turnComplete) cb.current.onTurn();
    }
    if (m.toolCall?.functionCalls) {
      const responses = [];
      for (const fc of m.toolCall.functionCalls) responses.push({ id: fc.id, name: fc.name, response: await inv('voice:tool', fc.name, fc.args || {}) });
      r.ws?.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
    }
  };

  const start = useCallback(async (autoCloseSec = 120) => {
    if (state !== 'off' && state !== 'error') return;
    setErr(''); setState('connecting');
    try {
      const cfg = await inv('voice:config');
      if (!cfg.key) throw new Error('No Gemini API key. Add it in Settings → Voice.');
      const setup: any = {
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: cfg.voiceName } }, ...(cfg.languageCode ? { languageCode: cfg.languageCode } : {}) } },
        systemInstruction: { parts: [{ text: cfg.system }] }, inputAudioTranscription: {}, outputAudioTranscription: {}, ...(cfg.tools ? { tools: TOOLS } : {}),
      };
      let ws: WebSocket | null = null; let lastErr: any;
      for (const model of [cfg.model, cfg.fallbackModel].filter((x, i, a) => x && a.indexOf(x) === i)) {
        try { ws = await connect(cfg.key, model, setup); ref.current.model = model; break; } catch (e) { lastErr = e; }
      }
      if (!ws) throw lastErr || new Error('Could not connect');
      ref.current.ws = ws;
      const mic = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const ctx = new AudioContext(); const out = new AudioContext({ sampleRate: 24000 });
      const src = ctx.createMediaStreamSource(mic); const proc = ctx.createScriptProcessor(2048, 1, 1); const ratio = ctx.sampleRate / 16000;
      proc.onaudioprocess = (e) => {
        if (ws!.readyState !== WebSocket.OPEN) return;
        const inp = e.inputBuffer.getChannelData(0); const n = Math.floor(inp.length / ratio); const o = new Int16Array(n);
        for (let i = 0; i < n; i++) { const v = Math.max(-1, Math.min(1, inp[Math.floor(i * ratio)])); o[i] = v < 0 ? v * 0x8000 : v * 0x7fff; }
        ws!.send(JSON.stringify({ realtimeInput: { audio: { data: b64(new Uint8Array(o.buffer)), mimeType: 'audio/pcm;rate=16000' } } }));
      };
      src.connect(proc); proc.connect(ctx.destination);
      Object.assign(ref.current, { mic, ctx, out, proc });
      void inv('voice:session'); void inv('voice:mood', 'listening'); setState('listening');
      const arm = () => { window.clearTimeout(ref.current.idle); ref.current.idle = window.setTimeout(stop, autoCloseSec * 1000); };
      arm(); ws.addEventListener('message', arm);
    } catch (e: any) { cleanup(); setErr(String(e?.message || e)); setState('error'); }
  }, [state, cleanup, stop]);

  return { state, err, start, stop, model: ref.current.model };
}
