import { useEffect, useRef, useState } from 'react';
import { inv, on, useSettings, useAppearance } from './api';
import { tr } from './i18n';
import { I, ErrorBoundary } from './components/ui';
import Today from './pages/Today';
import Chat from './pages/Chat';
import Rewind from './pages/Rewind';
import Tasks from './pages/Tasks';
import Health from './pages/Health';
import Projects from './pages/Projects';
import Privacy from './pages/Privacy';
import SettingsPanel from './pages/SettingsPanel';
import Onboarding from './pages/Onboarding';
import Lock from './pages/Lock';

type Route = 'today' | 'chat' | 'rewind' | 'tasks' | 'projects' | 'privacy' | 'health' | 'settings';
export default function App() {
  const [s, set, patch] = useSettings();
  const [route, setRoute] = useState<Route>('today');
  const [inbox, setInbox] = useState<{ prefill: string; autoSend: boolean } | null>(null);
  const [day, setDay] = useState<string | undefined>();
  const [cap, setCap] = useState<any>(null); const [onboard, setOnboard] = useState<boolean | null>(null); const [locked, setLocked] = useState(false);
  const last = useRef(Date.now());
  useAppearance(s);

  useEffect(() => {
    void inv('capture:status').then(setCap); void inv('onboard:get').then((v) => setOnboard(!v));
    void inv('lock:status').then((l) => setLocked(l.enabled));
    const offs = [on('capture:status', setCap), on('nav:go', (n: any) => { setRoute(n.route); if (n.day) setDay(n.day); if (n.prefill) setInbox({ prefill: n.prefill, autoSend: !!n.autoSend }); })];
    const touch = () => { last.current = Date.now(); }; window.addEventListener('pointerdown', touch); window.addEventListener('keydown', touch);
    return () => { offs.forEach((f) => f()); window.removeEventListener('pointerdown', touch); window.removeEventListener('keydown', touch); };
  }, []);
  useEffect(() => { const t = setInterval(() => { if (s?.privacy.lockEnabled && Date.now() - last.current > s.privacy.lockAfterMin * 60000) void inv('lock:status').then((l) => l.enabled && setLocked(true)); }, 15000); return () => clearInterval(t); }, [s?.privacy]);

  if (!s || onboard === null) return null;
  const lang = s.appearance.language;
  const nav: [Route, string, any][] = [['today', lang === 'fa' ? 'امروز' : 'Today', I.today], ['chat', tr(lang, 'chat'), I.chat], ['rewind', tr(lang, 'rewind'), I.rewind], ['tasks', tr(lang, 'tasks'), I.tasks], ...(s.features.projects ? [['projects', lang === 'fa' ? 'پروژه‌ها' : 'Projects', I.file] as [Route, string, any]] : []), ['privacy', lang === 'fa' ? 'حریم خصوصی' : 'Privacy', I.shield], ['health', lang === 'fa' ? 'سلامت سیستم' : 'Health', I.health], ['settings', tr(lang, 'settings'), I.settings]];
  const state = cap?.paused ? tr(lang, 'paused') : cap?.idle ? tr(lang, 'idle') : tr(lang, 'capturing');
  return (<div className="shell">
    {locked && <Lock onOk={() => { setLocked(false); last.current = Date.now(); }} />}
    {onboard && !locked && <Onboarding s={s} set={set} patch={patch} done={() => setOnboard(false)} />}
    <aside className="rail"><div className="brand"><svg viewBox="0 0 32 32" width="28" height="28" aria-hidden><path d="M5 17a11 11 0 0 1 22 0z" fill="var(--accent)" /><path d="M9 19c0 5-2 6-2 9M14 19c0 5 2 6 1 9M19 19c0 5-2 6-1 9M24 19c0 5 2 6 1 9" stroke="var(--accent)" strokeWidth="2" fill="none" strokeLinecap="round" /></svg><b>ContextJelly</b></div>
      {nav.map(([r, label, Icon]) => <button key={r} className={'nav' + (route === r ? ' on' : '')} onClick={() => setRoute(r)}><Icon size={17} />{label}</button>)}
      <span className="grow" />
      <button className="nav" onClick={() => inv('chatpop:toggle')}><I.spark size={17} />{lang === 'fa' ? 'چت شناور' : 'Floating chat'}</button>
      <button className={'pill' + (cap?.paused ? ' off' : '')} onClick={() => inv('capture:toggle').then(setCap)} title={cap?.paused ? tr(lang, 'resume') : tr(lang, 'pause')}><i />{state}</button></aside>
    <main><ErrorBoundary key={route} label={route}>
      {route === 'today' && <Today lang={lang} go={(r) => setRoute(r as Route)} />}
      {route === 'chat' && <div className="page"><Chat lang={lang} inbox={inbox} clearInbox={() => setInbox(null)} showSources={s.chat.showSources} /></div>}
      {route === 'rewind' && <Rewind lang={lang} initialDay={day} />}
      {route === 'tasks' && <div className="page"><Tasks lang={lang} /></div>}
      {route === 'projects' && <Projects lang={lang} />}
      {route === 'privacy' && <Privacy s={s} lang={lang} />}
      {route === 'health' && <Health />}
      {route === 'settings' && <div className="page"><SettingsPanel s={s} set={set} patch={patch} go={(r) => setRoute(r as Route)} /></div>}
    </ErrorBoundary></main></div>);
}
