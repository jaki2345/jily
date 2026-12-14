import { BrowserWindow, Tray, Menu, MenuItemConstructorOptions, screen, app, nativeImage, shell } from 'electron';
import path from 'path';
import { getSettings, patchSettings } from './settings';
import { assetPath } from './paths';
import { Card } from '../shared/types';
import { getActive } from './activeWin';
import { bus } from './bus';

const DEV = !!process.env.VITE_DEV;
export const state = { quitting: false, userHiddenAvatar: false, autoHidden: false, userMovedAt: 0, chatOpen: false };
export const BUBBLE_H = 64;
let chatWin: BrowserWindow | null = null;
let main: BrowserWindow | null = null, avatar: BrowserWindow | null = null, palette: BrowserWindow | null = null, cardWin: BrowserWindow | null = null, glow: BrowserWindow | null = null, tray: Tray | null = null;
let cardQueue: Card[] = []; let currentCard: Card | null = null; let cardTimer: NodeJS.Timeout | null = null;

const prefs = () => ({ preload: path.join(__dirname, '..', 'preload', 'index.js'), contextIsolation: true, nodeIntegration: false, sandbox: false });
function load(win: BrowserWindow, page: string, q: Record<string, string> = {}) {
  if (DEV) void win.loadURL(`http://localhost:5173/${page}.html${Object.keys(q).length ? '?' + new URLSearchParams(q) : ''}`);
  else void win.loadFile(path.join(__dirname, '..', 'renderer', `${page}.html`), { query: q });
}
export const getMain = () => (main && !main.isDestroyed() ? main : null);
export function broadcast(ch: string, ...a: any[]) { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(ch, ...a); }
const icon = () => nativeImage.createFromPath(assetPath('icon.png'));

// ---------- main window ----------
export function showMain(nav?: { route: string; prefill?: string; autoSend?: boolean }) {
  if (!main || main.isDestroyed()) createMain();
  const w = main!;
  if (w.isMinimized()) w.restore();
  w.show(); w.focus();
  if (nav) { const send = () => w.webContents.send('nav:go', nav); if (w.webContents.isLoading()) w.webContents.once('did-finish-load', () => setTimeout(send, 150)); else send(); }
}
function createMain() {
  const b = getSettings().appearance.mainBounds;
  main = new BrowserWindow({ width: b.width || 1260, height: b.height || 840, x: b.x, y: b.y, minWidth: 900, minHeight: 600, show: false, backgroundColor: '#0b1220', icon: icon(), autoHideMenuBar: true, title: 'ContextJelly', webPreferences: prefs() });
  load(main, 'index');
  let t: NodeJS.Timeout;
  const save = () => { clearTimeout(t); t = setTimeout(() => { if (main && !main.isMaximized() && !main.isMinimized()) { const r = main.getBounds(); patchSettings({ appearance: { mainBounds: { x: r.x, y: r.y, width: r.width, height: r.height } } }); } }, 600); };
  main.on('resize', save); main.on('move', save);
  main.on('close', (e) => { if (!state.quitting && getSettings().appearance.minimizeToTray && tray) { e.preventDefault(); main?.hide(); } });
  main.webContents.setWindowOpenHandler(({ url }) => { void shell.openExternal(url); return { action: 'deny' }; });
}

// ---------- floating jellyfish + task widget ----------
export function avatarDims() {
  const j = getSettings().jelly, w = getSettings().widget, s = j.size + 24;
  if (!w.show) return { w: Math.max(s, 280), h: BUBBLE_H + s };
  if (w.side === 'below') return { w: Math.max(s, w.width + 24, 280), h: BUBBLE_H + s + 440 };
  return { w: Math.max(s + w.width + 16, 280), h: BUBBLE_H + Math.max(s, 440) };
}
// where the jellyfish centre sits inside the avatar window (the renderer lays out with the same rules)
export function jellyOffset() {
  const j = getSettings().jelly, w = getSettings().widget, s = j.size + 24, d = avatarDims();
  const y = BUBBLE_H + s / 2;
  if (!w.show || w.side === 'below') return { x: d.w / 2, y };
  return { x: w.side === 'left' ? d.w - s / 2 : s / 2, y };
}
function clampToWork(x: number, y: number, w: number, h: number) {
  const wa = screen.getDisplayNearestPoint({ x: x + w / 2, y: y + h / 2 }).workArea;
  return { x: Math.min(Math.max(x, wa.x), wa.x + wa.width - w), y: Math.min(Math.max(y, wa.y), wa.y + wa.height - h) };
}
function presetPos(preset: string, w: number, h: number) {
  const wa = screen.getPrimaryDisplay().workArea, m = 16;
  const L = wa.x + m, R = wa.x + wa.width - w - m, T = wa.y + m, B = wa.y + wa.height - h - m, CX = wa.x + (wa.width - w) / 2, CY = wa.y + (wa.height - h) / 2;
  const map: Record<string, [number, number]> = {
    'top-left': [L, T], 'top-right': [R, T], 'bottom-left': [L, B], 'bottom-right': [R, B],
    'top-center': [CX, T], 'bottom-center': [CX, B], 'left-center': [L, CY], 'right-center': [R, CY], center: [CX, CY],
  };
  const [x, y] = map[preset] || map['bottom-right']; return { x: Math.round(x), y: Math.round(y) };
}
export function applyAvatar(reposition = false) {
  const j = getSettings().jelly;
  if (!j.enabled) { avatar?.close(); avatar = null; return; }
  const d = avatarDims();
  if (!avatar || avatar.isDestroyed()) {
    avatar = new BrowserWindow({ width: d.w, height: d.h, transparent: true, frame: false, resizable: false, hasShadow: false, skipTaskbar: true, focusable: false, show: false, alwaysOnTop: j.alwaysOnTop, webPreferences: prefs() });
    load(avatar, 'avatar');
    avatar.webContents.once('did-finish-load', () => { if (!state.userHiddenAvatar) showAvatar(); });
    avatar.on('closed', () => { avatar = null; });
    avatar.on('move', () => positionChat());
    reposition = true;
  }
  const b = avatar.getBounds();
  const sizeChanged = b.width !== d.w || b.height !== d.h;
  if (sizeChanged) avatar.setResizable(true), avatar.setBounds({ ...b, width: d.w, height: d.h }), avatar.setResizable(false);
  if (reposition || sizeChanged) {
    const p = j.position === 'free' && j.x != null && j.y != null ? { x: j.x, y: j.y } : presetPos(j.position, d.w, d.h);
    const c = clampToWork(p.x, p.y, d.w, d.h); avatar.setPosition(c.x, c.y);
  }
  avatar.setAlwaysOnTop(j.alwaysOnTop, 'floating');
  avatar.setOpacity(Math.max(0.2, j.windowOpacity / 100));
  if (j.clickThrough) avatar.setIgnoreMouseEvents(true, { forward: true });
  else if (!avatar.webContents.isLoading()) avatar.setIgnoreMouseEvents(true, { forward: true });
}
export const getAvatar = () => (avatar && !avatar.isDestroyed() ? avatar : null);
export function showAvatar() { const a = getAvatar(); if (!a) return; a.showInactive(); a.webContents.send('avatar:fade', { visible: true, ms: getSettings().jelly.fadeMs }); }
export function hideAvatar() { const a = getAvatar(); if (!a) return; const ms = getSettings().jelly.fadeMs; a.webContents.send('avatar:fade', { visible: false, ms }); setTimeout(() => { if (state.userHiddenAvatar || state.autoHidden) a.hide(); }, ms + 30); }
export function toggleAvatar() {
  if (!getSettings().jelly.enabled) { patchSettings({ jelly: { enabled: true } }); state.userHiddenAvatar = false; return; }
  state.userHiddenAvatar = !state.userHiddenAvatar;
  if (state.userHiddenAvatar) hideAvatar(); else showAvatar();
}
export function setAvatarInteractive(on: boolean) { const a = getAvatar(); if (!a) return; if (getSettings().jelly.clickThrough) a.setIgnoreMouseEvents(true, { forward: true }); else if (on) a.setIgnoreMouseEvents(false); else a.setIgnoreMouseEvents(true, { forward: true }); }
export function avatarDrag(dx: number, dy: number) { const a = getAvatar(); if (!a) return; state.userMovedAt = Date.now(); const b = a.getBounds(); a.setPosition(Math.round(b.x + dx), Math.round(b.y + dy)); }
export function avatarDragEnd() {
  const a = getAvatar(); if (!a) return;
  const j = getSettings().jelly; const b = a.getBounds();
  let { x, y } = b;
  if (j.snapToEdge) {
    const wa = screen.getDisplayNearestPoint({ x: x + b.width / 2, y: y + b.height / 2 }).workArea, T = 28, m = 8;
    if (Math.abs(x - wa.x) < T) x = wa.x + m; if (Math.abs(x + b.width - (wa.x + wa.width)) < T) x = wa.x + wa.width - b.width - m;
    if (Math.abs(y - wa.y) < T) y = wa.y + m; if (Math.abs(y + b.height - (wa.y + wa.height)) < T) y = wa.y + wa.height - b.height - m;
  }
  const c = clampToWork(x, y, b.width, b.height); a.setPosition(c.x, c.y);
  // dragging it somewhere means "stay here": automatic following is switched off (re-enable from the menu or Settings)
  if (j.rememberPosition) patchSettings({ jelly: { position: 'free', x: c.x, y: c.y, ...(j.follow !== 'fixed' ? { follow: 'fixed' } : {}) } });
  else if (j.follow !== 'fixed') patchSettings({ jelly: { follow: 'fixed' } });
}
async function fullscreenWatch() {
  const j = getSettings().jelly; const a = getAvatar();
  if (!a || state.userHiddenAvatar) return;
  let fs = false;
  if (j.hideOnFullscreen) {
    const w = await getActive(1500);
    if (w?.bounds && !/^(explorer|contextjelly|electron|searchhost|shellexperiencehost)(\.exe)?$/i.test(w.app)) {
      const d = screen.getDisplayNearestPoint({ x: w.bounds.x + 10, y: w.bounds.y + 10 });
      const okW = w.bounds.width >= d.size.width - 2 || w.bounds.width >= d.size.width * d.scaleFactor - 2;
      const okH = w.bounds.height >= d.size.height - 2 || w.bounds.height >= d.size.height * d.scaleFactor - 2;
      fs = okW && okH;
    }
  }
  if (fs && !state.autoHidden) { state.autoHidden = true; hideAvatar(); }
  else if (!fs && state.autoHidden) { state.autoHidden = false; showAvatar(); }
}

// ---------- quick command palette ----------
export function togglePalette() {
  if (palette && !palette.isDestroyed() && palette.isVisible()) { palette.hide(); return; }
  if (!palette || palette.isDestroyed()) {
    palette = new BrowserWindow({ width: 680, height: 360, transparent: true, frame: false, resizable: false, skipTaskbar: true, alwaysOnTop: true, show: false, hasShadow: false, webPreferences: prefs() });
    load(palette, 'overlay', { mode: 'palette' });
    palette.on('blur', () => palette?.hide()); palette.on('closed', () => { palette = null; });
    palette.once('ready-to-show', () => positionPalette());
  }
  positionPalette(); palette.show(); palette.focus(); palette.webContents.send('avatar:fade', { visible: true, ms: 0 });
  palette.webContents.executeJavaScript("window.dispatchEvent(new Event('palette-open'))").catch(() => undefined);
}
function positionPalette() { if (!palette) return; const wa = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea; palette.setPosition(Math.round(wa.x + (wa.width - 680) / 2), Math.round(wa.y + wa.height * 0.22)); }
export const closePalette = () => palette?.hide();

// ---------- proactive card overlay ----------
export function showCard(c: Card) {
  if (currentCard) { cardQueue.push(c); return; }
  currentCard = c;
  const p = getSettings().proactive; const W = 380, H = 190, wa = screen.getPrimaryDisplay().workArea, m = 18;
  const pos: Record<string, [number, number]> = {
    'top-right': [wa.x + wa.width - W - m, wa.y + m], 'top-left': [wa.x + m, wa.y + m], 'bottom-right': [wa.x + wa.width - W - m, wa.y + wa.height - H - m],
    'bottom-left': [wa.x + m, wa.y + wa.height - H - m], 'top-center': [wa.x + (wa.width - W) / 2, wa.y + m],
  };
  const [x, y] = pos[p.cardPosition] || pos['top-right'];
  if (!cardWin || cardWin.isDestroyed()) {
    cardWin = new BrowserWindow({ width: W, height: H, x: Math.round(x), y: Math.round(y), transparent: true, frame: false, resizable: false, skipTaskbar: true, alwaysOnTop: true, focusable: false, show: false, hasShadow: false, webPreferences: prefs() });
    load(cardWin, 'overlay', { mode: 'card' }); cardWin.on('closed', () => { cardWin = null; });
    cardWin.webContents.once('did-finish-load', () => emitCard());
  } else { cardWin.setPosition(Math.round(x), Math.round(y)); emitCard(); }
  bus.emit('card-shown', c);
}
function emitCard() {
  if (!cardWin || !currentCard) return;
  cardWin.setAlwaysOnTop(true, 'screen-saver'); cardWin.showInactive();
  cardWin.webContents.send('card:show', { card: currentCard, autoDismissSec: getSettings().proactive.autoDismissSec });
  if (cardTimer) clearTimeout(cardTimer);
  cardTimer = setTimeout(() => closeCard(), (getSettings().proactive.autoDismissSec + 1) * 1000);
}
export const getCurrentCard = () => currentCard;
export function closeCard() {
  if (cardTimer) clearTimeout(cardTimer);
  currentCard = null; cardWin?.hide(); bus.emit('card-closed');
  const n = cardQueue.shift(); if (n) setTimeout(() => showCard(n), 400);
}

// ---------- screen glow + sounds ----------
export function flashGlow(o: { glow: boolean; sound: string | null }) {
  const d = screen.getPrimaryDisplay();
  if (!glow || glow.isDestroyed()) {
    glow = new BrowserWindow({ x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height, transparent: true, frame: false, resizable: false, skipTaskbar: true, alwaysOnTop: true, focusable: false, show: false, hasShadow: false, webPreferences: prefs() });
    glow.setIgnoreMouseEvents(true); load(glow, 'overlay', { mode: 'glow' }); glow.on('closed', () => { glow = null; });
    glow.webContents.once('did-finish-load', () => fire(o));
  } else fire(o);
}
function fire(o: { glow: boolean; sound: string | null }) {
  if (!glow) return;
  glow.setAlwaysOnTop(true, 'screen-saver'); glow.showInactive(); glow.webContents.send('glow:fire', o);
  setTimeout(() => glow?.hide(), 2200);
}


// ---------- chat popup next to the jellyfish ----------
export function positionChat() {
  if (!chatWin || chatWin.isDestroyed() || !chatWin.isVisible()) return;
  const c = getSettings().chat, a = getAvatar();
  const W = c.popupWidth, H = c.popupHeight, gap = 8;
  const off = jellyOffset(), jx = a ? a.getBounds().x + off.x : 0, jy = a ? a.getBounds().y + off.y : 0;
  const wa = screen.getDisplayNearestPoint({ x: jx, y: jy }).workArea, r = (getSettings().jelly.size + 24) / 2;
  const left = jx > wa.x + wa.width / 2;                       // open toward the roomier side
  let x = left ? jx - r - gap - W : jx + r + gap, y = jy - H + r;
  if (jy < wa.y + wa.height / 2) y = jy - r;
  x = Math.min(Math.max(x, wa.x + 6), wa.x + wa.width - W - 6); y = Math.min(Math.max(y, wa.y + 6), wa.y + wa.height - H - 6);
  chatWin.setBounds({ x: Math.round(x), y: Math.round(y), width: W, height: H });
  chatWin.webContents.send('chatpop:origin', { left, bottom: jy >= wa.y + wa.height / 2 });
}
function ensureChat() {
  if (chatWin && !chatWin.isDestroyed()) return chatWin;
  const c = getSettings().chat;
  chatWin = new BrowserWindow({ width: c.popupWidth, height: c.popupHeight, transparent: true, frame: false, resizable: false, skipTaskbar: true, alwaysOnTop: true, show: false, hasShadow: false, webPreferences: prefs() });
  load(chatWin, 'overlay', { mode: 'chat' });
  chatWin.on('closed', () => { chatWin = null; state.chatOpen = false; });
  return chatWin;
}
export function toggleChat(open?: boolean, opts?: { voice?: boolean }) {
  const want = open ?? !state.chatOpen;
  const w = ensureChat();
  const go = () => {
    if (want) { state.chatOpen = true; w.setAlwaysOnTop(true, 'floating'); w.show(); positionChat(); w.focus(); w.webContents.send('chatpop:state', { open: true, voice: !!opts?.voice }); }
    else { state.chatOpen = false; w.webContents.send('chatpop:state', { open: false }); }
  };
  if (w.webContents.isLoading()) w.webContents.once('did-finish-load', () => setTimeout(go, 120)); else go();
}
export function toggleVoice() {
  if (!state.chatOpen) { toggleChat(true, { voice: true }); return; }
  getChatWin()?.webContents.send('voice:toggle');
}
export function chatHidden() { state.chatOpen = false; chatWin?.hide(); }
export const getChatWin = () => (chatWin && !chatWin.isDestroyed() ? chatWin : null);

// radio list used by both the tray and the jellyfish right-click menu
export function movementMenu(): MenuItemConstructorOptions[] {
  const cur = getSettings().jelly.follow;
  return ([['fixed', 'Stay where it is'], ['cursor', 'Follow my cursor'], ['window', 'Sit on my active window'], ['roam', 'Wander around']] as [string, string][])
    .map(([v, l]) => ({ label: l, type: 'radio' as const, checked: cur === v, click: () => patchSettings({ jelly: { follow: v } }) }));
}
// ---------- desktop "now" bar (optional) ----------
let barWin: BrowserWindow | null = null;
export function applyBar() {
  const b = getSettings().bar;
  if (!b.enabled) { if (barWin && !barWin.isDestroyed()) barWin.close(); barWin = null; return; }
  const W0 = Math.round(380 * b.scale), H0 = Math.round(56 * b.scale);
  if (!barWin || barWin.isDestroyed()) {
    barWin = new BrowserWindow({ width: W0, height: H0, transparent: true, frame: false, resizable: false, skipTaskbar: true, alwaysOnTop: true, focusable: false, show: false, hasShadow: false, webPreferences: prefs() });
    load(barWin, 'overlay', { mode: 'bar' }); barWin.on('closed', () => { barWin = null; });
    barWin.webContents.once('did-finish-load', () => barWin?.showInactive());
  }
  barWin.setBounds({ ...barWin.getBounds(), width: W0, height: H0 }); barWin.webContents.setZoomFactor(b.scale); barWin.setOpacity(Math.max(0.3, b.opacity / 100)); barWin.setAlwaysOnTop(true, 'floating');
  const wa = screen.getPrimaryDisplay().workArea, m = 10;
  const pos: Record<string, [number, number]> = { 'top-center': [wa.x + (wa.width - W0) / 2, wa.y + m], 'top-right': [wa.x + wa.width - W0 - m, wa.y + m], 'top-left': [wa.x + m, wa.y + m], 'bottom-center': [wa.x + (wa.width - W0) / 2, wa.y + wa.height - H0 - m], 'bottom-right': [wa.x + wa.width - W0 - m, wa.y + wa.height - H0 - m], 'bottom-left': [wa.x + m, wa.y + wa.height - H0 - m] };
  const [x, y] = pos[b.position] || pos['top-center']; barWin.setPosition(Math.round(x), Math.round(y));
}
// ---------- tray ----------
export function refreshTray(paused: boolean) {
  if (!getSettings().startup.tray) { tray?.destroy(); tray = null; return; }
  if (!tray) { tray = new Tray(icon().resize({ width: 16, height: 16 })); tray.setToolTip('ContextJelly'); tray.on('click', () => showMain()); }
  const s = getSettings().shortcuts;
  tray.setToolTip(paused ? 'ContextJelly — capture paused' : 'ContextJelly — capturing');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open ContextJelly', accelerator: s.openMain, click: () => showMain() },
    { label: 'Chat with the jellyfish', accelerator: s.chat, click: () => toggleChat() },
    { label: 'Quick command', accelerator: s.palette, click: () => togglePalette() },
    { label: 'Show / hide jellyfish', accelerator: s.toggleJelly, click: () => toggleAvatar() },
    { label: 'Jellyfish movement', submenu: movementMenu() },
    { label: 'Start / stop focus', accelerator: s.focus, click: () => bus.emit('toggle-focus') },
    { type: 'separator' },
    { label: paused ? 'Resume capture' : 'Pause capture', click: () => bus.emit('toggle-capture') },
    { label: 'Settings', click: () => showMain({ route: 'settings' }) },
    { type: 'separator' },
    { label: 'Quit', click: () => { state.quitting = true; app.quit(); } },
  ]));
}
export const hasTray = () => !!tray;

// Hidden helper windows (palette, card, glow, chat) are full Chromium renderers. Close them after a few idle minutes; they are recreated on demand.
const hiddenSince = new Map<number, number>();
function sweepIdleWindows() {
  for (const w of [palette, cardWin, glow, chatWin]) {
    if (!w || w.isDestroyed()) continue;
    if (w.isVisible()) { hiddenSince.delete(w.id); continue; }
    const t = hiddenSince.get(w.id) ?? Date.now(); hiddenSince.set(w.id, t);
    if (Date.now() - t > 3 * 60_000) { hiddenSince.delete(w.id); w.destroy(); }
  }
}
export function initWindows(openMain: boolean) {
  setInterval(sweepIdleWindows, 60_000);
  if (openMain) showMain();
  applyAvatar(true); applyBar();
  setInterval(() => void fullscreenWatch(), 2500);
}
