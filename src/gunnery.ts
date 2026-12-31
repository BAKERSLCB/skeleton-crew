/**
 * Guns on the fleet's hulls (#85). Every cannon room and deck gun is its own weapon: its own charge, crew, aim,
 * damage and muzzle. It loads only while someone works it. Shots take longer to cross a wider gap, and ward, dodge
 * and bracing are decided when they land, so a late order still counts.
 *
 * The voyage's single repeating cannon stays in `combat.ts`.
 */
import { loaded, loadFor } from './ammo';
import { shipId, type ShipId } from './boarding';
import { isBound, paceOf } from './captives';
import { profileOf } from './profiles';
import { BROADSIDE, bracingPirate, efficiency, enemyReload, impact, SPECIALIST, type Broadside, type Combat, type Pirate, type Ship, type SystemModifier } from './combat';
import { emitCue } from './cues';
import { operator } from './duty';
import { flightTime } from './helm';
import { kindAt, planOf } from './plans';
import { rivalTargets } from './rival';
import { canvasState } from './sails';

export interface Gun { space: number; charge: number;
  /** Player: a room picked for this gun alone, otherwise null to follow `Combat.target`. Enemy: the room it has committed to. */
  aim: number | null }
export interface Shot { side: ShipId; gun: number; room: number; damage: number; roomMultiplier: number;
  /** Chain shot (#74). Its effect is already in the two numbers above; this is for drawing it. */
  chain?: true;
  /** Seconds until it lands, out of `flight`, which is settled as it leaves the gun. */
  left: number; flight: number }

export const GUNNERY = {
  /** Each extra crewed gun adds half a gun's rate of fire: they share the same powder and power. */
  extraGun: .5,
  /** A deck gun throws a lighter ball, more often. */
  deckgun: { damage: .6, reload: .75 },
} as const;

export function mountGuns(ship: Ship): Gun[] {
  return planOf(ship).stations.cannons.map(space => ({ space, charge: 0, aim: null }));
}
const light = (ship: Ship, space: number) => kindAt(ship, space) === 'deckgun';
/** Seconds this gun takes at power 2 with nothing in its way. */
export function gunReload(c: Combat, side: ShipId, space: number): number {
  return (side === 'enemy' ? enemyReload(c) : c.modifiers.weapon.reload) * (light(c[side], space) ? GUNNERY.deckgun.reload : 1);
}
export interface GunReading { rate: number; worker: Pirate | null; problems: SystemModifier[] }
/** What one gun does in `dt` seconds, as a share of its reload, and what holds it back. */
export function readGun(c: Combat, side: ShipId, gun: Gun, dt = 1, fighting?: Set<Pirate>, crewed = crewedGuns(c, side, fighting)): GunReading {
  const ship = c[side], room = ship.rooms[gun.space], captured = c.boarding.capture[side][gun.space].captured;
  const worker = operator(c, side, gun.space, fighting), power = ship.power.cannons;
  const boost = worker?.trait === SPECIALIST.cannons!.trait && !isBound(worker) ? SPECIALIST.cannons!.boost : 1, pace = worker ? paceOf(worker) : 1;
  const share = crewed > 1 ? (1 + GUNNERY.extraGun * (crewed - 1)) / crewed : 1;
  const rate = captured || !worker ? 0 : dt / gunReload(c, side, gun.space) * power / 2 * efficiency(ship, gun.space) * boost * share * pace;
  const problems: SystemModifier[] = [];
  if (captured) problems.push({ kind: 'captured', loss: 1 });
  if (power <= 0) problems.push({ kind: 'unpowered', loss: 1 });
  if (!worker && !captured) problems.push({ kind: 'unmanned', loss: 1 });
  if (room.health < 99.5) problems.push({ kind: 'damaged', loss: 1 - room.health / 100 });
  if (room.water * .65 >= .005) problems.push({ kind: 'flooded', loss: room.water * .65 });
  return { rate, worker, problems };
}
export function crewedGuns(c: Combat, side: ShipId, fighting?: Set<Pirate>): number {
  return (c[side].guns ?? []).filter(g => !c.boarding.capture[side][g.space].captured && operator(c, side, g.space, fighting)).length;
}
export const gunTarget = (c: Combat, gun: Gun) => gun.aim ?? c.target;
/** Points one gun at a room, or back at the ship's shared target with null. */
export function aimGun(c: Combat, space: number, room: number | null): boolean {
  const gun = c.player.guns?.find(g => g.space === space);
  if (!gun || c.result || (room !== null && !c.enemy.rooms[room])) return false;
  gun.aim = room;
  return true;
}

function fire(c: Combat, side: ShipId, gun: Gun, room: number) {
  const { damage, roomMultiplier } = side === 'player' ? c.modifiers.weapon : { damage: profileOf(c).damage, roomMultiplier: 2 };
  const flight = flightTime(c), load = loadFor(c[side], c[side === 'player' ? 'enemy' : 'player'], room);
  c.shots!.push({ side, gun: gun.space, room, roomMultiplier: roomMultiplier * load.roomMultiplier, damage: damage * (light(c[side], gun.space) ? GUNNERY.deckgun.damage : 1) * load.damage,
    ...(loaded(c[side]) === 'chain' ? { chain: true as const } : {}), left: flight, flight });
  gun.charge = 0;
  emitCue(c, { kind: 'cannon', ship: side, room, gun: gun.space });
}
export function stepGuns(c: Combat, dt: number, fighting: Set<Pirate>) {
  for (const shot of c.shots!) {
    shot.left = Math.max(0, shot.left - dt);
    if (shot.left >= 1e-8) continue;
    const at = shot.side === 'player' ? 'enemy' : 'player', rigging = kindAt(c[at], shot.room) === 'rigging', before = rigging && canvasState(c, at, shot.room);
    impact(c, c[at], shot.room, shot.damage, shot.side === 'enemy', shot.roomMultiplier, true);
    const now = rigging && canvasState(c, at, shot.room);
    if (now !== before) c.events.push(`${at === 'player' ? 'Our' : 'Enemy'} canvas is ${now === 'lost' ? 'shot away' : 'torn'}.`);
  }
  c.shots = c.shots!.filter(shot => shot.left >= 1e-8);
  for (const side of ['player', 'enemy'] as const) {
    const crewed = crewedGuns(c, side, fighting);
    for (const gun of c[side].guns!) {
      const { rate } = readGun(c, side, gun, dt, fighting, crewed);
      // A stalled gun keeps both its charge and its target.
      if (rate <= 0) continue;
      gun.charge = Math.min(1, gun.charge + rate);
      // However much power the Black Fin gives them, the warning is never shorter: a faster gun picks its room earlier.
      // The voyage opponent keeps its own rule and its own draw exactly.
      const lead = c.rival ? Math.max(1 / gunReload(c, side, gun.space), rate / dt) : 1 / gunReload(c, side, gun.space);
      if (side === 'enemy' && gun.aim === null && gun.charge >= 1 - BROADSIDE.warning * lead) {
        if (c.rival) { const rooms = rivalTargets(c); gun.aim = rooms[Math.floor(c.rng() * rooms.length)]; }
        else gun.aim = Math.floor(c.rng() * c.player.rooms.length);
      }
      if (gun.charge < 1) continue;
      fire(c, side, gun, side === 'player' ? gunTarget(c, gun) : gun.aim!);
      if (side === 'enemy') gun.aim = null;
    }
  }
}
/** Every enemy shot the captain can still answer: balls in the air first, then guns that have picked a room. */
export function incomingShots(c: Combat): Broadside[] {
  if (c.result) return [];
  const crewed = crewedGuns(c, 'enemy');
  return [
    ...(c.shots ?? []).filter(s => s.side === 'enemy').map(s => ({ room: s.room, seconds: s.left, held: false, bracer: bracingPirate(c, s.room), gun: s.gun })),
    ...(c.enemy.guns ?? []).filter(g => g.aim !== null).map(g => {
      const { rate } = readGun(c, 'enemy', g, 1, undefined, crewed);
      return { room: g.aim!, seconds: rate > 0 ? (1 - g.charge) / rate + flightTime(c) : Infinity, held: rate <= 0, bracer: bracingPirate(c, g.aim!), gun: g.space };
    }),
  ].sort((a, b) => a.seconds - b.seconds || a.gun - b.gun);
}
/** The whole battery's rate, for the power rail. */
export function batteryRate(c: Combat, ship: Ship, dt: number, fighting?: Set<Pirate>): number {
  const side = shipId(c, ship), crewed = crewedGuns(c, side, fighting);
  return (ship.guns ?? []).reduce((sum, gun) => sum + readGun(c, side, gun, dt, fighting, crewed).rate, 0);
}
