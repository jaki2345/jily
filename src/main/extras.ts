import { app, dialog } from 'electron';
import fs from 'fs';
import { db, dayKey, dayRange, kvGet, kvSet, closeDb } from './db';
import { dbFile } from './paths';
import { complete } from './ai';
import { extractJson } from './understanding';
import { timeline } from './rewind';
import { keywordSearch, formatEvent, snippet } from './memory';
import { growthInfo } from './growth';
import { getSettings, patchSettings } from './settings';
import { capture, storageUsage } from './capture';
import { getUsage } from './ai';
import { updateStatus } from './updater';
import { failed as shortcutFailures } from './shortcuts';
import { logTail } from './log';
import { redact } from '../shared/redact';
import { execFile } from 'child_process';
import { getFocus } from './focus';
import { isLite } from './perf';
import { addReminder } from './scheduler';

// ---------- dashboard ----------
let sumCache: { at: number; text: string } | null = null;
export function dashboard() {
  const day = dayKey(); const [a, b] = dayRange(day);
  const tl = timeline(day);
  const done = (db.prepare("SELECT COUNT(*) c FROM tasks WHERE status='done' AND done_ts BETWEEN ? AND ?").get(a, b) as any).c;
  const open = (db.prepare("SELECT COUNT(*) c FROM tasks WHERE status='open'").get() as any).c;
  const projects = db.prepare("SELECT project, COUNT(*) c FROM hourly WHERE hour LIKE ? AND project IS NOT NULL AND project!='' GROUP BY project ORDER BY c DESC LIMIT 5").all(`${day}%`);
  const recent = (db.prepare("SELECT id, ts, app, title, activity, summary FROM understandings WHERE status!='failed' ORDER BY ts DESC LIMIT 8").all() as any[]);
  const minutes = tl.apps.reduce((s, x) => s + x.minutes, 0);
  return { day, minutes, apps: tl.apps.slice(0, 6), eventCount: tl.events.length, open, done, projects, recent, growth: growthInfo(), capture: capture.status(), resume: morningBrief(), focus: getFocus() };
}
export async function daySummary(force = false) {
  if (!force && sumCache && Date.now() - sumCache.at < 10 * 60_000) return sumCache.text;
  const tl = timeline(dayKey());
  if (!tl.events.length) return '';
  const lines = tl.events.slice(-120).map(formatEvent).join('\n');
  const t = await complete({ purpose: 'report', maxTokens: 500, messages: [{ role: 'user', content: `In ${getSettings().rewind.language === 'fa' ? 'Persian' : 'English'}, write 3 short sentences describing the user's day so far, based on these records. No headings.\n${lines}` }] });
  sumCache = { at: Date.now(), text: t }; return t;
}

// ---------- global search ----------
export function searchAll(q: string) {
  q = q.trim(); if (q.length < 2) return [];
  const like = `%${q.toLowerCase()}%`; const out: any[] = [];
  for (const e of keywordSearch(q, 5)) out.push({ type: 'event', title: `${e.app} — ${e.activity || e.title}`, sub: (snippet(e.ocr, q) ? '“' + snippet(e.ocr, q) + '” · ' : '') + new Date(e.ts).toLocaleString(), nav: { route: 'chat', prefill: `What was I doing around ${new Date(e.ts).toLocaleString()}?`, autoSend: true } });
  for (const t of db.prepare('SELECT id, title FROM tasks WHERE LOWER(title) LIKE ? LIMIT 4').all(like) as any[]) out.push({ type: 'task', title: t.title, sub: 'Task', nav: { route: 'tasks' } });
  for (const r of db.prepare('SELECT day FROM reports WHERE LOWER(md) LIKE ? ORDER BY day DESC LIMIT 3').all(like) as any[]) out.push({ type: 'report', title: `Report ${r.day}`, sub: 'Rewind', nav: { route: 'rewind', day: r.day } });
  return out.slice(0, 10);
}

// ---------- task prioritization ----------
export async function prioritizeTasks() {
  const tasks = db.prepare("SELECT id, title, due FROM tasks WHERE status='open' LIMIT 40").all() as any[];
  if (tasks.length < 2) return 0;
  const out = await complete({ purpose: 'suggest', maxTokens: 900, messages: [{ role: 'user', content: `Now: ${new Date().toString()}.\nPrioritize these tasks. Reply ONLY a JSON array: [{"id": number, "priority": 1|2|3 (1=do first), "note": string (<=10 words, e.g. when to do it)}].\n${tasks.map((t) => `${t.id}: ${t.title}${t.due ? ` (due ${new Date(t.due).toLocaleString()})` : ''}`).join('\n')}` }] });
  const m = out.match(/\[[\s\S]*\]/); if (!m) return 0;
  let n = 0;
  try { for (const r of JSON.parse(m[0])) { if (typeof r.id === 'number') { db.prepare('UPDATE tasks SET priority=?, note=? WHERE id=?').run(Math.min(3, Math.max(1, Number(r.priority) || 2)), String(r.note || '').slice(0, 80), r.id); n++; } } } catch { /* ignore */ }
  return n;
}

// ---------- hourly summaries + project detection (hierarchical memory) ----------
let hourBusy = false;
export async function summarizeHours() {
  if (hourBusy) return; hourBusy = true;
  try {
    const cur = new Date(); cur.setMinutes(0, 0, 0);
    const rows = db.prepare("SELECT strftime('%Y-%m-%d %H', ts/1000, 'unixepoch', 'localtime') h, COUNT(*) c FROM understandings WHERE status='done' AND ts < ? GROUP BY h HAVING c >= 2 ORDER BY h DESC LIMIT 30").all(cur.getTime()) as any[];
    let n = 0;
    for (const r of rows) {
      if (n >= 3) break;
      if (db.prepare('SELECT 1 FROM hourly WHERE hour=?').get(r.h)) continue;
      const [d, h] = r.h.split(' '); const [y, mo, da] = d.split('-').map(Number);
      const from = new Date(y, mo - 1, da, Number(h)).getTime();
      const ev = db.prepare("SELECT * FROM understandings WHERE ts BETWEEN ? AND ? AND status='done' ORDER BY ts").all(from, from + 3600_000 - 1) as any[];
      const out = await complete({ purpose: 'suggest', maxTokens: 400, messages: [{ role: 'user', content: `Summarize what the user did in this hour in 2 sentences and name the project or topic (2-3 words). Reply ONLY JSON {"summary": string, "project": string}.\n${ev.map(formatEvent).join('\n')}` }] });
      const j = extractJson(out);
      db.prepare('INSERT OR REPLACE INTO hourly(hour,summary,project,ts) VALUES(?,?,?,?)').run(r.h, String(j?.summary ?? out).slice(0, 500), String(j?.project ?? '').slice(0, 60), Date.now()); n++;
    }
  } catch { /* retried later */ } finally { hourBusy = false; }
}
export function hourlyContext(q: string): string[] {
  const terms = q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((t) => t.length >= 3).slice(0, 6);
  if (!terms.length) return [];
  const where = terms.map(() => '(LOWER(summary) LIKE ? OR LOWER(project) LIKE ?)').join(' OR ');
  const rows = db.prepare(`SELECT * FROM hourly WHERE ${where} ORDER BY hour DESC LIMIT 6`).all(...terms.flatMap((t) => [`%${t}%`, `%${t}%`])) as any[];
  return rows.map((r) => `[${r.hour}:00] (${r.project || 'general'}) ${r.summary}`);
}

// ---------- achievements ----------
export function achievements() {
  const n = (q: string) => (db.prepare(q).get() as any).c as number;
  const g = growthInfo();
  const stats = {
    events: n('SELECT COUNT(*) c FROM understandings'), tasksDone: n("SELECT COUNT(*) c FROM tasks WHERE status='done'"),
    days: n("SELECT COUNT(DISTINCT date(ts/1000,'unixepoch','localtime')) c FROM understandings"), chats: n("SELECT COUNT(*) c FROM chat WHERE role='user'"),
    voice: kvGet<number>('voice.sessions', 0),
  };
  const B = (id: string, title: string, desc: string, v: number, goal: number) => ({ id, title, desc, value: Math.min(v, goal), goal, unlocked: v >= goal });
  return { level: g.level, points: g.points, nextAt: g.nextAt, stats, badges: [
    B('first', 'First light', 'Capture your first moment', stats.events, 1), B('hundred', 'Memory keeper', 'Remember 100 moments', stats.events, 100),
    B('thousand', 'Deep sea archive', 'Remember 1,000 moments', stats.events, 1000), B('tasks', 'Finisher', 'Complete 10 tasks', stats.tasksDone, 10),
    B('week', 'Regular', 'Use ContextJelly on 7 different days', stats.days, 7), B('chat', 'Curious', 'Ask 25 questions', stats.chats, 25), B('voice', 'Talkative', 'Have 3 voice conversations', stats.voice, 3),
  ] };
}

// ---------- jelly skins ----------
const SKIN_KEYS = ['shape', 'bellWidth', 'bellHeight', 'tentacleLength', 'tentacleCount', 'tentacleCurl', 'theme', 'bellColor', 'glowColor', 'eyeColor', 'blushColor', 'face', 'sparkles', 'tentacleStyle', 'oralArms', 'tentacleColor', 'gradient', 'glowIntensity', 'size'];
export async function exportSkin() {
  const j: any = getSettings().jelly; const skin: any = { app: 'ContextJelly-skin', v: 1 };
  SKIN_KEYS.forEach((k) => (skin[k] = j[k]));
  const r = await dialog.showSaveDialog({ defaultPath: 'my-jelly-skin.json', filters: [{ name: 'Jelly skin', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return false; fs.writeFileSync(r.filePath, JSON.stringify(skin, null, 2)); return true;
}
export async function importSkin() {
  const r = await dialog.showOpenDialog({ filters: [{ name: 'Jelly skin', extensions: ['json'] }], properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return false;
  const s = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')); if (s.app !== 'ContextJelly-skin') throw new Error('Not a ContextJelly skin file');
  const out: any = {}; const cur: any = getSettings().jelly;
  for (const k of SKIN_KEYS) if (k in s && typeof s[k] === typeof cur[k]) out[k] = s[k];
  patchSettings({ jelly: out }); return true;
}

// ---------- backup / restore ----------
export async function backupData() {
  const r = await dialog.showSaveDialog({ defaultPath: `contextjelly-backup-${dayKey()}.db`, filters: [{ name: 'ContextJelly backup', extensions: ['db'] }] });
  if (r.canceled || !r.filePath) return false; await db.backup(r.filePath); return true;
}
export async function restoreData() {
  const r = await dialog.showOpenDialog({ filters: [{ name: 'ContextJelly backup', extensions: ['db'] }], properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return false;
  const ok = await dialog.showMessageBox({ type: 'warning', message: 'Replace all current data with this backup?', detail: 'Screenshots are not part of backups. The app restarts.', buttons: ['Cancel', 'Restore'], defaultId: 0, cancelId: 0 });
  if (ok.response !== 1) return false;
  closeDb(); fs.copyFileSync(r.filePaths[0], dbFile()); for (const x of ['-wal', '-shm']) { try { fs.unlinkSync(dbFile() + x); } catch { /* none */ } }
  app.relaunch(); app.exit(0); return true;
}

// ---------- health ----------
export function health() {
  const m = app.getAppMetrics();
  const q = db.prepare('SELECT status, COUNT(*) c FROM understandings GROUP BY status').all() as any[];
  const last = db.prepare("SELECT ts FROM understandings ORDER BY ts DESC LIMIT 1").get() as any;
  return {
    version: app.getVersion(), packaged: app.isPackaged, electron: process.versions.electron, node: process.versions.node, uptimeMin: Math.round(process.uptime() / 60),
    cpu: Math.round(m.reduce((s, x) => s + x.cpu.percentCPUUsage, 0) * 10) / 10, memMB: Math.round(m.reduce((s, x) => s + x.memory.workingSetSize, 0) / 1024),
    capture: capture.status(), lastEventTs: last?.ts ?? null, queue: q, usage: getUsage(), storage: storageUsage(), shortcutFailures, update: updateStatus,
    log: redact(logTail(40)),
  };
}
export const markVoiceSession = () => kvSet('voice.sessions', kvGet<number>('voice.sessions', 0) + 1);

// ---------- long-term memory: daily + monthly summaries ----------
const DAY = 864e5;
let longBusy = false;
export async function summarizeDays() {
  if (!getSettings().memory.longTerm || longBusy || isLite()) return; longBusy = true;
  try {
    const today = dayKey(); let n = 0;
    const days = db.prepare("SELECT DISTINCT date(ts/1000,'unixepoch','localtime') d FROM understandings WHERE status='done' ORDER BY d DESC LIMIT 60").all() as any[];
    for (const { d } of days) {
      if (d >= today || n >= 2) continue; if (db.prepare('SELECT 1 FROM daily WHERE day=?').get(d)) continue;
      const hours = db.prepare('SELECT hour, summary, project FROM hourly WHERE hour LIKE ? ORDER BY hour').all(`${d}%`) as any[];
      const rep = (db.prepare('SELECT md FROM reports WHERE day=?').get(d) as any)?.md as string | undefined;
      const [a, b] = dayRange(d);
      const src = hours.length ? hours.map((h) => `${h.hour}:00 (${h.project || '-'}) ${h.summary}`).join('\n') : rep ? rep.slice(0, 1800) : (db.prepare("SELECT * FROM understandings WHERE ts BETWEEN ? AND ? AND status='done' ORDER BY ts LIMIT 60").all(a, b) as any[]).map(formatEvent).join('\n');
      if (!src) continue;
      const out = await complete({ purpose: 'suggest', maxTokens: 400, messages: [{ role: 'user', content: `Summarize this day in 3-4 sentences (what was worked on, which projects, notable results). Plain text.\n${src}` }] });
      db.prepare('INSERT OR REPLACE INTO daily(day,summary,ts) VALUES(?,?,?)').run(d, out.slice(0, 700), Date.now()); n++;
    }
    const thisMonth = today.slice(0, 7);
    for (const m of db.prepare("SELECT substr(day,1,7) m, COUNT(*) c FROM daily GROUP BY m HAVING c >= 3").all() as any[]) {
      if (m.m >= thisMonth || db.prepare('SELECT 1 FROM monthly WHERE month=?').get(m.m)) continue;
      const rows = db.prepare('SELECT day, summary FROM daily WHERE day LIKE ? ORDER BY day').all(`${m.m}%`) as any[];
      const out = await complete({ purpose: 'suggest', maxTokens: 500, messages: [{ role: 'user', content: `Summarize this month in 5-6 sentences: main projects, themes, progress.\n${rows.map((r) => `${r.day}: ${r.summary}`).join('\n')}`.slice(0, 9000) }] });
      db.prepare('INSERT OR REPLACE INTO monthly(month,summary,ts) VALUES(?,?,?)').run(m.m, out.slice(0, 900), Date.now()); break;
    }
  } catch { /* retried later */ } finally { longBusy = false; }
}
export function longTermContext(q: string, tw: { from: number; to: number } | null): string[] {
  if (!getSettings().memory.longTerm) return [];
  if (tw) {
    const a = dayKey(tw.from), b = dayKey(tw.to);
    return [...(db.prepare('SELECT month, summary FROM monthly WHERE month BETWEEN ? AND ?').all(a.slice(0, 7), b.slice(0, 7)) as any[]).map((r) => `[month ${r.month}] ${r.summary}`),
      ...(db.prepare('SELECT day, summary FROM daily WHERE day BETWEEN ? AND ? ORDER BY day LIMIT 40').all(a, b) as any[]).map((r) => `[${r.day}] ${r.summary}`)];
  }
  const terms = q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((t) => t.length >= 3).slice(0, 6); if (!terms.length) return [];
  const w = terms.map(() => 'LOWER(summary) LIKE ?').join(' OR '), args = terms.map((t) => `%${t}%`);
  return [...(db.prepare(`SELECT day, summary FROM daily WHERE ${w} ORDER BY day DESC LIMIT 4`).all(...args) as any[]).map((r) => `[${r.day}] ${r.summary}`),
    ...(db.prepare(`SELECT month, summary FROM monthly WHERE ${w} ORDER BY month DESC LIMIT 2`).all(...args) as any[]).map((r) => `[month ${r.month}] ${r.summary}`)];
}

// ---------- projects ----------
const hourMs = (h: string) => { const [d, hh] = h.split(' '); const [y, m, da] = d.split('-').map(Number); return new Date(y, m - 1, da, Number(hh)).getTime(); };
export function projectsList() {
  return db.prepare("SELECT MIN(project) name, COUNT(*) hours, MAX(hour) last, MIN(hour) first FROM hourly WHERE project IS NOT NULL AND TRIM(project)!='' GROUP BY LOWER(TRIM(project)) ORDER BY hours DESC LIMIT 100").all();
}
export function projectDetail(name: string) {
  const rows = db.prepare('SELECT hour, summary FROM hourly WHERE LOWER(TRIM(project))=LOWER(TRIM(?)) ORDER BY hour DESC LIMIT 120').all(name) as any[];
  const apps = new Map<string, number>(), titles = new Map<string, number>();
  for (const r of rows.slice(0, 40)) for (const e of db.prepare("SELECT app, title FROM understandings WHERE ts BETWEEN ? AND ? AND status='done'").all(hourMs(r.hour), hourMs(r.hour) + 3600_000 - 1) as any[]) {
    apps.set(e.app, (apps.get(e.app) || 0) + 1); if (e.title) titles.set(e.title, (titles.get(e.title) || 0) + 1);
  }
  const perDay = new Map<string, number>(); rows.forEach((r) => perDay.set(r.hour.slice(0, 10), (perDay.get(r.hour.slice(0, 10)) || 0) + 1));
  const top = (m: Map<string, number>, n: number) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => ({ name: k, count: v }));
  const tasks = db.prepare("SELECT id, title, status FROM tasks WHERE LOWER(title) LIKE ? ORDER BY created DESC LIMIT 12").all(`%${name.toLowerCase()}%`);
  return { name, hours: rows.length, apps: top(apps, 6), titles: top(titles, 8), perDay: [...perDay.entries()].sort().slice(-14), tasks, timeline: rows.slice(0, 20) };
}
export async function exportProjectsCsv() {
  const rows = db.prepare("SELECT project, substr(hour,1,10) day, COUNT(*) hours FROM hourly WHERE project IS NOT NULL AND TRIM(project)!='' GROUP BY LOWER(TRIM(project)), day ORDER BY day, project").all() as any[];
  const r = await dialog.showSaveDialog({ defaultPath: 'contextjelly-projects.csv', filters: [{ name: 'CSV', extensions: ['csv'] }] });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, '\ufeffproject,day,hours\n' + rows.map((x) => `"${String(x.project).replace(/"/g, '""')}",${x.day},${x.hours}`).join('\n')); return true;
}

// ---------- habits ----------
const SYS = /explorer|searchhost|shellexperience|contextjelly|electron|taskmgr|lockapp|applicationframehost/i;
export function detectHabit(): { app: string; hr: number } | null {
  const ignore = kvGet<string[]>('habit.ignore', []), offered = kvGet<string[]>('habit.offered', []);
  const rows = db.prepare("SELECT app, CAST(strftime('%H', ts/1000,'unixepoch','localtime') AS INTEGER) hr, COUNT(DISTINCT date(ts/1000,'unixepoch','localtime')) days FROM understandings WHERE ts > ? AND app != '' GROUP BY app, hr HAVING days >= 6 ORDER BY days DESC LIMIT 12").all(Date.now() - 14 * DAY) as any[];
  const hit = rows.find((r) => !SYS.test(r.app) && !ignore.includes(`${r.app}|${r.hr}`) && !offered.includes(`${r.app}|${r.hr}`));
  return hit ? { app: hit.app, hr: hit.hr } : null;
}
export function habitAction(kind: 'accept' | 'never', h: { app: string; hr: number }) {
  const key = `${h.app}|${h.hr}`;
  if (kind === 'never') kvSet('habit.ignore', [...kvGet<string[]>('habit.ignore', []), key]);
  else { kvSet('habit.offered', [...kvGet<string[]>('habit.offered', []), key]); const d = new Date(); d.setHours(h.hr, 0, 0, 0); if (d.getTime() < Date.now()) d.setDate(d.getDate() + 1); addReminder(`${h.app.replace(/\.exe$/i, '')}`, d.getTime(), 'daily'); }
}

// ---------- morning "continue where you left off" ----------
export function morningBrief(): { text: string; prompt: string } | null {
  const [t0] = dayRange(dayKey());
  const last = db.prepare("SELECT * FROM understandings WHERE status!='failed' AND ts < ? ORDER BY ts DESC LIMIT 1").get(t0) as any;
  const tasks = db.prepare("SELECT title FROM tasks WHERE status='open' ORDER BY COALESCE(priority,2), created DESC LIMIT 3").all() as any[];
  if (!last && !tasks.length) return null;
  const fa = getSettings().appearance.language === 'fa'; const parts: string[] = [];
  if (last) parts.push(fa ? `آخرین بار (${new Date(last.ts).toLocaleString('fa-IR')}) در ${String(last.app).replace(/\.exe$/i, '')} بودی: ${last.activity || last.title}.` : `Last time (${new Date(last.ts).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}) you were in ${String(last.app).replace(/\.exe$/i, '')}: ${last.activity || last.title}.`);
  if (tasks.length) parts.push((fa ? 'کارهای باز: ' : 'Open: ') + tasks.map((t) => t.title).join(' · '));
  return { text: parts.join(' ').slice(0, 280), prompt: fa ? 'کار قبلی من کجا مانده بود و از کجا ادامه بدهم؟' : 'Where did I stop last time, and what should I continue with?' };
}

// ---------- desktop bar data + jump back to an app ----------
export function barData() {
  const task = db.prepare("SELECT title FROM tasks WHERE status='open' ORDER BY COALESCE(priority,2), COALESCE(due, 9e15), created LIMIT 1").get() as any;
  const last = db.prepare("SELECT app, activity, title, ts FROM understandings WHERE ts > ? ORDER BY ts DESC LIMIT 1").get(dayRange(dayKey())[0]) as any;
  const mins = last ? timeline(dayKey()).apps.find((a) => a.app === last.app)?.minutes ?? 0 : 0;
  const total = timeline(dayKey()).apps.reduce((s, a) => s + a.minutes, 0);
  return { task: task?.title ?? null, app: last ? String(last.app).replace(/\.exe$/i, '') : null, activity: last?.activity || last?.title || null, appMinutes: mins, totalMinutes: total, focus: getFocus() };
}
export function focusApp(id: number): Promise<boolean> {
  const r = db.prepare('SELECT app, title FROM understandings WHERE id=?').get(id) as any;
  if (!r || process.platform !== 'win32') return Promise.resolve(false);
  const script = `Add-Type @"
using System;using System.Runtime.InteropServices;
public class W{[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int n);}
"@
$n=$env:CJ_APP -replace '\.exe$',''
$p=Get-Process -Name $n -ErrorAction SilentlyContinue | Where-Object {$_.MainWindowHandle -ne 0} | Sort-Object { $_.MainWindowTitle -like "*$($env:CJ_TITLE)*" } -Descending | Select-Object -First 1
if($p){[void][W]::ShowWindow($p.MainWindowHandle,9);[void][W]::SetForegroundWindow($p.MainWindowHandle);'ok'}`;
  return new Promise((res) => execFile('powershell.exe', ['-NoProfile', '-Command', script], { env: { ...process.env, CJ_APP: r.app, CJ_TITLE: String(r.title).slice(0, 40).replace(/[*?\[\]]/g, '') }, timeout: 6000, windowsHide: true }, (e, out) => res(!e && /ok/.test(out))));
}
