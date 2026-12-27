import type { Ship } from './combat';

/** Only these six enclosed rooms take cannon hits, flood, or change hands. */
export const ROOM_NAMES = ['Cannons', 'Ward-witch', 'Sails', 'Bilge pumps', 'Cargo hold', 'Quarters'];
export const HELM = 6, RIGGING = 7, RAIL = 8;
/**
 * Permanent walkable positions, ordered stern to bow on both ships. Each hatch
 * leads to the gun-deck room directly below. The rail keeps its ID regardless
 * of the fitting mounted there. There is space to pass a worker at every post.
 */
export const DECK_STATIONS = [
  { id: HELM, name: 'Helm', below: 2, kind: 'fixed' },
  { id: RIGGING, name: 'Rigging', below: 1, kind: 'access' },
  { id: RAIL, name: 'Rail', below: 0, kind: 'mount', fitting: 'Harpoon' },
] as const;
export const LOCATION_NAMES = [...ROOM_NAMES, ...DECK_STATIONS.map(s => s.name)];
export const isInterior = (id: number) => Number.isInteger(id) && id >= 0 && id < ROOM_NAMES.length;
export const isDeck = (id: number) => id === HELM || id === RIGGING || id === RAIL;
export const validLocation = (ship: Pick<Ship, 'expanded'>, id: number) =>
  isInterior(id) || (ship.expanded === true && isDeck(id));

/** Logical coordinates shared by pathfinding and projection, always counted
 * from the bow. The open deck sits one level above the gun deck. */
export const column = (id: number) => isDeck(id) ? DECK_STATIONS[id - HELM].below : id % 3;
export const deck = (id: number) => isDeck(id) ? -1 : Math.floor(id / 3);
