/**
 * PACING COMPARISON (#16): how often a fight asks the captain for something. The voyage tables show seconds and hull,
 * which cannot tell a tense minute from an idle one.
 *
 * A **call** is something on the screen that an order can still change for the better: a boarder bound for a room
 * nobody defends, a marked shot the ward will not stop in a room nobody stands in, or a fire or leak nobody is seeing
 * to. A hook on a room with crew in it, or a broadside the ward will swallow, is a warning and not a call.
 * Its own fights, like the other comparisons; it changes none of the voyage rows.
 */
import { createCombat, incomingBroadside, makeShip, seeded, type Combat } from './combat';
import { benchmarkFeatures, runFight, type Policy } from './benchmark';
import { playerThreats } from './threats';

const DAMAGE = { raider: 8, boss: 10 } as const;
/** Everything waiting for an answer now, one key each. */
export function openCalls(c: Combat): string[] {
  const covered = (room: number) => c.player.crew.some(p => p.health > 0 && p.shipId === 'player' && !p.transit && p.destination === room), calls: string[] = [];
  const leaving = (room: number) => c.enemy.crew.filter(p => p.shipId === 'player' && p.room === room && p.health > 0).every(p => p.transit?.retreat);
  for (const t of playerThreats(c)) if (t.kind !== 'aimed' && !t.passing && !covered(t.room) && (t.kind === 'hook' || t.kind === 'crossing' || !leaving(t.room))) calls.push(`boarder:${t.room}`);
  const shot = incomingBroadside(c);
  if (shot && !shot.held && !covered(shot.room) && (shot.fire || c.player.ward < (c.ghost ? DAMAGE.boss : DAMAGE.raider))) calls.push(`shot:${shot.room}`);
  c.player.rooms.forEach((r, room) => { if ((r.fire > .05 || r.breach > .05) && !covered(room)) calls.push(`damage:${room}`); });
  return calls;
}
export interface PacedFight { won: boolean; seconds: number; hullLoss: number;
  /** Times the fight asked for something new, the second it first did (null: never), and the longest wait between two such moments or either end. */
  calls: number; first: number | null; longest: number;
  /** Share of the fight, in per cent, with a call open. */
  open: number }
export function runPacedFight(seed: number, boss: boolean, policy: Policy): PacedFight {
  const c = createCombat(makeShip(), boss, seeded(seed)), at: number[] = []; let before = new Set<string>(), open = 0, ticks = 0;
  const fight = runFight(c, policy, seed, boss ? 'boss' : 'opening', benchmarkFeatures, () => {
    if (c.result) return;
    const now = openCalls(c); ticks++; if (now.length) open++;
    if (now.some(key => !before.has(key))) at.push(c.elapsed);
    before = new Set(now);
  });
  const marks = [0, ...at, c.elapsed];
  return { won: c.result === 'win', seconds: fight.activeSeconds, hullLoss: fight.hullLoss, calls: at.length, first: at[0] ?? null, longest: Math.max(...marks.slice(1).map((t, i) => t - marks[i])), open: open / ticks * 100 };
}
export interface PacingRow { policy: string; boss: boolean; fights: number; wins: number; seconds: number; hullLoss: number; untouched: number; calls: number; first: number | null; longest: number; open: number }
const round = (n: number) => Math.round(n * 10) / 10;
export function runPacing(seeds: number[], policies: Policy[], bosses = [false, true]): PacingRow[] {
  return bosses.flatMap(boss => policies.map(policy => {
    const fights = seeds.map(seed => runPacedFight(seed, boss, policy)), firsts = fights.flatMap(f => f.first ?? []);
    const mean = (values: number[]) => round(values.reduce((a, b) => a + b, 0) / values.length);
    return {
      policy: policy.label, boss, fights: fights.length, wins: fights.filter(f => f.won).length, seconds: mean(fights.map(f => f.seconds)), hullLoss: mean(fights.map(f => f.hullLoss)), untouched: fights.filter(f => f.hullLoss <= 0).length,
      calls: mean(fights.map(f => f.calls)), first: firsts.length ? mean(firsts) : null, longest: mean(fights.map(f => f.longest)), open: mean(fights.map(f => f.open)),
    };
  }));
}
export function formatPacing(rows: PacingRow[]): string {
  const cells = (values: (string | number)[]) => values.map((v, i) => String(v).padStart([7, 5, 7, 7, 10, 7, 7, 9, 7][i])).join('');
  return ['PACING COMPARISON (single fights with a fresh ship, not voyages)', `${'fight / orders'.padEnd(64)}${cells(['fights', 'win', 'secs', 'hull-', 'untouched', 'calls', 'first', 'longest', 'open%'])}`,
    ...rows.map(r => `${`${r.boss ? 'Boss' : 'Raider'} · ${r.policy}`.padEnd(64)}${cells([r.fights, r.wins, r.seconds.toFixed(1), r.hullLoss.toFixed(1), r.untouched, r.calls.toFixed(1), r.first === null ? '-' : r.first.toFixed(1), r.longest.toFixed(1), r.open.toFixed(1)])}`),
    'untouched: fights without hull loss. calls: times something new needed an order. first: second of the first call. longest: longest wait between calls. open%: share of the fight with a call unanswered.'].join('\n');
}
