import { type Hull, type Kind, type Vessel, vessel } from '../explore/ships';

function build(id: Hull, name: string, rise: number, layout: Kind[][], watches: number[][]): Vessel {
  const rows = layout.length === 2 ? ['Top deck', 'Below'] : layout.length === 3 ?
    ['Top deck', 'Gun deck', 'Hold'] : ['Top deck', 'Gun deck', 'Living', 'Hold'];
  return { ...vessel(id, name, watches.length, rise, rows, layout), watches };
}

// The first three hands always cover steering, the first battery and the line.
// The remaining hands either work a fixed station or walk a circuit.
export const fleet = [
  build('sloop', 'Kestrel', 765, [
    ['helm', 'rigging', 'harpoon'],
    ['quarters', 'cannons', 'cargo'],
  ], [[0], [4], [2], [1, 3, 5]]),
  build('brigantine', 'Wayward', 940, [
    ['helm', 'rigging', 'deckgun', 'harpoon'],
    ['sails', 'ward', 'cannons', 'armoury'],
    ['quarters', 'galley', 'cargo', 'pumps'],
  ], [[0], [6], [3], [5], [1, 4, 10], [9, 8, 11]]),
  build('frigate', 'Tempest', 1110, [
    ['helm', 'deckgun', 'rigging', 'deckgun', 'harpoon'],
    ['cabin', 'armoury', 'cannons', 'cannons', 'sails'],
    ['quarters', 'infirmary', 'galley', 'ward', 'quarters'],
    ['brig', 'oars', 'cargo', 'cargo', 'pumps'],
  ], [[0], [7], [4], [13], [2, 9, 5], [3], [12, 11], [6], [18, 14, 15], [19]]),
  build('galleon', 'Crownfall', 1290, [
    ['helm', 'rigging', 'deckgun', 'rigging', 'deckgun', 'deckgun', 'harpoon'],
    ['cabin', 'sails', 'cannons', 'armoury', 'cannons', 'cannons', 'ward'],
    ['quarters', 'infirmary', 'galley', 'quarters', 'ward', 'quarters', 'armoury'],
    ['brig', 'oars', 'cargo', 'pumps', 'cargo', 'oars', 'pumps'],
  ], [[0], [9], [6], [13], [1, 8, 7], [4], [16, 15], [10], [23, 17, 14], [27],
    [11], [18, 19, 25], [3, 20, 26], [24]]),
];
export function opponent(ship: Vessel): Vessel {
  const rival = ship.id === 'brigantine' || ship.id === 'galleon' ? fleet[2] : fleet[1];
  return { ...rival, name: 'Black Fin', enemy: true };
}
