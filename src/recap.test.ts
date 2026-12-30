import { describe, expect, it } from 'vitest';
import { createCombat, step, type Combat } from './combat';
import { BOSS, nodeAt, passages, type NodeKind } from './chart';
import { commitJump, completeVisit, createRun, previewJump } from './run';
import type { FeatureAdapters, RunState } from './contracts';
import { finalizeBoarding, moveCrewById, queueBoard, queueRetreat, stepBoarding } from './boarding';
import { createLedger, observeBattle, type BattleLedger } from './crew-memory';
import { createPortStock, purchase, quotePurchase } from './port';
import { hydrateRun, parseSave, snapshotRun, VoyageStore, type SaveData, type StorageLike } from './save';
import { HISTORY, HISTORY_KEY, openVoyage, VoyageHistory } from './history';
import { readRecap, recapOf, type Recap } from './recap';
import { refit } from './shipwright';
import { offerSpoils, openBattle, takeSpoils } from './spoils';
import { endScreen, pastVoyages } from './end-view';

const features: FeatureAdapters = {
  boarding: { queueBoard, queueRetreat, moveCrewById, stepBoarding, finalizeBoarding, mount: () => ({ dispose() {} }) },
  port: { createPortStock, quotePurchase, purchase, mount: () => ({ dispose() {} }) },
};
class MemoryStorage implements StorageLike {
  data = new Map<string, string>(); stuck = false;
  getItem(key: string) { return this.data.get(key) ?? null; }
  setItem(key: string, value: string) { if (this.stuck) throw new Error('full'); this.data.set(key, value); }
  removeItem(key: string) { if (this.stuck) throw new Error('stuck'); this.data.delete(key); }
}
const kindHere = (run: RunState) => nodeAt(run.chart, run.currentNode)!.kind;
/** Sails on, to a place of this kind if there is one, at this cost in fog. The chart is put back at once. */
function sail(run: RunState, kind?: NodeKind, cost: 1 | 2 = 1) {
  const next = passages(run.chart, run.currentNode); run.chart.edges.forEach(e => { e.jumpCost = cost; });
  const to = next.find(e => nodeAt(run.chart, e.to)!.kind === kind) ?? next.find(e => nodeAt(run.chart, e.to)!.kind !== 'port')!;
  expect(commitJump(run, to.to).ok).toBe(true); run.chart = createRun(run.seed).chart;
}
type Fight = (c: Combat, ledger: BattleLedger) => void;
/** One battle as the app plays it: a ledger from the opening, then the settled visit. */
function fight(run: RunState, result: 'win' | 'lose', during: Fight = () => {}) {
  const c = openBattle(run, kindHere(run) === 'boss'), ledger = createLedger(c);
  c.boarding.aiEnabled = false; c.paused = false; during(c, ledger);
  c[result === 'win' ? 'enemy' : 'player'].hull = 0; step(c, .1); observeBattle(ledger, c, .1); expect(c.result).toBe(result);
  const outcome = { kind: 'battle', combat: c, ledger } as const, visit = run.activeVisit!.id;
  expect(completeVisit(run, visit, outcome, features)).toBe(true); expect(completeVisit(run, visit, outcome, features)).toBe(false);
  if (!run.terminalOutcome) { const offer = offerSpoils(run); if (offer) takeSpoils(run, offer, 'cutlasses'); }
}
const answer = (run: RunState, choice = 0) => expect(completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice })).toBe(true);
/** Everything up to the Sovereign, by way of the second Black Fin if the lanes allow. */
function toBoss(run: RunState, during?: Fight, choice = 0) {
  while (run.currentNode !== BOSS) { sail(run, 'battle'); if (run.screen === 'encounter') answer(run, choice); else if (run.currentNode !== BOSS) fight(run, 'win', during); }
}
const played = (c: Combat, ledger: BattleLedger, seconds: number) => { for (let i = 0; i < seconds * 10; i++) { step(c, .1); observeBattle(ledger, c, .1); } };
const raid: Fight = (c, ledger) => { c.enemy.crew.forEach(p => { p.health = 0; }); c.enemy.power.cannons = 0; expect(queueBoard(c, 'vesper', 0).ok).toBe(true); played(c, ledger, 15); };
const hurt: Fight = c => { c.player.crew[0].health = 0; c.player.crew[1].health = 11.4; };
function reload(run: RunState): RunState {
  const result = parseSave(JSON.stringify(snapshotRun(run))); if (result.status !== 'ok') throw new Error(JSON.stringify(result));
  return hydrateRun(result.data);
}

describe('how a voyage ended (#33)', () => {
  it('a home-only win names the guns, and counts the crew before the rescue healed them', () => {
    const run = createRun(44); toBoss(run); fight(run, 'win', hurt);
    expect(run.player.crew.map(p => p.health)).toEqual([100, 100, 100]);
    const r = recapOf(run)!; expect(r).toMatchObject({ ending: 'victory', place: 'The Pale Sovereign', depth: 6, standing: 2, crew: 3, reason: 'The Pale Sovereign is gone. Dawn belongs to your crew.' });
    expect(r.why).toBe('The guns alone sank the Pale Sovereign in 0:00. 2 of 3 were still standing.');
    expect(r.highlight).toBe('Rook went down fighting the Pale Sovereign.');
    expect(r.route).toHaveLength(6); expect(r.route.at(-1)).toBe('Sovereign'); expect(r.gains).toEqual(['Black Fin cutlasses', 'The lamplighter repaid her debt']); expect(readRecap(structuredClone(r))).toEqual(r);
  });
  it('a boarded win names the boarder and the room, and credits no rescue that did not happen', () => {
    const run = createRun(44); toBoss(run); fight(run, 'win', raid);
    const r = recapOf(run)!; expect(r.why).toMatch(/^Guns and boarders sank the Pale Sovereign in 0:15\.$/); expect(r.standing).toBe(3);
    expect(r.highlight).toBe('Vesper boarded the Pale Sovereign and captured her Cannons.');
  });
  it('credits a rescue only to those who fell aboard the enemy', () => {
    const end = (during: Fight) => { const run = createRun(44); toBoss(run); fight(run, 'win', during); return recapOf(run)!; };
    const away = end((c, ledger) => { raid(c, ledger); c.player.crew.find(p => p.id === 'vesper')!.health = 0; });
    expect(away.why).toBe('Guns and boarders sank the Pale Sovereign in 0:15. 2 of 3 were still standing; Vesper was carried home.');
    const board: Fight = (c, ledger) => { queueBoard(c, 'vesper', 0); played(c, ledger, 7); }, fall: Fight = c => { c.player.crew.find(p => p.id === 'vesper')!.health = 0; };
    expect(end((c, ledger) => { board(c, ledger); fall(c, ledger); }).highlight).toBe('Vesper boarded the Pale Sovereign and had to be carried home.');
    // Back aboard before the fall: there was nobody to fetch.
    const back = end((c, ledger) => { board(c, ledger); expect(queueRetreat(c, 'vesper').ok).toBe(true); played(c, ledger, 7); expect(c.player.crew.find(p => p.id === 'vesper')!.shipId).toBe('player'); fall(c, ledger); });
    expect(back.why).toMatch(/ 2 of 3 were still standing\.$/); expect(back.highlight).toBe('Vesper boarded the Pale Sovereign.');
    // One fell on each ship.
    expect(end((c, ledger) => { board(c, ledger); fall(c, ledger); c.player.crew[0].health = 0; }).why).toMatch(/ 1 of 3 was still standing; Vesper was carried home\.$/);
  });
  it('a win with the whole crew down says that nobody stood', () => {
    const run = createRun(44); toBoss(run); fight(run, 'win', c => { c.player.crew.forEach(p => { p.health = 0; }); });
    expect(recapOf(run)!.why).toBe('The guns alone sank the Pale Sovereign in 0:00. Nobody was still standing.');
  });
  it('keeps what an earlier battle showed, through reloads, desertion and an uneventful end', () => {
    let run = createRun(44); sail(run); answer(run); sail(run); fight(run, 'win', hurt);
    expect(run.tale.battles).toEqual([expect.objectContaining({ won: true, before: 180, after: 180, standing: 2, crew: 3, downed: ['Rook'], carried: [], weakest: { name: 'Nell', health: 12 } })]);
    const tale = structuredClone(run.tale); run = reload(run); expect(run.tale).toEqual(tale);
    run.player.crew.shift(); toBoss(run); run = reload(run); fight(run, 'win');
    expect(recapOf(run)!.highlight).toBe('Rook went down fighting the Black Fin.'); expect(recapOf(run)).toMatchObject({ standing: 2, crew: 2 });
  });
  it('says so when somebody only just stood, when nobody fell, and nothing at all when it does not know', () => {
    const close = createRun(44); toBoss(close); fight(close, 'win', c => { c.player.crew[1].health = 11.4; });
    expect(recapOf(close)!.highlight).toBe('Nell came through the fight with the Pale Sovereign on 12 health.');
    const easy = createRun(44); toBoss(easy, undefined, 1); fight(easy, 'win'); expect(recapOf(easy)!.highlight).toBe('Nobody went down in any battle.');
    const old = createRun(44); toBoss(old); const data = JSON.parse(JSON.stringify(snapshotRun(old))) as SaveData; delete data.tale;
    const result = parseSave(JSON.stringify(data)); if (result.status !== 'ok') throw new Error('old save'); const again = hydrateRun(result.data);
    fight(again, 'win'); expect(recapOf(again)).toMatchObject({ ending: 'victory', highlight: null });
  });
  it('a battle lost tells what she went in with, and whether the enemy went down too', () => {
    const run = createRun(44); sail(run); answer(run); sail(run); run.player.hull = 62; fight(run, 'lose', hurt);
    expect(recapOf(run)).toMatchObject({ ending: 'sunk', place: 'The Black Fin', depth: 2, reason: 'The Wayward sank to The Black Fin', why: 'She went in with 62 of 180 hull and held out for 0:00.', standing: 2, hull: 0, highlight: null, gains: [] });
    expect(run.player.crew[0].health).toBe(0);
    const both = createRun(44); sail(both); answer(both); sail(both); fight(both, 'lose', c => { c.enemy.hull = 0; c.player.hull = 0; });
    expect(recapOf(both)!.why).toMatch(/The Black Fin went down with her\.$/);
  });
  it('a price too high, a first contact with no hull left and the second contact each say which it was', () => {
    const reef = createRun(1); sail(reef); nodeAt(reef.chart, reef.currentNode)!.encounterId = 'widows-passage'; reef.player.hull = 18; answer(reef, 1);
    expect(recapOf(reef)).toMatchObject({ ending: 'choice', reason: 'The haunted reef claimed the Wayward', why: 'It cost all the hull the Wayward had left.', depth: 1, standing: 3 });
    const fog = createRun(2); fog.player.hull = 30; fog.fogFront = 0; sail(fog);
    expect(recapOf(fog)).toMatchObject({ ending: 'fog', reason: 'The ghost armada sank the Wayward', why: 'The fog’s touch costs 30 hull, and the Wayward had no more than that.' });
    let caught = createRun(2); caught.fogFront = 0; sail(caught); const first = nodeAt(caught.chart, caught.currentNode)!; answer(caught); caught = reload(caught);
    expect(caught.tale.fogAt).toBe(first.id); caught.fogFront = 1; sail(caught);
    const r = recapOf(caught)!; expect(r).toMatchObject({ ending: 'caught', reason: 'Overtaken by the ghost armada', depth: 2 });
    expect(r.why).toMatch(new RegExp(`^The fog caught her at ${first.name.replace(/^The /, 'the ')} and again at the Black Fin\\.`));
  });
  it('counts treacherous passages from the route sailed, and hull lost only when every battle is known', () => {
    // The browser script's fog route: treacherous, treacherous into the fog, normal, treacherous into it again.
    const run = createRun(2);
    for (const id of ['sea-1-2', 'sea-2-2', 'sea-3-0', 'sea-4-1']) { expect(commitJump(run, id).ok).toBe(true); if (run.screen === 'encounter') answer(run); else if (!run.terminalOutcome) fight(run, 'win'); }
    expect(recapOf(run)).toMatchObject({ ending: 'caught', depth: 4 });
    expect(recapOf(run)!.why).toBe('The fog caught her at the Black Fin and again at the Black Fin salvage rig. 3 treacherous passages let it gain a depth each.');
    const worn = createRun(44); sail(worn); answer(worn); sail(worn); fight(worn, 'win', c => { c.player.hull = 100; }); worn.player.hull = 20; worn.fogFront = 2; sail(worn);
    expect(recapOf(worn)!.why).toMatch(/Battles had cost her 80 hull by then\.$/);
    const unknown = structuredClone(worn); unknown.tale.battles = []; expect(recapOf(unknown)!.why).not.toMatch(/Battles/);
  });
  it('tells of the wrecks, the promises that came true and the last shipwright, and still does after a reload', () => {
    // The browser script's fog route: two wrecks paid and a promise kept, then a wreck the fog lets nobody reach.
    let run = createRun(2);
    for (const id of ['sea-1-2', 'sea-2-2', 'sea-3-0', 'sea-4-1']) {
      expect(commitJump(run, id).ok).toBe(true); if (run.terminalOutcome) break;
      if (run.screen === 'encounter') answer(run); else fight(run, 'win'); run = reload(run);
    }
    expect(run.tale).toMatchObject({ kept: [{ node: 'sea-1-2', choice: 0 }], rough: 20 });
    expect(recapOf(run)).toMatchObject({ ending: 'caught', gains: ['Black Fin cutlasses', '30 gold from 2 wrecks', 'The dead captain repaid his debt'], highlight: expect.stringMatching(/^The dead captain’s divers/) });
    expect(readRecap(JSON.parse(JSON.stringify(recapOf(run))))).toEqual(recapOf(run));
    for (const [id, gain] of [['mend', 'Hull mended by the last shipwright'], ['planks', 'Planking doubled by the last shipwright']] as const) {
      let far = createRun(44); while (nodeAt(far.chart, far.currentNode)!.depth < 5) { sail(far, 'battle'); if (far.screen === 'encounter') answer(far, 1); else fight(far, 'win'); }
      far.gold = 30; far.player.hull = 100; expect(refit(far, id).ok).toBe(true); far = reload(far); sail(far); fight(far, 'win');
      expect(recapOf(far)!.gains.at(-1)).toBe(gain);
    }
  });
  it('counts the fog and rough water beside the battles when the last of the hull was paid away, and an idol as a memory but no gain', () => {
    const lost = (rough: number, battle: boolean, fogAt: string | null = null) => {
      const run = createRun(44); sail(run); answer(run, 1); sail(run); fight(run, 'win', c => { if (battle) c.player.hull = 100; });
      run.tale.rough = rough; run.tale.fogAt = fogAt; sail(run); nodeAt(run.chart, run.currentNode)!.encounterId = 'widows-passage'; run.player.hull = 18; answer(run, 1); return recapOf(run)!.why;
    };
    expect(lost(20, true)).toBe('It cost all the hull the Wayward had left. Battles had cost her 72 hull and rough water 20 by then.');
    expect(lost(20, true, 'sea-1-2')).toBe('It cost all the hull the Wayward had left. Battles had cost her 72 hull, the fog 30 and rough water 20 by then.');
    expect(lost(0, false, 'sea-1-2')).toBe('It cost all the hull the Wayward had left. The fog had cost her 30 hull by then.');
    expect(lost(10, false)).toBe('It cost all the hull the Wayward had left. Rough water had cost her 10 hull by then.');
    expect(lost(0, false)).toBe('It cost all the hull the Wayward had left.');
    const run = createRun(44); toBoss(run); run.chart.nodes.find(n => n.id === run.tale.kept.at(-1)!.node)!.encounterId = 'weeping-idol'; fight(run, 'win');
    expect(recapOf(run)!.highlight).toMatch(/^The weeping idol found its voice/); expect(recapOf(run)!.gains).toEqual(['Black Fin cutlasses']);
  });
  it('has nothing to say while the voyage goes on', () => { const run = createRun(44); expect(recapOf(run)).toBeNull(); sail(run); expect(recapOf(run)).toBeNull(); });
});

describe('the tale in the saved voyage', () => {
  it('refuses facts the voyage cannot have', () => {
    const run = createRun(44); sail(run); answer(run); sail(run); fight(run, 'win', hurt);
    const data = JSON.parse(JSON.stringify(snapshotRun(run))) as SaveData, [battle] = data.tale!.battles, broken = (tale: unknown) => parseSave(JSON.stringify({ ...data, tale }));
    expect(broken(data.tale).status).toBe('ok');
    // Written before the stories were dealt: no promise kept and no rough water, which is how it loads.
    const { kept: _, rough: __, ...early } = data.tale!, loaded = broken(early); expect(loaded.status === 'ok' && loaded.data.tale).toEqual({ ...early, kept: [], rough: 0 });
    const made = data.clearedNodeIds[1];
    for (const tale of [null, [], {}, { ...data.tale, rough: -1 }, { ...data.tale, rough: 'x' }, { ...data.tale, kept: 'x' }, { ...data.tale, kept: [{ node: made, choice: 0 }] }, { ...data.tale, kept: [{ node: 'nowhere', choice: 0 }] }, { ...data.tale, begun: -1 }, { ...data.tale, fogAt: 'nowhere' }, { ...data.tale, battles: [battle, battle] },
      ...[{ nodeId: BOSS }, { won: false }, { seconds: 'x' }, { standing: 9 }, { downed: ['x'.repeat(25)] }, { carried: undefined }, { carried: ['Nell'] }, { boarded: [7] }, { held: [{ name: 'Rook', room: 9 }] }, { weakest: { name: 'Rook', health: 0 } }].map(x => ({ ...data.tale, battles: [{ ...battle, ...x }] }))]) {
      expect(broken(tale)).toEqual({ status: 'invalid', reason: 'bad tale' });
    }
  });
});

describe('past voyages', () => {
  const lost = (seed: number, begun: number) => { const run = createRun(seed); run.tale.begun = begun; run.player.hull = 30; run.fogFront = 0; sail(run); return run; };
  it('records a voyage once, whatever repeats, and two on the same seed as two', () => {
    const storage = new MemoryStorage(), history = new VoyageHistory(() => storage), run = lost(2, 100);
    expect(history.record(recapOf(run))).toBe(true); const raw = storage.data.get(HISTORY_KEY);
    for (let i = 0; i < 3; i++) expect(new VoyageHistory(() => storage).record(recapOf(run))).toBe(false);
    expect(storage.data.get(HISTORY_KEY)).toBe(raw); expect(history.record(null)).toBe(false);
    expect(history.record(recapOf(lost(2, 200)))).toBe(true); expect(history.list().map(v => v.id)).toEqual(['2:200', '2:100']);
  });
  it('never offers a finished voyage under Continue, even if the page closed before the save was cleared', () => {
    const storage = new MemoryStorage(), store = new VoyageStore(() => storage), history = new VoyageHistory(() => storage);
    const run = createRun(44); run.tale.begun = 5; toBoss(run); store.checkpoint(run); expect(openVoyage(store, history).status).toBe('ok');
    fight(run, 'win'); history.record(recapOf(run));
    expect(store.load().status).toBe('ok'); expect(openVoyage(store, history)).toEqual({ status: 'empty' }); expect(store.load().status).toBe('empty'); expect(history.list()).toHaveLength(1);
    // The same seed again is another voyage.
    const next = createRun(44); next.tale.begun = 6; store.checkpoint(next); expect(openVoyage(store, history).status).toBe('ok');
  });
  it('a new voyage carries nothing over from the last', () => {
    const run = createRun(44); toBoss(run); fight(run, 'win', hurt); const next = createRun(45);
    expect([next.player.hull, next.gold, next.equipment, next.spoils, next.tale, next.ending, next.journal]).toEqual([180, 25, { weapon: 'roundshot', charms: [] }, { pending: null, taken: null }, { begun: 0, fogAt: null, battles: [], kept: [], rough: 0 }, undefined, []]);
  });
  it('keeps the last few and clears them without touching the voyage under way', () => {
    const storage = new MemoryStorage(), store = new VoyageStore(() => storage), history = new VoyageHistory(() => storage);
    const live = createRun(7); sail(live); store.checkpoint(live); const save = storage.data.get('skeleton-crew.voyage');
    for (let i = 1; i <= HISTORY.limit + 3; i++) history.record(recapOf(lost(i, i)));
    expect(history.list().map(v => v.begun)).toEqual([8, 7, 6, 5, 4]); expect(new VoyageHistory(() => storage).list()).toHaveLength(HISTORY.limit);
    expect(storage.data.get('skeleton-crew.voyage')).toBe(save); expect(history.clear()).toBe(true); expect(history.list()).toEqual([]);
    expect(storage.data.get('skeleton-crew.voyage')).toBe(save); expect(openVoyage(store, history).status).toBe('ok');
  });
  it('falls back to the recap at hand when storage is missing, full or damaged', () => {
    const recap = recapOf(lost(2, 1))!;
    for (const broken of [() => null, () => undefined, () => { throw new Error('denied'); }]) {
      const history = new VoyageHistory(broken); expect(history.list()).toEqual([]); expect(history.record(recap)).toBe(false); expect(history.clear()).toBe(false);
      expect(openVoyage(new VoyageStore(broken), history).status).toBe('unavailable');
    }
    const storage = new MemoryStorage(), history = new VoyageHistory(() => storage); storage.stuck = true;
    expect(history.record(recap)).toBe(false); expect(history.clear()).toBe(false); expect(endScreen(recap, [])).toContain('id="restart"'); storage.stuck = false;
    for (const raw of ['', 'nonsense', 'null', '7', '[]', '{}', '{"version":2,"voyages":[]}', '{"version":1,"voyages":{}}', 'x'.repeat(HISTORY.size + 1)]) { storage.data.set(HISTORY_KEY, raw); expect(history.list()).toEqual([]); }
    // One damaged entry never costs the others, and the next voyage is recorded over it.
    const bad: unknown[] = [null, 4, {}, ...([['ending', 'toString'], ['id', '9'], ['id', '1:999'], ['depth', 0], ['reason', ''], ['why', 'x'.repeat(301)], ['route', [1]], ['route', Array(7).fill('x')], ['gold', -1], ['hull', 999], ['standing', 9], ['highlight', 5]] as const).map(([k, v]) => ({ ...recap, [k]: v }))];
    storage.data.set(HISTORY_KEY, JSON.stringify({ version: 1, voyages: [...bad, recap, recap] })); expect(history.list()).toEqual([recap]);
    expect(history.record(recapOf(lost(3, 2)))).toBe(true); expect(history.list()).toHaveLength(2);
  });
  it('shows stored text as text', () => {
    const evil = '<img src=x onerror=alert(1)>', recap: Recap = { ...recapOf(lost(2, 1))!, place: evil, reason: evil, why: evil, highlight: evil, route: [evil], gains: [evil] };
    expect(readRecap(recap)).toEqual(recap); for (const html of [endScreen(recap, [evil]), pastVoyages([recap])]) { expect(html).not.toContain('<img'); expect(html).toContain('&lt;img'); }
  });
});
