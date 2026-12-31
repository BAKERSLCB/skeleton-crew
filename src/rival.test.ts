import { PROFILES } from './profiles';
import { describe, expect, it } from 'vitest';
import { BATTLE_VERSION, restoreBattle, snapshotBattle } from './battle-save';
import { BOARDING, moveCrewById, queueBoard } from './boarding';
import { createCombat, makeShip, postOf, seeded, step, systemOutput, type Combat } from './combat';
import { cuesSince } from './cues';
import { operator } from './duty';
import { jobOf } from './enemy-crew';
import older from './fixtures/battle-v2.json';
import { createFleetCombat, makeFleetShip, OPENING_GAP } from './fleet-battle';
import { makeExpandedShip } from './roster';
import { warnings } from './fleet/alerts';
import { incomingShots } from './gunnery';
import { BOARD_RANGE, cutLine, FULL_SPEED, helmsman, helmStatus, inBoardingRange, motion, orderOf, sailCondition, setHelm, thrustOf } from './helm';
import { Camera } from './horizon/camera';
import { roomDistance } from './movement';
import { HULL_IDS, planOf, type HullId } from './plans';
import { captain, CAPTAIN, emptyStations, herChoice, partySize, patience, planPower, raidersAway, raidersReady, raidParty, rivalIntent, rivalNews, stationsOf, TACTICS, type Opening } from './rival';
import { harpoonLines, HARPOON } from './harpoon';
import { CANVAS } from './canvas';
import { sailTarget, sailTargets } from './sails';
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
/** Cuts whatever she has put across, as soon as somebody can. */
const cutHers = (c: Combat) => { if (helmStatus(c, 'player')!.cuts === 'theirs') cutLine(c, 'player'); };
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
    let hooked = Infinity, closing = 0, mustered = Infinity, bitten = 0;
    // Before the clock has even run.
    expect(rivalIntent(c)).toMatchObject({ tactic: 'board', state: 'moving', title: 'Closing to board' });
    expect(motion(c).net).toBeLessThan(0);
    until(c, () => landings(c) > 0, 90, () => {
      const now = rivalIntent(c)!;
      if (seen.at(-1) !== now.title) seen.push(now.title);
      if (now.title === 'Closing to board') closing = c.elapsed;
      if (harpoonLines(c, 'enemy').length) bitten ||= c.helm!.gap;
      if (raidersReady(c).length > 1) mustered = Math.min(mustered, c.elapsed);
      if (c.enemy.crew.some(p => p.transit?.phase === 'attachment')) hooked = Math.min(hooked, c.elapsed);
    });
    // The raiders load the harpoon at her rail while they wait, and it shortens the way (#75).
    expect(seen).toEqual(['Closing to board', 'Winding you in', 'Ready to board', 'Boarding you']);
    expect(closing).toBeGreaterThan(HARPOON.reload); expect(bitten).toBeGreaterThan(BOARD_RANGE);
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
    // Who is on their way to brace a room is another matter.
    const calls = () => playerThreats(c).map(({ bracer: _, runner: __, ...t }) => t), threats = calls(), up = rivalIntent(c)!;
    expect(up.empty.length).toBeGreaterThan(0);
    for (const id of sailsOf(c, 'player')) for (const p of c.player.crew) if (p.room === id) moveCrewById(c, p.id, 'player', planOf(c.player).sickBay);
    expect(rivalIntent(c)).toMatchObject({ empty: [], title: up.title, detail: up.detail });
    expect(calls()).toEqual(threats);
  });
});

describe('what the card says when the plan is held up', () => {
  const ready = () => { const c = fight('brigantine', { enemy: 'frigate', opening: 'board', gap: 500 }); c.boarding.hooks.enemy.cooldown = 30; until(c, () => raidersReady(c).length > 0, 25); return c; };
  /** Too few of her company fit to raid, and those at the rail still are. */
  const spend = (c: Combat) => { const rail = raidersReady(c); c.enemy.crew.filter(p => !rail.includes(p)).slice(0, Math.ceil(c.enemy.crew.length * .4)).forEach(p => { p.health = 40; }); expect(partySize(c)).toBe(0); expect(raidersReady(c).length).toBeGreaterThan(0); };
  const lodge = (c: Combat, side: 'player' | 'enemy', room: number) => { const p = side === 'enemy' ? c.player.crew[1] : foe(c, 1); Object.assign(p, { shipId: side, room, destination: room, travel: 0, transit: null }); delete p.route; delete p.job; return p; };
  it('is never ready to board with nobody she can send', () => {
    for (const cooldown of [0, 9]) {
      const spent = ready(); expect(rivalIntent(spent)).toMatchObject({ state: 'ready', title: 'Ready to board' });
      spend(spent); spent.boarding.hooks.enemy.cooldown = cooldown; expect(raidParty(spent)).toEqual([]);
      expect(rivalIntent(spent)).toMatchObject({ state: 'stopped', title: 'Wants to board', detail: 'No hands to send' });
      const invaded = ready(); lodge(invaded, 'enemy', planOf(invaded.enemy).stations.sails[0]); invaded.boarding.hooks.enemy.cooldown = cooldown; expect(raidParty(invaded)).toEqual([]);
      expect(rivalIntent(invaded)).toMatchObject({ state: 'stopped', title: 'Wants to board', detail: 'Fighting your crew' });
    }
  });
  it('turns green in a stand-off too, with nobody steering or her sails down', () => {
    const c = fight('brigantine', { opening: 'guns' }); run(c, 1); c.shots = []; for (const g of c.enemy.guns!) Object.assign(g, { charge: 0, aim: null }); expect(rivalIntent(c)).toMatchObject({ state: 'ready', title: 'Standing off to fire' });
    const adrift = structuredClone({ ...c, rng: null }) as unknown as Combat; wreck(c, 'enemy'); expect(rivalIntent(c)).toMatchObject({ state: 'stopped', detail: 'Her sails are down' });
    helmsman(adrift, 'enemy')!.health = 0; expect(rivalIntent(adrift)).toMatchObject({ state: 'stopped', detail: 'Nobody steering' });
  });
  it.each(TACTICS)('says so when nobody aboard her is left standing (%s)', tactic => {
    const c = fight('brigantine'); c.rival!.tactic = tactic; for (const p of c.enemy.crew) p.health = 0;
    expect(rivalIntent(c)).toMatchObject({ state: 'stopped', title: 'Nobody left to fight', advice: expect.stringMatching(/Sink her/) });
  });
  it('cannot call a new broadside after the last defender has fallen', () => {
    const c = fight('brigantine', { opening: 'board', gap: 500 });
    c.enemy.crew.forEach(p => p.health = 0);
    c.elapsed = patience(c.rival!) + 1;
    captain(c);
    expect(c.rival!.turns).toBe(0);
    expect(rivalIntent(c)!.detail).toBe('Sink her');
  });
  it('tells us to drive raiders out while they hold our ship, and does not call that standing off', () => {
    const c = fight('brigantine', { opening: 'guns' }); expect(rivalNews(c)).toBe('The Black Fin stands off to fire'); expect(rivalIntent(c)!.advice).toMatch(/Evade or brace/);
    lodge(c, 'player', planOf(c.player).stations.cannons[0]);
    expect(rivalIntent(c)).toMatchObject({ title: 'Holding your ship', advice: expect.stringMatching(/two of yours/) }); expect(rivalNews(c)).toBe('The Black Fin holds on and fires');
    c.rival!.tactic = 'board'; expect(rivalIntent(c)).toMatchObject({ title: 'Boarding you', advice: expect.stringMatching(/two of yours/) });
    // On the way over there is still a line to cut and a rail to hold.
    const raid = fight('brigantine', { opening: 'board', gap: 500 }); until(raid, () => raidersAway(raid).length > 0); expect(raidersAway(raid)[0].transit!.phase).toBe('crossing'); expect(rivalIntent(raid)!.advice).toMatch(/cut her lines/);
  });
  it('logs a change of plan as holding on when her people are still aboard us', () => {
    const c = fight('brigantine', { opening: 'board', gap: 500 }); c.player.crew.forEach(p => { p.health = 0; }); c.player.crew[0].health = 100; c.player.crew[0].shipId = 'player';
    const { rail } = planOf(c.player), raider = lodge(c, 'player', rail); c.boarding.capture.player[rail].captured = true; c.boarding.hooks.enemy.cooldown = 0; c.rival!.mark = { at: -100, gap: c.helm!.gap };
    captain(c); expect(raider.shipId).toBe('player'); expect(c.rival!.tactic).toBe('guns'); expect(c.events.at(-1)).toBe('The Black Fin sends no more people over and uses her guns.');
  });
});

describe('ways to stop a raid', () => {
  const raid = (hull: HullId = 'brigantine') => fight(hull, { opening: 'board' });
  it('hold range with more sail than hers: she never gets a hook across and falls back on her guns', () => {
    const c = raid(); c.player.power = { cannons: 1, ward: 1, sails: 3, pumps: 1 };
    expect(rivalIntent(c)).toMatchObject({ state: 'stopped', detail: 'You hold her off' });
    until(c, () => c.rival!.tactic === 'guns', patience({ ...c.rival!, turns: 0 }) + 3);
    expect(landings(c)).toBe(0);
    expect(c.enemy.power).toEqual(planPower(c.enemy, 'guns'));
    expect(c.events.join(' ')).toContain('stands off to use her guns');
  });
  it('cut her harpoon: with sails to match hers, that keeps her off for minutes instead of one', () => {
    const boarded = (cut: boolean) => {
      const c = fight('brigantine', { opening: 'board', seed: 2 }); c.player.power = { cannons: 0, ward: 1, sails: 2, pumps: 3 };
      expect(rivalIntent(c)).toMatchObject({ state: 'stopped', detail: 'You hold her off' });
      let bitten = false;
      run(c, 150, () => {
        if (landings(c)) return;
        if (harpoonLines(c, 'enemy').length) { bitten = true; if (!inBoardingRange(c)) expect(rivalIntent(c)).toMatchObject({ state: 'acting', title: 'Winding you in' }); }
        if (cut) cutHers(c);
      });
      expect(bitten).toBe(true);
      return landings(c) > 0;
    };
    expect([boarded(true), boarded(false)]).toEqual([false, true]);
  });
  it('shoot her sails: she slows by exactly what the canvas has lost', () => {
    const slow = raid(), sound = raid();
    for (const c of [slow, sound]) c.player.power.cannons = 0;
    slow.enemy.rooms[sailTarget(slow)!].health = 50;
    expect(thrustOf(slow, 'enemy')).toBeCloseTo(FULL_SPEED * 2 / 3 * .5);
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
    // Whoever is nearest relieves a helmsman who is down or busy.
    if (!free.some(p => postOf(p) === plan.helm && !sent.has(p))) send(plan.helm!, 1, true);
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
    const canvas = sailTargets(c, 'enemy')[0].space, { gap } = c.helm!; let last = c.enemy.rooms[canvas].health;
    expect(sailCondition(c, 'enemy')).toBe(0);
    // Three points a second for one pair of hands, and torn canvas stops where ours does (#74).
    until(c, () => c.enemy.rooms[canvas].health >= CANVAS.patch, 60, () => { const now = c.enemy.rooms[canvas].health; expect(now - last).toBeLessThan(.31); last = now; });
    run(c, 20); expect(c.enemy.rooms[canvas].health).toBe(CANVAS.patch); expect(sailCondition(c, 'enemy')).toBeLessThanOrEqual(CANVAS.patch / 100);
    expect(c.helm!.gap).toBeLessThan(gap);
    expect(thrustOf(c, 'enemy')).toBeLessThanOrEqual(FULL_SPEED * 2 / 3 * CANVAS.patch / 100 + 1e-9);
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
  it('does not count people held aboard as company (#78)', () => {
    const c = fight('brigantine', { enemy: 'brigantine' }); c.player.power.sails = 0; c.player.crew.push(...['a', 'b', 'c'].map(id => ({ ...c.player.crew[1], id })));
    for (const p of c.player.crew.slice(4, 6)) p.health = 0;
    expect(herChoice(c)).toBe('guns');
    for (const p of c.player.crew.slice(6)) p.captivity = { state: 'held', story: [{ kind: 'taken', leg: 2 }], strain: 0 };
    expect(herChoice(c)).toBe('board');
  });
  it('raids neither a gun with only a captive at it nor passes over a wheel our own people took (#78, #79)', () => {
    const c = fight('frigate', { enemy: 'brigantine', opening: 'board' }), { helm } = planOf(c.player); c.player.power.cannons = 0;
    until(c, () => raidParty(c).length === 2);
    const goals = () => raidParty(c).map(r => r.goal), [gun] = goals(); expect(goals()).toEqual([gun, helm]);
    // A revolt marks the wheel as taken. None of hers is there, so she still wants it.
    c.boarding.capture.player[helm!].captured = true; expect(goals()).toEqual([gun, helm]);
    for (const p of c.player.crew.filter(p => p.room === gun)) p.captivity = { state: 'held', story: [{ kind: 'taken', leg: 2 }], strain: 0 };
    expect(goals()[0]).not.toBe(gun); expect(planOf(c.player).stations.cannons).toContain(goals()[0]);
    const raider = foe(c, 1); Object.assign(raider, { shipId: 'player', room: helm, destination: helm, travel: 0, transit: null }); expect(goals()).not.toContain(helm);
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
  it.each(HULL_IDS)('means the canvas itself, whatever pulls most first, and nothing once it is gone (%s)', enemy => {
    const c = fight('brigantine', { enemy }), bays = sailTargets(c, 'enemy').map(t => t.space), first = sailTarget(c)!;
    expect(bays).toContain(first); expect(planOf(c.enemy).spaces[first].kind).toBe('rigging');
    // Only the Crownfall has two, and three masts of her four are on the forward one.
    if (bays.length > 1) {
      const second = sailTarget(c, first)!; expect(sailTargets(c, 'enemy').find(t => t.space === first)!.masts).toBe(3);
      expect(second).not.toBe(first); expect(sailTarget(c, second)).toBe(first);
      c.enemy.rooms[first].health = CANVAS.lost + 5; expect(sailTarget(c)).toBe(second);
    } else expect(sailTarget(c, first)).toBe(first);
    for (const id of bays) c.enemy.rooms[id].health = CANVAS.lost - 1;
    expect(sailTarget(c)).toBe(null); expect(sailCondition(c, 'enemy')).toBe(0);
  });
  it('tears her canvas by the same rules as ours, sooner with chain (#74)', () => {
    const strip = (chain: boolean) => {
      const c = createFleetCombat(makeFleetShip('frigate'), { enemy: 'brigantine', opening: 'guns', gap: OPENING_GAP, rng: seeded(2), chain }); c.paused = false;
      c.boarding.aiEnabled = false; c.enemy.power = { cannons: 0, ward: 0, sails: 0, pumps: 0 }; c.enemy.ward = 0; for (const p of c.enemy.crew) p.health = 0;
      if (chain) c.player.ammo = 'chain'; c.target = sailTarget(c)!;
      until(c, () => sailTarget(c) === null, 200);
      return { seconds: c.elapsed, hull: c.enemy.hull };
    };
    const round = strip(false), chain = strip(true);
    expect(chain.seconds).toBeLessThan(round.seconds); expect(chain.hull).toBeGreaterThan(round.hull);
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
  it('remembers how the battle was asked to open, whatever she does since, and only if it was', () => {
    for (const opening of OPENINGS) {
      const c = fight('sloop', { opening }); run(c, 60); c.enemy.hull = 40; run(c, 3); expect(c.rival).toMatchObject({ tactic: 'run', opening });
      const v = JSON.parse(snapshotBattle(c)!); expect(restoreBattle(JSON.stringify(v))).toMatchObject({ status: 'ok', combat: { rival: { opening } } });
      delete v.rival.opening; const older = restoreBattle(JSON.stringify(v)); expect(older.status).toBe('ok'); expect(older.status === 'ok' && older.combat.rival).not.toHaveProperty('opening');
    }
    const chosen = fight('sloop'); run(chosen, 60); expect(chosen.rival).not.toHaveProperty('opening');
  });
  /** Written by the game itself before parties, harpoons and torn canvas (#74 to #77): two by this feature's first version, one from before it. */
  it.each(Object.entries(older))('brings a battle of version 2 up to date: %s', (name, old) => {
    const loaded = restoreBattle(JSON.stringify(old));
    if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
    const c = loaded.combat, before = old as any, going = (crew: any[]) => crew.filter(p => p.transit).map(p => [p.id, p.transit.phase, p.transit.destinationRoom]);
    for (const side of ['player', 'enemy'] as const) {
      expect(c[side].rooms).toEqual(before[side].rooms); expect(c[side].hull).toBe(before[side].hull);
      expect(going(c[side].crew)).toEqual(going(before[side].crew));
      expect(c[side].harpoons!.map(h => h.space)).toEqual([planOf(c[side]).rail]);
    }
    expect(c.helm!.gap).toBe(before.helm.gap);
    // Her plan is kept if she had one. If not, she carries on with what she was doing.
    if (before.rival) expect(c.rival).toEqual(before.rival); else { expect(name).toContain('no plan'); expect(c.rival!.turns).toBe(0); }
    const raw = snapshotBattle(c)!; expect(JSON.parse(raw).version).toBe(BATTLE_VERSION); expect(restoreBattle(raw).status).toBe('ok');
    c.paused = false; run(c, 900); expect(c.result).not.toBe(null);
  });
  it('refuses a version 2 battle that does not add up', () => {
    const [old] = Object.values(older) as any[], bad = (change: (v: any) => void) => { const v = structuredClone(old); change(v); return restoreBattle(JSON.stringify(v)).status; };
    expect(bad(() => {})).toBe('ok');
    expect(bad(v => { v.boarding.hooks.enemy.active = 'nobody'; })).toBe('invalid'); expect(bad(v => { v.player.hullClass = 'raft'; })).toBe('invalid');
    expect(bad(v => { v.helm.gap = 900; })).toBe('invalid'); expect(bad(v => { v.boarding.hooks.enemy.active = null; })).toBe('invalid'); expect(bad(v => { v.rival.tactic = 'ram'; })).toBe('invalid');
  });
  it.each([3, 4])('loads a battle of version %i, with her plan or without one', version => {
    const c = fight('frigate', { opening: 'board' }); run(c, 30); const v = JSON.parse(snapshotBattle(c)!); v.version = version;
    const planned = restoreBattle(JSON.stringify(v)); if (planned.status !== 'ok') throw new Error(JSON.stringify(planned));
    expect(JSON.parse(snapshotBattle(planned.combat)!)).toEqual({ ...v, version: BATTLE_VERSION });
    delete v.rival; expect(restoreBattle(JSON.stringify(v))).toMatchObject({ status: 'ok', combat: { rival: { turns: 0 } } });
  });
  it('gives a plan to a battle saved without one, from what she was doing', () => {
    const old = (change: (c: Combat) => void, opening: Opening = 'guns') => {
      const c = fight('brigantine', { opening, gap: 540 }); change(c);
      const v = JSON.parse(snapshotBattle(c)!); expect(v.version).toBe(BATTLE_VERSION); delete v.rival;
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
    ['a gap off the chart', r => { r.mark.gap = 9000; }], ['half a change of mind', r => { r.turns = .5; }], ['an opening she cannot make', r => { r.opening = 'run'; }], ['no record of progress', r => { delete r.mark; }],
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
    expect(PROFILES['black-fin'].defenders).toBe(2);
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
