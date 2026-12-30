/**
 * What each pirate is doing with their hands on a fleet hull (#85). One person does one thing: a gunner fighting
 * a fire is not loading, and a second pirate in the room can repair while the first keeps the gun going. The
 * simulation, the readouts and the drawing all ask here.
 */
import { engaged, stationary } from './boarding';
import { complies, cornered, isBound } from './captives';
import { mendable, mendLimit } from './canvas';
import { healingRate, stationHands, stationWorker, type Combat, type Pirate } from './combat';
import { UPKEEP } from './enemy-crew';
import { downTools, stewardOf } from './revolt';
import { hasSystem, kindAt } from './plans';

export type Task = 'fire' | 'breach' | 'bail' | 'repair' | 'work' | 'heal' | 'idle';
/** Below `broken` the machinery needs mending before anyone can use it. A rowing bank has `seats` places (#77), any other station one. */
export const DUTY = { broken: 50, seats: 2,
  // Read when asked for: the enemy's decisions import this module as well.
  get puddle() { return UPKEEP.puddle; } } as const;

/** Null while they cannot work: walking, crossing, fighting, down or on the other ship. */
export function taskOf(c: Combat, p: Pirate, fighting?: Set<Pirate>): Task | null {
  const ship = c[p.shipId], r = ship.rooms[p.room];
  if (!r || p.health <= 0 || p.shipId !== p.faction || !stationary(p) || (fighting ? fighting.has(p) : engaged(c, p))) return null;
  // Nobody works for whoever holds them once they have stopped, and somebody free waiting for a harbour owes us nothing (#78).
  if ((isBound(p) && (!complies(p) || cornered(c, p)) && stewardOf(c) !== p) || downTools(c, p)) return healingRate(c, p, fighting) > 0 ? 'heal' : 'idle';
  if (r.fire > 0) return 'fire';
  if (r.breach > 0) return 'breach';
  if (r.water > DUTY.puddle && !hasSystem(ship, 'pumps')) return 'bail';
  // A raider told to mend a station finishes the job before anyone works it again, so the job can end.
  const mending = p.faction === 'enemy' && p.job?.kind === 'repair' && p.job.room === p.room && r.health < Math.min(UPKEEP.mended, mendLimit(ship, p.room));
  // Standing by whole canvas does nothing for it, so whoever is at the rigging sews before they stand by (#74).
  const sewing = kindAt(ship, p.room) === 'rigging' && mendable(ship, p.room);
  if (r.health < DUTY.broken || mending || sewing) return 'repair';
  if (kindAt(ship, p.room) === 'oars' ? stationHands(c, p.shipId, p.room).slice(0, DUTY.seats).includes(p) : stationWorker(c, p.shipId, p.room) === p) return 'work';
  if (mendable(ship, p.room)) return 'repair';
  return healingRate(c, p, fighting) > 0 ? 'heal' : 'idle';
}
/** Whoever is really working this station now. Someone standing at it with a fire to fight does not count. */
export function operator(c: Combat, ship: Pirate['shipId'], space: number, fighting?: Set<Pirate>): Pirate | null {
  const p = stationWorker(c, ship, space);
  return p && taskOf(c, p, fighting) === 'work' ? p : null;
}
