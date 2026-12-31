/**
 * What each enemy pirate aboard their own ship should be doing (#47). `enemyJobs` is pure: the 2 s decision
 * clock in `boarding.ts` calls it, stores the answer on each pirate and gives the walking orders.
 *
 * Every open job has a weight and is for one pirate. The heaviest are filled first, each by the nearest pirate
 * who can take it. Whoever already has a job of that weight keeps it, so only something strictly heavier ever
 * moves them; that, and the gap between the "start" and "done" levels in `UPKEEP`, is what stops dithering.
 *
 * Aboard a fleet hull the Black Fin's plan (`rival-crew.ts`, #80) says where each pirate's station is and what to mend
 * first. Whoever goes to a job leaves that station empty: nobody is moved up behind them.
 */
import { conscious, occupants } from './boarding';
import { mendLimit } from './canvas';
import { isStation, postOf, stationWorker, type Combat, type Pirate, type Room } from './combat';
import { AVOID, roomDistance } from './movement';
import { DECK_STATIONS, LOCATION_NAMES } from './locations';
import { hasSystem, planOf } from './plans';
import { raidSize, repairRank, spareHands, stationsOf } from './rival-crew';
import { carrier, heist } from './cargo-raid';

export type Duty = 'repel' | 'fire' | 'breach' | 'repair' | 'post';
/** `rest` has no weight: it is what a badly hurt pirate does when their post is burning or flooded. */
export type JobKind = Duty | 'rest';
export interface Job { kind: JobKind; room: number }
/** How much each duty matters; only the order counts, and equal weights never pull anyone off a job. */
export type DutyWeights = Readonly<Record<Duty, number>>;
/** The shared order. An enemy with its own temper (#27) passes its own weights to `enemyJobs`. */
export const DUTY_WEIGHTS: DutyWeights = { repel: 5, fire: 4, breach: 3, repair: 2, post: 1 };
export const UPKEEP = {
  /** A cannon hit starts a fire of 0.35 and a breach of 0.4; these leave out embers and spread that die down alone. */
  fire: .25, breach: .2,
  /** A system room below `broken` needs hands, and gets them until it is back to `mended`. */
  broken: 50, mended: 90,
  /** Hulls without pumps: water worth sending someone to bail, until only a puddle is left. It counts as a repair. */
  flooded: .2, puddle: .05,
  /** Below this health a pirate does not walk into a room that would hurt them. */
  hurt: 30, drowning: .7,
} as const;

const harmful = (r: Room) => r.fire > AVOID.fire || r.water > UPKEEP.drowning;
const byId = (a: Pirate, b: Pirate) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const same = (a: Job, b: Job | undefined) => a.kind === b?.kind && a.room === b.room;

/** Whether a room needs this upkeep. Work under way goes on until it is finished, or as far as torn canvas goes (`limit`, #74). */
function needed(duty: 'fire' | 'breach' | 'repair', r: Room, machinery: boolean, underWay: boolean, pumps: boolean, limit: number): boolean {
  if (duty === 'fire') return underWay ? r.fire > 0 : r.fire >= UPKEEP.fire;
  if (duty === 'breach') return underWay ? r.breach > 0 : r.breach >= UPKEEP.breach;
  return (machinery && r.health < (underWay ? Math.min(UPKEEP.mended, limit) : UPKEEP.broken)) || (!pumps && r.water > (underWay ? UPKEEP.puddle : UPKEEP.flooded));
}

/** Hands a fleet ship can take off their stations to meet a landing (#76): everyone but her helmsman and one gunner. */
function freeHands(c: Combat, crew: readonly Pirate[], station: (p: Pirate) => number): Set<Pirate> {
  const { helm, stations } = planOf(c.enemy), gunner = crew.find(p => !p.transit && stations.cannons.includes(station(p)));
  return new Set(crew.filter(p => p !== gunner && station(p) !== helm));
}
/** Boarders she can see coming once a line holds on her rail: on the rope or behind it. A hook still in the air may yet be pulled back. */
const landingParty = (c: Combat) => c.boarding.hooks.player.line && !c.player.crew.some(p => p.transit?.phase === 'attachment')
  ? c.player.crew.filter(p => p.transit && !p.transit.retreat && p.transit.destinationShip === 'enemy').length : 0;
/**
 * One job for each conscious enemy pirate aboard their own ship. A pirate with a boarding order is left out
 * unless they are the best one to meet a boarder.
 */
export function enemyJobs(c: Combat, weights: DutyWeights = DUTY_WEIGHTS): Map<Pirate, Job> {
  const aboard = occupants(c, 'enemy').filter(conscious), rooms = c.enemy.rooms, plan = planOf(c.enemy);
  const crew = aboard.filter(p => p.faction === 'enemy').sort(byId), jobs = new Map<Pirate, Job>();
  const boarders = aboard.filter(p => p.faction === 'player'), invaded = new Set(boarders.map(p => p.room));
  const current = new Map(crew.filter(p => !p.transit).map((p): [Pirate, Job] => [p, p.job ?? { kind: 'post', room: postOf(p) }]));

  const fleet = !!plan.vessel, stations = fleet ? stationsOf(c) : undefined, station = (p: Pirate) => stations?.get(p) ?? postOf(p);
  const open: (Job & { kind: Duty; owner?: Pirate; spare?: true })[] = [], pumps = hasSystem(c.enemy, 'pumps');
  // On a fleet hull a party is met by more than one, and at the rail before it lands (#76), by hands she can spare.
  const spare = fleet ? freeHands(c, crew, station) : null, landing = fleet ? landingParty(c) : 0;
  // The pay ship sees the line, never the captain's orders. One hand covers the chest,
  // the other meets the landing. When it moves, block the way out and give chase.
  const alarm = heist(c) && (landing > 0 || invaded.size > 0);
  if (alarm) {
    const thief = c.raid!.chest.state === 'carried' && carrier(c);
    // Pursue the nearest threat to Cargo, regardless of roster or tap order.
    const approaching = [...invaded].sort((a, b) => roomDistance(a, plan.haven, plan) - roomDistance(b, plan.haven, plan) || a - b);
    const targets = thief ? [plan.rail, thief.room] : [plan.haven, ...approaching, plan.rail];
    const watch = raidSize(c), response = [...new Set(targets)].slice(0, watch);
    // Seeing a larger party land or the prize move calls more hands off their
    // stations. Each has to walk there. Never abandon the wheel and last gun.
    const extra = Math.max(0, boarders.length - watch) + (thief ? 1 : 0);
    for (let i = 0; i < extra; i++) response.push(i % 2 ? plan.rail : thief ? thief.room : plan.haven);
    for (const room of response) open.push({ kind: 'repel', room, spare: true });
  }
  const reinforce = (room: number, here: number) => {
    const wanted = Math.min(raidSize(c), here + (room === plan.rail ? landing : 0)) - (here ? 1 : 0);
    for (let i = 0; i < wanted; i++) open.push({ kind: 'repel', room, spare: true });
  };
  rooms.forEach((r, room) => {
    // A room with a boarder in it is a fight first; nobody can work there until it is won.
    if (invaded.has(room)) {
      if (!alarm) {
        open.push({ kind: 'repel', room });
        if (spare) reinforce(room, boarders.filter(p => p.room === room).length);
      }
      return;
    }
    if (spare && !alarm) reinforce(room, 0);
    // One pirate sees to everything in a room, so it asks for one: for its heaviest need, or the one in hand.
    const inHand = (kind: Duty) => [...current.values()].some(job => same({ kind, room }, job));
    const needs = (['fire', 'breach', 'repair'] as const).filter(kind => needed(kind, r, plan.machinery.has(room), inHand(kind), pumps, mendLimit(c.enemy, room)))
      .sort((a, b) => weights[b] - weights[a] || Number(inHand(b)) - Number(inHand(a)));
    if (needs.length) open.push({ kind: needs[0], room });
  });
  if (c.enemy.expanded && !plan.vessel) for (const { id } of DECK_STATIONS) {
    if (invaded.has(id)) open.push({ kind: 'repel', room: id });
  }
  for (const p of crew) open.push({ kind: 'post', room: station(p), owner: p });

  const hurt = (p: Pirate) => p.health < UPKEEP.hurt;
  const can = (p: Pirate, job: typeof open[number]) => (!job.owner || job.owner === p) && (!job.spare || spare!.has(p))
    // Extra hands for a party that has not landed come from those with no boarding orders: a raid is not called off for it.
    && (!p.transit || job.kind === 'repel' && (!job.spare || invaded.has(job.room)))
    && (job.kind === 'repel' || !hurt(p) || p.room === job.room || !rooms[job.room] || !harmful(rooms[job.room]));
  // The hurt meet a boarder only when nobody fitter is free. Then the nearest, then whoever has no hook to drop.
  // A fleet ship keeps her wheel for as long as anyone else can go, and mends what her plan needs first.
  const wheel = (p: Pirate, job: Job) => fleet && station(p) === plan.helm && job.room !== plan.helm ? 1 : 0;
  const order = (p: Pirate, job: Job) => [job.kind === 'repel' && hurt(p) ? 1 : 0, wheel(p, job), fleet && job.kind === 'repair' ? repairRank(c, job.room) : 0,
    roomDistance(p.room, job.room, plan), p.transit ? 1 : 0];
  const menders = fleet ? Math.max(1, spareHands(crew.length)) : Infinity;
  for (const weight of [...new Set(open.map(job => weights[job.kind]))].sort((a, b) => b - a)) {
    const tier = open.filter(job => weights[job.kind] === weight);
    const take = (p: Pirate, job: Job) => { jobs.set(p, { kind: job.kind, room: job.room }); tier.splice(tier.indexOf(job as typeof open[number]), 1); };
    for (const p of crew) {
      const kept = jobs.has(p) ? undefined : tier.find(job => same(job, current.get(p)) && can(p, job));
      if (kept) take(p, kept);
    }
    // Only so many may be away mending at once, or a holed ship would stop fighting altogether.
    while (weight !== weights.repair || [...jobs.values()].filter(job => job.kind === 'repair').length < menders) {
      let best: { p: Pirate; job: Job; rank: number[] } | undefined;
      for (const p of crew) if (!jobs.has(p)) for (const job of tier) {
        if (!can(p, job)) continue;
        const rank = order(p, job), d = best ? rank.map((n, i) => n - best!.rank[i]).find(n => n !== 0) ?? 0 : -1;
        if (d < 0) best = { p, job, rank };
      }
      if (!best) break;
      take(best.p, best.job);
    }
  }
  // Nothing they can safely do: wait here, or in the nearest room that will not hurt them.
  for (const p of crew) if (!jobs.has(p) && !p.transit) {
    const safe = rooms.map((_, room) => room).filter(room => !harmful(rooms[room]));
    if (c.enemy.expanded && !plan.vessel) for (const { id } of DECK_STATIONS) if (!invaded.has(id)) safe.push(id);
    safe.sort((a, b) => roomDistance(p.room, a, plan) - roomDistance(p.room, b, plan) || a - b);
    jobs.set(p, { kind: 'rest', room: safe[0] ?? p.room });
  }
  return jobs;
}

/** An enemy pirate's job for display, or null when they are down, abroad or boarding. */
export function jobOf(p: Pirate): Job | null {
  return p.faction !== 'enemy' || p.shipId !== 'enemy' || p.transit || !conscious(p) ? null : p.job ?? { kind: 'post', room: postOf(p) };
}
/** "putting out a fire in Ward-witch". */
export function jobText({ kind, room }: Job, name: (room: number) => string = id => LOCATION_NAMES[id]): string {
  const where = name(room);
  switch (kind) {
    case 'repel': return `fighting boarders in ${where}`;
    case 'fire': return `putting out a fire in ${where}`;
    case 'breach': return `sealing a breach in ${where}`;
    case 'repair': return `repairing ${where}`;
    case 'post': return `on duty in ${where}`;
    case 'rest': return `badly hurt, resting in ${where}`;
  }
}
/** Enemy pirates who have left the room they are posted to, for the captain deciding where to raid. */
export function openPosts(c: Combat): { pirate: Pirate; post: number; job: Job }[] {
  const manned = new Set(occupants(c, 'enemy').filter(p => p.faction === 'enemy' && conscious(p)).map(p => p.room));
  return c.enemy.crew.flatMap(p => {
    const job = jobOf(p), post = postOf(p);
    const staffed = isStation(c.enemy, post) ? stationWorker(c, 'enemy', post) : manned.has(post);
    return job && job.room !== post && !staffed ? [{ pirate: p, post, job }] : [];
  });
}
