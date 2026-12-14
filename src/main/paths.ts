import { app } from 'electron';
import path from 'path';
import fs from 'fs';

// All data lives under %APPDATA%/ContextJelly unless the user moved it (bootstrap.json always stays here).
app.setPath('userData', path.join(app.getPath('appData'), 'ContextJelly'));
const bootFile = () => path.join(app.getPath('userData'), 'bootstrap.json');
const ensure = (p: string) => { fs.mkdirSync(p, { recursive: true }); return p; };

export function defaultDir() { return ensure(app.getPath('userData')); }
export function dataDir(): string {
  try {
    const b = JSON.parse(fs.readFileSync(bootFile(), 'utf8'));
    if (b.dataDir && fs.existsSync(b.dataDir)) return b.dataDir;
  } catch { /* first run */ }
  return defaultDir();
}
export function setDataDir(dir: string) { fs.writeFileSync(bootFile(), JSON.stringify({ dataDir: dir })); }
export const shotsDir = () => ensure(path.join(dataDir(), 'screenshots'));
export const reportsDir = () => ensure(path.join(dataDir(), 'reports'));
export const dbFile = () => path.join(dataDir(), 'contextjelly.db');
export const keysFile = () => path.join(dataDir(), 'keys.json');
export const assetPath = (n: string) => (app.isPackaged ? path.join(process.resourcesPath, n) : path.join(app.getAppPath(), 'build', n));
export const skillsDir = () => (app.isPackaged ? path.join(process.resourcesPath, 'skills') : path.join(app.getAppPath(), 'skills'));
