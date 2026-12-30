/**
 * What each enemy pirate aboard their own ship should be doing (#47). `enemyJobs` is pure: the 2 s decision
 * clock in `boarding.ts` calls it, stores the answer on each pirate and gives the walking orders.
 *
 * Every open job has a weight and is for one pirate. The heaviest are filled first, each by the nearest pirate
 * who can take it. Whoever already has a job of that weight keeps it, so only something strictly heavier ever
 * moves them; that, and the gap between the "start" and "done" levels in `UPKEEP`, is what stops dithering.
 */
import { conscious, occupants } from './boarding';
import { mendLimit } from './canvas';
import { isStation, postOf, stationWorker, type Combat, type Pirate, type Room } from './combat';
import { DUTY } from './duty';
import { AVOID, roomDistance } from './movement';
import { DECK_STATIONS, LOCATION_NAMES } from './locations';
import { hasSystem, kindAt, planOf } from './plans';
import { sailCondition } from './sails';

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

/**
 * Who stands in at a fleet ship's wheel (#73) when nobody posted there is aboard and on their feet. Guns and the
 * rail give up their hand last. The choice depends only on who is fit, so it holds until that changes.
 */
function reliefHelmsman(c: Combat, crew: Pirate[]): Pirate | undefined {
  const { vessel, helm, rail, stations } = planOf(c.enemy);
  if (!vessel || crew.length < 2 || crew.some(p => postOf(p) === helm)) return undefined;
  const busy = (p: Pirate) => postOf(p) === rail || stations.cannons.includes(postOf(p));
  return crew.find(p => !p.transit && !busy(p)) ?? crew.find(p => !p.transit);
}
/** How many the Black Fin sends over at once, or sets against a landing (#76). The galleon has hands for one more. */
export const RAID = { party: 2, galleon: 3 } as const;
export const raidSize = (c: Combat) => c.enemy.hullClass === 'galleon' ? RAID.galleon : RAID.party;
/** Hands she can take off their stations: everyone but her helmsman and one gunner. */
function spareHands(c: Combat, crew: readonly Pirate[], station: (p: Pirate) => number): Set<Pirate> {
  const { helm, stations } = planOf(c.enemy), gunner = crew.find(p => !p.transit && stations.cannons.includes(station(p)));
  return new Set(crew.filter(p => p !== gunner && station(p) !== helm));
}
/** Boarders she can see coming once a line holds on her rail: on the rope or behind it. A hook still in the air may yet be pulled back. */
const landingParty = (c: Combat) => c.boarding.hooks.player.line && !c.player.crew.some(p => p.transit?.phase === 'attachment')
  ? c.player.crew.filter(p => p.transit && !p.transit.retreat && p.transit.destinationShip === 'enemy').length : 0;
/** Hands at home she can send over. Whoever is really at a gun is the one kept for it, before a gunner busy elsewhere. */
export function raidHands(c: Combat, jobs: ReadonlyMap<Pirate, Job>): Set<Pirate> {
  const posted = (p: Pirate) => jobs.get(p)!.kind === 'post', home = c.enemy.crew.filter(p => jobs.has(p));
  return spareHands(c, [...home.filter(posted), ...home.filter(p => !posted(p))], p => posted(p) ? jobs.get(p)!.room : postOf(p));
}
/**
 * Who goes over now, first raider first; nobody when none can be spared. Whoever keeps the rail leads, and the raid
 * waits while a fire or a repair keeps them busy. With no such hand to spare, any other fit one on duty leads.
 */
export function raidParty(c: Combat, jobs: ReadonlyMap<Pirate, Job>): Pirate[] {
  const spare = raidHands(c, jobs), { rail } = planOf(c.enemy), lead = c.enemy.crew.find(p => spare.has(p) && postOf(p) === rail);
  if (lead && !['post', 'rest'].includes(jobs.get(lead)!.kind)) return [];
  const rest = c.enemy.crew.filter(p => p !== lead && spare.has(p) && jobs.get(p)!.kind === 'post' && p.health >= UPKEEP.hurt);
  return [...lead ? [lead] : [], ...rest].slice(0, raidSize(c));
}
/**
 * Who stands in at a harpoon (#75) whose own hand is away or down, which is most of the time once a raid has gone over
 * the rail. Nobody leaves a gun, another harpoon or the wheel for it.
 */
function reliefHarpooner(c: Combat, crew: Pirate[], helmsman: Pirate | undefined): [Pirate, number] | undefined {
  const { helm, stations } = planOf(c.enemy), mounts = (c.enemy.harpoons ?? []).map(h => h.space);
  const bay = mounts.find(id => c.enemy.crew.some(p => postOf(p) === id) && !crew.some(p => postOf(p) === id));
  const p = bay === undefined ? undefined : crew.find(p => !p.transit && p !== helmsman && postOf(p) !== helm && !stations.cannons.includes(postOf(p)) && !mounts.includes(postOf(p)));
  return p && [p, bay!];
}
/**
 * Who takes to the oars (#77) when her canvas is gone and she wants to close or run. Only spare hands: whoever keeps the
 * wheel, a gun, a harpoon, the rigging or the rail stays there, and a fire or a leak still comes first. The choice
 * depends only on who is fit, and they go back to their posts once she has canvas again or no reason to move.
 */
function reliefRowers(c: Combat, crew: Pirate[], taken: (Pirate | undefined)[]): Map<Pirate, number> {
  const { banks, rail } = planOf(c.enemy), order = c.helm?.orders.enemy, seats = banks.filter(id => kindAt(c.enemy, id) === 'oars').flatMap(id => Array.from({ length: DUTY.seats }, () => id));
  if (!seats.length || (order !== 'close' && order !== 'disengage') || sailCondition(c, 'enemy') > 0) return new Map();
  const spare = crew.filter(p => !p.transit && !taken.includes(p) && p.health >= UPKEEP.hurt && postOf(p) !== rail && (seats.includes(postOf(p)) || !isStation(c.enemy, postOf(p))));
  return new Map(spare.slice(0, seats.length).map((p, i) => [p, seats[i]]));
}
/**
 * One job for each conscious enemy pirate aboard their own ship. A pirate with a boarding order is left out
 * unless they are the best one to meet a boarder.
 */
export function enemyJobs(c: Combat, weights: DutyWeights = DUTY_WEIGHTS): Map<Pirate, Job> {
  const aboard = occupants(c, 'enemy').filter(conscious), rooms = c.enemy.rooms, plan = planOf(c.enemy);
  const crew = aboard.filter(p => p.faction === 'enemy').sort(byId), jobs = new Map<Pirate, Job>();
  const invaded = new Set(aboard.filter(p => p.faction === 'player').map(p => p.room));
  const current = new Map(crew.filter(p => !p.transit).map((p): [Pirate, Job] => [p, p.job ?? { kind: 'post', room: postOf(p) }]));

  const relief = reliefHelmsman(c, crew), harpooner = reliefHarpooner(c, crew, relief), rowers = reliefRowers(c, crew, [relief, harpooner?.[0]]);
  const station = (p: Pirate) => p === relief ? plan.helm! : p === harpooner?.[0] ? harpooner[1] : rowers.get(p) ?? postOf(p);
  const open: (Job & { kind: Duty; owner?: Pirate; spare?: true })[] = [], pumps = hasSystem(c.enemy, 'pumps');
  // On a fleet hull a party is met by more than one, and at the rail before it lands (#76), by hands she can spare.
  const spare = plan.vessel ? spareHands(c, crew, station) : null, landing = spare ? landingParty(c) : 0;
  const reinforce = (room: number, here: number) => {
    const wanted = Math.min(raidSize(c), here + (room === plan.rail ? landing : 0)) - (here ? 1 : 0);
    for (let i = 0; i < wanted; i++) open.push({ kind: 'repel', room, spare: true });
  };
  rooms.forEach((r, room) => {
    // A room with a boarder in it is a fight first; nobody can work there until it is won.
    if (invaded.has(room)) { open.push({ kind: 'repel', room }); if (spare) reinforce(room, aboard.filter(p => p.faction === 'player' && p.room === room).length); return; }
    if (spare) reinforce(room, 0);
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
  const order = (p: Pirate, job: Job) => [job.kind === 'repel' && hurt(p) ? 1 : 0, roomDistance(p.room, job.room, plan), p.transit ? 1 : 0];
  for (const weight of [...new Set(open.map(job => weights[job.kind]))].sort((a, b) => b - a)) {
    const tier = open.filter(job => weights[job.kind] === weight);
    const take = (p: Pirate, job: Job) => { jobs.set(p, { kind: job.kind, room: job.room }); tier.splice(tier.indexOf(job as typeof open[number]), 1); };
    for (const p of crew) {
      const kept = jobs.has(p) ? undefined : tier.find(job => same(job, current.get(p)) && can(p, job));
      if (kept) take(p, kept);
    }
    for (;;) {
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
