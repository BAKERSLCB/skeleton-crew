import { describe, expect, it } from 'vitest';
import { fleet } from '../horizon/fleet';
import { bayAnchors, boardingRail, hullBounds, ladders, type Point } from './anchors';
import { Company } from './crew';
import { launchLook, mountBays, oarBays } from './look';
import { H, W } from './ships';

const isPoint = (v: unknown): v is Point => !!v && typeof v === 'object' && 'x' in v && 'y' in v;
function points(v: unknown): Point[] {
  if (isPoint(v)) return [v];
  return v && typeof v === 'object' ? Object.values(v).flatMap(points) : [];
}

describe.each(fleet)('$type anchors', ship => {
  const box = hullBounds(ship), look = launchLook(ship);
  const inside = ({ x, y }: Point) => {
    expect(x).toBeGreaterThan(box.left); expect(x).toBeLessThan(box.right);
    expect(y).toBeGreaterThan(box.top); expect(y).toBeLessThan(box.bottom);
  };

  it('keeps every contact point inside the drawn hull', () => {
    points(boardingRail(ship)).forEach(inside);
    for (const bay of ship.rooms) for (const beat of ['still', 0, .25, .5, .75] as const) {
      const found = bayAnchors(ship, bay, look, beat);
      points(found).forEach(inside);
      // Hands and boots stay in the bay. Only barrels, canvas and blades reach out.
      const { work, wheel, rigging, harpoon, oars } = found;
      for (const p of [work, wheel, rigging?.belay, harpoon?.line, ...oars?.map(o => o.grip) ?? []]) if (p) {
        expect(Math.floor(p.x / W)).toBe(bay.col);
        expect(Math.floor(p.y / H) + 1).toBe(bay.row);
      }
      expect(work.x).toBeGreaterThan(found.feet.from);
      expect(work.x).toBeLessThan(found.feet.to);
      expect(work.y).toBe(found.feet.y);
    }
  });

  it('joins each pair of rows with a ladder in every column', () => {
    const all = ladders(ship);
    expect(all).toHaveLength(ship.cols * ship.decks);
    for (let row = 0; row < ship.decks; row++) for (let col = 0; col < ship.cols; col++) {
      const [ladder, ...spare] = all.filter(l => l.row === row && l.col === col);
      expect(spare).toEqual([]);
      const upper = ship.rooms[row * ship.cols + col], lower = ship.rooms[(row + 1) * ship.cols + col];
      expect(ladder.top).toBe(bayAnchors(ship, upper).feet.y);
      expect(ladder.bottom).toBe(bayAnchors(ship, lower).feet.y);
      expect(ladder.x).toBe(bayAnchors(ship, upper).feet.from);
      expect(ladder.rungs[0]).toBeGreaterThan(ladder.top);
      expect(ladder.rungs.at(-1)).toBeLessThan(ladder.bottom);
      expect(ladder.rungs).toHaveLength(8);
    }
  });

  it('stands the opening watch on its work positions', () => {
    for (const m of new Company(ship).members) {
      const { work } = bayAnchors(ship, ship.rooms[m.room]);
      expect([m.x, m.y, m.facing]).toEqual([work.x, work.y, work.facing]);
    }
  });

  it('moves the muzzle or harpoon with the fitting', () => {
    for (const bay of mountBays(ship)) {
      const as = (fitting: 'empty' | 'deckgun' | 'harpoon') => bayAnchors(ship, bay, { ...look, mounts: { [bay.id]: fitting } });
      expect(as('empty').muzzle ?? as('empty').harpoon).toBeUndefined();
      expect(as('deckgun').harpoon).toBeUndefined();
      expect(as('deckgun').muzzle!.x).toBeGreaterThan(as('deckgun').work.x);
      expect(as('harpoon').muzzle).toBeUndefined();
      expect(as('harpoon').harpoon!.tip.x).toBeGreaterThan(as('harpoon').harpoon!.line.x);
    }
  });

  it('rows from two grips and ships the oars with the bank', () => {
    for (const bay of oarBays(ship)) {
      const catching = bayAnchors(ship, bay, look, 0).oars!, release = bayAnchors(ship, bay, look, .5).oars!;
      expect(catching).toHaveLength(2);
      expect(catching[0].stand.x).toBe(bayAnchors(ship, bay).work.x);
      // The blade drives aft while the hands come forward.
      catching.forEach((o, i) => {
        expect(release[i].blade.x).toBeLessThan(o.blade.x);
        expect(release[i].grip.x).toBeGreaterThan(o.grip.x);
      });
      expect(bayAnchors(ship, bay, { ...look, oars: {} }).oars).toBeUndefined();
    }
  });
});

it('keeps the Wayward points where the artwork has them', () => {
  const v = fleet[1], at = (id: number) => bayAnchors(v, v.rooms[id]);
  expect(at(0).wheel!.x).toBeCloseTo(185.96);
  expect(at(0).wheel!.y).toBeCloseTo(-114.88);
  expect(at(6).muzzle!.x).toBeCloseTo(1284.82);
  expect(at(6).muzzle!.y).toBeCloseTo(109.94);
  expect(boardingRail(v)).toEqual({ rail: { x: 1732, y: -85 }, feet: { x: 1732, y: expect.closeTo(-26.88) } });
});
