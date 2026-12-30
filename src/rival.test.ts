import { describe, expect, it } from 'vitest';
import { restoreBattle, snapshotBattle } from './battle-save';
import { BOARDING, moveCrewById, queueBoard } from './boarding';
import { createCombat, makeShip, postOf, seeded, step, systemOutput, type Combat } from './combat';
import { cuesSince } from './cues';
import { operator } from './duty';
import { jobOf } from './enemy-crew';
import { createFleetCombat, makeFleetShip, OPENING_GAP } from './fleet-battle';
import { makeExpandedShip } from './roster';
import { warnings } from './fleet/alerts';
import { incomingShots, sailTarget } from './gunnery';
import { BOARD_RANGE, FULL_SPEED, helmsman, helmStatus, inBoardingRange, motion, orderOf, sailCondition, setHelm, thrustOf } from './helm';
import { Camera } from './horizon/camera';
import { roomDistance } from './movement';
import { HULL_IDS, planOf, type HullId } from './plans';
import { CAPTAIN, emptyStations, herChoice, partySize, patience, planPower, raidersAway, raidersReady, rivalIntent, stationsOf, TACTICS, type Opening } from './rival';
import { playerThreats } from './threats';

const RIVALS = ['brigantine', 'frigate'] as const, OPENINGS = ['guns', 'board'] as const;
interface Setting { enemy?: HullId; opening?: Opening; seed?: number; enemyCrew?: number; gap?: number }
const fight = (hull: HullId, { enemy, opening, seed = 1, enemyCrew, gap = OPENING_GAP }: Setting = {}) => {
  const c = createFleetCombat(makeFleetShip(hull), { enemy, opening, enemyCrew, gap, rng: seeded(seed) }); c.paused = false; return c;
};
const run = (c: Combat, seconds: number, each: () => void = () => {}) => { for (let i = 0; i < Math.round(seconds * 10) && !c.result; i++) { each(); step(c, .1); } };
const until = (c: Combat, done: () => boolean, seconds = 120, each: () => void = () => {}) => { for (let i = 0; i < seconds * 10 && !done() && !c.result; i++) { each(); step(c, .1); } expect(done()).toBe(true); };
const state = (c: Combat) => JSON.stringify({ ...c, rng: c.rng.state!() });
const foe = (c: Combat, i: number) => c.enemy.crew.find(p => p.id === `enemy-${i}`)!;
const sailsOf = (c: Combat, side: 'player' | 'enemy') => planOf(c[side]).stations.sails;
const wreck = (c: Combat, side: 'player' | 'enemy') => { for (const id of sailsOf(c, side)) c[side].rooms[id].health = 0; };
const landings = (c: Combat) => cuesSince(c, 0).filter(q => q.kind === 'land').length;
const every = RIVALS.flatMap(enemy => HULL_IDS.flatMap(hull => OPENINGS.map(opening => [enemy, hull, opening] as const)));

describe.each(every)('a Black Fin %s against a %s, opening with %s (#80)', (enemy, hull, opening) => {
  it('mans real stations on her own plan and spends the same six points', () => {
    const c = fight(hull, { enemy, opening }), plan = planOf(c.enemy);
    expect(c.rival).toMatchObject({ tactic: opening, turns: 0 });
    expect(Object.values(c.enemy.power).reduce((a, b) => a + b)).toBe(6);
    const posted = [...stationsOf(c).values()];
    expect(posted.every(id => plan.spaces[id] !== undefined)).toBe(true);
    expect(posted.filter(id => id === plan.helm)).toHaveLength(1);
    c.player.power.cannons = 0;
    run(c, 15);
    // Every gun when she means to shoot; a party at the rail and one gun when she means to board.
    const crewed = plan.stations.cannons.filter(id => operator(c, 'enemy', id)).length;
    if (opening === 'guns') { expect(crewed).toBe(plan.stations.cannons.length); expect(raidersReady(c).length).toBeLessThan(2); }
    else { expect(crewed).toBeLessThan(plan.stations.cannons.length); expect(raidersReady(c)).toHaveLength(partySize(c)); }
  });
  it('makes the same decisions and draws wherever the captain looks', () => {
    const play = (look: boolean) => {
      const c = fight(hull, { enemy, opening, seed: 7 }), camera = new Camera([planOf(c.player).vessel!, planOf(c.enemy).vessel!], OPENING_GAP);
      camera.resize(844, 284);
      let i = 0;
      run(c, 90, () => {
        i++;
        if (i === 100) c.target = sailsOf(c, 'enemy')[0];
        if (i === 400) queueBoard(c, 'nell', planOf(c.enemy).helm!);
        if (!look) return;
        camera.setGap(c.helm!.gap);
        if (i % 9 === 0) camera.focus(i % 2 ? 1 : 0, i % 3, false); else if (i % 50 === 0) camera.sea(false); else { camera.pan(i % 40 - 20, 3); camera.step(i % 2 ? 1 : -1, false); }
        rivalIntent(c); emptyStations(c); playerThreats(c); helmStatus(c, 'enemy');
      });
      return state(c);
    };
    expect(play(true)).toBe(play(false));
  });
  it('sees the fight through without dithering, and always to an end', () => {
    const c = fight(hull, { enemy, opening });
    let orders = 0, last = c.helm!.orders.enemy, unsteered = 0, ticks = 0;
    const moves = new Map<string, number[]>(), was = new Map<string, string>();
    run(c, 900, () => {
      ticks++;
      if (c.helm!.orders.enemy !== last) { orders++; last = c.helm!.orders.enemy; }
      if (c.enemy.crew.some(p => p.health > 0 && p.shipId === 'enemy') && !helmsman(c, 'enemy')) unsteered++;
      for (const p of c.enemy.crew) {
        const job = p.job && `${p.job.kind}:${p.job.room}`;
        if (job && was.get(p.id) !== job) { if (was.has(p.id)) moves.set(p.id, [...moves.get(p.id) ?? [], c.elapsed]); was.set(p.id, job); }
      }
    });
    expect(c.result).not.toBe(null);
    // A plan is given its full patience, so she can only have changed it so often.
    expect(c.rival!.turns).toBeLessThanOrEqual(c.elapsed / CAPTAIN.patience);
    expect(orders).toBeLessThan(12);
    expect(unsteered / ticks).toBeLessThan(.25);
    // Nobody is given a third job within the ten seconds it takes to walk to the first.
    for (const times of moves.values()) for (let i = 3; i < times.length; i++) expect(times[i] - times[i - 3]).toBeGreaterThan(4);
  });
  it.each(['hers', 'ours', 'both'] as const)('comes to an end with no way to move %s', whose => {
    for (const armed of [true, false]) {
      const c = fight(hull, { enemy, opening, seed: 3 });
      if (!armed) c.player.power = { ...c.player.power, cannons: 0 };
      // Kept down for good, so no repair gets anybody out of it.
      run(c, 1200, () => { if (whose !== 'ours') wreck(c, 'enemy'); if (whose !== 'hers') wreck(c, 'player'); });
      expect(c.result, `armed ${armed}`).not.toBe(null);
    }
  });
});

describe('what the opening shows', () => {
  it.each(RIVALS)('a raid: she closes, her people gather, and only then a hook (%s)', enemy => {
    const c = fight('brigantine', { enemy, opening: 'board' }), seen: string[] = [];
    let hooked = Infinity, closing = 0, mustered = Infinity;
    // Before the clock has even run.
    expect(rivalIntent(c)).toMatchObject({ tactic: 'board', state: 'moving', title: 'Closing to board' });
    expect(motion(c).net).toBeLessThan(0);
    until(c, () => landings(c) > 0, 90, () => {
      const now = rivalIntent(c)!;
      if (seen.at(-1) !== now.title) seen.push(now.title);
      if (now.title === 'Closing to board') closing = c.elapsed;
      if (raidersReady(c).length > 1) mustered = Math.min(mustered, c.elapsed);
      if (c.enemy.crew.some(p => p.transit?.phase === 'attachment')) hooked = Math.min(hooked, c.elapsed);
    });
    expect(seen).toEqual(['Closing to board', 'Ready to board', 'Boarding you']);
    expect(closing).toBeGreaterThan(20);
    expect(mustered).toBeLessThan(hooked - 15);
  });
  it.each(RIVALS)('a stand-off: she keeps out of reach and every shot is called (%s)', enemy => {
    const c = fight('brigantine', { enemy, opening: 'guns' }), called = new Map<number, number>();
    c.player.power.cannons = 0;
    let shots = 0;
    run(c, 90, () => {
      for (const g of c.enemy.guns!) if (g.aim !== null && !called.has(g.space)) called.set(g.space, c.elapsed);
      for (const s of c.shots!) if (s.side === 'enemy' && s.left === s.flight) { shots++; expect(c.elapsed - called.get(s.gun)!).toBeGreaterThanOrEqual(3.8); called.delete(s.gun); }
      expect(rivalIntent(c)!.title).toBe('Standing off to fire');
    });
    expect(shots).toBeGreaterThan(4);
    expect(c.helm!.gap).toBeGreaterThan(BOARD_RANGE);
    expect(landings(c)).toBe(0);
  });
  it('a raid and a broadside at once each keep their warning', () => {
    let both = 0;
    for (const enemy of RIVALS) for (let seed = 1; seed <= 4; seed++) {
      const c = fight('brigantine', { enemy, opening: 'board', seed });
      run(c, 80, () => {
        const all = playerThreats(c), raid = all.some(t => t.kind === 'hook' || t.kind === 'crossing'), shot = all.some(t => t.kind === 'aimed' && !t.held);
        if (!raid || !shot) return;
        both++;
        const shown = warnings(all);
        expect(shown[0].kind).not.toBe('aimed'); expect(shown[1].kind).toBe('aimed');
      });
    }
    expect(both).toBeGreaterThan(20);
  });
  it('warns of both without a lookout; one only adds which of her stations stand empty', () => {
    const c = fight('brigantine', { opening: 'board' });
    until(c, () => playerThreats(c).some(t => t.kind === 'hook'));
    foe(c, 1).room = foe(c, 1).destination = 0;
    const threats = playerThreats(c), up = rivalIntent(c)!;
    expect(up.empty.length).toBeGreaterThan(0);
    for (const id of sailsOf(c, 'player')) for (const p of c.player.crew) if (p.room === id) moveCrewById(c, p.id, 'player', planOf(c.player).sickBay);
    expect(rivalIntent(c)).toMatchObject({ empty: [], title: up.title, detail: up.detail });
    expect(playerThreats(c)).toEqual(threats);
  });
});

describe('ways to stop a raid', () => {
  const raid = (hull: HullId = 'brigantine') => fight(hull, { opening: 'board' });
  it('hold range with sails to match hers: she never gets a hook across and falls back on her guns', () => {
    const c = raid(); c.player.power = { cannons: 2, ward: 1, sails: 2, pumps: 1 };
    expect(rivalIntent(c)).toMatchObject({ state: 'stopped', detail: 'You are holding her off' });
    until(c, () => c.rival!.tactic === 'guns', patience({ ...c.rival!, turns: 0 }) + 3);
    expect(landings(c)).toBe(0);
    expect(c.enemy.power).toEqual(planPower(c.enemy, 'guns'));
    expect(c.events.join(' ')).toContain('stands off to use her guns');
  });
  it('shoot her sails: she slows by exactly what the canvas has lost', () => {
    const slow = raid(), sound = raid();
    for (const c of [slow, sound]) c.player.power.cannons = 0;
    slow.enemy.rooms[sailTarget(slow)!].health = 50;
    expect(thrustOf(slow, 'enemy')).toBeCloseTo(FULL_SPEED * 2 / 3 * .75);
    run(slow, 10); run(sound, 10);
    expect(OPENING_GAP - sound.helm!.gap).toBeGreaterThan((OPENING_GAP - slow.helm!.gap) * 1.8);
    wreck(slow, 'enemy'); const { gap } = slow.helm!;
    run(slow, 3);
    expect(slow.helm!.gap).toBe(gap);
    expect(rivalIntent(slow)).toMatchObject({ state: 'stopped', title: 'Wants to board', detail: 'Her sails are down' });
  });
  it('leave nobody steering: she drifts until somebody walks to the wheel', () => {
    const c = raid(), { helm } = planOf(c.enemy); c.player.power.cannons = 0;
    run(c, 5); foe(c, 0).health = 0; step(c, .1);
    expect(rivalIntent(c)).toMatchObject({ state: 'stopped', detail: 'Nobody steering' });
    const { gap } = c.helm!; run(c, 1);
    expect(c.helm!.gap).toBe(gap);
    until(c, () => !!helmsman(c, 'enemy'), 15);
    const relief = helmsman(c, 'enemy')!;
    expect(relief.room).toBe(helm);
    until(c, () => motion(c).net < 0, 3);
    run(c, 10); expect(helmsman(c, 'enemy')).toBe(relief);
  });
  it('set her wheel alight: the helmsman has to see to it first', () => {
    const c = raid(); c.player.power.cannons = 0; run(c, 5);
    c.enemy.rooms[planOf(c.enemy).helm!].fire = .5; const { gap } = c.helm!;
    run(c, 1.5);
    expect(helmsman(c, 'enemy')).toBe(null); expect(c.helm!.gap).toBe(gap);
    until(c, () => !!helmsman(c, 'enemy'), 10);
    expect(orderOf(c, 'enemy')).toBe('close');
  });
  it('break her rail: it is mended before anyone goes over it', () => {
    const c = raid(), { rail } = planOf(c.enemy); c.player.power.cannons = 0;
    until(c, () => c.helm!.gap < BOARD_RANGE + 60);
    c.enemy.rooms[rail].health = 20;
    until(c, () => inBoardingRange(c));
    let mended = 0;
    until(c, () => c.enemy.crew.some(p => p.transit), 60, () => { mended = c.enemy.rooms[rail].health; });
    expect(mended).toBeGreaterThanOrEqual(90);
  });
  it('meet them at the rail: two hands there beat a raider before the next can help', () => {
    const c = raid(), { rail } = planOf(c.player); c.player.power.cannons = 0;
    until(c, () => playerThreats(c).some(t => t.kind === 'hook'));
    for (const id of ['nell', 'rook', 'vesper']) moveCrewById(c, id, 'player', rail);
    until(c, () => raidersAway(c).length > 0); const [first] = raidersAway(c);
    until(c, () => first.health === 0 || first.shipId === 'enemy', 25);
    expect(c.boarding.capture.player.some(x => x.captured)).toBe(false);
  });
  it('left alone it does take a gun: the threat is real', () => {
    const c = raid(); c.player.power.cannons = 0;
    until(c, () => planOf(c.player).stations.cannons.some(id => c.boarding.capture.player[id].captured), 150);
  });
});

describe('ways to answer a stand-off', () => {
  const standOff = (hull: HullId = 'brigantine') => fight(hull, { opening: 'guns' });
  it('evade: her shots miss twice as often', () => {
    const c = standOff(), dodge = () => systemOutput(c, c.player, 'sails').amount, plain = dodge();
    expect(setHelm(c, 'evade').ok).toBe(true);
    expect(dodge()).toBeCloseTo(plain * 2);
  });
  it.each(HULL_IDS)('run her down: she gives way, is caught, and can be boarded (%s)', hull => {
    const c = standOff(hull); c.player.power = { ...c.player.power, sails: 3, cannons: 0, ward: 0, pumps: 0 };
    // Her fire is kept off our canvas here; this is about the chase.
    const sound = () => { for (const r of c.player.rooms) Object.assign(r, { health: 100, fire: 0, breach: 0, water: 0 }); };
    setHelm(c, 'close');
    until(c, () => c.helm!.orders.enemy === 'disengage', 30, sound);
    expect(rivalIntent(c)).toMatchObject({ title: 'Wants more room' });
    until(c, () => inBoardingRange(c), 40, sound);
    queueBoard(c, 'nell', planOf(c.enemy).rail);
    until(c, () => c.player.crew.some(p => p.shipId === 'enemy'), 15, sound);
    // Pinned with no room to shoot from, she turns on us if she has the hands.
    until(c, () => c.rival!.tactic === 'board' || c.player.crew.every(p => p.shipId === 'player'), 90, sound);
  });
  it('break a gun: whoever worked it mends it, and it is silent until then', () => {
    const c = standOff(), gun = c.enemy.guns!.find(g => operator(c, 'enemy', g.space))!; c.player.power.cannons = 0;
    run(c, 10); c.enemy.rooms[gun.space].health = 30; const { charge } = gun;
    run(c, 5);
    expect(gun.charge).toBe(charge); expect(operator(c, 'enemy', gun.space)).toBe(null);
    until(c, () => !!operator(c, 'enemy', gun.space), 40);
    expect(c.enemy.rooms[gun.space].health).toBeGreaterThanOrEqual(50);
  });
});

describe('the usual fight, a Brigantine against her Frigate', () => {
  /** What a captain does with their hands: two to each boarder, somebody to every fire, leak and broken station, and back. */
  const tend = (c: Combat) => {
    const plan = planOf(c.player), free = c.player.crew.filter(p => p.health > 25 && p.shipId === 'player' && !p.transit), sent = new Map<typeof free[number], number>();
    const send = (room: number, count: number, wheel = false) => free.filter(p => !sent.has(p) && (wheel || postOf(p) !== plan.helm))
      .sort((a, b) => roomDistance(a.room, room, plan) - roomDistance(b.room, room, plan)).slice(0, count).forEach(p => sent.set(p, room));
    for (const p of c.enemy.crew) if (p.health > 0) {
      if (p.shipId === 'player') send(p.destination, 2, true); else if (p.transit?.phase === 'attachment' || p.transit?.phase === 'crossing') send(plan.rail, 2, true);
    }
    c.player.rooms.forEach((r, id) => { if (r.fire > .15 || r.breach > .15 || (r.health < 45 && plan.machinery.has(id))) send(id, 1); });
    for (const p of free) { const room = sent.get(p) ?? postOf(p); if (p.destination !== room) moveCrewById(c, p.id, 'player', room); }
  };
  it.each(OPENINGS)('is lost by sitting still, and usually won by closing on her guns and tending the ship (%s)', opening => {
    const results = (answer: boolean) => [1, 2, 3, 4, 5, 6, 7, 8].map(seed => {
      const c = fight('brigantine', { opening, seed });
      if (answer) c.player.power = { cannons: 3, ward: 1, sails: 2, pumps: 0 };
      let i = 0;
      run(c, 900, () => {
        if (!answer) return;
        setHelm(c, 'close');
        if (i % 50 === 0) c.target = [...planOf(c.enemy).stations.cannons].sort((a, b) => c.enemy.rooms[b].health - c.enemy.rooms[a].health)[0];
        if (i++ % 10 === 0) tend(c);
      });
      return c.result;
    });
    expect(results(false)).not.toContain('win');
    const played = results(true);
    // The dice still count for something, so this asks for most of them rather than all.
    expect(played.filter(r => r === 'win').length, String(played)).toBeGreaterThanOrEqual(5);
    expect(played.filter(r => r === 'lose').length, String(played)).toBeLessThanOrEqual(2);
  });
});

describe('repairs and empty posts', () => {
  it('whoever leaves a gun to mend something leaves it empty, and comes back to it', () => {
    const c = fight('frigate', { enemy: 'brigantine', opening: 'guns' }), plan = planOf(c.enemy); c.player.power.cannons = 0;
    run(c, 12);
    const pumps = plan.stations.pumps[0], gun = plan.stations.cannons.find(id => plan.spaces[id].kind === 'cannons')!, gunner = operator(c, 'enemy', gun)!;
    c.enemy.rooms[pumps].health = 40;
    until(c, () => jobOf(gunner)?.kind === 'repair', 3);
    until(c, () => gunner.room === pumps && gunner.travel === 0, 6);
    let away = 0;
    until(c, () => jobOf(gunner)?.kind === 'post', 40, () => { away++; expect(operator(c, 'enemy', gun)).toBe(null); expect(emptyStations(c)).toContain(gun); expect(gunner.destination).toBe(pumps); });
    expect(away).toBeGreaterThan(100);
    expect(c.enemy.rooms[pumps].health).toBeGreaterThanOrEqual(90);
    until(c, () => operator(c, 'enemy', gun) === gunner, 6);
  });
  it('mends what the plan needs first, and never sends everyone', () => {
    for (const [opening, first] of [['board', 'sails'], ['guns', 'cannons']] as const) {
      const c = fight('frigate', { enemy: 'brigantine', opening }), plan = planOf(c.enemy); c.player.power.cannons = 0;
      for (const id of plan.machinery) if (id !== plan.helm) c.enemy.rooms[id].health = 20;
      run(c, 2.1);
      const mending = c.enemy.crew.filter(p => p.job?.kind === 'repair').map(p => p.job!.room);
      expect(mending).toHaveLength(2);
      expect(mending.sort()).toEqual([...plan.stations[first]].sort());
      expect(helmsman(c, 'enemy')).not.toBe(null);
    }
  });
  it('puts sails to rights by hand, and moves off again only as they mend', () => {
    const c = fight('brigantine', { enemy: 'frigate', opening: 'board' }); c.player.power.cannons = 0; run(c, 4);
    for (const id of sailsOf(c, 'enemy')) c.enemy.rooms[id].health = 10;
    let last = sailCondition(c, 'enemy'); const { gap } = c.helm!;
    until(c, () => sailCondition(c, 'enemy') > .85, 60, () => { const now = sailCondition(c, 'enemy'); expect(now - last).toBeLessThan(.0031 * sailsOf(c, 'enemy').length + 1e-9); last = now; });
    expect(c.helm!.gap).toBeLessThan(gap);
    expect(thrustOf(c, 'enemy')).toBeLessThanOrEqual(FULL_SPEED * 2 / 3);
  });
  it('draws a defender for each boarder, off their stations, and meets a line at the rail', () => {
    const c = fight('frigate', { enemy: 'frigate', opening: 'guns', gap: 500 }), { rail } = planOf(c.enemy); c.player.power.cannons = c.enemy.power.cannons = 0;
    // Everyone she might send is busy somewhere else than the rail.
    queueBoard(c, 'nell', rail);
    until(c, () => c.player.crew.some(p => p.transit?.phase === 'attachment'));
    until(c, () => c.enemy.crew.some(p => p.job?.kind === 'repel' && p.job.room === rail), 4);
    const cargo = planOf(c.enemy).haven;
    for (const id of ['rook', 'vesper']) { const p = c.player.crew.find(q => q.id === id)!; Object.assign(p, { shipId: 'enemy', room: cargo, destination: cargo, travel: 0 }); }
    until(c, () => c.enemy.crew.filter(p => p.job?.kind === 'repel' && p.job.room === cargo).length === 2, 4);
    expect(helmsman(c, 'enemy')).not.toBe(null);
  });
});

describe('choosing and changing her mind', () => {
  it('boards a smaller company she can catch and shoots at the rest', () => {
    const choice = (hull: HullId, enemy?: HullId) => herChoice(fight(hull, { enemy }));
    // The four usual pairings, each the same every time.
    expect(HULL_IDS.map(hull => fight(hull).rival!.tactic)).toEqual(['guns', 'board', 'guns', 'guns']);
    // The Kestrel is too fast to catch until her sail is hurt.
    const kestrel = fight('sloop'); expect(herChoice(kestrel)).toBe('guns');
    kestrel.player.rooms[sailsOf(kestrel, 'player')[0]].health = 50; expect(herChoice(kestrel)).toBe('board');
    expect(choice('galleon', 'brigantine')).toBe('guns');
  });
  it('cannot raid with a crew of two, so the old pair of defenders only shoots', () => {
    const c = fight('brigantine', { enemyCrew: 2, enemy: 'brigantine' });
    expect(partySize(c)).toBe(0); expect(c.rival!.tactic).toBe('guns');
    const forced = fight('brigantine', { enemyCrew: 2, enemy: 'brigantine', opening: 'board' });
    run(forced, 400);
    expect(landings(forced)).toBe(0); expect(forced.result).not.toBe(null);
  });
  it('gives up a chase that is not closing, and holds out longer each time', () => {
    expect([0, 1, 2].map(turns => patience({ ...fight('sloop').rival!, turns }))).toEqual([24, 36, 48]);
    const c = fight('sloop', { opening: 'board' }); c.player.power.cannons = c.enemy.power.cannons = 0;
    until(c, () => c.rival!.turns === 1, 40);
    expect(c.elapsed).toBeGreaterThanOrEqual(CAPTAIN.patience);
    expect(c.rival!.tactic).toBe('guns');
  });
  it('runs when nearly sunk, and turns to fight if she cannot get clear', () => {
    const c = fight('brigantine', { opening: 'guns' }); c.player.power = { cannons: 0, ward: 3, sails: 3, pumps: 0 };
    c.enemy.hull = c.enemy.maxHull * .25; run(c, 2.1);
    expect(c.rival!.tactic).toBe('run'); expect(c.enemy.power.sails).toBe(3);
    until(c, () => c.rival!.atBay, 90);
    expect(c.rival!.tactic).toBe('guns'); expect(c.events.join(' ')).toContain('turns to fight');
    // Our sails go: she takes her chance and gets away.
    until(c, () => c.result === 'escaped', 200, () => wreck(c, 'player'));
    expect(c.helm!.escaped).toBe('enemy');
  });
  it('orders that change at a limit do not flicker across it', () => {
    const c = fight('brigantine', { opening: 'guns' }); c.boarding.aiEnabled = true; c.player.power.cannons = c.enemy.power.cannons = 0;
    let changes = 0, last = c.helm!.orders.enemy;
    run(c, 60, () => { c.helm!.gap = CAPTAIN.near + 30 * Math.sin(c.elapsed * 2); if (c.helm!.orders.enemy !== last) { changes++; last = c.helm!.orders.enemy; } });
    expect(changes).toBeLessThanOrEqual(1);
  });
});

describe('aiming at her sails', () => {
  it.each(RIVALS)('names real sail stations in turn, soundest first (%s)', enemy => {
    const c = fight('brigantine', { enemy }), sails = sailsOf(c, 'enemy'), first = sailTarget(c)!;
    expect(sails).toContain(first); expect(planOf(c.enemy).spaces[first].kind).toBe('rigging');
    const second = sailTarget(c, first)!; expect(second).not.toBe(first); expect(sailTarget(c, second)).toBe(first);
    c.enemy.rooms[first].health = 40; expect(sailTarget(c)).toBe(second);
    c.enemy.rooms[second].health = 0; expect(sailTarget(c, second)).toBe(first);
    wreck(c, 'enemy'); expect(sailTarget(c)).toBe(null);
  });
  it('charges one hit once: the ward stops it, and what gets through costs hull and canvas together', () => {
    const c = fight('frigate', { enemy: 'brigantine', opening: 'guns' }); c.target = sailTarget(c)!; c.enemy.power = { ...c.enemy.power, sails: 0, ward: 0, cannons: 0 };
    c.enemy.ward = 100; until(c, () => cuesSince(c, 0).some(q => q.kind === 'ward-hit' && q.ship === 'enemy'));
    expect(sailCondition(c, 'enemy')).toBe(1);
    c.enemy.ward = 0; const hull = c.enemy.hull; until(c, () => c.enemy.hull < hull - 5);
    expect(hull - c.enemy.hull).toBeCloseTo(10, 0);
    expect(c.enemy.rooms[c.target].health).toBeCloseTo(80, 0);
  });
});

describe('saves and the voyage', () => {
  it('keeps her plan through a checkpoint, in each of them', () => {
    for (const tactic of TACTICS) {
      const c = fight('brigantine', { opening: tactic === 'run' ? 'guns' : tactic }); if (tactic === 'run') c.enemy.hull = 40;
      run(c, 30); expect(c.rival!.tactic).toBe(tactic);
      const raw = snapshotBattle(c)!, loaded = restoreBattle(raw);
      if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
      expect(loaded.combat.rival).toEqual(c.rival);
      loaded.combat.paused = false; c.effects = []; run(c, 30); run(loaded.combat, 30);
      expect(JSON.parse(state(loaded.combat))).toEqual(JSON.parse(state(c)));
    }
  });
  it('loads a battle saved before she had a plan, and carries on with what she was doing', () => {
    const old = (change: (c: Combat) => void, opening: Opening = 'guns') => {
      const c = fight('brigantine', { opening, gap: 540 }); change(c);
      const v = JSON.parse(snapshotBattle(c)!); expect(v.version).toBe(2); delete v.rival; v.enemy.power = { cannons: 2, ward: 2, sails: 1, pumps: 1 };
      const loaded = restoreBattle(JSON.stringify(v));
      if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
      expect(loaded.combat.player).toEqual(JSON.parse(JSON.stringify(c.player)));
      loaded.combat.paused = false;
      return loaded.combat;
    };
    expect(old(() => {}).rival!.tactic).toBe('board');
    expect(old(c => { c.enemy.hull = 30; }).rival!.tactic).toBe('run');
    const raiding = old(c => run(c, 7), 'board'); expect(raidersAway(raiding).length + raiding.enemy.crew.filter(p => p.transit).length).toBeGreaterThan(0); expect(raiding.rival!.tactic).toBe('board');
    run(raiding, 900); expect(raiding.result).not.toBe(null);
  });
  it.each<[string, (r: any) => void]>([
    ['an unknown plan', r => { r.tactic = 'ram'; }], ['a plan from the future', r => { r.since = 1e5; }], ['progress not yet made', r => { r.mark.at = 1e5; }],
    ['a gap off the chart', r => { r.mark.gap = 9000; }], ['half a change of mind', r => { r.turns = .5; }], ['no record of progress', r => { delete r.mark; }],
  ])('refuses %s', (_, spoil) => {
    const c = fight('brigantine'); run(c, 5); const v = JSON.parse(snapshotBattle(c)!);
    expect(restoreBattle(JSON.stringify(v)).status).toBe('ok');
    spoil(v.rival); expect(restoreBattle(JSON.stringify(v)).status).toBe('invalid');
  });
  it('gives the voyage opponent no captain, no plan and nothing to read', () => {
    const c = createCombat(makeShip(), false, seeded(4)); c.paused = false;
    for (let i = 0; i < 2000 && !c.result; i++) step(c, .1);
    expect(c.rival).toBeUndefined(); expect(rivalIntent(c)).toBe(null);
    expect(c.enemy.power).toEqual({ cannons: 2, ward: 1, sails: 0, pumps: 1 });
    expect(BOARDING.defenders).toBe(2);
  });
  it('says nothing once it is over', () => { const c = fight('galleon'); run(c, 900); expect(c.result).not.toBe(null); expect(rivalIntent(c)).toBe(null); expect(incomingShots(c)).toEqual([]); });
});

describe('the voyage opponent keeps its own aim (#80 review)', () => {
  it('never lays a gun on a deck station, in the ordinary or the working-decks voyage', () => {
    for (const ship of [makeShip(), makeExpandedShip()]) {
      const c = createCombat(ship, false, seeded(9));
      c.paused = false;
      const seen = new Set<number>();
      for (let i = 0; i < 3000 && !c.result; i++) {
        step(c, 1);
        for (const g of c.enemy.guns ?? []) if (g.aim !== null) seen.add(g.aim);
      }
      for (const room of seen) expect(room).toBeLessThan(c.player.rooms.length);
    }
  });
});
