// Locations belong to this particular hull. Row 0 is always the open deck.
// World y = 0 is the top of the first enclosed room, as in the Ink battle.
export const W = 450, H = 220;
// Boots stand on this line in every bay. Each column has a ladder at LADDER_X.
export const FEET = 193.12, LADDER_X = 72;
// Clear space around the bays for the bow, stern and swell on a hull layer.
export const EDGE = 235, SKIRT = 120;
/** The standing line of a row in ship coordinates. */
export const level = (row: number) => (row - 1) * H + FEET;
export const labels = {
  helm: 'Helm', rigging: 'Rigging', harpoon: 'Harpoon', deckgun: 'Deck gun',
  cannons: 'Cannons', sails: 'Sails', ward: 'Ward', pumps: 'Pumps', cargo: 'Cargo',
  quarters: 'Quarters', cabin: 'Cabin', armoury: 'Armoury', galley: 'Galley',
  infirmary: 'Infirmary', brig: 'Brig', oars: 'Oars',
} as const;
export type Kind = keyof typeof labels;
export type Hull = 'sloop' | 'brigantine' | 'frigate' | 'galleon';
export interface Bay { id: number; row: number; col: number; kind: Kind; name: string }
export interface Vessel {
  id: Hull; name: string; type: string; crew: number; cols: number; decks: number;
  watches?: number[][]; enemy?: boolean;
  rise: number; rooms: Bay[]; rows: string[];
}
export function vessel(id: Hull, name: string, crew: number, rise: number, rows: string[], layout: Kind[][]): Vessel {
  const cols = layout[0].length;
  const rooms = layout.flatMap((kinds, row) => kinds.map((kind, col) => ({
    id: row * cols + col, kind, row, col, name: labels[kind],
  })));
  return { id, name, type: id[0].toUpperCase() + id.slice(1), crew, cols,
    decks: layout.length - 1, rise, rooms, rows };
}
export const ships = [
  vessel('sloop', 'Kestrel', 4, 715, ['Top deck', 'Below'], [
    ['helm', 'harpoon'],
    ['quarters', 'cannons'],
  ]),
  vessel('brigantine', 'Wayward', 6, 870, ['Top deck', 'Gun deck', 'Hold'], [
    ['helm', 'rigging', 'harpoon'],
    ['sails', 'ward', 'cannons'],
    ['quarters', 'cargo', 'pumps'],
  ]),
  vessel('frigate', 'Tempest', 10, 1060, ['Top deck', 'Gun deck', 'Living', 'Hold'], [
    ['helm', 'rigging', 'deckgun', 'harpoon'],
    ['cabin', 'cannons', 'cannons', 'armoury'],
    ['quarters', 'infirmary', 'galley', 'ward'],
    ['brig', 'oars', 'cargo', 'pumps'],
  ]),
];
