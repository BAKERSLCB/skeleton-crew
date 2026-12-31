/**
 * What the guns are loaded with on a fleet hull (#74). Round shot is always aboard. Chain shot has to be owned: a ship
 * that carries it has `ammo`, which says what goes into the next shot. A ball in the air keeps what it left with.
 */
import type { OrderResult, ShipId } from './boarding';
import type { Combat, Ship } from './combat';
import { kindAt } from './plans';

export const AMMO = ['round', 'chain'] as const;
export type Ammo = typeof AMMO[number];
/**
 * What a clean hit does, as a share of the same gun's round shot. The one table for both. A ward takes the same number of
 * points off either ball, so behind one chain does less than this says (#81: docs/FLEET-BALANCE.md).
 */
export const LOADS: Readonly<Record<Ammo, { name: string; hull: number; rigging: number; rooms: number }>> = {
  round: { name: 'Round shot', hull: 1, rigging: 1, rooms: 1 },
  chain: { name: 'Chain shot', hull: .6, rigging: 3, rooms: .5 },
};
export const loaded = (ship: Pick<Ship, 'ammo'>): Ammo => ship.ammo ?? 'round';
/** The same choice for the captain and the enemy. It counts from the next shot. */
export function setAmmo(c: Combat, side: ShipId, ammo: Ammo): OrderResult {
  const ship = c[side], no = (reason: string): OrderResult => ({ ok: false, reason });
  if (c.result) return no('Battle finished');
  if (!AMMO.includes(ammo)) return no('Unknown shot');
  if (!ship.ammo) return ammo === 'round' ? { ok: true } : no('No chain shot aboard');
  if (ship.ammo !== ammo) {
    ship.ammo = ammo;
    c.events.push(`${side === 'player' ? 'Our' : 'Enemy'} guns load ${LOADS[ammo].name.toLowerCase()}.`);
  }
  return { ok: true };
}
/** Factors on a gun's damage and on its room multiplier, for a shot at this room. The ward takes its share of `damage` first. */
export function loadFor(ship: Ship, target: Ship, room: number): { damage: number; roomMultiplier: number } {
  const { hull, rigging, rooms } = LOADS[loaded(ship)];
  return { damage: hull, roomMultiplier: (kindAt(target, room) === 'rigging' ? rigging : rooms) / hull };
}
