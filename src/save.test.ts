import { describe, expect, it } from 'vitest';
import { createCombat, seeded, step, type Combat } from './combat';
import { BOSS, nodeAt, passages } from './chart';
import { commitJump, completeVisit, createRun, encounters, initializePort, previewJump, visitSeed } from './run';
import { routeRoomOrder, type FeatureAdapters, type RunState } from './contracts';
import { finalizeBoarding, moveCrewById, queueBoard, queueRetreat, stepBoarding } from './boarding';
import { createPortStock, isPortStock, purchase, quotePurchase } from './port';
import { deriveModifiers } from './equipment';
import { openVoyage, VoyageHistory } from './history';
import { describeSave, hydrateRun, parseSave, SAVE_KEY, snapshotRun, validateSave, VoyageStore, type SaveData, type StorageLike } from './save';

const features: FeatureAdapters = {
  boarding: { queueBoard, queueRetreat, moveCrewById, stepBoarding, finalizeBoarding, mount: () => ({ dispose() {} }) },
  port: { createPortStock, quotePurchase, purchase, mount: () => ({ dispose() {} }) },
};
/** Injectable storage fixture that records writes and can be made to fail. */
class MemoryStorage implements StorageLike {
  data = new Map<string, string>(); writes = 0; failWrites = false; failReads = false;
  getItem(key: string) { if (this.failReads) throw Object.assign(new Error('denied'), { name: 'SecurityError' }); return this.data.get(key) ?? null; }
  setItem(key: string, value: string) { if (this.failWrites) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' }); this.writes++; this.data.set(key, value); }
  removeItem(key: string) { this.data.delete(key); }
}
const roundTrip = (run: RunState) => {
  const raw = JSON.stringify(snapshotRun(run));
  const result = parseSave(raw); if (result.status !== 'ok') throw new Error(`unexpected ${JSON.stringify(result)}`);
  return hydrateRun(result.data);
};
function greedy(run: RunState) {
  const choices = encounters[nodeAt(run.chart, run.currentNode)!.encounterId!].choices;
  return choices.filter(c => !c.requires).map((c, i) => [c.gold, i]).sort((a, b) => b[0] - a[0])[0][1];
}
function sail(run: RunState, to: string) { expect(commitJump(run, to).ok).toBe(true); }
function battleFor(run: RunState): Combat {
  return createCombat(run.player, nodeAt(run.chart, run.currentNode)!.kind === 'boss', seeded(run.activeVisit!.battleSeed!), deriveModifiers(run.equipment));
}
/** Deterministic scripted orders: original stations, aim at Cargo hold, Vesper boards at 40s. */
function playScripted(c: Combat) {
  for (const [id, room] of [['rook', 0], ['nell', 3], ['vesper', 1]] as const) routeRoomOrder(c, 'move', id, 'player', room, features);
  routeRoomOrder(c, 'aim', null, 'enemy', 4, features);
  c.paused = false;
  for (let i = 0; i < 12000 && !c.result; i++) {
    if (i === 400) { c.paused = true; routeRoomOrder(c, 'board', 'vesper', 'enemy', 2, features); c.paused = false; }
    step(c, .1);
  }
  return { result: c.result, elapsed: c.elapsed, hull: c.player.hull, enemy: c.enemy.hull, events: c.events.join('|') };
}
/** Seed 7 route to the first battle, winning it on the real simulation. */
function toPort(run: RunState) {
  sail(run, passages(run.chart, run.currentNode)[0].to);
  expect(completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice: greedy(run) }, features)).toBe(true);
  sail(run, passages(run.chart, run.currentNode)[0].to);
  const c = battleFor(run); expect(playScripted(c).result).toBe('win');
  expect(completeVisit(run, run.activeVisit!.id, { kind: 'battle', combat: c }, features)).toBe(true);
  sail(run, run.chart.nodes.find(n => n.kind === 'port')!.id); expect(initializePort(run, features)).toBe(true);
}

describe('versioned voyage checkpoint (#21)', () => {
  it('round-trips the chart, seed, nodes, visit, hull, crew, morale, power, equipment, fog and journal', () => {
    const run = createRun(7); toPort(run);
    expect(purchase(run, run.activeVisit!.stock, 'recruit-gunner').ok).toBe(true);
    run.player.power = { cannons: 3, ward: 2, sails: 0, pumps: 1 };
    const restored = roundTrip(run);
    for (const key of ['seed', 'chart', 'currentNode', 'clearedNodeIds', 'arrival', 'screen', 'gold', 'fogFront', 'fogContacts', 'journal', 'equipment', 'tutorial'] as const) expect(restored[key]).toEqual(run[key]);
    expect(restored.activeVisit!.id).toBe(run.activeVisit!.id);
    expect(restored.player.hull).toBe(run.player.hull); expect(restored.player.power).toEqual(run.player.power);
    expect(restored.player.crew.map(p => [p.id, p.name, p.trait, p.health, p.morale])).toEqual(run.player.crew.map(p => [p.id, p.name, p.trait, p.health, p.morale]));
    expect(snapshotRun(restored)).toEqual(snapshotRun(run));
  });

  it('restores the canonical ship and active stock so visit and purchase identity checks still work', () => {
    const run = createRun(7); toPort(run);
    expect(purchase(run, run.activeVisit!.stock, 'recruit-mender').ok).toBe(true);
    const restored = roundTrip(run), stock = restored.activeVisit!.stock;
    expect(isPortStock(stock)).toBe(true);
    expect(quotePurchase(restored, stock, 'recruit-mender')).toEqual({ ok: false, reason: 'Sold out' });
    // A stale stock object from before the reload is rejected; the restored one is canonical.
    expect(quotePurchase(restored, run.activeVisit!.stock, 'repair').ok).toBe(false);
    restored.player.hull = 100;
    expect(purchase(restored, stock, 'repair').ok).toBe(true);
    expect(restored.player.crew.filter(p => p.id.includes('Mender'))).toHaveLength(1);
    const c = createCombat(restored.player); expect(c.player).toBe(restored.player);
  });

  it('restores an unresolved encounter so the choice applies exactly once', () => {
    const run = createRun(7); sail(run, passages(run.chart, run.currentNode)[0].to);
    expect(run.screen).toBe('encounter');
    const restored = roundTrip(run), gold = restored.gold;
    expect(restored.screen).toBe('encounter'); expect(restored.journal).toHaveLength(1);
    expect(completeVisit(restored, restored.activeVisit!.id, { kind: 'encounter', choice: 0 })).toBe(true);
    expect(completeVisit(restored, run.activeVisit!.id, { kind: 'encounter', choice: 0 })).toBe(false);
    expect(restored.gold).toBe(gold + encounters[nodeAt(run.chart, run.currentNode)!.encounterId!].choices[0].gold); expect(restored.journal).toHaveLength(2);
  });

  it('restoring after a purchase or port departure never repeats a recruit, log entry or fog step', () => {
    const store = new VoyageStore(() => storage), storage = new MemoryStorage();
    const run = createRun(7); toPort(run);
    expect(purchase(run, run.activeVisit!.stock, 'recruit-gunner').ok).toBe(true); store.checkpoint(run);
    let loaded = store.load(); expect(loaded.status).toBe('ok');
    let restored = hydrateRun((loaded as { data: SaveData }).data);
    expect(restored.player.crew).toHaveLength(4); expect(purchase(restored, restored.activeVisit!.stock, 'recruit-gunner')).toEqual({ ok: false, reason: 'Sold out' });
    const journal = restored.journal.length, fog = restored.fogFront;
    expect(completeVisit(restored, restored.activeVisit!.id, { kind: 'port' })).toBe(true); store.checkpoint(restored);
    loaded = store.load(); restored = hydrateRun((loaded as { data: SaveData }).data);
    expect(restored.screen).toBe('map'); expect(restored.activeVisit).toBeNull();
    expect(restored.journal).toHaveLength(journal); expect(restored.fogFront).toBe(fog); expect(restored.player.crew).toHaveLength(4);
  });

  it('a hard reload during the boss reconstructs the same paused opening and the same orders give the same result', () => {
    const storage = new MemoryStorage(), store = new VoyageStore(() => storage);
    const run = createRun(7); toPort(run);
    expect(completeVisit(run, run.activeVisit!.id, { kind: 'port' }, features)).toBe(true);
    while (run.currentNode !== BOSS) {
      sail(run, passages(run.chart, run.currentNode)[0].to);
      if (run.screen === 'encounter') expect(completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice: greedy(run) })).toBe(true);
      else if (run.screen === 'battle' && run.currentNode !== BOSS) { const c = battleFor(run); playScripted(c); completeVisit(run, run.activeVisit!.id, { kind: 'battle', combat: c }, features); }
    }
    expect(run.screen).toBe('battle'); expect(run.activeVisit!.battleSeed).toBe(visitSeed(7, run.activeVisit!.id));
    store.checkpoint(run);
    const saved = storage.data.get(SAVE_KEY)!;
    const live = battleFor(run), liveOpening = JSON.stringify({ player: live.player, enemy: live.enemy, target: live.target, paused: live.paused });
    const first = playScripted(live);
    // The live fight mutated the ship; the checkpoint did not change.
    expect(storage.data.get(SAVE_KEY)).toBe(saved);
    const loaded = store.load(); expect(loaded.status).toBe('ok');
    const restored = hydrateRun((loaded as { data: SaveData }).data);
    expect(restored.screen).toBe('battle'); expect(restored.currentNode).toBe(BOSS);
    const again = battleFor(restored);
    expect(JSON.stringify({ player: again.player, enemy: again.enemy, target: again.target, paused: again.paused })).toBe(liveOpening);
    expect(again.paused).toBe(true); expect(again.ghost).toBe(true);
    expect(playScripted(again)).toEqual(first);
  });

  it('snapshot data is plain JSON: no functions, timers or DOM objects', () => {
    const run = createRun(7); toPort(run);
    const data = snapshotRun(run)!;
    expect(JSON.parse(JSON.stringify(data))).toEqual(data);
    const walk = (value: unknown): void => {
      expect(['function', 'symbol', 'bigint', 'undefined'].includes(typeof value)).toBe(false);
      if (value && typeof value === 'object') { expect(Object.getPrototypeOf(value) === Object.prototype || Array.isArray(value)).toBe(true); Object.values(value).forEach(walk); }
    };
    walk(data);
    expect(Object.keys(data)).not.toContain('rng');
  });

  it('a victory checkpoint restores without a second reward; a terminal outcome retires the save', () => {
    const storage = new MemoryStorage(), store = new VoyageStore(() => storage);
    const run = createRun(7);
    sail(run, passages(run.chart, run.currentNode)[0].to); completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice: 0 }); store.checkpoint(run);
    sail(run, passages(run.chart, run.currentNode)[0].to); store.checkpoint(run);
    const c = battleFor(run); playScripted(c); const visit = run.activeVisit!.id, gold = run.gold;
    expect(completeVisit(run, visit, { kind: 'battle', combat: c }, features)).toBe(true); store.checkpoint(run);
    const restored = hydrateRun((store.load() as { data: SaveData }).data);
    expect(restored.gold).toBe(gold + 35); expect(restored.screen).toBe('map');
    expect(completeVisit(restored, visit, { kind: 'battle', combat: c }, features)).toBe(false); expect(restored.gold).toBe(gold + 35);
    // Defeat: the next battle is lost on purpose; the save is retired.
    sail(restored, passages(restored.chart, restored.currentNode)[0].to);
    while (restored.screen !== 'battle') {
      if (restored.screen === 'encounter') completeVisit(restored, restored.activeVisit!.id, { kind: 'encounter', choice: 0 }); else completeVisit(restored, restored.activeVisit!.id, { kind: 'port' });
      store.checkpoint(restored); sail(restored, passages(restored.chart, restored.currentNode)[0].to);
    }
    store.checkpoint(restored); expect(store.load().status).toBe('ok');
    const lost = battleFor(restored); lost.player.hull = 0; lost.paused = false; step(lost, .1); expect(lost.result).toBe('lose');
    expect(completeVisit(restored, restored.activeVisit!.id, { kind: 'battle', combat: lost }, features)).toBe(true);
    expect(restored.terminalOutcome).toBe('lose');
    expect(snapshotRun(restored)).toBeNull();
    expect(store.checkpoint(restored)).toBe(true); expect(store.load()).toEqual({ status: 'empty' });
  });

  it('refuses to snapshot mid-transition', () => {
    const run = createRun(1); run.pendingTransition = true; expect(snapshotRun(run)).toBeNull();
  });

  describe('validation before hydration', () => {
    const valid = () => { const run = createRun(7); toPort(run); return snapshotRun(run)!; };
    const base = valid();
    const cases: [string, (d: SaveData & Record<string, unknown>) => void][] = [
      ['wrong version', d => { (d as { version: number }).version = 2; }],
      ['bad seed', d => { d.seed = -1; }],
      ['tampered chart', d => { d.chart.edges[0].jumpCost = 2; d.chart.edges[0].to = 'pale-sovereign'; }],
      ['unknown node', d => { d.currentNode = 'atlantis'; }],
      ['arrival mismatch', d => { d.arrival = 1; }],
      ['visit for another node', d => { d.visit!.id = 'x'; }],
      ['gold out of bounds', d => { d.gold = 1e9; }],
      ['fractional gold', d => { d.gold = 1.5; }],
      ['illegal power', d => { d.ship.power.cannons = 3; d.ship.power.ward = 3; d.ship.power.sails = 1; }],
      ['hull above maximum', d => { d.ship.hull = 999; }],
      ['zero hull', d => { d.ship.hull = 0; }],
      ['too many crew', d => { d.ship.crew = Array.from({ length: 6 }, (_, i) => ({ ...d.ship.crew[0], id: `p${i}` })); }],
      ['duplicate crew', d => { d.ship.crew.push({ ...d.ship.crew[0] }); }],
      ['bad pirate id', d => { d.ship.crew[0].id = '<script>'; }],
      ['long name', d => { d.ship.crew[0].name = 'x'.repeat(200); }],
      ['unknown trait', d => { (d.ship.crew[0] as { trait: string }).trait = 'Admiral'; }],
      ['health out of range', d => { d.ship.crew[0].health = 101; }],
      ['unknown charm', d => { (d.equipment.charms as string[]).push('cursed-idol'); }],
      ['unknown weapon', d => { (d.equipment as { weapon: string }).weapon = 'laser'; }],
      ['prototype-key weapon', d => { (d.equipment as { weapon: string }).weapon = 'constructor'; }],
      ['prototype-key charm', d => { (d.equipment.charms as string[]).push('toString'); }],
      ['sold repair', d => { (d.visit!.sold as string[]) = ['repair']; }],
      ['journal not text', d => { (d.journal as unknown[]).push({ html: '<b>' }); }],
      ['missing tutorial', d => { delete (d as Partial<SaveData>).tutorial; }],
      ['fatal fog contacts', d => { d.fogContacts = 2; }],
    ];
    it.each(cases)('rejects %s', (_, mutate) => {
      const data = structuredClone(base) as SaveData & Record<string, unknown>; mutate(data);
      expect(typeof validateSave(JSON.parse(JSON.stringify(data)))).toBe('string');
      expect(parseSave(JSON.stringify(data)).status).toBe('invalid');
    });
    it('accepts the untouched save and rejects malformed JSON or non-objects', () => {
      expect(typeof validateSave(structuredClone(base))).toBe('object');
      for (const raw of ['{', 'null', '[]', '"save"', '42']) expect(parseSave(raw).status).toBe('invalid');
      expect(parseSave(null)).toEqual({ status: 'empty' });
      expect(parseSave('x'.repeat(200001))).toEqual({ status: 'invalid', reason: 'save too large' });
    });
    // Going back to an older build (docs/VALIDATION.md): what it does with a voyage a newer one saved.
    it('loads a save with fields it does not know, and drops them at the next checkpoint', () => {
      const newer = { ...structuredClone(base), parrot: { name: 'Polly' }, tutorial: { ...base.tutorial, parrot: true } }, storage = new MemoryStorage(); storage.setItem(SAVE_KEY, JSON.stringify(newer));
      const store = new VoyageStore(() => storage), loaded = store.load(); if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
      expect(loaded.data).toEqual(base); expect(storage.getItem(SAVE_KEY)).toContain('Polly');
      expect(store.checkpoint(hydrateRun(loaded.data))).toBe(true); expect(storage.getItem(SAVE_KEY)).not.toContain('Polly');
    });
    it('refuses a save from a later version or with something it cannot know, and leaves it as it was for a build that can', () => {
      const later: [string, (d: SaveData & Record<string, unknown>) => void][] = [
        ['incompatible version 2', d => { (d as { version: number }).version = 2; }], ['bad crew memory', d => { (d.memory!.crew[0].memories as unknown[]).push({ kind: 'saw-a-kraken', arrival: 0 }); }],
      ];
      for (const [reason, mutate] of later) {
        const data = structuredClone(base) as SaveData & Record<string, unknown>; mutate(data);
        const raw = JSON.stringify(data), storage = new MemoryStorage(); storage.setItem(SAVE_KEY, raw);
        const store = new VoyageStore(() => storage);
        expect(openVoyage(store, new VoyageHistory(() => storage))).toEqual({ status: 'invalid', reason });
        expect(store.updateTutorial({ aim: true, hook: true })).toBe(false); expect(storage.getItem(SAVE_KEY)).toBe(raw);
      }
    });
    it('keeps restored text as data (escaping happens at render time)', () => {
      const data = structuredClone(base); data.journal.push('<img src=x onerror=alert(1)>'); data.ship.crew[0].name = '<b>Rook</b>';
      const result = parseSave(JSON.stringify(data)); expect(result.status).toBe('ok');
      const run = hydrateRun((result as { data: SaveData }).data);
      expect(run.journal.at(-1)).toBe('<img src=x onerror=alert(1)>'); expect(run.player.crew[0].name).toBe('<b>Rook</b>');
    });
  });

  // Until #20 the fog stayed at or past the ship after a first contact, so every next jump was the fatal second one.
  it.each(['map', 'battle'] as const)('a voyage caught by the fog under the old rule loads from the %s and can still be won', at => {
    const run = createRun(2), hop = () => passages(run.chart, run.currentNode).find(e => previewJump(run, e.to).ok && !(previewJump(run, e.to) as { damage: number }).damage)!.to;
    const settle = (r: RunState) => {
      const kind = nodeAt(r.chart, r.currentNode)!.kind, id = r.activeVisit!.id;
      if (kind === 'encounter') return completeVisit(r, id, { kind: 'encounter', choice: 0 });
      if (kind === 'port') return completeVisit(r, id, { kind: 'port' });
      const c = battleFor(r); c.result = 'win'; return completeVisit(r, id, { kind: 'battle', combat: c });
    };
    sail(run, hop()); settle(run); sail(run, hop()); if (at === 'map') settle(run);
    // What the old build wrote after two treacherous passages: depth 2, front 2, one contact.
    const old = { ...snapshotRun(run)!, fogFront: 2, fogContacts: 1 }; delete old.memory; delete old.mutiny;
    const loaded = parseSave(JSON.stringify(old)); if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
    const restored = hydrateRun(loaded.data); expect(restored.fogFront).toBe(1); expect(restored.fogContacts).toBe(1);
    if (at === 'battle') settle(restored);
    while (!restored.terminalOutcome) {
      const next = passages(restored.chart, restored.currentNode).find(e => e.jumpCost === 1)!;
      expect(previewJump(restored, next.to)).toMatchObject({ damage: 0, fatal: false, separation: 1 });
      sail(restored, next.to); settle(restored);
    }
    expect(restored.terminalOutcome).toBe('win');
    // A voyage the fog has not caught keeps its front exactly.
    expect(hydrateRun({ ...loaded.data, fogContacts: 0 }).fogFront).toBe(2);
  });

  describe('storage failures leave the game playable', () => {
    it('a failed write returns false without throwing and keeps the previous checkpoint', () => {
      const storage = new MemoryStorage(), store = new VoyageStore(() => storage), run = createRun(3);
      expect(store.checkpoint(run)).toBe(true); const before = storage.data.get(SAVE_KEY);
      storage.failWrites = true; sail(run, passages(run.chart, run.currentNode)[0].to);
      expect(store.checkpoint(run)).toBe(false); expect(store.lastError).toBe('QuotaExceededError');
      expect(storage.data.get(SAVE_KEY)).toBe(before);
    });
    it('inaccessible storage reports unavailable on load and save', () => {
      const store = new VoyageStore(() => { throw Object.assign(new Error('blocked'), { name: 'SecurityError' }); });
      expect(store.load()).toEqual({ status: 'unavailable', reason: 'SecurityError' });
      expect(store.checkpoint(createRun(1))).toBe(false); expect(store.clear()).toBe(false);
      const reads = new MemoryStorage(); reads.failReads = true;
      expect(new VoyageStore(() => reads).load().status).toBe('unavailable');
      expect(new VoyageStore(() => null).load().status).toBe('unavailable');
    });
    it('tutorial updates patch only the flags of the current checkpoint', () => {
      const storage = new MemoryStorage(), store = new VoyageStore(() => storage), run = createRun(7);
      sail(run, passages(run.chart, run.currentNode)[0].to); completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice: 0 });
      sail(run, passages(run.chart, run.currentNode)[0].to); store.checkpoint(run);
      const opening = JSON.parse(storage.data.get(SAVE_KEY)!);
      const c = battleFor(run); c.paused = false; for (let i = 0; i < 300; i++) step(c, .1);
      expect(store.updateTutorial({ aim: true, hook: true })).toBe(true);
      const patched = JSON.parse(storage.data.get(SAVE_KEY)!);
      expect(patched.tutorial).toEqual({ aim: true, hook: true }); expect({ ...patched, tutorial: opening.tutorial }).toEqual(opening);
    });
    it('remembers the fire shot tip once shown, and loads a voyage from before it (#16)', () => {
      const run = createRun(7), old = snapshotRun(run)!; expect(old.tutorial).toEqual({ aim: false, hook: false });
      expect(hydrateRun(validateSave(old) as SaveData).tutorial.fire).toBeUndefined();
      run.tutorial.fire = true; expect(hydrateRun(validateSave(snapshotRun(run)) as SaveData).tutorial.fire).toBe(true);
      expect(validateSave({ ...old, tutorial: { aim: true, hook: true, fire: 'yes' } })).toBe('bad tutorial flags');
    });
    it('describes a save for the Continue preview', () => {
      const run = createRun(7); toPort(run);
      expect(describeSave(snapshotRun(run)!)).toEqual({ where: 'In port · Lantern Cay', detail: expect.stringMatching(/^Depth 3 of 6 · Hull [\d.]+\/180 · \d+ gold · 3 crew$/), battle: false });
    });
  });
});
