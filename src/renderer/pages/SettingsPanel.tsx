import { useEffect, useRef, useState } from 'react';
import { SECTIONS, Field, SIMPLE, fieldId } from '../settingsSchema';
import { inv } from '../api';
import { playSound } from '../sound';
import type { Settings } from '../../shared/settings';
import { DEFAULT_SETTINGS } from '../../shared/settings';
import { tr } from '../i18n';
import { Jelly2D } from '../avatar/Jelly2D';
import { FA } from '../settingsFa';

const get = (o: any, path: string) => path.split('.').reduce((a, k) => a?.[k], o);
const fmtBytes = (n: number) => (n > 1e9 ? (n / 1e9).toFixed(2) + ' GB' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : (n / 1e3).toFixed(0) + ' KB');
const PALS: [string, string, string, string][] = [['auto', 'Auto', '#0d1b2a', '#2dd4bf'], ['abyss', 'Abyss', '#0d1b2a', '#2dd4bf'], ['midnight', 'Midnight', '#14141f', '#8b5cf6'], ['aurora', 'Aurora', '#0c2018', '#4ade80'], ['sakura', 'Sakura', '#25101b', '#ec4899'], ['ember', 'Ember', '#21150a', '#f59e0b'], ['paper', 'Paper', '#ffffff', '#0d9488'], ['sand', 'Sand', '#fffdf9', '#b45309']];
const SHAPE_KEYS = ['jelly.bellWidth', 'jelly.bellHeight', 'jelly.tentacleLength', 'jelly.tentacleCount', 'jelly.tentacleCurl'];
const COLOR_KEYS = ['jelly.bellColor', 'jelly.glowColor', 'jelly.tentacleColor', 'jelly.eyeColor'];

interface P { s: Settings; set: (p: string, v: unknown) => void; patch: (p: any) => void; go: (r: string) => void }

function Hotkey({ value, onChange, others }: { value: string; onChange: (v: string) => void; others: string[] }) {
  const [rec, setRec] = useState(false);
  const conflict = others.includes(value) ? 'Same shortcut is used by another action.' : '';
  const onKey = (e: React.KeyboardEvent) => {
    if (!rec) return;
    e.preventDefault();
    if (e.key === 'Escape') { setRec(false); return; }
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return;
    const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean) as string[];
    let k = e.key.length === 1 ? e.key.toUpperCase() : e.key.replace('Arrow', '').replace(' ', 'Space');
    if (e.code === 'Space') k = 'Space';
    if (!mods.length && !/^F\d{1,2}$/.test(k)) return;
    onChange([...mods, k].join('+')); setRec(false);
  };
  return (<span className="hk"><button className={'hkbox' + (rec ? ' rec' : '')} onClick={() => setRec(true)} onKeyDown={onKey} onBlur={() => setRec(false)}>{rec ? 'Press keys… (Esc cancels)' : value || 'Not set'}</button>{value && <button className="ghost sm" onClick={() => onChange('')}>Clear</button>}{conflict && <em className="warn">{conflict}</em>}</span>);
}

function ListField({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [t, setT] = useState('');
  const add = () => { const v = t.trim(); if (v && !value.includes(v)) onChange([...value, v]); setT(''); };
  return (<div className="list"><div className="chips">{value.map((v) => <span className="chip" key={v}>{v}<button onClick={() => onChange(value.filter((x) => x !== v))}>×</button></span>)}</div>
    <div className="row"><input value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="Type and press Enter" /><button className="ghost" onClick={add}>Add</button></div></div>);
}

function Secret({ provider }: { provider: string }) {
  const [info, setInfo] = useState<{ has: boolean; masked: string }>({ has: false, masked: '' });
  const [v, setV] = useState(''); const [msg, setMsg] = useState('');
  const load = () => inv('secret:has', provider).then(setInfo);
  useEffect(() => { setV(''); setMsg(''); void load(); }, [provider]);  // eslint-disable-line
  const save = async () => { try { await inv('secret:set', provider, v); setV(''); setMsg(v ? 'Saved (encrypted with Windows).' : 'Removed.'); void load(); } catch (e: any) { setMsg(String(e.message || e)); } };
  return (<div><div className="row"><input type="password" value={v} placeholder={info.has ? info.masked : 'Paste API key'} onChange={(e) => setV(e.target.value)} autoComplete="off" />
    <button onClick={save} disabled={!v}>Save key</button>{info.has && <button className="ghost" onClick={async () => { await inv('secret:set', provider, ''); setMsg('Removed.'); void load(); }}>Remove</button>}</div>
    <small className="muted">{info.has ? `A key for “${provider}” is stored.` : `No key stored for “${provider}”.`} {msg}</small></div>);
}

function ModelPicker({ provider, target, set }: { provider: string; target: string; set: P['set'] }) {
  const [state, setState] = useState<{ models?: string[]; error?: string; busy?: boolean }>({});
  const load = async () => { setState({ busy: true }); const r = await inv('ai:models', provider); setState(r.ok ? { models: r.models } : { error: r.error }); };
  return (<div className="row wrap"><button className="ghost" onClick={load} disabled={state.busy}>{state.busy ? 'Loading…' : 'Load model list from provider'}</button>
    {state.models && <select defaultValue="" onChange={(e) => e.target.value && set(target, e.target.value)}><option value="">Pick a model ({state.models.length})</option>{state.models.map((m) => <option key={m}>{m}</option>)}</select>}
    {state.error && <em className="warn">Could not list models: {state.error}</em>}</div>);
}

function Storage({ lang }: { lang: string }) {
  const [u, setU] = useState<any>(null); const [q, setQ] = useState<any[]>([]); const [msg, setMsg] = useState('');
  const load = () => { void inv('data:usage').then(setU); void inv('capture:queue').then(setQ); };
  useEffect(load, []);
  const run = async (fn: () => Promise<any>, m: string) => { await fn(); setMsg(m); load(); };
  if (!u) return null;
  return (<div className="card-box"><div className="kv"><b>Folder</b><span className="mono">{u.dir}</span></div>
    <div className="kv"><b>Screenshots</b><span>{fmtBytes(u.screenshots)} ({u.shots} files)</span></div>
    <div className="kv"><b>Database</b><span>{fmtBytes(u.db)} — {u.events} records</span></div>
    <div className="kv"><b>Analysis queue</b><span>{q.map((r) => `${r.status}: ${r.c}`).join(' · ') || 'empty'}</span></div>
    <div className="row wrap">
      <button className="ghost" onClick={() => inv('data:openFolder')}>Open folder</button>
      <button className="ghost" onClick={() => confirm('Move all data to a new folder? The app restarts.') && inv('data:changeFolder')}>Change folder…</button>
      <button className="ghost" onClick={() => run(() => inv('data:clearShots'), 'Screenshots cleared.')}>Clear screenshots now</button>
      <button className="ghost" onClick={() => run(() => inv('data:cleanup'), 'Cleanup done.')}>Run cleanup now</button>
      <button className="ghost" onClick={() => run(() => inv('capture:now'), 'Captured.')}>Capture now</button>
      <button className="ghost" onClick={() => run(() => inv('capture:retry'), 'Failed items re-queued.')}>Retry failed</button>
    </div><small className="muted">{msg}</small>{lang === 'fa' && null}</div>);
}

function Usage() {
  const [u, setU] = useState<any>(null);
  const load = () => inv('ai:usage').then(setU);
  useEffect(() => { void load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, []);
  if (!u) return null;
  return (<div className="card-box"><div className="kv"><b>Calls today</b><span>{u.calls}</span></div><div className="kv"><b>Tokens today</b><span>{u.tokens.toLocaleString()}</span></div>
    <div className="kv"><b>Rate-limit events</b><span>{u.rate_limits}</span></div><div className="kv"><b>Errors</b><span>{u.errors}</span></div>
    <div className="kv"><b>Last error</b><span>{u.last_error ? `${new Date(u.last_error_ts).toLocaleTimeString()} — ${u.last_error}` : 'none'}</span></div></div>);
}

function ActionLog() {
  const [rows, setRows] = useState<any[]>([]);
  const load = () => inv('agent:log').then(setRows);
  useEffect(() => { void load(); }, []);
  return (<div className="card-box"><div className="row"><button className="ghost" onClick={load}>Refresh</button></div>
    {!rows.length && <small className="muted">No agent actions yet.</small>}
    <div className="logtable">{rows.map((r) => <div key={r.id} className={'logrow l' + r.level}><span>{new Date(r.ts).toLocaleString()}</span><b>{r.tool}</b><span>L{r.level} · {r.decision}</span><code>{r.args}</code></div>)}</div></div>);
}

function JellyPreview({ s }: { s: Settings }) {
  const ref = useRef<HTMLCanvasElement>(null); const j = useRef<Jelly2D | null>(null); const [mood, setMood] = useState('idle');
  useEffect(() => { j.current = new Jelly2D(ref.current!); return () => j.current?.dispose(); }, []);
  useEffect(() => { j.current?.apply({ ...s.jelly, size: 220 }); }, [s.jelly]);
  useEffect(() => { j.current?.setMood(mood as any); }, [mood]);
  return (<div className="card-box jprev"><canvas ref={ref} /><div className="row wrap center">{['idle', 'happy', 'curious', 'thinking', 'listening', 'speaking', 'yawn', 'sleep'].map((m) => <button key={m} className={'sm ' + (mood === m ? '' : 'ghost')} onClick={() => setMood(m)}>{m}</button>)}</div></div>);
}
function LockSetup() {
  const [st, setSt] = useState<any>(null); const [pin, setPin] = useState(''); const [msg, setMsg] = useState('');
  const load = () => inv('lock:status').then(setSt); useEffect(() => { void load(); }, []);
  return (<div className="card-box"><div className="kv"><b>Status</b><span>{st?.enabled ? 'PIN lock is on' : 'Off'}</span></div>
    <div className="row"><input type="password" value={pin} placeholder="New PIN (4+ characters)" onChange={(e) => setPin(e.target.value)} /><button disabled={pin.length < 4} onClick={async () => { try { await inv('lock:set', pin); setPin(''); setMsg('PIN saved.'); void load(); } catch (e: any) { setMsg(e.message); } }}>{st?.enabled ? 'Change PIN' : 'Enable lock'}</button>{st?.enabled && <button className="ghost" onClick={async () => { await inv('lock:clear'); setMsg('Lock removed.'); void load(); }}>Remove</button>}</div>
    <small className="muted">Hides your history in the main window after inactivity. It is a convenience lock, not disk encryption. {msg}</small></div>);
}
function ShortcutStatus() {
  const [f, setF] = useState<string[]>([]);
  useEffect(() => { void inv('shortcut:failures').then(setF); }, []);
  return f.length ? <div className="warnbox">These shortcuts could not be registered (another app may already use them): {f.join(', ')}</div> : <small className="muted">All global shortcuts are registered.</small>;
}

export default function SettingsPanel({ s, set, patch, go }: P) {
  const [sec, setSec] = useState(SECTIONS[0].id); const [q, setQ] = useState('');
  const simple = s.appearance.settingsMode !== 'advanced';
  const [presets, setPresets] = useState<any>(null);
  const [test, setTest] = useState<Record<string, string>>({});
  const lang = s.appearance.language;
  useEffect(() => { void inv('settings:presets').then(setPresets); }, []);
  const section = SECTIONS.find((x) => x.id === sec)!;
  const L = (f: Field) => (lang === 'fa' ? FA[f.key ?? f.label] ?? f.label : f.label);
  // Simple mode: curated essentials; headings with nothing under them are dropped
  const keep = (f: Field) => !simple || f.type === 'secret' || f.type === 'note' || SIMPLE.has(fieldId(f));
  const filtered = section.fields.filter((f) => f.type === 'heading' || keep(f));
  const visibleFields = filtered.filter((f, i) => f.type !== 'heading' || (filtered[i + 1] && filtered[i + 1].type !== 'heading'));
  const allHotkeys = Object.entries(s.shortcuts);

  const change = (key: string, v: any) => {
    if (key === 'jelly.shape' && v !== 'custom' && presets?.SHAPES[v]) { const { label, ...r } = presets.SHAPES[v]; patch({ jelly: { shape: v, ...r } }); return; }
    if (key === 'jelly.theme' && v !== 'custom' && presets?.THEMES[v]) { const { label, ...r } = presets.THEMES[v]; patch({ jelly: { theme: v, ...r } }); return; }
    if (SHAPE_KEYS.includes(key)) { const [, k] = key.split('.'); patch({ jelly: { [k]: v, shape: 'custom' } }); return; }
    if (COLOR_KEYS.includes(key)) { const [, k] = key.split('.'); patch({ jelly: { [k]: v, theme: 'custom' } }); return; }
    if (key === 'ai.provider') { patch({ ai: { provider: v, model: v === 'nvidia' ? DEFAULT_SETTINGS.ai.model : '' } }); return; }
    set(key, v);
  };

  const action = async (a: string) => {
    const done = (m: string) => setTest((t) => ({ ...t, [a]: m }));
    switch (a) {
      case 'test-primary': case 'test-fallback': { done('Testing…'); const r = await inv('ai:test', a === 'test-primary' ? 'primary' : 'fallback'); done(r.ok ? `✓ Connected in ${r.ms} ms — model said “${r.text}”` : `✗ ${r.error}`); break; }
      case 'reset-understanding': set('ai.understandingPrompt', DEFAULT_SETTINGS.ai.understandingPrompt); break;
      case 'reset-chat': set('chat.systemPrompt', DEFAULT_SETTINGS.chat.systemPrompt); break;
      case 'clear-chat': if (confirm('Delete the whole chat history?')) { await inv('chat:clear'); done('Cleared.'); } break;
      case 'open-last-report': go('rewind'); break;
      case 'regen-report': { done('Generating…'); const y = new Date(Date.now() - 864e5); const k = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`; await inv('rewind:generate', k); done('Done — see Rewind.'); break; }
      case 'open-reports': await inv('rewind:openFolder'); break;
      case 'export-skin': done((await inv('skin:export')) ? 'Saved.' : ''); break;
      case 'import-skin': { const r = await inv('skin:import'); done(r.ok ? 'Skin applied.' : r.error || ''); break; }
      case 'guest': await inv('capture:guest', 30); done('Capture paused for 30 minutes.'); break;
      case 'backup': done((await inv('backup:create')) ? 'Backup saved.' : ''); break;
      case 'restore': await inv('backup:restore'); break;
      case 'open-logs': await inv('log:open'); break;
      case 'check-updates': { done('Checking…'); const u = await inv('update:check'); done(`Update status: ${u.state}${u.version ? ' v' + u.version : ''}`); break; }
      case 'demo-load': await inv('demo:load'); done('Sample data loaded — look at Today, Projects and Rewind.'); break;
      case 'demo-clear': await inv('demo:clear'); done('Sample data removed.'); break;
      case 'test-card': await inv('card:test'); break;
      case 'play-sound': playSound(s.proactive.soundName); break;
      case 'export-json': done((await inv('data:export', 'json')) ? 'Exported.' : ''); break;
      case 'export-md': done((await inv('data:export', 'md')) ? 'Exported.' : ''); break;
      case 'export-chat': done((await inv('chat:export')) ? 'Exported.' : ''); break;
      case 'delete-all': if (confirm('Delete ALL captured data (records, screenshots, tasks, chat, reports)? Settings and keys are kept.') && confirm('Really delete everything? This cannot be undone.')) { await inv('data:deleteAll'); done('All data deleted.'); } break;
    }
  };

  const render = (f: Field, i: number) => {
    if (f.show && !f.show(s)) return null;
    const v = f.key ? get(s, f.key) : undefined;
    if (f.type === 'heading') return <h4 key={i}>{L(f)}</h4>;
    if (f.type === 'note') return <p key={i} className="note">{L(f)}</p>;
    if (f.type === 'button') return (<div className="field" key={i}><button className={f.action === 'delete-all' ? 'danger' : 'ghost'} onClick={() => action(f.action!)}>{L(f)}</button><small className="muted">{test[f.action!]}</small></div>);
    if (f.type === 'widget') {
      const w = f.action;
      return (<div className="field col" key={i}>{w === 'jellypreview' && <JellyPreview s={s} />}{w === 'palettes' && <div className="palsw">{PALS.map(([k, n, c1, c2]) => <button key={k} title={n} className={s.appearance.palette === k ? 'on' : ''} style={{ ['--c1' as any]: c1, ['--c2' as any]: c2 }} onClick={() => set('appearance.palette', k)}><i /></button>)}</div>}{w === 'lock' && <LockSetup />}{w === 'storage' && <Storage lang={lang} />}{w === 'usage' && <Usage />}{w === 'actionlog' && <ActionLog />}{w === 'shortcut-status' && <ShortcutStatus />}
        {w === 'models-primary' && <ModelPicker provider={s.ai.localOnly ? 'ollama' : s.ai.provider} target={s.ai.localOnly ? 'ai.localModel' : 'ai.model'} set={set} />}
        {w === 'models-fallback' && <ModelPicker provider={s.ai.fallbackProvider} target="ai.fallbackModel" set={set} />}</div>);
    }
    if (f.type === 'secret') return (<div className="field col" key={i}><label>{L(f)} <span className="muted">({f.provider || get(s, f.providerKey!)})</span></label><Secret provider={f.provider || get(s, f.providerKey!)} /></div>);
    const input = (() => {
      switch (f.type) {
        case 'toggle': return <button role="switch" aria-checked={!!v} className={'switch' + (v ? ' on' : '')} onClick={() => change(f.key!, !v)}><i /></button>;
        case 'slider': return (<span className="slider"><input type="range" min={f.min} max={f.max} step={f.step} value={v} onChange={(e) => change(f.key!, Number(e.target.value))} /><output>{typeof v === 'number' ? (f.step && f.step < 1 ? v.toFixed(2) : v) : v}{f.unit ? ` ${f.unit}` : ''}</output></span>);
        case 'number': return <input type="number" min={f.min} max={f.max} step={f.step} value={v} onChange={(e) => change(f.key!, Number(e.target.value))} />;
        case 'select': return <select value={v} onChange={(e) => change(f.key!, e.target.value)}>{f.options!.map(([val, l]) => <option key={val} value={val}>{l}</option>)}</select>;
        case 'text': return <input type="text" value={v ?? ''} onChange={(e) => change(f.key!, e.target.value)} />;
        case 'textarea': return <textarea rows={8} value={v ?? ''} onChange={(e) => change(f.key!, e.target.value)} />;
        case 'color': return <input type="color" value={v} onChange={(e) => change(f.key!, e.target.value)} />;
        case 'time': return <input type="time" value={v} onChange={(e) => change(f.key!, e.target.value)} />;
        case 'list': return <ListField value={v || []} onChange={(x) => change(f.key!, x)} />;
        case 'hotkey': return <Hotkey value={v} onChange={(x) => change(f.key!, x)} others={allHotkeys.filter(([k]) => `shortcuts.${k}` !== f.key).map(([, a]) => a).filter(Boolean)} />;
      }
      return null;
    })();
    const block = f.type === 'textarea' || f.type === 'list';
    return (<div className={'field' + (block ? ' col' : '')} key={i}><label>{L(f)}{f.hint && <small className="muted"> {f.hint}</small>}</label>{input}</div>);
  };

  return (<div className="settings">
    <nav className="snav"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={lang === 'fa' ? 'جستجو در تنظیمات…' : 'Search settings…'} style={{ marginBottom: 8 }} />{SECTIONS.map((x) => <button key={x.id} className={x.id === sec ? 'on' : ''} onClick={() => setSec(x.id)}>{lang === 'fa' ? x.title.fa : x.title.en}</button>)}</nav>
    <div className="sbody"><div className="shead"><h2>{lang === 'fa' ? section.title.fa : section.title.en}</h2><div className="tabs"><button className={simple ? 'on' : ''} onClick={() => set('appearance.settingsMode', 'simple')}>{lang === 'fa' ? 'ساده' : 'Simple'}</button><button className={simple ? '' : 'on'} onClick={() => set('appearance.settingsMode', 'advanced')}>{lang === 'fa' ? 'پیشرفته' : 'Advanced'}</button></div>
      {sec !== 'data' && <button className="ghost sm" onClick={() => confirm('Reset this section to defaults?') && inv('settings:reset', sec)}>{tr(lang, 'resetSection')}</button>}</div>
      {q.trim() ? (() => { const needle = q.trim().toLowerCase(); const hits = SECTIONS.flatMap((x) => x.fields.filter((f) => f.type !== 'heading' && f.type !== 'note' && `${f.label} ${FA[f.key ?? f.label] ?? ''} ${f.key ?? ''}`.toLowerCase().includes(needle)).map((f) => ({ x, f }))); return hits.length ? hits.map(({ x, f }, i) => <div key={i}><small className="muted">{lang === 'fa' ? x.title.fa : x.title.en}</small>{render(f, i)}</div>) : <p className="muted">No setting matches “{q}”.</p>; })() : visibleFields.map(render)}</div></div>);
}
