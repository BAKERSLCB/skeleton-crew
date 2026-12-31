import { describe, expect, it } from 'vitest';
import { Company } from '../explore/crew';
import { Duel, MIN_GAP } from './duel';
import { Camera } from './camera';
import { W } from '../explore/ships';
import { fleet, opponent } from './fleet';

it('grows the deck length and the number of stations independently', () => {
  expect(fleet.map(v => [v.id, v.cols, v.decks + 1, v.crew, v.rooms.length])).toEqual([
    ['sloop', 3, 2, 4, 6], ['brigantine', 4, 3, 6, 12],
    ['frigate', 5, 4, 10, 20], ['galleon', 7, 4, 14, 28],
  ]);
});

describe.each(fleet)('$type duel', ship => {
  const start = () => ({ duel: new Duel([ship, opponent(ship)]), crew: new Company(ship) });

  it('opens with a unique crew and legal circuits on both sides', () => {
    const rival = opponent(ship);
    expect(rival.enemy).toBe(true);
    expect(ship.enemy).toBeFalsy();
    for (const v of [ship, rival]) {
      const party = new Company(v);
      expect(new Set(party.members.map(m => m.name)).size).toBe(v.crew);
      expect(party.staffed().size).toBe(v.crew);
      for (const id of v.watches!.flat()) expect(v.rooms[id]).toBeDefined();
      expect(v.rooms[0].kind).toBe('helm');
      expect(v.rooms[v.cols - 1].kind).toBe('harpoon');
      for (const m of party.members) expect(m.room).toBe(m.destination);
    }
  });

  it('stops closing the instant the helmsman leaves and accepts a replacement after arrival', () => {
    const { duel, crew } = start();
    expect(duel.steer('close', crew.staffed())).toBe('');
    crew.send('kit', ship.rooms.length - 1);
    const gap = duel.gap;
    duel.tick(.5, crew.staffed());
    expect(duel.gap).toBe(gap);
    expect(duel.mode).toBe('hold');
    crew.send('rook', 0);
    expect(duel.steer('open', crew.staffed())).not.toBe('');
    crew.tick(20);
    expect(duel.steer('open', crew.staffed())).toBe('');
    duel.tick(12, crew.staffed());
    expect(duel.result).toBe('escaped');
  });

  it('can win a gun duel even when aiming away from enemy guns', () => {
    const { duel, crew } = start();
    for (let i = 0; i < 10 && !duel.result; i++) {
      expect(duel.fire(0, crew.staffed())).toBe('');
      duel.tick(3, crew.staffed());
    }
    expect(duel.result).toBe('won');
    expect(duel.hp[0]).toBeLessThan(100);
  });

  it('keeps both boarding rails inside the phone frame', () => {
    const camera = new Camera([ship, opponent(ship)], MIN_GAP);
    for (const [w,h] of [[568,212], [844,284]]) {
      camera.resize(w,h);
      camera.crossing(false);
      for (const side of [0,1] as const) {
        for (const y of [-218, -20]) {
          const p = camera.screen(side, { x: camera.ships[side].cols * W - 63, y });
          expect(p.x).toBeGreaterThan(0);
          expect(p.x).toBeLessThan(w);
          expect(p.y).toBeGreaterThan(0);
          expect(p.y).toBeLessThan(h);
        }
      }
    }
  });

  it('can close the gap and win with a raid from the opening watch', () => {
    const { duel, crew } = start();
    expect(duel.hook(crew.staffed())).toBe('');
    duel.tick(3, crew.staffed());
    expect(duel.board(crew.staffed())).toBe('');
    duel.tick(30, crew.staffed());
    expect(duel.boarded).toBe(true);
    expect(duel.result).toBe('won');
  });
});
