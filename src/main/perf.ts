import { powerMonitor } from 'electron';
import { getSettings } from './settings';

export const onBattery = () => { try { return powerMonitor.isOnBatteryPower(); } catch { return false; } };
export const isLite = () => getSettings().perf.lite;
/** "eco" = light mode, or battery saver while unplugged */
export const isEco = () => isLite() || (getSettings().perf.batterySaver && onBattery());
