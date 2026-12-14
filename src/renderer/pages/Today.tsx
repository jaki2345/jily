import { useEffect, useState } from 'react';
import { inv, on, useRefresh } from '../api';
import { I, Skeleton, Empty, CountUp } from '../components/ui';

const hhmm = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
export default function Today({ lang, go }: { lang: string; go: (r: string) => void }) {
  const tick = useRefresh('data:changed');
  const [d, setD] = useState<any>(null); const [ach, setAch] = useState<any>(null); const [sum, setSum] = useState<string>(''); const [sumErr, setSumErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { void inv('dash:get').then(setD); void inv('achv:get').then(setAch); }, [tick]);
  useEffect(() => { const t = setInterval(() => void inv('dash:get').then(setD), 30000); return () => clearInterval(t); }, []);
  const summarize = async (force = false) => { setBusy(true); setSumErr(''); const r = await inv('dash:summary', force); setBusy(false); r.ok ? setSum(r.text) : setSumErr(r.error); };
  const [f, setF] = useState<any>(null);
  useEffect(() => { void inv('focus:get').then(setF); return on('focus:state', setF); }, []);
  const hr = new Date().getHours(); const fa = lang === 'fa';
  const greet = fa ? (hr < 12 ? 'صبح بخیر' : hr < 18 ? 'سلام' : 'عصر بخیر') : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  if (!d) return <div className="today"><Skeleton h={34} w={260} /><div className="grid">{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={90} r={12} />)}</div></div>;
  const max = d.apps[0]?.minutes || 1;
  return (<div className="today page">
    <h1>{greet}</h1><div className="muted">{new Date().toLocaleDateString(fa ? 'fa-IR' : 'en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</div>
    <div className="grid">
      <div className="stat"><b>{Math.floor(d.minutes / 60)}h {d.minutes % 60}m</b><span>{fa ? 'زمان ثبت‌شده امروز' : 'Tracked today'}</span></div>
      <div className="stat"><b><CountUp value={d.eventCount} /></b><span>{fa ? 'لحظه‌ی به‌خاطر‌سپرده' : 'Moments remembered'}</span></div>
      <div className="stat" style={{ cursor: 'pointer' }} onClick={() => go('tasks')}><b><CountUp value={d.open} /></b><span>{fa ? `کار باز · ${d.done} انجام‌شده` : `Open tasks · ${d.done} done today`}</span></div>
      <div className="stat"><b>Lv <CountUp value={d.growth.level} /></b><span>{d.growth.points} / {d.growth.nextAt} XP</span><div className="lvl"><i style={{ width: `${Math.min(100, (d.growth.points / d.growth.nextAt) * 100)}%` }} /></div></div>
    </div>
    {d.eventCount === 0 && d.open === 0 && <div className="card-box"><div className="row"><div><h3>{fa ? 'اولین بار است؟' : 'New here?'}</h3><small className="muted">{fa ? 'با داده‌ی نمونه همه‌ی قابلیت‌ها را همین حالا ببین. هر وقت خواستی با یک کلیک پاک می‌شود.' : 'Load sample data to see every feature right away. Remove it with one click any time.'}</small></div><span className="grow" /><button onClick={async () => { await inv('demo:load'); void inv('dash:get').then(setD); }}>{fa ? 'بارگذاری نمونه' : 'Load sample data'}</button></div></div>}
    {d.resume && <div className="card-box"><div className="row"><h3>{fa ? 'ادامه‌ی کار' : 'Pick up where you left off'}</h3><span className="grow" /><button className="ghost sm" onClick={() => { void inv('win:main', { route: 'chat', prefill: d.resume.prompt, autoSend: true }); }}>{fa ? 'بپرس' : 'Ask me'}</button></div><div className="aibox">{d.resume.text}</div></div>}
    {f && <div className="card-box"><div className="row"><h3>{fa ? 'حالت تمرکز' : 'Focus mode'}</h3><span className="muted">{f.doneToday} {fa ? 'دور امروز' : 'rounds today'}</span><span className="grow" />
      {f.on ? <><b style={{ fontVariantNumeric: 'tabular-nums', fontSize: '1.3rem' }}>{String(Math.floor(f.remainingSec / 60)).padStart(2, '0')}:{String(f.remainingSec % 60).padStart(2, '0')}</b><small className="muted">{f.phase}</small><button className="danger sm" onClick={() => inv('focus:stop')}>{fa ? 'پایان' : 'Stop'}</button></> : <button onClick={() => inv('focus:start')}><I.play size={14} />{fa ? 'شروع تمرکز' : 'Start focus'}</button>}</div>
      <small className="muted">{fa ? 'کارت‌ها ساکت می‌شوند و عروس دریایی آرام می‌گیرد. دستور سریع: /focus 25' : 'Cards go quiet and the jellyfish calms down. Quick command: /focus 25'}</small></div>}
    <div className="card-box"><div className="row"><h3>{fa ? 'روز تو تا الان' : 'Your day so far'}</h3><span className="grow" /><button className="ghost sm" disabled={busy} onClick={() => summarize(true)}><I.wand size={13} />{sum ? (fa ? 'تازه‌سازی' : 'Refresh') : (fa ? 'خلاصه کن' : 'Summarize')}</button></div>
      {busy ? <><Skeleton h={12} /><br /><Skeleton h={12} w="80%" /></> : sum ? <div className="aibox">{sum}</div> : <small className="muted">{sumErr || (fa ? 'برای یک خلاصه‌ی هوشمند از امروز دکمه را بزن.' : 'Press Summarize for an AI recap of today.')}</small>}</div>
    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(340px,1fr))' }}>
      <div className="card-box"><h3>{fa ? 'برنامه‌ها' : 'Time by app'}</h3>{!d.apps.length ? <Empty icon={I.activity} title={fa ? 'هنوز چیزی ثبت نشده' : 'Nothing captured yet'} hint={fa ? 'کمی کار کن؛ عروس دریایی یادداشت می‌کند.' : 'Work for a few minutes and the jellyfish will start taking notes.'} /> : <div className="bars">{d.apps.map((a: any) => <div key={a.app} className="bar"><span>{a.app}</span><i style={{ width: `${Math.max(4, (a.minutes / max) * 100)}%` }} /><em>{a.minutes} min</em></div>)}</div>}
        {d.projects.length > 0 && <><h4>{fa ? 'پروژه‌ها' : 'Projects today'}</h4><div className="srcs">{d.projects.map((p: any) => <span key={p.project} className="src-chip">{p.project}</span>)}</div></>}</div>
      <div className="card-box"><h3>{fa ? 'آخرین رویدادها' : 'Latest moments'}</h3>{!d.recent.length && <small className="muted">—</small>}{d.recent.map((e: any) => <div key={e.id} className="evt"><time>{hhmm(e.ts)}</time><div><b>{e.app}</b> {e.activity || e.title}</div></div>)}</div>
    </div>
    {ach && <div className="card-box"><h3>{fa ? 'دستاوردها' : 'Achievements'}</h3><div className="badges" style={{ marginTop: 10 }}>{ach.badges.map((b: any) => <div key={b.id} className={'badge' + (b.unlocked ? ' on' : '')}><b>{b.title}</b><small>{b.desc}</small><small>{b.value}/{b.goal}</small></div>)}</div></div>}
  </div>);
}
