/**
 * SALVAGE RIG COMPARISON (#27): the optional fight at depth 4 against the Black Fin who used to hold that place. Single
 * fights with a fresh ship and the Old Watch, the same seeds for both. The orders are those of the crew comparison,
 * and those this enemy asks for: the Mender stands in Cargo hold from the start, or the raiders make for hers.
 */
import { createCombat, makeShip, seeded, type Combat, type Pirate } from './combat';
import { benchmarkFeatures, runFight, type Policy } from './benchmark';
import { bearer } from './bell';
import { boarders, CREW_POLICIES, defend, paused, raid } from './benchmark-crews';
import { queueBoard, queueRetreat } from './boarding';
import type { EnemyId } from './profiles';
import { STRIP } from './strip';

const hold = (): Policy => ({ ...CREW_POLICIES.stations(), label: 'Nell keeps Cargo hold, the others their posts', setup: (_, order) => { order('nell', STRIP.room); } });
const seize = (count: number, label: string) => (): Policy => ({ ...CREW_POLICIES.stations(), label, react: raid(boarders(count), STRIP.room) });
export const SALVAGE_ORDERS: readonly (() => Policy)[] = [CREW_POLICIES.stations, hold, CREW_POLICIES.defend, CREW_POLICIES['raid-one'], CREW_POLICIES['raid-two'], seize(1, 'One raider, to her Cargo hold'), seize(2, 'Two raiders, to her Cargo hold')];
export interface SalvageRow { enemy: EnemyId; orders: string; fights: number; wins: number; seconds: number; hullLoss: number; worst: number; stripped: number; down: number }
const round = (n: number) => Math.round(n * 10) / 10;
export function salvageRow(enemy: EnemyId, orders: () => Policy, seeds: number[]): SalvageRow {
  const policy = orders(), fights = seeds.map(seed => {
    const c: Combat = createCombat(makeShip(), enemy, seeded(seed));
    return { ...runFight(c, policy, seed, 'second', benchmarkFeatures), stripped: c.strip?.taken ?? 0 };
  });
  const mean = (f: (x: typeof fights[number]) => number) => round(fights.reduce((n, x) => n + f(x), 0) / fights.length);
  return {
    enemy, orders: policy.label, fights: fights.length, wins: fights.filter(f => f.result === 'win').length, seconds: mean(f => f.activeSeconds), hullLoss: mean(f => f.hullLoss),
    worst: Math.max(...fights.map(f => f.hullLoss)), stripped: mean(f => f.stripped), down: mean(f => f.incapacitations),
  };
}
export const compareSalvage = (seeds: number[], orders = SALVAGE_ORDERS): SalvageRow[] => orders.flatMap(o => (['black-fin', 'salvage'] as const).map(enemy => salvageRow(enemy, o, seeds)));
export function formatSalvage(rows: SalvageRow[]): string {
  return ['SALVAGE RIG COMPARISON (single fights with a fresh ship, not voyages)', '| Orders | Enemy | Won | Seconds | Hull lost | Worst | Of it stripped | Down |', '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...rows.map(r => `| ${r.orders} | ${r.enemy === 'salvage' ? 'Salvage rig' : 'Black Fin (before)'} | ${r.wins}/${r.fights} | ${r.seconds} | ${r.hullLoss} | ${r.worst} | ${r.stripped} | ${r.down} |`)].join('\n');
}

/**
 * HER BELL (#28): the same rig and seeds. These send raiders to her Cargo hold, call whoever has the bell home `late`
 * seconds after they took it and the rest once it is home. Everyone on board answers threats all the while.
 */
const fetch = (label: string, raiders: (crew: Pirate[]) => Pirate[], late = 0) => (): Policy => {
  const taken = new WeakMap<Combat, number>();
  return { ...CREW_POLICIES.stations(), label, react: (c, order) => {
    const p = bearer(c), party = raiders(c.player.crew), home = c.prize!.home, busy = new Set<string>(); if (p && !taken.has(c)) taken.set(c, c.elapsed);
    for (const q of party) {
      if (q.shipId === 'enemy' && q.health > 0 && !q.transit && (home || (q === p && c.elapsed - taken.get(c)! >= late))) paused(c, () => queueRetreat(c, q.id));
      if (!home && q.shipId === 'player' && q.health >= 70 && !q.transit) { busy.add(q.id); if (c.boarding.hooks.player.cooldown <= 0 && !c.boarding.hooks.player.active) paused(c, () => queueBoard(c, q.id, STRIP.room)); }
    }
    defend(c, order, busy);
  } };
};
export const BELL_ORDERS: readonly (() => Policy)[] = [CREW_POLICIES.defend, fetch('+ Nell fetches the bell', boarders(1)), fetch('+ Nell and Vesper go for it', boarders(2)), fetch('+ Nell, called home 10s late', boarders(1), 10), fetch('+ Nell, never called home', boarders(1), Infinity), fetch('+ Rook leaves the guns for it', crew => crew.slice(0, 1))];
/** `brought`: fights won with the bell home. `at`: when it was home, on average. */
export interface BellRow { orders: string; fights: number; wins: number; brought: number; at: number; seconds: number; hullLoss: number; worst: number; down: number }
export const compareBell = (seeds: number[], orders = BELL_ORDERS): BellRow[] => orders.map(o => {
  const policy = o(), fights = seeds.map(seed => { const c = createCombat(makeShip(), 'salvage', seeded(seed)); return { ...runFight(c, policy, seed, 'second', benchmarkFeatures), at: c.result === 'win' && c.prize!.home ? c.prize!.at : null }; });
  const mean = (all: number[]) => all.length ? round(all.reduce((a, b) => a + b, 0) / all.length) : 0, at = fights.flatMap(f => f.at ?? []);
  return { orders: policy.label, fights: fights.length, wins: fights.filter(f => f.result === 'win').length, brought: at.length, at: mean(at), seconds: mean(fights.map(f => f.activeSeconds)), hullLoss: mean(fights.map(f => f.hullLoss)), worst: Math.max(...fights.map(f => f.hullLoss)), down: mean(fights.map(f => f.incapacitations)) };
});
export const formatBell = (rows: BellRow[]): string => ['HER BELL (the salvage rig alone, a fresh ship)', '| Orders | Won | Bell home | After | Seconds | Hull lost | Worst | Down |', '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ...rows.map(r => `| ${r.orders} | ${r.wins}/${r.fights} | ${r.brought} | ${r.brought ? `${r.at}s` : '—'} | ${r.seconds} | ${r.hullLoss} | ${r.worst} | ${r.down} |`)].join('\n');
