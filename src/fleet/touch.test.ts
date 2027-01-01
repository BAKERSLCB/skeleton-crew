import { describe, expect, it } from 'vitest';
import { createFleetCombat, makeFleetShip } from '../fleet-battle';
import { planOf } from '../plans';
import { Cast } from './people';
import { crewAt } from './touch';

const c = createFleetCombat(makeFleetShip('brigantine'));
const cast = new Cast({ player: planOf(c.player).vessel!, enemy: planOf(c.enemy).vessel! });
const poses = cast.update(c, 0), rook = poses.find(q => q.id === 'rook')!;

describe('tapping the people on deck', () => {
  it.each([.35, .44, .82, 1.5])('covers the hat, feet and a thumb at scale %s', scale => {
    for (const q of poses.filter(q => q.faction === 'player')) {
      for (const [x, y] of [[0, -159], [0, 0], [-24 / scale, -77], [24 / scale, -77]]) {
        expect(crewAt(poses, 'player', { x: q.x + x, y: q.y + y }, scale)).toEqual([q.id]);
      }
    }
  });
  it('keeps the adjacent floor clear, and asks when a tap could mean either pirate', () => {
    const nell = { ...rook, id: 'nell', x: rook.x + 78 };
    const here = [rook, nell], at = (dx: number) => ({ x: rook.x + dx, y: rook.y - 75 });
    expect(crewAt(here, 'player', at(-95), .35)).toEqual([]);
    expect(crewAt(here, 'player', at(0), .35)).toEqual(['rook']);
    expect(crewAt(here, 'player', at(39), .35)).toEqual(['rook', 'nell']);
    expect(crewAt(here, 'player', at(73), .35)).toEqual(['nell']);
    // Their sleeves still meet at close zoom. Separated figures leave room to tap the floor.
    expect(crewAt(here, 'player', at(39), 1.5)).toEqual(['rook', 'nell']);
    expect(crewAt([rook, { ...nell, x: rook.x + 160 }], 'player', at(80), 1.5)).toEqual([]);
  });
  it('selects our boarders on their ship and nobody across the water or in transit', () => {
    const here = { x: rook.x, y: rook.y - 70 };
    expect(crewAt([rook, { ...rook, faction: 'enemy', id: 'guard' }, { ...rook, action: 'cross', id: 'away' },
      { ...rook, ship: 'enemy', id: 'boarder' }], 'player', here, .4)).toEqual(['rook']);
    expect(crewAt([{ ...rook, ship: 'enemy' }], 'enemy', here, .4)).toEqual(['rook']);
  });
  it('matches the turned figure of someone down', () => {
    for (const facing of [1, -1] as const) {
      const down = { ...rook, facing, action: 'down' as const };
      expect(crewAt([down], 'player', { x: rook.x - 124 * facing, y: rook.y - 23 }, .65)).toEqual(['rook']);
    }
  });
});
