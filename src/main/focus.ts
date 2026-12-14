import { Notification } from 'electron';
import { getSettings } from './settings';
import { bus } from './bus';
import { kvGet, kvSet, dayKey } from './db';
import { capture } from './capture';
import { flashGlow, broadcast } from './windows';
import { addPoints } from './growth';

// Focus mode: pomodoro timer that silences cards, calms the jellyfish and (optionally) pauses capture.
type Phase = 'focus' | 'break';
const st = { on: false, phase: 'focus' as Phase, endsAt: 0, cycle: 1, pausedByUs: false };
let timer: NodeJS.Timeout | null = null;
const T = (en: string, fa: string) => (getSettings().appearance.language === 'fa' ? fa : en);

export function getFocus() {
  return { on: st.on, phase: st.phase, remainingSec: st.on ? Math.max(0, Math.round((st.endsAt - Date.now()) / 1000)) : 0, cycle: st.cycle, doneToday: kvGet<number>(`focus.done.${dayKey()}`, 0) };
}
export const isFocusMuting = () => st.on && st.phase === 'focus' && getSettings().focus.muteCards;
const push = () => broadcast('focus:state', getFocus());

function begin(phase: Phase) {
  const f = getSettings().focus; st.phase = phase;
  const min = phase === 'focus' ? f.workMin : st.cycle % f.cycles === 0 ? f.longBreakMin : f.breakMin;
  st.endsAt = Date.now() + min * 60_000;
  if (phase === 'focus') { bus.emit('mood', 'focus', 0); if (f.pauseCapture && !capture.isPaused()) { capture.setPaused(true); st.pausedByUs = true; } }
  else { bus.emit('mood', 'happy', 4000); if (st.pausedByUs) { capture.setPaused(false); st.pausedByUs = false; } }
  push();
}
export function startFocus() {
  if (!getSettings().focus.enabled) return getFocus();
  if (st.on) return getFocus();
  st.on = true; st.cycle = 1; begin('focus'); bus.emit('say', T('Focus time. I will keep quiet.', 'زمان تمرکز. ساکت می‌مانم.'), 3500);
  timer = setInterval(tick, 1000); return getFocus();
}
export function stopFocus() {
  if (!st.on) return getFocus();
  st.on = false; if (timer) clearInterval(timer); timer = null;
  if (st.pausedByUs) { capture.setPaused(false); st.pausedByUs = false; }
  bus.emit('mood', null, 0); push(); return getFocus();
}
export const toggleFocus = () => (st.on ? stopFocus() : startFocus());
function tick() {
  if (Date.now() >= st.endsAt) {
    const f = getSettings().focus;
    if (st.phase === 'focus') { kvSet(`focus.done.${dayKey()}`, kvGet<number>(`focus.done.${dayKey()}`, 0) + 1); addPoints(3); begin('break'); notify(T('Focus round done', 'دور تمرکز تمام شد'), T('Take a short break.', 'کمی استراحت کن.'), f.sound); }
    else { st.cycle++; begin('focus'); notify(T('Break is over', 'استراحت تمام شد'), T('Back to focus.', 'برگرد سر کار.'), f.sound); }
  }
  push();
}
function notify(title: string, body: string, sound: boolean) {
  new Notification({ title, body, silent: true }).show(); bus.emit('say', body, 4000);
  flashGlow({ glow: false, sound: sound ? getSettings().proactive.soundName : null });
}
