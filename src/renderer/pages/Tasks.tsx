import { useEffect, useState } from 'react';
import { inv, useRefresh } from '../api';
import { tr } from '../i18n';
import { I, Empty } from '../components/ui';
import ShotViewer from '../components/ShotViewer';

const when = (ts: number) => new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
function Thumb({ id }: { id: number }) { const [u, setU] = useState<string | null>(null); const [big, setBig] = useState(false); useEffect(() => { void inv('shot:thumb', id).then(setU); }, [id]); return u ? <><img src={u} className="thumb" style={{ cursor: 'zoom-in' }} onClick={() => setBig(true)} />{big && <ShotViewer id={id} onClose={() => setBig(false)} />}</> : null; }

export default function Tasks({ lang }: { lang: string }) {
  const tick = useRefresh('data:changed');
  const [tasks, setTasks] = useState<any[]>([]); const [rems, setRems] = useState<any[]>([]);
  const [title, setTitle] = useState(''); const [due, setDue] = useState('');
  const [sel, setSel] = useState<any>(null); const [showDone, setShowDone] = useState(false);
  const [pri, setPri] = useState(''); const [rt, setRt] = useState(''); const [rd, setRd] = useState(''); const [rr, setRr] = useState('none'); const [rk, setRk] = useState(false);
  useEffect(() => { void inv('tasks:list', showDone).then(setTasks); void inv('reminders:list').then(setRems); }, [tick, showDone]);

  return (<div className="tasks">
    <section>
      <div className="row"><input value={title} placeholder={tr(lang, 'addTask')} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && title.trim() && (inv('tasks:add', title, due ? new Date(due).getTime() : null), setTitle(''), setDue(''))} />
        <input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} title={tr(lang, 'due')} />
        <button disabled={!title.trim()} onClick={() => { void inv('tasks:add', title, due ? new Date(due).getTime() : null); setTitle(''); setDue(''); }}>{tr(lang, 'add')}</button></div>
      <button className="ghost sm" onClick={async () => { setPri('…'); const r = await inv('tasks:prioritize'); setPri(r.ok ? `Prioritized ${r.n}` : r.error); }}><I.wand size={13} />Prioritize with AI</button> <small className="muted">{pri}</small> <label className="chk"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show completed</label>
      <ul className="tl">{[...tasks].sort((a, b) => (a.status === b.status ? (a.priority ?? 2) - (b.priority ?? 2) : a.status === 'done' ? 1 : -1)).map((t) => (<li key={t.id} className={t.status === 'done' ? 'done' : ''}>
        <input type="checkbox" checked={t.status === 'done'} onChange={(e) => inv('tasks:done', t.id, e.target.checked)} />
        {t.status === 'open' && t.priority !== 2 && <span className={'pri p' + t.priority}>{t.priority === 1 ? 'high' : 'low'}</span>}<button className="link" onClick={async () => setSel(await inv('tasks:get', t.id))}>{t.title}</button>{t.note && <small className="muted"> — {t.note}</small>}
        <small className="muted">{t.origin === 'ai' ? 'from your activity' : t.origin}{t.due ? ` · due ${when(t.due)}` : ''}</small></li>))}
        </ul>{!tasks.length && <Empty icon={I.tasks} title="No tasks yet" hint="They appear here as ContextJelly notices to-dos in your work, or add one above." />}
      {sel && <div className="card-box"><div className="row"><h3>{sel.title}</h3><span className="grow" /><button className="ghost sm" onClick={() => setSel(null)}>{tr(lang, 'back')}</button><button className="danger sm" onClick={() => { void inv('tasks:delete', sel.id); setSel(null); }}>{tr(lang, 'delete')}</button></div>
        <h4>{tr(lang, 'sources')}</h4>{!sel.sources.length && <small className="muted">Added manually — no source events.</small>}
        {sel.sources.map((s: any) => <div className="src" key={s.id}><Thumb id={s.id} /><div><b>{s.app}</b> · {when(s.ts)}<p>{s.summary || s.activity || s.title}</p></div></div>)}</div>}
    </section>
    <section>
      <h3>{tr(lang, 'reminders')}</h3>
      <div className="row wrap"><input value={rt} placeholder="Remind me to…" onChange={(e) => setRt(e.target.value)} /><input type="datetime-local" value={rd} onChange={(e) => setRd(e.target.value)} />
        <select value={rr} onChange={(e) => setRr(e.target.value)} title={tr(lang, 'repeat')}>{['none', 'daily', 'weekdays', 'weekly', 'monthly'].map((x) => <option key={x}>{x}</option>)}</select>
        <label className="chk"><input type="checkbox" checked={rk} onChange={(e) => setRk(e.target.checked)} /> also create a task</label>
        <button disabled={!rt.trim() || !rd} onClick={() => { void inv('reminders:add', rt, new Date(rd).getTime(), rr, rk); setRt(''); setRd(''); }}>{tr(lang, 'add')}</button></div>
      <ul className="tl">{rems.map((r) => <li key={r.id}><span>{r.title}</span><small className="muted">{when(r.due)}{r.rrule ? ' · repeats' : ''}</small><button className="ghost sm" onClick={() => inv('reminders:delete', r.id)}>{tr(lang, 'delete')}</button></li>)}
        {!rems.length && <li className="muted">No reminders. Quick add from anywhere: Ctrl+Alt+Space, then “/remind 15m stretch”.</li>}</ul>
    </section></div>);
}
