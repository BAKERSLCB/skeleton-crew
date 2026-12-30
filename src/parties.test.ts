import { describe, expect, it } from 'vitest';
import { restoreBattle, snapshotBattle } from './battle-save';
import { allCrew, BOARDING, cancelBoard, moveCrewById, queueBoard, queueRetreat, type ShipId } from './boarding';
import { createCombat, makeShip, postOf, seeded, step, type Combat, type Pirate } from './combat';
import { cuesSince } from './cues';
import { raidSize, type Opening } from './rival-crew';
import { createFleetCombat, makeFleetShip } from './fleet-battle';
import { applyOrder, previewOrder } from './fleet/orders';
import { crewList } from './fleet/roster';
import { BOARD_RANGE, cutLine, ESCAPE_GAP, helmStatus, helmsman, joined, lines, setHelm, steer } from './helm';
import { awayAtEnd, boardingProblem, heldAtRail, lineInUse, PARTY, partyStatus, riders, shipUnder, turnsBack, waiting } from './parties';
import { HULL_IDS, planOf, type HullId } from './plans';
import { playerThreats, threatText } from './threats';

const SIDES = ['player', 'enemy'] as const;
const other = (side: ShipId): ShipId => side === 'player' ? 'enemy' : 'player';
const fight = (hull: HullId = 'brigantine', enemy?: HullId, count?: number, enemyCrew?: number, opening?: Opening) => { const c = createFleetCombat(makeFleetShip(hull, count), { enemy, enemyCrew, opening }); c.paused = false; return c; };
/** Nobody shoots and the enemy keeps to the orders given here. */
const calm = (c: Combat) => { c.boarding.aiEnabled = false; c.enemy.power.cannons = c.player.power.cannons = 0; steer(c, 'enemy', 'maintain'); return c; };
const who = (c: Combat, id: string) => allCrew(c).find(p => p.id === id)!;
const state = (c: Combat) => JSON.stringify({ ...c, rng: c.rng.state!() });
const put = (c: Combat, p: Pirate, ship: ShipId, room: number) => { Object.assign(p, { shipId: ship, room, destination: room, travel: 0 }); delete p.route; delete p.backtrack; };
/** Leaves one side's helmsman standing and nobody else, so that a landing meets no one. */
const clear = (c: Combat, side: ShipId) => { const helm = planOf(c[side]).helm; for (const p of c[side].crew) if (postOf(p) !== helm) p.health = 0; };
const party = (c: Combat, side: ShipId, n: number) => c[side].crew.slice(0, n).map(p => p.id);
const raise = (c: Combat, side: ShipId, ids: string[], room: number | ((i: number) => number)) => ids.forEach((id, i) => expect(queueBoard(c, id, typeof room === 'number' ? room : room(i))).toEqual({ ok: true }));

/** Everyone is in one place, every line is there for a reason and nothing is counted twice. */
function sound(c: Combat) {
  const wrong: string[] = [], must = (ok: boolean, why: string) => { if (!ok) wrong.push(why); };
  for (const side of SIDES) {
    const hook = c.boarding.hooks[side], crew = c[side].crew, queued = waiting(c, side), rope = riders(c, side);
    must(new Set(hook.queue).size === hook.queue.length && hook.active === null, 'queue');
    for (const p of crew) {
      const crossing = p.transit?.phase === 'crossing';
      must(!!p.transit === (queued.includes(p) !== crossing), `${p.id} in two places or none`);
      must(planOf(c[p.shipId]).spaces[p.room] !== undefined && p.health >= 0 && p.travel >= 0 && (p.transit?.remaining ?? 0) >= 0, `${p.id} out of bounds`);
      must(p.health > 0 || !p.transit && p.objective === undefined, `${p.id} is down with orders`);
      must(p.objective === undefined || p.shipId !== side && p.room === planOf(c[p.shipId]).rail && !p.travel && !p.transit, `${p.id} held away from the rail`);
    }
    must(hook.cooldown >= 0 && hook.cooldown <= BOARDING.cooldown, 'cooldown');
    must(rope.length <= PARTY.rope && (!hook.line || !!c.result || lineInUse(c, side)), 'line');
    must(!!hook.line || rope.every(p => !turnsBack(p.transit!)), 'hanging over the water');
    const s = partyStatus(c, side), listed = [...s.waiting, ...s.crossing, ...s.ashore].map(p => p.id);
    must(listed.sort().join() === crew.filter(p => p.transit || p.shipId !== side).map(p => p.id).sort().join(), 'status');
    must(s.crossing.every(p => p.share >= 0 && p.share <= 1), 'share');
  }
  const raiders = c.enemy.crew.filter(p => p.health > 0 && (p.transit && !p.transit.retreat ? p.transit.destinationShip === 'player' : p.shipId === 'player' && p.transit?.phase !== 'crossing'));
  must(!!c.result || playerThreats(c).reduce((n, t) => n + (t.count ?? 0), 0) === raiders.length, 'threats');
  expect(wrong).toEqual([]);
}
const run = (c: Combat, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) { step(c, .1); sound(c); } };
const until = (c: Combat, done: () => boolean, seconds = 90) => { for (let i = 0; i < seconds * 10 && !done(); i++) { step(c, .1); sound(c); } expect(done()).toBe(true); };
const reload = (c: Combat) => { const loaded = restoreBattle(snapshotBattle(c)); if (loaded.status !== 'ok') throw new Error(loaded.status === 'invalid' ? loaded.reason : loaded.status); return loaded.combat; };

describe.each(HULL_IDS.flatMap(hull => SIDES.map((side): [HullId, ShipId] => [hull, side])))('a party of four from the %s, sent by the %s (#76)', (hull, side) => {
  const there = other(side);
  /** The hull under test sends them, whichever side it is on. */
  const ready = () => { const c = calm(side === 'player' ? fight(hull) : fight('brigantine', hull, undefined, Math.max(5, planOf({ hullClass: hull }).vessel!.crew))); clear(c, there); return c; };
  it('crosses on one line to four rooms, then comes home on another', () => {
    const c = ready(), ids = party(c, side, 4), { rail, spaces } = planOf(c[there]), goals = [rail, 1, spaces.length - 1, spaces.length - 2];
    const stepped: Record<string, number> = {}, order: string[] = [];
    raise(c, side, ids, i => goals[i]);
    // Their posts are empty from the moment they are told to go.
    expect(helmsman(c, side)).toBe(null);
    let lost = 0;
    until(c, () => {
      for (const id of ids) if (who(c, id).transit?.phase === 'crossing' && stepped[id] === undefined) { stepped[id] = c.elapsed; order.push(id); }
      if (order.length && !c.boarding.hooks[side].line) lost++;
      expect(riders(c, side).length).toBeLessThanOrEqual(3);
      return ids.every((id, i) => who(c, id).shipId === there && who(c, id).room === goals[i] && !who(c, id).travel);
    });
    const at = order.map(id => stepped[id]);
    at.slice(1).forEach((t, i) => expect(t - at[i]).toBeGreaterThan(PARTY.spacing - .01));
    // One hook, one cooldown and one landing each.
    expect(cuesSince(c, 0).filter(q => q.kind === 'hook').length).toBe(1);
    expect(cuesSince(c, 0).filter(q => q.kind === 'land').length).toBe(4);
    expect(lost).toBeGreaterThan(0);
    expect(partyStatus(c, side)).toMatchObject({ line: null, waiting: [], crossing: [] });
    expect(partyStatus(c, side).ashore.map(p => p.room)).toEqual(goals);
    for (const id of ids) expect(queueRetreat(c, id).ok).toBe(true);
    until(c, () => ids.every(id => who(c, id).shipId === side && !who(c, id).transit && who(c, id).room === postOf(who(c, id)) && !who(c, id).travel));
    expect(cuesSince(c, 0).filter(q => q.kind === 'hook').length).toBe(1);
  });
  it('steps on .9 s apart from a full rail, three at a time, and makes the next hook ready once', () => {
    const c = ready(), ids = party(c, side, 4), { rail } = planOf(c[side]);
    for (const id of ids) put(c, who(c, id), side, rail);
    raise(c, side, ids, 0);
    run(c, .1);
    expect(partyStatus(c, side).line).toMatchObject({ by: ids[0], phase: 'attaching' });
    const on: number[] = [];
    until(c, () => { const n = c[side].crew.filter(p => p.transit?.phase === 'crossing' || p.shipId === there).length; while (on.length < n) on.push(Math.round(c.elapsed * 10) / 10); expect(c.boarding.hooks[side].cooldown).toBe(0); return n === 4; });
    // Three on the rope is all it takes: the fourth waits for the first to land.
    expect(on).toEqual([2.1, 3, 3.9, 5.1]);
    until(c, () => !c.boarding.hooks[side].line);
    expect(c.elapsed).toBeCloseTo(8.1);
    expect(c.boarding.hooks[side].cooldown).toBe(BOARDING.cooldown);
    expect(boardingProblem(c, side)).toBe('The hook is ready in 12s');
  });
  it('goes on without someone who is called back, whoever it is and whenever', () => {
    for (const quits of [0, 1, 3]) for (const seconds of [0, .6, 1.4, 2.6]) {
      const c = ready(), ids = party(c, side, 4), { rail } = planOf(c[side]);
      for (const id of ids) put(c, who(c, id), side, rail);
      raise(c, side, ids, 0);
      run(c, seconds);
      const p = who(c, ids[quits]);
      if (p.transit!.phase === 'crossing') { expect(cancelBoard(c, p.id)).toEqual({ ok: false, reason: 'Already crossing' }); continue; }
      expect(cancelBoard(c, p.id).ok).toBe(true); sound(c);
      const rest = ids.filter(id => id !== p.id);
      until(c, () => rest.every(id => who(c, id).shipId === there), 11);
      // Somebody else had the hook in hand at once, so the last of three is over as soon as ever.
      expect(c.elapsed).toBeLessThan(2.1 + 2 * PARTY.spacing + BOARDING.cross + 1.3);
      expect(p).toMatchObject({ shipId: side, transit: null });
    }
  });
  it('is dealt with by one rule when the line is cut or stretched at any stage', () => {
    for (const how of ['cut', 'range'] as const) for (const seconds of [.5, 1.5, 2.6, 3.4, 4.3, 5.4, 7.6]) {
      const c = ready(), ids = party(c, side, 4), { rail } = planOf(c[side]);
      for (const id of ids) put(c, who(c, id), side, rail);
      raise(c, side, ids, 0);
      run(c, seconds);
      expect(joined(c)).toBe(true);
      const before = Object.fromEntries(ids.map(id => [id, who(c, id).transit && { ...who(c, id).transit! }])), caught = !!before[ids[0]] && before[ids[0]]!.phase !== 'attachment' || who(c, ids[0]).shipId === there;
      if (how === 'cut') expect(cutLine(c, there).ok).toBe(true); else { c.helm!.gap = BOARD_RANGE + 40; step(c, .1); }
      sound(c);
      expect(joined(c)).toBe(false);
      expect(c.boarding.hooks[side]).toMatchObject(how === 'cut' || caught ? { lost: how, cooldown: BOARDING.cooldown } : { cooldown: 0 });
      for (const id of ids) {
        const was = before[id], p = who(c, id);
        if (!was) expect(p.shipId).toBe(there);
        else if (was.phase !== 'crossing') expect(p).toMatchObject({ shipId: side, room: rail, transit: { retreat: false } });
        else if (was.remaining > BOARDING.cross / 2 + .05) expect(p.transit).toMatchObject({ turned: true, destinationShip: side });
        else expect(p.transit === null || !p.transit.turned && p.transit.destinationShip === there).toBe(true);
      }
      const across = ids.filter(id => who(c, id).shipId === there || who(c, id).transit?.phase === 'crossing' && !who(c, id).transit!.turned);
      const left = ids.filter(id => who(c, id).transit && who(c, id).transit!.phase !== 'crossing');
      run(c, 1.6);
      for (const id of ids) expect(who(c, id).shipId).toBe(across.includes(id) ? there : side);
      // Those who never stepped on are still at the rail, and go when there is another line.
      c.helm!.gap = BOARD_RANGE - 100;
      until(c, () => left.every(id => who(c, id).shipId === there), 30);
      for (const id of ids) if (!across.includes(id) && !left.includes(id)) expect(who(c, id)).toMatchObject({ shipId: side, transit: null });
    }
  });
  it('plays on from a checkpoint at every stage exactly as it would have', () => {
    const c = side === 'player' ? fight(hull) : fight('brigantine', hull, undefined, Math.max(5, planOf({ hullClass: hull }).vessel!.crew), 'board'), ids = party(c, side, 4);
    raise(c, side, ids, i => i);
    const seen = new Set<string>();
    for (let i = 0; i < 260 && !c.result; i++) {
      if (i === 150) for (const id of ids) queueRetreat(c, id);
      if (i === 70) cutLine(c, there);
      step(c, .1); sound(c);
      const stage = partyStatus(c, side), key = `${stage.line?.phase} ${stage.waiting.length} ${stage.crossing.map(p => [p.homeward, p.turned, p.share > .5].join()).join(' ')} ${stage.ashore.map(p => p.held).join()}`;
      if (seen.has(key) || c.result) continue;
      seen.add(key);
      const raw = snapshotBattle(c)!, a = reload(c), b = reload(c);
      expect(JSON.parse(snapshotBattle(a)!)).toEqual(JSON.parse(raw));
      a.paused = b.paused = false;
      for (let j = 0; j < 80; j++) { step(a, .1); void partyStatus(b, 'player'); void playerThreats(b); void helmStatus(b, 'enemy'); step(b, .1); }
      expect(state(b)).toBe(state(a));
      const live = structuredClone({ ...c, rng: null }) as unknown as Combat;
      live.rng = seeded(c.rng.state!()); live.effects = [];
      for (let j = 0; j < 80; j++) step(live, .1);
      expect(JSON.parse(state(a))).toEqual(JSON.parse(state(live)));
    }
    expect(seen.size).toBeGreaterThan(5);
  });
});

describe('both ways on one line', () => {
  it('brings people home before anyone else goes over', () => {
    const c = calm(fight('galleon')), rail = planOf(c.player).rail, far = planOf(c.enemy).rail, [a, b, d, e] = party(c, 'player', 4);
    clear(c, 'enemy');
    for (const id of [a, b]) put(c, who(c, id), 'enemy', far);
    for (const id of [d, e]) put(c, who(c, id), 'player', rail);
    raise(c, 'player', [d, e], 0);
    run(c, .5);
    queueRetreat(c, a); queueRetreat(c, b);
    const order: string[] = [];
    until(c, () => { for (const p of c.player.crew) if (p.transit?.phase === 'crossing' && !order.includes(p.id)) order.push(p.id); return order.length === 4; });
    expect(order).toEqual([a, b, d, e]);
    expect(partyStatus(c, 'player').crossing.map(p => p.homeward)).toEqual([true, false, false]);
    until(c, () => !joined(c));
    expect([a, b, d, e].map(id => who(c, id).shipId)).toEqual(['player', 'player', 'enemy', 'enemy']);
  });
  it('lets somebody come home while the hook is being made ready, and keeps boarders waiting for it', () => {
    const c = calm(fight('frigate')), [a, b] = party(c, 'player', 2);
    clear(c, 'enemy');
    put(c, who(c, b), 'enemy', planOf(c.enemy).rail); put(c, who(c, a), 'player', planOf(c.player).rail);
    raise(c, 'player', [a], 0); run(c, 1); expect(cutLine(c, 'enemy').ok).toBe(true);
    expect(boardingProblem(c, 'player')).toBe('The line was cut: another is ready in 12s');
    expect(queueRetreat(c, b).ok).toBe(true);
    run(c, .1);
    expect(who(c, b).transit?.phase).toBe('crossing');
    run(c, 2.9);
    expect(who(c, a).transit?.phase).toBe('staging');
    until(c, () => who(c, b).shipId === 'player', 1);
    until(c, () => who(c, a).shipId === 'enemy', 20);
  });
  it('waits for someone still walking up, unless they are called off', () => {
    const c = calm(fight('galleon')), [a, b] = party(c, 'player', 2), far = planOf(c.player).rows.at(-1)![0];
    clear(c, 'enemy');
    put(c, who(c, a), 'player', planOf(c.player).rail); put(c, who(c, b), 'player', far);
    raise(c, 'player', [a, b], 0);
    until(c, () => who(c, a).shipId === 'enemy');
    expect([joined(c), lines(c).length]).toEqual([true, 0]);
    run(c, 2);
    expect(joined(c)).toBe(true);
    const d = reload(c); d.paused = false;
    until(c, () => who(c, b).shipId === 'enemy');
    cancelBoard(d, b); sound(d);
    expect(joined(d)).toBe(false);
    expect(d.boarding.hooks.player.cooldown).toBe(BOARDING.cooldown);
  });
  it('holds the ships together until the last one is off, and the owner can let go', () => {
    const c = calm(fight('frigate')), ids = party(c, 'player', 5).slice(1), rail = planOf(c.player).rail;
    c.player.power = { cannons: 0, ward: 0, sails: 3, pumps: 0 }; c.enemy.power.sails = 0; clear(c, 'enemy');
    for (const id of ids) put(c, who(c, id), 'player', rail);
    raise(c, 'player', ids, 0);
    run(c, .1); setHelm(c, 'disengage'); const { gap } = c.helm!;
    run(c, 4.2);
    expect(c.helm!.gap).toBe(gap);
    expect(helmStatus(c, 'player')).toMatchObject({ canCut: true, problems: [{ kind: 'line' }] });
    const over = ids.filter(id => who(c, id).transit!.phase === 'crossing');
    expect(over.length).toBe(3);
    expect(cutLine(c, 'player').ok).toBe(true); sound(c);
    // One was more than half way over; the one at the rail goes back to work.
    expect(over.map(id => !!who(c, id).transit!.turned)).toEqual([false, true, true]);
    expect(who(c, ids[3])).toMatchObject({ transit: null, destination: postOf(who(c, ids[3])) });
    expect(c.boarding.hooks.player).toMatchObject({ queue: [], lost: 'cut' });
    run(c, 2);
    expect(c.helm!.gap).toBeGreaterThan(gap);
    expect(ids.map(id => who(c, id).shipId)).toEqual(['enemy', 'player', 'player', 'player']);
  });
  it('is never cut by its owner while somebody is coming home on it', () => {
    const c = calm(fight()), [, a, b] = party(c, 'player', 3);
    clear(c, 'enemy');
    put(c, who(c, a), 'enemy', planOf(c.enemy).rail); queueRetreat(c, a); run(c, .2);
    raise(c, 'player', [b], 0);
    expect(cutLine(c, 'player')).toEqual({ ok: false, reason: `${who(c, a).name} is coming home on that line` });
    until(c, () => who(c, a).shipId === 'player');
    expect(cutLine(c, 'player').ok).toBe(true);
  });
  it('turns someone going home back to the enemy rail before halfway, and lets them try again', () => {
    for (const [seconds, home] of [[1, false], [2, true]] as const) {
      const c = calm(fight()), a = who(c, 'nell');
      clear(c, 'enemy'); put(c, a, 'enemy', planOf(c.enemy).rail); queueRetreat(c, a.id); run(c, .1 + seconds);
      expect(cutLine(c, 'enemy').ok).toBe(true);
      expect(partyStatus(c, 'player').crossing[0]).toMatchObject({ homeward: home, turned: !home });
      until(c, () => a.transit?.phase !== 'crossing', 3);
      expect(a.shipId).toBe(home ? 'player' : 'enemy');
      until(c, () => a.shipId === 'player', 8);
    }
  });
});

describe('somebody goes down', () => {
  const four = () => { const c = calm(fight('galleon')), ids = party(c, 'player', 4); clear(c, 'enemy'); for (const id of ids) put(c, who(c, id), 'player', planOf(c.player).rail); raise(c, 'player', ids, 0); return { c, ids }; };
  it('at the rail: someone else takes the hook and the rest go', () => {
    for (const falls of [0, 2]) {
      const { c, ids } = four(); run(c, 1);
      who(c, ids[falls]).health = 0; run(c, .1);
      expect(c.boarding.hooks.player.line!.by).toBe(ids[falls ? 0 : 1]);
      expect(who(c, ids[falls])).toMatchObject({ transit: null, shipId: 'player', room: planOf(c.player).rail });
      until(c, () => ids.every((id, i) => i === falls || who(c, id).shipId === 'enemy'), 9);
    }
  });
  it('on the rope: they are hauled to the nearer rail and the line stays', () => {
    const { c, ids } = four(); run(c, 3.9);
    const [far, near] = ids.map(id => who(c, id));
    expect([shipUnder(far), shipUnder(near)]).toEqual(['enemy', 'player']);
    far.health = near.health = 0; run(c, .1);
    expect(far).toMatchObject({ shipId: 'enemy', room: planOf(c.enemy).rail, transit: null });
    expect(near).toMatchObject({ shipId: 'player', room: planOf(c.player).rail, transit: null });
    expect(joined(c)).toBe(true);
    until(c, () => ids.slice(2).every(id => who(c, id).shipId === 'enemy'), 9);
    expect(partyStatus(c, 'player')).toMatchObject({ ashore: expect.arrayContaining([expect.objectContaining({ id: ids[0], down: true })]), text: expect.stringContaining('1 down there') });
  });
});

describe('a landing that is met', () => {
  /** `guards` of hers at the rail, `boarders` of ours just over it, all bound for the bow. */
  const meet = (guards: number, boarders: number) => {
    const c = calm(fight('galleon', 'galleon')), { rail } = planOf(c.enemy), ids = party(c, 'player', boarders);
    c.enemy.crew.forEach((p, i) => { if (i < guards) put(c, p, 'enemy', rail); else p.health = 0; });
    for (const id of ids) { put(c, who(c, id), 'player', planOf(c.player).rail); }
    raise(c, 'player', ids, 14);
    until(c, () => ids.every(id => who(c, id).shipId === 'enemy'), 12);
    run(c, .1);
    return { c, ids, rail };
  };
  it('stops as many as there are defenders, and the rest walk in', () => {
    const { c, ids, rail } = meet(2, 3);
    const held = [...heldAtRail(c, 'enemy')].map(p => p.id);
    expect(held.length).toBe(2);
    for (const id of ids) expect(who(c, id)).toMatchObject(held.includes(id) ? { room: rail, travel: 0, objective: 14 } : { destination: 14 });
    expect(partyStatus(c, 'player').ashore.filter(p => p.held).map(p => p.goal)).toEqual([14, 14]);
    const c2 = reload(c); c2.paused = false;
    run(c, 5); run(c2, 5);
    expect(JSON.parse(state(c2)).player).toEqual(JSON.parse(state(c)).player);
    // They fight back: both sides are hurt.
    expect(c.enemy.crew.some(p => p.health > 0 && p.health < 100) && held.some(id => who(c, id).health < 100)).toBe(true);
  });
  it('lets them on to their own objective once the rail is clear', () => {
    const { c, ids, rail } = meet(1, 1), p = who(c, ids[0]);
    c.enemy.crew[0].health = 6;
    run(c, 1);
    expect(p).toMatchObject({ room: rail, objective: 14 });
    until(c, () => p.objective === undefined, 2);
    expect(p.destination).toBe(14);
    until(c, () => p.room === 14 && !p.travel, 20);
  });
  it('keeps them there against a new order, and says so', () => {
    const { c, ids, rail } = meet(1, 1), p = who(c, ids[0]);
    expect(applyOrder(c, ids, { kind: 'move', space: 3, ship: 'enemy' })[0]).toMatchObject({ ok: true, note: 'Kit will go on to enemy Rigging 2 once nobody holds them at the rail.' });
    run(c, .3);
    expect(p).toMatchObject({ room: rail, travel: 0, objective: 3 });
    // Back over the rail is always open.
    expect(queueRetreat(c, p.id).ok).toBe(true); run(c, .1);
    expect(p.transit?.phase).toBe('crossing');
    expect(p.objective).toBeUndefined();
  });
  it('lets them be told to hold the rail, and then they stay when it is clear', () => {
    const { c, ids, rail } = meet(1, 1), p = who(c, ids[0]), order = { kind: 'move', space: rail, ship: 'enemy' } as const;
    const told = [{ id: p.id, name: 'Kit', ok: true, note: 'Kit will hold enemy Harpoon and go no further.' }], before = state(c);
    expect(previewOrder(c, ids, order).people).toEqual(told);
    expect(state(c)).toBe(before);
    expect(applyOrder(c, ids, order)).toEqual(told);
    expect(p.objective).toBeUndefined();
    // Said once: they are settled there now.
    expect(applyOrder(c, ids, order)[0]).toMatchObject({ ok: false, note: 'Kit is already in enemy Harpoon.' });
    c.enemy.crew[0].health = 6;
    until(c, () => c.boarding.capture.enemy[rail].captured, 10);
    expect(p).toMatchObject({ room: rail, travel: 0 });
  });
  it('brings the Black Fin’s spare hands to her rail before the party lands, never her helmsman or her last gunner', () => {
    for (const hull of HULL_IDS) {
      const c = fight('galleon', hull), { helm, rail, stations } = planOf(c.enemy), ids = party(c, 'player', 4);
      c.enemy.power.cannons = c.player.power.cannons = 0; c.boarding.hooks.enemy.cooldown = BOARDING.cooldown;
      for (const id of ids) put(c, who(c, id), 'player', planOf(c.player).rail);
      raise(c, 'player', ids, helm!);
      const coming = () => c.enemy.crew.filter(p => p.job?.kind === 'repel' && p.job.room === rail);
      let most = 0;
      for (let i = 0; i < 50 && !c.player.crew.some(p => p.shipId === 'enemy'); i++) {
        step(c, .1); sound(c); most = Math.max(most, coming().length);
        expect(c.enemy.crew.some(p => p.destination === helm && !p.transit)).toBe(true);
        expect(c.enemy.crew.some(p => stations.cannons.includes(p.destination))).toBe(true);
      }
      expect(most).toBe(raidSize(c));
      expect(c.events.join(' ')).toMatch(/Enemy \w+ leaves .*: fighting boarders in Harpoon/);
    }
  });
});

describe('stations taken and retaken', () => {
  it.each(HULL_IDS)('the wheel of the %s', hull => {
    const c = calm(fight(hull)), { helm, rail } = planOf(c.player), [a, b] = c.enemy.crew, kit = who(c, 'kit');
    for (const p of c.player.crew) if (p !== kit) put(c, p, 'player', planOf(c.player).rows.at(-1)![0]);
    put(c, kit, 'player', helm!); kit.health = 20;
    for (const p of [a, b]) put(c, p, 'enemy', planOf(c.enemy).rail);
    queueBoard(c, a.id, helm!); queueBoard(c, b.id, rail);
    until(c, () => c.boarding.capture.player[helm!].captured, 40);
    expect(helmStatus(c, 'player')!.problems[0].kind).toBe('captured');
    expect(c.boarding.capture.player[rail].captured).toBe(true);
    expect(boardingProblem(c, 'player')).toBe('Boarders hold our rail: drive them off first');
    // An order still stands, but no hook leaves a rail that is theirs.
    const rook = who(c, 'rook'); queueBoard(c, rook.id, 0); b.health = 100; rook.health = 100;
    until(c, () => rook.room === rail && !rook.travel, 20); run(c, 1);
    expect(joined(c)).toBe(false);
    b.health = .1; run(c, .3);
    expect(joined(c)).toBe(true);
    cancelBoard(c, rook.id); a.health = 30;
    for (const id of ['nell', 'vesper']) moveCrewById(c, id, 'player', helm!);
    until(c, () => !!helmsman(c, 'player'), 40);
    expect(c.boarding.capture.player[helm!].captured).toBe(false);
    expect(setHelm(c, 'close').ok).toBe(true);
  });
  it('withdraws whoever is left, on their feet', () => {
    const c = calm(fight('frigate')), ids = party(c, 'player', 4), gun = planOf(c.enemy).stations.cannons[0];
    clear(c, 'enemy');
    for (const id of ids) put(c, who(c, id), 'player', planOf(c.player).rail);
    raise(c, 'player', ids, gun);
    until(c, () => c.boarding.capture.enemy[gun].captured, 40);
    who(c, ids[1]).health = 0; run(c, .1);
    const told = applyOrder(c, ids, { kind: 'retreat' });
    expect(told.map(o => o.ok)).toEqual([true, false, true, true]);
    until(c, () => [0, 2, 3].every(i => who(c, ids[i]).shipId === 'player'), 40);
    expect(c.boarding.capture.enemy[gun].captured).toBe(false);
    expect(partyStatus(c, 'player').ashore.map(p => [p.id, p.down])).toEqual([[ids[1], true]]);
  });
});

describe('the Black Fin’s raid', () => {
  /** She means to board (#80), so her party is told off as soon as she is in range. */
  const raid = (hull: HullId, enemy: HullId, enemyCrew?: number) => fight(hull, enemy, undefined, enemyCrew, 'board');
  it.each(HULL_IDS)('sends all she can spare from the %s, and says so in time', hull => {
    const c = raid('brigantine', hull), { helm, stations, rail } = planOf(c.enemy), size = hull === 'galleon' ? 3 : 2;
    c.player.power.cannons = c.enemy.power.cannons = 0;
    until(c, () => waiting(c, 'enemy').length > 0, 5);
    const from = c.elapsed, going = waiting(c, 'enemy').map(p => p.id);
    expect(going.length).toBe(size);
    // One place each: the nearest gun with somebody at it, then the wheel. The deck gun stands idle.
    expect(new Set(waiting(c, 'enemy').map(p => p.transit!.destinationRoom)).size).toBe(2);
    expect(playerThreats(c)[0]).toMatchObject({ kind: 'hook', mustering: true, count: size, room: planOf(c.player).rail, heading: 'Cannons and Helm' });
    expect(threatText(playerThreats(c)[0])).toContain(`Enemy party of ${size} is mustering to board at your Harpoon`);
    expect(helmsman(c, 'enemy')).not.toBe(null);
    expect(c.enemy.crew.some(p => !p.transit && stations.cannons.includes(p.room))).toBe(true);
    until(c, () => c.enemy.crew.some(p => p.shipId === 'player'), 20);
    expect(c.elapsed - from).toBeGreaterThan(BOARDING.attach + BOARDING.cross - .01);
    expect(who(c, going[0]).post).toBe(rail);
    expect(c.enemy.crew.find(p => p.post === helm)!.shipId).toBe('enemy');
  });
  it('goes alone when only the helm and one gun would be left', () => {
    const c = raid('brigantine', 'frigate', 3);
    c.player.power.cannons = c.enemy.power.cannons = 0;
    until(c, () => waiting(c, 'enemy').length > 0, 5);
    expect(waiting(c, 'enemy').length).toBe(1);
  });
  it.each(HULL_IDS)('never takes the last gunner of the %s when whoever keeps her rail is down', hull => {
    const c = raid('brigantine', hull), { helm, stations, rail } = planOf(c.enemy);
    c.player.power.cannons = c.enemy.power.cannons = 0;
    c.enemy.crew.find(p => postOf(p) === rail)!.health = 0;
    until(c, () => waiting(c, 'enemy').length > 0, 5);
    expect(waiting(c, 'enemy').length).toBe(hull === 'sloop' ? 1 : raidSize(c));
    expect(waiting(c, 'enemy').some(p => postOf(p) === helm || p.id === 'enemy-1')).toBe(false);
    for (let i = 0; i < 100; i++) {
      step(c, .1); sound(c);
      expect(c.enemy.crew.some(p => p.health > 0 && !p.transit && p.shipId === 'enemy' && stations.cannons.includes(p.room))).toBe(true);
      expect(helmsman(c, 'enemy')).not.toBe(null);
    }
  });
  it('is not sent at all with nobody to spare, and she keeps her distance', () => {
    const c = raid('brigantine', 'frigate', 3);
    c.player.power.cannons = c.enemy.power.cannons = 0;
    c.enemy.crew.find(p => postOf(p) === planOf(c.enemy).rail)!.health = 0;
    for (let i = 0; i < 100; i++) { step(c, .1); sound(c); expect(waiting(c, 'enemy')).toEqual([]); }
    c.helm!.gap = 900; run(c, 3);
    expect(helmStatus(c, 'enemy')!.order).not.toBe('close');
  });
  it.each(HULL_IDS)('from the %s is not called off by a hook that is thrown and pulled back', hull => {
    const c = raid('galleon', hull), rail = planOf(c.player).rail, ids = party(c, 'player', 4);
    c.player.power.cannons = c.enemy.power.cannons = 0;
    for (const id of ids) put(c, who(c, id), 'player', rail);
    until(c, () => waiting(c, 'enemy').length > 0, 5);
    const going = waiting(c, 'enemy').map(p => p.id);
    // Three throws in a row, each called back just before it catches: free for us, and no concern of hers.
    for (let throws = 0; throws < 3; throws++) {
      raise(c, 'player', ids, 0);
      until(c, () => ids.some(id => who(c, id).transit?.phase === 'attachment' && who(c, id).transit!.remaining < .15), 5);
      expect(c.enemy.crew.some(p => p.job?.kind === 'repel')).toBe(false);
      applyOrder(c, ids, { kind: 'retreat' });
      expect(c.boarding.hooks.player.cooldown).toBe(0);
    }
    until(c, () => going.every(id => c.enemy.crew.find(p => p.id === id)!.shipId === 'player'), 20);
  });
  it('goes on when our party is coming the other way, and only hands without boarding orders go to meet it', () => {
    const c = raid('galleon', 'galleon'), ids = party(c, 'player', 4), rail = planOf(c.enemy).rail;
    c.player.power.cannons = c.enemy.power.cannons = 0;
    for (const id of ids) put(c, who(c, id), 'player', planOf(c.player).rail);
    until(c, () => waiting(c, 'enemy').length > 0, 5);
    const going = waiting(c, 'enemy').map(p => p.id);
    raise(c, 'player', ids, 0);
    until(c, () => c.enemy.crew.some(p => p.job?.kind === 'repel' && p.job.room === rail), 5);
    expect(c.player.crew.some(p => p.shipId === 'enemy')).toBe(false);
    expect(going.every(id => { const p = who(c, id); return p.transit || p.shipId === 'player'; })).toBe(true);
  });
  it('counts three on the way over once each', () => {
    const c = calm(fight('brigantine', 'galleon')), ids = party(c, 'enemy', 3), rail = planOf(c.enemy).rail;
    for (const id of ids) put(c, who(c, id), 'enemy', rail);
    raise(c, 'enemy', ids, i => [0, 6, 6][i]);
    const said = new Set<string>();
    until(c, () => { for (const t of playerThreats(c)) said.add(threatText(t).replace(/\d+\.\ds/g, 'Ns')); return ids.every(id => who(c, id).shipId === 'player'); });
    expect([...said]).toEqual(expect.arrayContaining([
      '⚠ Enemy hook on your Harpoon · 3 boarders, first lands in Ns, heading for Helm and Cannons. Send crew to Harpoon.',
      '⚠ 1 boarder crossing to your Harpoon, 2 more to follow · lands in Ns, heading for Helm and Cannons. Send crew to Harpoon.',
      '⚠ 3 boarders crossing to your Harpoon · first lands in Ns, heading for Helm and Cannons. Send crew to Harpoon.',
      '⚠ Wake is fighting in your Harpoon, heading for Helm. Keep crew there to stop them.',
    ]));
  });
  it('lets go of a party that is coming when she runs', () => {
    const c = fight('frigate'), ids = party(c, 'player', 4);
    c.player.power.cannons = c.enemy.power.cannons = 0; c.enemy.hull = c.enemy.maxHull * .29;
    for (const id of ids) put(c, who(c, id), 'player', planOf(c.player).rail);
    raise(c, 'player', ids, 0);
    until(c, () => c.boarding.hooks.player.lost === 'cut', 6);
    expect(ids.some(id => who(c, id).transit?.phase === 'staging')).toBe(true);
  });
});

describe('when the battle ends', () => {
  /** Two of ours on her deck, one more half way over and two of hers on ours. */
  const mixed = () => {
    const c = calm(fight('frigate')), [a, b, d] = party(c, 'player', 3), [x, y] = c.enemy.crew.slice(1);
    put(c, who(c, a), 'enemy', 2); put(c, who(c, b), 'enemy', 1); who(c, b).health = 0;
    put(c, who(c, d), 'player', planOf(c.player).rail); put(c, x, 'player', 5); put(c, y, 'player', 6);
    raise(c, 'player', [d], 3); run(c, 4);
    expect(riders(c, 'player').map(p => p.id)).toEqual([d]);
    return { c, ours: [a, b, d], theirs: [x.id, y.id] };
  };
  it('says what became of everyone away, once each', () => {
    for (const [result, ours, theirs] of [['win', 'home', 'lost'], ['lose', 'lost', 'home'], ['escaped', 'left', 'left']] as const) {
      const { c, ours: a, theirs: b } = mixed();
      expect(awayAtEnd(c)).toEqual([]);
      if (result === 'win') c.enemy.hull = 0; else if (result === 'lose') c.player.hull = 0;
      else { c.helm!.gap = ESCAPE_GAP; steer(c, 'enemy', 'disengage'); }
      step(c, .1);
      expect(c.result).toBe(result);
      const away = awayAtEnd(c);
      expect(away.filter(p => p.faction === 'player').map(p => [p.id, p.ship, p.fate])).toEqual(a.map(id => [id, 'enemy', ours]));
      expect(away.filter(p => p.faction === 'enemy').map(p => [p.id, p.ship, p.fate])).toEqual(b.map(id => [id, 'player', theirs]));
      expect(new Set(away.map(p => p.id)).size).toBe(away.length);
      expect(c.helm!.leftBehind.length).toBe(result === 'escaped' ? 5 : 0);
      if (result === 'win') { expect(allCrew(c).every(p => p.shipId === p.faction && !p.transit && p.objective === undefined)).toBe(true); expect(joined(c)).toBe(false); }
      expect(boardingProblem(c, 'player')).toBe('The battle is over');
      const frozen = state(c); step(c, .1); expect(state(c)).toBe(frozen);
    }
  });
  it('names nobody when everyone is aboard', () => { const c = calm(fight()); c.enemy.hull = 0; step(c, .1); expect(awayAtEnd(c)).toEqual([]); });
});

describe('orders and what they say', () => {
  it('previews a party without a word about one at a time, and warns when nobody can go now', () => {
    const c = calm(fight('frigate')), ids = party(c, 'player', 4).slice(1), order = { kind: 'board', space: 3 } as const;
    expect(previewOrder(c, ids, order).warnings.some(w => /one at a time|Too far/.test(w))).toBe(false);
    c.helm!.gap = 900;
    const before = state(c), plan = previewOrder(c, ids, order);
    expect(plan.warnings).toContain('Too far to board: the ships must be closer');
    expect(state(c)).toBe(before);
    expect(applyOrder(c, ids, order)).toEqual(plan.people);
    // They muster all the same, and wait.
    run(c, 15);
    expect(partyStatus(c, 'player')).toMatchObject({ line: null, waiting: ids.map(id => ({ id, ready: true, homeward: false, goal: 3 })), text: '3 at or going to the rail.' });
    expect(crewList(c).filter(r => ids.includes(r.id)).every(r => r.state === 'boarding' && r.space === planOf(c.player).rail)).toBe(true);
  });
  it('promises nobody a place in the line: whoever stands at the rail first goes first', () => {
    const c = calm(fight()), { rail } = planOf(c.player), near = c.player.crew.find(p => postOf(p) === rail)!, far = who(c, 'vesper');
    expect(applyOrder(c, [far.id, near.id], { kind: 'board', space: 0 }).map(o => o.note)).toEqual([
      'Vesper goes to the rail to board enemy Helm.', 'Nell goes to the rail to board enemy Helm, along with 1 other.']);
    until(c, () => riders(c, 'player').length > 0, 10);
    expect(riders(c, 'player')).toEqual([near]);
    until(c, () => far.shipId === 'enemy' && near.shipId === 'enemy', 20);
    expect(applyOrder(c, [far.id, near.id], { kind: 'retreat' }).map(o => o.note.replace(/leaves the fight and /, ''))).toEqual([
      'Vesper comes home over the enemy rail.', 'Nell comes home over the enemy rail, along with 1 other.']);
  });
  it('changes one target in the line without moving anybody', () => {
    const c = calm(fight('frigate')), ids = party(c, 'player', 3);
    for (const id of ids) put(c, who(c, id), 'player', planOf(c.player).rail);
    raise(c, 'player', ids, 0); run(c, 1);
    const { queue, line } = structuredClone(c.boarding.hooks.player), before = state(c);
    previewOrder(c, [ids[0]], { kind: 'board', space: 7 }); previewOrder(c, ids, { kind: 'retreat' });
    expect(state(c)).toBe(before);
    applyOrder(c, [ids[0]], { kind: 'board', space: 7 });
    expect(c.boarding.hooks.player).toMatchObject({ queue, line });
    expect(who(c, ids[0]).transit).toMatchObject({ destinationRoom: 7, phase: 'attachment' });
  });
});

describe('party checkpoints', () => {
  const saved = (seconds = 3.5) => {
    const c = calm(fight('galleon')), ids = party(c, 'player', 5);
    clear(c, 'enemy');
    for (const id of ids) put(c, who(c, id), 'player', planOf(c.player).rail);
    raise(c, 'player', ids, 0); run(c, seconds);
    return JSON.parse(snapshotBattle(c)!);
  };
  const hook = (v: any) => v.boarding.hooks.player;
  it.each<[string, (v: any) => void]>([
    ['a line for nobody', v => { hook(v).queue = []; for (const p of v.player.crew) p.transit = null; }],
    ['a rope with nothing holding it', v => { delete hook(v).line; }],
    ['someone in the queue and on the rope', v => { hook(v).queue.push(v.player.crew[0].id); }],
    ['someone waiting in no queue', v => { hook(v).queue.pop(); }],
    ['someone queued twice', v => { hook(v).queue.push(hook(v).queue[0]); }],
    ['five on the rope', v => { hook(v).queue = []; for (const p of v.player.crew.slice(0, 5)) Object.assign(p.transit, { phase: 'crossing', remaining: 1 }); }],
    ['a stranger’s line', v => { hook(v).line.by = 'enemy-0'; }], ['a negative age', v => { hook(v).line.age = -1; }], ['a long wait to step on', v => { hook(v).line.next = 5; }],
    ['the voyage’s hook', v => { hook(v).active = hook(v).queue.shift(); }], ['a line across open water', v => { v.helm.gap = 900; }],
    ['a line lost while it is there', v => { hook(v).lost = 'cut'; }], ['an unknown loss', v => { delete hook(v).line; hook(v).queue = []; for (const p of v.player.crew) p.transit = null; Object.assign(hook(v), { cooldown: 5, lost: 'eaten' }); }],
    ['an objective at home', v => { v.player.crew[6].objective = 3; }], ['the fallen on the rope', v => { v.player.crew[0].health = 0; }],
    ['somebody already away for good', v => { v.helm.away = [{ id: 'nell' }]; }], ['a version too old', v => { v.version = 1; }],
  ])('refuses %s', (_, spoil) => {
    const v = saved();
    expect(restoreBattle(JSON.stringify(v)).status).toBe('ok');
    spoil(v);
    expect(restoreBattle(JSON.stringify(v)).status).toBe('invalid');
  });
  it('refuses two throwing one hook, and a hook out of step with its thrower', () => {
    for (const spoil of [(v: any) => { Object.assign(v.player.crew[1].transit, { phase: 'attachment', remaining: 1 }); }, (v: any) => { hook(v).line.age = 0; }, (v: any) => { hook(v).line.by = v.player.crew[1].id; }]) {
      const v = saved(1);
      expect(restoreBattle(JSON.stringify(v)).status).toBe('ok');
      spoil(v);
      expect(restoreBattle(JSON.stringify(v)).status).toBe('invalid');
    }
  });
});

describe('anything the captain might do', () => {
  it.each(HULL_IDS)('keeps everyone in one place aboard the %s', hull => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 5; seed++) {
      const dice = seeded(seed * 97 + hull.length), pick = (n: number) => Math.floor(dice() * n), c = fight(hull, HULL_IDS[seed % 4], undefined, undefined, seed % 2 ? 'board' : 'guns');
      c.rng = seeded(seed); if (seed % 3 === 0) c.boarding.aiEnabled = false; if (seed % 2) c.player.power.cannons = 0;
      for (let i = 0; i < 700 && !c.result; i++) {
        for (let n = pick(4) ? 0 : 1 + pick(4); n > 0; n--) {
          const side = c.boarding.aiEnabled || pick(2) ? 'player' : 'enemy', crew = c[side].crew, p = crew[pick(crew.length)], there = c[other(side)];
          const roll = pick(20);
          if (roll < 8) queueBoard(c, p.id, pick(there.rooms.length));
          else if (roll < 12) queueRetreat(c, p.id);
          else if (roll < 14) cancelBoard(c, p.id);
          else if (roll < 16) moveCrewById(c, p.id, p.shipId, pick(c[p.shipId].rooms.length));
          else if (roll === 16 && !pick(4)) cutLine(c, pick(2) ? 'player' : 'enemy');
          else if (roll === 17 && !pick(6)) c.helm!.gap = 300 + pick(500);
          else if (roll === 18 && !pick(5)) p.health = pick(3) ? 100 : 0;
          else if (roll === 19) setHelm(c, pick(2) ? 'close' : 'maintain');
          // Struck down by hand here, they let go on the next tick.
          if (allCrew(c).every(q => q.health > 0 || !q.transit && q.objective === undefined)) sound(c);
        }
        step(c, .1); sound(c);
        for (const side of SIDES) {
          if (riders(c, side).length === PARTY.rope) seen.add('full rope');
          if (c[side].crew.some(p => p.transit?.turned)) seen.add('turned back');
          if (c[side].crew.some(p => p.objective !== undefined)) seen.add('held');
          if (c.boarding.hooks[side].lost) seen.add(c.boarding.hooks[side].lost!);
        }
        if (i % 9 === 0 && !c.result) { const raw = snapshotBattle(c)!; expect(JSON.parse(snapshotBattle(reload(c))!)).toEqual(JSON.parse(raw)); }
      }
    }
    expect([...seen].sort()).toEqual(['cut', 'full rope', 'held', 'range', 'turned back']);
  });
});

describe('the voyage', () => {
  /** FNV-1a over everything two voyage battles do. The Pale Sovereign's number was taken before parties existed, the Black Fin's again for #16. */
  it.each([['the Black Fin', false, '8e2ab3c7'], ['the Pale Sovereign', true, '10777ac2']] as const)('plays exactly as recorded against %s', (_, ghost, recorded) => {
    let h = 0x811c9dc5;
    const add = (s: string) => { for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0; };
    for (const [seed, deck] of ghost ? [[9, false], [40, true]] as const : [[3, false], [21, true]] as const) {
      const ship = makeShip(); if (deck) ship.expanded = true;
      const c = createCombat(ship, ghost, seeded(seed)); c.paused = false;
      for (let i = 0; i < 1500 && !c.result; i++) {
        const ids = c.player.crew.map(p => p.id);
        if (i % 170 === 20) for (const id of ids.slice(0, 2)) queueBoard(c, id, i % 6);
        if (i % 170 === 34) cancelBoard(c, ids[1]);
        if (i % 170 === 110) for (const id of ids) queueRetreat(c, id);
        if (i % 170 === 150) moveCrewById(c, ids[2], 'player', i % 6);
        step(c, .1);
        if (i % 5 === 0) add(JSON.stringify({ ...c, rng: c.rng.state!() }) + playerThreats(c).map(threatText).join() + allCrew(c).length);
      }
      add(JSON.stringify(cuesSince(c, 0)));
    }
    expect(h.toString(16)).toBe(recorded);
  });
});
