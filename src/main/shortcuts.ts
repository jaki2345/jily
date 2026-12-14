import { globalShortcut } from 'electron';
import { getSettings } from './settings';
import { bus } from './bus';
import { capture } from './capture';
import { togglePalette, toggleAvatar, showMain, getCurrentCard, closeCard, toggleChat, toggleVoice } from './windows';
import { handleCardAction } from './proactive';
import { emergencyStop } from './agent';
import { toggleFocus } from './focus';
import { Settings } from '../shared/settings';

export const failed: string[] = [];
let cardKeysOn = false;

function map(): Record<keyof Settings['shortcuts'], () => void> {
  return {
    palette: togglePalette, toggleCapture: () => capture.setPaused(!capture.isPaused()), pauseCapture: () => capture.setPaused(true), resumeCapture: () => capture.setPaused(false),
    focus: () => toggleFocus(), chat: () => toggleChat(), voice: () => toggleVoice(), toggleJelly: toggleAvatar, openMain: () => showMain(), emergencyStop: () => { emergencyStop(); bus.emit('notify', 'Emergency stop', 'All agent actions were stopped.'); },
    cardAccept: () => { const c = getCurrentCard(); if (c) { handleCardAction(c, c.actions[0]?.id || 'run'); closeCard(); } },
    cardDismiss: () => { if (getCurrentCard()) closeCard(); },
  };
}
export function registerShortcuts() {
  globalShortcut.unregisterAll(); failed.length = 0;
  const s = getSettings().shortcuts, m = map();
  for (const k of Object.keys(m) as (keyof Settings['shortcuts'])[]) {
    if (k === 'cardAccept' || k === 'cardDismiss') continue;      // only registered while a card is visible
    const acc = s[k]; if (!acc) continue;
    let ok = false; try { ok = globalShortcut.register(acc, m[k]); } catch { ok = false; }
    if (!ok) failed.push(`${k}: ${acc}`);
  }
  if (cardKeysOn) setCardKeys(true);
  bus.emit('shortcut-status', failed);
}
export function setCardKeys(on: boolean) {
  const s = getSettings().shortcuts, m = map();
  cardKeysOn = on;
  for (const k of ['cardAccept', 'cardDismiss'] as const) { try { globalShortcut.unregister(s[k]); } catch { /* none */ } if (on && s[k]) { try { globalShortcut.register(s[k], m[k]); } catch { /* conflict */ } } }
}
export const unregisterAll = () => globalShortcut.unregisterAll();
