import { contextBridge, ipcRenderer } from 'electron';

const EVENTS = new Set(['settings:changed', 'data:changed', 'chat:token', 'chat:done', 'chat:tool', 'chat:error', 'jelly:state', 'nav:go', 'card:show', 'glow:fire', 'avatar:fade', 'growth:changed', 'capture:status', 'shortcut:status', 'chatpop:state', 'chatpop:origin', 'voice:toggle', 'jelly:say', 'update:status', 'focus:state', 'jelly:look', 'power:state']);

contextBridge.exposeInMainWorld('api', {
  invoke: (ch: string, ...a: unknown[]) => {
    if (!/^[a-z]+:[a-zA-Z-]+$/.test(ch)) throw new Error('Blocked IPC channel');
    return ipcRenderer.invoke(ch, ...a);
  },
  on: (ch: string, cb: (...a: any[]) => void) => {
    if (!EVENTS.has(ch)) throw new Error('Blocked IPC event');
    const h = (_e: unknown, ...a: any[]) => cb(...a);
    ipcRenderer.on(ch, h);
    return () => ipcRenderer.removeListener(ch, h);
  },
});
