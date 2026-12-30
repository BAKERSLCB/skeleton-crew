import { expect, it } from 'vitest';
import { fleet, opponent } from '../horizon/fleet';
import { accents, landmark } from './landmarks';

it('numbers every repeated room once and leaves single rooms alone', () => {
  for (const ship of [...fleet, ...fleet.map(opponent)]) {
    const seen = new Set<string>();
    for (const bay of ship.rooms) {
      const { ordinal, of, plate } = landmark(ship, bay);
      expect(ordinal).toBeGreaterThan(0);
      expect(ordinal).toBeLessThanOrEqual(of);
      if (of === 1) expect(plate).toBeNull();
      else {
        // Three boards exist, and I to III read the same on the mirrored hull.
        expect(ordinal).toBeLessThanOrEqual(accents.length);
        expect(plate).toBe('I'.repeat(ordinal));
      }
      seen.add(bay.kind + ordinal);
    }
    expect(seen.size).toBe(ship.rooms.length);
  }
});

it('counts from the helm end on Crownfall', () => {
  const ship = fleet[3];
  const plates = (kind: string) => ship.rooms.filter(b => b.kind === kind).map(b => [b.id, landmark(ship, b).plate]);
  expect(plates('cannons')).toEqual([[9, 'I'], [11, 'II'], [12, 'III']]);
  expect(plates('quarters')).toEqual([[14, 'I'], [17, 'II'], [19, 'III']]);
  expect(plates('pumps')).toEqual([[24, 'I'], [27, 'II']]);
  expect(plates('deckgun')).toEqual([[2, 'I'], [4, 'II'], [5, 'III']]);
  expect(plates('galley')).toEqual([[16, null]]);
});
