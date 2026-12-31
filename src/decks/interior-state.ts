import { engaged, stationary, type ShipId } from '../boarding';
import { clamp, healingRate, sickBayStop, systemOutput, type Combat } from '../combat';
import { cuesSince } from '../cues';

// Bay-local anchors in the unmirrored cutaway. The hull transform also mirrors
// grips and effects. Keep the boarding lane and ladder outside the removable rack.
export const fittings = {
  powder: { x: 137, y: 144 },
  focus: { x: 187, y: 101 },
  winch: { x: 318, y: 136 },
  beam: { x: 187, y: 79 },
  valve: { x: 369, y: 120 },
  valveGrip: { x: 343, y: 120 },
  chest: { x: 303, y: 137 },
  locker: { x: 347, y: 116 },
  rowingReserve: { x: 112, y: 62, width: 282, height: 112 },
} as const;

export interface InteriorState {
  ward: number;
  charging: boolean;
  impact: 'ward-hit' | 'ward-break' | null;
  tension: number;
  torn: number;
  mending: boolean;
  pump: number;
  water: number;
  cargoDamage: number;
  sickBay: 'ready' | 'healing' | 'closed' | null;
}

// The drill has no simulation. Its intact cutaway never shows an injury or hit.
export const drill: InteriorState = {
  ward: 1, charging: false, impact: null, tension: 1, torn: 0, mending: false,
  pump: 1, water: 0, cargoDamage: 0, sickBay: 'ready',
};

// The drawing and a future crew rig use the same crank pin in bay coordinates.
export function winchCrank(t: number, tension: number) {
  const angle = tension ? tension * .24 * Math.sin(t * 2) : 0;
  const x = fittings.winch.x + 24 * Math.cos(angle) + 28 * Math.sin(angle);
  const y = fittings.winch.y + 24 * Math.sin(angle) - 28 * Math.cos(angle);
  return { x, y, angle };
}

export function mendingSails(c: Combat, side: ShipId) {
  const ship = c[side], sails = ship.rooms[2];
  return sails.health < 100 && !sails.fire && !sails.breach && ship.crew.some(p =>
    p.shipId === side && p.room === 2 && p.health > 0 && stationary(p) && !engaged(c, p),
  );
}

export function interiorState(c: Combat, side: ShipId): InteriorState {
  const ship = c[side];
  const capacity = side === 'enemy' ? 12 : c.modifiers.wardCapacity;
  const ward = ship.ward < capacity ? systemOutput(c, ship, 'ward') : null;
  const sails = ship.rooms[2];
  const cue = ship.hitAgo >= .55 ? null : cuesSince(c, 0).reverse().find(e =>
    e.ship === side && (e.kind === 'ward-hit' || e.kind === 'ward-break') && c.elapsed - e.at < .55,
  );
  return {
    ward: clamp(ship.ward / capacity),
    charging: !!ward && ward.amount > 0 && ward.wait === 0,
    impact: cue?.kind === 'ward-break' || cue?.kind === 'ward-hit' ? cue.kind : null,
    tension: clamp(systemOutput(c, ship, 'sails').amount / .05),
    torn: 1 - sails.health / 100,
    mending: mendingSails(c, side),
    pump: systemOutput(c, ship, 'pumps').amount / .035,
    water: ship.rooms[3].water,
    cargoDamage: 1 - ship.rooms[4].health / 100,
    sickBay: side === 'enemy' ? null : sickBayStop(c) ? 'closed'
      : ship.crew.some(p => healingRate(c, p) > 0) ? 'healing' : 'ready',
  };
}
