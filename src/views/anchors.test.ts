import { DECK_STATIONS } from '../locations';
import { clothState } from '../decks/weather-deck';
import { describe, expect, it } from 'vitest';
import { planRoute } from '../movement';
import { Duel } from './battle';
import { anchorBay } from './ink';
import { Lens, layout, touchArea } from './lens';

describe('Ink ship anchors', () => {
  it.each([[667, 190], [844, 244], [390, 581]])(
    'keeps all three ladders on the matching rooms through camera changes at %i × %i',
    (width, height) => {
      const lens = new Lens();
      lens.resize(width, height, width < 535);
      const { combat } = new Duel();
      for (const camera of ['player', 'enemy', 'sea'] as const) {
        for (const close of [false, true]) {
          if (close) lens.jump(1, camera === 'enemy' ? 0 : 2);
          else lens.fitShip();
          const boxes = layout(camera, width, height, lens, 0);
          boxes.forEach(anchorBay);
          for (const side of ['player', 'enemy'] as const) {
            const enemy = side === 'enemy';
            const bays = boxes.filter((b) => b.enemy === enemy);
            const dx = (bays[0].w + 3) / 450;
            const dy = (bays[0].h + 3) / 220;
            for (let i = 0; i < 3; i++) {
              expect(planRoute(combat[side].rooms, i, i + 3)).toEqual([i + 3]);
              expect(planRoute(combat[side].rooms, i + 3, i)).toEqual([i]);
              const upper = bays[i], lower = bays[i + 3];
              const expectedX = upper.x + (enemy ? 378 : 72) * dx;
              for (const b of [upper, lower]) {
                const x = b.x + (enemy ? b.ladder! : 1 - b.ladder!) * (b.w + 3);
                expect(x).toBeCloseTo(expectedX);
                expect(b.feetY).toBeCloseTo(b.y + 193.12 * dy);
              }
              expect(lower.feetY! - upper.feetY!).toBeCloseTo(220 * dy);
            }
            const gun = bays[0];
            expect(gun.muzzle?.x).toBeCloseTo(gun.x + (enemy ? 151.84 : 298.16) * dx);
            expect(gun.muzzle?.y).toBeCloseTo(gun.y + 133.72 * dy);
            expect(bays.slice(1).every((b) => !b.muzzle)).toBe(true);
          }
        }
      }
    },
  );
});

describe('open deck projection', () => {
  it.each([[844,244], [667,192], [568,144], [320,175], [390,581]])(
    'fits the six hatches and keeps 18 Sea targets at %i × %i', (w,h) => {
      const lens = new Lens();
      lens.resize(w,h,w < 535);
      const sea = layout('sea',w,h,lens,0,true);
      expect(sea).toHaveLength(18);
      for (const b of sea) expect(touchArea(b,w,h)).not.toBeNull();
      for (const side of ['player','enemy'] as const) {
        const bays = layout(side,w,h,lens,0,true).filter(b => b.enemy === (side === 'enemy'));
        bays.forEach(anchorBay);
        for (const {id,below} of DECK_STATIONS) {
          expect(bays[id].x).toBeCloseTo(bays[below].x);
          expect(bays[id].ladder).toBe(bays[below].ladder);
          expect(bays[id].feetY! + bays[id].h + 3).toBeCloseTo(bays[below].feetY!);
          if (lens.h >= 141) expect(touchArea(bays[id],w,lens.h)).not.toBeNull();
        }
      }
    },
  );
  it('keeps sail loss visible until a repair has restored some canvas', () => {
    expect([clothState(100,false), clothState(41,false), clothState(0,true), clothState(1,true)])
      .toEqual(['sound','torn','lost','patched']);
  });
});
