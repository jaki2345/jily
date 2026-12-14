import { useEffect, useState } from 'react';
import { inv } from '../api';
import { I } from '../components/ui';
import { SHAPES } from '../../shared/settings';
import { friendly } from '../friendly';
import type { Settings } from '../../shared/settings';

const FOLLOW: [string, string][] = [['cursor', 'Follows me'], ['window', 'Sits on my window'], ['roam', 'Wanders around'], ['fixed', 'Stays put']];
export default function Onboarding({ s, set, patch, done }: { s: Settings; set: (p: string, v: unknown) => void; patch: (p: any) => void; done: () => void }) {
  const [step, setStep] = useState(0); const [key, setKey] = useState(''); const [res, setRes] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { void 0; }, []);
  const fa = s.appearance.language === 'fa';
  const testKey = async () => { setBusy(true); setRes(''); try { if (key.trim()) await inv('secret:set', s.ai.provider === 'ollama' ? 'nvidia' : s.ai.provider, key.trim()); const r = await inv('ai:test', 'primary'); setRes(r.ok ? `✓ Connected (${r.ms} ms)` : `✗ ${friendly(r.error)}`); } catch (e: any) { setRes('✗ ' + e.message); } setBusy(false); };
  const steps = [
    <div key="0"><div className="orb"><I.spark size={26} /></div><h1>{fa ? 'به ContextJelly خوش آمدی' : 'Welcome to ContextJelly'}</h1><p className="muted">{fa ? 'همراهی که یادش می‌ماند روی چه کاری کار کرده‌ای. همه‌چیز روی همین کامپیوتر می‌ماند.' : 'A companion that remembers what you worked on. Everything stays on this PC.'}</p>
      <div className="row"><label>Language / زبان</label><select value={s.appearance.language} onChange={(e) => set('appearance.language', e.target.value)}><option value="en">English</option><option value="fa">فارسی</option></select></div></div>,
    <div key="1"><h1>{fa ? 'اتصال به هوش مصنوعی' : 'Connect your AI'}</h1><p className="muted">{fa ? 'کلید رایگان NVIDIA را از build.nvidia.com بگیر و اینجا بگذار. کلید با ویندوز رمزگذاری می‌شود.' : 'Paste your free NVIDIA key from build.nvidia.com. It is encrypted with Windows and never leaves this PC except to call the model.'}</p>
      <div className="row"><button className="ghost" onClick={() => inv('app:openUrl', 'https://build.nvidia.com/')}>{fa ? 'گرفتن کلید رایگان' : 'Get a free key'}</button></div>
      <div className="row"><input type="password" value={key} placeholder="nvapi-…" onChange={(e) => setKey(e.target.value)} /><button disabled={busy} onClick={testKey}>{busy ? '…' : fa ? 'تست اتصال' : 'Save & test'}</button></div><small className="muted">{res}</small></div>,
    <div key="2"><h1>{fa ? 'عروس دریایی‌ات را بساز' : 'Make it yours'}</h1>
      <div className="shapegrid">{Object.entries(SHAPES).map(([k, v]) => <button key={k} className={s.jelly.shape === k ? 'on' : ''} onClick={() => { const { label, ...r } = v; patch({ jelly: { shape: k, ...r } }); }}>{v.label.split(' (')[0]}</button>)}</div>
      <div className="field"><label>{fa ? 'رفتار' : 'Behavior'}</label><select value={s.jelly.follow} onChange={(e) => set('jelly.follow', e.target.value)}>{FOLLOW.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
      <div className="field"><label>{fa ? 'هر چند دقیقه یک تصویر' : 'Screenshot every'} ({s.capture.intervalMin} min)</label><input type="range" min={1} max={10} value={s.capture.intervalMin} onChange={(e) => set('capture.intervalMin', Number(e.target.value))} /></div>
      <div className="field"><label>{fa ? 'اجرا همراه ویندوز' : 'Start with Windows'}</label><button role="switch" aria-checked={s.startup.autoLaunch} className={'switch' + (s.startup.autoLaunch ? ' on' : '')} onClick={() => set('startup.autoLaunch', !s.startup.autoLaunch)}><i /></button></div></div>,
  ];
  return (<div className="overlayfull"><div className="wizard"><div className="steps">{steps.map((_, i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>{steps[step]}
    <div className="row" style={{ marginTop: 18 }}>{step > 0 && <button className="ghost" onClick={() => setStep(step - 1)}>{fa ? 'قبلی' : 'Back'}</button>}<span className="grow" />
      {step === 1 && <button className="ghost" onClick={() => setStep(2)}>{fa ? 'بعداً' : 'Skip for now'}</button>}
      {step < steps.length - 1 ? <button onClick={() => setStep(step + 1)}>{fa ? 'بعدی' : 'Next'}</button> : <button onClick={async () => { await inv('onboard:set', true); done(); }}>{fa ? 'شروع' : 'Finish'}</button>}</div></div></div>);
}
