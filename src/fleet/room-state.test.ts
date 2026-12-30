import { describe, expect, it } from 'vitest';
import { createFleetCombat, makeFleetShip } from '../fleet-battle';
import { planOf } from '../plans';
import { roomStates } from './room-state';

describe.each(['sloop', 'brigantine', 'frigate', 'galleon'] as const)('what the rooms of a %s show', hull => {
  it('shows a sound, staffed ship at the start and never changes the battle', () => {
    const c = createFleetCombat(makeFleetShip(hull)), before = JSON.stringify(c), states = roomStates(c, 'player');
    expect(states).toHaveLength(planOf(c.player).spaces.length);
    expect(states[planOf(c.player).helm!]).toMatchObject({ staffed: true, health: 100, captured: false });
    expect(states.every(s => !s.fire && !s.mending && s.powered)).toBe(true);
    expect(JSON.stringify(c)).toBe(before);
  });
  it('shows damage, capture, lost power and a gun that has just fired', () => {
    const c = createFleetCombat(makeFleetShip(hull)), gun = c.player.guns![0].space, sails = planOf(c.player).stations.sails[0];
    c.player.rooms[gun].health = 40; c.boarding.capture.player[gun].captured = true; c.player.guns![0].charge = .3;
    c.player.power.sails = 0;
    const states = roomStates(c, 'player', (_, space) => space === gun ? .2 : null);
    expect(states[gun]).toMatchObject({ health: 40, captured: true, charge: .3, recoil: .2 });
    if (sails !== undefined) expect(states[sails].powered).toBe(false);
  });
  it('shows somebody mending a room below half', () => {
    const c = createFleetCombat(makeFleetShip(hull)), helm = planOf(c.player).helm!;
    c.player.rooms[helm].health = 30;
    expect(roomStates(c, 'player')[helm]).toMatchObject({ mending: true, staffed: false });
  });
});
