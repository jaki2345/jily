import { useEffect, useState, useCallback } from 'react';
import type { Settings } from '../shared/settings';
import { deepMerge } from '../shared/settings';

export const inv = (ch: string, ...a: any[]) => window.api.invoke(ch, ...a);
export const on = (ch: string, cb: (...a: any[]) => void) => window.api.on(ch, cb);

export function useSettings(): [Settings | null, (path: string, value: unknown) => void, (p: any) => void] {
  const [s, setS] = useState<Settings | null>(null);
  useEffect(() => { void inv('settings:get').then(setS); return on('settings:changed', setS); }, []);
  const set = useCallback((path: string, value: unknown) => {
    // optimistic local update so sliders feel instant; main broadcasts the authoritative copy
    setS((cur) => { if (!cur) return cur; const o: any = {}; let c = o; const ps = path.split('.'); ps.forEach((k, i) => { if (i === ps.length - 1) c[k] = value; else { c[k] = {}; c = c[k]; } }); return deepMerge(cur, o); });
    void inv('settings:set', path, value);
  }, []);
  const patch = useCallback((p: any) => { setS((cur) => (cur ? deepMerge(cur, p) : cur)); void inv('settings:patch', p); }, []);
  return [s, set, patch];
}
export function useRefresh(...channels: string[]) {
  const [n, setN] = useState(0);
  useEffect(() => { const offs = channels.map((c) => on(c, () => setN((x) => x + 1))); return () => offs.forEach((f) => f()); }, []); // eslint-disable-line
  return n;
}

// Applies palette / density / radius / font / language to the current document (used by every window).
export function applyAppearance(s: Settings) {
  const a = s.appearance, r = document.documentElement;
  const dark = a.theme === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : a.theme === 'dark';
  r.dataset.pal = a.palette === 'auto' ? (dark ? 'abyss' : 'paper') : a.palette;
  r.dataset.density = a.density; r.dataset.radius = a.radius; r.dataset.anim = a.animations && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'on' : 'off'; r.dataset.bubble = s.chat.bubbleStyle;
  r.style.setProperty('--accent', a.accent); r.style.setProperty('--pop-op', s.chat.popupOpacity + '%');
  r.style.fontSize = a.fontSize === 'S' ? '14px' : a.fontSize === 'L' ? '18px' : '16px';
  r.dir = a.language === 'fa' ? 'rtl' : 'ltr'; r.lang = a.language;
}
export function useAppearance(s: Settings | null) { useEffect(() => { if (s) applyAppearance(s); }, [s]); }
// forward uncaught renderer errors to the log file
window.addEventListener('error', (e) => void inv('log:write', 'error', `${e.message} @ ${e.filename}:${e.lineno}`).catch(() => undefined));
window.addEventListener('unhandledrejection', (e) => void inv('log:write', 'error', `unhandled rejection: ${String((e as PromiseRejectionEvent).reason)}`).catch(() => undefined));
