/** What the tuning of #81 is for, held by a few fixed fights. The tables behind it are in docs/FLEET-BALANCE.md. */
import { describe, expect, it } from 'vitest';
import { snapshotBattle } from '../battle-save';
import { START_GAP } from '../helm';
import { HULL_IDS, HULL_PLANS, kindAt, type HullId } from '../plans';
import { sailCondition } from '../sails';
import { captain, play, reopen, type CaptainId } from './captains';
import { createCruise, openPost, sailor, setSail } from './cruise';
import { advance, RAID_GAP, resumeBattle, toBattle } from './cruise-battle';

/** The fight of one leg with the four people a voyage begins with, chain shot aboard and the canvas in this condition. Seeds under 10 share their dice in battle. */
const opening = (seed: number, hull: HullId, leg: number, canvas = 100) => {
  const cruise = createCruise(seed, hull); cruise.leg = leg; cruise.loadout.ammunition = 'round';
  cruise.player.rooms.forEach((r, id) => { if (kindAt(cruise.player, id) === 'rigging') r.health = canvas; });
  setSail(cruise); return toBattle(cruise)!;
};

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
  const all = HULL_IDS.flatMap(hull => [11, 12].flatMap(seed => [1, 2, 3, 4, 5, 6].map(leg => (canvas?: number) => opening(seed, hull, leg, canvas))));
  // Torn canvas goes with a ship from one leg to the next, and then she cannot hold her range as long.
  it.each([['sound sails', 100, 12], ['half her canvas', 50, 10], ['no canvas', 0, 8]])('leaves a ship with %s time to read her card before the first hook', (_, canvas, least) => {
    let raids = 0, hooks = 0;
    for (const at of all) for (const id of ['none', 'answer'] as const) {
      const c = at(canvas), raid = c.rival!.tactic === 'board'; if (canvas < 100 && !raid) continue;
      expect(sailCondition(c, 'player')).toBeCloseTo(canvas / 100);
      const { record } = play(c, captain(id), undefined, 30); raids += Number(raid); hooks += Number(record.hook !== null);
      expect(record.hook ?? Infinity).toBeGreaterThanOrEqual(least);
    }
    expect(raids).toBeGreaterThan(4); expect(hooks).toBeGreaterThan(4);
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

describe('where a newcomer is posted (#81)', () => {
  // Four are not enough for her flagship. One more is, at a gun, and at the pumps is not.
  it('makes a mender who joins worth something in the last fight', () => {
    const wins = (at?: number) => [11, 12, 13].filter(seed => {
      const cruise = createCruise(seed, 'galleon'), post = at ?? openPost(cruise, 'Mender'); cruise.leg = 6;
      cruise.player.crew.push(sailor({ id: 'recruit-ada', name: 'Ada', trait: 'Mender', health: 100, morale: 75 }, post)); setSail(cruise);
      return play(toBattle(cruise)!, captain('answer')).record.result === 'win';
    }).length;
    expect(wins()).toBeGreaterThan(1); expect(wins(HULL_PLANS.galleon.stations.pumps[0])).toBe(0);
  }, 60_000);
});
