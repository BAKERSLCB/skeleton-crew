import { describe, expect, it } from 'vitest';
import { soundRooms, type Pirate } from './combat';
import { roomDistance as legacyDistance, planRoute, STEP_SECONDS, walk, walkTo } from './movement';
import { makeFleetShip } from './fleet-battle';
import { HULL_IDS, HULL_PLANS, neighbours, planDistance, planOf, spaceName, validLocation, VOYAGE_PLAN, WORKING_PLAN } from './plans';

describe('hull plans (#85)', () => {
  it('match the approved table', () => {
    expect(HULL_IDS.map(id => { const p = HULL_PLANS[id]; return [id, p.vessel!.name, p.cols, p.rows.length, p.spaces.length, p.vessel!.crew]; })).toEqual([
      ['sloop', 'Kestrel', 3, 2, 6, 4], ['brigantine', 'Wayward', 4, 3, 12, 6], ['frigate', 'Tempest', 5, 4, 20, 10], ['galleon', 'Crownfall', 7, 4, 28, 14],
    ]);
  });
  it('leave out what a hull does not have', () => {
    expect(HULL_PLANS.sloop.stations).toEqual({ cannons: [4], ward: [], sails: [1], pumps: [] });
    expect(HULL_PLANS.galleon.stations.cannons).toEqual([2, 4, 5, 9, 11, 12]);
    expect(HULL_PLANS.galleon.stations.pumps).toEqual([24, 27]);
  });
  it('number repeats so an order can name one', () => {
    const ship = makeFleetShip('galleon');
    expect([9, 11, 12].map(id => spaceName(ship, id))).toEqual(['Cannons 1', 'Cannons 2', 'Cannons 3']);
    expect(spaceName(ship, 0)).toBe('Helm');
    expect(new Set(planOf(ship).spaces.map(s => s.name)).size).toBe(28);
  });
  it('keep the voyage plans exactly as they were', () => {
    expect(VOYAGE_PLAN.rooms).toBe(6);
    expect(WORKING_PLAN.rooms).toBe(6);
    expect(WORKING_PLAN.rows).toEqual([[8, 7, 6], [0, 1, 2], [3, 4, 5]]);
    expect(validLocation({}, 6)).toBe(false);
    expect(validLocation({ expanded: true }, 6)).toBe(true);
    expect(legacyDistance(6, 3)).toBe(4);
  });
});

describe.each(HULL_IDS)('%s routes', hull => {
  const plan = HULL_PLANS[hull], rooms = soundRooms(plan.rooms);
  it('join every space by steps that work both ways', () => {
    for (const { id } of plan.spaces) for (const n of neighbours(plan, id)) {
      expect(planDistance(plan, id, n)).toBe(1);
      expect(neighbours(plan, n)).toContain(id);
    }
  });
  it('have a ladder in every column between every pair of decks', () => {
    for (let row = 1; row < plan.rows.length; row++) for (let col = 0; col < plan.cols; col++) {
      expect(neighbours(plan, plan.rows[row][col])).toContain(plan.rows[row - 1][col]);
    }
  });
  it('take the shortest way between any two spaces, one neighbour at a time', () => {
    for (const a of plan.spaces) for (const b of plan.spaces) {
      const route = planRoute(rooms, a.id, b.id, undefined, plan);
      expect(route.length).toBe(planDistance(plan, a.id, b.id));
      route.forEach((id, i) => expect(neighbours(plan, i ? route[i - 1] : a.id)).toContain(id));
    }
  });
  it('walk the longest route in the time its steps take, and retrace a step when turned back', () => {
    const from = plan.rows.at(-1)![0], to = plan.rows[0].at(-1)!, p = { ...makeFleetShip(hull).crew[0], room: from, destination: from } as Pirate;
    walkTo(rooms, p, to, plan);
    const visited = [from];
    let ticks = 0;
    while (p.travel > 0 && ticks++ < 1000) { walk(rooms, p, .1, plan); if (visited.at(-1) !== p.room) visited.push(p.room); }
    expect(visited.length).toBe(plan.cols + plan.rows.length - 1);
    expect(ticks * .1).toBeCloseTo(STEP_SECONDS * (visited.length - 1), 5);
    walkTo(rooms, p, from, plan);
    for (let i = 0; i < 6; i++) walk(rooms, p, .1, plan);
    walkTo(rooms, p, to, plan);
    expect(p.travel).toBeCloseTo(.6);
    expect(p.backtrack).toBeDefined();
  });
});
