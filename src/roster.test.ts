import { describe, expect, it } from 'vitest';
import { finalizeBoarding, moveCrewById, queueBoard, queueRetreat, stepBoarding } from './boarding';
import { nodeAt, passages } from './chart';
import { createCombat, postOf, seeded, step } from './combat';
import { createCommandUI, selectCrew, syncCommands } from './commands';
import type { FeatureAdapters, RunState } from './contracts';
import {
  checkMutiny, createLedger, crewMarks, ensureRecords, LOYALTY, observeBattle, recordBattle,
  recordOf, remember, resolveMutiny, tiesOf,
} from './crew-memory';
import { deriveModifiers } from './equipment';
import { pirateMark } from './identity';
import { HELM, RAIL, RIGGING } from './locations';
import { validLocation } from './plans';
import { createPortStock, isPortStock, purchase, quotePurchase } from './port';
import { crewCapacity, makeExpandedShip } from './roster';
import { commitJump, completeVisit, createExpandedRun, createRun, initializePort } from './run';
import {
  EXPANDED_SAVE_KEY, hydrateRun, parseSave, SAVE_KEY, snapshotRun, validateSave, VoyageStore,
  type SaveData, type StorageLike,
} from './save';

const features: FeatureAdapters = {
  boarding: { queueBoard, queueRetreat, moveCrewById, stepBoarding, finalizeBoarding, mount: () => ({ dispose() {} }) },
  port: { createPortStock, quotePurchase, purchase, mount: () => ({ dispose() {} }) },
};
class Storage implements StorageLike {
  data = new Map<string, string>();
  getItem(key: string) { return this.data.get(key) ?? null; }
  setItem(key: string, raw: string) { this.data.set(key, raw); }
  removeItem(key: string) { this.data.delete(key); }
}
function restore(store: VoyageStore) {
  const loaded = store.load();
  if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
  return hydrateRun(loaded.data);
}
function roundTrip(run: RunState) {
  const storage = new Storage(), store = new VoyageStore(() => storage, EXPANDED_SAVE_KEY);
  expect(store.checkpoint(run)).toBe(true);
  return restore(store);
}
function badges(run: RunState) {
  const marks = crewMarks(run);
  return run.player.crew.map(p => pirateMark(p.name, marks.get(p.id)!).label);
}
function win(run: RunState) {
  const visit = run.activeVisit!;
  const combat = createCombat(run.player, false, seeded(visit.battleSeed!), deriveModifiers(run.equipment));
  const ledger = createLedger(combat);
  combat.paused = false;
  for (let i = 0; i < 12000 && !combat.result; i++) {
    step(combat, .1);
    observeBattle(ledger, combat, .1);
  }
  expect(combat.result).toBe('win');
  expect(completeVisit(run, visit.id, { kind: 'battle', combat, ledger }, features)).toBe(true);
}
function reachPort(count = 4) {
  const run = createExpandedRun(7, count);
  expect(commitJump(run, passages(run.chart, run.currentNode)[0].to).ok).toBe(true);
  expect(completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice: 0 })).toBe(true);
  expect(commitJump(run, passages(run.chart, run.currentNode)[0].to).ok).toBe(true);
  win(run);
  expect(commitJump(run, run.chart.nodes.find(n => n.kind === 'port')!.id).ok).toBe(true);
  expect(initializePort(run, features)).toBe(true);
  return run;
}

describe('expanded crew (#70)', () => {
  it('opens with Kit at the wheel alongside the same three specialists', () => {
    const run = createExpandedRun(7), baseline = createRun(7);
    expect(run.player.crew.slice(0, 3)).toEqual(baseline.player.crew);
    expect(run.player.crew.map(postOf)).toEqual([0, 3, 1, HELM]);
    expect(run.player.crew[3]).toMatchObject({ id: 'kit', name: 'Kit', trait: 'None', room: HELM, destination: HELM });
    expect(recordOf(run, 'kit')).toMatchObject({ loyalty: LOYALTY.original, mark: 'square' });
    expect(crewCapacity(baseline.player)).toBe(5);
    expect(crewCapacity(run.player)).toBe(24);
    expect(baseline.player.crew).toHaveLength(3);
  });

  it.each([4, 5, 6, 16, 24])('keeps %i people distinct and selectable across reordering, injury and reload', count => {
    const run = createExpandedRun(61, count), marks = crewMarks(run);
    expect(new Set(badges(run)).size).toBe(count);
    expect(new Set(run.player.crew.map(p => p.name)).size).toBe(count);
    expect(run.player.crew.every(p => validLocation(run.player, postOf(p)) && p.room === postOf(p))).toBe(true);
    const combat = createCombat(run.player), ui = createCommandUI();
    for (const p of combat.player.crew) {
      expect(selectCrew(combat, ui, p.id).ok).toBe(true);
      expect(ui.selectedId).toBe(p.id);
    }
    const last = combat.player.crew.at(-1)!;
    last.health = 0;
    syncCommands(combat, ui);
    expect(ui.selectedId).toBeNull();
    expect(selectCrew(combat, ui, last.id).ok).toBe(false);
    expect(selectCrew(combat, ui, 'missing').ok).toBe(false);
    run.player.crew.reverse();
    const restored = roundTrip(run);
    expect(restored.player.crew).toEqual(run.player.crew);
    expect(crewMarks(restored)).toEqual(marks);
    expect(restored.memory.crew.map(r => r.id)).toEqual(restored.player.crew.map(p => p.id));
  });

  it('retains individual orders and selection through a shuffle, then clears a departed selection', () => {
    const run = createExpandedRun(3, 24);
    const combat = createCombat(run.player), ui = createCommandUI();
    const pirate = run.player.crew.at(-1)!;
    expect(selectCrew(combat, ui, pirate.id).ok).toBe(true);
    expect(moveCrewById(combat, pirate.id, 'player', RAIL).ok).toBe(true);
    const route = [...pirate.route!];
    run.player.crew.reverse();
    syncCommands(combat, ui);
    expect(ui.selectedId).toBe(pirate.id);
    expect(run.player.crew[0]).toMatchObject({ id: pirate.id, destination: RAIL, route });
    expect(run.player.crew.slice(1).every(p => !p.route)).toBe(true);
    run.player.crew.shift();
    ensureRecords(run);
    syncCommands(combat, ui);
    expect(ui.selectedId).toBeNull();
    expect(moveCrewById(combat, pirate.id, 'player', 1).ok).toBe(false);
    expect(roundTrip(run).player.crew.map(p => p.id)).not.toContain(pirate.id);
  });

  it('keeps even 24 people who share an initial visually distinct, including after departures', () => {
    const run = createExpandedRun(3, 24);
    run.memory.crew = [];
    run.player.crew.forEach((p, i) => { p.name = `Piper ${i}`; });
    ensureRecords(run);
    const marks = crewMarks(run);
    expect(new Set(badges(run)).size).toBe(24);
    run.player.crew.splice(0, 6);
    ensureRecords(run);
    const restored = roundTrip(run);
    for (const r of restored.memory.crew) expect(r.mark).toBe(marks.get(r.id));
  });

  it('uses earned gold to hire a fifth and sixth pirate, carries orders, equipment and history through another win', () => {
    let run = reachPort();
    // 25 to start, −15 lent and +40 repaid by the lamplighter, 35 from the Black Fin, 15 of wreckage on the way to port.
    expect(run.gold).toBe(100);
    for (const item of ['recruit-gunner', 'recruit-mender']) {
      const stock = run.activeVisit!.stock;
      expect(quotePurchase(run, stock, item)).toMatchObject({ ok: true, effect: expect.stringContaining('/24') });
      expect(purchase(run, stock, item).ok).toBe(true);
      expect(run.memory.crew.at(-1)).toMatchObject({ id: run.player.crew.at(-1)!.id, loyalty: LOYALTY.recruit });
      run = roundTrip(run);
      expect(purchase(run, run.activeVisit!.stock, item)).toEqual({ ok: false, reason: 'Sold out' });
    }
    expect(run.gold).toBe(20);
    expect(run.player.crew).toHaveLength(6);
    const stock = run.activeVisit!.stock;
    if (!isPortStock(stock)) throw new Error('Port stock missing');
    expect(stock.items[1].description).toContain('24');
    expect(completeVisit(run, run.activeVisit!.id, { kind: 'port' })).toBe(true);
    const [gunner, mender] = run.player.crew.slice(-2);
    gunner.post = RAIL; mender.post = RIGGING;
    remember(run, 'rook', 'side-by-side', gunner.id);
    remember(run, 'nell', 'slighted', mender.id);
    const marks = crewMarks(run);
    run.player.crew.reverse();
    const battle = passages(run.chart, run.currentNode).find(e => nodeAt(run.chart, e.to)?.kind === 'battle')!;
    expect(commitJump(run, battle.to).ok).toBe(true);
    // Exercise the checkpoint's equipment fields independently of the two-hire budget.
    run.equipment = { weapon: 'chainshot', charms: ['witchglass'] };
    win(run);
    const restored = roundTrip(run);
    expect(snapshotRun(restored)).toEqual(snapshotRun(run));
    expect(crewMarks(restored)).toEqual(marks);
    expect(tiesOf(restored, 'rook')).toContainEqual(expect.objectContaining({ kind: 'bond', with: gunner.id }));
    expect(tiesOf(restored, 'nell')).toContainEqual(expect.objectContaining({ kind: 'grudge', with: mender.id }));
    const next = createCombat(restored.player);
    expect(next.player.crew[0]).toMatchObject({ id: mender.id, room: RIGGING });
    expect(next.player.crew[1]).toMatchObject({ id: gunner.id, room: RAIL });
  });

  it('rejects invalid recruit identities atomically at port', () => {
    const run = reachPort();
    const stock = run.activeVisit!.stock;
    if (!isPortStock(stock)) throw new Error('Port stock missing');
    for (const id of ['rook', 'enemy-0', 'unknown', 'forged|id', '']) {
      stock.items[1].recruit!.id = id;
      const before = structuredClone(run);
      expect(purchase(run, stock, 'recruit-gunner').ok).toBe(false);
      expect(run).toEqual(before);
    }
  });

  it('reserves incapacitated berths and rejects a 25th purchase without debiting or overwriting a checkpoint', () => {
    const run = reachPort(23);
    const stock = run.activeVisit!.stock;
    expect(purchase(run, stock, 'recruit-gunner')).toEqual({ ok: true });
    run.player.crew[2].health = 0;
    const before = structuredClone(run);
    expect(purchase(run, stock, 'recruit-mender')).toEqual({ ok: false, reason: 'Crew full' });
    expect(run).toEqual(before);
    const storage = new Storage(), store = new VoyageStore(() => storage, EXPANDED_SAVE_KEY);
    expect(store.checkpoint(run)).toBe(true);
    run.player.crew.push({ ...run.player.crew[0], id: 'overflow' });
    expect(store.checkpoint(run)).toBe(false);
    expect(snapshotRun(restore(store))).toEqual(snapshotRun(before));
  });

  it('keeps a crowded fight’s bonds and injuries when a whole company fights side by side', () => {
    const run = createExpandedRun(7, 24), combat = createCombat(run.player);
    const ledger = createLedger(combat);
    for (const p of combat.player.crew) p.room = p.destination = HELM;
    Object.assign(combat.enemy.crew[0], { shipId: 'player', room: HELM });
    observeBattle(ledger, combat, 3);
    ledger.downed.add('kit');
    recordBattle(run, combat, ledger);
    const restored = roundTrip(run);
    expect(tiesOf(restored, 'kit').filter(t => t.kind === 'bond')).toHaveLength(23);
    expect(recordOf(restored, 'kit')!.memories.map(m => m.kind)).toContain('downed');
  });

  it('keeps surviving marks and memories through a departure at full capacity', () => {
    const run = createExpandedRun(7, 24);
    commitJump(run, passages(run.chart, run.currentNode)[0].to);
    completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice: 0 });
    for (const p of run.player.crew) { p.morale = 0; recordOf(run, p.id)!.loyalty = 0; }
    const event = checkMutiny(run)!, marks = crewMarks(run);
    const outcome = resolveMutiny(run, event.id, 'rally');
    expect(outcome).toMatchObject({ ok: true, success: false });
    const restored = roundTrip(run);
    expect(restored.player.crew).toHaveLength(23);
    expect(recordOf(restored, event.ringleader)).toBeUndefined();
    for (const r of restored.memory.crew) expect(r.mark).toBe(marks.get(r.id));
  });

  it.each([3, 4.5, 25, NaN])('rejects an unsupported playtest count of %s', count => {
    expect(() => makeExpandedShip(count)).toThrow(RangeError);
  });
});

describe('expanded checkpoints', () => {
  it('leaves a legacy save untouched through expanded saves, cross-mode attempts and retirement', () => {
    const storage = new Storage(), normal = new VoyageStore(() => storage), expanded = new VoyageStore(() => storage, EXPANDED_SAVE_KEY);
    const old = snapshotRun(createRun(2))!;
    delete old.memory;
    delete old.mutiny;
    const raw = JSON.stringify(old);
    storage.setItem(SAVE_KEY, raw);
    const legacy = restore(normal), run = createExpandedRun(2);
    expect(legacy.player.crew.map(p => p.id)).toEqual(['rook', 'nell', 'vesper']);
    expect(expanded.load().status).toBe('empty');
    expect(expanded.checkpoint(run)).toBe(true);
    expect(normal.checkpoint(run)).toBe(false);
    expect(expanded.checkpoint(legacy)).toBe(false);
    expect(restore(expanded).player.crew).toHaveLength(4);
    run.terminalOutcome = 'lose';
    expect(normal.checkpoint(run)).toBe(false);
    expect(expanded.checkpoint(run)).toBe(true);
    expect(expanded.load().status).toBe('empty');
    expect(storage.getItem(SAVE_KEY)).toBe(raw);
    storage.setItem(EXPANDED_SAVE_KEY, raw);
    storage.setItem(SAVE_KEY, JSON.stringify(snapshotRun(createExpandedRun(2))));
    expect(expanded.load().status).toBe('invalid');
    expect(normal.load().status).toBe('invalid');
  });

  it('patches posts by ID without overwriting the battle opening or accepting a stranger or duplicate', () => {
    const storage = new Storage(), store = new VoyageStore(() => storage, EXPANDED_SAVE_KEY);
    const run = createExpandedRun(7, 16);
    expect(store.checkpoint(run)).toBe(true);
    const kit = run.player.crew[3], rook = run.player.crew[0];
    kit.post = 5; rook.post = HELM; rook.health = 0;
    expect(store.updatePosts(run.player.crew.reverse())).toBe(true);
    const saved = store.current()!;
    expect(saved.ship.crew[0]).toMatchObject({ id: 'rook', post: HELM, health: 100 });
    expect(saved.ship.crew[3]).toMatchObject({ id: 'kit', post: 5 });
    kit.post = HELM;
    expect(store.updatePosts(run.player.crew)).toBe(false);
    const stale = run.player.crew.slice(1);
    expect(store.updatePosts(stale)).toBe(false);
    expect(store.updatePosts([...stale, { id: 'ghost' }])).toBe(false);
    expect(store.updatePosts([...stale, stale[0]])).toBe(false);
    expect(store.current()).toEqual(saved);
    expect(snapshotRun(restore(store))).toEqual(saved);
  });

  const invalid: [string, (save: SaveData) => void][] = [
    ['oversized crew', d => { d.ship.crew.push({ ...d.ship.crew[0], id: 'extra' }); }],
    ['duplicate ID', d => { d.ship.crew[0].id = d.ship.crew[1].id; }],
    ['empty crew', d => { d.ship.crew = []; d.memory!.crew = []; }],
    ['prototype ID', d => { d.ship.crew[0].id = d.memory!.crew[0].id = '__proto__'; }],
    ['reserved ID', d => { d.ship.crew[0].id = d.memory!.crew[0].id = 'captain'; }],
    ['enemy ID', d => { d.ship.crew[0].id = d.memory!.crew[0].id = 'enemy-1'; }],
    ['illegal ID', d => { d.ship.crew[0].id = d.memory!.crew[0].id = 'rogue|rook'; }],
    ['duplicate post at the wheel', d => { d.ship.crew[0].post = HELM; }],
    ['invalid post', d => { d.ship.crew[0].post = 9; }],
    ['invalid location', d => { d.ship.crew[0].room = 9; }],
    ['missing crew record', d => { d.memory!.crew.pop(); }],
    ['missing memory', d => { delete d.memory; }],
    ['duplicate visible mark', d => { d.ship.crew[1].name = 'Ray'; d.memory!.crew[1].mark = d.memory!.crew[0].mark; }],
    ['overlong history', d => { d.memory!.crew[0].memories = Array.from({ length: 32 }, () => ({ kind: 'burned', arrival: 0 })); }],
    ['duplicate numbered shield', d => { d.memory!.crew[0].mark = d.memory!.crew[1].mark = 1; }],
    ['invalid shield number', d => { d.memory!.crew[0].mark = 25; }],
    ['invalid mode', d => { Object.assign(d.ship, { expanded: 'yes' }); }],
  ];
  it.each(invalid)('rejects %s before hydration', (_, mutate) => {
    const data = snapshotRun(createExpandedRun(2, 24))!;
    mutate(data);
    expect(typeof validateSave(data)).toBe('string');
    expect(parseSave(JSON.stringify(data)).status).toBe('invalid');
  });
});
