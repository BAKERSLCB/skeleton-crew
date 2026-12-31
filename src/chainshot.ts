/**
 * Chainshot's own trade (#25). A chain shot that gets past the ward jams the system in the room it strikes: for a few
 * seconds that system does nothing, then it carries on where it stopped. It costs hull damage on every shot, so the
 * fight is longer. A ward, a dodge or a room without a system gives nothing.
 *
 * There is one jam at a time and a new hit only starts it again, so jams never add up. The voyage's captain is the
 * only one who has it (`CombatModifiers.weapon.jam`); fleet battles have chain shot of their own (ammo.ts).
 */
import type { Combat, Ship } from './combat';
import { emitCue } from './cues';

export interface Jam { room: number; seconds: number }
const SYSTEM_ROOMS = 4;
/** Called once for each of the captain's shots, with what became of it. */
export function strikeChain(c: Combat, room: number, struck: 'hit' | 'ward' | 'dodge' | 'smothered' | undefined) {
  const seconds = c.modifiers.weapon.jam;
  if (!seconds || struck !== 'hit' || room >= SYSTEM_ROOMS) return;
  c.jam = { room, seconds }; emitCue(c, { kind: 'jam', ship: 'enemy', room });
}
/** Time only passes with the battle, so a pause never wastes a jam. */
export function stepJam(c: Combat, dt: number) {
  if (c.jam && (c.jam.seconds -= dt) <= 1e-8) delete c.jam;
}
export const jamText = (c: Combat) => `JAMMED ${Math.ceil(c.jam!.seconds)}s`;
export const isJammed = (c: Combat, ship: Ship, room: number) => ship === c.enemy && c.jam?.room === room;
