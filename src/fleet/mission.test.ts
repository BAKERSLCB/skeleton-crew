import { describe, expect, it } from 'vitest';
import { queueBoard, queueRetreat } from '../boarding';
import { step } from '../combat';
import { createFleetCombat, makeFleetShip, OPENING_GAP } from '../fleet-battle';
import { BOARD_RANGE, steer } from '../helm';
import { planOf } from '../plans';
import { landing, mission } from './mission';

function setup() {
  const c = createFleetCombat(makeFleetShip('brigantine'), { enemy: 'frigate', gap: OPENING_GAP });
  const nell = c.player.crew.find(p => p.id === 'nell')!, rook = c.player.crew.find(p => p.id === 'rook')!;
  c.boarding.aiEnabled = false;
  for (const ship of [c.player, c.enemy]) ship.power.cannons = ship.power.sails = 0;
  steer(c, 'enemy', 'maintain');
  const line = () => mission(c, c.player.crew);
  const tick = (n = 1) => { c.paused = false; for (let i = 0; i < n; i++) step(c, .1); };
  return { c, nell, rook, tick, line };
}

describe('orders visible after the initial confirmation', () => {
  it('follows one order from out of reach through the hook, crossing and return', () => {
    const { c, nell, tick, line } = setup();
    expect(line()).toBeNull();
    expect(queueBoard(c, nell.id, 7).ok).toBe(true);
    expect(landing(nell)).toBe(7);
    expect(line()).toEqual({ verb: 'Queued', subject: 'Nell → Cannons 1', detail: '120 m · Cross at 60 m' });
    c.helm!.gap = BOARD_RANGE + .1;
    expect(line()?.detail).toMatch(/^61 m/);
    c.helm!.gap = BOARD_RANGE;
    tick(3);
    expect(line()?.detail).toBe('Securing hook');
    for (let i = 0; i < 50 && nell.transit?.phase !== 'crossing'; i++) tick();
    expect(line()?.detail).toMatch(/Crossing/);
    for (let i = 0; i < 50 && nell.transit; i++) tick();
    expect(line()?.verb).toBe('Aboard');
    expect(landing(nell)).toBe(7);
    expect(queueRetreat(c, nell.id).ok).toBe(true);
    expect(landing(nell)).toBeNull();
    expect(line()?.verb).toBe('Return');
    for (let i = 0; i < 120 && nell.transit; i++) tick();
    expect(nell.shipId).toBe('player');
    expect(line()).toBeNull();
  });
  it('distinguishes two destinations, then a party waiting on a cut hook', () => {
    const { c, nell, rook, line } = setup();
    expect(queueBoard(c, nell.id, 7).ok).toBe(true);
    expect(queueBoard(c, rook.id, 1).ok).toBe(true);
    expect(line()?.subject).toBe('2 crew');
    expect(mission(c, [rook, nell], true)?.subject).toBe('Rook + Nell');
    expect(mission(c, [rook])?.subject).toBe('Rook → Deck gun 1');
    c.helm!.gap = BOARD_RANGE; Object.assign(c.boarding.hooks.player, { lost: 'cut', cooldown: 4 });
    expect(line()).toMatchObject({ verb: 'Waiting', detail: expect.stringMatching(/cut.*4s/) });
    expect(mission(c, [c.player.crew[0]])).toBeNull();
  });
  it('retains the actual objective when a fight pins someone at the rail', () => {
    const { c, nell, line } = setup();
    const { rail } = planOf(c.enemy);
    Object.assign(nell, { shipId: 'enemy', room: rail, destination: rail, objective: 7 });
    expect(line()).toEqual({ verb: 'Aboard', subject: 'Nell → Cannons 1', detail: 'Fighting at the rail' });
    nell.health = 0;
    expect(landing(nell)).toBeNull();
    expect(line()).toBeNull();
  });
  it('distinguishes a fight at the destination from a split party on the way home', () => {
    const { c, nell, rook, line } = setup();
    const room = c.enemy.crew[0].room;
    for (const p of [nell, rook]) Object.assign(p, { shipId: 'enemy', room, destination: room });
    expect(line()?.detail).toBe('Fighting');
    expect(queueRetreat(c, nell.id).ok).toBe(true);
    expect(line()).toMatchObject({ verb: 'Split', subject: '1 returning' });
    expect(mission(c, [nell])?.verb).toBe('Return');
    expect(mission(c, [rook])?.verb).toBe('Aboard');
  });
});
