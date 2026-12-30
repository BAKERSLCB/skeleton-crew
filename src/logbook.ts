/**
 * The captain's logbook (#34): the first victory on this device, which brings the second crew. It has a key of its
 * own, so it outlives the voyage's save and the list of past voyages. Only a finished victory is ever written, and
 * only once. It never throws: without storage there is no logbook, and the Old Watch sails.
 */
import { voyageId, type Recap } from './recap';
import type { StorageLike } from './save';

export const LOGBOOK_KEY = 'skeleton-crew.logbook';
export interface Victory { id: string; begun: number }

export class Logbook {
  constructor(private readonly getStorage: () => StorageLike | null | undefined) {}
  firstVictory(): Victory | null {
    try {
      const raw = this.getStorage()?.getItem(LOGBOOK_KEY);
      if (!raw || raw.length > 400) return null;
      const value = JSON.parse(raw) as { version?: unknown; victory?: Partial<Victory> } | null, { id, begun } = value?.victory ?? {};
      if (value?.version !== 1 || typeof id !== 'string' || !Number.isSafeInteger(begun) || begun! < 0 || !/^\d{1,10}:/.test(id) || id !== voyageId(Number(id.split(':')[0]), begun)) return null;
      return { id, begun: begun! };
    } catch { return null; }
  }
  /** Writes down a first victory. True only the one time it is new and could be kept. */
  note(recap: Recap | null | undefined): boolean {
    if (recap?.ending !== 'victory' || this.firstVictory()) return false;
    try { this.getStorage()?.setItem(LOGBOOK_KEY, JSON.stringify({ version: 1, victory: { id: recap.id, begun: recap.begun } })); } catch { return false; }
    return this.firstVictory()?.id === recap.id;
  }
  /** Captains who won before there was a logbook: the oldest victory still among their past voyages, newest first as listed. */
  adopt(past: readonly Recap[]): boolean { return this.note(past.filter(r => r.ending === 'victory').at(-1)); }
}
