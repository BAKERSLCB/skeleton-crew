/**
 * Where everyone is drawn. The engine owns the room, the route and the time left; this turns them into a point on
 * the deck. A walk passes through real ladders, and the last step ends at the spot the pirate will stand on.
 * Nothing here feeds back into the battle.
 */
import { BOARDING, engaged, type ShipId } from '../boarding';
import { chestRoom } from '../cargo-raid';
import { stationWorker, type Combat, type Pirate } from '../combat';
import { taskOf, type Task } from '../duty';
import { station } from '../explore/crew';
import { oarPoints } from '../explore/oars';
import { LADDER_X as hatch, level, W, type Vessel } from '../explore/ships';
import { STEP_SECONDS, tripOf } from '../movement';
import { rowersAt } from '../oars';
import { kindAt, planOf } from '../plans';

export type Action = 'idle' | 'walk' | 'climb' | 'work' | 'fight' | 'down' | 'cross';
export interface Pose {
  id: string; name: string; faction: ShipId;
  /** The ship whose deck `x` and `y` are measured on. While crossing, `x` runs 0-1 from home rail to landing rail. */
  ship: ShipId; to?: ShipId; x: number; y: number; facing: -1 | 1; action: Action; task: Task | null;
  room: number; destination: number;
  /** Seconds since a blow landed on them. */
  hurt?: number;
}
export interface Spot { space: number; x: number }

const LANES = [158, 236, 312, 388, 118, 274, 350, 196, 420];
// Face the guard across the chest. Leave room for both cutlasses to swing
// and for a second raider to stand behind the first.
const RAIDERS = [303, 400, ...LANES], GUARDS = [115, ...LANES];
const SLIDE = 420;
/** Boarders come over the bow and land just inside it. */
const LANDING = 370;
const BENCH = Math.round(oarPoints()[1].stand.x);
const TENDED: ReadonlySet<string> = new Set(['ward', 'pumps', 'sails']);

/** Keeps one standing place per person, so nobody shuffles when somebody else arrives. */
export class Places {
  private spots = new Map<string, Spot>();
  private stood = new Map<string, { ship: ShipId; space: number; x: number }>();
  constructor(private vessels: Record<ShipId, Vessel>) {}
  private key = (ship: ShipId, p: Pirate) => ship + ':' + p.id;
  private tool(ship: ShipId, space: number) { return station(this.vessels[ship].rooms[space]); }
  /** The second seat at a bank of oars belongs to the second rower. */
  private second(c: Combat, ship: ShipId, space: number) { return kindAt(c[ship], space) === 'oars' ? { who: rowersAt(c, ship, space)[1], x: BENCH } : null; }

  /** Settles who stands where, then moves a relief over to the tool at walking pace. */
  update(c: Combat, dt: number) {
    const seen = new Set<string>();
    for (const ship of ['player', 'enemy'] as const) {
      const aboard = [...c.player.crew, ...c.enemy.crew].filter(p => p.shipId === ship && p.transit?.phase !== 'crossing');
      const groups = new Map<number, Pirate[]>();
      for (const p of aboard) groups.set(p.destination, [...groups.get(p.destination) ?? [], p]);
      for (const [space, here] of groups) {
        // Whoever is about to cross waits at the rail itself, next to the line, and leaves the harpoon to others.
        const leaving = here.filter(p => p.health > 0 && p.transit && space === planOf(c[ship]).rail && p.transit.originShip === ship);
        const [tool] = this.tool(ship, space), working = stationWorker(c, ship, space), worker = working && !leaving.includes(working) ? working : null;
        const old = (p: Pirate) => { const s = this.spots.get(this.key(ship, p)); return s?.space === space ? s : undefined; };
        // The tool belongs to whoever works it. An invader stands off to one side.
        const holder = worker ?? here.find(p => old(p)?.x === tool && p.health > 0 && !leaving.includes(p)) ?? here.find(p => p.faction === ship && p.health > 0 && !leaving.includes(p));
        const second = this.second(c, ship, space), mate = second?.who && second.who !== holder ? second.who : null;
        const taken = new Set<number>(holder ? [tool] : []); if (mate) taken.add(second!.x);
        const prize = ship === 'enemy' && c.raid && space === chestRoom(c);
        const free = (p: Pirate) => {
          const lanes = !prize ? LANES : p.faction === 'player' ? RAIDERS : GUARDS;
          return lanes.find(x => [...taken].every(t => Math.abs(t - x) > 44)) ?? lanes.find(x => !taken.has(x)) ?? 158;
        };
        for (const p of here) if (p !== holder && p !== mate) { const spot = old(p); if (spot && !taken.has(spot.x)) taken.add(spot.x); }
        const kept = new Set<number>(taken.size && holder ? [tool] : []); if (mate) kept.add(second!.x);
        for (const p of here) {
          const key = this.key(ship, p), spot = old(p); seen.add(key);
          let x = tool;
          if (leaving.includes(p)) x = LANDING - 52 * (leaving.indexOf(p) % 6);
          else if (p === mate) x = second!.x;
          else if (p !== holder) { x = spot && !kept.has(spot.x) ? spot.x : free(p); taken.add(x); kept.add(x); }
          this.spots.set(key, { space, x });
          if (p.travel > 0) continue;
          const at = this.stood.get(p.id);
          if (at?.ship !== ship || at.space !== p.room) this.stood.set(p.id, { ship, space: p.room, x });
          else if (at.x !== x && p.health > 0) at.x += Math.sign(x - at.x) * Math.min(Math.abs(x - at.x), SLIDE * dt);
        }
      }
    }
    for (const key of this.spots.keys()) if (!seen.has(key)) this.spots.delete(key);
  }
  /** Where this person is standing. `space` asks about a room they are about to leave. */
  spot(ship: ShipId, p: Pirate, space = p.destination): { x: number; sliding: -1 | 0 | 1; tool: boolean } {
    const x = this.goal(ship, p), at = this.stood.get(p.id);
    if (at?.space === space && at.ship === ship) return { x: at.x, sliding: Math.sign(x - at.x) as -1 | 0 | 1, tool: this.seated(ship, p, x) };
    return { x, sliding: 0, tool: this.seated(ship, p, x) };
  }
  private seated(ship: ShipId, p: Pirate, x: number) { return x === this.tool(ship, p.destination)[0] || (x === BENCH && this.vessels[ship].rooms[p.destination].kind === 'oars'); }
  /** The place kept for them at the end of the walk. */
  goal(ship: ShipId, p: Pirate) { return this.spots.get(this.key(ship, p))?.x ?? this.tool(ship, p.destination)[0]; }
  arrive(ship: ShipId, p: Pirate, x: number) { this.stood.set(p.id, { ship, space: p.room, x }); }
}

/** The point `share` of the way along a step, going to the ladder first when the step changes deck. */
export function along(a: { x: number; y: number }, b: { x: number; y: number }, ladder: number, share: number) {
  const legs = a.y === b.y ? [a, b] : [a, { x: ladder, y: a.y }, { x: ladder, y: b.y }, b];
  const lengths = legs.slice(1).map((p, i) => Math.hypot(p.x - legs[i].x, p.y - legs[i].y));
  let left = Math.max(0, Math.min(1, share)) * lengths.reduce((s, n) => s + n, 0);
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i] || i === lengths.length - 1) {
      const p = legs[i], q = legs[i + 1], k = lengths[i] ? Math.min(1, left / lengths[i]) : 1;
      return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, climbing: p.x === q.x && p.y !== q.y, heading: Math.sign(q.x - p.x) };
    }
    left -= lengths[i];
  }
  return { ...b, climbing: false, heading: 0 };
}

/** One step of a walk, fixed when it starts so that a new order never makes anyone jump. */
interface Stride { room: number; x: number; next: number; nextX: number }

/** Everyone in the battle, placed after each simulation step. */
export class Cast {
  poses: Pose[] = [];
  private places: Places;
  private strides = new Map<string, Stride>();
  private health = new Map<string, { health: number; hit: number }>();
  constructor(vessels: Record<ShipId, Vessel>) { this.places = new Places(vessels); }
  /** A blow takes a visible bite. Fire and cold wear people down without one. */
  private hurt(c: Combat, p: Pirate) {
    const was = this.health.get(p.id), lost = (was?.health ?? p.health) - p.health, fighting = engaged(c, p);
    const hit = lost > 2 || (lost > 0 && fighting && c.elapsed - (was?.hit ?? -9) > .8) ? c.elapsed : was?.hit ?? -9;
    this.health.set(p.id, { health: p.health, hit });
    return hit < 0 ? undefined : c.elapsed - hit;
  }
  update(c: Combat, dt: number): Pose[] {
    this.places.update(c, dt);
    return this.poses = [...c.player.crew, ...c.enemy.crew].map(p => ({ ...this.pose(c, p), hurt: c.result ? undefined : this.hurt(c, p) }));
  }
  private pose(c: Combat, p: Pirate): Pose {
    const ship = p.shipId, plan = planOf(c[ship]), t = p.transit;
    const base = { id: p.id, name: p.name, faction: p.faction, ship, room: p.room, destination: p.destination, task: null };
    if (t?.phase === 'crossing' && p.health > 0) {
      const { rail } = planOf(c[t.destinationShip]);
      this.strides.set(p.id, { room: rail, x: LANDING, next: rail, nextX: LANDING });
      return { ...base, ship: t.originShip, to: t.destinationShip, x: 1 - t.remaining / BOARDING.cross, y: 0, facing: 1, action: 'cross' };
    }
    const at = (id: number, local: number) => { const { col, row } = plan.spaces[id]; return { x: col * W + local, y: level(row) }; };
    let last = this.strides.get(p.id);
    if (p.travel <= 0) {
      // Coming in at the ladder, a pirate walks the rest of the way to a place of their own.
      if (last) {
        // Someone who falls half way lies where they were last seen, inside the room the engine puts them in.
        const seen = p.health <= 0 && last.next !== p.room ? this.poses.find(q => q.id === p.id) : undefined, edge = plan.spaces[p.room].col * W;
        const fell = seen?.ship === ship ? seen.action === 'climb' ? hatch : Math.max(60, Math.min(390, seen.x - edge)) : last.x;
        this.places.arrive(ship, p, last.next === p.room ? last.nextX : fell); this.strides.delete(p.id);
      }
      const { x: spot, sliding, tool } = this.places.spot(ship, p), task = taskOf(c, p);
      // The ward, the pumps and the winch run on power, but whoever stands at one keeps a hand on it.
      const tends = tool && p.faction === ship && TENDED.has(plan.spaces[p.room].kind);
      const facing = tool && p.faction === ship ? station(plan.vessel!.rooms[p.room])[1] : spot > W / 2 ? -1 : 1;
      const action: Action = p.health <= 0 ? 'down' : engaged(c, p) ? 'fight' : sliding ? 'walk' : task && task !== 'heal' && (task !== 'idle' || tends) ? 'work' : 'idle';
      return { ...base, ...at(p.room, spot), facing: sliding || facing, action, task };
    }
    const { room, route, step, backtrack } = tripOf(c[ship].rooms, p, plan), next = (backtrack ?? route)[0] ?? p.destination;
    if (!last || last.room !== room || last.next !== next) {
      const x = !last ? this.places.spot(ship, p, p.room).x : last.next === room && last.room !== room ? last.nextX : last.room === room ? last.x : hatch;
      const ends = !backtrack && route.length <= 1;
      last = { room, x, next, nextX: ends ? this.places.goal(ship, p) : hatch };
      this.strides.set(p.id, last);
    }
    let done = backtrack ? step / STEP_SECONDS : 1 - step / STEP_SECONDS;
    // A group recalled in one tap walks the very same path at the very same time.
    // Ease them past each other within a step. They still hit each ladder and
    // arrive in each room on the simulation's exact tick.
    const prize = c.raid?.chest;
    if (prize?.state === 'carried' && p.faction === 'player' && t?.retreat && !backtrack) {
      done += (prize.by === p.id ? .6 : -.6) * done * (1 - done);
    }
    const point = along(at(room, last.x), at(next, last.nextX), plan.spaces[room].col * W + hatch, done);
    const facing = (point.heading * (backtrack ? -1 : 1) || 1) as -1 | 1;
    return { ...base, room, x: point.x, y: point.y, facing, action: point.climbing ? 'climb' : 'walk' };
  }
}
/** Between two samples of the same person. A change of ship or of kind of movement is not smoothed. */
export function between(a: Pose | undefined, b: Pose, share: number): Pose {
  if (!a || a.ship !== b.ship || (a.action === 'cross') !== (b.action === 'cross') || Math.hypot(a.x - b.x, a.y - b.y) > W / 2) return b;
  return { ...b, x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share };
}
