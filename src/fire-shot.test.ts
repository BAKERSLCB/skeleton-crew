import { describe, expect, it } from 'vitest';
import { createCombat, impact, incomingBroadside, makeShip, seeded, step, systemOutput, type Combat } from './combat';
import { moveCrewById } from './boarding';
import { openCalls, runPacing } from './pacing';
import { POLICIES, seedRange } from './benchmark';
import { commandPrompt, createCommandUI, roomInfo, roomLabel } from './commands';
import { cuesSince } from './cues';
import { FIRE_SHOT, fireTarget, loadsFire, smotherer } from './fire-shot';
import { createFleetCombat, makeFleetShip } from './fleet-battle';
import { fireTipText, fireWarning, playerThreats, threatBadge, threatText } from './threats';

function battle(rng: () => number = seeded(7)) {
  const c = createCombat(makeShip(), false, rng); c.boarding.aiEnabled = false; c.player.power.cannons = 0; c.paused = false; return c;
}
const until = (c: Combat, done: () => boolean, limit = 900) => { for (let i = 0; i < limit && !done(); i++) step(c, .1); expect(done()).toBe(true); };
/** A battle whose second broadside, the first fire shot, has just been marked. */
function warned(rng?: () => number) { const c = battle(rng); until(c, () => !!fireWarning(c)); return c; }
const land = (c: Combat) => until(c, () => c.incoming === null);

describe('fire shot (#16)', () => {
  it('is every second broadside of the Black Fin, first marked within a minute', () => {
    const c = battle(), kinds: boolean[] = [], at: number[] = [];
    for (let i = 0; i < 6; i++) { until(c, () => c.incoming !== null); kinds.push(!!incomingBroadside(c)!.fire); at.push(c.elapsed); land(c); }
    expect(kinds).toEqual([false, true, false, true, false, true]);
    expect(at[1]).toBeGreaterThan(25); expect(at[1]).toBeLessThan(35);
  });
  it('is marked about 8 s ahead, longer than the longest walk aboard', () => {
    const c = warned(), { seconds, room } = incomingBroadside(c)!;
    expect(seconds).toBeGreaterThan(FIRE_SHOT.warning - .2); expect(seconds).toBeLessThanOrEqual(FIRE_SHOT.warning + .01);
    for (const p of c.player.crew) {
      const twin: Combat = { ...structuredClone({ ...c, rng: null }), rng: () => .99 };
      moveCrewById(twin, p.id, 'player', room); land(twin);
      expect(twin.player.rooms[room].fire).toBe(0);
    }
  });
  it.each(seedRange(1, 12))('seed %i: chooses a room nobody stands in', seed => {
    const c = warned(seeded(seed)); expect(c.player.crew.map(p => p.room)).not.toContain(c.incoming);
  });
  it('chooses any room, with the same one roll, when every room is kept', () => {
    const c = battle(); c.player.crew = Array.from({ length: 6 }, (_, room) => ({ ...c.player.crew[0], id: `p${room}`, room, destination: room }));
    let rolls = 0; c.rng = () => { rolls++; return .99; };
    expect(fireTarget(c)).toBe(5); expect(rolls).toBe(1);
  });
  it('passes the ward and sets an empty room alight', () => {
    const c = warned(() => .5), room = c.incoming!; c.player.ward = 12; const hull = c.player.hull; land(c);
    expect(c.player.ward).toBe(12); expect(c.player.hull).toBeCloseTo(hull - FIRE_SHOT.hull, 1); expect(c.player.rooms[room].fire).toBeCloseTo(FIRE_SHOT.fire, 1);
    expect(c.player.rooms[room].breach).toBe(0);
  });
  it('a pirate standing there in time smothers it: no fire, no hull lost', () => {
    const c = warned(() => .5), room = c.incoming!, hull = c.player.hull, who = smotherer(c, room)!;
    moveCrewById(c, who.id, 'player', room); land(c);
    expect(c.player.hull).toBe(hull); expect(c.player.rooms[room]).toMatchObject({ fire: 0, health: 100 });
    expect(c.events.at(-1)).toContain(`${who.name} smothered the fire shot`); expect(cuesSince(c, 0).some(q => q.kind === 'smothered' && q.room === room)).toBe(true);
  });
  it('someone still walking there does not smother it, but puts it out', () => {
    const c = warned(() => .5), room = c.incoming!; while (incomingBroadside(c)!.seconds > .6) step(c, .1);
    moveCrewById(c, 'nell', 'player', room); expect(playerThreats(c).find(t => t.kind === 'aimed')).toMatchObject({ runner: 'Nell', late: true });
    land(c); expect(c.player.rooms[room].fire).toBeGreaterThan(.5);
    until(c, () => c.player.rooms[room].fire === 0, 120);
  });
  it('Sails can dodge it, and captured or unpowered guns hold it', () => {
    const dodged = warned(() => .01), room = dodged.incoming!; land(dodged); expect(dodged.player.rooms[room].fire).toBe(0); expect(dodged.effects.at(-1)!.kind).toBe('dodge');
    const held = warned(); held.enemy.power.cannons = 0; const charge = held.enemy.charge;
    for (let i = 0; i < 100; i++) step(held, .1);
    expect(held.enemy.charge).toBe(charge); expect(incomingBroadside(held)).toMatchObject({ held: true, fire: true }); expect(fireWarning(held)).toBeNull();
    expect(threatBadge(playerThreats(held)[0])).toBe('FIRE HELD');
  });
  it('nothing about it moves while the battle is paused', () => {
    const c = warned(); c.paused = true; const before = JSON.stringify(c);
    for (let i = 0; i < 200; i++) { step(c, .1); commandPrompt(c, createCommandUI()); playerThreats(c); openCalls(c); fireTipText(c, fireWarning(c)!); }
    expect(JSON.stringify(c)).toBe(before);
  });
  it('is left out of the boss fight and of every fleet battle', () => {
    const boss = createCombat(makeShip(), true, seeded(1)), fleet = createFleetCombat(makeFleetShip('sloop'));
    for (const c of [boss, fleet]) { expect(c.broadsides).toBeUndefined(); expect(loadsFire(c)).toBe(false); }
    boss.paused = false; for (let i = 0; i < 1500 && !boss.result; i++) { step(boss, .1); expect(incomingBroadside(boss)?.fire).toBeUndefined(); }
    fleet.paused = false; for (let i = 0; i < 600 && !fleet.result; i++) step(fleet, .1);
    expect(fleet.broadsides).toBeUndefined(); expect(JSON.stringify(fleet)).not.toContain('smother');
  });
  it('leaves ordinary shots, wards and systems as they were', () => {
    const c = battle(() => .99); c.player.ward = 12; impact(c, c.player, 2, 8, true); expect(c.player.ward).toBe(4); expect(systemOutput(c, c.player, 'ward').amount).toBeGreaterThan(0);
  });
});

describe('what the captain reads about fire shot', () => {
  it('says where, when and what helps, and follows the answer', () => {
    const c = warned(() => .5), room = c.incoming!, ui = createCommandUI(), name = roomInfo(c, 'player', room).slice(5).split(':')[0];
    expect(commandPrompt(c, ui).primary).toEqual({ text: `⚠ Fire shot at your ${name} in 8s. Your ward will not stop it. Send crew there to smother it.`, tone: 'danger' });
    expect(threatBadge(playerThreats(c)[0])).toBe('FIRE 8s'); expect(roomInfo(c, 'player', room)).toContain('fire shot aimed here'); expect(roomLabel(c, ui, 'player', room)).toContain('fire shot aimed here');
    expect(openCalls(c)).toEqual([`shot:${room}`]);
    moveCrewById(c, 'nell', 'player', room); expect(threatText(playerThreats(c)[0])).toContain('Nell is on the way to smother it.'); expect(openCalls(c)).toEqual([]);
    until(c, () => !!incomingBroadside(c)?.bracer); expect(threatText(playerThreats(c)[0])).toContain('Nell will smother it.'); expect(threatBadge(playerThreats(c)[0])).toMatch(/^GUARDED/);
  });
  it('the tip names someone who gets there in time and is not needed at the guns or the ward', () => {
    for (const seed of seedRange(1, 20)) {
      const c = warned(seeded(seed)), tip = fireTipText(c, fireWarning(c)!), sent = c.player.crew.find(p => tip.example.includes(p.name))!;
      expect(sent.id).toBe('nell'); moveCrewById(c, sent.id, 'player', c.incoming!); const hull = c.player.hull; land(c); expect(c.player.hull).toBe(hull);
    }
    const c = warned(); c.player.crew.forEach(p => { p.health = 0; }); expect(fireTipText(c, fireWarning(c)!).example).toMatch(/^Select a pirate/);
  });
});

describe('a first fight that asks for something (#16)', () => {
  it('orders pay, no fixed setup is untouched, and every approach still wins', { timeout: 60_000 }, () => {
    const seeds = seedRange(1, 12), rows = runPacing(seeds, POLICIES.filter(p => ['original-stations', 'rook-nell-power', 'threat-response', 'brace-broadside', 'tips-only'].includes(p.id)), [false]);
    const [ignore, race, contain, answer, tips] = ['Original stations', 'Rook + Nell at Cannons + power 3 Cannons / 3 Ward', 'Rook at Cannons + defend visible threats', 'Original stations + brace the marked room', 'Original stations + only what the tips say'].map(label => rows.find(r => r.policy === label)!);
    for (const r of rows) { expect(r.wins).toBe(seeds.length); expect(r.first!).toBeLessThan(60); expect(r.longest).toBeLessThan(60); }
    for (const r of [ignore, race]) expect(r.untouched).toBe(0);
    expect(answer.untouched).toBe(seeds.length);
    expect(contain.hullLoss).toBeLessThan(ignore.hullLoss * .85); expect(tips.hullLoss).toBeLessThan(ignore.hullLoss * .85); expect(race.hullLoss).toBeLessThan(ignore.hullLoss * .85);
    expect(ignore.hullLoss).toBeLessThan(40); expect(ignore.seconds).toBeGreaterThan(90); expect(ignore.seconds).toBeLessThan(150);
  });
});
