/**
 * The Pale Sovereign's second phase (#29). The first time her hull stands at half or below she marks one room of ours, and
 * the curse falls on it when the time is up. Three things stop it: two of ours standing in that room when it falls, one
 * of ours holding her Ward-witch, where the curse is spoken, for a few seconds, or a recovered bell, at once.
 *
 * It happens once in a fight and to her alone. `Combat.curse` is absent until she speaks it, so her fight is the old one
 * down to half hull and no other fight has it. She throws no new hook while it runs: boarders already on their way come.
 */
import type { Combat, Pirate } from './combat';
import { occupants, stationary } from './boarding';
import { emitCue } from './cues';
import { ROOM_NAMES } from './locations';
import { hullText } from './text';

export const CURSE = {
  /** The share of her hull at which she speaks it. */
  at: .5,
  /** Long enough to wait for our own hook (12 s), cross, and hold her Ward-witch. */
  seconds: 25,
  /** How many of ours must stand in the marked room when it falls. */
  crew: 2,
  /** Her room it is spoken in, and how long one of ours has to hold out there. */
  source: 1, hold: 3,
  /** What it costs: never the last of our hull, and half a sound room, which the crew can mend. */
  hull: 20, room: 50,
} as const;
/** The rooms with a system in them: anywhere else the damage would mean nothing. */
const MARKED = [0, 1, 2, 3];
export type CurseEnd = 'defended' | 'seized' | 'bell' | 'fell';
export interface Curse { room: number; seconds: number; breaking: number;
  /** How it ended, who stopped it (names), and the hull it took or would have taken. Absent while it runs. */
  end?: CurseEnd; by?: string[]; hull?: number }

/** The curse while it still has to be answered. */
export const liveCurse = (c: Combat): Curse | null => c.curse && !c.curse.end && !c.result ? c.curse : null;
/** Hull it would take now. */
export const curseCost = (c: Combat) => Math.max(0, Math.min(CURSE.hull, c.player.hull - 1));
/** Ours on their feet in this room and not walking through. Somebody fighting there counts. */
export const standing = (c: Combat, ship: 'player' | 'enemy', room: number): Pirate[] => occupants(c, ship, room).filter(p => p.faction === 'player' && p.health > 0 && stationary(p));
/** Whoever would hold it off if it fell now. Somebody fighting a boarder there counts too. */
export const warders = (c: Combat): Pirate[] => c.curse ? standing(c, 'player', c.curse.room) : [];
/** Two, or the last one on their feet. */
export const wardersNeeded = (c: Combat) => Math.max(1, Math.min(CURSE.crew, c.player.crew.filter(p => p.health > 0).length));
const atSource = (c: Combat): Pirate | null => standing(c, 'enemy', CURSE.source)[0] ?? null;
/** Whether holding her Ward-witch from now on, or for the rest of the time it takes, still comes before the curse falls. */
const inTime = (k: Curse) => CURSE.hold - k.breaking <= k.seconds + 1e-6;
/** Whoever of ours is in her Ward-witch with time left to break it. */
export const curseBreaker = (c: Combat): Pirate | null => c.curse && inTime(c.curse) ? atSource(c) : null;

/** One roll, for one of the four system rooms: not one with a boarder in it or on the way, nor the one her guns are laid on. */
function begin(c: Combat) {
  const raided = (room: number) => c.enemy.crew.some(p => p.health > 0 && (p.transit?.destinationShip === 'player' && !p.transit.retreat ? p.transit.destinationRoom === room : p.shipId === 'player' && (p.room === room || p.destination === room)));
  const clear = MARKED.filter(room => !raided(room) && room !== c.incoming), from = clear.length ? clear : MARKED;
  const room = from[Math.floor(c.rng() * from.length)];
  c.curse = { room, seconds: CURSE.seconds, breaking: 0 };
  emitCue(c, { kind: 'curse', ship: 'player', room });
  c.events.push(`The Pale Sovereign lays a curse on our ${ROOM_NAMES[room]}.`);
}
function finish(c: Combat, end: CurseEnd, by: string[]) {
  const k = c.curse!, name = ROOM_NAMES[k.room], hull = curseCost(c);
  k.end = end; k.hull = hull; if (by.length) k.by = by;
  if (end === 'fell') {
    const r = c.player.rooms[k.room];
    c.player.hull -= hull; r.health = Math.max(0, r.health - CURSE.room);
    emitCue(c, { kind: 'impact', ship: 'player', room: k.room, amount: hull });
    c.events.push(`The curse fell on our ${name}: −${hullText(hull, c.player.maxHull)} hull.`);
    return;
  }
  emitCue(c, { kind: 'curse-broken', ship: 'player', room: k.room });
  c.events.push(end === 'defended' ? `${both(by)} held off the curse in ${name}.` : end === 'seized' ? `${by[0]} broke the curse in her ${ROOM_NAMES[CURSE.source]}.` : `${by[0]}’s bell broke the curse on our ${name}.`);
}
/** Runs last in a step, and only if both ships are still afloat: a hit that sinks either of them comes first. */
export function stepCurse(c: Combat, dt: number) {
  // The fleet page's flagship is `ghost` too, for her gun crews alone.
  if (!c.ghost || c.player.hullClass || c.result) return;
  const k = c.curse;
  if (!k) { if (c.enemy.hull <= c.enemy.maxHull * CURSE.at) begin(c); return; }
  if (k.end) return;
  k.seconds = Math.max(0, k.seconds - dt);
  const breaker = atSource(c); k.breaking = breaker ? k.breaking + dt : 0;
  if (breaker && k.breaking + 1e-8 >= CURSE.hold) { finish(c, 'seized', [breaker.name]); return; }
  if (k.seconds > 1e-8) return;
  const there = warders(c), held = there.length >= wardersNeeded(c);
  finish(c, held ? 'defended' : 'fell', held ? there.map(p => p.name) : []);
}
/** Spends the recovered bell, paused or not. Only a curse still running takes one, so a second press finds nothing to break. */
export function ringBell(c: Combat): boolean {
  if (!c.bell || !liveCurse(c)) return false;
  finish(c, 'bell', [c.bell.name]); return true;
}

const both = (names: string[]) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
const whole = (seconds: number) => `${Math.max(1, Math.ceil(seconds - 1e-6))}s`;
/** On the tab beside our marked room, which it may share with other warnings, and on the one beside her Ward-witch. */
export const curseBadge = (c: Combat, k: Curse, shared = false) => `CURSE ${whole(k.seconds)}${shared ? '' : ` · ${warders(c).length} OF ${wardersNeeded(c)}`}`;
export const sourceBadge = (k: Curse) => k.breaking ? `BREAKING ${whole(CURSE.hold - k.breaking)}` : 'BREAK CURSE';
/** Whether it will be stopped as things stand, so the captain has nothing left to order. */
export const curseMet = (c: Combat) => !!curseBreaker(c) || warders(c).length >= wardersNeeded(c);
const answers = (c: Combat, k: Curse) => `Stand ${wardersNeeded(c)} crew there${inTime(k) ? `, or hold her ${ROOM_NAMES[CURSE.source]} for ${CURSE.hold}s` : ''}${c.bell ? ', or ring the bell' : ''}.`;
/** The one warning line. */
export function curseText(c: Combat, k: Curse): string {
  const name = ROOM_NAMES[k.room], there = warders(c), breaker = curseBreaker(c);
  if (breaker) return `${breaker.name} is breaking the curse in her ${ROOM_NAMES[CURSE.source]}: ${whole(CURSE.hold - k.breaking)}.`;
  if (curseMet(c)) return `Curse on your ${name} in ${whole(k.seconds)}. ${both(there.map(p => p.name))} will hold it off: keep them there.`;
  return `⚠ Curse on your ${name} in ${whole(k.seconds)}: −${hullText(curseCost(c), c.player.maxHull)} hull. ${answers(c, k)}`;
}
export function curseTipText(c: Combat, k: Curse): { title: string; body: string; example: string } {
  return { title: `She curses your ${ROOM_NAMES[k.room]}!`, body: `In ${whole(k.seconds)} it costs ${hullText(curseCost(c), c.player.maxHull)} hull and wrecks half the room.`, example: answers(c, k) };
}
/** For the ship's log, once the fight is over; empty if she never spoke it. */
export function curseLog(c: Combat): string {
  const k = c.curse; if (!k) return '';
  const name = ROOM_NAMES[k.room], hull = hullText(k.hull ?? 0, c.player.maxHull);
  switch (k.end) {
    case 'defended': return `${both(k.by!)} stood in ${name} and held off her curse.`;
    case 'seized': return `${k.by![0]} broke her curse in her own ${ROOM_NAMES[CURSE.source]}.`;
    case 'bell': return `The bell ${k.by![0]} recovered broke her curse on our ${name} and saved ${hull} hull.`;
    case 'fell': return `Her curse fell on our ${name}: −${hull} hull.`;
    default: return 'Her curse never fell.';
  }
}
