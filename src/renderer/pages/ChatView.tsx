import { useEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import { inv, on } from '../api';
import { tr } from '../i18n';
import { I, Empty } from '../components/ui';
import { useGeminiLive } from '../voice/useGeminiLive';
import ShotViewer from '../components/ShotViewer';
import { friendly } from '../friendly';

interface Msg { id?: number; role: string; content: string; meta?: string | null; live?: boolean }
const hhmm = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function Sources({ ids }: { ids: number[] }) {
  const [rows, setRows] = useState<any[] | null>(null); const [open, setOpen] = useState<number | null>(null); const [img, setImg] = useState<string | null>(null); const [big, setBig] = useState<number | null>(null);
  useEffect(() => { void inv('events:ids', ids).then(setRows); }, [ids.join(',')]); // eslint-disable-line
  if (!rows?.length) return null;
  const sel = rows.find((r) => r.id === open);
  return (<div><div className="srcs">{rows.slice(-6).map((r) => <button key={r.id} className="src-chip" onClick={() => { setOpen(open === r.id ? null : r.id); setImg(null); if (r.hasShot) void inv('shot:thumb', r.id).then(setImg); }}>{hhmm(r.ts)} · {r.app}</button>)}</div>
    {sel && <div className="srcdetail"><b>{sel.app}</b> · {new Date(sel.ts).toLocaleString()}<div>{sel.summary || sel.activity || sel.title}</div>{img && <img src={img} style={{ cursor: 'zoom-in' }} onClick={() => setBig(sel.id)} />}{sel.hasShot ? <div className="row"><button className="ghost sm" onClick={() => setBig(sel.id)}>View full</button><button className="ghost sm" onClick={() => inv('event:focus', sel.id)}>Go to app</button></div> : null}</div>}{big !== null && <ShotViewer id={big} onClose={() => setBig(null)} />}</div>);
}

export default function ChatView({ lang, compact, inbox, clearInbox, voiceCmd, onClose, onExpand, showSources = true }: { lang: string; compact?: boolean; inbox: { prefill: string; autoSend: boolean } | null; clearInbox: () => void; voiceCmd?: number; onClose?: () => void; onExpand?: () => void; showSources?: boolean }) {
  const [msgs, setMsgs] = useState<Msg[]>([]); const [live, setLive] = useState<Msg[]>([]);
  const [streams, setStreams] = useState<Record<string, string>>({}); const [errs, setErrs] = useState<string[]>([]);
  const [text, setText] = useState(''); const [agent, setAgent] = useState(false); const [hasKey, setHasKey] = useState(true); const [tool, setTool] = useState(''); const [copied, setCopied] = useState<number | null>(null);
  const end = useRef<HTMLDivElement>(null); const busy = Object.keys(streams).length > 0;

  const voice = useGeminiLive((role, t) => setLive((l) => { const last = l[l.length - 1]; return last && last.role === (role === 'user' ? 'user' : 'assistant') && !last.content.endsWith('\u0000') ? [...l.slice(0, -1), { ...last, content: last.content + t }] : [...l, { role: role === 'user' ? 'user' : 'assistant', content: t, live: true }]; }),
    () => setLive((l) => l.map((m) => (m.content.endsWith('\u0000') ? m : { ...m, content: m.content + '\u0000' }))));
  const voiceOn = voice.state === 'listening' || voice.state === 'speaking' || voice.state === 'connecting';
  const toggleVoice = () => (voiceOn ? voice.stop() : void voice.start(120));
  useEffect(() => { if (voiceCmd) toggleVoice(); }, [voiceCmd]); // eslint-disable-line
  useEffect(() => on('voice:toggle', toggleVoice), [voiceOn]); // eslint-disable-line

  const load = () => inv('chat:history').then(setMsgs);
  useEffect(() => {
    void load();
    inv('settings:get').then((s: any) => inv('secret:has', s.ai.provider).then((r: any) => setHasKey(r.has || s.ai.provider === 'ollama' || s.ai.localOnly)));
    const offs = [
      on('chat:token', ({ mid, token }) => setStreams((s) => ({ ...s, [mid]: (s[mid] || '') + token }))),
      on('chat:tool', ({ name }) => setTool(name)),
      on('chat:done', ({ mid }) => { setStreams((s) => { const n = { ...s }; delete n[mid]; return n; }); setTool(''); void load(); }),
      on('chat:error', ({ mid, error }) => { setStreams((s) => { const n = { ...s }; delete n[mid]; return n; }); setErrs((e) => [...e, error]); setTool(''); void load(); }),
    ];
    return () => offs.forEach((f) => f());
  }, []);
  useEffect(() => { if (msgs.length || live.length || busy) end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs, streams, live]); // eslint-disable-line

  const send = async (t: string) => {
    if (!t.trim()) return; setText(''); setErrs([]);
    setMsgs((m) => [...m, { role: 'user', content: t }]); setStreams((s) => ({ ...s, pending: '' }));
    const mid = await inv('chat:send', t, agent);
    setStreams((s) => { const n = { ...s }; const p = n.pending ?? ''; delete n.pending; if (!(mid in n)) n[mid] = p; return n; });
  };
  useEffect(() => { if (inbox) { if (inbox.autoSend) void send(inbox.prefill); else setText(inbox.prefill); clearInbox(); } }, [inbox]); // eslint-disable-line
  const copy = (m: Msg, i: number) => { void navigator.clipboard.writeText(m.content); setCopied(i); setTimeout(() => setCopied(null), 1200); };
  const all: Msg[] = [...msgs, ...live];
  const stateLabel = voice.state === 'connecting' ? 'Connecting to Gemini Live…' : voice.state === 'speaking' ? 'Speaking…' : voice.state === 'listening' ? 'Listening — just talk' : '';

  return (<div className="chatv">
    <div className="chead"><div className="avatar"><I.spark size={18} /></div><div><div className="ttl">ContextJelly</div><small>{voiceOn ? stateLabel : busy ? 'Thinking…' : 'Remembers what you worked on'}</small></div><span className="grow" />
      <button className={'icon ghost micbtn' + (voiceOn ? ' on' : '')} title="Gemini Live voice" onClick={toggleVoice}><I.mic size={16} /></button>
      {onExpand && <button className="icon ghost" title="Open in main window" onClick={onExpand}><I.expand size={16} /></button>}
      {!compact && <button className="icon ghost" title={tr(lang, 'clear')} onClick={async () => { await inv('chat:clear'); setMsgs([]); setLive([]); }}><I.trash size={16} /></button>}
      {onClose && <button className="icon ghost" title="Close" onClick={onClose}><I.close size={16} /></button>}</div>
    {!hasKey && <div className="warnbox">{tr(lang, 'noKey')}</div>}
    <div className="msgs">
      {!all.length && !busy && <Empty icon={I.chat} title={tr(lang, 'emptyChat')} hint={lang === 'fa' ? 'فقط چیزی را می‌دانم که روی همین کامپیوتر ثبت شده. هیچ‌چیز جز به ارائه‌دهنده‌ی هوش مصنوعیِ انتخابی تو فرستاده نمی‌شود.' : 'I only know what was captured on this PC. Nothing is sent anywhere except to the AI provider you chose.'}>
        <div className="suggest">{(lang === 'fa' ? ['ساعت ۱۱ چه‌کار می‌کردم؟', 'امروز روی چی کار کردم؟', 'یک ساعت اخیرم را خلاصه کن', 'کار نیمه‌تمامی دارم؟'] : ['What was I doing at 11:00?', 'What did I work on today?', 'Summarize my last hour', 'Anything I forgot to finish?']).map((q, i) => <button key={q} className="ghost" style={{ animationDelay: `${i * 70}ms` }} onClick={() => send(q)}>{q}</button>)}</div></Empty>}
      {all.map((m, i) => { const meta = m.meta ? JSON.parse(m.meta) : null; return (
        <div key={m.id ?? 'l' + i} className={'msg ' + m.role}>
          {m.live && <small className="muted"><I.mic size={11} /> voice</small>}
          <Markdown>{m.content.replace(/\u0000/g, '')}</Markdown>
          {showSources && meta?.sources?.length > 0 && <Sources ids={meta.sources} />}
          {m.role === 'assistant' && <span className="tools"><button className="ghost sm" onClick={() => copy(m, i)}>{copied === i ? <I.check size={12} /> : <I.copy size={12} />}</button></span>}
        </div>); })}
      {Object.entries(streams).map(([k, v]) => <div key={k} className="msg assistant">{v ? <Markdown>{v}</Markdown> : <span className="typing"><i /><i /><i /></span>}{tool && <small className="muted"> {tool}…</small>}</div>)}
      {errs.map((e, i) => <div key={i} className="msg error"><b>Request failed.</b> {friendly(e)}<br /><small>Tip: enable a fallback provider in Settings → AI to switch automatically.</small></div>)}
      {voice.err && <div className="msg error"><b>Voice:</b> {voice.err}</div>}
      <div ref={end} />
    </div>
    {voiceOn && <div className="live"><span className="wave"><i /><i /><i /><i /></span><span>{stateLabel}</span><span className="grow" /><button className="sm danger" onClick={voice.stop}>End</button></div>}
    <div className="composer"><div className="cbox">
      <textarea rows={1} value={text} placeholder={compact ? tr(lang, 'askShort') : tr(lang, 'ask')} onChange={(e) => { setText(e.target.value); e.target.style.height = 'auto'; e.target.style.height = Math.min(140, e.target.scrollHeight) + 'px'; }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(text); } }} />
      {busy ? <button className="icon danger" onClick={() => inv('chat:stop')}><I.stop size={15} /></button> : <button className="icon" onClick={() => send(text)} disabled={!text.trim()}><I.send size={15} /></button>}</div>
      {!compact && <div className="cfoot"><label className="chk"><input type="checkbox" checked={agent} onChange={(e) => setAgent(e.target.checked)} /> {tr(lang, 'agent')}</label></div>}</div>
  </div>);
}
