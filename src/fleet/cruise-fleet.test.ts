import { describe, expect, it } from 'vitest';
import { restoreBattle, snapshotBattle } from '../battle-save';
import { step } from '../combat';
import { HULL_IDS, planOf } from '../plans';
import { createCruise, setSail } from './cruise';
import { resumeBattle, toBattle } from './cruise-battle';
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
