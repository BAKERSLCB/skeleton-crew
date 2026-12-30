/** What a battle did to each pirate (`BattleLedger`), as plain data for a checkpoint (#71). A reload must not forget who fought beside whom. */
import type { BattleLedger } from './crew-memory';

type Tally = [string, number][];
export interface SavedLedger { startHull: number; burn: Tally; downed: string[]; boarded: string[]; together: Tally;
  /** Missing from checkpoints written before the ledger kept them (#33). */
  held?: Tally; away?: string[] }
export const packLedger = (l: BattleLedger): SavedLedger =>
  ({ startHull: l.startHull, burn: [...l.burn], downed: [...l.downed], boarded: [...l.boarded], together: [...l.together], held: [...l.held], away: [...l.away] });

const once = (v: unknown[]) => new Set(v).size === v.length;
/** The ledger again, or null if it is not one this crew could have. `rooms`: how many the enemy ship has. */
export function readLedger(value: unknown, crew: readonly string[], maxHull: number, rooms: number): BattleLedger | null {
  if (!value || typeof value !== 'object') return null;
  const l = value as Record<string, unknown>, { held = [], away = [] } = l;
  const ids = (v: unknown): v is string[] => Array.isArray(v) && v.every(id => crew.includes(id)) && once(v);
  const seconds = (v: unknown, known: (key: string) => boolean): v is Tally => Array.isArray(v)
    && v.every(e => Array.isArray(e) && e.length === 2 && typeof e[0] === 'string' && known(e[0]) && Number.isFinite(e[1]) && e[1] >= 0 && e[1] <= 1e6) && once(v.map(e => e[0]));
  const pair = (key: string) => { const [a, b, more] = key.split('|'); return more === undefined && a < b && crew.includes(a) && crew.includes(b); };
  if (typeof l.startHull !== 'number' || !(l.startHull > 0 && l.startHull <= maxHull)) return null;
  if (!ids(l.downed) || !ids(l.boarded) || !seconds(l.burn, id => crew.includes(id)) || !seconds(l.together, pair)) return null;
  if (!ids(away) || !seconds(held, id => crew.includes(id)) || !held.every(([, room]) => Number.isInteger(room) && room < rooms)) return null;
  return { startHull: l.startHull, burn: new Map(l.burn), downed: new Set(l.downed), boarded: new Set(l.boarded), together: new Map(l.together), held: new Map(held), away: new Set(away) };
}
