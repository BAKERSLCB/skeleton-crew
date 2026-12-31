/**
 * Walking about a ship, one adjacent room at a time (#46). Every order (a move, staging for a hook, falling
 * back to retreat, the enemy's own decisions) goes through `walkTo` and every tick through `walk`.
 *
 * `Pirate.room` is always the room they are really in, so its fire, water and fights reach them there. A step
 * takes `STEP_SECONDS` and ends in the next room; `Pirate.travel` is the walking time left for the whole trip.
 * The route is chosen when the order is given and does not change by itself.
 */
import type { Pirate, Room } from './combat';
import { planDistance, WORKING_PLAN, type HullPlan } from './plans';

/** Walking time between two adjacent rooms at full speed. */
export const STEP_SECONDS = 1.2;
/** What makes a room worth walking around: fire that burns crew, and water deep enough to harm the room. */
export const AVOID = { fire: .05, water: .4 } as const;
const EPSILON = 1e-8;
// The plan says which rooms join up. It defaults to the six-room ship with its working deck; every caller that
// has a ship passes that ship's own.
export const roomDistance = (a: number, b: number, plan: HullPlan = WORKING_PLAN) => planDistance(plan, a, b);
export const walking = (p: Pirate) => p.travel > 0 && (p.room !== p.destination || !!p.backtrack);

/** Roughly the health a second in this room costs, and for water the time lost as well. */
const danger = (r: Room) => (r.fire > AVOID.fire ? r.fire * 2.5 : 0) + (r.water > AVOID.water ? r.water : 0);

/**
 * The rooms to enter, in order, ending at `to`. All shortest routes compete; the least fire and deep water on
 * the way wins. Then a step already begun `towards` a room is kept, and last comes the fixed order: along the
 * deck first, changing deck as late as possible.
 */
export function planRoute(rooms: readonly Room[], from: number, to: number, towards?: number, plan: HullPlan = WORKING_PLAN): number[] {
  const start = plan.spaces[from], end = plan.spaces[to];
  if (!start || !end) return [];
  const route: number[] = [];
  let best: number[] = [], bestDanger = Infinity;
  // A shortest route always reduces the distance on one axis. Explore
  // horizontal steps first, preserving the original two-deck tie break. Every column has a ladder.
  function visit(x: number, y: number, cost: number) {
    const at = plan.rows[y][x];
    if (at === to) {
      const tied = Math.abs(cost - bestDanger) <= EPSILON;
      if (tied ? route[0] === towards && best[0] !== towards : cost < bestDanger) {
        best = [...route]; bestDanger = cost;
      }
      return;
    }
    if (at !== from && rooms[at]) cost += danger(rooms[at]);
    const advance = (nx: number, ny: number) => {
      route.push(plan.rows[ny][nx]);
      visit(nx, ny, cost);
      route.pop();
    };
    if (x !== end.col) advance(x + Math.sign(end.col - x), y);
    if (y !== end.row) advance(x, y + Math.sign(end.row - y));
  }
  visit(start.col, start.row, 0);
  return best;
}

export interface Trip { room: number; route: number[]; backtrack?: number[];
  /** Walking time left in the current step. */
  step: number }
/**
 * Where a walker is and what is left of the trip. A state recorded before routes existed holds only an origin,
 * a destination and the time left; it gets the usual route and the room that much walking has reached.
 */
export function tripOf(rooms: readonly Room[], p: Pirate, plan: HullPlan = WORKING_PLAN): Trip {
  let room = p.room;
  const known = p.route?.length && p.route.at(-1) === p.destination && !p.route.includes(room)
    && p.route.every((next, i) => planDistance(plan, i ? p.route![i - 1] : room, next) === 1);
  const route = known ? [...p.route!] : planRoute(rooms, room, p.destination, undefined, plan);
  const returning = p.travel - STEP_SECONDS * route.length;
  if (p.backtrack && returning > EPSILON) return { room, route, step: returning, backtrack: p.backtrack };
  while (route.length && p.travel <= STEP_SECONDS * (route.length - 1) + EPSILON) room = route.shift()!;
  return { room, route, step: Math.max(0, p.travel - STEP_SECONDS * Math.max(0, route.length - 1)) };
}

/** Stops a pirate in the room they are in. */
export function stand(p: Pirate) { p.destination = p.room; p.travel = 0; delete p.route; delete p.backtrack; }

/**
 * Keep progress if the next step stays the same. On a deck step, a change
 * of direction first retraces the distance already travelled. Until then
 * a pirate cannot work or start a different step. Walks inside the six-room
 * ships keep their original immediate stop and restart rule; on the fleet's
 * hulls every step is retraced.
 */
export function walkTo(rooms: readonly Room[], p: Pirate, to: number, plan: HullPlan = WORKING_PLAN) {
  if (!plan.spaces[to] || !plan.spaces[p.room]) return;
  const trip = walking(p) ? tripOf(rooms, p, plan) : null;
  const retraced = (id: number) => !!plan.vessel || plan.spaces[id].row === 0;
  if (trip) p.room = trip.room;
  const outward = trip?.backtrack ?? trip?.route;
  const route = planRoute(rooms, p.room, to, outward?.[0], plan);
  const duration = STEP_SECONDS * route.length;
  delete p.backtrack;
  if (trip && outward?.length && (retraced(p.room) || retraced(outward[0]))) {
    const distance = trip.backtrack ? trip.step : STEP_SECONDS - trip.step;
    if (route[0] === outward[0]) p.travel = duration - distance;
    else {
      if (distance > EPSILON) p.backtrack = outward.slice(0, 2);
      p.travel = duration + Math.max(0, distance);
    }
  } else {
    p.travel = trip && trip.route[0] === route[0] ? p.travel + STEP_SECONDS * (route.length - trip.route.length) : duration;
  }
  if (p.travel <= EPSILON) { stand(p); return; }
  p.destination = to; p.route = route;
}

/** Share of full walking speed: low spirits and flood water both slow a pirate. */
export const walkRate = (p: Pirate, room: Room | undefined) => (p.morale < 35 ? .6 : 1) * (1 - (room?.water ?? 0) * .55);

/** One tick of walking. The room being left sets the pace. */
export function walk(rooms: readonly Room[], p: Pirate, dt: number, plan: HullPlan = WORKING_PLAN) {
  if (!plan.spaces[p.destination]) { stand(p); return; }
  const settle = () => {
    const trip = tripOf(rooms, p, plan);
    p.room = trip.room; p.route = trip.route;
    if (!trip.backtrack) delete p.backtrack;
  };
  settle();
  p.travel = Math.max(0, p.travel - dt * walkRate(p, rooms[p.room]));
  if (p.travel < EPSILON) { p.travel = 0; p.room = p.destination; stand(p); } else settle();
}

/** Real seconds until arrival if conditions along the route stay as they are. */
export function arrivalSeconds(rooms: readonly Room[], p: Pirate, plan: HullPlan = WORKING_PLAN): number {
  if (p.travel <= 0) return 0;
  const { room, route, step, backtrack } = tripOf(rooms, p, plan);
  const returning = backtrack ? step / walkRate(p, rooms[room]) : 0;
  return route.reduce((sum, _, i) => sum + (i || backtrack ? STEP_SECONDS : step) / walkRate(p, rooms[i ? route[i - 1] : room]), returning);
}
