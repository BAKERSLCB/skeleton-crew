import { describe, expect, it } from 'vitest';
import { VoyageHistory } from './history';
import { Logbook, LOGBOOK_KEY } from './logbook';
import { recapOf, type Ending } from './recap';
import { createRun, endRun } from './run';
import { VoyageStore, type StorageLike } from './save';

class MemoryStorage implements StorageLike {
  data = new Map<string, string>(); stuck = false;
  getItem(key: string) { return this.data.get(key) ?? null; }
  setItem(key: string, value: string) { if (this.stuck) throw new Error('full'); this.data.set(key, value); }
  removeItem(key: string) { this.data.delete(key); }
}
const ended = (seed: number, begun: number, ending: Ending = 'victory') => { const run = createRun(seed); run.tale.begun = begun; run.arrival = 1; run.currentNode = 'sea-1-0'; endRun(run, ending === 'victory' ? 'win' : 'lose', 'It ended', ending); return recapOf(run)!; };

describe('the first victory (#34)', () => {
  it('is written down once, whatever repeats, and never by a loss or a voyage under way', () => {
    const storage = new MemoryStorage(), logbook = new Logbook(() => storage);
    expect(logbook.note(recapOf(createRun(1)))).toBe(false); for (const ending of ['sunk', 'choice', 'fog', 'caught'] as const) expect(logbook.note(ended(1, 5, ending))).toBe(false);
    expect([logbook.firstVictory(), storage.data.size]).toEqual([null, 0]);
    expect(logbook.note(ended(1, 5))).toBe(true); const raw = storage.data.get(LOGBOOK_KEY);
    // The same win settled again, a reload, and another win later.
    for (const recap of [ended(1, 5), ended(1, 5), ended(2, 9)]) expect(new Logbook(() => storage).note(recap)).toBe(false);
    expect(storage.data.get(LOGBOOK_KEY)).toBe(raw); expect(new Logbook(() => storage).firstVictory()).toEqual({ id: '1:5', begun: 5 });
  });
  it('outlives the saved voyage and the list of past voyages', () => {
    const storage = new MemoryStorage(), history = new VoyageHistory(() => storage), logbook = new Logbook(() => storage);
    history.record(ended(1, 5)); logbook.note(ended(1, 5)); expect(history.clear()).toBe(true); new VoyageStore(() => storage).clear();
    expect(logbook.firstVictory()?.id).toBe('1:5'); expect(logbook.adopt(history.list())).toBe(false);
  });
  it('is found among the past voyages of a captain who won before there was a logbook: the oldest one', () => {
    const storage = new MemoryStorage(), history = new VoyageHistory(() => storage), logbook = new Logbook(() => storage);
    history.record(ended(1, 1, 'fog')); expect(logbook.adopt(history.list())).toBe(false);
    for (const [seed, ending] of [[2, 'victory'], [3, 'victory'], [4, 'sunk']] as const) history.record(ended(seed, seed, ending));
    expect(logbook.adopt(history.list())).toBe(true); expect(logbook.firstVictory()?.id).toBe('2:2'); expect(logbook.adopt(history.list())).toBe(false);
  });
  it('does without storage, and takes nothing damaged for a victory', () => {
    for (const broken of [() => null, () => undefined, () => { throw new Error('denied'); }]) { const logbook = new Logbook(broken); expect(logbook.note(ended(1, 5))).toBe(false); expect(logbook.firstVictory()).toBeNull(); }
    const storage = new MemoryStorage(), logbook = new Logbook(() => storage); storage.stuck = true; expect(logbook.note(ended(1, 5))).toBe(false); expect(logbook.firstVictory()).toBeNull(); storage.stuck = false;
    for (const raw of ['', 'x', 'null', '7', '[]', '{}', '{"version":1}', '{"version":1,"victory":null}', '{"version":2,"victory":{"id":"1:5","begun":5}}', '{"version":1,"victory":{"id":"1:6","begun":5}}', '{"version":1,"victory":{"id":"x:5","begun":5}}', '{"version":1,"victory":{"id":"1:-5","begun":-5}}', `{"version":1,"victory":{"id":"1:5","begun":5},"x":"${'x'.repeat(400)}"}`]) { storage.data.set(LOGBOOK_KEY, raw); expect(logbook.firstVictory(), raw).toBeNull(); }
    // A damaged page is written again by the next victory.
    expect(logbook.note(ended(3, 7))).toBe(true); expect(logbook.firstVictory()?.id).toBe('3:7');
  });
});
