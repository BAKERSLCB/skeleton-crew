/**
 * The last few finished voyages, on this device (#33). They have a key of their own and never touch the voyage
 * under way. Like the voyage's store this never throws: without storage there is simply no history, and the end
 * of a voyage still shows its own recap.
 */
import { readRecap, voyageId, type Recap } from './recap';
import type { LoadResult, StorageLike, VoyageStore } from './save';

export const HISTORY_KEY = 'skeleton-crew.past-voyages';
export const HISTORY = { version: 1, limit: 5, size: 40_000 } as const;

export class VoyageHistory {
  constructor(private readonly getStorage: () => StorageLike | null | undefined) {}
  /** Newest first. Anything damaged is left out. */
  list(): Recap[] {
    try {
      const raw = this.getStorage()?.getItem(HISTORY_KEY);
      if (!raw || raw.length > HISTORY.size) return [];
      const value = JSON.parse(raw) as { version?: unknown; voyages?: unknown } | null;
      if (value?.version !== HISTORY.version || !Array.isArray(value.voyages)) return [];
      const seen = new Set<string>();
      return value.voyages.flatMap(v => { const r = readRecap(v); if (!r || seen.has(r.id)) return []; seen.add(r.id); return [r]; }).slice(0, HISTORY.limit);
    } catch { return []; }
  }
  has(id: string): boolean { return this.list().some(v => v.id === id); }
  /** Records a finished voyage once: a repeated ending, before or after a reload, changes nothing. */
  record(recap: Recap | null): boolean {
    const past = this.list();
    if (!recap || past.some(v => v.id === recap.id)) return false;
    try { const storage = this.getStorage(); storage?.setItem(HISTORY_KEY, JSON.stringify({ version: HISTORY.version, voyages: [recap, ...past].slice(0, HISTORY.limit) })); return !!storage; } catch { return false; }
  }
  clear(): boolean { try { const storage = this.getStorage(); storage?.removeItem(HISTORY_KEY); return !!storage; } catch { return false; } }
}
/** The voyage to continue. One that has already ended is put away, even if the page closed before its save was cleared. */
export function openVoyage(store: VoyageStore, history: VoyageHistory): LoadResult {
  const loaded = store.load();
  if (loaded.status !== 'ok' || !history.has(voyageId(loaded.data.seed, loaded.data.tale?.begun))) return loaded;
  store.clear(); return { status: 'empty' };
}
