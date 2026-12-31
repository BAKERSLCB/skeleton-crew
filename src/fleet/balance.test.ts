/** What the tuning of #81 is for, held by a few fixed fights. The tables behind it are in docs/FLEET-BALANCE.md. */
import { describe, expect, it } from 'vitest';
import { snapshotBattle } from '../battle-save';
import { START_GAP } from '../helm';
import { HULL_IDS, type HullId } from '../plans';
import { captain, play, reopen, type CaptainId } from './captains';
import { createCruise, setSail } from './cruise';
import { advance, RAID_GAP, resumeBattle, toBattle } from './cruise-battle';

/** The fight of one leg with the four people a voyage begins with, and chain shot aboard. Seeds under 10 share their dice in battle. */
const opening = (seed: number, hull: HullId, leg: number) => { const cruise = createCruise(seed, hull); cruise.leg = leg; cruise.loadout.ammunition = 'round'; setSail(cruise); return toBattle(cruise)!; };

describe('chain shot (#81)', () => {
  const last = (hull: HullId, id: CaptainId) => [11, 12, 13, 14, 15, 16].map(seed => play(opening(seed, hull, 6), captain(id)).record), won = (all: ReturnType<typeof last>) => all.filter(f => f.result === 'win').length;
  it('catches a ship that runs from round shot, and loses to her as the only shot', () => {
    const chain = last('frigate', 'chain-run'), round = last('frigate', 'round-run'), always = last('frigate', 'chain-all');
    expect(won(chain)).toBeGreaterThan(won(round)); expect(won(always)).toBeLessThan(won(chain));
  });
  it('sinks no ship sooner than round shot does', () => {
    for (const hull of ['sloop', 'frigate'] as const) { const [chain, round] = (['chain-all', 'answer'] as const).map(id => play(opening(12, hull, 1), captain(id)).record); expect(chain.seconds).toBeGreaterThan(round.seconds * 1.3); }
  });
});

describe('where a voyage battle opens (#81)', () => {
  const all = HULL_IDS.flatMap(hull => [11, 12].flatMap(seed => [1, 2, 3, 4, 5, 6].map(leg => () => opening(seed, hull, leg))));
  it('leaves time to read her card before her first hook, whatever she means to do', () => {
    let raids = 0;
    for (const at of all) for (const id of ['none', 'answer'] as const) {
      const c = at(), raid = c.rival!.tactic === 'board', { record } = play(c, captain(id), undefined, 30); raids += Number(raid);
      expect(record.hook ?? Infinity).toBeGreaterThanOrEqual(12);
    }
    expect(raids).toBeGreaterThan(4);
  });
  it('gives the distance only to a ship that means to board', () => {
    for (const at of all) { const c = at(), raid = c.rival!.tactic === 'board'; expect([c.helm!.gap, c.helm!.orders.enemy]).toEqual(raid ? [RAID_GAP, 'close'] : [START_GAP, 'disengage']); expect(at().rival).toEqual(c.rival); }
  });
  it('carries on with a raid saved at the old distance as it was', () => {
    const cruise = createCruise(11, 'brigantine'); cruise.leg = 6; setSail(cruise);
    const c = reopen(toBattle(cruise)!, { gap: START_GAP }), start = resumeBattle(cruise, snapshotBattle(c))!; expect([start.elapsed, start.helm!.gap, start.rival!.tactic]).toEqual([0, START_GAP, 'board']);
    for (let i = 0; i < 40; i++) advance(c);
    const back = resumeBattle(cruise, snapshotBattle(c))!; expect([back.elapsed, back.helm!.gap, back.boarding.hooks.enemy]).toEqual([c.elapsed, c.helm!.gap, c.boarding.hooks.enemy]); expect(back.elapsed).toBeGreaterThan(3);
  });
});
