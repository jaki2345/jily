import { screen, powerMonitor } from 'electron';
import { getSettings } from './settings';
import { getAvatar, jellyOffset, state, avatarDims } from './windows';
import { getActive } from './activeWin';
import { bus } from './bus';
import { capture } from './capture';
import { isLite } from './perf';

// The jellyfish keeps you company anywhere on Windows: it follows the cursor (staying out of the way),
// parks on the active window, or roams the screen edges. It also has simple moods driven by what you do.
let timer: NodeJS.Timeout | null = null; let roamTarget: { x: number; y: number } | null = null; let roamAt = 0;
let winTarget: { x: number; y: number } | null = null; let winAt = 0;
let idleStage = 0; const BADAPP = /^(explorer|contextjelly|electron|searchhost|shellexperiencehost)(\.exe)?$/i;
const lang = () => getSettings().appearance.language;
const T = (en: string, fa: string) => (lang() === 'fa' ? fa : en);

export function armCompanion() {
  const need = getSettings().jelly.follow !== 'fixed' && !isLite();
  if (need && !timer) timer = setInterval(tick, 40); else if (!need && timer) { clearInterval(timer); timer = null; }
}
export function startCompanion() {
  armCompanion();
  setInterval(() => void smart(), 1500);
  setInterval(() => void refreshWindowTarget(), 700);
  setInterval(look, 200);
  bus.on('task-done', () => { if (getSettings().jelly.smartMoods) { bus.emit('mood', 'happy', 3200); bus.emit('say', T('Nice work!', 'آفرین!'), 3200); } });
  bus.on('shot', () => { if (getSettings().jelly.smartMoods) bus.emit('mood', 'curious', 1300); });
  setTimeout(() => { const h = new Date().getHours(); bus.emit('say', h < 5 ? T('Late night? I am here.', 'شب‌زنده‌داری؟ من هستم.') : h < 12 ? T('Good morning!', 'صبح بخیر!') : h < 18 ? T('Hi there!', 'سلام!') : T('Good evening!', 'عصر بخیر!'), 4500); }, 4000);
}
export function stopCompanion() { if (timer) clearInterval(timer); timer = null; }

async function refreshWindowTarget() {
  const j = getSettings().jelly; if (j.follow !== 'window') return;
  const w = await getActive(500);
  if (!w?.bounds || BADAPP.test(w.app)) return;
  let b = w.bounds as { x: number; y: number; width: number; height: number };
  try { b = (screen as any).screenToDipRect ? (screen as any).screenToDipRect(null, b) : b; } catch { /* keep raw */ }
  const r = (j.size + 24) / 2;
  winTarget = { x: b.x + b.width - r - 18, y: b.y + b.height - r - 18 }; winAt = Date.now();
}

function tick() {
  const j = getSettings().jelly, a = getAvatar();
  if (!a || !a.isVisible() || j.follow === 'fixed' || j.clickThrough && false) return;
  if (state.chatOpen || Date.now() - state.userMovedAt < 25_000) return;
  const off = jellyOffset(); const b = a.getBounds(); const r = (j.size + 24) / 2;
  const cx = b.x + off.x, cy = b.y + off.y;
  const disp = screen.getDisplayNearestPoint({ x: cx, y: cy }); const wa = disp.workArea;
  let tx = cx, ty = cy, speed = j.followSpeed;
  if (j.follow === 'cursor') {
    const c = screen.getCursorScreenPoint(); const dx = cx - c.x, dy = cy - c.y, dist = Math.hypot(dx, dy) || 1;
    if (dist <= j.followDistance) return;                       // close enough: stay put so you can click it
    const hold = j.followDistance * 0.55; tx = c.x + (dx / dist) * hold; ty = c.y + (dy / dist) * hold;
  } else if (j.follow === 'window') {
    if (!winTarget || Date.now() - winAt > 4000) return; tx = winTarget.x; ty = winTarget.y;
  } else if (j.follow === 'roam') {
    if (!roamTarget || Date.now() > roamAt) { const m = 60; roamTarget = { x: wa.x + m + Math.random() * (wa.width - 2 * m), y: wa.y + m + Math.random() * (wa.height - 2 * m) }; roamAt = Date.now() + 20_000 + Math.random() * 25_000; }
    tx = roamTarget.x; ty = roamTarget.y; speed = Math.min(speed, 0.025);
  }
  tx = Math.min(Math.max(tx, wa.x + r), wa.x + wa.width - r); ty = Math.min(Math.max(ty, wa.y + r), wa.y + wa.height - r);
  const nx = cx + (tx - cx) * speed, ny = cy + (ty - cy) * speed;
  if (Math.abs(nx - cx) < 0.4 && Math.abs(ny - cy) < 0.4) return;
  const d = avatarDims(); void d;
  a.setPosition(Math.round(nx - off.x), Math.round(ny - off.y));
}

// ---- moods: yawn, sleep when you are idle, perk up when you come back ----
async function smart() {
  const j = getSettings().jelly; if (!j.smartMoods || !getAvatar()) return;
  const idle = powerMonitor.getSystemIdleTime();
  if (idle >= 90 && idleStage === 0) { idleStage = 1; bus.emit('mood', 'yawn', 3500); }
  else if (idle >= 180 && idleStage === 1) { idleStage = 2; bus.emit('mood', 'sleep', 0); }
  else if (idle < 5 && idleStage > 0) { if (idleStage === 2) { bus.emit('mood', 'curious', 1800); bus.emit('say', T('Welcome back!', 'خوش برگشتی!'), 3000); } idleStage = 0; bus.emit('mood', null, 0); }
  void capture;
}

// eyes follow the cursor: send a normalized direction to the avatar window
let lastLook = { x: 9, y: 9 }; let lastCur = { x: -1, y: -1 };
function look() {
  const a = getAvatar(); if (!a || !a.isVisible()) return;
  if (!getSettings().jelly.lookAtCursor || isLite()) { if (lastLook.x !== 0 || lastLook.y !== 0) { lastLook = { x: 0, y: 0 }; a.webContents.send('jelly:look', lastLook); } return; }
  const off = jellyOffset(), b = a.getBounds(), c = screen.getCursorScreenPoint();
  if (c.x === lastCur.x && c.y === lastCur.y) return; lastCur = c;   // cursor did not move: nothing to do
  const dx = c.x - (b.x + off.x), dy = c.y - (b.y + off.y), d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 260);
  const v = { x: Math.round((dx / d) * k * 100) / 100, y: Math.round((dy / d) * k * 100) / 100 };
  if (Math.abs(v.x - lastLook.x) < 0.04 && Math.abs(v.y - lastLook.y) < 0.04) return;
  lastLook = v; a.webContents.send('jelly:look', v);
}
