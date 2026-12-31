import { describe, expect, it } from 'vitest';
import { BELL, bearer, bellInfo, bellLine, bellTag, bellWon } from './bell';
import { BELL_ORDERS, compareBell } from './benchmark-salvage';
import { BOARDING, moveCrewById, queueBoard, queueRetreat } from './boarding';
import { passages } from './chart';
import { stopOffers } from './chart-view';
import { createCombat, makeShip, seeded, step, type Combat, type Pirate } from './combat';
import { commandPrompt, createCommandUI, roomInfo, roomLabel, selectCrew } from './commands';
import type { RunState } from './contracts';
import { createLedger, observeBattle, recordOf } from './crew-memory';
import { cuesSince } from './cues';
import { atRig } from './fixtures/at-rig';
import { stand } from './movement';
import { createPortStock, purchase } from './port';
import { recapOf } from './recap';
import { completeVisit, createRun } from './run';
import { hydrateRun, parseSave, snapshotRun, validateSave, VoyageStore } from './save';
import { openBattle } from './spoils';
import { playerThreats, threatText } from './threats';

const HOLD = BELL.room;
const rig = (seed = 3) => { const c = createCombat(makeShip(), 'salvage', seeded(seed)); c.paused = false; return c; };
const play = (c: Combat, seconds: number, until: () => boolean = () => false) => { for (let i = 0; i < seconds * 10 && !c.result && !until(); i++) step(c, .1); };
const mate = (c: Combat, id: string) => [...c.player.crew, ...c.enemy.crew].find(p => p.id === id)!;
/** Her crew stay where they are, Brine out of the hold he keeps, and her guns are quiet, so only what the test does happens. */
const hush = (c: Combat) => { c.boarding.aiEnabled = false; c.enemy.power.cannons = 0; c.paused = false; put(c, 'enemy-0', 5); return c; };
const still = (seed?: number) => hush(rig(seed));
const put = (c: Combat, id: string, room: number = HOLD): Pirate => { const p = mate(c, id); p.shipId = 'enemy'; p.room = room; stand(p); return p; };
const home = (c: Combat, id: string) => { expect(queueRetreat(c, id).ok).toBe(true); play(c, 20, () => mate(c, id).shipId === 'player'); };
const settle = (run: RunState, c: Combat) => completeVisit(run, run.activeVisit!.id, { kind: 'battle', combat: c });
const sink = (c: Combat) => { c.enemy.hull = 0; step(c, .1); };
/** A voyage at the rig with the bell already home and the fight still on. */
function brought(who = 'nell') { const run = atRig(), c = hush(openBattle(run, false)); put(c, who); play(c, 4); home(c, who); expect(c.prize!.home).toBe(true); return { run, c }; }

describe('who gets her bell (#28)', () => {
  it('takes the hold for three seconds, alone in it', () => {
    const c = still(); put(c, 'nell'); play(c, BOARDING.capture - .2); expect(bearer(c)).toBeUndefined(); expect(bellTag(c)).toMatch(/^0\.\ds$/); expect(bellLine(c)!.text).toMatch(/^Taking her bell · 0\.\ds left/);
    play(c, .3); expect(bearer(c)!.id).toBe('nell'); expect(c.boarding.capture.enemy[HOLD].captured).toBe(true); expect(c.events.at(-1)).toBe('Nell has her bell.');
  });
  it('gives nobody anything while the hold is fought for', () => {
    const c = still(); put(c, 'nell'); put(c, 'enemy-1'); play(c, 10); expect(c.boarding.capture.enemy[HOLD].progress).toBe(0); expect(c.prize).toMatchObject({ carrier: null, home: false }); expect(bellTag(c)).toBe('BELL');
    mate(c, 'enemy-1').health = 0; play(c, BOARDING.capture - .2); expect(bearer(c)).toBeUndefined(); play(c, .3); expect(bearer(c)!.id).toBe('nell');
    // A defender who comes too late fights the one who has it already.
    put(c, 'enemy-0'); play(c, 1); expect(bearer(c)!.id).toBe('nell');
  });
  it('gives nothing to one who leaves too soon', () => {
    const c = still(); put(c, 'nell'); play(c, 2.5); home(c, 'nell'); expect(c.prize).toMatchObject({ carrier: null, home: false }); expect(c.boarding.capture.enemy[HOLD].progress).toBe(0);
    sink(c); expect(c.result).toBe('win'); expect(bellWon(c)).toBeNull();
    // The same for one who is sent to another of her rooms.
    const d = still(); put(d, 'nell'); play(d, 2.5); expect(moveCrewById(d, 'nell', 'enemy', 3).ok).toBe(true); play(d, 6); expect(d.prize!.carrier).toBeNull();
  });
  it('makes one bell of two raiders, and the fitter one carries it', () => {
    const c = still(); put(c, 'nell').health = 60; put(c, 'vesper').health = 80; play(c, 4); expect(bearer(c)!.id).toBe('vesper');
    home(c, 'vesper'); expect(c.prize).toMatchObject({ carrier: 'vesper', home: true });
    // Nell holds the hold all this time, and there is nothing left in it.
    play(c, 10); expect(c.boarding.capture.enemy[HOLD].captured).toBe(true); home(c, 'nell'); expect(c.prize!.carrier).toBe('vesper');
    expect(cuesSince(c, 0).filter(q => q.kind === 'bell')).toMatchObject([{ ship: 'enemy', who: 'Vesper' }, { ship: 'player', who: 'Vesper' }]);
    sink(c); expect(bellWon(c)).toEqual({ by: 'vesper', name: 'Vesper' });
  });
});

describe('a carrier who falls', () => {
  it('drops it back into her hold, and it takes three whole seconds again', () => {
    const c = still(); put(c, 'nell'); put(c, 'vesper').health = 90; play(c, 4); expect(bearer(c)!.id).toBe('nell');
    expect(moveCrewById(c, 'nell', 'enemy', 3).ok).toBe(true); play(c, 3); expect(mate(c, 'nell').room).toBe(3);
    mate(c, 'nell').health = 0; step(c, .1); expect(c.prize).toMatchObject({ carrier: null, home: false, fell: 'Nell' });
    expect(bellLine(c)).toEqual({ leads: true, text: 'Nell fell, and the bell is back in her Cargo hold. It can be taken again.' });
    // Vesper stood in a captured hold all along, and it is hers still. That is not enough: three seconds more.
    expect(c.boarding.capture.enemy[HOLD]).toEqual({ progress: 0, captured: true });
    play(c, BOARDING.capture - .3); expect(bearer(c)).toBeUndefined(); play(c, .4); expect(bearer(c)!.id).toBe('vesper');
    expect(cuesSince(c, 0).filter(q => q.room === HOLD && /captured$/.test(q.kind)).map(q => q.kind)).toEqual(['captured']);
    home(c, 'vesper'); sink(c); expect(bellWon(c)!.by).toBe('vesper');
  });
  it('is the same rule on the line: nobody lands, and the bell is in her hold again', () => {
    const c = still(); put(c, 'nell'); play(c, 4); queueRetreat(c, 'nell'); play(c, 5, () => mate(c, 'nell').transit?.phase === 'crossing'); play(c, 1);
    mate(c, 'nell').health = 0; play(c, 10); expect(c.prize).toMatchObject({ carrier: null, home: false, fell: 'Nell' });
    put(c, 'vesper'); play(c, 4); expect(bearer(c)!.id).toBe('vesper');
  });
  it('counts for nothing once the bell is home', () => {
    const c = still(); put(c, 'nell'); play(c, 4); home(c, 'nell'); mate(c, 'nell').health = 0; play(c, 2); expect(c.prize!.home).toBe(true); sink(c); expect(bellWon(c)!.by).toBe('nell');
  });
});

describe('what counts as won', () => {
  it('is a return she lived to see: a win on the way home, or before it, rescues Nell and not the bell', () => {
    for (const leave of [true, false]) {
      const run = atRig(), c = hush(openBattle(run, false)); put(c, 'nell'); play(c, 4);
      if (leave) { queueRetreat(c, 'nell'); play(c, 5, () => mate(c, 'nell').transit?.phase === 'crossing'); play(c, 2.5); }
      expect(mate(c, 'nell').shipId).toBe('enemy'); sink(c); expect(c.result).toBe('win'); expect(mate(c, 'nell').shipId).toBe('player');
      const gold = run.gold; expect(settle(run, c)).toBe(true); expect(run.gold).toBe(gold + 35); expect(run.bell).toBeUndefined();
      expect(run.journal.at(-1)).toContain('Nell was not home yet with her bell, and the bell sank with the rig.'); expect(recordOf(run, 'nell')!.memories.some(m => m.kind === 'bell')).toBe(false);
      expect(recapOf({ ...run, terminalOutcome: 'win', ending: 'victory' })!.gains.join()).not.toContain('bell');
    }
  });
  it('is nothing in a fight that is lost, or that sinks both', () => {
    for (const both of [false, true]) {
      const { run, c } = brought(); c.player.hull = 0; if (both) c.enemy.hull = 0; step(c, .1); expect(c.result).toBe('lose'); expect(bellWon(c)).toBeNull();
      settle(run, c); expect(run.terminalOutcome).toBe('lose'); expect(run.bell).toBeUndefined(); expect(snapshotRun(run)).toBeNull(); expect(recapOf(run)!.gains.join()).not.toContain('bell');
    }
  });
  it('is settled once: one bell, one line for its carrier, one line in the log', () => {
    const { run, c } = brought(); sink(c); expect(c.prize).toMatchObject({ carrier: 'nell', home: true });
    const visit = run.activeVisit!.id, at = run.currentNode; expect(settle(run, c)).toBe(true); const after = JSON.stringify(run);
    expect(completeVisit(run, visit, { kind: 'battle', combat: c })).toBe(false); expect(JSON.stringify(run)).toBe(after);
    expect(run.bell).toEqual({ by: 'nell', name: 'Nell', from: at });
    expect(recordOf(run, 'nell')!.memories.filter(m => m.kind === 'bell')).toEqual([{ kind: 'bell', arrival: run.arrival }]); expect(run.player.crew.filter(p => recordOf(run, p.id)!.memories.some(m => m.kind === 'bell'))).toHaveLength(1);
    expect(run.journal.filter(l => l.includes('bell home'))).toEqual([expect.stringContaining('Plundered 35 gold. Nell had brought her bell home.')]);
    expect(stopOffers(run, at)).toEqual({ arrival: [], offers: '', prize: `Nell brought her bell home. ${BELL.use}` });
    const end = recapOf({ ...run, terminalOutcome: 'win', ending: 'victory' })!; expect(end.highlight).toBe('Nell took the bell of the Black Fin salvage rig and brought it home.'); expect(end.gains).toContain('The salvage rig’s bell');
  });
  it('leaves the win as it was without it', () => {
    const run = atRig(), c = openBattle(run, false); c.paused = false; step(c, .1); sink(c); settle(run, c); expect(run.bell).toBeUndefined(); expect(run.journal.at(-1)).not.toContain('bell'); expect(snapshotRun(run)).not.toHaveProperty('bell');
  });
});

/** Orders as a captain gives them, on a paused battle and through the real rules, until she is sunk. */
function fightFor(c: Combat, id: string) {
  const ledger = createLedger(c); expect(queueBoard(c, id, HOLD).ok).toBe(true); c.paused = false;
  for (let i = 0; i < 6000 && !c.result; i++) {
    const p = bearer(c); if (p && !p.transit) { c.paused = true; expect(queueRetreat(c, p.id).ok).toBe(true); c.paused = false; }
    step(c, .1); observeBattle(ledger, c, .1);
  }
  return ledger;
}
describe('a real fight', () => {
  it('is won by a recruit who brings the bell home, and the save keeps it', () => {
    const run = atRig(22, r => { r.gold = 60; const stock = r.activeVisit!.stock = createPortStock(r.seed, r.currentNode); expect(purchase(r, stock, 'recruit-gunner')).toEqual({ ok: true }); });
    const hand = run.player.crew.at(-1)!; expect(hand.id).toMatch(/^recruit/);
    const c = openBattle(run, false), ledger = fightFor(c, hand.id); expect(c).toMatchObject({ result: 'win', prize: { carrier: hand.id, home: true } }); expect(c.enemy.hull).toBe(0);
    expect(completeVisit(run, run.activeVisit!.id, { kind: 'battle', combat: c, ledger })).toBe(true); expect(run.bell).toEqual({ by: hand.id, name: hand.name, from: run.currentNode });
    const again = hydrateRun(JSON.parse(JSON.stringify(snapshotRun(run)))); expect(again.bell).toEqual(run.bell); expect(recordOf(again, hand.id)!.memories.at(-1)!.kind).toBe('bell'); expect(snapshotRun(again)).toEqual(snapshotRun(run));
  });
  it('is the same fight to the last bit with the bell taken out of it', () => {
    for (const seed of [1, 2, 3]) {
      const state = (c: Combat) => { const { prize: _, events: __, ...rest } = c; return JSON.stringify({ ...rest, rng: c.rng.state!() }); }, [c, bare] = [rig(seed), rig(seed)]; delete bare.prize;
      for (const d of [c, bare]) { queueBoard(d, 'nell', HOLD); play(d, 9.5); queueRetreat(d, 'nell'); play(d, 60); }
      expect(c.prize!.home).toBe(true); expect(state(c)).toBe(state(bare));
    }
  });
  it('is the same fight with a carrier who falls while a second raider keeps the hold', () => {
    const state = (c: Combat) => { const { prize: _, events: __, boarding, ...rest } = c; return JSON.stringify({ ...rest, capture: boarding.capture.enemy.map(x => x.captured), rng: c.rng.state!() }); };
    const raid = (d: Combat) => {
      const till = (until: () => boolean) => { play(d, 60, until); expect(until()).toBe(true); };
      queueBoard(d, 'nell', HOLD); till(() => d.boarding.capture.enemy[HOLD].captured); expect(moveCrewById(d, 'nell', 'enemy', 1).ok).toBe(true);
      till(() => queueBoard(d, 'vesper', HOLD).ok); till(() => mate(d, 'nell').health <= 0); play(d, 1);
      return d;
    };
    const c = raid(rig(1)), bare = rig(1); delete bare.prize; raid(bare);
    expect(c.prize).toMatchObject({ carrier: null, fell: 'Nell' }); expect(mate(c, 'vesper')).toMatchObject({ shipId: 'enemy', room: HOLD }); expect(state(c)).toBe(state(bare));
    expect(cuesSince(c, 0).filter(q => q.kind === 'recaptured' && q.ship === 'enemy' && q.room === HOLD && q.at > c.prize!.at - .05)).toEqual([]);
  });
  it('has no bell against the other two', () => { for (const enemy of ['black-fin', 'pale-sovereign'] as const) { const c = createCombat(makeShip(), enemy, seeded(5)); expect(c).not.toHaveProperty('prize'); hush(c); put(c, 'nell'); play(c, 4); expect([bellLine(c), bellTag(c), bellInfo(c, 'enemy')]).toEqual([null, null, '']); } });
});

describe('saves', () => {
  const won = () => { const { run, c } = brought(); sink(c); settle(run, c); return run; };
  it('start the attempt again from the opening, and keep one bell after the win', () => {
    const data = new Map<string, string>(), store = new VoyageStore(() => ({ getItem: k => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: k => { data.delete(k); } }));
    const load = () => { const r = store.load(); if (r.status !== 'ok') throw new Error(JSON.stringify(r)); return hydrateRun(r.data); };
    const run = atRig(); expect(store.checkpoint(run)).toBe(true); const c = openBattle(run, false); fightHome(c); store.updateTutorial({ aim: true, hook: true }); store.updatePosts(run.player.crew);
    const again = load(), d = openBattle(again, false); expect(again.bell).toBeUndefined(); expect(d.prize).toEqual({ carrier: null, home: false, fell: null, at: 0 }); expect(recordOf(again, 'nell')!.memories.some(m => m.kind === 'bell')).toBe(false);
    fightHome(d); sink(d); settle(again, d); expect(store.checkpoint(again)).toBe(true);
    for (let i = 0; i < 2; i++) { const kept = load(); expect(kept.bell).toEqual(again.bell); expect(recordOf(kept, 'nell')!.memories.filter(m => m.kind === 'bell')).toHaveLength(1); expect(store.checkpoint(kept)).toBe(true); store.updateLoadout(kept.equipment); }
  });
  function fightHome(c: Combat) { hush(c); put(c, 'nell'); play(c, 4); home(c, 'nell'); expect(c.prize!.home).toBe(true); }
  it('load without a bell, or after its carrier has deserted', () => {
    const run = won(), { bell: _, ...old } = snapshotRun(run)!; expect(hydrateRun(validateSave(old) as never).bell).toBeUndefined();
    run.player.crew = run.player.crew.filter(p => p.id !== 'nell'); run.memory.crew = run.memory.crew.filter(r => r.id !== 'nell'); const parsed = parseSave(JSON.stringify(snapshotRun(run))); expect(parsed.status).toBe('ok');
  });
  it('are refused with a bell nobody can have', () => {
    const good = snapshotRun(won())!, bell = good.bell!; expect(typeof validateSave(good)).toBe('object');
    for (const bad of [null, true, 'bell', [], {}, { ...bell, from: 'sea-2-0' }, { ...bell, from: 'pale-sovereign' }, { ...bell, from: 7 }, { ...bell, by: '' }, { ...bell, by: 'a b' }, { ...bell, by: 9 }, { ...bell, name: 'Rook' }, { ...bell, name: '' }, { ...bell, name: 'x'.repeat(25) }, { ...bell, spent: false }, { ...bell, spent: 1 }]) expect(parseSave(JSON.stringify({ ...good, bell: bad })), JSON.stringify(bad)).toEqual({ status: 'invalid', reason: 'bad bell' });
    // Nor before she was met, or while she still floats.
    for (const run of [createRun(22), atRig()]) expect(validateSave({ ...snapshotRun(run)!, bell })).toBe('bad bell');
  });
});

describe('what the captain is told', () => {
  it('names the prize, what it asks and what it is good for before Sail', () => {
    const run = atRig(), id = run.currentNode, port = createRun(22), rigs = port.chart.nodes.filter(n => stopOffers(port, n.id).prize).map(n => n.depth);
    expect(stopOffers(port, id).prize).toBe(`Optional: her bell, if its carrier gets home alive before she sinks. ${BELL.use}`); expect(new Set(rigs)).toEqual(new Set([4]));
    expect(passages(run.chart, id).every(e => !stopOffers(run, e.to).prize)).toBe(true);
  });
  it('says who has it, how to bring it home and that it is home', () => {
    const c = still(), ui = createCommandUI(), line = () => commandPrompt(c, ui).primary.text; expect(roomInfo(c, 'enemy', HOLD)).toContain('Her bell hangs here'); expect(roomLabel(c, ui, 'enemy', HOLD)).toMatch(/ · her bell is here$/); expect(roomInfo(c, 'player', HOLD)).not.toContain('bell');
    put(c, 'nell'); play(c, 4); expect(line()).toBe('Nell has her bell. Crew orders → Retreat: it is yours only if Nell gets home before she sinks.'); expect(bellTag(c)).toBe('NELL HAS IT'); expect(roomLabel(c, ui, 'enemy', HOLD)).toMatch(/ · Nell has her bell$/);
    // Her own card answers with the bell; another pirate's answers for themselves.
    selectCrew(c, ui, 'nell'); expect(line()).toMatch(/^Nell has her bell/); selectCrew(c, ui, 'vesper'); expect(line()).toMatch(/^Vesper in Ward-witch/); ui.selectedId = null; ui.mode = 'inspect'; c.paused = false;
    queueRetreat(c, 'nell'); expect(line()).toBe('Nell is on the way home with her bell, first to the enemy Cargo hold.'); play(c, 1); expect(line()).toMatch(/^Nell is bringing her bell home · lands in 2\.\ds\. Do not sink her before that\.$/); expect(bellTag(c)).toMatch(/^NELL \ds$/);
    play(c, 5, () => c.prize!.home); expect(line()).toBe('Nell brought her bell home. Sink her and it is yours.'); expect(bellTag(c)).toBeNull(); expect(roomInfo(c, 'enemy', HOLD)).toContain('Nell has brought her bell home.'); expect(roomInfo(c, 'player', HOLD)).toContain('Her bell is safe here.');
    play(c, BELL.news + .2); expect(line()).toMatch(/^Firing at/);
  });
  it('lets a danger speak first, but not a boarder who can do no harm', () => {
    const c = rig(), ui = createCommandUI(), brine = () => playerThreats(c).find(t => t.kind !== 'aimed'); queueBoard(c, 'nell', HOLD); play(c, 20, () => !!bearer(c));
    expect(brine()!.strip).toBe('cut-off'); expect(commandPrompt(c, ui)).toMatchObject({ primary: { text: expect.stringMatching(/^Nell has her bell/) }, secondary: threatText(brine()!) });
    queueRetreat(c, 'nell'); play(c, 5, () => mate(c, 'nell').transit?.phase === 'crossing'); play(c, .3);
    // With Nell off her ship Brine is after our planks again, and that costs hull.
    expect(brine()!.strip).toBe('coming'); expect(commandPrompt(c, ui).primary).toEqual({ text: threatText(brine()!), tone: 'danger' });
  });
});

it('comes home for a captain who calls at once or ten seconds late, never for one who forgets', () => {
  const [without, quick, two, late, never, gunner] = compareBell([1, 2, 3, 4]); expect(BELL_ORDERS).toHaveLength(6);
  for (const r of [without, quick, two, late, never, gunner]) expect(r.wins, r.orders).toBe(4);
  for (const r of [quick, two, late]) { expect(r.brought, r.orders).toBe(4); expect(r.down, r.orders).toBe(0); expect(r.hullLoss, r.orders).toBeLessThan(without.hullLoss + 5); }
  for (const r of [without, never, gunner]) expect(r.brought, r.orders).toBe(0);
  expect(never.down).toBe(1);
}, 60_000);
