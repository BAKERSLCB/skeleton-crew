import { describe, expect, it } from 'vitest';
import { restoreBattle, snapshotBattle } from './battle-save';
import { queueBoard } from './boarding';
import { CAPTIVE, captiveEvents, DEEDS, eventText, freeAtSea, grievance, grievancesOf, isHeld, patienceOf, paceOf, readCaptivity, readStory, stateOf, unrest, warningOf, watched, willingFor, type Captivity, type Deed } from './captives';
import { bracingPirate, stationWorker, step, type Combat, type Pirate } from './combat';
import { taskOf } from './duty';
import { createFleetCombat, makeFleetShip } from './fleet-battle';
import { readGun } from './gunnery';
import { applyOrder, previewOrder } from './fleet/orders';
import { crewMarkup, everyone } from './fleet/crew-list';
import { crewRow } from './fleet/roster';
import { setHelm } from './helm';
import { rowersAt, rowing } from './oars';
import { planOf, type HullId, type SpaceKind } from './plans';

const taken: Deed[] = [{ kind: 'taken', leg: 1 }, { kind: 'sailed', leg: 1 }];
const held = (story: Deed[] = taken): Captivity => ({ state: 'held', story, strain: 0 });
/** A quiet battle in which the last `n` of the crew are held. Nobody shoots, so only what they do counts. */
function aboard(n = 1, hull: HullId = 'frigate', story = taken, crew = 8): { c: Combat; them: Pirate[]; crew: Pirate[] } {
  const ship = makeFleetShip(hull, crew);
  for (const p of ship.crew.slice(-n)) { p.captivity = held(story); delete p.post; }
  const c = createFleetCombat(ship, { battleId: 'test' });
  for (const p of c.enemy.crew.slice(1)) p.health = 0;
  c.enemy.power = { cannons: 0, ward: 0, sails: 0, pumps: 0 }; c.boarding.aiEnabled = false; c.paused = false;
  return { c, them: ship.crew.slice(-n), crew: ship.crew.slice(0, -n) };
}
const at = (c: Combat, kind: SpaceKind) => planOf(c.player).spaces.find(s => s.kind === kind)!.id;
const put = (p: Pirate, room: number) => { p.room = p.destination = room; p.travel = 0; delete p.route; };
/** Holds the water between the ships open, so there is always something to row against. */
const tick = (c: Combat) => { if (c.helm!.orders.player === 'close') c.helm!.gap = 800; step(c, .1); };
const run = (c: Combat, seconds: number) => { for (let i = 0; i < seconds * 10 && !c.result; i++) tick(c); };
const until = (c: Combat, done: () => boolean, limit = 400) => { for (let i = 0; i < limit * 10 && !done(); i++) tick(c); expect(done()).toBe(true); };
const row = (c: Combat) => { expect(setHelm(c, 'close')).toEqual({ ok: true }); };

describe('where somebody held may work (#78)', () => {
  it('starts them in the hold, not on a watch, and moves nobody else for it', () => {
    const { c, them: [p], crew } = aboard(), plain = createFleetCombat(makeFleetShip('frigate', 7));
    expect(p.room).toBe(planOf(c.player).haven);
    expect(crew.map(q => q.room)).toEqual(plain.player.crew.map(q => q.room));
  });
  it('has them row at a slower pace than a free hand, and says so first', () => {
    const { c, them: [p], crew } = aboard(), oars = at(c, 'oars');
    const plan = previewOrder(c, [p.id], { kind: 'move', space: oars });
    expect(plan.people[0].ok).toBe(true);
    expect(plan.warnings).toContain(`${p.name} is held: 60% of a free hand’s work at most, and may refuse`);
    row(c); for (const q of c.player.crew) if (q.room === oars) put(q, planOf(c.player).haven);
    put(crew[3], oars); const free = rowing(c, 'player'); put(crew[3], planOf(c.player).haven);
    put(p, oars);
    expect(rowersAt(c, 'player', oars)).toEqual([p]);
    expect(rowing(c, 'player') / free).toBeCloseTo(CAPTIVE.pace);
    expect(crewRow(c, p)).toMatchObject({ status: 'held', doing: 'Rowing' });
  });
  it('mends, bails and fights fires with them, slower and without their craft', () => {
    const mend = (who: 'free' | 'held', trait: Pirate['trait']) => {
      const { c, them: [p], crew: [, , , q] } = aboard(), room = at(c, 'pumps'), hand = who === 'free' ? q : p;
      for (const x of c.player.crew) if (x.room === room) put(x, planOf(c.player).haven);
      hand.trait = trait; put(hand, room); c.player.rooms[room].health = 20; run(c, 5);
      return c.player.rooms[room].health - 20;
    };
    expect(mend('held', 'None') / mend('free', 'None')).toBeCloseTo(CAPTIVE.pace, 1);
    expect(mend('held', 'Mender')).toBeCloseTo(mend('held', 'None'));
    const { c, them: [p] } = aboard(); put(p, at(c, 'pumps')); c.player.rooms[p.room].fire = .2;
    expect(taskOf(c, p)).toBe('fire');
  });
  it('lets them load only while one of the crew is there, and never better than that hand would', () => {
    const { c, them: [p], crew } = aboard(), gun = c.player.guns![0], room = gun.space, haven = planOf(c.player).haven;
    for (const q of crew) if (q.room === room) put(q, haven);
    put(p, room);
    expect(watched(c, room)).toBe(false); expect(taskOf(c, p)).toBe('idle'); expect(readGun(c, 'player', gun).rate).toBe(0);
    expect(previewOrder(c, [p.id], { kind: 'post', space: room }).warnings).toContain(`${p.name} is held and loads only while one of the crew is there`);
    const mate = crew.find(q => q.post !== room && q.trait === 'None' && q.room === haven) ?? crew.at(-1)!;
    mate.trait = 'None'; mate.post = haven; p.post = haven; put(mate, room);
    const free = readGun(c, 'player', gun);
    expect(free.worker).toBe(mate);
    // Posted to it, they load and the free hand keeps watch, for less.
    p.post = room; p.trait = 'Gunner';
    const forced = readGun(c, 'player', gun);
    expect(forced.worker).toBe(p); expect(crewRow(c, p).doing).toBe('Working the gun');
    expect(forced.rate / free.rate).toBeCloseTo(CAPTIVE.pace);
    mate.health = 0; expect(readGun(c, 'player', gun).worker).toBeNull();
  });
  it('never gives them the wheel, the armoury, a line across or a boarder to fight', () => {
    const { c, them: [p], crew } = aboard(), helm = planOf(c.player).helm!, armoury = at(c, 'armoury'), before = snapshotBattle(c);
    for (const [order, why] of [[{ kind: 'move', space: helm }, 'nobody held aboard is given the wheel'], [{ kind: 'post', space: armoury }, 'nobody held aboard is let into the armoury'], [{ kind: 'board', space: 0 }, 'only the crew board']] as const) {
      const plan = previewOrder(c, [p.id], order), told = applyOrder(c, [p.id], order);
      expect(plan.people).toEqual(told); expect(told[0]).toMatchObject({ ok: false }); expect(told[0].note).toContain(why);
    }
    expect(snapshotBattle(c)).toBe(before);
    expect(queueBoard(c, p.id, 0)).toMatchObject({ ok: false });
    // Even standing there by accident they do not steer.
    for (const q of crew) if (q.room === helm) put(q, planOf(c.player).haven);
    put(p, helm); expect(stationWorker(c, 'player', helm)).toBeNull();
    put(p, planOf(c.player).haven); expect(bracingPirate(c, p.room)?.id).not.toBe(p.id);
    // A boarder walks past them, takes the room, and neither hurts the other.
    const foe = c.enemy.crew[0], alone = at(c, 'pumps');
    for (const q of c.player.crew) if (q.room === alone) put(q, 0);
    put(p, alone); foe.shipId = 'player'; put(foe, alone); run(c, 4);
    expect(p.health).toBe(100); expect(foe.health).toBe(100); expect(c.boarding.capture.player[alone].captured).toBe(true);
  });
  it('gives a mixed group one answer each: the crew go, and whoever is held says where they stand', () => {
    const { c, them: [p], crew } = aboard(), ids = [crew[3].id, p.id], armoury = at(c, 'armoury'), oars = at(c, 'oars');
    expect(applyOrder(c, ids, { kind: 'move', space: armoury }).map(o => o.ok)).toEqual([true, false]);
    expect(applyOrder(c, ids, { kind: 'move', space: oars }).map(o => o.ok)).toEqual([true, true]);
    row(c); for (const q of c.player.crew) if (!ids.includes(q.id) && q.room === oars) put(q, planOf(c.player).haven);
    until(c, () => rowersAt(c, 'player', oars).length === 2, 60);
    const both = rowing(c, 'player');
    p.captivity = { ...p.captivity!, strain: 999 }; run(c, .2);
    // The group does not speak for the one who has stopped.
    expect(rowersAt(c, 'player', oars)).toEqual([crew[3]]); expect(rowing(c, 'player')).toBeLessThan(both);
    const again = applyOrder(c, ids, { kind: 'move', space: at(c, 'pumps') });
    expect(again.map(o => o.ok)).toEqual([true, false]); expect(again[1].note).toMatch(/will not go to Pumps/);
  });
});

describe('refusing (#78)', () => {
  it('warns with a reason, then stops for good, and the oars lose what they gave', () => {
    const { c, them: [p] } = aboard(1), oars = at(c, 'oars');
    for (const q of c.player.crew) if (q.room === oars) put(q, planOf(c.player).haven);
    row(c); put(p, oars);
    const left = willingFor(c, p)!; expect(left).toBeGreaterThan(CAPTIVE.warning);
    until(c, () => !!warningOf(p)); expect(rowing(c, 'player')).toBeGreaterThan(0);
    expect(c.events.join()).toContain(`${p.name} will not go on much longer: `); expect(crewRow(c, p).note).toMatch(/^close to stopping: /);
    const warned = c.elapsed;
    until(c, () => !!p.captivity!.refusing); expect(c.elapsed - warned).toBeGreaterThan(5);
    expect(c.events.join()).toContain(`${p.name} stops work: `);
    expect(rowing(c, 'player')).toBe(0); expect(crewRow(c, p)).toMatchObject({ job: 'refuse', doing: 'Refusing to work' });
    run(c, 60); expect(rowing(c, 'player')).toBe(0);
    // They will still walk somewhere to rest.
    expect(applyOrder(c, [p.id], { kind: 'move', space: at(c, 'quarters') })[0].ok).toBe(true);
    expect(captiveEvents(c.player.crew).map(e => e.kind)).toEqual(['taken', 'sailed', 'worked', 'warned', 'refused']);
    expect(captiveEvents(c.player.crew).flatMap(e => eventText(e) ?? [])).toHaveLength(2);
  });
  it('stops a repair half done', () => {
    const { c, them: [p] } = aboard(), room = at(c, 'pumps');
    for (const q of c.player.crew) if (q.room === room) put(q, planOf(c.player).haven);
    put(p, room); c.player.rooms[room].health = 10; p.captivity = { ...p.captivity!, strain: patienceOf(c.battleId, p) - 2 };
    run(c, 4); const stopped = c.player.rooms[room].health;
    expect(p.captivity!.refusing).toBe('held'); expect(stopped).toBeGreaterThan(10); run(c, 20); expect(c.player.rooms[room].health).toBe(stopped);
  });
  it('comes sooner the worse they have been treated, until they never start', () => {
    const { c, them: [p] } = aboard(), fresh = patienceOf('b', p);
    p.captivity = held([...taken, { kind: 'worked', leg: 1 }, { kind: 'refused', leg: 1, why: 'held' }, { kind: 'sailed', leg: 2 }]);
    expect(patienceOf('b', p)).toBeLessThan(fresh);
    p.captivity = held([...taken, ...([1, 2, 3] as const).flatMap((leg): Deed[] => [{ kind: 'worked', leg }, { kind: 'refused', leg, why: 'held' }, { kind: 'hurt', leg }]), { kind: 'sailed', leg: 4 }].sort((a, b) => a.leg - b.leg) as Deed[]);
    expect(patienceOf('b', p)).toBe(0);
    run(c, .2); expect(p.captivity!.refusing).toBe('held');
  });
  it('does not turn on the dice: the same battle gives the same second, and nobody else rolls differently', () => {
    const stop = () => { const { c, them: [p] } = aboard(); row(c); put(p, at(c, 'oars')); p.post = p.room; until(c, () => !!p.captivity!.refusing); return [c.elapsed, c.rng.state!()]; };
    expect(stop()).toEqual(stop());
  });
  it('will not walk into a fire for somebody they have reason to hate', () => {
    const { c, them: [p] } = aboard(1, 'frigate', [...taken, { kind: 'worked', leg: 1 }, { kind: 'hurt', leg: 1 }, { kind: 'sailed', leg: 2 }]), room = at(c, 'pumps');
    expect(grievance(p.captivity!.story)).toBeGreaterThanOrEqual(CAPTIVE.wary);
    c.player.rooms[room].fire = .5;
    expect(applyOrder(c, [p.id], { kind: 'move', space: room })[0]).toMatchObject({ ok: false, note: expect.stringContaining('fire and water') });
  });
});

describe('set free at sea (#78)', () => {
  it('costs nothing, needs no second tap, stops the work and keeps the story', () => {
    const { c, them: [p] } = aboard(), story = p.captivity!.story;
    put(p, at(c, 'oars'));
    expect(previewOrder(c, [p.id], { kind: 'free' })).toMatchObject({ people: [{ ok: true }], warnings: [] }); expect(isHeld(p)).toBe(true);
    expect(applyOrder(c, [p.id], { kind: 'free' })[0].ok).toBe(true);
    expect(p.captivity).toMatchObject({ state: 'freed', strain: 0 }); expect(p.captivity!.story.slice(0, story.length)).toEqual(story);
    run(c, 40); expect(taskOf(c, p)).toBe('idle'); expect(p.room).toBe(planOf(c.player).sickBay);
    expect(applyOrder(c, [p.id], { kind: 'move', space: at(c, 'oars') })[0]).toMatchObject({ ok: false, note: expect.stringContaining('is free') });
    expect(freeAtSea(c, p.id).ok).toBe(false); expect(freeAtSea(c, c.player.crew[0].id).ok).toBe(false);
  });
  it('works for somebody who is down or who has stopped', () => {
    const { c, them: [a, b] } = aboard(2);
    a.health = 0; b.captivity = { ...b.captivity!, strain: 999 }; put(b, at(c, 'oars')); row(c); run(c, .3);
    expect(b.captivity!.refusing).toBeDefined();
    expect(applyOrder(c, [a.id, b.id], { kind: 'free' }).map(o => o.ok)).toEqual([true, true]);
  });
});

describe('unrest (#78)', () => {
  it('is nothing while nobody is held, and otherwise names every cause', () => {
    const { c, them: [p], crew } = aboard();
    expect(unrest(crew)).toEqual({ score: 0, level: 'none', causes: [] });
    const calm = unrest(c.player.crew);
    expect(calm.score).toBe(calm.causes.reduce((n, x) => n + x.weight, 0)); expect(calm.causes.map(x => x.id)).toContain(p.id);
    // The Mender minds more than most.
    expect(calm.causes.find(x => x.name === 'Nell')!.weight).toBeGreaterThan(calm.causes.find(x => x.name === 'Kit')!.weight);
    row(c); put(p, at(c, 'oars')); run(c, .3); p.captivity = { ...p.captivity!, strain: 999 }; run(c, .3);
    const now = unrest(c.player.crew);
    expect(now.score).toBeGreaterThan(calm.score); expect(now.causes[0]).toMatchObject({ id: p.id, text: expect.stringContaining('has stopped work') });
    const html = crewMarkup(c, [], false, everyone());
    expect(html).toContain(`Unrest ${now.score} of 100`); expect(html).toContain('data-status="held">Held');
  });
  it('leaves a crew that holds nobody exactly as they were', () => {
    const c = createFleetCombat(makeFleetShip('frigate')); expect(crewMarkup(c, [], false, everyone())).not.toContain('nrest');
    expect(c.player.crew.every(p => paceOf(p) === 1 && willingFor(c, p) === null)).toBe(true);
  });
});

describe('a held person in a save (#78)', () => {
  const kept = (c: Combat) => JSON.parse(snapshotBattle(c)!);
  it('plays on from a checkpoint exactly as it would have: before the warning, after it, refusing and freed', () => {
    const { c, them: [p, q] } = aboard(2, 'frigate'); row(c); put(p, at(c, 'oars')); put(q, at(c, 'oars'));
    const both = () => { const r = restoreBattle(snapshotBattle(c)); if (r.status !== 'ok') throw new Error(JSON.stringify(r)); const d = r.combat; expect(kept(d)).toEqual(kept(c)); d.paused = c.paused = false; run(c, 6); run(d, 6); expect(kept(d)).toEqual(kept(c)); };
    both(); until(c, () => !!warningOf(p)); both(); until(c, () => !!p.captivity!.refusing); both(); freeAtSea(c, q.id); both();
  });
  it('refuses what could not have happened', () => {
    const { c, them: [p] } = aboard(), good = snapshotBattle(c)!, i = c.player.crew.indexOf(p);
    const bad: [string, (v: any, who: any) => void][] = [
      ['an unknown field', (_, w) => { w.captivity.chains = 1; }], ['no story', (_, w) => { w.captivity.story = []; }],
      ['a state the story does not tell', (_, w) => { w.captivity.state = 'joined'; }], ['a refusal nobody heard', (_, w) => { w.captivity.refusing = 'held'; }],
      ['somebody already gone', (_, w) => { w.captivity.story.push({ kind: 'freed', leg: 1 }, { kind: 'left', leg: 1 }); w.captivity.state = 'left'; }],
      ['strain below nothing', (_, w) => { w.captivity.strain = -1; }], ['a post at the wheel', (_, w) => { w.post = 0; }],
      ['one of hers held', (v, w) => { v.enemy.crew[0].captivity = w.captivity; }],
    ];
    expect(restoreBattle(good).status).toBe('ok');
    for (const [why, spoil] of bad) { const v = JSON.parse(good); spoil(v, v.player.crew[i]); expect(restoreBattle(JSON.stringify(v)).status, why).toBe('invalid'); }
    expect(readCaptivity(null)).toBeNull();
  });
  it('reads a story only in an order it could have had', () => {
    expect(stateOf([])).toBeNull(); expect(stateOf([{ kind: 'freed', leg: 1 }])).toBeNull();
    expect(stateOf([...taken, { kind: 'freed', leg: 1 }, { kind: 'worked', leg: 1 }])).toBeNull();
    expect(stateOf([...taken, { kind: 'freed', leg: 1 }, { kind: 'joined', leg: 2 }])).toBe('joined');
    // Nobody signs on in the middle of a battle.
    expect(stateOf([...taken, { kind: 'sailed', leg: 2 }, { kind: 'freed', leg: 2 }, { kind: 'joined', leg: 2 }])).toBeNull();
    expect(readStory([{ kind: 'taken', leg: 2 }, { kind: 'sailed', leg: 1 }], 6)).toBeNull();
    expect(readStory([{ kind: 'taken', leg: 1, why: 'held' }], 6)).toBeNull(); expect(readStory([{ kind: 'taken', leg: 7 }], 6)).toBeNull();
    expect(new Set(DEEDS).size).toBe(DEEDS.length);
    // Being set free takes nothing back.
    const freed: Deed[] = [...taken, { kind: 'freed', leg: 1 }]; expect(grievancesOf(freed)).toEqual(grievancesOf(taken));
  });
});
