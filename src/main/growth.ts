import { kvGet, kvSet } from './db';
import { bus } from './bus';

// Lightweight local gamification: points for recall / proactive use / finishing tasks. Purely local.
export function growthInfo() {
  const points = kvGet<number>('growth.points', 0);
  const level = Math.floor(Math.sqrt(points / 8));
  return { points, level, nextAt: Math.pow(level + 1, 2) * 8 };
}
export function addPoints(n: number) { kvSet('growth.points', kvGet<number>('growth.points', 0) + n); bus.emit('growth', growthInfo()); }
