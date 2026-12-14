import { useEffect, useState } from 'react';
import { inv, useRefresh } from '../api';
import { Empty, I } from '../components/ui';

export default function Projects({ lang }: { lang: string }) {
  const tick = useRefresh('data:changed'); const fa = lang === 'fa';
  const [list, setList] = useState<any[] | null>(null); const [sel, setSel] = useState<string | null>(null); const [d, setD] = useState<any>(null); const [msg, setMsg] = useState('');
  useEffect(() => { void inv('projects:list').then((l) => { setList(l); if (!sel && l[0]) setSel(l[0].name); }); }, [tick]); // eslint-disable-line
  useEffect(() => { if (sel) void inv('projects:detail', sel).then(setD); }, [sel, tick]);
  if (!list) return null;
  if (!list.length) return <div className="page"><Empty icon={I.file} title={fa ? 'هنوز پروژه‌ای تشخیص داده نشده' : 'No projects detected yet'} hint={fa ? 'بعد از چند ساعت کار (و با کلید هوش مصنوعی فعال)، پروژه‌ها از روی فعالیتت خودکار ساخته می‌شوند.' : 'After a few hours of work (with your AI key active), projects are detected from your activity automatically.'} /></div>;
  const max = Math.max(1, ...(d?.perDay.map((x: any) => x[1]) || [1]));
  return (<div className="projects page">
    <div className="plist"><div className="row"><h3>{fa ? 'پروژه‌ها' : 'Projects'}</h3><span className="grow" /><button className="ghost sm" onClick={async () => setMsg((await inv('projects:export')) ? (fa ? 'ذخیره شد' : 'Saved') : '')}><I.download size={13} />CSV</button></div><small className="muted">{msg}</small>
      {list.map((p) => <button key={p.name} className={'pitem' + (sel === p.name ? ' on' : '')} onClick={() => setSel(p.name)}>{p.name}<small>≈ {p.hours} {fa ? 'ساعت' : 'h'} · {fa ? 'آخرین' : 'last'} {String(p.last).slice(0, 10)}</small></button>)}</div>
    <div className="pdetail">{d && <><h2>{d.name}</h2><div className="muted">≈ {d.hours} {fa ? 'ساعت فعالیت' : 'hours of activity'}</div>
      <h4>{fa ? 'ساعت در روز (۱۴ روز اخیر)' : 'Hours per day (last 14 days)'}</h4><div className="daybars" style={{ marginBottom: 26 }}>{d.perDay.map(([day, n]: any) => <div key={day} style={{ height: `${(n / max) * 100}%` }} title={`${day}: ${n}h`}><span>{day.slice(8)}</span></div>)}</div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))' }}>
        <div className="card-box"><h3>{fa ? 'برنامه‌ها' : 'Apps'}</h3>{d.apps.map((a: any) => <div key={a.name} className="kv"><b style={{ width: 'auto', flex: 1 }}>{String(a.name).replace(/\.exe$/i, '')}</b><span>{a.count}</span></div>)}</div>
        <div className="card-box"><h3>{fa ? 'فایل‌ها و صفحه‌ها' : 'Documents & pages'}</h3>{d.titles.map((a: any) => <div key={a.name} className="evt"><div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</div></div>)}{!d.titles.length && <small className="muted">—</small>}</div>
        <div className="card-box"><h3>{fa ? 'کارهای مرتبط' : 'Related tasks'}</h3>{d.tasks.map((t: any) => <div key={t.id} className="evt"><span className={t.status === 'done' ? 'muted' : ''}>{t.status === 'done' ? '✓ ' : ''}{t.title}</span></div>)}{!d.tasks.length && <small className="muted">{fa ? 'کاری با نام این پروژه نیست.' : 'No tasks mention this project.'}</small>}</div></div>
      <h4>{fa ? 'خط زمانی' : 'Timeline'}</h4><div className="card-box">{d.timeline.map((t: any) => <div key={t.hour} className="evt"><time style={{ width: 110 }}>{t.hour}:00</time><div>{t.summary}</div></div>)}</div></>}</div></div>);
}
