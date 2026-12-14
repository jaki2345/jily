import { useEffect, useMemo, useState } from 'react';
import Markdown from 'react-markdown';
import { inv, useRefresh } from '../api';
import { tr } from '../i18n';
import { Empty, I } from '../components/ui';
import ShotViewer from '../components/ShotViewer';

const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hue = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 65% 55%)`; };
const hhmm = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function Timeline({ day }: { day: string }) {
  const [ev, setEv] = useState<any[]>([]); const [hover, setHover] = useState<any>(null); const [img, setImg] = useState<string | null>(null); const [big, setBig] = useState<number | null>(null); const [pin, setPin] = useState<any>(null);
  useEffect(() => { const [y, m, d] = day.split('-').map(Number); const a = new Date(y, m - 1, d).getTime(); void inv('events:list', a, a + 864e5 - 1).then(setEv); setHover(null); }, [day]);
  const [y, m, d] = day.split('-').map(Number); const a = new Date(y, m - 1, d).getTime();
  const segs = useMemo(() => ev.map((e, i) => { const end = Math.min((ev[i + 1]?.ts ?? e.ts + 180000), e.ts + 600000); return { e, l: ((e.ts - a) / 864e5) * 100, w: Math.max(0.25, ((end - e.ts) / 864e5) * 100) }; }), [ev, a]);
  const apps = [...new Set(ev.map((e) => e.app))].slice(0, 8);
  if (!ev.length) return null;
  return (<div><div className="tline" onMouseLeave={() => !pin && setHover(null)}>{segs.map(({ e, l, w }) => <i key={e.id} style={{ left: `${l}%`, width: `${w}%`, background: hue(e.app) }} onMouseEnter={() => { if (pin) return; setHover(e); setImg(null); if (e.hasShot) void inv('shot:thumb', e.id).then(setImg); }} onClick={() => { setPin(e); setHover(e); setImg(null); if (e.hasShot) void inv('shot:thumb', e.id).then(setImg); }} />)}</div>
    <div className="ticks">{['00', '04', '08', '12', '16', '20', '24'].map((t) => <span key={t}>{t}:00</span>)}</div>
    <div className="srcs">{apps.map((x) => <span key={x} className="src-chip" style={{ borderColor: hue(x) }}>{x}</span>)}</div>
    <div className="tipbox">{hover ? <div><b>{hhmm(hover.ts)}</b> · {hover.app} — {hover.activity || hover.title}{img && <img src={img} style={{ cursor: 'zoom-in' }} onClick={() => setBig(hover.id)} />}{pin && <div className="row"><button className="ghost sm" onClick={() => setBig(pin.id)}>View full</button><button className="ghost sm" onClick={() => inv('event:focus', pin.id)}>Go to app</button><button className="ghost sm" onClick={() => { setPin(null); setHover(null); }}>Unpin</button></div>}</div> : 'Hover the timeline to explore your day; click a segment to pin it.'}</div>{big !== null && <ShotViewer id={big} onClose={() => setBig(null)} />}</div>);
}

export default function Rewind({ lang, initialDay }: { lang: string; initialDay?: string }) {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [day, setDay] = useState(initialDay || key(new Date(Date.now() - 864e5)));
  const [mode, setMode] = useState<'day' | 'week' | 'month'>('day');
  const [tpl, setTpl] = useState('standard'); const [days, setDays] = useState<string[]>([]); const [rep, setRep] = useState<any>(null); const [range, setRange] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const tick = useRefresh('data:changed'); const mk = key(month).slice(0, 7);
  useEffect(() => { void inv('settings:get').then((x: any) => setTpl(x.rewind.template)); }, []);
  useEffect(() => { void inv('rewind:days', mk).then(setDays); }, [mk, tick]);
  useEffect(() => { void inv('rewind:get', day).then(setRep); setRange(null); }, [day, tick]);
  const first = (month.getDay() + 6) % 7, total = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)];
  const gen = async () => { setBusy(true); try { if (mode === 'day') { await inv('rewind:generate', day, tpl); setRep(await inv('rewind:get', day)); } else { const r = await inv('rewind:range', mode, day); setRange(r.md); } } finally { setBusy(false); } };
  const md = mode === 'day' ? rep?.md : range;
  return (<div className="rewind page">
    <aside className="cal"><div className="calhead"><button className="ghost sm" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><I.prev size={14} /></button><b>{month.toLocaleDateString(lang === 'fa' ? 'fa-IR' : 'en-US', { month: 'long', year: 'numeric' })}</b><button className="ghost sm" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><I.next size={14} /></button></div>
      <div className="grid7">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((w, i) => <span key={i} className="dow">{w}</span>)}{cells.map((c, i) => { if (!c) return <span key={i} />; const k = `${mk}-${String(c).padStart(2, '0')}`; return <button key={i} className={'day' + (days.includes(k) ? ' has' : '') + (k === day ? ' sel' : '')} onClick={() => setDay(k)}>{c}</button>; })}</div></aside>
    <section className="report">
      <div className="row"><h2>{day}</h2><div className="tabs">{(['day', 'week', 'month'] as const).map((m) => <button key={m} className={mode === m ? 'on' : ''} onClick={() => { setMode(m); setRange(null); }}>{m === 'day' ? (lang === 'fa' ? 'روز' : 'Day') : m === 'week' ? (lang === 'fa' ? 'هفته' : 'Week') : (lang === 'fa' ? 'ماه' : 'Month')}</button>)}</div><span className="grow" />
        {mode === 'day' && <select value={tpl} onChange={(e) => setTpl(e.target.value)} title="Report template">{[['standard', 'Standard'], ['manager', 'For my manager'], ['standup', 'Stand-up'], ['meeting', 'Meeting notes'], ['timesheet', 'Timesheet'], ['custom', 'My template']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}<button onClick={gen} disabled={busy}>{busy ? '…' : md ? tr(lang, 'regenerate') : tr(lang, 'generate')}</button>{mode === 'day' && rep?.md && <button className="ghost" onClick={() => inv('rewind:export', day)}>{tr(lang, 'export')}</button>}</div>
      {mode === 'day' && <Timeline day={day} />}
      {mode === 'day' && rep?.timeline?.length > 0 && <div className="bars">{rep.timeline.slice(0, 8).map((a: any) => <div key={a.app} className="bar"><span>{a.app}</span><i style={{ width: `${Math.max(4, (a.minutes / rep.timeline[0].minutes) * 100)}%`, background: hue(a.app) }} /><em>{a.minutes} min</em></div>)}</div>}
      {md ? <div className="md"><Markdown>{md}</Markdown></div> : <Empty icon={I.rewind} title={tr(lang, 'noReport')} hint={rep && rep.count > 0 ? `${rep.count} records captured. Press Generate.` : 'Nothing was captured on this day.'} />}
    </section></div>);
}
