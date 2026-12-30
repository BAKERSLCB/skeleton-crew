import type { ShipId } from '../boarding';
import type { Combat } from '../combat';
import { riggingBays, type Look } from '../explore/look';
import type { Vessel } from '../explore/ships';
import { oarFit } from '../oars';
import { planOf } from '../plans';
import { canvasState } from '../sails';
import type { Fitting } from '../explore/look';

/** What the outside of a ship shows now: her canvas, what stands on each mount and which banks have oars. It only reads the battle. */
export function shipLook(c: Combat, side: ShipId, vessel: Vessel): Look {
  const ship = c[side], { sockets, spaces } = planOf(ship);
  return {
    canvas: Object.fromEntries(riggingBays(vessel).map(b => [b.id, canvasState(c, side, b.id)])),
    mounts: Object.fromEntries(sockets.map(id => [id, spaces[id].kind as Fitting])),
    oars: oarFit(ship),
  };
}
