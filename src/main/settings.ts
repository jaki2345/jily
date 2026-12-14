import { DEFAULT_SETTINGS, Settings, deepMerge, DeepPartial } from '../shared/settings';
import { kvGet, kvSet } from './db';
import { bus } from './bus';

const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o));
let cur: Settings = clone(DEFAULT_SETTINGS);

export function loadSettings() { cur = deepMerge(clone(DEFAULT_SETTINGS), kvGet<any>('settings', {})); }
export const getSettings = (): Settings => cur;

export function patchSettings(p: DeepPartial<Settings>) {
  const prev = cur;
  cur = deepMerge(clone(cur), p);
  kvSet('settings', cur);
  bus.emit('settings', cur, prev);
}
export function setSetting(path: string, value: unknown) {
  const obj: any = {}; let o = obj; const parts = path.split('.');
  parts.forEach((k, i) => { if (i === parts.length - 1) o[k] = value; else { o[k] = {}; o = o[k]; } });
  patchSettings(obj);
}
export function resetSection(section: keyof Settings) { patchSettings({ [section]: clone(DEFAULT_SETTINGS[section]) } as any); }
