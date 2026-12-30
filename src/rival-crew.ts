/**
 * Where the Black Fin's people belong under her plan (#80), and what she wants mended first. `rival.ts` makes the
 * plan; `enemy-crew.ts` turns this into a job for each of them. Fleet battles only, and nothing here changes a battle.
 */
import { conscious } from './boarding';
import { postOf, type Combat, type Pirate } from './combat';
import { roomDistance } from './movement';
import { planOf } from './plans';

export const TACTICS = ['guns', 'board', 'run'] as const;
/** Keep her distance and shoot; close, hook on and board; or get away. */
export type Tactic = typeof TACTICS[number];
/** The two she can open with. */
export type Opening = Exclude<Tactic, 'run'>;
export const CAPTAIN = {
  /** Standing off: pulls away inside `near` until `eased`, comes back beyond `far` until `back`. */
  near: 800, eased: 1100, far: 1800, back: 1500,
  /** Boarding: once in hook range she goes on closing to here, so a small change of gap does not lose the line. */
  grapple: 360,
  /** Runs below this share of her hull. */
  flee: .3,
  /** Seconds without progress before a plan has failed, and how much longer she holds on after each change. */
  patience: 24, stubborn: 12,
  /** Units the gap must move to count as progress. */
  gain: 40,
  /** One hand in three may be sent to the rail, or be away mending, at once. The rest keep the ship working. */
  share: 3, party: 3,
  /** A raider worse hurt than this stays home, and with no more than this share of her whole company fit she sends nobody else. */
  fit: 50, spent: .6,
} as const;

const byId = (a: Pirate, b: Pirate) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
export const hands = (c: Combat) => c.enemy.crew.filter(conscious).sort(byId);
export const abroad = (p: Pirate) => p.shipId === 'player' || p.transit?.phase === 'crossing';
export const raidersAway = (c: Combat) => hands(c).filter(abroad);
/** How many she can spare from working the ship: for the rail, or for repairs. */
export const spareHands = (count: number) => Math.floor(count / CAPTAIN.share);
export const partySize = (c: Combat) => c.enemy.crew.filter(p => p.health >= CAPTAIN.fit).length > c.enemy.crew.length * CAPTAIN.spent
  ? Math.min(CAPTAIN.party, spareHands(hands(c).length)) : 0;
/** The spaces this plan needs somebody at, most important first. A space listed twice needs two. */
export function needed(c: Combat, tactic: Tactic): number[] {
  const { helm, rail, stations, spaces } = planOf(c.enemy);
  const guns = [...stations.cannons].sort((a, b) => Number(spaces[a].kind === 'deckgun') - Number(spaces[b].kind === 'deckgun') || a - b);
  if (tactic === 'guns') return [helm!, ...guns];
  return [helm!, ...(tactic === 'board' ? Array<number>(partySize(c)).fill(rail) : []), guns[0]];
}
/**
 * Where each of her people belongs under the present plan. Anyone the plan has no use for keeps their own post. It
 * depends only on who is fit and who is away, so it holds still while people walk, fight fires and come back. Nobody
 * badly hurt is kept at the rail while someone sounder can stand there.
 */
export function stationsOf(c: Combat, tactic: Tactic = c.rival?.tactic ?? 'guns'): Map<Pirate, number> {
  const plan = planOf(c.enemy), crew = hands(c), stations = new Map<Pirate, number>(), want = needed(c, tactic);
  // Whoever is over the side already fills a place at the rail.
  for (const p of crew.filter(abroad)) { stations.set(p, plan.rail); const at = want.indexOf(plan.rail); if (at >= 0) want.splice(at, 1); }
  want.forEach((space, i) => {
    const later = want.slice(i + 1);
    const rank = (p: Pirate) => [space === plan.rail && p.health < CAPTAIN.fit ? 1 : 0, postOf(p) === space ? 0 : 1, p.job?.kind === 'post' && p.job.room === space ? 0 : 1, p.transit && space !== plan.rail ? 1 : 0,
      later.includes(postOf(p)) ? 1 : 0, roomDistance(postOf(p), space, plan)];
    let best: { p: Pirate; rank: number[] } | undefined;
    for (const p of crew) {
      if (stations.has(p)) continue;
      const r = rank(p), d = best ? r.map((n, k) => n - best!.rank[k]).find(n => n) ?? 0 : -1;
      if (d < 0) best = { p, rank: r };
    }
    if (best) stations.set(best.p, space);
  });
  for (const p of crew) if (!stations.has(p)) stations.set(p, postOf(p));
  return stations;
}
/** What this plan wants mended first: 0 before 1 before 2. */
export function repairRank(c: Combat, room: number): number {
  const { helm, rail, stations } = planOf(c.enemy), gun = stations.cannons.includes(room), sail = stations.sails.includes(room);
  if (room === helm) return 0;
  if (c.rival?.tactic === 'guns') return gun ? 0 : sail ? 1 : 2;
  return sail ? 0 : gun || (room === rail && c.rival?.tactic === 'board') ? 1 : 2;
}
