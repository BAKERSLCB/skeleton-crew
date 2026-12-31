import { describe, expect, it } from 'vitest';
import { createCombat, impact, makeShip, step, systemOutput, WARD_DELAY } from '../combat';
import { lastCueSeq } from '../cues';
import { drill, fittings, interiorState, winchCrank } from './interior-state';

const calm = () => createCombat(makeShip(), false, () => .9);

describe('Ink room fittings', () => {
  it('starts in the intact drill pose and never advances combat or spends a random roll', () => {
    let rolls = 0;
    const c = createCombat(makeShip(), false, () => ++rolls);
    const before = JSON.stringify(c);
    expect(interiorState(c, 'player')).toEqual(drill);
    expect(interiorState(c, 'enemy')).toMatchObject({ tension: 0, sickBay: null });
    expect(interiorState(c, 'player')).toEqual(drill);
    expect(JSON.stringify(c)).toBe(before);
    expect(lastCueSeq(c)).toBe(0);
    expect(rolls).toBe(0);
  });

  it('shows absorption, break, collapse and recharge on the ship that took the shot', () => {
    const c = calm();
    c.modifiers.wardCapacity = c.player.ward = 20;
    impact(c, c.player, 5, 5, true);
    expect(interiorState(c, 'player')).toMatchObject({ ward: .75, charging: false, impact: 'ward-hit' });
    expect(interiorState(c, 'enemy')).toMatchObject({ ward: 1, charging: false, impact: null });
    impact(c, c.player, 4, 18, true);
    expect(interiorState(c, 'player')).toMatchObject({ ward: 0, charging: false, impact: 'ward-break' });
    const last = lastCueSeq(c);
    step(c, .1);
    expect(interiorState(c, 'player').impact).toBe('ward-break');
    expect(lastCueSeq(c)).toBe(last);
    c.paused = false;
    for (let i = 0; i < 10; i++) step(c, .1);
    expect(interiorState(c, 'player')).toMatchObject({ ward: 0, charging: false, impact: null });
    for (let i = 0; i < WARD_DELAY * 10; i++) step(c, .1);
    expect(interiorState(c, 'player').charging).toBe(true);
    expect(interiorState(c, 'player').ward).toBeGreaterThan(0);
    c.player.power.ward = 0;
    expect(interiorState(c, 'player').charging).toBe(false);
  });

  it('tracks the local bilge level independently of pump output, power and capture', () => {
    const c = calm(), s = c.player;
    s.rooms[3].water = .65;
    s.rooms[3].health = 60;
    const projected = interiorState(c, 'player');
    expect(projected.water).toBe(.65);
    expect(projected.pump).toBeCloseTo(systemOutput(c, s, 'pumps').amount / .035);
    expect(projected.pump).toBeLessThan(1);
    c.boarding.capture.player[3].captured = true;
    expect(interiorState(c, 'player')).toMatchObject({ pump: 0, water: .65 });
    expect(interiorState(c, 'enemy')).toMatchObject({ pump: 1, water: 0 });
    c.boarding.capture.player[3].captured = false;
    s.power.pumps = 0;
    expect(interiorState(c, 'player')).toMatchObject({ pump: 0, water: .65 });
  });

  it('slackens the lines and stops the stitching when a repairer leaves, fights or handles a fire', () => {
    const c = calm(), room = c.player.rooms[2], nell = c.player.crew[1];
    room.health = 50;
    c.player.rooms[4].health = 25;
    expect(interiorState(c, 'player')).toMatchObject({ torn: .5, tension: .5, cargoDamage: .75, mending: false });
    nell.room = nell.destination = 2;
    expect(interiorState(c, 'player').mending).toBe(true);
    nell.travel = 1;
    expect(interiorState(c, 'player').mending).toBe(false);
    nell.travel = 0;
    room.fire = .1;
    expect(interiorState(c, 'player').mending).toBe(false);
    room.fire = 0;
    Object.assign(c.enemy.crew[0], { room: 2, shipId: 'player' });
    expect(interiorState(c, 'player').mending).toBe(false);
    c.boarding.capture.player[2].captured = true;
    expect(interiorState(c, 'player').tension).toBe(0);
  });

  it('opens the medicine locker only for the Wayward and uses the same healing and closure rules', () => {
    const c = calm();
    Object.assign(c.player.crew[1], { health: 44, room: 5, destination: 5 });
    Object.assign(c.enemy.crew[0], { health: 44, room: 5, destination: 5 });
    expect(interiorState(c, 'player').sickBay).toBe('healing');
    expect(interiorState(c, 'enemy').sickBay).toBeNull();
    c.player.rooms[5].fire = .001;
    expect(interiorState(c, 'player').sickBay).toBe('closed');
    c.player.rooms[5].fire = 0;
    c.player.crew[1].health = 100;
    expect(interiorState(c, 'player').sickBay).toBe('ready');
    c.boarding.capture.player[5].captured = true;
    expect(interiorState(c, 'player').sickBay).toBe('closed');
  });

  it('keeps the winch grip on the handle and still when power is cut', () => {
    const resting = winchCrank(0, 1);
    expect(winchCrank(3, 0)).toEqual(resting);
    const moving = winchCrank(.75, 1);
    expect(moving.x).toBeGreaterThan(resting.x);
    expect(Math.hypot(moving.x - fittings.winch.x, moving.y - fittings.winch.y)).toBeCloseTo(Math.hypot(24, 28));
  });

  it('keeps tool anchors and the replaceable rack clear of hatches, doors and passing feet', () => {
    for (const p of Object.values(fittings)) {
      expect(p.x).toBeGreaterThan(102);
      expect(p.x + ('width' in p ? p.width : 0)).toBeLessThan(411);
      expect(p.y + ('height' in p ? p.height : 0)).toBeLessThan(181);
    }
  });
});
