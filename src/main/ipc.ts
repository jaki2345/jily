import { ipcMain, dialog, shell, app, nativeImage, Menu } from 'electron';
import fs from 'fs';
import path from 'path';
import { db, dayKey, closeDb } from './db';
import { getSettings, patchSettings, setSetting, resetSection } from './settings';
import { setSecret, hasSecret, maskedSecret } from './secrets';
import { testConnection, listModels, getUsage } from './ai';
import { capture, storageUsage, cleanup, clearAllShots } from './capture';
import { retryFailed } from './understanding';
import { sendChat, stopChat, emergencyStop, getActionLog, listSkills } from './agent';
import { listTasks, addTask, setTaskDone, deleteTask, getTask } from './tasks';
import { addReminder, listReminders, deleteReminder, Repeat } from './scheduler';
import { daysWithEvents, timeline, generateReport, getReport, lastReportDay } from './rewind';
import { growthInfo, addPoints } from './growth';
import { dataDir, setDataDir, defaultDir, shotsDir, reportsDir } from './paths';
import { showMain, togglePalette, closePalette, closeCard, getAvatar, setAvatarInteractive, avatarDrag, avatarDragEnd, getCurrentCard, hideAvatar } from './windows';
import { handleCardAction, pushCard } from './proactive';
import { failed as shortcutFailures } from './shortcuts';
import { bus } from './bus';
import { SHAPES, THEMES, DEFAULT_SETTINGS } from '../shared/settings';
import { formatEvent, buildContext, snippet } from './memory';
import { startFocus, stopFocus, getFocus } from './focus';
import { isEco } from './perf';
import { loadDemo, clearDemo } from './demo';
import { projectsList, projectDetail, exportProjectsCsv, barData, focusApp, dashboard, daySummary, searchAll, prioritizeTasks, achievements, exportSkin, importSkin, backupData, restoreData, health, markVoiceSession } from './extras';
import { generateRange } from './rewind';
import { toggleChat, chatHidden, toggleVoice, movementMenu } from './windows';
import { checkUpdates, installUpdate, downloadUpdate, updateStatus } from './updater';
import { hasPin, setPin, clearPin, verifyPin } from './lock';
import { logsDir, log } from './log';
import { kvGet, kvSet } from './db';
import { getSecret } from './secrets';

const h = (ch: string, fn: (e: Electron.IpcMainInvokeEvent, ...a: any[]) => any) => ipcMain.handle(ch, async (e, ...a) => fn(e, ...a));

function parseWhen(s: string): number | null {
  const rel = s.match(/^(\d+)\s*(m|min|h|hr)$/i);
  if (rel) return Date.now() + Number(rel[1]) * (/^h/i.test(rel[2]) ? 3600_000 : 60_000);
  const abs = s.match(/^(\d{1,2}):(\d{2})$/);
  if (abs) { const d = new Date(); d.setHours(+abs[1], +abs[2], 0, 0); if (d.getTime() < Date.now()) d.setDate(d.getDate() + 1); return d.getTime(); }
  return null;
}

import { getChatWin } from './windows';
function getChatWinSend(t: string) { const w = getChatWin(); if (!w) return; const go = () => w.webContents.send('nav:go', { route: 'chat', prefill: t, autoSend: true }); setTimeout(go, 500); }
function runCommand(text: string): string {
  const t = text.trim(); let m: RegExpMatchArray | null;
  if ((m = t.match(/^\/task\s+(.+)/i))) { addTask(m[1]); return `Task added: ${m[1]}`; }
  if ((m = t.match(/^\/remind\s+(\S+)\s+(.+)/i))) {
    const due = parseWhen(m[1]);
    if (!due) return 'Use /remind 15m text, /remind 2h text or /remind 14:30 text';
    addReminder(m[2], due); return `Reminder set: ${m[2]}`;
  }
  if ((m = t.match(/^\/guest\s*(\d+)?/i))) { capture.pauseFor(Number(m[1]) || 30); return `Guest mode: capture paused for ${Number(m[1]) || 30} min`; }
  if ((m = t.match(/^\/follow\s+(stay|cursor|window|roam)/i))) { patchSettings({ jelly: { follow: m[1].toLowerCase() === 'stay' ? 'fixed' : m[1].toLowerCase() } }); return `Jellyfish movement: ${m[1]}`; }
  if (/^\/chat/i.test(t)) { toggleChat(true); return ''; }
  if (/^\/voice/i.test(t)) { toggleVoice(); return ''; }
  if ((m = t.match(/^\/focus\s*(stop|off|\d+)?/i))) { if (m[1] && /stop|off/i.test(m[1])) { stopFocus(); return 'Focus stopped'; } if (m[1]) patchSettings({ focus: { workMin: Math.max(1, Number(m[1])) } }); startFocus(); return 'Focus started'; }
  if (/^\/pause/i.test(t)) { capture.setPaused(true); return 'Capture paused'; }
  if (/^\/resume/i.test(t)) { capture.setPaused(false); return 'Capture resumed'; }
  if (/^\/settings/i.test(t)) { showMain({ route: 'settings' }); return ''; }
  if (/^\/rewind/i.test(t)) { showMain({ route: 'rewind' }); return ''; }
  if (/^\/tasks/i.test(t)) { showMain({ route: 'tasks' }); return ''; }
  if ((m = t.match(/^\/recall\s+(.+)/i))) { showMain({ route: 'chat', prefill: `Recall: ${m[1]}`, autoSend: true }); return ''; }
  if (t) { toggleChat(true); getChatWinSend(t); }
  return '';
}

function exportAll(format: 'json' | 'md') {
  if (format === 'json') {
    const tables = ['understandings', 'tasks', 'reminders', 'chat', 'reports', 'usage', 'actionlog'];
    return JSON.stringify(Object.fromEntries(tables.map((t) => [t, db.prepare(`SELECT * FROM ${t}`).all()])), null, 2);
  }
  const ev = db.prepare('SELECT * FROM understandings ORDER BY ts').all() as any[];
  const byDay = new Map<string, string[]>();
  for (const e of ev) { const d = dayKey(e.ts); byDay.set(d, [...(byDay.get(d) || []), `- ${formatEvent(e)}`]); }
  return [...byDay.entries()].map(([d, l]) => `## ${d}\n${l.join('\n')}`).join('\n\n') || 'No data.';
}

export function registerIpc() {
  h('settings:get', () => getSettings());
  h('settings:set', (_e, p: string, v: unknown) => { setSetting(p, v); });
  h('settings:patch', (_e, p: any) => { patchSettings(p); });
  h('settings:reset', (_e, section: any) => { resetSection(section); });
  h('settings:presets', () => ({ SHAPES, THEMES, DEFAULTS: DEFAULT_SETTINGS }));

  h('secret:set', (_e, provider: string, key: string) => { setSecret(provider, key.trim()); return true; });
  h('secret:has', (_e, provider: string) => ({ has: hasSecret(provider), masked: maskedSecret(provider) }));
  h('ai:test', (_e, which: 'primary' | 'fallback') => testConnection(which));
  h('ai:models', async (_e, provider: string) => { try { return { ok: true, models: await listModels(provider) }; } catch (e: any) { return { ok: false, error: e.message }; } });
  h('ai:usage', () => getUsage());

  h('capture:status', () => capture.status());
  h('capture:toggle', () => { capture.setPaused(!capture.isPaused()); return capture.status(); });
  h('capture:now', () => capture.captureNow());
  h('capture:retry', () => { retryFailed(); return true; });
  h('capture:queue', () => (db.prepare("SELECT status, COUNT(*) c FROM understandings GROUP BY status").all()));

  h('events:list', (_e, from: number, to: number) => db.prepare('SELECT id,ts,app,title,activity,summary,status,shot IS NOT NULL AS hasShot FROM understandings WHERE ts BETWEEN ? AND ? ORDER BY ts').all(from, to));
  h('shot:thumb', (_e, id: number) => {
    const r: any = db.prepare('SELECT shot FROM understandings WHERE id=?').get(id);
    if (!r?.shot || !fs.existsSync(r.shot)) return null;
    return nativeImage.createFromPath(r.shot).resize({ width: 360 }).toDataURL();
  });

  h('chat:send', (e, text: string, agent: boolean) => sendChat(text, !!agent, e.sender));
  h('chat:stop', (_e, mid?: string) => stopChat(mid));
  h('chat:history', () => db.prepare('SELECT id,ts,role,content,meta FROM chat ORDER BY id DESC LIMIT 100').all().reverse());
  h('events:ids', (_e, ids: number[]) => ids.length ? db.prepare(`SELECT id,ts,app,title,activity,summary,shot IS NOT NULL AS hasShot FROM understandings WHERE id IN (${ids.map(() => '?').join(',')}) ORDER BY ts`).all(...ids.slice(0, 20)) : []);
  h('chat:clear', () => { db.prepare('DELETE FROM chat').run(); return true; });
  h('chat:export', async () => {
    const r = await dialog.showSaveDialog({ defaultPath: 'contextjelly-chat.md', filters: [{ name: 'Markdown', extensions: ['md'] }] });
    if (r.canceled || !r.filePath) return false;
    fs.writeFileSync(r.filePath, (db.prepare('SELECT ts,role,content FROM chat ORDER BY id').all() as any[]).map((m) => `**${m.role}** (${new Date(m.ts).toLocaleString()})\n\n${m.content}`).join('\n\n---\n\n')); return true;
  });

  h('agent:stop', () => { emergencyStop(); return true; });
  h('agent:log', () => getActionLog());
  h('agent:skills', () => listSkills());

  h('tasks:list', (_e, all?: boolean) => listTasks(!!all));
  h('tasks:add', (_e, title: string, due?: number | null) => addTask(title, due ?? null));
  h('tasks:done', (_e, id: number, done: boolean) => { setTaskDone(id, done); return true; });
  h('tasks:delete', (_e, id: number) => { deleteTask(id); return true; });
  h('tasks:get', (_e, id: number) => getTask(id));
  h('reminders:list', () => listReminders());
  h('reminders:add', (_e, title: string, due: number, repeat: Repeat, makeTask: boolean) => addReminder(title, due, repeat, makeTask));
  h('reminders:delete', (_e, id: number) => { deleteReminder(id); return true; });

  h('rewind:days', (_e, month: string) => daysWithEvents(month));
  h('rewind:get', (_e, day: string) => ({ md: getReport(day), timeline: timeline(day).apps, count: timeline(day).events.length }));
  h('rewind:generate', async (_e, day: string, tpl?: string) => generateReport(day, tpl));
  h('rewind:last', () => lastReportDay());
  h('rewind:export', async (_e, day: string) => {
    const md = getReport(day); if (!md) return false;
    const r = await dialog.showSaveDialog({ defaultPath: `contextjelly-${day}.md`, filters: [{ name: 'Markdown', extensions: ['md'] }] });
    if (r.canceled || !r.filePath) return false; fs.writeFileSync(r.filePath, md); return true;
  });
  h('rewind:openFolder', () => shell.openPath(reportsDir()));

  h('card:action', (_e, id: string, action: string) => { const c = getCurrentCard(); if (c && c.id === id) { handleCardAction(c, action); closeCard(); } });
  h('card:test', () => pushCard({ id: `test:${Date.now()}`, kind: 'model_suggestion', title: 'Test card', body: 'This is how proactive cards look. Try the buttons.', actions: [{ id: 'run', label: 'Run now' }, { id: 'later', label: 'Remind me later' }, { id: 'dismiss', label: 'Dismiss' }], payload: { prompt: 'What was I doing in the last hour?' } }, true));

  h('palette:run', (_e, text: string) => { const r = runCommand(text); closePalette(); return r; });
  h('palette:close', () => closePalette());
  h('win:main', (_e, nav?: any) => { closePalette(); showMain(nav); });
  h('win:palette', () => togglePalette());
  h('app:info', () => ({ version: app.getVersion(), packaged: app.isPackaged, dataDir: dataDir() }));
  h('app:quit', () => { app.quit(); });
  h('growth:get', () => growthInfo());
  h('shortcut:failures', () => shortcutFailures);

  // ---- new: dashboard, search, rewind ranges, tasks AI, health, updates, lock, backup, skins, achievements ----
  h('dash:get', () => dashboard());
  h('dash:summary', async (_e, force?: boolean) => { try { return { ok: true, text: await daySummary(!!force) }; } catch (e: any) { return { ok: false, error: e.message }; } });
  h('search:all', (_e, q: string) => searchAll(q));
  h('tasks:prioritize', async () => { try { return { ok: true, n: await prioritizeTasks() }; } catch (e: any) { return { ok: false, error: e.message }; } });
  h('rewind:range', async (_e, kind: 'week' | 'month', end: string) => generateRange(kind, end));
  h('achv:get', () => achievements());
  h('health:get', () => health());
  h('log:write', (_e, level: string, msg: string) => log(level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'info', `[renderer] ${String(msg).slice(0, 1500)}`));
  h('log:open', () => shell.openPath(logsDir()));
  h('update:check', async () => { await checkUpdates(); return updateStatus; });
  h('update:status', () => updateStatus);
  h('update:install', () => installUpdate());
  h('update:download', () => downloadUpdate());
  h('lock:status', () => ({ enabled: getSettings().privacy.lockEnabled && hasPin(), hasPin: hasPin() }));
  h('lock:verify', (_e, pin: string) => verifyPin(String(pin)));
  h('lock:set', (_e, pin: string) => { if (String(pin).length < 4) throw new Error('PIN must be at least 4 characters'); setPin(String(pin)); patchSettings({ privacy: { lockEnabled: true } }); return true; });
  h('lock:clear', () => { clearPin(); patchSettings({ privacy: { lockEnabled: false } }); return true; });
  h('backup:create', () => backupData());
  h('backup:restore', () => restoreData());
  h('skin:export', () => exportSkin());
  h('skin:import', async () => { try { return { ok: await importSkin() }; } catch (e: any) { return { ok: false, error: e.message }; } });
  h('onboard:get', () => kvGet<boolean>('onboarded', false));
  h('onboard:set', (_e, v: boolean) => { kvSet('onboarded', v); return true; });
  h('capture:guest', (_e, min: number) => { capture.pauseFor(Math.max(1, Math.min(240, Number(min) || 30))); return true; });

  h('demo:load', () => loadDemo());
  h('demo:clear', () => clearDemo());
  h('perf:state', () => ({ eco: isEco() }));
  h('app:openUrl', (_e, url: string) => { if (/^https:\/\/(build\.nvidia\.com|aistudio\.google\.com|ai\.google\.dev|github\.com)\//.test(String(url))) void shell.openExternal(url); });
  // ---- focus, projects, bar, screenshots ----
  h('focus:start', () => startFocus());
  h('focus:stop', () => stopFocus());
  h('focus:get', () => getFocus());
  h('projects:list', () => projectsList());
  h('projects:detail', (_e, name: string) => projectDetail(name));
  h('projects:export', () => exportProjectsCsv());
  h('bar:get', () => barData());
  h('event:focus', (_e, id: number) => focusApp(id));
  h('shot:full', (_e, id: number) => { const r: any = db.prepare('SELECT shot FROM understandings WHERE id=?').get(id); if (!r?.shot || !fs.existsSync(r.shot)) return null; return 'data:image/jpeg;base64,' + fs.readFileSync(r.shot).toString('base64'); });
  h('shot:open', (_e, id: number) => { const r: any = db.prepare('SELECT shot FROM understandings WHERE id=?').get(id); return r?.shot ? shell.openPath(r.shot) : ''; });
  h('event:text', (_e, id: number) => (db.prepare('SELECT ocr FROM understandings WHERE id=?').get(id) as any)?.ocr ?? '');

  // ---- chat popup + voice (Gemini Live) ----
  h('chatpop:toggle', () => toggleChat());
  h('chatpop:hidden', () => chatHidden());
  h('chatpop:expand', () => { toggleChat(false); showMain({ route: 'chat' }); });
  h('voice:toggle', () => toggleVoice());
  h('voice:mood', (_e, m: string | null) => { bus.emit('mood', m, 0); });
  h('voice:session', () => { markVoiceSession(); addPoints(2); });
  h('voice:config', () => {
    const s = getSettings(); const now = new Date();
    return {
      key: getSecret('gemini'), model: s.voice.liveModel, fallbackModel: 'gemini-3.8-live', voiceName: s.voice.voiceName, languageCode: s.voice.languageCode, tools: s.voice.tools, lang: s.appearance.language,
      system: `You are ContextJelly, a warm, concise voice companion living on the user's desktop as a small jellyfish. Current local time: ${now.toString()}. Speak briefly (1-3 sentences) in the user's language. You can look up what the user did earlier with the recall_activity tool, read and add tasks, and set reminders. Never invent activity details; use the tool.`,
    };
  });
  h('voice:tool', async (_e, name: string, args: any) => {
    try {
      if (name === 'recall_activity') return { result: (await buildContext(String(args?.query || ''))).text.slice(0, 6000) };
      if (name === 'list_tasks') return { result: (listTasks(false) as any[]).slice(0, 15).map((t) => t.title) };
      if (name === 'add_task') { addTask(String(args?.title || '')); return { result: 'added' }; }
      if (name === 'set_reminder') { addReminder(String(args?.text || 'Reminder'), Date.now() + Math.max(1, Number(args?.minutes) || 10) * 60_000); return { result: 'reminder set' }; }
      return { error: 'unknown tool' };
    } catch (e: any) { return { error: e.message }; }
  });

  // floating avatar
  h('avatar:interactive', (_e, on: boolean) => setAvatarInteractive(on));
  h('avatar:drag', (_e, dx: number, dy: number) => avatarDrag(dx, dy));
  h('avatar:dragend', () => avatarDragEnd());
  h('avatar:click', (_e, kind: 'click' | 'double') => {
    const j = getSettings().jelly; const a = kind === 'click' ? j.clickAction : j.doubleClickAction;
    if (a === 'chat') toggleChat(); else if (a === 'voice') toggleVoice(); else if (a === 'main') showMain(); else if (a === 'palette') togglePalette(); else if (a === 'widget') patchSettings({ widget: { show: !getSettings().widget.show } });
  });
  h('avatar:menu', () => {
    const win = getAvatar(); if (!win) return;
    Menu.buildFromTemplate([
      { label: capture.isPaused() ? 'Resume capture' : 'Pause capture', click: () => capture.setPaused(!capture.isPaused()) },
      { label: 'Movement', submenu: movementMenu() },
      { label: 'Chat', click: () => toggleChat() },
      { label: 'Talk (Gemini Live)', click: () => toggleVoice() },
      { label: 'Guest mode (pause 30 min)', click: () => capture.pauseFor(30) },
      { label: 'Open ContextJelly', click: () => showMain() },
      { label: 'Settings', click: () => showMain({ route: 'settings' }) },
      { label: 'Hide jellyfish', click: () => { import('./windows').then((w) => { w.state.userHiddenAvatar = true; hideAvatar(); }); } },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() },
    ]).popup({ window: win });
  });

  // data & privacy
  h('data:usage', () => ({ ...storageUsage(), dir: dataDir() }));
  h('data:clearShots', () => clearAllShots());
  h('data:cleanup', () => cleanup(true));
  h('data:openFolder', () => shell.openPath(dataDir()));
  h('data:export', async (_e, format: 'json' | 'md') => {
    const r = await dialog.showSaveDialog({ defaultPath: `contextjelly-export.${format === 'json' ? 'json' : 'md'}` });
    if (r.canceled || !r.filePath) return false; fs.writeFileSync(r.filePath, exportAll(format)); return true;
  });
  h('data:changeFolder', async () => {
    const r = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'], title: 'Choose a new data folder' });
    if (r.canceled || !r.filePaths[0]) return false;
    const target = path.join(r.filePaths[0], 'ContextJelly'); const src = dataDir();
    if (path.resolve(target) === path.resolve(src)) return false;
    db.pragma('wal_checkpoint(TRUNCATE)'); closeDb();
    fs.cpSync(src, target, { recursive: true, filter: (p) => !/(-wal|-shm)$/.test(p) });
    setDataDir(target);
    app.relaunch(); app.exit(0); return true;
  });
  h('data:deleteAll', () => {
    for (const t of ['understandings', 'tasks', 'reminders', 'chat', 'usage', 'reports', 'embeddings', 'actionlog']) db.prepare(`DELETE FROM ${t}`).run();
    db.prepare("DELETE FROM kv WHERE key != 'settings'").run();
    try { fs.rmSync(shotsDir(), { recursive: true, force: true }); fs.rmSync(reportsDir(), { recursive: true, force: true }); } catch { /* ignore */ }
    bus.emit('data-changed'); return true;
  });
  void defaultDir;
}
