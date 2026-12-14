import { createRoot } from 'react-dom/client';
import { useEffect, useRef, useState } from 'react';
import { inv, on, useSettings, useRefresh, useAppearance } from '../api';
import { Jelly2D } from './Jelly2D';
import type { JellyState } from '../../shared/types';
import '@fontsource-variable/vazirmatn';
import { ErrorBoundary } from '../components/ui';
import '../styles.css';

const when = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
function Thumb({ id }: { id: number }) { const [u, setU] = useState<string | null>(null); useEffect(() => { void inv('shot:thumb', id).then(setU); }, [id]); return u ? <img src={u} /> : null; }

function Widget({ s }: { s: NonNullable<ReturnType<typeof useSettings>[0]> }) {
  const tick = useRefresh('data:changed');
  const [tasks, setTasks] = useState<any[]>([]); const [detail, setDetail] = useState<any>(null); const [fading, setFading] = useState<number[]>([]);
  useEffect(() => { void inv('tasks:list').then(setTasks); }, [tick]);
  const w = s.widget;
  const finish = (id: number) => { if (w.doneAnimation) { setFading((f) => [...f, id]); setTimeout(() => { void inv('tasks:done', id, true); setFading((f) => f.filter((x) => x !== id)); }, 550); } else void inv('tasks:done', id, true); };
  const iface = { onMouseEnter: () => inv('avatar:interactive', true), onMouseLeave: () => inv('avatar:interactive', false) };
  return (<div className={'wg' + (s.jelly.glass ? ' glass' : '')} style={{ width: w.width, ['--blur' as any]: s.jelly.windowBlur + 'px' }} {...iface}>
    {detail ? (<div><button className="b" onClick={() => setDetail(null)}>‹ Back</button><h5 style={{ marginTop: 8 }}>{detail.title}</h5>
      {!detail.sources.length && <div className="empty">Added manually; no source events.</div>}
      {detail.sources.map((x: any) => <div key={x.id}><small>{x.app} · {when(x.ts)}</small><Thumb id={x.id} /><div>{x.summary || x.activity || x.title}</div></div>)}</div>)
      : (<div><h5>Tasks</h5>{!tasks.length && <div className="empty">{w.emptyText}</div>}
        {tasks.slice(0, w.maxTasks).map((t) => (<div key={t.id} className={'t' + (fading.includes(t.id) ? ' fade' : '')}>
          <button className="ck" aria-label="Mark done" onClick={() => finish(t.id)} /><span className="x" onClick={async () => setDetail(await inv('tasks:get', t.id))}>{t.title}{w.showSource && t.origin !== 'manual' && <small>{t.origin === 'ai' ? 'from your activity' : t.origin} · {when(t.created)}</small>}</span></div>))}
        {tasks.length > w.maxTasks && <small>+{tasks.length - w.maxTasks} more in the main window</small>}</div>)}
  </div>);
}

function Avatar() {
  const [s] = useSettings(); useAppearance(s);
  const [say, setSay] = useState<string | null>(null); const [focus, setFocus] = useState<any>(null); const [cap, setCap] = useState<any>(null); const [cx, setCx] = useState(140); const jref = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null); const jelly = useRef<Jelly2D | null>(null);
  const [vis, setVis] = useState({ visible: true, ms: 250 }); const [drag, setDrag] = useState(false);
  const click = useRef<{ n: number; t?: number }>({ n: 0 });
  useEffect(() => {
    const offs = [on('jelly:state', (m: JellyState) => jelly.current?.setMood(m)), on('avatar:fade', setVis), on('growth:changed', (g: any) => jelly.current?.setLevel(g.level)), on('capture:status', setCap), on('jelly:look', ({ x, y }: any) => jelly.current?.setLook(x, y)), on('focus:state', setFocus), on('power:state', ({ eco }: any) => jelly.current?.setEco(eco)), on('jelly:say', ({ text, ms }: any) => { setSay(text); setTimeout(() => setSay(null), ms || 3500); })];
    void inv('capture:status').then(setCap); void inv('focus:get').then(setFocus);
    return () => { offs.forEach((f) => f()); jelly.current?.dispose(); jelly.current = null; };
  }, []);
  // The canvas only exists once settings have loaded, so the jellyfish is created at that point (this was the cause of the empty circle).
  const ready = !!s;
  useEffect(() => {
    if (!ready || jelly.current || !canvas.current) return;
    try { jelly.current = new Jelly2D(canvas.current); } catch (e) { void inv('log:write', 'error', 'jellyfish init failed: ' + String(e)); return; }
    if (s) jelly.current.apply({ ...s.jelly, lowPower: s.jelly.lowPower || s.perf.lite });
    void inv('growth:get').then((g) => jelly.current?.setLevel(g.level)); void inv('perf:state').then((p) => jelly.current?.setEco(p.eco));
  }, [ready]); // eslint-disable-line
  useEffect(() => { if (s) jelly.current?.apply({ ...s.jelly, lowPower: s.jelly.lowPower || s.perf.lite }); }, [s?.jelly, s?.perf]); // eslint-disable-line
  useEffect(() => { const r = jref.current?.getBoundingClientRect(); if (r) setCx(r.left + r.width / 2); }, [s?.jelly.size, s?.widget, say]);
  if (!s) return null;
  const side = s.widget.show ? s.widget.side : 'none';
  const cls = 'av' + (side === 'below' ? ' col' : side === 'left' ? ' rowrev' : '');
  const widget = s.widget.show ? <Widget s={s} /> : null;

  const down = (e: React.PointerEvent) => {
    if (e.button === 2) { void inv('avatar:menu'); return; }
    if (e.button !== 0) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    let lx = e.screenX, ly = e.screenY, moved = 0;
    const move = (m: PointerEvent) => { const dx = m.screenX - lx, dy = m.screenY - ly; lx = m.screenX; ly = m.screenY; moved += Math.abs(dx) + Math.abs(dy); if (moved > 4) { setDrag(true); void inv('avatar:drag', dx, dy); } };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); setDrag(false);
      if (moved > 4) { void inv('avatar:dragend'); return; }
      jelly.current?.bounceNow(); click.current.n++;
      if (click.current.n === 1) click.current.t = window.setTimeout(() => { click.current.n = 0; void inv('avatar:click', 'click'); }, s.jelly.doubleClickAction === 'none' ? 0 : 260);
      else { clearTimeout(click.current.t); click.current.n = 0; void inv('avatar:click', 'double'); }
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  return (<div className="avwrap" style={{ opacity: vis.visible ? 1 : 0, transition: `opacity ${vis.ms}ms` }}>{say && <div className="bubble" style={{ left: cx }}>{say}</div>}{focus?.on && <div className="fchip" style={{ left: cx }}>{focus.phase === 'focus' ? 'Focus' : 'Break'} {String(Math.floor(focus.remainingSec / 60)).padStart(2, '0')}:{String(focus.remainingSec % 60).padStart(2, '0')}</div>}<div className={cls}>
    {side === 'right' || side === 'below' ? null : widget}
    <div ref={jref} className={'avj' + (drag ? ' drag' : '')} style={{ padding: 12 }} onMouseEnter={() => inv('avatar:interactive', true)} onMouseLeave={() => !drag && inv('avatar:interactive', false)} onPointerDown={down} onContextMenu={(e) => e.preventDefault()}><canvas ref={canvas} />{s.jelly.recIndicator && <i className={'rec' + (cap?.paused ? ' off' : '')} title={cap?.paused ? 'Capture paused' : 'Capturing'} />}</div>
    {side === 'right' || side === 'below' ? widget : null}
  </div></div>);
}
createRoot(document.getElementById('root')!).render(<ErrorBoundary label="avatar"><Avatar /></ErrorBoundary>);
