import { app } from 'electron';
import { autoUpdater } from 'electron-updater';
import { getSettings } from './settings';
import { broadcast } from './windows';
import { log } from './log';

export let updateStatus: { state: string; version?: string; progress?: number; error?: string } = { state: app.isPackaged ? 'idle' : 'dev' };
const set = (s: typeof updateStatus) => { updateStatus = s; broadcast('update:status', s); };

export function initUpdater() {
  if (!app.isPackaged) return;
  autoUpdater.logger = { info: (m: any) => log('info', 'updater ' + m), warn: (m: any) => log('warn', 'updater ' + m), error: (m: any) => log('error', 'updater ' + m), debug: () => undefined } as any;
  autoUpdater.autoDownload = getSettings().updates.auto;
  autoUpdater.on('checking-for-update', () => set({ state: 'checking' }));
  autoUpdater.on('update-available', (i) => set({ state: getSettings().updates.auto ? 'downloading' : 'available', version: i.version }));
  autoUpdater.on('update-not-available', () => set({ state: 'latest' }));
  autoUpdater.on('download-progress', (p) => set({ state: 'downloading', progress: Math.round(p.percent), version: updateStatus.version }));
  autoUpdater.on('update-downloaded', (i) => set({ state: 'ready', version: i.version }));
  autoUpdater.on('error', (e) => set({ state: 'error', error: String(e?.message || e).slice(0, 200) }));
  if (getSettings().updates.checkOnStart) setTimeout(() => void checkUpdates(), 15_000);
  setInterval(() => void checkUpdates(), 6 * 3600_000);
}
export async function checkUpdates() {
  if (!app.isPackaged) { set({ state: 'dev' }); return; }
  autoUpdater.autoDownload = getSettings().updates.auto;
  try { await autoUpdater.checkForUpdates(); } catch (e: any) { set({ state: 'error', error: String(e?.message || e).slice(0, 200) }); }
}
export const downloadUpdate = () => autoUpdater.downloadUpdate().catch((e) => log('error', 'download', e));
export const installUpdate = () => autoUpdater.quitAndInstall();
