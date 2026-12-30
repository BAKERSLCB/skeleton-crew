import type { ShipId } from '../boarding';
import type { Combat } from '../combat';
import type { CanvasState } from '../decks/weather-deck';
import { launchLook, riggingBays, type Look } from '../explore/look';
import type { Vessel } from '../explore/ships';

/** The canvas a set of rigging still holds, by the condition of the bay that works it. */
export const canvasOf = (health: number): CanvasState => health < 20 ? 'lost' : health < 50 ? 'torn' : 'sound';
/** What the outside of a ship shows now. It only reads the battle. */
export function shipLook(c: Combat, side: ShipId, vessel: Vessel): Look {
  const look = launchLook(vessel);
  return { ...look, canvas: Object.fromEntries(riggingBays(vessel).map(b => [b.id, canvasOf(c[side].rooms[b.id].health)])) };
}
