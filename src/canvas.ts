/**
 * How far torn canvas can be mended (#74). It stands apart from `sails.ts` so that duties, on both ships, can ask here
 * when a repair is finished.
 */
import type { Ship } from './combat';
import { kindAt } from './plans';

export const CANVAS = {
  /** Below this the canvas is gone and pulls nothing. */
  lost: 20,
  /** Below this it has torn. Torn canvas is sewn back to here at best until the ship is in harbour. */
  patch: 70,
  /** What is left of the pull with no winch at all: they haul by hand. */
  byHand: .5,
} as const;

const isRig = (ship: Ship, id: number) => !!ship.hullClass && kindAt(ship, id) === 'rigging';
/** It has torn at some time in this battle, whatever it has been sewn back to since. */
export const torn = (ship: Ship, id: number) => isRig(ship, id) && (ship.rooms[id].health < CANVAS.patch || !!ship.patched?.includes(id));
/** The best condition anyone can bring this room back to before harbour. Every repair job ends here. */
export const mendLimit = (ship: Ship, id: number) => torn(ship, id) ? CANVAS.patch : 100;
export const mendable = (ship: Ship, id: number) => ship.rooms[id].health < mendLimit(ship, id);
/** Repairs a room by hand, and remembers canvas that had torn. */
export function mend(ship: Ship, id: number, amount: number) {
  const r = ship.rooms[id];
  if (torn(ship, id) && !ship.patched?.includes(id)) ship.patched = [...ship.patched ?? [], id].sort((a, b) => a - b);
  r.health = Math.max(r.health, Math.min(mendLimit(ship, id), r.health + amount));
}
