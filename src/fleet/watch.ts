/** Short readings for the deck labels and controls. The battle decides who has the job. */
import { stationary } from '../boarding';
import { isStation, type Combat } from '../combat';
import { operator } from '../duty';
import { gunTarget } from '../gunnery';
import { spaceName } from '../plans';
import { labelOf } from './roster';

export function stationWatch(c: Combat, space: number) {
  if (!isStation(c.player, space)) return null;
  const hand = operator(c, 'player', space);
  if (hand) return { staffed: true, text: labelOf(c, hand) };
  if (c.boarding.capture.player[space].captured) return { staffed: false, text: 'Taken' };
  const here = c.player.crew.filter(p => p.health > 0 && p.shipId === 'player' && !p.transit);
  if (here.some(p => p.room === space && stationary(p))) return { staffed: false, text: 'Busy' };
  const coming = here.find(p => p.destination === space && p.travel > 0);
  return { staffed: false, text: coming ? '→ ' + labelOf(c, coming) : 'Empty' };
}

/** The full list, including numbered rooms, is one tap away in Aim. */
export function gunWatch(c: Combat) {
  const rooms = new Set(c.player.guns!.map(g => gunTarget(c, g)));
  if (rooms.size !== 1) return rooms.size ? `${rooms.size} rooms` : 'No guns';
  return spaceName(c.enemy, [...rooms][0]);
}
