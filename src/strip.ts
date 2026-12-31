/**
 * The salvage rig's own habit (#27). Her boarders make for our Cargo hold, where nobody keeps a post, and tear it up:
 * once one of them holds it, a load of planks goes every few seconds and the hull with it. A pirate of ours who fights
 * them there stops it at once, and so does one who boards her own Cargo hold, where the planks would come over. The
 * next load then starts from nothing. Everything else about her boarders is as ever.
 */
import type { Combat, Pirate } from './combat';
import { engaged, occupants, stationary } from './boarding';
import { emitCue } from './cues';
import { hullText } from './text';

export const STRIP = { room: 4, /** Seconds of work for a load, and the hull it costs. */ seconds: 8, hull: 4 } as const;
/** `progress` is the seconds of work on this load, `taken` all the hull she has had so far. */
export interface Strip { progress: number; taken: number }
/** One of ours stands in her own Cargo hold, where the planks would come aboard. */
export const cutOff = (c: Combat) => occupants(c, 'enemy', STRIP.room).some(p => p.faction === 'player' && p.health > 0);
/** Whoever is tearing up the hold now: it is theirs, and nobody is fighting them for it. */
export const stripper = (c: Combat): Pirate | null => !c.strip || !c.boarding.capture.player[STRIP.room].captured || cutOff(c) ? null
  : occupants(c, 'player', STRIP.room).find(p => p.faction === 'enemy' && p.health > 0 && stationary(p) && !p.transit && !engaged(c, p)) ?? null;
/** Runs after the captures of this step. */
export function stepStrip(c: Combat, dt: number) {
  const s = c.strip, by = stripper(c);
  if (!s) return;
  s.progress = by ? s.progress + dt : 0;
  if (!by || s.progress + 1e-8 < STRIP.seconds) return;
  const hull = Math.min(STRIP.hull, c.player.hull);
  s.progress = 0; s.taken += hull; c.player.hull -= hull;
  emitCue(c, { kind: 'impact', ship: 'player', room: STRIP.room, amount: hull });
  c.events.push(`${by.name} tore a load of planks from our Cargo hold: −${hullText(hull, c.player.maxHull)} hull.`);
}
