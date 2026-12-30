import { describe, expect, it } from 'vitest';
import { createCombat, impact, incomingBroadside, makeShip, seeded, step, systemOutput, type Combat } from './combat';
import { isJammed, strikeChain } from './chainshot';
import { roomInfo } from './commands';
import { defaultEquipment, deriveModifiers, WEAPONS } from './equipment';
import { createFleetCombat, makeFleetShip } from './fleet-battle';
import { playerThreats, threatText } from './threats';

const JAM = WEAPONS.chainshot.jam;
function battle(weapon: 'roundshot' | 'chainshot' = 'chainshot', boss = true, rng: () => number = () => .99) {
  const c = createCombat(makeShip(), boss, rng, deriveModifiers({ ...defaultEquipment(), weapon })); c.boarding.aiEnabled = false; c.paused = false; c.enemy.ward = 0; return c;
}
/** Fires the captain's cannons once at `target` on the next step. */
function fire(c: Combat, target: number) { c.target = target; c.player.charge = 1; step(c, .1); }

describe('a chain shot jams what it hits (#25)', () => {
  it.each([[0, 'cannons'], [1, 'ward'], [2, 'sails'], [3, 'pumps']] as const)('room %i: %s stop, then carry on where they were', (room, system) => {
    const c = battle(); c.enemy.power = { cannons: 2, ward: 1, sails: 1, pumps: 1 }; fire(c, room);
    expect(isJammed(c, c.enemy, room)).toBe(true); expect(systemOutput(c, c.enemy, system).amount).toBe(0); expect(c.enemy.power[system]).toBeGreaterThan(0);
    c.player.power.cannons = 0; const charge = c.enemy.charge;
    for (let i = 0; i < JAM * 10 - 1; i++) step(c, .1);
    if (system === 'cannons') expect(c.enemy.charge).toBe(charge);
    step(c, .1); step(c, .1); expect(c.jam).toBeUndefined(); expect(systemOutput(c, c.enemy, system).amount).toBeGreaterThan(0);
  });
  it('does nothing through a ward, on a dodge, in a room without a system, or with Roundshot', () => {
    const warded = battle(); warded.enemy.ward = 12; fire(warded, 0); expect(warded.jam).toBeUndefined();
    const dodged = battle('chainshot', true, () => 0); fire(dodged, 0); expect(dodged.effects.at(-1)!.kind).toBe('dodge'); expect(dodged.jam).toBeUndefined();
    for (const room of [4, 5]) { const c = battle(); fire(c, room); expect(c.jam).toBeUndefined(); expect(c.enemy.rooms[room].health).toBeLessThan(100); }
    const round = battle('roundshot'); fire(round, 0); expect(round.jam).toBeUndefined(); expect(systemOutput(round, round.enemy, 'cannons').amount).toBeGreaterThan(0);
  });
  it('never adds up: a second hit starts the time again, and a hit elsewhere moves it', () => {
    const c = battle(); for (let i = 0; i < 5; i++) strikeChain(c, 0, 'hit'); expect(c.jam).toEqual({ room: 0, seconds: JAM });
    strikeChain(c, 1, 'hit'); expect(c.jam).toEqual({ room: 1, seconds: JAM });
  });
  it('waits while paused', () => {
    const c = battle(); fire(c, 0); c.paused = true; const before = JSON.stringify(c); for (let i = 0; i < 100; i++) step(c, .1); expect(JSON.stringify(c)).toBe(before);
  });
  it('holds a marked shot and says so', () => {
    const c = battle(); for (let i = 0; i < 300 && !incomingBroadside(c); i++) step(c, .1);
    fire(c, 0); expect(incomingBroadside(c)!.held).toBe(true); expect(threatText(playerThreats(c)[0])).toContain('on hold: enemy Cannons are jammed.'); expect(roomInfo(c, 'enemy', 0)).toContain('jammed by chainshot');
  });
  it('never touches the captain’s own systems', () => {
    const chain = battle(), round = battle('roundshot'); fire(chain, 0); fire(round, 0);
    for (const s of ['ward', 'sails', 'pumps'] as const) expect(systemOutput(chain, chain.player, s)).toEqual(systemOutput(round, round.player, s));
    expect(systemOutput(chain, chain.player, 'cannons').amount).toBeGreaterThan(0); expect(isJammed(chain, chain.player, 0)).toBe(false);
    impact(chain, chain.player, 0, 10, true); expect(chain.jam!.room).toBe(0);
  });
  it('is no part of fleet battles, even with the voyage’s modifiers', () => {
    const modifiers = deriveModifiers({ ...defaultEquipment(), weapon: 'chainshot' }), c = createFleetCombat(makeFleetShip('sloop'), { modifiers }); c.paused = false;
    for (let i = 0; i < 900 && !c.result; i++) { step(c, .1); expect(c.jam).toBeUndefined(); }
  });
  it('repeats exactly from its seed', () => {
    const run = () => { const c = battle('chainshot', true, seeded(5)); for (let i = 0; i < 600; i++) step(c, .1); return JSON.stringify(c); }; expect(run()).toBe(run());
  });
});
