import fs from 'fs';
import path from 'path';
import { dataDir } from './paths';
import { dayKey } from './db';

export const logsDir = () => { const d = path.join(dataDir(), 'logs'); fs.mkdirSync(d, { recursive: true }); return d; };
const file = () => path.join(logsDir(), `${new Date().toISOString().slice(0, 10)}.log`);

export function log(level: 'info' | 'warn' | 'error', msg: string, extra?: unknown) {
  const line = `${new Date().toISOString()} [${level.toUpperCase()}] ${msg}${extra ? ' ' + (extra instanceof Error ? extra.stack : typeof extra === 'string' ? extra : JSON.stringify(extra)) : ''}\n`;
  try { fs.appendFileSync(file(), line); } catch { /* disk full / readonly: never crash because of logging */ }
  if (level === 'error') console.error(line.trim());
}
export function logTail(n = 120): string {
  try { return fs.readFileSync(file(), 'utf8').split('\n').slice(-n).join('\n'); } catch { return ''; }
}
export function initLogging() {
  process.on('uncaughtException', (e) => log('error', 'uncaughtException', e));
  process.on('unhandledRejection', (e) => log('error', 'unhandledRejection', e as any));
  try { for (const f of fs.readdirSync(logsDir())) { const p = path.join(logsDir(), f); if (Date.now() - fs.statSync(p).mtimeMs > 14 * 864e5) fs.unlinkSync(p); } } catch { /* ignore */ }
  log('info', `ContextJelly started (${dayKey()})`);
}
