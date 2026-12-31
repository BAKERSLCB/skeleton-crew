/**
 * WEAPON COMPARISON (#25): both weapons on the same seeds, for each enemy room aimed at and two ways to hold the ship.
 * Single fights with a fresh ship and nobody boarding, like the targeting comparison; they change none of the voyages.
 */
import { createCombat, makeShip, ROOM_NAMES, seeded, systemOutput, type Combat, type System } from './combat';
import { benchmarkFeatures, POLICIES, runFight, type Policy } from './benchmark';
import { defaultEquipment, deriveModifiers, WEAPONS, type WeaponId } from './equipment';

export const COMPARED_SETUPS = ['original-stations', 'rook-nell-power'] as const;
export interface WeaponFight { won: boolean; seconds: number; hullLoss: number;
  /** Shots the enemy fired, and the share of the fight, in per cent, the enemy system aimed at did nothing at all. */
  shots: number; down: number }
export function runWeaponFight(seed: number, boss: boolean, target: number, policy: Policy, weapon: WeaponId): WeaponFight {
  const c = createCombat(makeShip(), boss, seeded(seed), deriveModifiers({ ...defaultEquipment(), weapon })); c.target = target;
  const system = (['cannons', 'ward', 'sails', 'pumps'] as System[])[target] as System | undefined;
  let shots = 0, charge = 0, down = 0, ticks = 0;
  const { activeSeconds, hullLoss } = runFight(c, policy, seed, boss ? 'boss' : 'opening', benchmarkFeatures, () => {
    if (c.enemy.charge < charge) shots++; charge = c.enemy.charge; ticks++;
    if (system && c.enemy.power[system] > 0 && systemOutput(c, c.enemy, system).amount <= 0) down++;
  });
  return { won: (c as Combat).result === 'win', seconds: activeSeconds, hullLoss, shots, down: down / ticks * 100 };
}
export interface WeaponRow { setup: string; boss: boolean; target: number; weapon: WeaponId; fights: number; wins: number; seconds: number; hullLoss: number; shots: number; down: number;
  /** Seeds on which this weapon lost less hull than the other did. */
  safer: number }
const round = (n: number) => Math.round(n * 10) / 10;
export function runWeapons(seeds: number[], targets = [0, 1, 2, 3, 4, 5], setups: readonly Policy['id'][] = COMPARED_SETUPS, bosses = [false, true]): WeaponRow[] {
  return bosses.flatMap(boss => setups.flatMap(id => targets.flatMap(target => {
    const policy = POLICIES.find(p => p.id === id)!, weapons = Object.keys(WEAPONS) as WeaponId[];
    const fights = weapons.map(weapon => seeds.map(seed => runWeaponFight(seed, boss, target, policy, weapon)));
    return weapons.map((weapon, w) => {
      const mean = (value: (f: WeaponFight) => number) => round(fights[w].reduce((sum, f) => sum + value(f), 0) / seeds.length);
      return { setup: policy.label, boss, target, weapon, fights: seeds.length, wins: fights[w].filter(f => f.won).length, seconds: mean(f => f.seconds), hullLoss: mean(f => f.hullLoss), shots: mean(f => f.shots), down: mean(f => f.down), safer: fights[w].filter((f, i) => f.hullLoss < fights[1 - w][i].hullLoss - .05).length };
    });
  })));
}
export function formatWeapons(rows: WeaponRow[]): string {
  const cells = (values: (string | number)[]) => values.map((v, i) => String(v).padStart([8, 6, 8, 8, 8, 8, 8][i])).join('');
  const lines = ['WEAPON COMPARISON (single fights, not voyages: fresh ship, cannons on one enemy room all fight, no player boarding)'];
  let last = '';
  for (const r of rows) {
    const heading = `${r.boss ? 'Boss' : 'Raider'} · ${r.setup}`;
    if (heading !== last) lines.push(`${(last = heading).padEnd(64)}${cells(['fights', 'win', 'secs', 'hull-', 'shots', 'down%', 'safer'])}`);
    lines.push(`  ${`${ROOM_NAMES[r.target]} · ${WEAPONS[r.weapon].name}`.padEnd(62)}${cells([r.fights, r.wins, r.seconds.toFixed(1), r.hullLoss.toFixed(1), r.shots.toFixed(1), r.down.toFixed(1), r.safer])}`);
  }
  lines.push('shots: broadsides and fire shots the enemy fired. down%: share of the fight the system aimed at did nothing at all. safer: seeds on which this weapon lost less hull than the other.');
  return lines.join('\n');
}
