import { expect, it } from 'vitest';
import { bearer, BELL } from './bell';
import { finalizeBoarding, moveCrewById, queueBoard, queueRetreat, stepBoarding } from './boarding';
import { BOSS, passages } from './chart';
import { stopOffers } from './chart-view';
import { step, type Combat } from './combat';
import type { FeatureAdapters, RunState } from './contracts';
import { createLedger, observeBattle, recordOf } from './crew-memory';
import { liveCurse, ringBell } from './curse';
import { atRig } from './fixtures/at-rig';
import { openVoyage, VoyageHistory } from './history';
import { recapOf } from './recap';
import { commitJump, completeVisit } from './run';
import { hydrateRun, parseSave, snapshotRun, VoyageStore } from './save';
import { openBattle } from './spoils';

const features: FeatureAdapters = { boarding: { queueBoard, queueRetreat, moveCrewById, stepBoarding, finalizeBoarding, mount: () => ({ dispose() {} }) } };
/** One device: its storage outlives every reload. `end` does what the app does after each settled visit. */
function device() {
  const data = new Map<string, string>(), storage = () => ({ getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } });
  const page = () => ({ store: new VoyageStore(storage), history: new VoyageHistory(storage) });
  return {
    page, save: (run: RunState) => { const { store, history } = page(); history.record(recapOf(run)); expect(store.checkpoint(run)).toBe(true); },
    reload: () => { const { store, history } = page(), r = openVoyage(store, history); if (r.status !== 'ok') throw new Error(JSON.stringify(r)); return hydrateRun(r.data); },
  };
}
/** A battle from its opening, with these orders before every step, until it ends or `until` says so. */
function play(c: Combat, orders: (c: Combat) => void, until: () => boolean = () => false) {
  const ledger = createLedger(c); c.paused = false;
  for (let i = 0; i < 9000 && !c.result && !until(); i++) { orders(c); step(c, .1); observeBattle(ledger, c, .1); }
  return ledger;
}
/** Settles it twice, as two frames might. */
function settle(run: RunState, c: Combat, ledger = createLedger(c)) {
  const visit = run.activeVisit!.id, outcome = { kind: 'battle', combat: c, ledger } as const;
  expect(completeVisit(run, visit, outcome, features)).toBe(true); const after = JSON.stringify(run);
  expect(completeVisit(run, visit, outcome, features)).toBe(false); expect(JSON.stringify(run)).toBe(after);
}
const fetch = (c: Combat) => { const p = bearer(c); if (p) { if (!p.transit) queueRetreat(c, p.id); } else if (!c.prize!.home && c.player.crew[1].shipId === 'player' && !c.player.crew[1].transit) queueBoard(c, 'nell', BELL.room); };
const lines = (run: RunState, words: RegExp) => run.journal.filter(line => words.test(line));
const WON = { by: 'nell', name: 'Nell' };

/** Steals it by real orders, sails on to the last approach and meets the Pale Sovereign, with a reload at every stop. */
function toBoss(d: ReturnType<typeof device>, steal = true): RunState {
  let run = atRig(); const from = run.currentNode; d.save(run);
  if (steal) { const lost = openBattle(run, false); play(lost, fetch, () => lost.prize!.home); expect(lost.prize!.home).toBe(true); run = d.reload(); expect(run.bell).toBeUndefined(); }
  const c = openBattle(run, false), ledger = play(c, steal ? fetch : () => {}); expect(c.result).toBe('win'); settle(run, c, ledger); d.save(run);
  run = d.reload(); expect(run.bell).toEqual(steal ? { ...WON, from } : undefined); if (steal) expect(stopOffers(run, from).prize).toBe('Nell brought her bell home. It breaks the Sovereign’s curse, once.');
  expect(commitJump(run, passages(run.chart, from)[0].to).ok).toBe(true); d.save(run); run = d.reload();
  expect(completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice: 1 }, features)).toBe(true); d.save(run); run = d.reload();
  expect(commitJump(run, BOSS).ok).toBe(true); d.save(run); return d.reload();
}

it('a bell stolen at depth 4 rings once at depth 6, whatever is reloaded on the way (#28, #29)', () => {
  const d = device(); let run = toBoss(d); const { bell } = run, saved = d.page().store.load(), gold = run.gold;
  // Rung, but the page closes before she sinks: the fight opens again, with the same curse and the bell unspent.
  const first = openBattle(run, true); expect(first.bell).toEqual(WON); expect(first).not.toHaveProperty('prize'); play(first, () => {}, () => !!liveCurse(first)); expect(ringBell(first)).toBe(true); play(first, () => {}, () => first.elapsed > 200);
  expect(first.result).toBeNull(); expect(d.page().store.load()).toEqual(saved); run = d.reload(); expect(run.bell).toEqual(bell); expect(lines(run, /curse/)).toEqual([]);
  const c = openBattle(run, true), rings: boolean[] = [], ledger = play(c, () => { if (liveCurse(c)) rings.push(ringBell(c), ringBell(c)); });
  expect(rings).toEqual([true, false]); expect(c.result).toBe('win'); expect(c.curse).toMatchObject({ room: first.curse!.room, end: 'bell', by: ['Nell'], hull: 20 });
  settle(run, c, ledger); expect(run.bell).toEqual({ ...bell, spent: true }); expect(run.terminalOutcome).toBe('win'); expect(run.gold).toBe(gold + 65);
  // One line for the theft, one for what it did, and one for its thief.
  expect(lines(run, /bell/)).toEqual([expect.stringContaining('Nell had brought her bell home.'), expect.stringMatching(/^The bell Nell recovered broke her curse on our .* and saved 20 hull\.$/)]);
  expect(recordOf(run, 'nell')!.memories.filter(m => m.kind === 'bell')).toHaveLength(1);
  const end = recapOf(run)!; expect(end.highlight).toBe('The bell Nell recovered broke the curse of the Pale Sovereign and saved 20 hull.'); expect(end.gains.filter(g => /bell/.test(g))).toHaveLength(1);
  // The voyage is over: it is among the past ones once, and there is nothing left to continue.
  d.save(run); d.save(run); const { store, history } = d.page(); expect(openVoyage(store, history).status).toBe('empty'); expect(history.list()).toEqual([end]);
});
it('a page that closes as she sinks, before her save is put away, brings back neither the voyage nor the bell', () => {
  const d = device(), run = toBoss(d), c = openBattle(run, true), ledger = play(c, ringBell); settle(run, c, ledger); const { store, history } = d.page(); history.record(recapOf(run));
  expect(store.load().status).toBe('ok'); expect(openVoyage(store, history).status).toBe('empty'); expect(store.load().status).toBe('empty'); expect(history.list()).toHaveLength(1);
});
it('a spent bell stays spent in a save, and its thief need not be aboard for it to ring', () => {
  const run = toBoss(device()), load = () => { const r = parseSave(JSON.stringify(snapshotRun(run))); if (r.status !== 'ok') throw new Error(JSON.stringify(r)); return hydrateRun(r.data); };
  run.player.crew = run.player.crew.filter(p => p.id !== 'nell'); run.memory.crew = run.memory.crew.filter(r => r.id !== 'nell'); const c = openBattle(load(), true); play(c, () => {}, () => !!liveCurse(c)); expect(ringBell(c)).toBe(true); expect(c.curse!.by).toEqual(['Nell']);
  run.bell!.spent = true; const again = load(); expect(again.bell).toEqual({ ...run.bell, spent: true }); const later = openBattle(again, true); expect(later).not.toHaveProperty('bell'); play(later, () => {}, () => !!liveCurse(later)); expect(ringBell(later)).toBe(false);
});
it('without the theft, or with a bell nobody rings, the voyage tells what did happen', () => {
  const bare = toBoss(device(), false), c = openBattle(bare, true); expect(c).not.toHaveProperty('bell'); settle(bare, c, play(c, ringBell)); expect(c.curse!.end).toBe('fell'); expect(lines(bare, /bell/)).toEqual([]);
  const kept = toBoss(device()), k = openBattle(kept, true); settle(kept, k, play(k, () => {})); expect(k.curse!.end).toBe('fell'); expect(kept.bell).not.toHaveProperty('spent'); expect(lines(kept, /bell/)).toHaveLength(1);
  expect(kept.terminalOutcome).toBe('win'); expect(recapOf(kept)!.highlight).toBe('Nell took the bell of the Black Fin salvage rig and brought it home.');
});
it('whoever breaks the curse aboard her is remembered before a bell that was only carried', () => {
  const run = toBoss(device()), c = openBattle(run, true); settle(run, c, play(c, () => { const p = c.player.crew[1]; if (liveCurse(c) && p.shipId === 'player' && !p.transit) queueBoard(c, 'nell', 1); }));
  expect(c.curse!.end).toBe('seized'); expect(run.bell).not.toHaveProperty('spent'); expect(recapOf(run)!.highlight).toBe('Nell boarded the Pale Sovereign and broke her curse.');
});
