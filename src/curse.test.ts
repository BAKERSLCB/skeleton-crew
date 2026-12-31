import { describe, expect, it } from 'vitest';
import { createCombat, makeShip, seeded, step, type Combat } from './combat';
import { moveCrewById, queueBoard } from './boarding';
import { CURSE, curseBadge, curseMet, curseText, curseTipText, liveCurse, ringBell, warders, wardersNeeded } from './curse';
import { cuesSince } from './cues';

/** Her fight at this much hull, with her guns and boarders idle so that only the curse can touch us. */
function fight(hull = 85, seed = 5): Combat {
  const c = createCombat(makeShip(), true, seeded(seed));
  c.paused = false; c.boarding.aiEnabled = false; c.enemy.power.cannons = 0; c.player.power.cannons = 0; c.enemy.hull = hull;
  return c;
}
const run = (c: Combat, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10) && !c.result; i++) step(c, .1); };
/** The curse laid on this room. */
function cursed(room = 3, seed = 5): Combat { const c = fight(85, seed); step(c, .1); c.curse!.room = room; return c; }
const send = (c: Combat, id: string, room: number) => expect(moveCrewById(c, id, 'player', room).ok).toBe(true);
const kinds = (c: Combat) => cuesSince(c, 0).map(q => q.kind);

describe('when the Pale Sovereign speaks her curse (#29)', () => {
  it('at half hull exactly, not a hair above, and only once', () => {
    const above = fight(85.01); run(above, 30); expect(above.curse).toBeUndefined();
    const c = fight(85); step(c, .1);
    expect(c.curse).toEqual({ room: expect.any(Number), seconds: CURSE.seconds, breaking: 0 });
    run(c, CURSE.seconds + 1); const done = structuredClone(c.curse); expect(done!.end).toBe('fell');
    // Neither a repair past the mark nor a second crossing brings it back.
    c.enemy.hull = 120; run(c, 1); c.enemy.hull = 40; run(c, 40); expect(c.curse).toEqual(done);
    expect(kinds(c).filter(k => k === 'curse')).toHaveLength(1);
  });
  it('one heavy hit across the mark is enough, and one that sinks her leaves no curse', () => {
    const volley = (hull: number, damage: number) => { const c = fight(hull); c.enemy.power.sails = 0; c.enemy.ward = 0; c.player.power.cannons = 2; c.player.charge = 1; c.modifiers.weapon.damage = damage; step(c, .1); return c; };
    const heavy = volley(168, 150); expect(heavy.enemy.hull).toBeCloseTo(18, 1); expect(liveCurse(heavy)).not.toBeNull();
    const sunk = volley(168, 200); expect(sunk.result).toBe('win'); expect(sunk.curse).toBeUndefined();
  });
  it('is hers alone, and nothing about her fight changes before it', () => {
    for (const enemy of ['black-fin', 'salvage'] as const) { const c = createCombat(makeShip(), enemy, seeded(3)); c.paused = false; c.enemy.hull = 10; c.player.power.cannons = 0; run(c, 5); expect(c.curse).toBeUndefined(); }
    const c = createCombat(makeShip(), true, seeded(3)); expect('curse' in c || 'bell' in c).toBe(false);
  });
  it('marks a room with a system in it, clear of her boarders and of her guns', () => {
    const rooms = new Set<number>();
    for (let seed = 1; seed <= 60; seed++) {
      const c = fight(85, seed), raider = c.enemy.crew[0]; c.incoming = 2; raider.shipId = 'player'; raider.room = raider.destination = 0; step(c, .1);
      rooms.add(c.curse!.room);
    }
    expect([...rooms].sort()).toEqual([1, 3]);
  });
  it('sends no new boarder while it runs', () => {
    const c = fight(); c.boarding.aiEnabled = true; run(c, 20); expect(c.enemy.crew.every(p => !p.transit && p.shipId === 'enemy')).toBe(true);
    ringBell(Object.assign(c, { bell: { by: 'nell', name: 'Nell' } })); run(c, 4); expect(c.enemy.crew.some(p => p.transit)).toBe(true);
  });
});

describe('three answers to the curse', () => {
  it('two of ours standing in the room when it falls hold it off', () => {
    const c = cursed(); expect(curseText(c, c.curse!)).toBe('⚠ Curse on your Bilge pumps in 25s: −20 hull. Stand 2 crew there, or hold her Ward-witch for 3s.'); expect(curseBadge(c, c.curse!)).toBe('CURSE 25s · 1 OF 2');
    run(c, 20); send(c, 'vesper', 3); expect(warders(c)).toHaveLength(1); run(c, 4);
    expect(curseText(c, c.curse!)).toBe('Curse on your Bilge pumps in 1s. Nell and Vesper will hold it off: keep them there.');
    run(c, 1.1); expect(c.curse).toMatchObject({ end: 'defended', by: ['Nell', 'Vesper'], seconds: 0 }); expect(c.player.hull).toBe(180); expect(c.player.rooms[3].health).toBe(100);
  });
  it('one is too few, and so is somebody still on the way or down', () => {
    const late = cursed(); run(late, 24.5); send(late, 'vesper', 3); run(late, 1); expect(late.curse!.end).toBe('fell');
    const down = cursed(); send(down, 'vesper', 3); run(down, 5); down.player.crew[2].health = 0; run(down, 21); expect(down.curse!.end).toBe('fell');
  });
  it('the last one standing is enough', () => {
    const c = cursed(); c.player.crew[0].health = 0; expect(wardersNeeded(c)).toBe(2); c.player.crew[2].health = 0; expect(wardersNeeded(c)).toBe(1);
    run(c, 26); expect(c.curse).toMatchObject({ end: 'defended', by: ['Nell'] });
  });
  it('a pirate fighting a boarder in the room still counts', () => {
    const c = cursed(); send(c, 'vesper', 3); run(c, 22); const raider = c.enemy.crew[0]; raider.shipId = 'player'; raider.room = raider.destination = 3; run(c, 4);
    expect(c.curse!.end).toBe('defended');
  });
  it('one of ours who holds her Ward-witch for three seconds breaks it, without a bell', () => {
    const c = cursed(); expect(queueBoard(c, 'vesper', CURSE.source).ok).toBe(true);
    while (c.player.crew[2].shipId === 'player') step(c, .1);
    run(c, 1.1); expect(curseText(c, c.curse!)).toBe('Vesper is breaking the curse in her Ward-witch: 2s.');
    // Leaving the room starts it over.
    expect(moveCrewById(c, 'vesper', 'enemy', 0).ok).toBe(true); run(c, .2); expect(c.curse!.breaking).toBe(0); run(c, 1.5); expect(moveCrewById(c, 'vesper', 'enemy', CURSE.source).ok).toBe(true); run(c, 3.8); expect(liveCurse(c)).not.toBeNull();
    run(c, 1); expect(c.curse).toMatchObject({ end: 'seized', by: ['Vesper'], hull: 20 }); expect(c.player.hull).toBe(180);
  });
  it('says she is breaking it only while there is time to finish', () => {
    const boarded = (left: number, bell = false) => { const c = Object.assign(cursed(), bell ? { bell: { by: 'nell', name: 'Nell' } } : {}), p = c.player.crew[2]; run(c, CURSE.seconds - left); p.shipId = 'enemy'; p.room = p.destination = CURSE.source; return c; };
    const just = boarded(3); expect(curseMet(just)).toBe(true); expect(curseText(just, just.curse!)).toBe('Vesper is breaking the curse in her Ward-witch: 3s.'); run(just, 3); expect(just.curse!.end).toBe('seized');
    // Too late for her: the countdown, the bell and the alarm stay, and nobody is told to try it again.
    const late = boarded(2.9, true); expect(curseMet(late)).toBe(false); expect(curseText(late, late.curse!)).toBe('⚠ Curse on your Bilge pumps in 3s: −20 hull. Stand 2 crew there, or ring the bell.');
    run(late, 2); expect(curseMet(late)).toBe(false); expect(curseText(late, late.curse!)).toMatch(/^⚠ Curse on your Bilge pumps in 1s/); run(late, .9); expect(late.curse!.end).toBe('fell'); expect(late.player.hull).toBe(160);
    const both = boarded(2.9); both.player.crew[0].room = both.player.crew[0].destination = 3; expect(curseText(both, both.curse!)).toMatch(/^Curse on your Bilge pumps in 3s\. Rook and Nell will hold it off/);
  });
  it('there is time to wait for a hook that has only just been used', () => {
    const c = cursed(0); c.boarding.hooks.player.cooldown = 12; run(c, 12.1); expect(queueBoard(c, 'nell', CURSE.source).ok).toBe(true); run(c, 13); expect(c.curse!.end).toBe('seized');
  });
  it('a bell breaks it at once, paused or not, and says who brought it and what it saved', () => {
    const c = cursed(); expect(ringBell(c)).toBe(false); c.bell = { by: 'nell', name: 'Nell' }; c.paused = true;
    expect(curseText(c, c.curse!)).toContain('or ring the bell'); expect(ringBell(c)).toBe(true);
    expect(c.curse).toMatchObject({ end: 'bell', by: ['Nell'], hull: 20 }); expect(ringBell(c)).toBe(false); expect(c.events.at(-1)).toBe('Nell’s bell broke the curse on our Bilge pumps.');
    c.paused = false; run(c, 40); expect(c.player.hull).toBe(180); expect(kinds(c).filter(k => k === 'curse-broken')).toHaveLength(1);
  });
  it('two presses at the deadline spend one bell, and a press after it finds nothing to break', () => {
    const bell = { by: 'nell', name: 'Nell' }, just = Object.assign(cursed(), { bell }); run(just, 24.9); expect(liveCurse(just)).not.toBeNull();
    expect([ringBell(just), ringBell(just)]).toEqual([true, false]); step(just, .1); expect(just.curse!.end).toBe('bell'); expect(just.player.hull).toBe(180);
    const late = Object.assign(cursed(), { bell }); run(late, 25); expect(late.curse!.end).toBe('fell'); expect(ringBell(late)).toBe(false); expect(late.curse).toMatchObject({ end: 'fell' }); expect(late.player.hull).toBe(160);
  });
});

describe('what the curse costs', () => {
  it('unanswered, it takes 20 hull and half the room, which the crew can mend', () => {
    const c = cursed(); expect(curseTipText(c, c.curse!).body).toBe('In 25s it costs 20 hull and wrecks half the room.');
    run(c, 25); expect(c.curse).toMatchObject({ end: 'fell', hull: 20 }); expect(c.curse!.by).toBeUndefined(); expect(c.player.hull).toBe(160); expect(c.player.rooms[3].health).toBe(50);
    run(c, 12); expect(c.player.rooms[3].health).toBe(100); expect(c.result).toBeNull();
  });
  it('never takes the last of the hull', () => {
    const c = cursed(); c.player.hull = 12; expect(curseText(c, c.curse!)).toContain('−11 hull'); run(c, 26); expect(c.player.hull).toBe(1); expect(c.result).toBeNull();
    const last = cursed(); last.player.hull = .5; run(last, 26); expect(last.player.hull).toBe(.5);
  });
  it('waits while the battle is paused', () => {
    const c = cursed(); run(c, 10); const left = c.curse!.seconds; c.paused = true; run(c, 30); expect(c.curse!.seconds).toBe(left); c.paused = false; run(c, 1); expect(c.curse!.seconds).toBeCloseTo(left - 1);
  });
  it('does nothing once either ship is sunk, or both are', () => {
    for (const [ours, hers, result] of [[180, 0, 'win'], [0, 40, 'lose'], [0, 0, 'lose']] as const) {
      const c = Object.assign(cursed(), { bell: { by: 'nell', name: 'Nell' } }); run(c, 24.9); c.player.hull = ours; c.enemy.hull = hers; run(c, 30);
      expect(c.result).toBe(result); expect(c.curse!.end).toBeUndefined(); expect(liveCurse(c)).toBeNull(); expect(ringBell(c)).toBe(false); expect(c.player.hull).toBe(ours); expect(c.player.rooms[3].health).toBe(100);
    }
  });
  it('the shot that sinks one of the ships on the very step it would fall comes first', () => {
    const c = cursed(); run(c, 24.9); c.enemy.hull = 5; c.enemy.ward = 0; c.enemy.power.sails = 0; c.player.power.cannons = 2; c.player.charge = 1; step(c, .1);
    expect(c.result).toBe('win'); expect(c.curse!.end).toBeUndefined(); expect(c.player.hull).toBe(180);
  });
});
