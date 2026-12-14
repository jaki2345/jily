import { useEffect, useState } from 'react';
import { inv, on } from '../api';
import { I } from '../components/ui';

const mb = (n: number) => (n > 1e9 ? (n / 1e9).toFixed(2) + ' GB' : (n / 1e6).toFixed(1) + ' MB');
const dot = (ok: boolean | null) => <i style={{ display: 'inline-block', width: 9, height: 9, borderRadius: '50%', marginInlineEnd: 8, background: ok === null ? 'var(--muted)' : ok ? '#34d399' : 'var(--danger)' }} />;
export default function Health() {
  const [h, setH] = useState<any>(null); const [ai, setAi] = useState(''); const [upd, setUpd] = useState<any>(null); const [msg, setMsg] = useState('');
  useEffect(() => { const f = () => inv('health:get').then(setH); f(); const t = setInterval(f, 3000); inv('update:status').then(setUpd); const off = on('update:status', setUpd); return () => { clearInterval(t); off(); }; }, []);
  if (!h) return null;
  const q = Object.fromEntries(h.queue.map((r: any) => [r.status, r.c])); const stale = h.lastEventTs ? Date.now() - h.lastEventTs : null;
  return (<div className="today page"><h1>System health</h1><div className="muted">v{h.version} · Electron {h.electron} · up {h.uptimeMin} min</div>
    <div className="grid">
      <div className="card-box"><h3>{dot(!h.capture.paused)}Capture</h3><div className="kv"><b>State</b><span>{h.capture.paused ? 'Paused' : h.capture.idle ? 'Idle (no input)' : 'Active'}</span></div><div className="kv"><b>Last record</b><span>{h.lastEventTs ? `${Math.round((stale ?? 0) / 60000)} min ago` : 'none yet'}</span></div>
        <div className="row"><button className="ghost sm" onClick={() => inv('capture:toggle')}>{h.capture.paused ? 'Resume' : 'Pause'}</button><button className="ghost sm" onClick={() => inv('capture:guest', 30)}>Guest mode 30 min</button></div></div>
      <div className="card-box"><h3>{dot((q.failed || 0) === 0)}Analysis queue</h3><div className="kv"><b>Pending</b><span>{q.pending || 0}</span></div><div className="kv"><b>Done</b><span>{q.done || 0}</span></div><div className="kv"><b>Failed</b><span>{q.failed || 0}</span></div>
        {(q.failed || 0) > 0 && <button className="ghost sm" onClick={() => inv('capture:retry')}>Retry failed</button>}</div>
      <div className="card-box"><h3>{dot(h.usage.last_error ? false : null)}AI connection</h3><div className="kv"><b>Calls today</b><span>{h.usage.calls} ({h.usage.tokens.toLocaleString()} tokens)</span></div><div className="kv"><b>Rate limits</b><span>{h.usage.rate_limits}</span></div><div className="kv"><b>Last error</b><span>{h.usage.last_error ? `${new Date(h.usage.last_error_ts).toLocaleTimeString()} — ${String(h.usage.last_error).slice(0, 120)}` : 'none'}</span></div>
        <div className="row"><button className="ghost sm" onClick={async () => { setAi('Testing…'); const r = await inv('ai:test', 'primary'); setAi(r.ok ? `✓ ${r.ms} ms` : `✗ ${r.error}`); }}>Test connection</button><small className="muted">{ai}</small></div></div>
      <div className="card-box"><h3>{dot(h.cpu < 25)}Resources</h3><div className="kv"><b>CPU</b><span>{h.cpu}%</span></div><div className="kv"><b>Memory</b><span>{h.memMB} MB</span></div><div className="kv"><b>Screenshots</b><span>{mb(h.storage.screenshots)}</span></div><div className="kv"><b>Database</b><span>{mb(h.storage.db)}</span></div></div>
      <div className="card-box"><h3>{dot(h.shortcutFailures.length === 0)}Shortcuts</h3>{h.shortcutFailures.length ? <small className="warn">Not registered: {h.shortcutFailures.join(', ')}</small> : <small className="muted">All global shortcuts registered.</small>}</div>
      <div className="card-box"><h3>{dot(upd?.state === 'error' ? false : null)}Updates</h3><div className="kv"><b>Status</b><span>{upd?.state}{upd?.version ? ` · v${upd.version}` : ''}{upd?.progress ? ` · ${upd.progress}%` : ''}{upd?.error ? ` · ${upd.error}` : ''}</span></div>
        <div className="row wrap"><button className="ghost sm" onClick={() => inv('update:check')}><I.refresh size={13} />Check now</button>{upd?.state === 'available' && <button className="sm" onClick={() => inv('update:download')}>Download</button>}{upd?.state === 'ready' && <button className="sm" onClick={() => inv('update:install')}>Restart & install</button>}</div></div>
    </div>
    <div className="card-box"><div className="row"><h3>Data safety</h3><span className="grow" /><button className="ghost sm" onClick={async () => setMsg((await inv('backup:create')) ? 'Backup saved.' : '')}><I.download size={13} />Back up database</button><button className="ghost sm" onClick={() => inv('backup:restore')}>Restore…</button><button className="ghost sm" onClick={() => inv('log:open')}><I.file size={13} />Open logs</button><button className="ghost sm" onClick={() => { void navigator.clipboard.writeText(`ContextJelly ${h.version} (Electron ${h.electron})\nCPU ${h.cpu}% · RAM ${h.memMB} MB · queue ${JSON.stringify(h.queue)}\nLast error: ${h.usage.last_error || 'none'}\n\n${h.log}`); setMsg('Diagnostics copied (secrets are masked).'); }}>Copy diagnostics</button></div><small className="muted">{msg}</small>
      <h4>Recent log</h4><div className="logbox">{h.log || 'Log is empty.'}</div></div></div>);
}
