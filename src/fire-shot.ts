/**
 * The Black Fin's second tactic (#16): fire shot. Every other broadside she loads is one. She picks a room nobody
 * stands in, never one her own boarders are in or bound for, and marks it early. The ward does not stop it, and it
 * sets the room alight. A pirate standing there when it lands smothers it, Sails may dodge it, and captured or jammed
 * guns hold it, like any other shot.
 *
 * It is the voyage's raider only: `Combat.broadsides` counts her shots, and neither the Pale Sovereign nor any fleet
 * battle has it.
 */
import { bracingPirate, clamp, moraleRate, ROOM_NAMES, systemOutput, type Combat, type Pirate } from './combat';
import { engaged, occupants, stationary } from './boarding';
import { emitCue } from './cues';
import { arrivalSeconds, roomDistance, STEP_SECONDS } from './movement';

export const FIRE_SHOT = {
  /** Seconds of a full-rate reload the room is marked for: the longest walk aboard takes under four. */
  warning: 8,
  /** What it does to a room nobody stands in: hull at once, then a fire above the level that spreads. */
  hull: 5, fire: .6,
} as const;
/** Whether the shot in the raider's guns now is fire. The first she fires is a plain broadside. */
export const loadsFire = (c: Combat) => c.broadsides !== undefined && c.broadsides % 2 === 1;
/** Whether one of her own is in this room of ours or on the way to it. Whoever went to smother a shot there would have a fight first. */
const raided = (c: Combat, room: number) => c.enemy.crew.some(p => p.health > 0 && (p.transit && !p.transit.retreat
  ? p.transit.destinationShip === 'player' && p.transit.destinationRoom === room
  : p.shipId === 'player' && p.transit?.phase !== 'crossing' && (p.room === room || p.destination === room)));
/** A room with neither our crew on their feet nor a boarder in it, else any without a boarder. One roll either way. */
export function fireTarget(c: Combat): number {
  const rooms = c.player.rooms.map((_, room) => room), empty = rooms.filter(room => !occupants(c, 'player', room).some(p => p.faction === 'player' && p.health > 0 && stationary(p)));
  const from = [empty, rooms].map(all => all.filter(room => !raided(c, room))).find(all => all.length) ?? rooms;
  return from[Math.floor(c.rng() * from.length)];
}
/** The shot lands: past the ward, and on fire unless it misses or somebody is standing there. */
export function landFire(c: Combat, room: number) {
  emitCue(c, { kind: 'cannon', ship: 'enemy', room });
  const shown = (kind: 'hit' | 'dodge' | 'smothered', text: string) => { c.effects.push({ fromEnemy: true, room, kind, life: 1.1 }); c.events.push(text); };
  if (c.rng() < systemOutput(c, c.player, 'sails').amount) { emitCue(c, { kind: 'dodge', ship: 'player', room }); shown('dodge', 'Our ship evaded the fire shot.'); return; }
  const name = ROOM_NAMES[room], ready = bracingPirate(c, room);
  if (ready) { emitCue(c, { kind: 'smothered', ship: 'player', room, who: ready.name }); shown('smothered', `${ready.name} smothered the fire shot in ${name}.`); return; }
  const r = c.player.rooms[room];
  c.player.hull = Math.max(0, c.player.hull - FIRE_SHOT.hull); r.fire = clamp(r.fire + FIRE_SHOT.fire);
  emitCue(c, { kind: 'impact', ship: 'player', room, amount: FIRE_SHOT.hull });
  shown('hit', `Fire shot! Our ${name} is alight.`);
}
/**
 * Who the game suggests sending: someone who gets there in time, first of all a pirate whose own post does not need
 * them to keep a gun or the ward at full speed. Null when nobody can go.
 */
export function smotherer(c: Combat, room: number, seconds = Infinity): Pirate | null {
  const needed = (p: Pirate) => Number(p.trait === 'Gunner' && p.room === 0 || p.trait === 'Witch-touched' && p.room === 1);
  const walk = (p: Pirate) => p.travel > 0 && p.destination === room ? arrivalSeconds(c.player.rooms, p) : roomDistance(p.room, room) * STEP_SECONDS / moraleRate(p);
  return c.player.crew.filter(p => p.health > 0 && p.shipId === 'player' && !p.transit && !engaged(c, p))
    .sort((a, b) => Number(walk(a) >= seconds) - Number(walk(b) >= seconds) || needed(a) - needed(b) || walk(a) - walk(b) || (a.id < b.id ? -1 : 1))[0] ?? null;
}
