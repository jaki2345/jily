import { desktopCapturer, powerMonitor, screen, NativeImage } from 'electron';
import fs from 'fs';
import path from 'path';
import { getSettings } from './settings';
import { db, dayKey, kvGet } from './db';
import { shotsDir } from './paths';
import { getActive, ActiveInfo } from './activeWin';
import { recentlyRateLimited } from './ai';
import { isEco } from './perf';
import { bus } from './bus';
import { kick as kickUnderstanding } from './understanding';
import { redact } from '../shared/redact';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const tick1 = () => new Promise<void>((r) => setImmediate(r));
const SELF = /^(contextjelly|electron)(\.exe)?$/i;
const p2 = (n: number) => String(n).padStart(2, '0');

function ahash(img: NativeImage): string {
  const b = img.resize({ width: 16, height: 16 }).toBitmap();
  const g: number[] = [];
  for (let i = 0; i + 3 < b.length; i += 4) g.push((b[i] + b[i + 1] * 2 + b[i + 2]) / 4);
  const avg = g.reduce((a, c) => a + c, 0) / (g.length || 1);
  return g.map((v) => (v > avg ? '1' : '0')).join('');
}
const hamming = (a: string, b: string) => { let d = 0; for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) d++; return d; };

export function isExcluded(w: ActiveInfo): boolean {
  const c = getSettings().capture;
  const app = w.app.toLowerCase();
  if (c.excludeApps.some((x) => x.trim() && app === x.trim().toLowerCase())) return true;
  const t = w.title.toLowerCase();
  return c.privateKeywords.some((k) => k.trim() && t.includes(k.trim().toLowerCase()));
}

class CaptureService {
  private timer: NodeJS.Timeout | null = null;
  private paused = false;
  private lastKey = ''; private lastSeen = ''; private changedAt = 0; private pendingSwitch = false;
  private lastShot = 0; private lastHash = ''; private busy = false;
  idle = false;

  start() {
    this.paused = kvGet<boolean>('capture.paused', false);
    this.timer = setInterval(() => void this.tick(), 4000);
  }
  stop() { if (this.timer) clearInterval(this.timer); }
  isPaused() { return this.paused || !getSettings().capture.enabled; }
  setPaused(v: boolean) {
    this.paused = v;
    db.prepare("INSERT INTO kv(key,value) VALUES('capture.paused',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(v));
    bus.emit('capture-status', this.status());
  }
  private guestTimer: NodeJS.Timeout | null = null;
  pauseFor(min: number) { this.setPaused(true); if (this.guestTimer) clearTimeout(this.guestTimer); this.guestTimer = setTimeout(() => this.setPaused(false), min * 60_000); }
  status() { return { paused: this.isPaused(), idle: this.idle, enabled: getSettings().capture.enabled, lastShot: this.lastShot }; }

  private async tick() {
    const s = getSettings().capture;
    if (this.busy || this.isPaused()) return;
    this.idle = powerMonitor.getSystemIdleTime() >= s.idleSec;
    if (this.idle) return;
    const w = await getActive(0);
    if (!w || SELF.test(w.app) || isExcluded(w)) { this.lastSeen = ''; return; }
    const key = `${w.app}|${w.title}`, now = Date.now();
    if (key !== this.lastSeen) { this.lastSeen = key; this.changedAt = now; this.pendingSwitch = true; }
    const interval = s.intervalMin * 60_000 * (recentlyRateLimited() ? 2 : 1) * (isEco() ? 2 : 1);
    const switched = s.onWindowSwitch && this.pendingSwitch && now - this.changedAt >= 3000 && now - this.lastShot >= 8000;
    if (switched || now - this.lastShot >= interval) { this.pendingSwitch = false; await this.capture(w, key); }
  }

  async captureNow() {
    const w = await getActive(0);
    if (!w || isExcluded(w)) return false;
    await this.capture(w, `${w.app}|${w.title}`, true);
    return true;
  }

  /** Wait until the mouse has been still for a moment, so grabbing the screen never makes the pointer stutter while you move it. */
  private async waitForStill(maxMs = 15000) {
    if (!getSettings().capture.waitForStill) return;
    let last = screen.getCursorScreenPoint(), still = 0; const t0 = Date.now();
    while (Date.now() - t0 < maxMs && still < 450) {
      await sleep(100); const p = screen.getCursorScreenPoint();
      if (p.x === last.x && p.y === last.y) still += 100; else { still = 0; last = p; }
    }
  }

  private async capture(w0: ActiveInfo, key0: string, force = false) {
    this.busy = true;
    try {
      const s = getSettings().capture;
      await this.waitForStill();
      // the window may have changed while we waited: re-check it (and the exclusion rules) right before capturing
      const w = (await getActive(0)) || w0;
      if (SELF.test(w.app) || isExcluded(w)) return;
      const key = `${w.app}|${w.title}`; void key0;
      const pt = w.bounds ? { x: w.bounds.x + w.bounds.width / 2, y: w.bounds.y + w.bounds.height / 2 } : screen.getCursorScreenPoint();
      const disp = screen.getDisplayNearestPoint(pt);
      const full = disp.size.width * disp.scaleFactor;
      const width = Math.min(s.width, Math.round(full));
      const height = Math.round(width * (disp.size.height / disp.size.width));
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width, height } });
      const src = sources.find((x) => x.display_id === String(disp.id)) || sources[0];
      if (!src || src.thumbnail.isEmpty()) return;
      await tick1();                                   // let the app breathe between the heavy steps
      const hash = ahash(src.thumbnail);
      // perceptual-hash dedupe: identical consecutive screenshots of the same window are skipped
      if (!force && key === this.lastKey && this.lastHash && hamming(hash, this.lastHash) <= s.similarity) { this.lastShot = Date.now(); return; }
      this.lastKey = key; this.lastHash = hash; this.lastShot = Date.now();
      const d = new Date();
      const dir = path.join(shotsDir(), dayKey(d)); await fs.promises.mkdir(dir, { recursive: true });
      const file = path.join(dir, `${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}.jpg`);
      await tick1(); const jpg = src.thumbnail.toJPEG(s.quality); await tick1();
      await fs.promises.writeFile(file, jpg);
      db.prepare('INSERT INTO understandings(ts,app,title,shot,hash,status) VALUES(?,?,?,?,?,?)').run(Date.now(), w.app, s.redact ? redact(w.title) : w.title, file, hash, 'pending');
      bus.emit('shot');
      bus.emit('data-changed');
      kickUnderstanding();
    } catch (e) { bus.emit('log', 'capture failed', String(e)); }
    finally { this.busy = false; }
  }
}
export const capture = new CaptureService();

// ---- retention ----
function dirSize(dir: string): number {
  let n = 0;
  try { for (const f of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, f.name); n += f.isDirectory() ? dirSize(p) : fs.statSync(p).size; } } catch { /* empty */ }
  return n;
}
export function storageUsage() {
  const dbSize = (() => { try { return fs.statSync((db.name)).size; } catch { return 0; } })();
  return { screenshots: dirSize(shotsDir()), db: dbSize, events: (db.prepare('SELECT COUNT(*) c FROM understandings').get() as any).c, shots: (db.prepare('SELECT COUNT(*) c FROM understandings WHERE shot IS NOT NULL').get() as any).c };
}
export function cleanup(force = false) {
  const c = getSettings().capture;
  if (!force && !c.autoCleanup) return { shots: 0, events: 0 };
  const shotCut = Date.now() - c.keepShotDays * 86400000, evCut = Date.now() - c.keepUnderstandDays * 86400000;
  let shots = 0;
  for (const r of db.prepare('SELECT id, shot FROM understandings WHERE shot IS NOT NULL AND ts < ?').all(shotCut) as any[]) {
    try { fs.unlinkSync(r.shot); } catch { /* gone */ }
    db.prepare('UPDATE understandings SET shot=NULL WHERE id=?').run(r.id); shots++;
  }
  const old = db.prepare('SELECT id, shot FROM understandings WHERE ts < ?').all(evCut) as any[];
  for (const r of old) { if (r.shot) try { fs.unlinkSync(r.shot); } catch { /* gone */ } }
  db.prepare('DELETE FROM embeddings WHERE uid IN (SELECT id FROM understandings WHERE ts < ?)').run(evCut);
  db.prepare('DELETE FROM understandings WHERE ts < ?').run(evCut);
  db.prepare('DELETE FROM chat WHERE ts < ?').run(Date.now() - getSettings().chat.historyDays * 86400000);
  return { shots, events: old.length };
}
export function clearAllShots() {
  let n = 0;
  for (const r of db.prepare('SELECT id, shot FROM understandings WHERE shot IS NOT NULL').all() as any[]) { try { fs.unlinkSync(r.shot); } catch { /* gone */ } n++; }
  db.prepare('UPDATE understandings SET shot=NULL').run();
  return n;
}


