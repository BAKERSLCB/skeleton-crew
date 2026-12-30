import { describe, expect, it } from 'vitest';
import { createCombat, DEFAULT_COMBAT_MODIFIERS, makeShip, seeded, step, type Combat } from './combat';
import { nodeAt, passages } from './chart';
import { commitJump, completeVisit, createRun, initializePort, previewJump, REWARDS } from './run';
import type { FeatureAdapters, RunState } from './contracts';
import { finalizeBoarding, moveCrewById, queueBoard, queueRetreat, stepBoarding } from './boarding';
import { POLICIES, runFight, type Policy } from './benchmark';
import { createPortStock, purchase, quotePurchase } from './port';
import { deriveModifiers } from './equipment';
import { describeSave, hydrateRun, parseSave, snapshotRun, VoyageStore, type SaveData } from './save';
import { charmNote, offerSpoils, openBattle, SPOILS, SPOIL_IDS, spoilOf, takeSpoils, voyageModifiers, type SpoilId } from './spoils';

const features: FeatureAdapters = {
  boarding: { queueBoard, queueRetreat, moveCrewById, stepBoarding, finalizeBoarding, mount: () => ({ dispose() {} }) },
  port: { createPortStock, quotePurchase, purchase, mount: () => ({ dispose() {} }) },
};
/** What the app does once a visit is settled, with a reload in between. */
function settle(run: RunState): RunState { offerSpoils(run); return reload(run); }
function reload(run: RunState): RunState {
  const result = parseSave(JSON.stringify(snapshotRun(run)));
  if (result.status !== 'ok') throw new Error(JSON.stringify(result));
  return hydrateRun(result.data);
}
const kindHere = (run: RunState) => nodeAt(run.chart, run.currentNode)!.kind;
function sail(run: RunState, port: boolean) {
  const next = passages(run.chart, run.currentNode), at = (kind: string) => next.find(e => nodeAt(run.chart, e.to)!.kind === kind);
  // Passages at cost 1 keep the fog out of these voyages. The chart is put back at once: a save checks it against the seed.
  run.chart.edges.forEach(e => { e.jumpCost = 1; });
  const to = (port ? at('port') : next.find(e => nodeAt(run.chart, e.to)!.kind !== 'port')) ?? next[0];
  expect(commitJump(run, (at('battle') ?? to).to).ok).toBe(true); run.chart = createRun(run.seed).chart;
}
function win(run: RunState): boolean {
  const c = openBattle(run, kindHere(run) === 'boss'); c.enemy.hull = 0; c.paused = false; step(c, .1);
  expect(c.result).toBe('win'); return completeVisit(run, run.activeVisit!.id, { kind: 'battle', combat: c }, features);
}
/** Sails to depth 2 and wins there. */
function firstWin(seed = 44): RunState {
  const run = createRun(seed); sail(run, false); completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice: 0 });
  sail(run, false); expect(win(run)).toBe(true); return run;
}
const pirate = (c: Combat, id: string) => c.player.crew.find(p => p.id === id)!;

describe('spoils of the first Black Fin (#24)', () => {
  it('opens after the first win, with the gold, the recovery and the rescue exactly as before', () => {
    const run = createRun(44); sail(run, false);
    expect(offerSpoils(run)).toBeNull(); completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice: 0 }); expect(offerSpoils(run)).toBeNull();
    sail(run, false); expect(offerSpoils(run)).toBeNull();
    const gold = run.gold, morale = run.player.crew.map(p => p.morale); run.player.crew[0].health = 12;
    expect(win(run)).toBe(true); const offer = offerSpoils(run);
    expect(offer).toBe(`44:2:${run.currentNode}`); expect(offerSpoils(run)).toBe(offer);
    expect(run.gold).toBe(gold + REWARDS.battle); expect(run.player.crew.map(p => p.health)).toEqual([100, 100, 100]);
    expect(run.player.crew.map(p => p.morale)).toEqual(morale.map(m => m + REWARDS.morale));
    expect(run.journal.at(-1)).toBe('Sank The Black Fin. Plundered 35 gold. Rescued all owned crew to Cargo hold.');
  });
  it('never opens for a defeat, both ships sinking, an optional second Black Fin or the final victory', () => {
    for (const both of [false, true]) {
      const run = createRun(44); sail(run, false); completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice: 0 }); sail(run, false);
      const c = openBattle(run, false); c.player.hull = 0; if (both) c.enemy.hull = 0; c.paused = false; step(c, .1); expect(c.result).toBe('lose');
      completeVisit(run, run.activeVisit!.id, { kind: 'battle', combat: c }, features);
      expect(run.terminalOutcome).toBe('lose'); expect(offerSpoils(run)).toBeNull(); expect(run.spoils).toEqual({ pending: null, taken: null });
    }
    // The same rules when a harness never answered: only the first win asks.
    for (const taken of [null, 'cutlasses'] as const) {
      const run = firstWin(); if (taken) takeSpoils(run, offerSpoils(run)!, taken);
      sail(run, true); initializePort(run, features); completeVisit(run, run.activeVisit!.id, { kind: 'port' });
      sail(run, false); expect(kindHere(run)).toBe('battle'); win(run); expect(offerSpoils(run)).toBeNull();
      sail(run, false); completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice: 0 }); expect(offerSpoils(run)).toBeNull();
      sail(run, false); win(run); expect(run.terminalOutcome).toBe('win'); expect(offerSpoils(run)).toBeNull();
    }
  });
  it('holds the ship until it is answered, before and after a reload', () => {
    let run = firstWin(); offerSpoils(run);
    for (let i = 0; i < 2; i++) {
      const before = structuredClone(run);
      for (const e of passages(run.chart, run.currentNode)) {
        expect(previewJump(run, e.to)).toEqual({ ok: false, reason: 'Choose your spoils first.' }); expect(commitJump(run, e.to).ok).toBe(false);
      }
      expect(run).toEqual(before); run = reload(run);
    }
    expect(describeSave(snapshotRun(run)!).where).toMatch(/^Dividing the spoils · /);
    expect(takeSpoils(run, run.spoils!.pending!, 'cutlasses')).toBe(true);
    expect(previewJump(run, passages(run.chart, run.currentNode)[0].to).ok).toBe(true);
  });
  it.each(SPOIL_IDS)('grants %s once through double taps, the other card, stale offers and reloads', id => {
    let run = settle(firstWin()); const offer = run.spoils!.pending!, other = SPOIL_IDS.find(x => x !== id)!, wallet = run.gold, journal = run.journal.length;
    expect(takeSpoils(run, '44:1:sea-1-0', id)).toBe(false); expect(takeSpoils(run, offer, 'crown' as SpoilId)).toBe(false); expect(takeSpoils(run, offer, 'toString' as SpoilId)).toBe(false);
    expect(takeSpoils(run, offer, id)).toBe(true);
    for (let i = 0; i < 2; i++) {
      expect(takeSpoils(run, offer, id)).toBe(false); expect(takeSpoils(run, offer, other)).toBe(false); expect(offerSpoils(run)).toBeNull();
      expect(run.spoils).toEqual({ pending: null, taken: id }); expect(run.gold).toBe(wallet); expect(run.journal).toHaveLength(journal + 1);
      expect(voyageModifiers(run)).toEqual({ ...DEFAULT_COMBAT_MODIFIERS, ...SPOILS[id].modifiers });
      run = reload(run);
    }
    expect(run.journal.at(-1)).toBe(SPOILS[id].log);
  });
  it.each(SPOIL_IDS.flatMap(id => [[id, true], [id, false]] as const))('%s lasts a whole voyage, calling at port: %s', (id, port) => {
    let run = settle(firstWin()); takeSpoils(run, run.spoils!.pending!, id); run = reload(run);
    while (!run.terminalOutcome) {
      sail(run, port); const visit = run.activeVisit!.id;
      const again = reload(run); expect(again.activeVisit!.id).toBe(visit); run = again;
      const { gold, equipment } = run, journal = [...run.journal];
      if (kindHere(run) === 'port') {
        run.gold = 200; for (const item of ['shipwrights-knot', 'witchglass']) expect(purchase(run, run.activeVisit!.stock ?? (initializePort(run, features), run.activeVisit!.stock), item).ok).toBe(true);
        run = reload(run); completeVisit(run, visit, { kind: 'port' });
      } else if (kindHere(run) === 'encounter') completeVisit(run, visit, { kind: 'encounter', choice: 0 });
      else {
        const c = openBattle(run, kindHere(run) === 'boss');
        expect(c.modifiers).toEqual({ ...deriveModifiers(equipment), ...SPOILS[id].modifiers }); expect(c.events.at(-1)).toMatch(new RegExp(`^${SPOILS[id].name}: `));
        c.enemy.hull = 0; c.paused = false; step(c, .1); expect(completeVisit(run, visit, { kind: 'battle', combat: c }, features)).toBe(true);
        expect(completeVisit(run, visit, { kind: 'battle', combat: c }, features)).toBe(false);
        expect(run.gold).toBe(gold + (run.terminalOutcome ? REWARDS.boss : REWARDS.battle)); expect(run.journal.slice(0, journal.length)).toEqual(journal);
      }
      if (!run.terminalOutcome) { expect(offerSpoils(run)).toBeNull(); run = reload(run); }
      expect(run.spoils!.taken).toBe(id);
    }
    expect(run.equipment.charms).toEqual(port ? ['shipwrights-knot', 'witchglass'] : []);
    expect(run.journal.filter(l => l === SPOILS[id].log)).toHaveLength(1); expect(run.journal.filter(l => l.startsWith('Sank')).length).toBeGreaterThan(1);
  });
  it('a new voyage starts without them', () => { expect(createRun(44).spoils).toEqual({ pending: null, taken: null }); expect(voyageModifiers(createRun(44))).toEqual(DEFAULT_COMBAT_MODIFIERS); });
});

describe('spoils in the saved voyage', () => {
  const saved = (run: RunState) => JSON.parse(JSON.stringify(snapshotRun(run))) as SaveData;
  it('a voyage saved before there were spoils loads, is never offered any and can be finished', () => {
    const before = createRun(44); sail(before, false); completeVisit(before, before.activeVisit!.id, { kind: 'encounter', choice: 0 });
    for (const data of [saved(before), saved(firstWin())]) {
      delete data.spoils; const chart = JSON.stringify(data.chart);
      const result = parseSave(JSON.stringify(data)); if (result.status !== 'ok') throw new Error(JSON.stringify(result));
      let run = hydrateRun(result.data); expect(run.spoils).toBeUndefined(); expect(JSON.stringify(run.chart)).toBe(chart);
      while (!run.terminalOutcome) {
        sail(run, false);
        if (run.screen === 'encounter') completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice: 0 }); else win(run);
        expect(offerSpoils(run)).toBeNull(); expect(spoilOf(run)).toBeNull();
        if (!run.terminalOutcome) { run = reload(run); expect(run.spoils).toBeUndefined(); expect(snapshotRun(run)).not.toHaveProperty('spoils'); }
      }
      expect(run.terminalOutcome).toBe('win');
    }
  });
  it('refuses an offer or a benefit the voyage has not earned', () => {
    const fresh = saved(createRun(44)), won = firstWin(), pending = `44:2:${won.currentNode}`, data = saved(won);
    for (const [base, spoils] of [
      [fresh, { pending: null, taken: 'cutlasses' }], [fresh, { pending: '44:0:anchorage', taken: null }], [data, { pending, taken: 'cutlasses' }],
      [data, { pending: '44:1:x', taken: null }], [data, { pending: null, taken: 'crown' }], [data, { pending: '', taken: null }], [data, null], [data, []], [data, {}],
    ] as const) expect(parseSave(JSON.stringify({ ...base, spoils }))).toEqual({ status: 'invalid', reason: 'bad spoils' });
    expect(parseSave(JSON.stringify({ ...data, spoils: { pending, taken: null } })).status).toBe('ok');
  });
  it('one checkpoint holds the win, its gold and the open offer', () => {
    const data = new Map<string, string>(); let writes = 0;
    const store = new VoyageStore(() => ({ getItem: k => data.get(k) ?? null, setItem: (k, v) => { writes++; data.set(k, v); }, removeItem: k => { data.delete(k); } }));
    const run = firstWin(); offerSpoils(run); store.checkpoint(run); expect(writes).toBe(1);
    const loaded = store.load(); if (loaded.status !== 'ok') throw new Error(loaded.status);
    expect(loaded.data.spoils!.pending).toBe(run.spoils!.pending); expect(loaded.data.gold).toBe(run.gold); expect(loaded.data.clearedNodeIds).toContain(run.currentNode);
  });
});

describe('what each benefit does', () => {
  const duel = (id: SpoilId | null, aboard: 'enemy' | 'player' = 'enemy') => {
    const c = createCombat(makeShip(), false, () => .99, { ...DEFAULT_COMBAT_MODIFIERS, ...(id ? SPOILS[id].modifiers : {}) }), nell = pirate(c, 'nell'), foe = c.enemy.crew[0];
    c.boarding.aiEnabled = false; c.enemy.power.cannons = c.player.power.cannons = 0; c.enemy.crew = [foe]; c.player.crew = [nell];
    for (const p of [nell, foe]) Object.assign(p, { shipId: aboard, room: 2, destination: 2 });
    c.paused = false; for (let i = 0; i < 250; i++) step(c, .1);
    return { nell: Math.round(nell.health), foe: Math.round(foe.health) };
  };
  it('cutlasses turn a drawn duel aboard the enemy into a win, and change nothing at home', () => {
    expect(duel(null)).toEqual({ nell: 0, foe: 0 }); expect(duel('drowned-hands')).toEqual({ nell: 0, foe: 0 });
    const { nell, foe } = duel('cutlasses'); expect(foe).toBe(0); expect(nell).toBeGreaterThan(30);
    expect(duel('cutlasses', 'player')).toEqual(duel(null, 'player'));
  });
  /** One fire and one leak in an empty hold, and the same in Nell's Bilge pumps. */
  const burning = (id: SpoilId | null, knot = false) => {
    const c = createCombat(makeShip(), false, () => .99, { ...deriveModifiers({ weapon: 'roundshot', charms: knot ? ['shipwrights-knot'] : [] }), ...(id ? SPOILS[id].modifiers : {}) });
    c.boarding.aiEnabled = false; c.enemy.power.cannons = 0;
    for (const room of [3, 4]) Object.assign(c.player.rooms[room], { fire: .35, breach: .4 });
    c.paused = false; return c;
  };
  const run = (c: Combat, seconds: number) => { for (let i = 0; i < seconds * 10; i++) step(c, .1); return c.player.rooms; };
  it('the drowned hands put out an empty room, slower than a pirate would, and leave crewed, captured and enemy rooms alone', () => {
    const [plain, helped] = [run(burning(null), 25), run(burning('drowned-hands'), 25)];
    expect(plain[4].fire).toBeGreaterThan(.35); expect(plain[4].breach).toBe(.4);
    expect(helped[4].fire).toBe(0); expect(helped[4].breach).toBe(0); expect(run(burning('drowned-hands'), 5)[4].fire).toBeGreaterThan(.15);
    expect(helped[3]).toEqual(plain[3]);
    const raided = burning('drowned-hands'); raided.boarding.capture.player[4].captured = true; Object.assign(raided.enemy.crew[0], { shipId: 'player', room: 4, destination: 4 });
    expect(run(raided, 5)[4].fire).toBeGreaterThanOrEqual(.35);
    const enemy = (id: SpoilId | null) => { const c = burning(id); c.enemy.rooms[5].fire = .35; run(c, 10); return c.enemy.rooms; };
    expect(enemy('drowned-hands')).toEqual(enemy(null));
    // Someone lying there wounded does not stop them.
    const fallen = burning('drowned-hands'); Object.assign(pirate(fallen, 'rook'), { room: 4, destination: 4, health: 0 }); expect(run(fallen, 25)[4].fire).toBe(0);
  });
  it('with the Knot both count, each in its own rooms', () => {
    const both = run(burning('drowned-hands', true), 3), knot = run(burning(null, true), 3), hands = run(burning('drowned-hands'), 3);
    expect(both[3]).toEqual(knot[3]); expect(both[4].breach).toBe(hands[4].breach); expect(both[4].fire).toBeCloseTo(hands[4].fire, 4); const early = (knot: boolean) => run(burning('drowned-hands', knot), .5)[3].fire; expect(early(true)).toBeLessThan(early(false));
    expect(voyageModifiers({ equipment: { weapon: 'roundshot', charms: ['shipwrights-knot'] }, spoils: { pending: null, taken: 'drowned-hands' } }).damageControlMultiplier).toBe(1.2);
    const with_ = (taken: SpoilId | null) => ({ spoils: { pending: null, taken } });
    expect(charmNote(with_('drowned-hands'), 'shipwrights-knot')).toMatch(/^You get both/); expect(charmNote(with_('cutlasses'), 'shipwrights-knot')).toBe(''); expect(charmNote(with_('drowned-hands'), 'witchglass')).toBe(''); expect(charmNote(with_(null), 'shipwrights-knot')).toBe('');
  });
  // The same Sovereign with nothing from the port. Figures for 100 seeds are in docs/BENCHMARK.md.
  const stations = POLICIES.find(p => p.id === 'original-stations')!;
  const raid: Policy = { ...stations, setup(c, order) { stations.setup(c, order); queueBoard(c, 'nell', 0); }, react(c, order) {
    const p = pirate(c, 'nell'); if (p.health > 0 && p.shipId === 'enemy' && p.health < 30 && !p.transit) queueRetreat(c, 'nell'); else if (p.shipId === 'player' && !p.transit && p.destination === 4) order('nell', 3);
  } };
  const boss = (id: SpoilId | null, policy: Policy, seeds = 4) => {
    let hull = 0, foes = 0, fires = 0;
    for (let seed = 1; seed <= seeds; seed++) {
      const c = createCombat(makeShip(), true, seeded(seed), { ...DEFAULT_COMBAT_MODIFIERS, ...(id ? SPOILS[id].modifiers : {}) }); let down = 0;
      hull += runFight(c, policy, seed, 'boss', features, () => { if (!c.result) { down = c.enemy.crew.filter(p => p.health <= 0).length; fires += c.player.rooms.filter(r => r.fire > 0).length / 10; } }).hullLoss; foes += down;
    }
    return { hull: hull / seeds, foes: foes / seeds, fires: fires / seeds };
  };
  it('against the Sovereign the hands save hull at home', () => {
    const home = boss(null, stations), hands = boss('drowned-hands', stations);
    expect(hands.fires).toBeLessThan(home.fires / 3); expect(hands.hull).toBeLessThan(home.hull * .85);
  }, 120_000);
  it('against the Sovereign the cutlasses win the raid', () => {
    const away = boss(null, raid), blades = boss('cutlasses', raid);
    expect(blades.foes).toBeGreaterThanOrEqual(away.foes + 1); expect(blades.hull).toBeLessThan(away.hull * .6);
  }, 120_000);
  it('without a raid the cutlasses do nothing', () => { expect(boss('cutlasses', stations, 1)).toEqual(boss(null, stations, 1)); }, 120_000);
});
