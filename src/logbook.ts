/**
 * The captain's logbook (#34): the first victory on this device, which brings the second crew. It has a key of its
 * own, so it outlives the voyage's save and the list of past voyages. Only a finished victory is ever written, and
 * only once. It never throws: without storage there is no logbook, and the Old Watch sails.
 */
import { RECAP, type Recap } from './recap';
import type { StorageLike } from './save';

export const LOGBOOK_KEY = 'skeleton-crew.logbook';
/** `won`: when the Sovereign sank. 0 if that was before there was a logbook: a past voyage only knows the day she sailed. */
export interface Victory { id: string; won: number }

export class Logbook {
  constructor(private readonly getStorage: () => StorageLike | null | undefined) {}
  firstVictory(): Victory | null {
    try {
      const raw = this.getStorage()?.getItem(LOGBOOK_KEY);
      if (!raw || raw.length > 400) return null;
      const value = JSON.parse(raw) as { version?: unknown; victory?: Partial<Victory> } | null, { id, won } = value?.victory ?? {};
      if (value?.version !== 1 || typeof id !== 'string' || !/^\d{1,10}:\d{1,16}$/.test(id)) return null;
      return { id, won: Number.isInteger(won) && won! > 0 && won! <= RECAP.time ? won! : 0 };
    } catch { return null; }
  }
  /**
   * Writes down a first victory. True only the one time it is new and could be kept. A voyage counts once, the way it
   * first ended: one the `past` voyages list as lost brings nothing, even if another tab still had it afloat.
   */
  note(recap: Recap | null | undefined, past: readonly Recap[], won = 0): boolean {
    if (recap?.ending !== 'victory' || this.firstVictory() || past.some(r => r.id === recap.id && r.ending !== 'victory')) return false;
    try { this.getStorage()?.setItem(LOGBOOK_KEY, JSON.stringify({ version: 1, victory: { id: recap.id, won } })); } catch { return false; }
    return this.firstVictory()?.id === recap.id;
  }
  /** Captains who won before there was a logbook: the oldest victory still among their past voyages, newest first as listed. */
  adopt(past: readonly Recap[]): boolean { return this.note(past.filter(r => r.ending === 'victory').at(-1), past); }
}
