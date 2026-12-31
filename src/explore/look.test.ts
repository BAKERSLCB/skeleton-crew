import { describe, expect, it } from 'vitest';
import { fleet, opponent } from '../horizon/fleet';
import { canvasByMast, launchLook, lookKey, mastStations, mastsByStation, mountBays, oarBays, riggingBays } from './look';
import { ships } from './ships';

describe('the look of a vessel', () => {
  it('hauls every mast from the nearest rigging station', () => {
    expect(fleet.map(v => [...mastsByStation(v)])).toEqual([
      [[1, [0]]], [[1, [0, 1]]], [[2, [0, 1, 2]]], [[1, [0]], [3, [1, 2, 3]]],
    ]);
    for (const v of fleet) {
      const bays = riggingBays(v).map(b => b.id);
      for (const id of mastStations(v)) expect(bays).toContain(id);
    }
  });

  it('strips only the masts of the station that lost its canvas', () => {
    const crownfall = fleet[3];
    expect(canvasByMast(crownfall, { ...launchLook(crownfall), canvas: { 3: 'lost' } }))
      .toEqual(['sound', 'lost', 'lost', 'lost']);
    expect(canvasByMast(ships[0], launchLook(ships[0], 'lost'))).toEqual(['sound']);
  });

  it('lists the mounts and rowing spaces of each plan', () => {
    expect(fleet.map(v => mountBays(v).map(b => b.id))).toEqual([[2], [2, 3], [1, 3, 4], [2, 4, 5, 6]]);
    expect(fleet.map(v => oarBays(v).map(b => b.id))).toEqual([[], [], [16], [22, 26]]);
    // The ports are cut in the wale, so a bank has to sit on the lowest deck.
    for (const v of fleet) for (const b of oarBays(v)) expect(b.row).toBe(v.decks);
  });

  it('keys a hull layer by what is drawn, not by how the look was written', () => {
    const v = fleet[3], launch = launchLook(v), key = lookKey(v, launch);
    expect(lookKey(v, { canvas: {}, mounts: {}, oars: { 26: true, 22: true } })).toBe(key);
    const changes = [
      { ...launch, canvas: { ...launch.canvas, 1: 'torn' as const } },
      { ...launch, canvas: { ...launch.canvas, 3: 'torn' as const } },
      { ...launch, mounts: { ...launch.mounts, 4: 'empty' as const } },
      { ...launch, mounts: { ...launch.mounts, 4: 'harpoon' as const } },
      { ...launch, oars: { 22: true } },
    ].map(look => lookKey(v, look));
    expect(new Set([key, ...changes]).size).toBe(6);
    expect(lookKey(opponent(v), launchLook(opponent(v)))).not.toBe(lookKey(fleet[2], launchLook(fleet[2])));
  });
});
