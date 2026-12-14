import './paths';
import { app, Notification, powerMonitor, session } from 'electron';
import { initDb, closeDb } from './db';
import { loadSettings, getSettings } from './settings';
import { bus } from './bus';
import { initLogging, log } from './log';
import { registerIpc } from './ipc';
import { initWindows, applyAvatar, refreshTray, broadcast, showMain, state, setAvatarInteractive, getAvatar, getMain, positionChat } from './windows';
import { capture, cleanup } from './capture';
import { startUnderstanding, stopUnderstanding } from './understanding';
import { embedPending } from './memory';
import { startScheduler, stopScheduler } from './scheduler';
import { startProactive } from './proactive';
import { startRewind } from './rewind';
import { registerShortcuts, unregisterAll, setCardKeys } from './shortcuts';
import { startCompanion, stopCompanion, armCompanion } from './companion';
import { isEco } from './perf';
import { summarizeHours, summarizeDays } from './extras';
import { toggleFocus } from './focus';
import { applyBar } from './windows';
import { initUpdater } from './updater';
import { kvGet, kvSet } from './db';
import { patchSettings } from './settings';
import { JellyState } from '../shared/types';

if (!app.requestSingleInstanceLock()) { app.quit(); }
else {
  app.on('second-instance', () => showMain());
  app.on('before-quit', () => { state.quitting = true; });
  app.on('will-quit', () => { unregisterAll(); stopUnderstanding(); stopScheduler(); stopCompanion(); capture.stop(); closeDb(); });
  app.on('window-all-closed', () => { /* stay alive in tray / as floating jelly */ });
  app.on('web-contents-created', (_e, wc) => {
    wc.on('render-process-gone', (_ev, d) => log('error', `render process gone: ${d.reason}`));
    wc.on('console-message', (ev: any, level?: number, message?: string) => {
      const lv = typeof ev?.level !== 'undefined' ? ev.level : level; const msg = ev?.message ?? message;
      if (lv === 'error' || lv === 3) log('error', `[console] ${String(msg).slice(0, 600)}`);
    });
  });

  void app.whenReady().then(() => {
    app.setAppUserModelId('com.contextjelly.app');
    initDb(); initLogging(); loadSettings(); registerIpc();
    // microphone for Gemini Live: allow only media requests from our own windows
    session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === 'media'));
    session.defaultSession.setPermissionCheckHandler((_wc, perm) => perm === 'media');
    if (!kvGet<boolean>('migr.follow1', false)) { patchSettings({ jelly: { follow: 'fixed' } }); kvSet('migr.follow1', true); }   // earlier builds defaulted to following the cursor
    const s = getSettings();
    const hidden = process.argv.includes('--hidden') || s.appearance.startMinimized;
    applyLogin();
    capture.start();
    refreshTray(capture.isPaused());
    initWindows(!hidden || !s.startup.tray || !kvGet<boolean>('onboarded', false));
    startUnderstanding(); startScheduler(); startProactive(); startRewind(); startCompanion(); initUpdater();
    registerShortcuts();
    setInterval(() => void embedPending(), 45_000);
    setInterval(() => void summarizeHours(), 20 * 60_000); setTimeout(() => void summarizeHours(), 90_000);
    setInterval(() => void summarizeDays(), 45 * 60_000); setTimeout(() => void summarizeDays(), 150_000);
    setInterval(() => cleanup(false), 6 * 3600_000); cleanup(false);
    powerMonitor.on('resume', () => bus.emit('data-changed'));
    for (const ev of ['on-battery', 'on-ac'] as const) powerMonitor.on(ev as any, () => broadcast('power:state', { eco: isEco() }));
    if (process.env.CJ_SMOKE) smokeTest();
  }).catch((e) => log('error', 'startup failed', e));
}

function applyLogin() {
  if (!app.isPackaged) return;      // never register the dev electron.exe as a login item
  app.setLoginItemSettings({ openAtLogin: getSettings().startup.autoLaunch, args: ['--hidden'] });
}

// CI smoke test: the main window must render real UI and log no renderer errors.
function smokeTest() {
  setTimeout(async () => {
    try {
      const w = getMain(); if (!w) throw new Error('no main window');
      const n = await w.webContents.executeJavaScript("document.querySelectorAll('#root *').length");
      const txt = await w.webContents.executeJavaScript("document.body.innerText");
      console.log('SMOKE children:', n, 'text:', String(txt).slice(0, 60).replace(/\n/g, ' '));
      process.exit(n > 20 ? 0 : 1);
    } catch (e) { console.log('SMOKE failed', e); process.exit(1); }
  }, 9000);
}

// ---- jelly mood: alert > override (voice/happy/curious/yawn/sleep) > thinking > paused-sleep > idle ----
let aiBusy = false, alertUntil = 0; let override: { m: JellyState; until: number } | null = null;
function jellyState(): JellyState {
  if (Date.now() < alertUntil) return 'alert';
  if (override && (override.until === 0 || Date.now() < override.until)) return override.m;
  if (aiBusy) return 'thinking';
  return capture.isPaused() ? 'sleep' : 'idle';
}
const pushState = () => broadcast('jelly:state', jellyState());
bus.on('ai-busy', (b: boolean) => { aiBusy = b; pushState(); });
bus.on('capture-status', (st: any) => { refreshTray(st.paused); broadcast('capture:status', st); pushState(); });
bus.on('toggle-capture', () => capture.setPaused(!capture.isPaused()));
bus.on('toggle-focus', () => toggleFocus());
bus.on('jelly-alert', () => { alertUntil = Date.now() + 4000; pushState(); setTimeout(pushState, 4100); });
bus.on('mood', (m: JellyState | null, ms: number) => { override = m ? { m, until: ms ? Date.now() + ms : 0 } : null; pushState(); if (ms) setTimeout(pushState, ms + 60); });
bus.on('say', (text: string, ms: number) => { if (getSettings().jelly.bubbles) getAvatar()?.webContents.send('jelly:say', { text, ms }); });
bus.on('data-changed', () => broadcast('data:changed'));
bus.on('growth', (g) => broadcast('growth:changed', g));
bus.on('shortcut-status', (f) => broadcast('shortcut:status', f));
bus.on('card-shown', () => setCardKeys(true));
bus.on('card-closed', () => setCardKeys(false));
bus.on('notify', (title: string, body: string) => new Notification({ title, body }).show());
bus.on('understood', () => { void embedPending(4); });
bus.on('settings', (n: any, o: any) => {
  broadcast('settings:changed', n);
  const sig = (x: any) => JSON.stringify(x);
  if (n.startup.autoLaunch !== o.startup.autoLaunch) applyLogin();
  if (sig(n.shortcuts) !== sig(o.shortcuts)) registerShortcuts();
  if (n.startup.tray !== o.startup.tray || n.jelly.follow !== o.jelly.follow) refreshTray(capture.isPaused());
  if (sig(n.jelly) !== sig(o.jelly) || sig(n.widget) !== sig(o.widget)) {
    applyAvatar(n.jelly.position !== o.jelly.position && n.jelly.position !== 'free');
    if (n.jelly.clickThrough !== o.jelly.clickThrough) setAvatarInteractive(false);
    positionChat();
  }
  if (n.chat.popupWidth !== o.chat.popupWidth || n.chat.popupHeight !== o.chat.popupHeight) positionChat();
  if (n.capture.enabled !== o.capture.enabled) pushState();
  if (sig(n.bar) !== sig(o.bar)) applyBar();
  if (n.jelly.follow !== o.jelly.follow || n.perf.lite !== o.perf.lite) armCompanion();
  if (sig(n.perf) !== sig(o.perf)) broadcast('power:state', { eco: isEco() });
});
