/**
 * SALVAGE RIG COMPARISON (#27): the optional fight at depth 4 against the Black Fin who used to hold that place. Single
 * fights with a fresh ship and the Old Watch, the same seeds for both. The orders are those of the crew comparison,
 * and those this enemy asks for: the Mender stands in Cargo hold from the start, or the raiders make for hers.
 */
import { createCombat, makeShip, seeded, type Combat } from './combat';
import { benchmarkFeatures, runFight, type Policy } from './benchmark';
import { boarders, CREW_POLICIES, raid } from './benchmark-crews';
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
