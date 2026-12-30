import { describe, expect, it } from 'vitest';
import { VoyageHistory } from './history';
import { victoryMark } from './crew-choice';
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
    expect(logbook.note(recapOf(createRun(1)), [])).toBe(false); for (const ending of ['sunk', 'choice', 'fog', 'caught'] as const) expect(logbook.note(ended(1, 5, ending), [], 60)).toBe(false);
    expect([logbook.firstVictory(), storage.data.size]).toEqual([null, 0]);
    expect(logbook.note(ended(1, 5), [ended(1, 5)], 60)).toBe(true); const raw = storage.data.get(LOGBOOK_KEY);
    // The same win settled again, a reload, and another win later.
    for (const recap of [ended(1, 5), ended(1, 5), ended(2, 9)]) expect(new Logbook(() => storage).note(recap, [recap], 90)).toBe(false);
    expect(storage.data.get(LOGBOOK_KEY)).toBe(raw); expect(new Logbook(() => storage).firstVictory()).toEqual({ id: '1:5', won: 60 });
  });
  it('dates the mark by the day she sank, not the day the voyage began, and leaves the date out when nobody knows it', () => {
    const day = (time: number) => new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    const storage = new MemoryStorage(), logbook = new Logbook(() => storage), begun = Date.UTC(2026, 11, 1, 12), won = Date.UTC(2026, 11, 30, 12);
    expect(victoryMark(null)).toBe(''); logbook.note(ended(1, begun), [], won); expect(victoryMark(logbook.firstVictory())).toMatch(new RegExp(` The Pale Sovereign, sunk · ${day(won)}</p>$`));
    storage.data.clear(); logbook.adopt([ended(1, begun)]); expect(victoryMark(logbook.firstVictory())).toMatch(/ The Pale Sovereign, sunk<\/p>$/);
  });
  it('is no victory for a voyage already lost in another tab, and stays one if the other tab loses later', () => {
    const storage = new MemoryStorage(), history = new VoyageHistory(() => storage), logbook = new Logbook(() => storage);
    const settle = (...voyage: Parameters<typeof ended>) => { const recap = ended(...voyage); history.record(recap); return logbook.note(recap, history.list(), 60); };
    for (const [seed, ending] of [[1, 'sunk'], [2, 'choice'], [3, 'fog'], [4, 'caught']] as const) { settle(seed, 5, ending); expect(settle(seed, 5)).toBe(false); }
    expect(storage.data.has(LOGBOOK_KEY)).toBe(false); expect(history.list().map(r => r.ending)).not.toContain('victory');
    expect(settle(6, 5)).toBe(true); expect(settle(6, 5, 'sunk')).toBe(false); expect(logbook.firstVictory()?.id).toBe('6:5');
  });
  it('outlives the saved voyage and the list of past voyages', () => {
    const storage = new MemoryStorage(), history = new VoyageHistory(() => storage), logbook = new Logbook(() => storage);
    history.record(ended(1, 5)); logbook.note(ended(1, 5), history.list(), 60); expect(history.clear()).toBe(true); new VoyageStore(() => storage).clear();
    expect(logbook.firstVictory()?.id).toBe('1:5'); expect(logbook.adopt(history.list())).toBe(false);
  });
  it('is found among the past voyages of a captain who won before there was a logbook: the oldest one', () => {
    const storage = new MemoryStorage(), history = new VoyageHistory(() => storage), logbook = new Logbook(() => storage);
    history.record(ended(1, 1, 'fog')); expect(logbook.adopt(history.list())).toBe(false);
    for (const [seed, ending] of [[2, 'victory'], [3, 'victory'], [4, 'sunk']] as const) history.record(ended(seed, seed, ending));
    expect(logbook.adopt(history.list())).toBe(true); expect(logbook.firstVictory()?.id).toBe('2:2'); expect(logbook.adopt(history.list())).toBe(false);
  });
  it('does without storage, and takes nothing damaged for a victory', () => {
    for (const broken of [() => null, () => undefined, () => { throw new Error('denied'); }]) { const logbook = new Logbook(broken); expect(logbook.note(ended(1, 5), [])).toBe(false); expect(logbook.firstVictory()).toBeNull(); }
    const storage = new MemoryStorage(), logbook = new Logbook(() => storage); storage.stuck = true; expect(logbook.note(ended(1, 5), [])).toBe(false); expect(logbook.firstVictory()).toBeNull(); storage.stuck = false;
    for (const raw of ['', 'x', 'null', '7', '[]', '{}', '{"version":1}', '{"version":1,"victory":null}', '{"version":2,"victory":{"id":"1:5","won":5}}', '{"version":1,"victory":{"won":5}}', '{"version":1,"victory":{"id":"x:5","won":5}}', '{"version":1,"victory":{"id":"1:-5","won":5}}', `{"version":1,"victory":{"id":"1:5","won":5},"x":"${'x'.repeat(400)}"}`]) { storage.data.set(LOGBOOK_KEY, raw); expect(logbook.firstVictory(), raw).toBeNull(); }
    // A damaged date costs only the date.
    for (const won of ['"x"', 'null', '-5', '1e99', '0.5']) { storage.data.set(LOGBOOK_KEY, `{"version":1,"victory":{"id":"1:5","won":${won}}}`); expect(logbook.firstVictory(), won).toEqual({ id: '1:5', won: 0 }); }
    // A damaged page is written again by the next victory.
    storage.data.set(LOGBOOK_KEY, 'x'); expect(logbook.note(ended(3, 7), [], 60)).toBe(true); expect(logbook.firstVictory()?.id).toBe('3:7');
  });
});
