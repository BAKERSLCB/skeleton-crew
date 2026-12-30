import type { Threat } from '../threats';

/** A threat that is really coming: not someone passing through, and not a gun with nobody to fire it. */
export const live = (t: Threat) => !t.passing && !t.held;
/**
 * The two warnings worth the space. The worst of the raid and the next shot to land each keep a place, so neither
 * can hide the other. Several shots at one room count once.
 */
export function warnings(threats: readonly Threat[]): Threat[] {
  const all = threats.filter(live), raid = all.filter(t => t.kind !== 'aimed');
  const shots = all.filter(t => t.kind === 'aimed').sort((a, b) => a.seconds - b.seconds).filter((t, i, list) => list.findIndex(s => s.room === t.room) === i);
  return raid.length && shots.length ? [raid[0], shots[0]] : [...raid, ...shots].slice(0, 2);
}
