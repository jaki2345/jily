import { createRoot } from 'react-dom/client';
import { useEffect, useRef, useState } from 'react';
import { inv, on, useSettings, useAppearance } from '../api';
import { playSound } from '../sound';
import ChatView from '../pages/ChatView';
import { ErrorBoundary } from '../components/ui';
import type { Card } from '../../shared/types';
import '@fontsource-variable/vazirmatn';
import '../styles.css';

const mode = new URLSearchParams(location.search).get('mode');

function CardView() {
  const [s] = useSettings(); useAppearance(s);
  const [d, setD] = useState<{ card: Card; autoDismissSec: number; n: number } | null>(null);
  useEffect(() => on('card:show', (p: any) => setD({ ...p, n: Date.now() })), []);
  if (!d) return null;
  const { card } = d;
  return (<div className="card" key={d.n} role="alertdialog" aria-label={card.title}><h3>{card.title}</h3><p>{card.body}</p>
    <div className="bt">{card.actions.map((a, i) => <button key={a.id} className={i === 0 ? '' : 'ghost'} onClick={() => inv('card:action', card.id, a.id)}>{a.label}</button>)}</div>
    {s && <div className="hint">{s.shortcuts.cardAccept} = {card.actions[0]?.label} · {s.shortcuts.cardDismiss} = dismiss</div>}
    <div className="life" style={{ animationDuration: `${d.autoDismissSec}s` }} /></div>);
}

const HELP: [string, string][] = [['/task <title>', 'Add a task'], ['/remind 15m <text>', 'Reminder in 15 min (also 2h, 14:30)'], ['/recall <query>', 'Search your memory in chat'], ['/follow stay|cursor|window|roam', 'Jellyfish movement'], ['/chat', 'Open the floating chat'], ['/voice', 'Talk with Gemini Live'], ['/guest 30', 'Pause capture for 30 minutes'], ['/pause', 'Pause capture'], ['/resume', 'Resume capture'], ['/tasks', 'Open tasks'], ['/rewind', 'Open Rewind'], ['/settings', 'Open settings']];
function Palette() {
  const [s] = useSettings(); useAppearance(s);
  const [t, setT] = useState(''); const [i, setI] = useState(0); const [msg, setMsg] = useState(''); const [found, setFound] = useState<any[]>([]);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { const f = () => { setT(''); setMsg(''); setI(0); setFound([]); setTimeout(() => ref.current?.focus(), 30); }; window.addEventListener('palette-open', f); setTimeout(f, 50); return () => window.removeEventListener('palette-open', f); }, []);
  useEffect(() => { if (t.startsWith('/') || t.trim().length < 2) { setFound([]); return; } const h = setTimeout(() => void inv('search:all', t).then(setFound), 180); return () => clearTimeout(h); }, [t]);
  type Item = { c: string; d: string; run: () => void };
  const slash = t.startsWith('/');
  const items: Item[] = slash ? HELP.filter(([c]) => c.startsWith(t.split(' ')[0])).map(([c, d]) => ({ c, d, run: () => { setT(c.split('<')[0].split(' ')[0] + ' '); ref.current?.focus(); } }))
    : t.trim() ? [{ c: `Ask: ${t}`, d: 'Opens the floating chat and asks ContextJelly', run: () => void run() }, ...found.map((f) => ({ c: f.title.slice(0, 48), d: `${f.type} · ${f.sub}`, run: () => void inv('win:main', f.nav) }))]
    : HELP.slice(0, 5).map(([c, d]) => ({ c, d, run: () => { setT(c.split('<')[0].split(' ')[0] + ' '); ref.current?.focus(); } }));
  const run = async () => { if (!t.trim()) return; const r = await inv('palette:run', t); if (r) setMsg(r); };
  return (<div className="palette"><input ref={ref} value={t} placeholder="Ask anything, search your memory, or type / for commands" onChange={(e) => { setT(e.target.value); setI(0); }}
    onKeyDown={(e) => { if (e.key === 'Escape') void inv('palette:close'); else if (e.key === 'Enter') { if (!slash && items[i] && i > 0) items[i].run(); else void run(); } else if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(items.length - 1, x + 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)); } else if (e.key === 'Tab' && slash && items[i]) { e.preventDefault(); items[i].run(); } }} />
    <ul>{items.map((it, k) => <li key={k} className={k === i ? 'on' : ''} onClick={it.run}><code>{it.c}</code><span>{it.d}</span></li>)}</ul>{msg && <ul><li><span>{msg}</span></li></ul>}</div>);
}

function BarView() {
  const [s] = useSettings(); useAppearance(s); const [d, setD] = useState<any>(null); const [f, setF] = useState<any>(null);
  useEffect(() => { const g = () => void inv('bar:get').then((x) => { setD(x); setF(x.focus); }); g(); const t = setInterval(g, 5000); const off = on('focus:state', setF); return () => { clearInterval(t); off(); }; }, []);
  if (!d || !s) return null; const b = s.bar; const mm = (n: number) => `${Math.floor(n / 60)}h ${n % 60}m`;
  const sec = f?.on ? `${String(Math.floor(f.remainingSec / 60)).padStart(2, '0')}:${String(f.remainingSec % 60).padStart(2, '0')}` : '';
  return (<div className="nowbar">
    {b.showFocus && f?.on && <><span className="seg"><b>{f.phase === 'focus' ? 'Focus' : 'Break'}</b> {sec}</span><i className="sep" /></>}
    {b.showTask && <span className="seg" style={{ flex: 1 }}><small>Now</small> {d.task || 'No open task'}</span>}
    {b.showApp && d.app && <><i className="sep" /><span className="seg"><b>{d.app}</b></span></>}
    {b.showTime && <><i className="sep" /><span className="seg"><small>today</small> {mm(d.totalMinutes)}</span></>}
  </div>);
}
function Glow() {
  const [on_, setOn] = useState(0);
  useEffect(() => on('glow:fire', (o: any) => { if (o.sound) playSound(o.sound); if (o.glow) setOn(Date.now()); }), []);
  return <div key={on_} className={'glowfx' + (on_ ? ' on' : '')} />;
}

// Chat popup: opens next to the jellyfish with a springy scale-in from the jellyfish's side, closes the same way.
function ChatPopup() {
  const [s] = useSettings(); useAppearance(s);
  const [open, setOpen] = useState(false); const [closing, setClosing] = useState(false); const [vcmd, setVcmd] = useState(0); const [origin, setOrigin] = useState({ left: false, bottom: true });
  const [inbox, setInbox] = useState<{ prefill: string; autoSend: boolean } | null>(null);
  useEffect(() => {
    const offs = [
      on('chatpop:origin', setOrigin),
      on('chatpop:state', ({ open: o, voice }: any) => { if (o) { setClosing(false); setOpen(false); requestAnimationFrame(() => requestAnimationFrame(() => setOpen(true))); if (voice) setTimeout(() => setVcmd((x) => x + 1), 450); } else { setOpen(false); setClosing(true); setTimeout(() => void inv('chatpop:hidden'), 230); } }),
      on('nav:go', (n: any) => { if (n.prefill) setInbox({ prefill: n.prefill, autoSend: !!n.autoSend }); }),
    ];
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') void inv('chatpop:toggle'); }; window.addEventListener('keydown', key);
    return () => { offs.forEach((f) => f()); window.removeEventListener('keydown', key); };
  }, []);
  if (!s) return null;
  return (<div className="popwrap"><div className={'pop' + (open ? ' open' : '') + (closing ? ' closing' : '')} style={{ ['--ox' as any]: origin.left ? '100%' : '0%', ['--oy' as any]: origin.bottom ? '100%' : '0%' }}>
    <ChatView lang={s.appearance.language} compact inbox={inbox} clearInbox={() => setInbox(null)} voiceCmd={vcmd} onClose={() => inv('chatpop:toggle')} onExpand={() => inv('chatpop:expand')} showSources={s.chat.showSources} /></div></div>);
}
createRoot(document.getElementById('root')!).render(<ErrorBoundary label={mode || 'overlay'}>{mode === 'palette' ? <Palette /> : mode === 'glow' ? <Glow /> : mode === 'chat' ? <ChatPopup /> : mode === 'bar' ? <BarView /> : <CardView />}</ErrorBoundary>);
