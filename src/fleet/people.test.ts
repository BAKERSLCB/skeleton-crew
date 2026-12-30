import { describe, expect, it } from 'vitest';
import { moveCrewById, queueBoard } from '../boarding';
import { step } from '../combat';
import { H, W } from '../explore/ships';
import { createFleetCombat, makeFleetShip } from '../fleet-battle';
import { HULL_IDS, planOf, type HullId } from '../plans';
import { along, between, Cast, type Pose } from './people';

const setup = (hull: HullId, crew?: number) => {
  const c = createFleetCombat(makeFleetShip(hull, crew)); c.paused = false;
  c.boarding.aiEnabled = false; c.player.power.cannons = c.enemy.power.cannons = 0;
  return { c, cast: new Cast({ player: planOf(c.player).vessel!, enemy: planOf(c.enemy).vessel! }) };
};
const find = (poses: Pose[], id: string) => poses.find(p => p.id === id)!;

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
