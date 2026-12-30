import { describe, expect, it } from 'vitest';
import { restoreBattle, snapshotBattle } from './battle-save';
import { moveCrewById, queueBoard, type ShipId } from './boarding';
import { seeded, stationWorker, step, type Combat } from './combat';
import { cuesSince } from './cues';
import { operator } from './duty';
import { mountBays } from './explore/look';
import { workersAt } from './fleet/orders';
import { crewRow } from './fleet/roster';
import { createFleetCombat, makeBlackFin, makeFleetShip, type FleetOptions } from './fleet-battle';
import { fireHarpoon, HARPOON, harpoonAt, harpoonLines, harpoonStatus, releaseHarpoon } from './harpoon';
import { BOARD_RANGE, cutLine, flightTime, FULL_SPEED, helmStatus, holds, MIN_GAP, motion, setHelm, steer } from './helm';
import { planRoute } from './movement';
import { HULL_IDS, HULL_PLANS, isLoadout, neighbours, planOf, spaceName, type HullId, type Loadout } from './plans';
import { playerThreats, threatBadge, threatText } from './threats';

const SIDES = ['player', 'enemy'] as const;
const other = (side: ShipId): ShipId => side === 'player' ? 'enemy' : 'player';
const fight = (hull: HullId = 'brigantine', options: FleetOptions = {}) => { const c = createFleetCombat(makeFleetShip(hull), options); c.paused = false; return c; };
/** Nobody shoots and the enemy keeps to the orders given here. */
const calm = (c: Combat) => { c.boarding.aiEnabled = false; c.enemy.power.cannons = c.player.power.cannons = 0; steer(c, 'enemy', 'maintain'); return c; };
const run = (c: Combat, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) step(c, .1); };
const until = (c: Combat, done: () => boolean, seconds = 60) => { for (let i = 0; i < seconds * 10 && !done(); i++) step(c, .1); expect(done()).toBe(true); };
const who = (c: Combat, id: string) => [...c.player.crew, ...c.enemy.crew].find(p => p.id === id)!;
const sails = (c: Combat, side: ShipId, power: number) => { c[side].power = { ...c[side].power, ward: 0, sails: power, pumps: 0 }; };
const said = (c: Combat) => c.events.join(' ');
const kinds = (c: Combat) => cuesSince(c, 0).map(q => q.kind);
/** The same two hulls, a harpoon at each rail and nobody dodging, `gap` apart. */
const ready = (side: ShipId = 'player', gap = 1000, hull: HullId = 'brigantine') => {
  const c = calm(fight(hull, { enemy: hull, opening: 'board' })), bay = planOf(c[side]).rail;
  sails(c, 'player', 0); sails(c, 'enemy', 0); c.helm!.gap = gap; harpoonAt(c, side, bay)!.charge = 1;
  return { c, bay, h: harpoonAt(c, side, bay)! };
};
/** The iron has just bitten. Both ships then have the sails given here. */
const caught = (side: ShipId = 'player', own = 0, theirs = 0) => {
  const all = ready(side), { c, bay, h } = all;
  expect(fireHarpoon(c, side, bay)).toEqual({ ok: true });
  until(c, () => h.line !== null, 3);
  sails(c, side, own); sails(c, other(side), theirs);
  return all;
};
const restore = (c: Combat) => { const loaded = restoreBattle(snapshotBattle(c)); if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded)); return loaded.combat; };

describe('what stands on the open deck (#75)', () => {
  it('has the mounts the drawings have, and never the helm or the rigging', () => {
    for (const hull of HULL_IDS) {
      const plan = HULL_PLANS[hull];
      expect(plan.sockets).toEqual(mountBays(plan.vessel!).map(b => b.id));
      expect(isLoadout(hull, Object.fromEntries(plan.sockets.map(id => [id, 'empty'])))).toBe(true);
      for (const bad of [{ [plan.helm!]: 'deckgun' }, { [plan.stations.sails[0]]: 'empty' }, { [plan.rail]: 'mortar' }, { 99: 'empty' }, { '02': 'empty' }, [], null]) expect(isLoadout(hull, bad)).toBe(false);
      expect(planOf({ hullClass: hull, mounts: { [plan.rail]: 'harpoon' } })).toBe(plan);
    }
    expect(() => makeFleetShip('sloop', 4, { 0: 'deckgun' })).toThrow();
    expect(() => createFleetCombat(makeFleetShip('sloop'), { mounts: { 1: 'empty' } })).toThrow();
  });
  it.each(HULL_IDS)('keeps every walk and the rail open under every arrangement (%s)', hull => {
    const base = HULL_PLANS[hull], options = ['empty', 'deckgun', 'harpoon'] as const;
    for (let n = 0; n < 3 ** base.sockets.length; n++) {
      const mounts: Loadout = Object.fromEntries(base.sockets.map((id, i) => [id, options[Math.floor(n / 3 ** i) % 3]])), ship = makeFleetShip(hull, undefined, mounts), plan = planOf(ship);
      expect([plan.rail, plan.helm, plan.rows]).toEqual([base.rail, base.helm, base.rows]);
      for (const { id } of plan.spaces) {
        expect(neighbours(plan, id)).toEqual(neighbours(base, id));
        if (id !== plan.rail) expect(planRoute(ship.rooms, id, plan.rail, undefined, plan).at(-1)).toBe(plan.rail);
      }
      expect(new Set(plan.spaces.map(s => s.name)).size).toBe(plan.spaces.length);
      expect(ship.guns!.map(g => g.space)).toEqual(plan.stations.cannons);
      expect(ship.harpoons!.map(h => h.space)).toEqual(base.sockets.filter(id => mounts[id] === 'harpoon'));
      expect(ship.crew.every(p => plan.spaces[p.post!].kind !== 'empty' || p.post === plan.rail)).toBe(true);
    }
  });
  it('gives a tight sloop one choice and a galleon a broadside of four, from either side', () => {
    for (const side of SIDES) {
      const small: Loadout = { 2: 'deckgun' }, big: Loadout = { 2: 'deckgun', 4: 'deckgun', 5: 'deckgun', 6: 'deckgun' };
      const c = side === 'player' ? fight('sloop', { enemy: 'galleon', mounts: small, enemyMounts: big }) : fight('galleon', { enemy: 'sloop', mounts: big, enemyMounts: small });
      const sloop = c[side], galleon = c[other(side)];
      expect([sloop.guns!.map(g => g.space), sloop.harpoons, spaceName(sloop, 2)]).toEqual([[2, 4], [], 'Deck gun']);
      expect([galleon.guns!.map(g => g.space), galleon.harpoons, spaceName(galleon, 6)]).toEqual([[2, 4, 5, 6, 9, 11, 12], [], 'Deck gun 4']);
      // A gun is known by its bay, and needs hands like any other.
      expect(operator(c, side, 2)).not.toBe(null);
      expect(operator(c, other(side), 5)).toBe(null);
      c.boarding.aiEnabled = false; run(c, 40);
      const fired = cuesSince(c, 0).filter(q => q.kind === 'cannon');
      expect(new Set(fired.filter(q => q.ship === side).map(q => q.gun))).toEqual(new Set([2, 4]));
      expect(fired.some(q => q.ship === other(side) && q.gun === 6)).toBe(true);
      expect(fireHarpoon(c, side, 2)).toEqual({ ok: false, reason: 'No harpoon there' });
    }
  });
  it('sends boarders over the rail whatever is there, and names what is fitted', () => {
    for (const fitting of ['empty', 'deckgun', 'harpoon'] as const) {
      const c = calm(fight('sloop', { mounts: { 2: fitting } })), nell = who(c, 'nell');
      expect([spaceName(c.player, 2), stationWorker(c, 'player', 2)?.id, workersAt(c.player, 2), crewRow(c, nell).doing]).toEqual([
        ...{ empty: ['Rail', undefined], deckgun: ['Deck gun', 'nell'], harpoon: ['Harpoon', 'nell'] }[fitting], 4, { empty: 'Standing by', deckgun: 'Working the gun', harpoon: 'Working the harpoon' }[fitting]]);
      queueBoard(c, 'nell', planOf(c.enemy).rail);
      until(c, () => nell.shipId === 'enemy', 10);
    }
  });
  it('moves whoever lost their mount in a refit and leaves the captain’s other posts alone', () => {
    const ship = makeFleetShip('frigate'), before = ship.crew.map(p => p.post), c = createFleetCombat(ship, { mounts: { 1: 'harpoon', 3: 'empty', 4: 'empty' } });
    expect(ship.crew.map(p => p.post)).toEqual(before.map(post => post === 3 ? 1 : post));
    expect([spaceName(ship, 1), spaceName(ship, 3), spaceName(ship, 4)]).toEqual(['Harpoon', 'Open deck', 'Rail']);
    expect(operator(c, 'player', 1)).not.toBe(null);
  });
  it('posts nobody to an empty mount, however the ship came by it and whether or not they had a post', () => {
    const mounts: Loadout = { 1: 'empty', 3: 'empty' }, fresh = makeFleetShip('frigate', undefined, mounts, {}).crew.map(p => p.post);
    const bare = (c: Combat) => c.player.crew.filter(p => planOf(c.player).spaces[p.post!].kind === 'empty' && p.post !== planOf(c.player).rail).map(p => p.name);
    for (const posted of [true, false]) for (const own of [true, false]) {
      const ship = makeFleetShip('frigate');
      if (!posted) for (const p of ship.crew) delete p.post;
      if (own) Object.assign(ship, { mounts: { ...mounts }, oars: {} });
      const c = createFleetCombat(ship, own ? {} : { mounts, oars: {} }), posts = ship.crew.map(p => p.post);
      expect([posted, own, bare(c), new Set(posts).size]).toEqual([posted, own, [], ship.crew.length]);
      // Without posts of their own they get those of a ship built that way.
      if (!posted) expect(posts).toEqual(fresh);
    }
    // One lost post among chosen ones, and more hands than spaces.
    const some = makeFleetShip('frigate'), kept = some.crew.map(p => p.post); delete some.crew[2].post; some.mounts = { 1: 'empty' };
    createFleetCombat(some);
    expect(some.crew.filter((p, i) => p.post !== kept[i]).length).toBeLessThanOrEqual(1);
    const crowd = makeFleetShip('sloop', 24); for (const p of crowd.crew.slice(12)) delete p.post;
    expect(bare(createFleetCombat(crowd, { mounts: { 2: 'empty' } }))).toEqual([]);
    const packed = makeFleetShip('brigantine', 24); for (const p of packed.crew.slice(3)) delete p.post;
    expect(bare(createFleetCombat(packed, { mounts: { 2: 'empty' } }))).toEqual([]);
  });
});

describe.each(SIDES)('a harpoon shot by the %s', side => {
  const held = other(side);
  it('loads only while someone works it, and says why it will not shoot', () => {
    const { c, bay, h } = ready(side), hand = operator(c, side, bay)!, why = () => fireHarpoon(c, side, bay), first = () => harpoonStatus(c, side, bay)!.problems[0]?.kind;
    h.charge = 0; run(c, 7);
    expect(h.charge).toBeCloseTo(.5);
    expect([first(), harpoonStatus(c, side, bay)!.ready, why().ok]).toEqual(['loading', expect.closeTo(7), false]);
    hand.health = 0; run(c, 3);
    expect(h.charge).toBeCloseTo(.5);
    expect([first(), why().ok]).toEqual(['unmanned', false]);
    hand.health = 100; h.charge = 1; c[side].rooms[bay].health = 49;
    expect([first(), why().ok]).toEqual(['broken', false]);
    c[side].rooms[bay].health = 100; c.helm!.gap = HARPOON.range + 1;
    expect([first(), harpoonStatus(c, side, bay)!.inRange]).toEqual(['range', false]);
    c.helm!.gap = HARPOON.range;
    expect(harpoonStatus(c, side, bay)).toMatchObject({ state: 'ready', action: 'fire', problems: [], worker: hand });
    expect(why().ok).toBe(true);
    expect([h.charge, harpoonStatus(c, side, bay)!.state, why().ok]).toEqual([0, 'flying', false]);
  });
  it('flies like a ball and holds without hurting anybody', () => {
    const { c, bay, h } = ready(side), hull = c[held].hull, flight = flightTime(c);
    c[held].ward = 12;
    fireHarpoon(c, side, bay);
    expect(h.shot).toEqual({ left: flight, flight });
    run(c, flight - .1); expect(h.line).toBe(null);
    until(c, () => h.line !== null, .3);
    expect([h.shot, c[held].hull, c[held].ward, c[held].rooms.every(r => r.health === 100)]).toEqual([null, hull, 12, true]);
    expect(kinds(c)).toEqual(['harpoon', 'harpoon-hit']);
    expect(holds(c)).toEqual([{ kind: 'harpoon', side, space: bay }]);
    expect(harpoonStatus(c, side, bay)).toMatchObject({ state: 'holding', action: 'release', line: { winding: true, cut: null } });
  });
  it('can be dodged, by the target’s own chance', () => {
    const { c, bay, h } = ready(side);
    c.rng = Object.assign(() => .05, { state: () => 1 }); sails(c, held, 2);
    fireHarpoon(c, side, bay); until(c, () => !h.shot, 3);
    expect([h.line, h.charge, kinds(c).at(-1)]).toEqual([null, 0, 'harpoon-miss']);
    run(c, 5);
    expect(h.charge).toBeGreaterThan(.3);
  });
  it('keeps the gap from opening and winds in slowly', () => {
    const { c } = caught(side), { gap } = c.helm!;
    run(c, 5);
    expect(c.helm!.gap).toBeCloseTo(gap - HARPOON.wind * 5);
    // Her sails can stop the winding, never open the gap.
    sails(c, held, 3); steer(c, held, 'maintain'); let at = c.helm!.gap; run(c, 2);
    expect(c.helm!.gap).toBe(at);
    steer(c, held, 'disengage'); at = c.helm!.gap; run(c, 2);
    expect([c.helm!.gap, motion(c).held]).toEqual([at, true]);
    // Nor can the ship that shot it back off.
    sails(c, side, 3); sails(c, held, 0); steer(c, side, 'disengage'); at = c.helm!.gap; run(c, 1);
    expect(c.helm!.gap).toBe(at);
    steer(c, side, 'close'); run(c, 1);
    expect(c.helm!.gap).toBeCloseTo(at - FULL_SPEED - HARPOON.wind);
  });
  it('holds but does not wind while nobody is at it', () => {
    const { c, bay, h } = caught(side), hand = operator(c, side, bay)!, { gap } = c.helm!;
    hand.health = 0; sails(c, held, 3); steer(c, held, 'maintain'); run(c, 3);
    expect([c.helm!.gap, h.line! > 2]).toEqual([gap, true]);
  });
  it('is cut from the helm in four seconds without a break', () => {
    const { c, h } = caught(side), wheel = operator(c, held, planOf(c[held]).helm!)!;
    expect(helmStatus(c, held)).toMatchObject({ canCut: true, cutting: null });
    expect(cutLine(c, held)).toEqual({ ok: true });
    expect(cutLine(c, held)).toEqual({ ok: false, reason: 'Already cutting the line' });
    run(c, HARPOON.cut - 1);
    expect(h.line).not.toBe(null);
    expect(helmStatus(c, held)).toMatchObject({ canCut: false, cutting: expect.closeTo(1) });
    // A fire at the wheel comes first, and the work begins again.
    c[held].rooms[wheel.room].fire = .05; step(c, .1);
    expect([h.cut, h.line === null]).toEqual([null, false]);
    until(c, () => c.helm!.steering[held]);
    expect(cutLine(c, held).ok).toBe(true);
    run(c, HARPOON.cut - .1); expect(h.line).not.toBe(null);
    run(c, .1);
    expect([h.line, h.cut, holds(c)]).toEqual([null, null, []]);
    expect(cutLine(c, held)).toEqual({ ok: false, reason: 'No line to cut' });
    const { gap } = c.helm!; sails(c, held, 3); steer(c, held, 'disengage'); run(c, 1);
    expect(c.helm!.gap).toBeGreaterThan(gap);
  });
  it('needs somebody at the wheel to cut', () => {
    const { c } = caught(side);
    operator(c, held, planOf(c[held]).helm!)!.health = 0;
    expect(cutLine(c, held).ok).toBe(false);
  });
  it('is let go by its owner and loads again from nothing', () => {
    const { c, bay, h } = caught(side);
    expect(cutLine(c, side).ok).toBe(false);
    expect(releaseHarpoon(c, side, bay)).toEqual({ ok: true });
    expect([h.line, h.charge, holds(c)]).toEqual([null, 0, []]);
    expect(releaseHarpoon(c, side, bay).ok).toBe(false);
    run(c, HARPOON.reload + .2);
    expect(fireHarpoon(c, side, bay).ok).toBe(true);
  });
  it('drops its line when the mount is broken or taken', () => {
    const broken = caught(side); broken.c[side].rooms[broken.bay].health = 49; step(broken.c, .1);
    expect([broken.h.line, holds(broken.c)]).toEqual([null, []]);
    const taken = caught(side), hand = operator(taken.c, side, taken.bay)!, raider = taken.c[held].crew.at(-1)!;
    hand.health = 0; Object.assign(raider, { shipId: side, room: taken.bay, destination: taken.bay, travel: 0 });
    run(taken.c, 2.8); expect(taken.h.line).not.toBe(null);
    run(taken.c, .5); expect(taken.h.line).toBe(null);
    // Or while the iron is still in the air.
    const flying = ready(side); fireHarpoon(flying.c, side, flying.bay); flying.c[side].rooms[flying.bay].health = 20;
    until(flying.c, () => !flying.h.shot, 3);
    expect([flying.h.line, kinds(flying.c).at(-1)]).toEqual([null, 'harpoon-miss']);
  });
  it('never lasts beyond its hold', () => {
    const { c, h } = caught(side);
    run(c, HARPOON.hold - .5); expect(h.line).not.toBe(null);
    run(c, .7); expect(h.line).toBe(null);
  });
  it('plays on the same from a checkpoint in the air, holding and half cut', () => {
    const { c, bay, h } = ready(side);
    c.boarding.aiEnabled = true; fireHarpoon(c, side, bay); run(c, .4);
    for (const now of ['shot', 'line', 'cut'] as const) {
      if (now !== 'shot') until(c, () => h.line !== null, 3);
      if (now === 'cut') { expect(cutLine(c, held).ok).toBe(true); run(c, 1.3); }
      expect(h[now]).not.toBe(null);
      const copy = restore(c);
      expect(JSON.parse(snapshotBattle(copy)!)).toEqual(JSON.parse(snapshotBattle(c)!));
      copy.paused = false; const twin = restore(c); twin.paused = false;
      run(copy, 40); run(twin, 40);
      expect(snapshotBattle(copy)).toBe(snapshotBattle(twin));
    }
    const copy = restore(c); copy.paused = false; run(c, 30); run(copy, 30);
    expect(JSON.parse(snapshotBattle(copy)!)).toEqual(JSON.parse(snapshotBattle(c)!));
  });
});

describe('lines together', () => {
  it('lets nobody cross by itself, but brings the ships near enough to board', () => {
    const { c } = caught('player'), nell = who(c, 'vesper');
    queueBoard(c, 'vesper', planOf(c.enemy).rail); c.helm!.gap = BOARD_RANGE + 60;
    run(c, 2); expect(nell.shipId).toBe('player');
    until(c, () => nell.shipId === 'enemy', 20);
    expect(c.helm!.gap).toBeLessThanOrEqual(BOARD_RANGE);
  });
  it.each(SIDES)('blames the harpoon and not the other ship while the %s winds her in', side => {
    const { c } = caught(side, 2, 0), them = other(side), told = () => helmStatus(c, side)!, winding = side === 'player' ? 'Our harpoon is winding them in' : 'Their harpoon is winding us in';
    steer(c, side, 'maintain');
    expect(told()).toMatchObject({ trend: 'closing', problems: [{ kind: 'line', text: winding }] });
    // Dodging, or running with less than the winch and the sails together, changes nothing.
    sails(c, them, 3); steer(c, them, 'evade');
    expect(told().problems).toEqual([{ kind: 'line', text: winding }]);
    steer(c, them, 'disengage');
    expect(told()).toMatchObject({ trend: 'closing', problems: [{ kind: 'line', text: winding }] });
    // Closing harder than she can answer is the other ship's doing.
    steer(c, them, 'close');
    expect(told().problems).toMatchObject([{ kind: 'matched' }]);
    sails(c, side, 3);
    expect(told().problems).toEqual([{ kind: 'line', text: winding }]);
    // Nothing to explain once she lies alongside, or once the other ship holds against the winch.
    c.helm!.gap = MIN_GAP; steer(c, them, 'evade');
    expect(told()).toMatchObject({ trend: 'holding', problems: [] });
    c.helm!.gap = 1000; steer(c, them, 'maintain');
    expect(told()).toMatchObject({ trend: 'holding', problems: [] });
  });
  it('cuts two harpoons one after the other, and winds with half as much again', () => {
    const c = calm(fight('brigantine', { enemy: 'brigantine', enemyMounts: { 2: 'harpoon' } }));
    sails(c, 'player', 0); sails(c, 'enemy', 0); c.helm!.gap = 1200;
    Object.assign(c.enemy.crew[3], { room: 2, destination: 2 });
    for (const h of c.enemy.harpoons!) { h.charge = 1; expect(fireHarpoon(c, 'enemy', h.space).ok).toBe(true); }
    until(c, () => harpoonLines(c, 'enemy').length === 2, 3);
    expect(motion(c).net).toBe(-HARPOON.wind * (1 + HARPOON.extra));
    cutLine(c, 'player'); run(c, HARPOON.cut);
    expect(harpoonLines(c, 'enemy').length).toBe(1);
    run(c, HARPOON.cut + .1);
    expect(holds(c)).toEqual([]);
  });
  it('warns the captain and says what to do', () => {
    const { c } = caught('enemy', 0, 2), [threat] = playerThreats(c);
    expect(threat).toMatchObject({ kind: 'hook', room: planOf(c.player).rail, gun: planOf(c.enemy).rail, harpoon: { cut: null } });
    expect(threatText(threat)).toBe('⚠ An enemy harpoon holds us at your Harpoon. Cut the line from the helm, or break its mount.');
    expect(threatBadge(threat)).toBe('⚠ HARPOON');
    setHelm(c, 'disengage');
    expect(helmStatus(c, 'player')!.problems.map(p => p.text)).toEqual(['An enemy harpoon holds us: cut the line']);
    cutLine(c, 'player');
    expect(threatText(playerThreats(c)[0])).toContain('Cutting the line: 4s.');
    expect(playerThreats(caught('player').c)).toEqual([]);
  });
});

describe('Cut line while people are out on our own line', () => {
  /** An enemy iron in our side, and three of ours boarding: `phase` is what the first of them is doing. */
  const both = (phase: 'attachment' | 'crossing') => {
    const all = caught('enemy'), { c } = all, crew = c.player.crew.filter(p => p !== operator(c, 'player', planOf(c.player).helm!)).slice(0, 3);
    c.helm!.gap = 300; for (const p of crew) { Object.assign(p, { room: planOf(c.player).rail, destination: planOf(c.player).rail, travel: 0 }); queueBoard(c, p.id, planOf(c.enemy).helm!); }
    until(c, () => crew.some(p => p.transit?.phase === phase), 6);
    return { ...all, crew };
  };
  it('starts on the harpoon and leaves our party alone', () => {
    for (const phase of ['attachment', 'crossing'] as const) {
      const { c, h, crew } = both(phase), ours = JSON.stringify([c.boarding.hooks.player, crew]);
      expect(helmStatus(c, 'player')).toMatchObject({ canCut: true, cuts: 'theirs' });
      expect(cutLine(c, 'player')).toEqual({ ok: true });
      expect([h.cut, JSON.stringify([c.boarding.hooks.player, crew])]).toEqual([0, ours]);
      // Nothing left for a second tap to do, so it cannot call them off either.
      expect(helmStatus(c, 'player')).toMatchObject({ canCut: false, cuts: null, cutting: HARPOON.cut });
      expect(cutLine(c, 'player')).toEqual({ ok: false, reason: 'Already cutting the line' });
      until(c, () => h.line === null, HARPOON.cut + .1);
      until(c, () => crew.every(p => p.shipId === 'enemy'), 10);
    }
  });
  it('cuts our own line once nothing of theirs holds us, and says so beforehand', () => {
    const { c, h, crew } = both('attachment');
    c.boarding.hooks.player.line!.age = 0; h.line = null;
    expect(helmStatus(c, 'player')).toMatchObject({ canCut: true, cuts: 'ours' });
    setHelm(c, 'disengage'); expect(helmStatus(c, 'player')!.text).toContain('Our boarding line holds the ships together: cut it');
    expect(cutLine(c, 'player')).toEqual({ ok: true });
    expect([c.boarding.hooks.player.line, ...crew.map(p => p.transit)]).toEqual([undefined, null, null, null]);
    expect(said(c)).toContain('We cut our own line.');
  });
  it('cuts a raid’s hook at once, even with the harpoon half cut, and still leaves ours', () => {
    const { c, h, crew } = both('crossing'), raider = c.enemy.crew.at(-1)!, rail = planOf(c.enemy).rail;
    for (const p of c.enemy.crew) if (p !== raider && p !== c.enemy.crew[0]) p.health = 0;
    cutLine(c, 'player'); Object.assign(raider, { room: rail, destination: rail, travel: 0 }); queueBoard(c, raider.id, planOf(c.player).helm!);
    until(c, () => !!c.boarding.hooks.enemy.line, 3);
    const at = h.cut;
    expect(helmStatus(c, 'player')).toMatchObject({ canCut: true, cuts: 'theirs' });
    expect(cutLine(c, 'player')).toEqual({ ok: true });
    expect([c.boarding.hooks.enemy.line, h.cut, !!c.boarding.hooks.player.line, crew.some(p => p.transit?.turned)]).toEqual([undefined, at, true, false]);
  });
});
describe('Cut line after a change of hands', () => {
  /** Two at the wheel and an iron in our side. The one steering is sent off while the clock stands still. */
  const relieved = () => {
    const { c, h } = caught('enemy'), helm = planOf(c.player).helm!, first = operator(c, 'player', helm)!, next = c.player.crew.find(p => p !== first)!;
    Object.assign(next, { room: helm, destination: helm, travel: 0 }); step(c, .1);
    return { c, h, first, next, away: () => { c.paused = true; expect(moveCrewById(c, first.id, 'player', 1).ok).toBe(true); c.paused = false; } };
  };
  it('counts for whoever has the wheel now', () => {
    const { c, h, next, away } = relieved(); away();
    expect(cutLine(c, 'player')).toEqual({ ok: true });
    expect(c.helm!.wheel.player).toBe(next.id);
    run(c, 1); expect(h.cut).toBeCloseTo(1);
    run(c, HARPOON.cut - 1); expect(h.line).toBe(null);
  });
  it('does not show the last one’s work as going on, so it can be started again at once', () => {
    const { c, h, away } = relieved(); cutLine(c, 'player'); run(c, 2); away();
    expect(helmStatus(c, 'player')).toMatchObject({ canCut: true, cutting: null });
    expect(playerThreats(c)[0].harpoon).toEqual({ cut: null });
    expect(cutLine(c, 'player')).toEqual({ ok: true });
    expect(h.cut).toBe(0); run(c, 1); expect(h.cut).toBeCloseTo(1);
  });
});

describe('the Black Fin’s harpoon', () => {
  it('shoots when she wants to close from beyond boarding range, and only then', () => {
    const c = fight('brigantine', { rng: seeded(5) }), h = c.enemy.harpoons![0];
    c.player.power.cannons = c.enemy.power.cannons = 0; h.charge = 1;
    run(c, 4); expect(kinds(c)).not.toContain('harpoon');
    c.helm!.gap = 1000; h.charge = 1;
    until(c, () => !!h.shot, 5);
    expect(c.helm!.orders.enemy).toBe('close');
  });
  it('puts somebody else at it when its own hand is away or down, never a gunner', () => {
    const c = calm(fight('sloop', { enemy: 'frigate' })), rail = planOf(c.enemy).rail, hand = operator(c, 'enemy', rail)!;
    c.boarding.aiEnabled = true; c.boarding.hooks.enemy.cooldown = 1e6; hand.health = 0;
    until(c, () => !!operator(c, 'enemy', rail), 20);
    const relief = operator(c, 'enemy', rail)!;
    expect(planOf(c.enemy).stations.cannons).not.toContain(relief.post);
    hand.health = 100; until(c, () => relief.room === relief.post, 20);
    expect(operator(c, 'enemy', rail)).toBe(hand);
  });
  it('runs from our line by cutting it, and never stays on her own', () => {
    const { c, h } = caught('player', 0, 2); c.boarding.aiEnabled = true; c.enemy.hull = c.enemy.maxHull * .29;
    until(c, () => h.line === null, 8);
    expect(said(c)).toContain('The enemy cut our harpoon line.');
    const own = caught('enemy', 2, 0); own.c.boarding.aiEnabled = true; own.c.enemy.hull = own.c.enemy.maxHull * .29;
    until(own.c, () => own.h.line === null, 3);
  });
  it('makes the same choices from the same seed', () => {
    const play = () => { const c = fight('galleon', { enemyMounts: { 1: 'harpoon' } }); c.helm!.gap = 1250; run(c, 60); return snapshotBattle(c) ?? JSON.stringify(c.events); };
    expect(play()).toBe(play());
    expect(makeBlackFin('frigate', undefined, { 1: 'harpoon' }).harpoons!.map(h => h.space)).toEqual([1, 4]);
  });
});

describe('checkpoints', () => {
  it.each(SIDES)('keep a line that bit as far off as both ships could get, whoever shot it (%s)', side => {
    const c = calm(fight('galleon', { enemy: 'galleon' })), bay = c[side].harpoons![0].space, h = harpoonAt(c, side, bay)!;
    for (const s of SIDES) {
      const { banks, helm } = planOf(c[s]), hands = c[s].crew.filter(p => p.room !== helm && p.room !== bay);
      sails(c, s, 3); banks.forEach((bank, i) => { for (const p of hands.slice(2 * i, 2 * i + 2)) p.room = p.destination = bank; });
      expect(steer(c, s, 'disengage')).toEqual({ ok: true });
    }
    c.rng = seeded(3); c.helm!.gap = HARPOON.range; h.charge = 1;
    expect(fireHarpoon(c, side, bay)).toEqual({ ok: true });
    for (let i = 0; i < 20 && h.shot; i++) { step(c, .1); expect(restoreBattle(snapshotBattle(c))).toMatchObject({ status: 'ok' }); }
    expect(h.line).not.toBe(null);
    expect(c.helm!.gap).toBeGreaterThan(HARPOON.range + 130);
    const copy = restore(c); copy.paused = false; run(c, 10); run(copy, 10);
    expect(JSON.parse(snapshotBattle(copy)!)).toEqual(JSON.parse(snapshotBattle(c)!));
  });
  it('keep the fittings and refuse what cannot be', () => {
    const c = fight('galleon', { mounts: { 2: 'harpoon', 5: 'empty', 6: 'deckgun' } }); run(c, 5);
    expect(restore(c).player).toMatchObject({ mounts: { 2: 'harpoon', 5: 'empty', 6: 'deckgun' }, harpoons: [{ space: 2 }] });
    const spoil: [string, (v: any) => void][] = [
      ['a gun at the helm', v => { v.player.mounts = { 0: 'deckgun' }; }], ['a mortar', v => { v.player.mounts[2] = 'mortar'; }], ['guns that do not match', v => { v.player.mounts[5] = 'deckgun'; }],
      ['no harpoons', v => { delete v.player.harpoons; }], ['a harpoon too many', v => { v.player.harpoons.push({ ...v.player.harpoons[0], space: 6 }); }],
      ['a line loaded', v => { Object.assign(v.player.harpoons[0], { charge: 1, line: 1 }); }], ['two irons at once', v => { Object.assign(v.player.harpoons[0], { charge: 0, line: 1, shot: { left: .5, flight: 1 } }); }],
      ['an endless line', v => { Object.assign(v.player.harpoons[0], { charge: 0, line: 99 }); }], ['cutting nothing', v => { v.player.harpoons[0].cut = 1; }],
      ['a line across open water', v => { Object.assign(v.player.harpoons[0], { charge: 0, line: 1 }); v.helm.gap = 2000; }],
      ['a line further off than any iron bites', v => { Object.assign(v.player.harpoons[0], { charge: 0, line: 1 }); v.helm.gap = HARPOON.range + 136; }],
      ['an iron over open water', v => { Object.assign(v.player.harpoons[0], { charge: 0, shot: { left: .5, flight: .9 } }); v.helm.gap = 2000; }],
      ['an iron that never comes down', v => { Object.assign(v.player.harpoons[0], { charge: 0, shot: { left: 20, flight: 20 } }); }],
      ['an iron that lands before it is shot', v => { Object.assign(v.player.harpoons[0], { charge: 0, shot: { left: 2, flight: 1 } }); }],
    ];
    for (const [what, change] of spoil) { const v = JSON.parse(snapshotBattle(c)!); change(v); expect([what, restoreBattle(JSON.stringify(v)).status]).toEqual([what, 'invalid']); }
  });
});
