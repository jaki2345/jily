import { Component, ReactNode, useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { MessageCircle, CalendarClock, ListChecks, Settings as Cog, LayoutDashboard, HeartPulse, Mic, Send, Square, X, Maximize2, Copy, Check, Sparkles, ChevronRight, ChevronLeft, Trash2, RefreshCw, Download, FileText, Activity, Pause, Play, Cpu, Lock, Smile, Wand2, Search, ImageIcon } from 'lucide-react';
import { inv } from '../api';

export const I = { shield: ShieldCheck, chat: MessageCircle, rewind: CalendarClock, tasks: ListChecks, settings: Cog, today: LayoutDashboard, health: HeartPulse, mic: Mic, send: Send, stop: Square, close: X, expand: Maximize2, copy: Copy, check: Check, spark: Sparkles, next: ChevronRight, prev: ChevronLeft, trash: Trash2, refresh: RefreshCw, download: Download, file: FileText, activity: Activity, pause: Pause, play: Play, cpu: Cpu, lock: Lock, smile: Smile, wand: Wand2, search: Search, image: ImageIcon };

export function CountUp({ value, suffix = '' }: { value: number; suffix?: string }) {
  const [v, setV] = useState(0);
  useEffect(() => { let raf = 0; const t0 = performance.now(), from = 0; const step = (t: number) => { const k = Math.min(1, (t - t0) / 700); setV(Math.round(from + (value - from) * (1 - Math.pow(1 - k, 3)))); if (k < 1) raf = requestAnimationFrame(step); }; raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf); }, [value]);
  return <>{v}{suffix}</>;
}
export const Skeleton = ({ h = 14, w = '100%', r = 8 }: { h?: number; w?: string | number; r?: number }) => <div className="skel" style={{ height: h, width: w, borderRadius: r }} />;
export const Empty = ({ icon: Icon = Sparkles, title, hint, children }: { icon?: any; title: string; hint?: string; children?: ReactNode }) => (
  <div className="emptystate"><div className="orb"><Icon size={26} /></div><h3>{title}</h3>{hint && <p>{hint}</p>}{children}</div>);

export class ErrorBoundary extends Component<{ children: ReactNode; label?: string }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  componentDidCatch(err: Error, info: any) { void inv('log:write', 'error', `React crash in ${this.props.label || 'app'}: ${err.stack || err.message}\n${info?.componentStack || ''}`).catch(() => undefined); }
  render() {
    if (!this.state.err) return this.props.children;
    return (<div className="crash"><div className="orb"><Activity size={26} /></div><h2>Something went wrong</h2><p>The interface hit an unexpected error. Your data is safe, and the error was saved to the log.</p>
      <pre>{String(this.state.err.message).slice(0, 300)}</pre>
      <div className="row center"><button onClick={() => location.reload()}>Reload</button><button className="ghost" onClick={() => inv('log:open')}>Open logs</button></div></div>);
  }
}
