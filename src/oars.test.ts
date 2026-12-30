import { describe, expect, it } from 'vitest';
import { restoreBattle, snapshotBattle } from './battle-save';
import { moveCrewById, queueBoard, type ShipId } from './boarding';
import { createCombat, isStation, makeShip, seeded, step, type Combat, type Pirate } from './combat';
import { DUTY, taskOf } from './duty';
import { enemyJobs, UPKEEP } from './enemy-crew';
import { oarPoints } from './explore/oars';
import { createFleetCombat, makeFleetShip, watchPosts, type FleetOptions } from './fleet-battle';
import { applyOrder, previewOrder } from './fleet/orders';
import { crewRow } from './fleet/roster';
import { FULL_SPEED, helmStatus, MIN_GAP, pulling, setHelm, START_GAP, steer, thrustOf } from './helm';
import { oarFit, oarPromise, oarReport, OARS, oarSpace, pullOf, rowers, rowing } from './oars';
import { fittedPlan, HULL_IDS, HULL_PLANS, isOarFit, kindAt, planOf, spaceName, type HullId } from './plans';
import { oarReadout } from './readouts';
import { sailTargets } from './sails';
import { playerThreats, threatBadge, threatText } from './threats';

const ROWED = ['frigate', 'galleon'] as const;
const fight = (hull: HullId = 'frigate', options: FleetOptions = {}) => { const c = createFleetCombat(makeFleetShip(hull), options); c.paused = false; return c; };
/** Nobody shoots, and neither ship has sails or a mind of her own. */
const drifting = (hull: HullId = 'frigate', options: FleetOptions = {}) => {
  const c = fight(hull, options); c.boarding.aiEnabled = false;
  for (const side of ['player', 'enemy'] as const) { c[side].power.cannons = 0; strip(c, side); }
  return c;
};
/** Takes the canvas away and keeps the riggers from sewing it back. */
const strip = (c: Combat, side: ShipId) => { for (const { space } of sailTargets(c, side)) { c[side].rooms[space].health = 0; for (const p of c[side].crew) if (p.room === space && p.shipId === side) p.health = 0; } };
const run = (c: Combat, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) step(c, .1); };
const until = (c: Combat, done: () => boolean, seconds = 120) => { for (let i = 0; i < seconds * 10 && !done(); i++) step(c, .1); expect(done()).toBe(true); };
const who = (c: Combat, id: string) => [...c.player.crew, ...c.enemy.crew].find(p => p.id === id)!;
const banks = (c: Combat, side: ShipId = 'player') => planOf(c[side]).banks;
/** Puts people straight on the benches, two to a bank. */
const seat = (c: Combat, count: number, side: ShipId = 'player') => {
  const { helm } = planOf(c[side]), hands = c[side].crew.filter(p => p.health > 0 && p.room !== helm).slice(-count || c[side].crew.length);
  hands.forEach((p, i) => { p.room = p.destination = banks(c, side)[Math.floor(i / DUTY.seats) % banks(c, side).length]; });
  return hands;
};
const seats = (c: Combat) => banks(c).length * DUTY.seats;
const ids = (people: Pirate[]) => people.map(p => p.id);
const problems = (c: Combat, bank = 0) => oarReport(c, 'player')!.banks[bank].problems.map(p => p.kind);
const state = (c: Combat) => JSON.parse(JSON.stringify({ ...c, rng: c.rng.state!() }));

describe('where a hull can be rowed', () => {
  it('has room on the two larger hulls and says why not on the others', () => {
    expect(HULL_IDS.map(hull => oarSpace(hull).bays.length)).toEqual([0, 0, 1, 2]);
    expect(oarSpace('sloop').text).toBe('Kestrel has no room for rowing benches: Quarters, Cannons and Cargo fill her lowest deck.');
    expect(oarSpace('galleon').text).toBe('Crownfall has room for 2 rowing banks in the hold.');
    expect(oarReport(fight('sloop'), 'player')).toMatchObject({ banks: [], thrust: 0, pulling: false, text: oarSpace('sloop').text });
    expect(oarReadout(fight('brigantine'))).toBeNull();
    // As many seats as there are oars to hold.
    expect(oarPoints()).toHaveLength(DUTY.seats);
  });
  it('makes an unfitted bank an empty space that people can still walk through', () => {
    const [first, second] = HULL_PLANS.galleon.banks, c = drifting('galleon', { oars: { [second]: true } });
    expect(oarFit(c.player)).toEqual({ [first]: false, [second]: true });
    expect([kindAt(c.player, first), spaceName(c.player, first), isStation(c.player, first), spaceName(c.player, second)]).toEqual(['empty', 'Empty hold', false, 'Oars']);
    const p = who(c, 'nell'); applyOrder(c, ['nell'], { kind: 'move', space: first }); setHelm(c, 'close');
    until(c, () => p.room === first && !p.travel); run(c, 10);
    expect([taskOf(c, p), p.fatigue, c.helm!.gap]).toEqual(['idle', undefined, START_GAP]);
    expect(oarReport(c, 'player')!.banks[0]).toMatchObject({ fitted: false, seats: 0, rowers: [], waiting: [], thrust: 0, problems: [{ kind: 'unfitted' }] });
    // Nobody belongs there, and the route past it is as it was.
    expect(watchPosts('galleon', 24, undefined, {})).not.toContain(first);
    expect(planOf(c.player).spaces).toHaveLength(HULL_PLANS.galleon.spaces.length);
    expect(planOf(c.player).machinery.has(first)).toBe(false);
  });
  it('keeps the plan of a fully fitted ship and refuses oars anywhere else', () => {
    const [bay] = HULL_PLANS.frigate.banks;
    expect(fittedPlan('frigate', undefined, { [bay]: true })).toBe(HULL_PLANS.frigate);
    expect(fittedPlan('frigate', undefined, {})).toBe(fittedPlan('frigate', undefined, { [bay]: false }));
    expect([isOarFit('frigate', { [bay]: 1 }), isOarFit('frigate', { 0: true }), isOarFit('sloop', { 3: true }), isOarFit('sloop', {}), isOarFit('frigate', [])]).toEqual([false, false, false, true, false]);
    expect(() => fight('frigate', { oars: { 0: true } })).toThrow(RangeError);
    expect(() => createFleetCombat({ ...makeFleetShip('frigate'), oars: { 0: true } })).toThrow(RangeError);
    expect(() => makeFleetShip('brigantine', 6, undefined, { 8: true })).toThrow(RangeError);
  });
  it('gives anyone posted to a bank that was taken out another post', () => {
    const ship = makeFleetShip('frigate'), [bay] = HULL_PLANS.frigate.banks; ship.crew[5].post = bay;
    const c = createFleetCombat(ship, { oars: {} });
    expect(c.player.crew[5].post).not.toBe(bay);
    expect(new Set(c.player.crew.map(p => p.post)).size).toBe(c.player.crew.length);
  });
});

describe.each(ROWED)('%s without her sails (#77)', hull => {
  it('closes by the hands on her benches, and only with somebody steering', () => {
    const ten = (count: number, steered = true) => {
      const c = drifting(hull); if (count) seat(c, count);
      setHelm(c, 'close'); if (!steered) who(c, 'kit').health = 0;
      run(c, 10);
      return START_GAP - c.helm!.gap;
    };
    const all = HULL_PLANS[hull].banks.length * DUTY.seats, full = ten(all), half = ten(all / 2);
    expect([ten(0), ten(all, false)]).toEqual([0, 0]);
    // A little under the first stroke's speed, because they tire.
    expect(full).toBeGreaterThan(FULL_SPEED * OARS.full * 10 * .9);
    expect(full).toBeLessThan(FULL_SPEED * OARS.full * 10);
    expect(half).toBeGreaterThan(full * .45);
    expect(half).toBeLessThan(full * .7);
  });
  it('makes 35 to 45% of full sail with every bench full, and adds to the sails she has', () => {
    const c = drifting(hull); seat(c, seats(c));
    expect(rowing(c, 'player') / FULL_SPEED).toBeCloseTo(oarPromise(hull));
    expect(oarPromise(hull)).toBeGreaterThanOrEqual(.35);
    expect(oarPromise(hull)).toBeLessThanOrEqual(.45);
    expect(thrustOf(c, 'player')).toBeCloseTo(rowing(c, 'player'));
    for (const { space } of sailTargets(c, 'player')) c.player.rooms[space].health = 100;
    c.player.power.sails = 3;
    expect(thrustOf(c, 'player')).toBeCloseTo(FULL_SPEED + rowing(c, 'player'));
    expect(helmStatus(c, 'player')!.oars).toBeCloseTo(rowing(c, 'player'));
  });
  it('plays on the same from a checkpoint in the middle of the rowing', () => {
    const c = fight(hull); for (const side of ['player', 'enemy'] as const) strip(c, side);
    seat(c, 3); setHelm(c, 'close'); c.helm!.gap = 1400; run(c, 14.3);
    expect(c.player.crew.some(p => p.fatigue)).toBe(true);
    const raw = snapshotBattle(c)!, loaded = restoreBattle(raw);
    if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
    expect(JSON.parse(snapshotBattle(loaded.combat)!)).toEqual(JSON.parse(raw));
    loaded.combat.paused = false; c.effects = [];
    run(c, 40); run(loaded.combat, 40);
    expect(state(loaded.combat)).toEqual(state(c));
  });
});

describe('a second bank', () => {
  it('adds less than the first, whichever it is', () => {
    const [stern, bow] = HULL_PLANS.galleon.banks, made = (...bays: number[]) => {
      const c = drifting('galleon'), hands = seat(c, bays.length * 2); hands.forEach((p, i) => { p.room = p.destination = bays[i >> 1]; });
      return rowing(c, 'player');
    };
    expect(made(stern)).toBeCloseTo(made(bow));
    expect((made(stern, bow) - made(stern)) / made(stern)).toBeCloseTo(OARS.next);
    expect(made(stern) / FULL_SPEED).toBeCloseTo(oarPromise('galleon', { [bow]: true }));
    expect([oarPromise('galleon', {}), oarPromise('sloop')]).toEqual([0, 0]);
  });
});

describe('who rows', () => {
  it('seats the first two in the usual order and lets the rest wait', () => {
    const c = drifting(), [bay] = banks(c), crowd = seat(c, 4), order = ids(crowd).sort();
    expect(ids(rowers(c, 'player'))).toEqual(order.slice(0, 2));
    crowd.find(p => p.id === order[3])!.post = bay;
    expect(ids(rowers(c, 'player'))).toEqual([order[3], order[0]]);
    const [bank] = oarReport(c, 'player')!.banks;
    expect([bank.rowers.length, bank.waiting.map(p => p.id)]).toEqual([2, [order[1], order[2]]]);
    setHelm(c, 'close'); run(c, 5);
    expect(crowd.filter(p => p.fatigue).map(p => p.id).sort()).toEqual([order[0], order[3]].sort());
    expect(crowd.map(p => taskOf(c, p)).sort()).toEqual(['idle', 'idle', 'work', 'work']);
  });
  it('makes no phantom strokes: walking, leaving, down, fighting or busy hands count for nothing', () => {
    const c = drifting(), [bay] = banks(c), [p] = seat(c, 1), alone = rowing(c, 'player');
    setHelm(c, 'close');
    expect(alone).toBeGreaterThan(0);
    const still = (spoil: () => void, mend: () => void) => { spoil(); expect([rowing(c, 'player'), oarReport(c, 'player')!.pulling, oarReport(c, 'player')!.banks[0].rowers]).toEqual([0, false, []]); mend(); expect(rowing(c, 'player')).toBeCloseTo(alone); };
    const r = c.player.rooms[bay], foe = who(c, 'enemy-1');
    still(() => { p.health = 0; }, () => { p.health = 100; });
    still(() => { r.fire = .3; }, () => { r.fire = 0; });
    still(() => { r.breach = .3; }, () => { r.breach = 0; });
    still(() => { r.health = DUTY.broken - 1; }, () => { r.health = 100; });
    still(() => { foe.shipId = 'player'; foe.room = foe.destination = bay; }, () => { foe.shipId = 'enemy'; foe.room = foe.destination = foe.post!; });
    still(() => { queueBoard(c, p.id, 0); }, () => { p.transit = null; c.boarding.hooks.player.queue = []; });
    // The very tick somebody sets off the oars stop, and they help only once they are back in the seat.
    moveCrewById(c, p.id, 'player', planOf(c.player).haven);
    const { gap } = c.helm!; run(c, 1);
    moveCrewById(c, p.id, 'player', bay); while (p.travel > 0) { expect([rowing(c, 'player'), c.helm!.gap]).toEqual([0, gap]); step(c, .1); }
    expect(rowing(c, 'player')).toBeGreaterThan(0);
  });
  it('never rows and repairs at once', () => {
    const c = drifting(), [bay] = banks(c), pair = seat(c, 2), r = c.player.rooms[bay];
    r.health = 40; setHelm(c, 'close');
    const { gap } = c.helm!;
    for (let i = 0; i < 100; i++) {
      const before = { gap: c.helm!.gap, health: r.health }; step(c, .1);
      expect(Number(c.helm!.gap < before.gap) + Number(r.health > before.health)).toBeLessThanOrEqual(1);
    }
    expect(r.health).toBeGreaterThanOrEqual(DUTY.broken); expect(c.helm!.gap).toBeLessThan(gap);
    // With both in a seat the last of the damage waits for a third pair of hands.
    const left = r.health; run(c, 3); expect(r.health).toBe(left);
    const nell = who(c, 'nell'); expect(pair).not.toContain(nell); nell.room = nell.destination = bay; nell.post = 0; nell.id = 'zz-nell'; run(c, 20);
    expect([r.health, taskOf(c, nell)]).toEqual([100, 'idle']);
  });
});

describe('a bank in trouble', () => {
  it('pulls less when damaged or flooded and says which', () => {
    const c = drifting(), [bay] = banks(c), r = c.player.rooms[bay]; seat(c, 2);
    const whole = rowing(c, 'player');
    r.health = 60; expect(rowing(c, 'player')).toBeCloseTo(whole * .6); expect(problems(c)).toEqual(['damaged']);
    r.health = 100; r.water = .5; expect(rowing(c, 'player')).toBeCloseTo(whole * (1 - .5 * .65)); expect(problems(c)).toEqual(['flooded']);
    expect(oarReadout(c)).toMatchObject({ value: '27%', unit: 'of full sail', cause: { word: 'FLOODED' } });
    r.water = 0; r.health = 40; expect(problems(c)).toEqual(['broken', 'busy']);
    expect(oarReport(c, 'player')!.text).toMatch(/^Our oars are idle: nobody is rowing\. Oars is broken: mend it to half first\./);
  });
  it('stops when boarders take it, warns, and comes back when it is retaken', () => {
    const c = drifting(), [bay] = banks(c), foe = who(c, 'enemy-1');
    setHelm(c, 'close'); foe.shipId = 'player'; foe.room = foe.destination = bay; run(c, 3.2);
    expect(c.boarding.capture.player[bay].captured).toBe(true);
    expect([rowing(c, 'player'), problems(c)]).toEqual([0, ['captured']]);
    const threat = playerThreats(c).find(t => t.room === bay)!;
    expect(threatText(threat)).toBe(`⚠ Oars captured: nobody can row there. Send crew to defeat ${foe.name}; control returns when no boarder remains.`);
    expect(threatBadge(threat)).toBe('CAPTURED · OARS OFF');
    foe.health = 0; seat(c, 2); run(c, .1);
    expect(rowing(c, 'player')).toBeGreaterThan(0);
  });
  it('names the bank where there are two, and counts only the other', () => {
    const c = drifting('galleon'), [, bow] = banks(c), foe = who(c, 'enemy-1');
    seat(c, 4); const both = rowing(c, 'player');
    for (const p of rowers(c, 'player')) if (p.room === bow) p.health = 0;
    foe.shipId = 'player'; foe.room = foe.destination = bow;
    run(c, 3.2);
    expect(threatBadge(playerThreats(c).find(t => t.room === bow)!)).toBe('CAPTURED · OARS 2 OFF');
    expect(rowing(c, 'player')).toBeCloseTo(both / (1 + OARS.next));
  });
});

describe('tiring', () => {
  it('wears out only those who really pull, and rests them when they do not', () => {
    const c = drifting(), pair = seat(c, 2), fresh = rowing(c, 'player'), health = pair.map(p => p.health);
    // Holding range with nothing pushing, dodging, or adrift: a seat is not a stroke.
    for (const order of ['maintain', 'evade'] as const) { setHelm(c, order); run(c, 5); expect([pulling(c, 'player'), pair.map(p => p.fatigue)]).toEqual([false, [undefined, undefined]]); }
    c.helm!.gap = 1500; setHelm(c, 'close'); run(c, OARS.tire / 2);
    expect(pair[0].fatigue).toBeCloseTo(.5, 1);
    expect(crewRow(c, pair[0])).toMatchObject({ doing: 'Rowing', note: 'tired: rows at 70%' });
    expect(problems(c)).toEqual(['tired', 'tired']);
    run(c, OARS.tire);
    expect([pair[0].fatigue, pullOf(pair[0])]).toEqual([1, OARS.worn]);
    expect(rowing(c, 'player')).toBeCloseTo(fresh * OARS.worn);
    expect(pair.map(p => p.health)).toEqual(health);
    setHelm(c, 'maintain'); run(c, OARS.rest / 2);
    expect(crewRow(c, pair[0]).doing).toBe('At the oars');
    expect(pair[0].fatigue).toBeCloseTo(.5, 1);
    run(c, OARS.rest / 2 + 1);
    expect(pair.some(p => 'fatigue' in p)).toBe(false);
    expect(rowing(c, 'player')).toBeCloseTo(fresh);
  });
  it('pulls against a push while she holds range, and rests alongside', () => {
    const c = drifting(); seat(c, 2); setHelm(c, 'maintain');
    for (const { space } of sailTargets(c, 'enemy')) c.enemy.rooms[space].health = 100;
    c.enemy.power.sails = 1; steer(c, 'enemy', 'disengage'); run(c, 5);
    // Fresh rowers answer one power of sail.
    expect([c.helm!.gap, pulling(c, 'player')]).toEqual([START_GAP, true]);
    expect(rowers(c, 'player')[0].fatigue).toBeGreaterThan(0);
    steer(c, 'enemy', 'maintain'); expect(pulling(c, 'player')).toBe(false);
    setHelm(c, 'close'); c.helm!.gap = MIN_GAP; expect(pulling(c, 'player')).toBe(false);
    steer(c, 'enemy', 'disengage'); expect(pulling(c, 'player')).toBe(true);
    who(c, 'kit').health = 0; expect(pulling(c, 'player')).toBe(false);
  });
  it('is mended by relief: fresh hands take the seats and the tired go to other work', () => {
    const c = drifting(), [bay] = banks(c), tired = seat(c, 2); c.helm!.gap = 2500; setHelm(c, 'close'); run(c, 60);
    const worn = rowing(c, 'player'), relief = ['rook', 'nell'];
    expect(applyOrder(c, relief, { kind: 'move', space: bay }).map(o => o.ok)).toEqual([true, true]);
    applyOrder(c, ids(tired), { kind: 'move', space: planOf(c.player).haven });
    until(c, () => rowers(c, 'player').length === 2, 20);
    expect(ids(rowers(c, 'player')).sort()).toEqual(['nell', 'rook']);
    expect(rowing(c, 'player')).toBeGreaterThan(worn * 2);
    run(c, 10); expect(tired[0].fatigue).toBeLessThan(.8);
    // The next battle opens with everyone rested.
    expect(createFleetCombat(c.player).player.crew.some(p => 'fatigue' in p)).toBe(false);
  });
});

describe('orders and reports', () => {
  it('seats two, warns about a third, an empty wheel and a ship left with nothing to move her', () => {
    const c = drifting(), [bay] = banks(c), three = ['rook', 'nell', 'vesper'], before = JSON.stringify(c);
    expect(previewOrder(c, three, { kind: 'move', space: bay }).warnings).toContain('Oars: 2 can work here, 1 will help or wait');
    expect(previewOrder(c, ['kit'], { kind: 'move', space: bay }).warnings).toContain('Rowing moves nothing until somebody steers');
    expect(JSON.stringify(c)).toBe(before);
    applyOrder(c, three, { kind: 'move', space: bay });
    expect(oarReport(c, 'player')!.banks[0]).toMatchObject({ rowers: [], coming: [{ name: 'Rook' }, { name: 'Nell' }, { name: 'Vesper' }], thrust: 0 });
    run(c, 20);
    const { warnings } = previewOrder(c, three, { kind: 'recall' });
    expect(warnings).toContain('Leaves nobody at Oars'); expect(warnings).toContain('Leaves the ship with nothing to move her');
    for (const { space } of sailTargets(c, 'player')) c.player.rooms[space].health = 100;
    expect(previewOrder(c, three, { kind: 'recall' }).warnings).not.toContain('Leaves the ship with nothing to move her');
  });
  it('says what the oars do in plain words', () => {
    const c = drifting(), text = () => oarReport(c, 'player')!.text;
    expect(text()).toBe('Our oars are idle: nobody is rowing.');
    setHelm(c, 'close');
    expect(helmStatus(c, 'player')!.text).toBe('Kit is closing in. The sails are wrecked. Nobody is at the oars.');
    seat(c, 1);
    expect(text()).toBe('Our oars make 20% of full sail with 1 of 2 seats taken. One seat is empty at Oars.');
    expect(helmStatus(c, 'player')).toMatchObject({ trend: 'closing', problems: [], text: 'Kit is closing in. 1 is rowing, with no help from the sails.' });
    setHelm(c, 'maintain'); seat(c, 2);
    expect(text()).toBe('Our oars could make 40% of full sail with 2 of 2 seats taken. The rowers rest: there is nothing to pull against.');
    who(c, 'kit').health = 0;
    expect(text()).toBe('Our oars could make 40% of full sail with 2 of 2 seats taken. Nobody is steering, so rowing moves nothing.');
    expect(oarReport(drifting('frigate', { oars: {} }), 'player')!.text).toBe('We have no oars fitted.');
  });
  it('reads without changing anything', () => {
    const c = fight('galleon'); seat(c, 4); setHelm(c, 'close'); run(c, 5);
    const before = state(c); for (const side of ['player', 'enemy'] as const) { oarReport(c, side); oarReadout(c, side); helmStatus(c, side); }
    expect(state(c)).toEqual(before);
  });
});

describe('the Black Fin', () => {
  /** She has a bank and no raider to send, and the captain's ship lies still. */
  const rival = (options: FleetOptions = {}) => {
    const c = fight('brigantine', { enemy: 'frigate', ...options }); c.player.power = { cannons: 0, ward: 0, sails: 0, pumps: 0 }; c.enemy.power.cannons = 0; c.boarding.hooks.enemy.cooldown = 1e6;
    return c;
  };
  const bare = (c: Combat, seconds: number) => { for (let i = 0; i < seconds * 10 && !c.result; i++) { for (const { space } of sailTargets(c, 'enemy')) c.enemy.rooms[space].health = 0; step(c, .1); } };
  it('sends spare hands to her oars to close or run once her canvas is gone', () => {
    const run = rival(); run.enemy.hull = run.enemy.maxHull * .29; bare(run, 20);
    const chase = rival({ gap: 1500, opening: 'board' }); bare(chase, 20);
    expect(run.helm!.gap).toBeGreaterThan(START_GAP + 100); expect(chase.helm!.gap).toBeLessThan(1400);
    const { stations, rail, helm, sockets } = planOf(run.enemy), kept = [...stations.cannons, ...sockets, rail, helm];
    for (const c of [run, chase]) { expect(rowers(c, 'enemy')).toHaveLength(2); for (const p of rowers(c, 'enemy')) expect(kept).not.toContain(p.post); }
    const none = rival({ enemyOars: {} }); none.enemy.hull = run.enemy.hull; bare(none, 20);
    expect(none.helm!.gap).toBe(START_GAP);
  });
  it('keeps them at their posts while she has canvas or no reason to move, and sends them back', () => {
    const c = rival({ gap: 1500, opening: 'board' }); run(c, 10); expect(rowers(c, 'enemy')).toEqual([]);
    // Standing off at a distance that suits her.
    const idle = rival({ gap: 1300, opening: 'guns' }); bare(idle, 20); expect(rowers(idle, 'enemy')).toEqual([]);
    bare(c, 15); const pair = rowers(c, 'enemy'); expect(pair).toHaveLength(2);
    for (const { space } of sailTargets(c, 'enemy')) c.enemy.rooms[space].health = 70;
    c.boarding.aiClock = 0; run(c, 15);
    expect(pair.map(p => p.room)).toEqual(pair.map(p => p.post));
  });
  it('puts fires first and never sends the hurt', () => {
    const c = rival({ gap: 1500, opening: 'board' }); bare(c, 15);
    const [first, second] = rowers(c, 'enemy'); first.health = UPKEEP.hurt - 1;
    const jobs = enemyJobs(c);
    expect(jobs.get(first)!.room).toBe(first.post); expect(jobs.get(second)!.room).toBe(banks(c, 'enemy')[0]);
    first.health = 100; c.enemy.rooms[banks(c, 'enemy')[0]].fire = .4;
    expect([first, second].map(p => enemyJobs(c).get(p)!.kind)).toContain('fire');
    expect(rowing(c, 'enemy')).toBe(0);
  });
});

describe('checkpoints and the voyage', () => {
  it('carry the fitted banks and refuse nonsense', () => {
    const [stern, bow] = HULL_PLANS.galleon.banks, c = drifting('galleon', { oars: { [stern]: false, [bow]: true } }); seat(c, 2); run(c, 1);
    const loaded = restoreBattle(snapshotBattle(c));
    expect(loaded.status === 'ok' && loaded.combat.player.oars).toEqual({ [stern]: false, [bow]: true });
    expect(loaded.status === 'ok' && 'oars' in loaded.combat.enemy).toBe(false);
    for (const spoil of [(v: any) => { v.player.oars = { 0: true }; }, (v: any) => { v.player.oars[bow] = 'yes'; }, (v: any) => { v.player.oars = null; },
      (v: any) => { v.player.crew[0].fatigue = 1.2; }, (v: any) => { v.player.crew[0].fatigue = -.1; }, (v: any) => { v.enemy.crew[0].fatigue = 'very'; }]) {
      const v = JSON.parse(snapshotBattle(c)!); expect(restoreBattle(JSON.stringify(v)).status).toBe('ok');
      spoil(v); expect(restoreBattle(JSON.stringify(v)).status).toBe('invalid');
    }
  });
  it('restore both ships rowing at their fastest', () => {
    const c = drifting('galleon', { enemy: 'galleon' });
    for (const side of ['player', 'enemy'] as const) { for (const { space } of sailTargets(c, side)) c[side].rooms[space].health = 100; c[side].power.sails = 3; seat(c, 4, side); steer(c, side, 'disengage'); }
    run(c, .1);
    expect(c.helm!.trend).toBeGreaterThan(2 * FULL_SPEED);
    expect(restoreBattle(snapshotBattle(c))).toMatchObject({ status: 'ok' });
  });
  it('never touch the voyage', () => {
    const ship = makeShip(); ship.expanded = true;
    const c = createCombat(ship, false, seeded(3)); c.paused = false; run(c, 60);
    expect([oarReport(c, 'player'), oarReadout(c), rowing(c, 'player'), planOf(c.player).banks]).toEqual([null, null, 0, []]);
    expect(JSON.stringify(c)).not.toMatch(/fatigue|oars/);
  });
});
