import type { CanvasState } from '../decks/weather-deck';
import { sailPlan } from './rig';
import { W, type Bay, type Vessel } from './ships';

export type Fitting = 'empty' | 'deckgun' | 'harpoon';
/** Everything on the outside of one vessel that a battle or a shipyard can
 * change. Keys are bay ids. Canvas defaults to sound and a mount to the
 * fitting on the plan. A bank of oars is absent unless it is set. */
export interface Look {
  canvas: Readonly<Record<number, CanvasState>>;
  mounts: Readonly<Record<number, Fitting>>;
  oars: Readonly<Record<number, boolean>>;
}

const top = (ship: Vessel) => ship.rooms.filter(b => b.row === 0);
export const riggingBays = (ship: Vessel): Bay[] => top(ship).filter(b => b.kind === 'rigging');
export const mountBays = (ship: Vessel): Bay[] => top(ship).filter(b => b.kind === 'deckgun' || b.kind === 'harpoon');
export const oarBays = (ship: Vessel): Bay[] => ship.rooms.filter(b => b.kind === 'oars');

/** The rigging bay that works each mast, stern to bow, by the shortest haul
 * along the deck. The narrow Kestrel in the explorer has no rigging station. */
export function mastStations(ship: Vessel): (number | undefined)[] {
  const bays = riggingBays(ship);
  const haul = (b: Bay, x: number) => Math.abs((b.col + .5) * W - x);
  return sailPlan(ship).map(({ x }) => bays.length ?
    bays.reduce((a, b) => haul(b, x) < haul(a, x) ? b : a).id : undefined);
}
/** Mast numbers from the stern, listed under the rigging bay that works them. */
export function mastsByStation(ship: Vessel): Map<number, number[]> {
  const stations = mastStations(ship);
  return new Map(riggingBays(ship).map(b => [b.id, stations.flatMap((id, i) => id === b.id ? [i] : [])]));
}
export const canvasByMast = (ship: Vessel, look: Look): CanvasState[] =>
  mastStations(ship).map(id => id === undefined ? 'sound' : look.canvas[id] ?? 'sound');

/** As launched: whole canvas, the fittings on the plan and every bench manned. */
export function launchLook(ship: Vessel, canvas: CanvasState = 'sound'): Look {
  return {
    canvas: Object.fromEntries(riggingBays(ship).map(b => [b.id, canvas])),
    mounts: Object.fromEntries(mountBays(ship).map(b => [b.id, b.kind as Fitting])),
    oars: Object.fromEntries(oarBays(ship).map(b => [b.id, true])),
  };
}

/** Equal keys draw equal hull layers. Rebuild a baked layer when this changes. */
export function lookKey(ship: Vessel, look: Look): string {
  return [ship.id, ship.cols, ship.enemy ? 'foe' : 'own',
    ...riggingBays(ship).map(b => b.id + (look.canvas[b.id] ?? 'sound')),
    ...mountBays(ship).map(b => b.id + (look.mounts[b.id] ?? b.kind)),
    ...oarBays(ship).map(b => b.id + (look.oars[b.id] ? 'oars' : 'shut')),
  ].join(' ');
}
