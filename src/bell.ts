/**
 * The salvage rig's bell (#28): a prize for a captain who dares, never needed to win. It hangs in her Cargo hold.
 * Once won it goes to the Pale Sovereign's fight as `Combat.bell`, where `ringBell` in `curse.ts` spends it (#29).
 *
 * Whoever of ours has that hold when it is captured picks it up: one pirate, so two raiders still make one bell. It is
 * won once that pirate has come home over the rail while she floats, and she is then sunk. If they go down first, on her
 * ship or on the line, it falls back into her hold and takes the whole count again. `home` is written down here, during
 * the fight, so the rescue after a win brings home the crew and never a bell. Nothing here draws a random number.
 */
import type { Combat, Pirate } from './combat';
import { BOARDING, conscious, occupants, stationary, type ShipId } from './boarding';
import { emitCue } from './cues';

export const BELL = { room: 4, /** Seconds the news of a bell brought home, or dropped, holds the command line. */ news: 8,
  /** What it is good for: the chart, the crew list and the field guide all say this one sentence. */
  use: 'It breaks the Sovereign’s curse, once.' } as const;
/** `carrier` has it, or brought it home. `fell` is whoever dropped it last, and `at` when that or the return happened. */
export interface Prize { carrier: string | null; home: boolean; fell: string | null; at: number }
/** The bell a voyage has won: whoever carried it home, the stop where she sank, and whether it has been rung. */
export interface Bell { by: string; name: string; from: string; spent?: true }
export const createPrize = (): Prize => ({ carrier: null, home: false, fell: null, at: 0 });

const pirate = (c: Combat, id: string | null) => id === null ? undefined : c.player.crew.find(p => p.id === id);
/** Whoever has her bell in their arms, not yet home. */
export const bearer = (c: Combat): Pirate | undefined => c.prize?.home ? undefined : pirate(c, c.prize?.carrier ?? null);
/** Runs after the captures of this step. */
export function stepPrize(c: Combat) {
  const z = c.prize; if (!z || z.home) return;
  const p = bearer(c), hold = c.boarding.capture.enemy[BELL.room];
  // Nobody lands who went down on the line, so whoever is here came home alive.
  if (p?.shipId === 'player') {
    z.home = true; z.at = c.elapsed; emitCue(c, { kind: 'bell', ship: 'player', room: p.room, who: p.name });
    c.events.push(`${p.name} brought her bell home.`);
  } else if (p && !conscious(p)) {
    z.carrier = null; z.fell = p.name; z.at = c.elapsed; hold.progress = 0; // Only the count: a hold a second raider keeps is still ours.
    emitCue(c, { kind: 'bell', ship: 'enemy', room: BELL.room }); c.events.push(`${p.name} fell: the bell is back in her Cargo hold.`);
  } else if (!p && hold.progress + 1e-8 >= BOARDING.capture) {
    // The fittest of them has the best chance of getting it home.
    const by = occupants(c, 'enemy', BELL.room).filter(q => q.faction === 'player' && conscious(q) && stationary(q)).sort((a, b) => b.health - a.health || (a.id < b.id ? -1 : 1))[0];
    if (!by) return;
    z.carrier = by.id; z.fell = null; emitCue(c, { kind: 'bell', ship: 'enemy', room: BELL.room, who: by.name }); c.events.push(`${by.name} has her bell.`);
  }
}
/** Who won it, if this battle did: brought home while she floated, and she was then sunk. */
export function bellWon(c: Combat): Pick<Bell, 'by' | 'name'> | null {
  const p = c.result === 'win' && c.prize?.home ? pirate(c, c.prize.carrier) : undefined;
  return p ? { by: p.id, name: p.name } : null;
}

const secondsLeft = (c: Combat) => (BOARDING.capture - c.boarding.capture.enemy[BELL.room].progress).toFixed(1);
/** Somebody is taking the hold it hangs in. */
const taking = (c: Combat) => !!c.prize && c.prize.carrier === null && c.boarding.capture.enemy[BELL.room].progress > 0;
/** The bell on the command line. `leads`: it has something to say that only a danger should come before. */
export function bellLine(c: Combat): { text: string; leads: boolean } | null {
  const z = c.prize; if (!z) return null;
  const p = bearer(c), news = c.elapsed - z.at < BELL.news;
  if (p) return { leads: true, text: !p.transit?.retreat ? `${p.name} has her bell. Crew orders → Retreat: it is yours only if ${p.name} gets home before she sinks.`
    : p.transit.phase === 'crossing' ? `${p.name} is bringing her bell home · lands in ${p.transit.remaining.toFixed(1)}s. Do not sink her before that.` : `${p.name} is on the way home with her bell, first to the enemy Cargo hold.` };
  if (taking(c)) return { leads: false, text: `Taking her bell · ${secondsLeft(c)}s left, if nobody fights you for the hold.` };
  if (z.home) return news ? { leads: true, text: `${pirate(c, z.carrier)?.name} brought her bell home. Sink her and it is yours.` } : null;
  return z.fell && news ? { leads: true, text: `${z.fell} fell, and the bell is back in her Cargo hold. It can be taken again.` } : null;
}
/** The few letters beside the bell in her hold, or null once it is ours. */
export function bellTag(c: Combat): string | null {
  const z = c.prize; if (!z || z.home) return null;
  const p = bearer(c), t = p?.transit;
  return p ? `${p.name.toUpperCase()} ${t?.phase === 'crossing' ? `${t.remaining.toFixed(0)}s` : t?.retreat ? 'LEAVING' : 'HAS IT'}` : taking(c) ? `${secondsLeft(c)}s` : 'BELL';
}
/** What a tap on either Cargo hold says about it. */
export function bellInfo(c: Combat, ship: ShipId): string {
  const z = c.prize; if (!z || (ship === 'player' && !z.home)) return '';
  if (z.home) return ship === 'player' ? ' Her bell is safe here. Sink her and it is yours.' : ` ${pirate(c, z.carrier)?.name} has brought her bell home.`;
  const p = bearer(c);
  return p ? ` ${p.name} has her bell.` : ` Her bell hangs here: a pirate of yours alone here for ${BOARDING.capture}s has it, and must then get home.`;
}
