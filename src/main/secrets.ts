import { safeStorage } from 'electron';
import fs from 'fs';
import { keysFile } from './paths';

type Store = Record<string, string>;
const read = (): Store => { try { return JSON.parse(fs.readFileSync(keysFile(), 'utf8')); } catch { return {}; } };
const write = (s: Store) => fs.writeFileSync(keysFile(), JSON.stringify(s));

// API keys are encrypted with the OS (DPAPI on Windows) via Electron safeStorage. Never stored in plaintext.
export function setSecret(provider: string, key: string) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('OS encryption is not available; refusing to store the key in plaintext.');
  const s = read();
  if (!key) delete s[provider]; else s[provider] = safeStorage.encryptString(key).toString('base64');
  write(s);
}
export function getSecret(provider: string): string {
  const v = read()[provider];
  if (!v) return '';
  try { return safeStorage.decryptString(Buffer.from(v, 'base64')); } catch { return ''; }
}
export const hasSecret = (provider: string) => !!read()[provider];
export function maskedSecret(provider: string) {
  const k = getSecret(provider);
  return k ? `${k.slice(0, 4)}${'•'.repeat(8)}${k.slice(-3)}` : '';
}
