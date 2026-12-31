/**
 * ENEMY COMPARISON (#30): the four enemies of the voyage on the same seeds. Single fights with a fresh ship and the Old
 * Watch, no purchases. Each meets a captain who gives sensible orders and answers her habit, one who does the same but
 * leaves the habit alone, and raiders. The Salt Witch then meets each answer to her great ward by itself.
 */
import { allocate, createCombat, makeShip, seeded, type Combat, type Pirate } from './combat';
import { benchmarkFeatures, runFight, type Policy } from './benchmark';
import { answering } from './benchmark-curse';
import { boarders, CREW_POLICIES, defend, paused, raid } from './benchmark-crews';
import { routeRoomOrder } from './contracts';
import { fireWarning } from './threats';
import { GREAT_WARD, liveWard } from './great-ward';
import type { EnemyId } from './profiles';
import { STRIP } from './strip';

const CANNONS = 0;
const aim = (c: Combat, room: number) => { if (c.target !== room) paused(c, () => { routeRoomOrder(c, 'aim', null, 'enemy', room, benchmarkFeatures); }); };
/** Aim at her Ward-witch while there is a great ward to stop, and at her Cannons again afterwards. */
const swing = (c: Combat) => aim(c, liveWard(c) ? GREAT_WARD.room : CANNONS);
/** Take the guns off power while it stands, and give it back when it has gone. */
const holdFire = (c: Combat) => { const want = liveWard(c)?.phase === 'up' ? 0 : 2; paused(c, () => { while (c.player.power.cannons > want) allocate(c.player, 'cannons', -1); while (c.player.power.cannons < want) allocate(c.player, 'cannons', 1); }); };
const also = (base: Policy, label: string, more: (c: Combat) => void): Policy => ({ ...base, label, react: (c, order) => { base.react?.(c, order); more(c); } });
/** Threats answered, but nobody goes to Cargo hold or to a fire shot, the curse falls and the great ward stands. */
const careless = (): Policy => ({ ...CREW_POLICIES.defend(), react: (c, order) => { const shot = fireWarning(c)?.room; defend(c, (id, room) => room !== STRIP.room && room !== shot && order(id, room)); } });
const sensible = (): Policy => also(answering(CREW_POLICIES.defend(), 'defended'), '', c => { if (c.greatWard) swing(c); });
/** Raiders go where her habit comes from. */
const SOURCE: Readonly<Record<EnemyId, number>> = { 'black-fin': CANNONS, salvage: STRIP.room, 'salt-witch': GREAT_WARD.room, 'pale-sovereign': CANNONS };
const raiders = (enemy: EnemyId, count: number): Policy => answering({ ...CREW_POLICIES.stations(), react: raid(boarders(count) as (crew: Pirate[]) => Pirate[], SOURCE[enemy]) }, 'seized');
export const ENEMY_ORDERS: readonly { label: string; orders: (enemy: EnemyId) => Policy }[] = [
  { label: 'Sensible: threats and her habit answered', orders: sensible }, { label: 'Her habit ignored', orders: careless },
  { label: 'One raider', orders: e => raiders(e, 1) }, { label: 'Two raiders', orders: e => raiders(e, 2) },
];
/** All with the same answers to boarders and fires, so only the great ward tells them apart. */
export const WARD_ORDERS: readonly { label: string; orders: () => Policy }[] = [
  { label: 'Aim swung to her Ward-witch in time, and back', orders: () => also(CREW_POLICIES.defend(), '', swing) },
  { label: 'Aim left on her Ward-witch all fight', orders: () => also(CREW_POLICIES.defend(), '', c => aim(c, GREAT_WARD.room)) },
  { label: 'Cannons without power while it stands', orders: () => also(CREW_POLICIES.defend(), '', holdFire) },
  { label: 'Ignored', orders: CREW_POLICIES.defend }, { label: 'No orders at all', orders: CREW_POLICIES.stations },
];
export const ENEMIES: readonly EnemyId[] = ['black-fin', 'salvage', 'salt-witch', 'pale-sovereign'];
export interface EnemyRow { enemy: EnemyId; orders: string; fights: number; wins: number; seconds: number; longest: number; hullLoss: number; worst: number; down: number; rose: number; stopped: number }
const round = (n: number) => Math.round(n * 10) / 10;
export function enemyRow(enemy: EnemyId, label: string, orders: Policy, seeds: number[]): EnemyRow {
  const fights = seeds.map(seed => { const c = createCombat(makeShip(), enemy, seeded(seed)); return { ...runFight(c, orders, seed, enemy === 'pale-sovereign' ? 'boss' : 'second', benchmarkFeatures), rose: c.greatWard?.rose ?? 0, stopped: c.greatWard?.stopped ?? 0 }; });
  const mean = (f: (x: typeof fights[number]) => number) => round(fights.reduce((n, x) => n + f(x), 0) / fights.length);
  return { enemy, orders: label, fights: fights.length, wins: fights.filter(f => f.result === 'win').length, seconds: mean(f => f.activeSeconds), longest: Math.max(...fights.map(f => f.activeSeconds)), hullLoss: mean(f => f.hullLoss), worst: Math.max(...fights.map(f => f.hullLoss)), down: mean(f => f.incapacitations), rose: mean(f => f.rose), stopped: mean(f => f.stopped) };
}
export const compareEnemies = (seeds: number[], enemies = ENEMIES, orders = ENEMY_ORDERS): EnemyRow[] => orders.flatMap(o => enemies.map(e => enemyRow(e, o.label, o.orders(e), seeds)));
export const compareWard = (seeds: number[], orders = WARD_ORDERS): EnemyRow[] => orders.map(o => enemyRow('salt-witch', o.label, o.orders(), seeds));
const NAMES: Readonly<Record<EnemyId, string>> = { 'black-fin': 'Black Fin', salvage: 'Salvage rig', 'salt-witch': 'Salt Witch', 'pale-sovereign': 'Pale Sovereign' };
export const formatEnemies = (rows: EnemyRow[]): string => ['ENEMY COMPARISON (single fights with a fresh ship, not voyages)', '| Orders | Enemy | Won | Seconds | Hull lost | Worst | Down |', '| --- | --- | ---: | ---: | ---: | ---: | ---: |',
  ...rows.map(r => `| ${r.orders} | ${NAMES[r.enemy]} | ${r.wins}/${r.fights} | ${r.seconds} | ${r.hullLoss} | ${r.worst} | ${r.down} |`)].join('\n');
export const formatWard = (rows: EnemyRow[]): string => ['HER GREAT WARD (the Salt Witch alone)', '| Great ward | Won | Seconds | Longest | Hull lost | Worst | Rose | Stopped first |', '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ...rows.map(r => `| ${r.orders} | ${r.wins}/${r.fights} | ${r.seconds} | ${r.longest} | ${r.hullLoss} | ${r.worst} | ${r.rose} | ${r.stopped} |`)].join('\n');
