import { describe, expect, it } from 'vitest';
import { restoreBattle, snapshotBattle } from '../battle-save';
import { step, type Combat } from '../combat';
import { HULL_IDS, planOf } from '../plans';
import { cuesSince } from '../cues';
import { rowers } from '../oars';
import { openPlan } from '../rival';
import { sailTargets } from '../sails';
import { createCruise, setSail } from './cruise';
import { advance, resumeBattle, settle, toBattle } from './cruise-battle';
import { fight } from './cruise-sim';
import type { HullId } from '../plans';

// The voyage hands its ship to the real engine: every fitting it knows has to be one the engine takes.
describe.each(HULL_IDS as HullId[])('%s goes to sea with what the voyage fitted', hull => {
  it('starts, plays and survives a checkpoint', () => {
    const cruise = createCruise(7, hull); expect(setSail(cruise).ok).toBe(true);
    const c = toBattle(cruise)!, plan = planOf(c.player); c.paused = false;
    for (const p of c.player.crew) expect(plan.spaces[p.room].kind === 'empty' && p.room !== plan.rail, p.name).toBe(false);
    for (let i = 0; i < 100; i++) step(c, .1);
    const again = resumeBattle(cruise, snapshotBattle(c))!;
    expect([again.elapsed, again.player.mounts, again.player.oars]).toEqual([c.elapsed, c.player.mounts, c.player.oars]);
    expect(restoreBattle(snapshotBattle(c)).status).toBe('ok');
  });
});

describe('her best gunners are not the Pale Sovereign', () => {
  // The engine calls both `ghost`, but the curse at half hull is hers alone and this page has no sign for it.
  it.each(['brigantine', 'frigate', 'galleon'] as const)('the flagship on leg 6 never curses a %s', hull => {
    const cruise = createCruise(1, hull); cruise.leg = 6; expect(setSail(cruise).ok).toBe(true);
    let c = toBattle(cruise)!; expect(c.ghost).toBe(true); c.paused = false; c.enemy.hull = c.enemy.maxHull / 2;
    step(c, .1); c = resumeBattle(cruise, snapshotBattle(c))!; expect(c.elapsed).toBeCloseTo(.1);
    fight(c); expect(c.result).toBeTruthy(); expect(c.curse).toBeUndefined(); expect(c.events.join()).not.toMatch(/curse/i);
  });
});

describe('the Black Fin plans on a voyage too (#80)', () => {
  const leg = (seed: number, hull: HullId, at: number) => { const cruise = createCruise(seed, hull); cruise.leg = at; expect(setSail(cruise).ok).toBe(true); return { cruise, c: toBattle(cruise)! }; };
  it('has a plan from the opening on every leg, the same each time it is opened', () => {
    for (const hull of HULL_IDS as HullId[]) for (let at = 1; at <= 6; at++) {
      const { cruise, c } = leg(3, hull, at);
      expect(c.rival, `${hull} ${at}`).toBeDefined(); expect(toBattle(cruise)!.rival).toEqual(c.rival);
      if (c.enemy.crew.length < 3) expect(c.rival!.tactic).toBe('guns');
    }
  });
  it('raids, harpoons and rows through any number of reloads to the same end, which counts once', () => {
    const seen = new Set<string>();
    for (const [seed, hull] of [[1, 'brigantine'], [2, 'frigate'], [3, 'galleon']] as const) {
      const { cruise, c: first } = leg(seed, hull, 4); let c = first, seq = 0;
      // She has to come the whole way, and loses her canvas for part of it.
      c.helm!.gap = 1250; openPlan(c, 'board'); c.player.power.cannons = 0;
      const whole = resumeBattle(cruise, snapshotBattle(c))!; expect(whole.helm!.gap).toBe(1250);
      const play = (b: Combat, i: number) => { if (i >= 60 && i < 160) for (const { space } of sailTargets(b, 'enemy')) b.enemy.rooms[space].health = 0; advance(b); };
      for (let i = 0; i < 1200 && !c.result; i++) {
        play(whole, i); play(c, i);
        for (const q of cuesSince(c, seq)) { seq = q.seq; if (q.kind === 'harpoon' && q.ship === 'enemy') seen.add('harpoon'); }
        if (rowers(c, 'enemy').length) seen.add('rowing');
        if (c.enemy.crew.some(p => p.shipId === 'player')) seen.add('raid');
        if (i % 75 === 74 && !c.result) { const again = resumeBattle(cruise, snapshotBattle(c))!; expect(again.rival).toEqual(c.rival); expect(again.battleId).toBe(c.battleId); c = again; seq = 0; }
      }
      expect({ ...c.rival, gap: c.helm!.gap, hull: c.player.hull }).toEqual({ ...whole.rival, gap: whole.helm!.gap, hull: whole.player.hull });
      fight(c); expect(settle(cruise, c).ok).toBe(true); expect(settle(cruise, c).ok).toBe(false);
    }
    expect([...seen]).toEqual(expect.arrayContaining(['harpoon', 'rowing', 'raid']));
  });
  it('carries on with a battle of a voyage kept before she had plans', () => {
    const { cruise, c } = leg(1, 'frigate', 5); for (let i = 0; i < 200; i++) advance(c);
    const old = JSON.parse(snapshotBattle(c)!); delete old.rival;
    const back = resumeBattle(cruise, JSON.stringify(old))!;
    expect(back.elapsed).toBe(c.elapsed); expect(back.rival!.turns).toBe(0); expect(back.ledger).toEqual(c.ledger);
  });
});
