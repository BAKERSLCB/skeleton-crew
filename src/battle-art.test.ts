import { describe, expect, it, vi } from 'vitest';
import { makeShip, type Pirate } from './combat';
import { drawPirateArt, portraitUrl } from './battle-art';
import { shipFor } from './crews';

const [rook, nell, vesper] = makeShip().crew;

describe('recognising crew on deck and in the roster', () => {
  it('keeps starter portraits distinct and retains the same identity on a different ship', () => {
    const portraits = [rook, nell, vesper].map(portraitUrl);
    expect(portraits.every(Boolean)).toBe(true);
    expect(new Set(portraits).size).toBe(3);
    expect(portraitUrl({ ...rook, shipId: 'enemy', room: 4 })).toBe(portraits[0]);
  });

  it('distinguishes Lantern Cay recruits from both the original crew and enemy boarders', () => {
    const recruit: Pirate = { ...nell, id: 'recruit:11:sea-3-1:Mender', name: 'Wren' };
    const gunner: Pirate = { ...rook, id: 'recruit:11:sea-3-1:Gunner', name: 'Reef' };
    const raider: Pirate = { ...rook, id: 'enemy-0', faction: 'enemy', shipId: 'player', trait: 'None' };
    const looks = [rook, nell, vesper, recruit, gunner, raider].map(portraitUrl);
    expect(looks.every(Boolean)).toBe(true);
    expect(new Set(looks).size).toBe(6);
  });

  it('draws the Red Watch from a sheet of their own, so the figures from before keep every shade', () => {
    vi.stubGlobal('Image', class { src = ''; complete = true; naturalWidth = 1; });
    const drawn: string[] = [], ctx = new Proxy({}, { get: (_, name) => name === 'drawImage' ? (sheet: { src: string }, x: number) => drawn.push(`${sheet.src.split('/').at(-1)} ${x / 48}`) : () => {} }) as CanvasRenderingContext2D;
    const raider: Pirate = { ...rook, id: 'enemy-0', faction: 'enemy', trait: 'None' };
    for (const p of [rook, nell, vesper, raider, { ...rook, id: 'recruit:1' }, { ...nell, id: 'recruit:2' }, ...shipFor('red-watch').crew]) expect(drawPirateArt(ctx, p, 0, 0, 42, false)).toBe(true);
    expect(drawn).toEqual([0, 1, 2, 3, 4, 5].map(i => `crew.webp ${i}`).concat([0, 1, 2].map(i => `red-watch.webp ${i}`)));
    vi.unstubAllGlobals();
  });

  it('retains the roster initials fallback for an unknown friendly role', () => {
    expect(portraitUrl({ ...rook, id: 'other', trait: 'None' })).toBeUndefined();
  });
});
