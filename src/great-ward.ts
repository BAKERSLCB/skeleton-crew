/**
 * The Salt Witch's own habit (#30). Every so often her Ward-witch raises a great ward, announced some seconds ahead.
 * While it stands our shots do a quarter. Two things stop it before it rises, and bring it down once it is up: a shot
 * of ours that strikes that room, or one of ours holding it for a few seconds. Left alone it falls by itself. While
 * one of ours stands in there she cannot begin. Iron round that room takes a quarter off every shot at it, so it is
 * worth aiming at for this and not all fight long.
 *
 * The voyage's one ship alone has it: `Combat.greatWard` is absent everywhere else, and no fleet hull ever gets it.
 * Nothing here draws a random number.
 */
import { standing } from './curse';
import { systemOutput, type Combat, type Pirate } from './combat';
import { emitCue } from './cues';
import { ROOM_NAMES } from './locations';

export const GREAT_WARD = {
  /** Her room it is raised in. */
  room: 1,
  /** Quiet seconds before the first, once her first boarder and first broadside are past and the warning line is free, and after each one ends or is stopped. */
  first: 24, rest: 26,
  /** Long enough for a reload at the usual power, or to board her once the hook is ready. */
  warning: 15,
  /** How long it stands if nobody brings it down, and the share of our damage it lets through. */
  stands: 30, through: .25,
  /** How long one of ours has to hold the room, and what the iron round it lets through. */
  hold: 3, iron: .75,
} as const;
/** `seconds` until the next phase, `breaking` how long one of ours has held the room, and how often it rose or was stopped before that. */
export interface GreatWard { phase: 'quiet' | 'rising' | 'up'; seconds: number; breaking: number; rose: number; stopped: number }
export const createGreatWard = (): GreatWard => ({ phase: 'quiet', seconds: GREAT_WARD.first, breaking: 0, rose: 0, stopped: 0 });

const { room: ROOM } = GREAT_WARD, NAME = ROOM_NAMES[ROOM];
/** Her great ward while there is something to do about it. */
export const liveWard = (c: Combat): GreatWard | null => c.greatWard && c.greatWard.phase !== 'quiet' && !c.result ? c.greatWard : null;
/** Whoever of ours is in her Ward-witch, stopping it. */
export const wardBreaker = (c: Combat): Pirate | null => c.greatWard ? standing(c, 'enemy', ROOM)[0] ?? null : null;
/** Share of a shot of ours that gets as far as her ordinary ward. */
export const pastGreatWard = (c: Combat, room: number) => !c.greatWard ? 1 : (c.greatWard.phase === 'up' ? GREAT_WARD.through : 1) * (room === ROOM ? GREAT_WARD.iron : 1);

function quiet(c: Combat, end: 'felled' | 'faded', text: string) {
  const w = c.greatWard!;
  if (w.phase === 'rising') w.stopped++;
  w.phase = 'quiet'; w.seconds = GREAT_WARD.rest; w.breaking = 0;
  emitCue(c, { kind: end === 'felled' ? 'ward-felled' : 'ward-faded', ship: 'enemy', room: ROOM }); c.events.push(text);
}
/** A shot of ours has struck this room of hers. */
export function strikeWard(c: Combat, room: number) {
  const w = liveWard(c); if (w && room === ROOM) quiet(c, 'felled', w.phase === 'up' ? 'Our shot brought her great ward down.' : 'Our shot stopped her great ward.');
}
/** Runs last in a step: a shot that lands as the ward would rise still stops it. */
export function stepGreatWard(c: Combat, dt: number) {
  const w = c.greatWard; if (!w || c.player.hullClass || c.result) return;
  const breaker = wardBreaker(c);
  w.seconds = Math.max(0, w.seconds - dt);
  if (w.phase === 'quiet') {
    if (w.seconds > 1e-8 || breaker) return;
    w.phase = 'rising'; w.seconds = GREAT_WARD.warning;
    emitCue(c, { kind: 'ward-chant', ship: 'enemy', room: ROOM }); c.events.push(`Her ${NAME} begins a great ward.`); return;
  }
  w.breaking = breaker ? w.breaking + dt : 0;
  if (breaker && w.breaking + 1e-8 >= GREAT_WARD.hold) { quiet(c, 'felled', `${breaker.name} ${w.phase === 'up' ? 'brought her great ward down' : 'stopped her great ward'}.`); return; }
  if (w.seconds > 1e-8) return;
  if (w.phase === 'up') { quiet(c, 'faded', 'Her great ward has fallen away.'); return; }
  w.phase = 'up'; w.seconds = GREAT_WARD.stands; w.rose++;
  emitCue(c, { kind: 'ward-raised', ship: 'enemy', room: ROOM }); c.events.push('Her great ward stands. Our shots do a quarter.');
}

const whole = (seconds: number) => `${Math.max(1, Math.ceil(seconds - 1e-6))}s`;
/** Seconds until our guns fire at her Ward-witch, or null while they are laid elsewhere or are not loading. */
function shotIn(c: Combat): number | null {
  const rate = systemOutput(c, c.player, 'cannons').amount;
  return c.target === ROOM && rate > 0 ? (1 - c.player.charge) / rate : null;
}
/** Whether it will be stopped or brought down as things stand, so the captain has nothing left to order. */
export const wardMet = (c: Combat) => !!wardBreaker(c) || shotIn(c) !== null;
/** On the tab beside her Ward-witch. */
export const wardBadge = (w: GreatWard) => w.breaking ? `BREAKING ${whole(GREAT_WARD.hold - w.breaking)}` : `${w.phase === 'up' ? 'WARD UP' : 'RISING'} ${whole(w.seconds)}`;
/** The one warning line. */
export function wardText(c: Combat, w: GreatWard): string {
  const up = w.phase === 'up', left = whole(w.seconds), breaker = wardBreaker(c), shot = shotIn(c), now = up ? `Her great ward stands for ${left}` : `Great ward in ${left}`;
  if (breaker) return `${breaker.name} is ${up ? 'bringing down' : 'stopping'} her great ward in her ${NAME}: ${whole(GREAT_WARD.hold - w.breaking)}.`;
  if (shot !== null) return `${now}. Your next shot, in ${whole(shot)}, will ${up || shot > w.seconds ? 'bring it down' : 'stop it'}.`;
  if (!up) return `⚠ ${now}: your shots will do a quarter. Hit her ${NAME}, or hold it for ${GREAT_WARD.hold}s.`;
  return `${now}: your shots do a quarter. Hit her ${NAME}, or hold it for ${GREAT_WARD.hold}s, to bring it down.`;
}
export function wardTipText(c: Combat, w: GreatWard): { title: string; body: string; example: string } {
  return { title: 'She is raising a great ward!', body: `It rises in ${whole(w.seconds)} and stands for ${GREAT_WARD.stands}s. Your shots then do a quarter.`,
    example: wardMet(c) ? `Your cannons are laid on her ${NAME}: the next shot stops it.` : `Try: tap ✹ Cannons, then her ${NAME}. Or board it and hold it for ${GREAT_WARD.hold}s.` };
}
/** What a tap on her Ward-witch says about it, and the same in a label. */
export const wardAt = (c: Combat) => { const w = liveWard(c); return !w ? '' : w.phase === 'up' ? `keeps the great ward up for ${whole(w.seconds)}` : `raises a great ward in ${whole(w.seconds)}`; };
const times = (n: number) => n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`;
/** For the ship's log, once the fight is over; empty if she never got as far. */
export function wardLog(c: Combat): string {
  const w = c.greatWard; if (!w || !w.rose && !w.stopped) return '';
  return !w.rose ? `We stopped her great ward ${times(w.stopped)}, and it never rose.` : `Her great ward rose ${times(w.rose)}${w.stopped ? `, and we stopped it ${times(w.stopped)}` : ''}.`;
}
