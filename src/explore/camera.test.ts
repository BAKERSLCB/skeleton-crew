import { describe, expect, it } from 'vitest';
import { Lens } from './camera';
import { H, W, ships } from './ships';

const sizes = [[844, 280], [667, 218], [568, 218], [390, 636], [320, 246], [430, 724], [1280, 606]];
describe.each(ships)('$type exploration lens', ship => {
  it.each(sizes)('fits mastheads and keel, then centres each accessible deck at %i × %i', (w,h) => {
    const lens = new Lens(ship);
    lens.resize(w,h);
    expect(lens.whole).toBe(true);
    expect(lens.canOrder).toBe(false);
    const nw = lens.screen({x:-235,y:-ship.rise});
    const se = lens.screen({x:lens.span + 235,y:ship.decks*H + 120});
    expect(nw.x).toBeGreaterThan(0);
    expect(nw.y).toBeGreaterThan(0);
    expect(se.x).toBeLessThan(w);
    expect(se.y).toBeLessThan(h);
    for (const index of ship.rows.keys()) {
      lens.deck(index, false);
      expect(lens.canOrder).toBe(true);
      expect(Math.floor(lens.frame.y / H) + 1).toBe(index);
      expect(lens.frame.scale * H).toBeGreaterThanOrEqual(44);
    }
    for (const room of ship.rooms) {
      lens.focus(room, false);
      expect(lens.roomAt(lens.frame)?.id).toBe(room.id);
    }
  });
  it('keeps a close-up through rotation and ignores commands during motion', () => {
    const lens = new Lens(ship);
    lens.resize(844,280);
    const end = ship.rooms.at(-1)!;
    lens.focus(end);
    expect(lens.canOrder).toBe(false);
    lens.tick(performance.now() + 300);
    expect(lens.canOrder).toBe(true);
    lens.resize(390,630);
    expect(lens.roomAt(lens.frame)).toBe(end);
    expect(lens.whole).toBe(false);
    lens.step(-1,false);
    lens.step(-1,false);
    expect(lens.whole).toBe(true);
  });
  it('keeps an anchor under the fingers, rejects empty space and bounds long drags', () => {
    const lens = new Lens(ship);
    lens.resize(390,610);
    lens.focus(ship.rooms[0],false);
    const point = { x: 140, y: 220 };
    const world = lens.world(point);
    lens.pinch(1.4,point,{ x: 130, y: 240 });
    const p = lens.screen(world);
    expect(p.x).toBeCloseTo(130);
    expect(p.y).toBeCloseTo(240);
    expect(lens.roomAt({ x: -1, y: 5 })).toBeUndefined();
    expect(lens.roomAt({ x: ship.cols*W, y: 2 })).toBeUndefined();
    lens.pan(-1e4,-1e4);
    expect(lens.frame.x).toBeLessThan(lens.span + 235);
    lens.pinch(.01,point,point);
    expect(lens.whole).toBe(true);
  });
});
