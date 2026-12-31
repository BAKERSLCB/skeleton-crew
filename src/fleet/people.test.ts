import { describe, expect, it } from 'vitest';
import { moveCrewById, queueBoard, queueRetreat } from '../boarding';
import { step, type Combat } from '../combat';
import { H, W } from '../explore/ships';
import { createFleetCombat, createHeist, makeFleetShip } from '../fleet-battle';
import { atChest, chestRoom } from '../cargo-raid';
import { steer } from '../helm';
import { HULL_IDS, planOf, type HullId } from '../plans';
import { along, between, Cast, type Pose } from './people';

const setup = (hull: HullId, crew?: number) => {
  const c = createFleetCombat(makeFleetShip(hull, crew)); c.paused = false;
  c.boarding.aiEnabled = false; c.player.power.cannons = c.enemy.power.cannons = 0; steer(c, 'enemy', 'maintain');
  return { c, cast: new Cast({ player: planOf(c.player).vessel!, enemy: planOf(c.enemy).vessel! }) };
};
const who = (c: Combat, id: string) => c.player.crew.find(p => p.id === id)!;
const find = (poses: Pose[], id: string) => poses.find(p => p.id === id)!;

it('keeps the two thieves and the guard visible on opposite sides of Cargo', () => {
  const c = createHeist('brigantine'), room = chestRoom(c);
  const cast = new Cast({ player: planOf(c.player).vessel!, enemy: planOf(c.enemy).vessel! });
  for (const id of ['nell', 'vesper']) queueBoard(c, id, room);
  c.paused = false;
  for (let i = 0; i < 400 && c.raid!.chest.state !== 'carried'; i++) {
    step(c, .1); cast.update(c, .1);
  }
  const { party, guards } = atChest(c);
  expect(party).toHaveLength(2); expect(guards).toHaveLength(1);
  const [a, b, guard] = [...party, ...guards].map(p => find(cast.poses, p.id));
  expect(Math.abs(a.x - b.x)).toBeGreaterThan(90);
  for (const p of [a, b]) {
    expect(p.x - guard.x).toBeGreaterThan(120);
    expect(p.facing).toBe(-guard.facing);
    queueRetreat(c, p.id);
  }
  // The returning pair share a ladder. They can still be distinguished between landings.
  let together = false, separate = false;
  for (let i = 0; i < 80 && !c.result; i++) {
    step(c, .1); const poses = cast.update(c, .1);
    const first = find(poses, a.id), second = find(poses, b.id);
    if (first.room === second.room && first.action === 'climb' && second.action === 'climb') {
      expect(first.x).toBe(second.x);
      together = true;
      if (Math.abs(first.y - second.y) > 55) separate = true;
    }
  }
  expect(together && separate).toBe(true);
});

describe.each(HULL_IDS)('%s crew on deck', hull => {
  it('gives everyone in a crowded ship a place of their own', () => {
    const { c, cast } = setup(hull, 24);
    const poses = cast.update(c, 0).filter(p => p.faction === 'player');
    const spots = new Map<string, Set<number>>();
    for (const p of poses) {
      const set = spots.get(String(p.room)) ?? new Set(); set.add(p.x); spots.set(String(p.room), set);
      expect(Math.floor(p.x / W) + planOf(c.player).cols * planOf(c.player).spaces[p.room].row).toBe(p.room);
    }
    expect([...spots.values()].reduce((n, s) => n + s.size, 0)).toBe(24);
  });
  it('walks the longest route without a jump and only changes deck on a ladder', () => {
    const { c, cast } = setup(hull), plan = planOf(c.player), far = plan.rows.at(-1)!.at(-1)!;
    cast.update(c, 0);
    moveCrewById(c, 'kit', 'player', far);
    let last = find(cast.poses, 'kit'), climbs = 0;
    for (let i = 0; i < 200; i++) {
      // Change their mind half way, twice.
      if (i === 25) moveCrewById(c, 'kit', 'player', plan.helm!);
      if (i === 33) moveCrewById(c, 'kit', 'player', far);
      step(c, .1);
      const now = find(cast.update(c, .1), 'kit');
      expect(Math.hypot(now.x - last.x, now.y - last.y)).toBeLessThan(72);
      if (now.action === 'climb') { climbs++; expect(now.x % W).toBeCloseTo(72, 5); }
      last = now;
    }
    expect(climbs).toBeGreaterThan(0);
    expect(last.room).toBe(far);
    expect(last.action).not.toBe('walk');
  });
  it('shows a boarder leaving the rail, on the line and ashore, once each', () => {
    const { c, cast } = setup(hull);
    for (const p of c.enemy.crew) if (p.id !== 'enemy-0') p.health = 0;
    cast.update(c, 0);
    queueBoard(c, 'rook', planOf(c.enemy).stations.cannons.at(-1)!);
    const seen: string[] = [];
    let crossed = -1;
    for (let i = 0; i < 260; i++) {
      step(c, .1);
      const all = cast.update(c, .1).filter(p => p.id === 'rook'), [p] = all;
      expect(all.length).toBe(1);
      const at = p.action === 'cross' ? 'line' : p.ship;
      if (at === 'line') { expect(p.x).toBeGreaterThanOrEqual(crossed); crossed = p.x; }
      if (seen.at(-1) !== at) seen.push(at);
    }
    expect(seen).toEqual(['player', 'line', 'enemy']);
  });
  it('starts and ends a crossing at the rail, on both ships', () => {
    const { c, cast } = setup(hull), rail = { player: planOf(c.player).cols * W - 63, enemy: planOf(c.enemy).cols * W - 63 };
    c.boarding.aiEnabled = true;
    cast.update(c, 0);
    queueBoard(c, 'nell', planOf(c.enemy).rail);
    let last = new Map(cast.poses.map(p => [p.id, p])), crossings = 0;
    for (let i = 0; i < 900; i++) {
      step(c, .1);
      if (who(c, 'nell').shipId === 'enemy' && !who(c, 'nell').transit) queueRetreat(c, 'nell');
      const now = new Map(cast.update(c, .1).map(p => [p.id, p]));
      for (const [id, p] of now) {
        const was = last.get(id)!, leaving = p.action === 'cross' && was.action !== 'cross', landing = p.action !== 'cross' && was.action === 'cross' && p.action !== 'down';
        if (leaving || landing) { crossings++; const deck = leaving ? was : p; expect(rail[deck.ship] - deck.x).toBeLessThan(130); }
      }
      last = now;
    }
    expect(crossings).toBeGreaterThan(1);
  });
  it('leaves someone who falls where they were', () => {
    const { c, cast } = setup(hull), plan = planOf(c.player);
    cast.update(c, 0);
    moveCrewById(c, 'kit', 'player', plan.rail);
    for (let i = 0; i < 17; i++) { step(c, .1); cast.update(c, .1); }
    const was = find(cast.poses, 'kit');
    who(c, 'kit').health = 0;
    step(c, .1);
    const now = find(cast.update(c, .1), 'kit');
    expect(now.action).toBe('down');
    expect(Math.hypot(now.x - was.x, now.y - was.y)).toBeLessThan(150);
  });
});

it('puts the ladder in the middle of a change of deck', () => {
  const a = { x: 300, y: 0 }, b = { x: 200, y: H };
  expect(along(a, b, 72, 0)).toMatchObject(a);
  expect(along(a, b, 72, 1)).toMatchObject({ x: 200, y: H });
  expect(along(a, b, 72, .5)).toMatchObject({ x: 72, climbing: true });
});
it('never smooths a person from one ship to the other', () => {
  const p = { id: 'kit', ship: 'player', x: 100, y: 0, action: 'idle' } as Pose;
  expect(between(p, { ...p, x: 120 }, .5).x).toBe(110);
  expect(between(p, { ...p, ship: 'enemy', x: 120 }, .5).x).toBe(120);
});
it('reads the battle without changing it', () => {
  const one = setup('galleon'), two = setup('galleon');
  for (let i = 0; i < 200; i++) { step(one.c, .1); step(two.c, .1); two.cast.update(two.c, .1); two.cast.update(two.c, 0); }
  expect(JSON.stringify(two.c)).toBe(JSON.stringify(one.c));
});
