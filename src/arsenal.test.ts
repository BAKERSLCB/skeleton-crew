import { describe, expect, it } from 'vitest';
import { loadWeapon, ownedWeapons, ownsWeapon, weaponPicker } from './arsenal';
import { createCombat, seeded, step } from './combat';
import { unlockFor } from './encounters';
import { deriveModifiers, WEAPONS } from './equipment';
import { createPortStock, purchase, quotePurchase } from './port';
import { completeVisit, createRun, commitJump } from './run';
import { BOSS, firstEditionChart, passages } from './chart';
import { recapOf } from './recap';
import { openBattle, SPOILS } from './spoils';
import { hydrateRun, snapshotRun, validateSave, VoyageStore, type SaveData } from './save';
import type { RunState } from './contracts';

/** In port with the gold a voyage brings there: 25 to start with and 35 for the first Black Fin. */
function docked() {
  const run = createRun(7), port = run.chart.nodes.find(n => n.kind === 'port')!;
  run.clearedNodeIds = ['anchorage', ...run.chart.nodes.filter(n => n.depth > 0 && n.depth < port.depth).filter((n, i, all) => all.findIndex(m => m.depth === n.depth) === i).map(n => n.id)];
  run.clearedNodeIds[0] = createRun(7).clearedNodeIds[0]; run.arrival = run.clearedNodeIds.length; run.gold = 60;
  run.screen = 'port'; run.currentNode = port.id; const stock = createPortStock(run.seed, port.id); run.activeVisit = { id: `${run.seed}:${run.arrival}:${port.id}`, nodeId: port.id, stock }; return { run, stock };
}
const reload = (run: RunState) => { const data = validateSave(JSON.parse(JSON.stringify(snapshotRun(run)))); expect(typeof data).toBe('object'); return hydrateRun(data as SaveData); };

describe('owned weapons (#25)', () => {
  it('buying Chainshot charges once, loads it and keeps Roundshot', () => {
    const { run, stock } = docked(); expect(weaponPicker(run.equipment)).toBe('');
    expect(purchase(run, stock, 'chainshot').ok).toBe(true); expect(run.gold).toBe(60 - WEAPONS.chainshot.price); expect(ownedWeapons(run.equipment)).toEqual(['roundshot', 'chainshot']);
    for (const loaded of ['roundshot', 'chainshot'] as const) {
      expect(loadWeapon(run, loaded).ok).toBe(true); stock.sold.length = 0; const before = structuredClone(run);
      expect(quotePurchase(run, stock, 'chainshot')).toEqual({ ok: false, reason: 'Already owned' }); expect(purchase(run, stock, 'chainshot').ok).toBe(false); expect(run).toEqual(before);
    }
  });
  it('switches for free, one loaded at a time, however often it is tapped', () => {
    const { run, stock } = docked(); purchase(run, stock, 'chainshot'); const gold = run.gold;
    for (const id of ['roundshot', 'roundshot', 'chainshot', 'chainshot', 'roundshot'] as const) {
      expect(loadWeapon(run, id).ok).toBe(true); expect(run.equipment.weapon).toBe(id); expect(run.equipment.stowed).toEqual(id === 'roundshot' ? ['chainshot'] : undefined);
      expect(deriveModifiers(run.equipment).weapon.damage).toBe(WEAPONS[id].damage);
    }
    expect(run.gold).toBe(gold); expect(run.journal.filter(l => l.includes('Chainshot'))).toHaveLength(1);
  });
  it('does not lend a weapon nobody bought, nor on the chart or after the voyage', () => {
    const { run } = docked(), before = structuredClone(run); expect(loadWeapon(run, 'chainshot')).toEqual({ ok: false, reason: 'You do not own Chainshot.' }); expect(run).toEqual(before);
    run.screen = 'map'; expect(loadWeapon(run, 'roundshot').ok).toBe(false); run.screen = 'port'; run.terminalOutcome = 'lose'; expect(loadWeapon(run, 'roundshot').ok).toBe(false);
  });
  it('switches at the opening of a battle, changes the weapon alone, and is refused once time has passed', () => {
    const { run, stock } = docked(); purchase(run, stock, 'chainshot'); run.screen = 'battle';
    const modifiers = { ...deriveModifiers(run.equipment), wardCapacity: 14 }, c = createCombat(run.player, true, seeded(3), modifiers);
    for (let i = 0; i < 6; i++) { const id = i % 2 ? 'chainshot' : 'roundshot'; expect(loadWeapon(run, id, c).ok).toBe(true); expect(c.modifiers).toEqual({ ...modifiers, weapon: deriveModifiers({ weapon: id, charms: [] }).weapon }); }
    c.paused = false; step(c, .1); c.paused = true; const before = structuredClone(run.equipment);
    expect(loadWeapon(run, 'roundshot', c).ok).toBe(false); expect(run.equipment).toEqual(before); expect(c.modifiers.weapon.damage).toBe(WEAPONS.chainshot.damage);
  });
  it('repeated battles never compound', () => {
    const { run, stock } = docked(); purchase(run, stock, 'chainshot'); const first = createCombat(run.player, false, seeded(1), deriveModifiers(run.equipment)).modifiers;
    for (let i = 0; i < 5; i++) expect(createCombat(run.player, i % 2 === 0, seeded(i), deriveModifiers(run.equipment)).modifiers).toEqual(first);
  });
  it('counts for a story whichever weapon is loaded', () => {
    const { run, stock } = docked(); purchase(run, stock, 'chainshot'); loadWeapon(run, 'roundshot'); expect(unlockFor(run, { requires: { kind: 'item', item: 'chainshot' } } as Parameters<typeof unlockFor>[1])!.who).toBe('Chainshot');
  });
});

describe('the loadout in a saved voyage (#25)', () => {
  it('survives a reload either way, and an old save reads as it did', () => {
    const { run, stock } = docked(); expect(snapshotRun(run)!.equipment).toEqual({ weapon: 'roundshot', charms: [] });
    purchase(run, stock, 'chainshot'); expect(snapshotRun(run)!.equipment).toEqual({ weapon: 'chainshot', charms: [] }); // As saved before #25.
    const old = reload(run); expect(ownedWeapons(old.equipment)).toEqual(['roundshot', 'chainshot']); expect(loadWeapon(old, 'roundshot').ok).toBe(true);
    const again = reload(old); expect(again.equipment).toEqual({ weapon: 'roundshot', charms: [], stowed: ['chainshot'] }); expect(again.gold).toBe(run.gold);
    expect(quotePurchase(again, again.activeVisit!.stock, 'chainshot').ok).toBe(false);
  });
  it.each([[['chainshot'], 'chainshot'], [['roundshot'], 'chainshot'], [['chainshot', 'chainshot'], 'roundshot'], [[], 'roundshot'], [['constructor'], 'roundshot'], ['chainshot', 'roundshot']])('refuses %j stowed with %s loaded', (stowed, weapon) => {
    const data = snapshotRun(docked().run)!; expect(validateSave({ ...data, equipment: { weapon, charms: [], stowed } })).toBe('bad equipment');
  });
  it('a switch at the opening rewrites only the loadout of the checkpoint', () => {
    const { run, stock } = docked(), kept = new Map<string, string>(); purchase(run, stock, 'chainshot');
    const store = new VoyageStore(() => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } }));
    expect(store.checkpoint(run)).toBe(true); const before = store.current()!; run.gold = 999; run.equipment.charms.push('witchglass'); loadWeapon(run, 'roundshot');
    expect(store.updateLoadout(run.equipment)).toBe(true); expect(store.current()).toEqual({ ...before, equipment: { weapon: 'roundshot', charms: [], stowed: ['chainshot'] } });
    expect(ownsWeapon(store.current()!.equipment, 'chainshot')).toBe(true);
  });
});

describe('the weapon beside the spoils, the story and the ending (#25 with #23, #24, #33)', () => {
  /** At the Sovereign with Chainshot stowed, the cutlasses, a job done and one battle to tell of. */
  const atBoss = () => {
    const { run, stock } = docked(); purchase(run, stock, 'chainshot'); loadWeapon(run, 'roundshot'); run.spoils = { pending: null, taken: 'cutlasses' };
    completeVisit(run, run.activeVisit!.id, { kind: 'port' });
    while (run.currentNode !== BOSS) {
      commitJump(run, passages(run.chart, run.currentNode)[0].to); const visit = run.activeVisit!.id; if (run.currentNode === BOSS) break;
      if (run.screen === 'battle') { const c = openBattle(run, false); c.enemy.hull = 0; c.paused = false; step(c, .1); completeVisit(run, visit, { kind: 'battle', combat: c }); } else completeVisit(run, visit, { kind: 'encounter', choice: 0 });
      run.player.hull = 180;
    }
    return run;
  };
  it('a switch at the opening keeps the spoils in this fight and in the save, and a reload brings back both', () => {
    const run = atBoss(), c = openBattle(run, true), kept = new Map<string, string>(); expect(c.modifiers.boarderMelee).toBe(SPOILS.cutlasses.modifiers.boarderMelee);
    const store = new VoyageStore(() => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } }));
    expect(store.checkpoint(run)).toBe(true); const before = store.current()!; expect(loadWeapon(run, 'chainshot', c).ok).toBe(true); store.updateLoadout(run.equipment);
    expect(c.modifiers).toMatchObject({ boarderMelee: 1.5, weapon: { damage: WEAPONS.chainshot.damage, jam: WEAPONS.chainshot.jam } });
    expect(store.current()).toEqual({ ...before, equipment: { weapon: 'chainshot', charms: [] } });
    const loaded = store.load(); if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded)); expect(openBattle(hydrateRun(loaded.data), true).modifiers).toEqual(c.modifiers);
  });
  it('the ending lists Chainshot once, loaded or stowed', () => {
    for (const id of ['roundshot', 'chainshot'] as const) {
      const run = atBoss(); loadWeapon(run, id, openBattle(run, true)); const c = openBattle(run, true); c.enemy.hull = 0; c.paused = false; step(c, .1);
      completeVisit(run, run.activeVisit!.id, { kind: 'battle', combat: c }); expect(recapOf(run)!.gains.filter(g => g === 'Chainshot')).toHaveLength(1);
    }
    expect(recapOf({ ...createRun(7), terminalOutcome: 'lose', ending: 'fog', currentNode: 'sea-1-0' })!.gains).toEqual([]);
  });
  it('saves from before either side load, and so do saves that know only one of them', () => {
    const full = JSON.parse(JSON.stringify(snapshotRun(docked().run))) as SaveData;
    const { spoils: _s, tale: _t, ...plain } = full, first = (data: object) => ({ ...data, chart: firstEditionChart(7) });
    const stowed = { weapon: 'roundshot' as const, charms: [], stowed: ['chainshot' as const] }, tutorial = { aim: true, hook: true, fire: true };
    for (const [data, owned, story] of [[first(plain), 1, false], [first({ ...plain, equipment: stowed, tutorial }), 2, false], [full, 1, true], [{ ...full, equipment: { weapon: 'chainshot', charms: [] } }, 2, true], [{ ...full, equipment: stowed, tutorial }, 2, true]] as const) {
      const back = validateSave(data); if (typeof back === 'string') throw new Error(back); const run = reload(hydrateRun(back));
      expect(ownedWeapons(run.equipment)).toHaveLength(owned); expect(!!run.spoils).toBe(story); expect(run.tutorial.fire).toBe('fire' in (data as SaveData).tutorial ? true : undefined);
      expect(loadWeapon(run, 'chainshot').ok).toBe(owned === 2); completeVisit(run, run.activeVisit!.id, { kind: 'port' });
      for (let i = 0; i < 4 && !run.terminalOutcome; i++) {
        commitJump(run, passages(run.chart, run.currentNode).find(e => e.jumpCost === 1)!.to); run.player.hull = 180; const visit = run.activeVisit!.id;
        if (run.screen === 'battle') { const c = openBattle(run, run.currentNode === BOSS); c.enemy.hull = 0; c.paused = false; step(c, .1); completeVisit(run, visit, { kind: 'battle', combat: c }); } else completeVisit(run, visit, { kind: 'encounter', choice: 0 });
      }
      expect(run.terminalOutcome).toBe('win');
    }
  });
});
