/** What the captain can still see after the acknowledgment has faded. Read from the battle,
 * so a player returning from Sea or a saved fight gets the same answer without repeating an order. */
import { engaged } from '../boarding';
import type { Combat, Pirate } from '../combat';
import { BOARD_RANGE, inBoardingRange } from '../helm';
import { boardingProblem } from '../parties';
import { spaceName } from '../plans';
import { labelOf } from './roster';

export const reach = BOARD_RANGE / 10;
export const rangeText = (c: Combat) => `${Math.ceil(c.helm!.gap / 10)} m · Cross at ${reach} m`;

/** Includes pirates held up by a defender at the rail. A returning pirate no longer wants the objective. */
export function landing(p: Pirate): number | null {
  if (p.health <= 0) return null;
  if (p.transit) return p.transit.retreat || p.transit.turned ? null : p.transit.destinationRoom;
  return p.shipId === 'enemy' ? p.objective ?? p.destination : null;
}

export interface OrderLine { verb: string; subject: string; detail: string }

export const abroad = (p: Pirate) => p.health > 0 && (!!p.transit || p.shipId === 'enemy');

/** One shared destination when possible. A split party always reports a stranded member first. */
export function mission(c: Combat, crew: Pirate[], namePair = false): OrderLine | null {
  const party = crew.filter(abroad);
  if (!party.length) return null;
  const returning = party.filter(p => p.transit?.destinationShip === 'player');
  if (returning.length && returning.length < party.length) return {
    verb: 'Split', subject: `${returning.length} returning`, detail: `${party.length - returning.length} still away or boarding`,
  };
  const goals = new Set(party.map(landing).filter(n => n !== null));
  const name = party.length === 1 || namePair && party.length === 2
    ? party.map(p => labelOf(c, p)).join(' + ') : `${party.length} crew`;
  const subject = goals.size === 1 ? name + ' → ' + spaceName(c.enemy, [...goals][0]) : name;
  const waiting = party.filter(p => p.transit && p.transit.phase !== 'crossing');
  const crossing = party.filter(p => p.transit?.phase === 'crossing');
  const back = !!returning.length;
  if (waiting.length) {
    if (!inBoardingRange(c)) return { verb: back ? 'Return' : 'Queued', subject, detail: rangeText(c) };
    const blocked = !back && boardingProblem(c, 'player');
    if (blocked) return { verb: 'Waiting', subject, detail: blocked };
    if (!crossing.length) {
      const at = waiting.some(p => p.transit?.phase === 'attachment') ? 'Securing hook' :
        waiting.some(p => p.travel > 0 || p.transit?.phase === 'queued') ? 'To the rail' : 'At the rail';
      return { verb: back ? 'Return' : 'Board', subject, detail: at };
    }
  }
  if (crossing.length) return { verb: back ? 'Return' : 'Board', subject, detail: party.length === 1 ?
    `Crossing · ${Math.ceil(crossing[0].transit!.remaining)}s` : `${crossing.length} crossing · ${waiting.length} waiting` };
  const held = party.some(p => p.objective !== undefined);
  const fighting = party.some(p => p.travel === 0 && engaged(c, p));
  return { verb: 'Aboard', subject, detail: held ? 'Fighting at the rail' : fighting ? 'Fighting' : party.some(p => p.travel > 0) ? 'Moving in' : 'On the Black Fin' };
}
