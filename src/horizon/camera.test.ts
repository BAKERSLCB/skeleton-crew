import { describe, expect, it, vi } from 'vitest';
import { H, W, ships } from '../explore/ships';
import { Camera, type Point } from './camera';
import { gestures } from './input';

// Exercise every pairing, including mismatched heights and two largest hulls.
const hulls = [[3, 1, 765], [4, 2, 940], [5, 3, 1110], [7, 3, 1290]]
  .map(([cols, decks, rise]) => ({ ...ships[0], cols, decks, rise }));
const sizes = [[568, 212], [667, 245], [844, 280], [932, 315], [1024, 620]];
const centre = (c: Camera) => ({ x: c.w / 2, y: c.h / 2 });
function checkPoint(p: Point, target: Point) {
  expect(p.x).toBeCloseTo(target.x);
  expect(p.y).toBeCloseTo(target.y);
}

describe('battlefield projection', () => {
  it('keeps the requested fleet deck and the one above it below the warnings on a short phone', () => {
    const c = new Camera([hulls[1], hulls[2]], 900, 44, 50);
    c.resize(844, 284);
    c.focus(0, 1, false);
    for (const [w, h] of [[667, 222], [480, 202], [844, 284]]) {
      c.resize(w, h);
      expect(c.row).toBe(1);
      expect(c.screen(0, { x: 0, y: -H }).y).toBeGreaterThanOrEqual(44);
      expect(c.screen(0, { x: 0, y: H }).y).toBeLessThanOrEqual(h + .1);
    }
    c.showRooms(1);
    c.step(1, false);
    expect(c.framed).toBe(false);
  });
  it('fits every Black Fin target on a phone without waiting for a camera move', () => {
    for (const player of hulls) for (const enemy of hulls.slice(1, 3)) {
      const c = new Camera([player, enemy], 1200, 44);
      c.resize(844, 284);
      c.focus(0, 1);
      c.showRooms(1);
      for (const [w, h] of [[480, 202], [568, 212], [667, 222], [844, 284], [1024, 620]]) {
        c.resize(w, h);
        for (const gap of [80, 1200, 3000]) {
          c.setGap(gap);
          expect(c.canOrder && c.framed && c.side === 1).toBe(true);
          expect(c.scale * H).toBeGreaterThanOrEqual(44);
          const first = c.screen(1, { x: 0, y: -H });
          const last = c.screen(1, { x: enemy.cols * W, y: enemy.decks * H });
          expect(first.y).toBeGreaterThanOrEqual(Math.min(44, h - 179));
          expect(first.x).toBeLessThanOrEqual(w >= 568 ? w - 51 : w);
          expect(last.x).toBeGreaterThan(0);
          expect(last.y).toBeLessThanOrEqual(h);
        }
      }
      c.pan(30, 12);
      expect(c.framed).toBe(false);
      expect(c.canOrder).toBe(true);
    }
  });
  it.each(sizes)('fits the entire fleet at %i × %i, with a shared waterline and exact bow gap', (w,h) => {
    for (const left of hulls) for (const right of hulls) {
      const c = new Camera([left, right], 80);
      c.resize(w, h);
      for (const gap of [80, 540, 3000]) {
        c.setGap(gap);
        expect(c.whole).toBe(true);
        expect(c.canOrder).toBe(false);
        const bows = c.ships.map((ship, i) => {
          const side = i === 0 ? 0 : 1;
          const stern = c.screen(side, { x: -235, y: -ship.rise });
          expect(stern.x).toBeGreaterThan(0);
          expect(stern.x).toBeLessThan(w);
          expect(stern.y).toBeGreaterThan(0);
          const pos = { x: ship.cols * W + 235, y: ship.decks * H + 120 };
          const bow = c.screen(side, pos);
          expect(bow.y).toBeLessThan(h);
          expect((bow.x - stern.x) * (side ? -1 : 1)).toBeCloseTo((ship.cols * W + 470) * c.scale);
          checkPoint(c.local(side, bow), pos);
          return bow;
        });
        expect(bows[1].x - bows[0].x).toBeCloseTo(gap * c.scale);
        expect(bows[1].y).toBeCloseTo(bows[0].y);
      }
    }
  });

  it.each(sizes)('centres all decks and corner rooms at %i × %i', (w,h) => {
    for (const ship of hulls) for (const side of [0, 1] as const) {
      const c = new Camera(side ? [hulls[0], ship] : [ship, hulls[3]], 540);
      c.resize(w, h);
      for (let row = 0; row <= ship.decks; row++) {
        c.sea(false);
        c.focus(side, row, false);
        expect(c.canOrder).toBe(true);
        expect(c.side).toBe(side);
        expect(c.row).toBe(row);
        expect(c.scale * H).toBeGreaterThanOrEqual(76);
        const y = (row - .5) * H;
        checkPoint(c.local(side, centre(c)), { x: ship.cols * W / 2, y });
        for (const col of [0, ship.cols - 1]) {
          c.room(side, { ...ship.rooms[0], row, col }, false);
          expect(c.scale).toBeGreaterThan(c.deckScale);
          expect(c.scale * W).toBeLessThan(w);
          expect(c.scale * H).toBeLessThan(h);
          checkPoint(c.local(side, centre(c)), { x: (col + .5) * W, y });
        }
      }
    }
  });

  it('keeps the helm column in sight when dropping to the hold on a wide hull', () => {
    const ship = hulls[3];
    const c = new Camera([ship, ship], 540);
    c.resize(568, 212);
    for (const side of [0, 1] as const) for (const end of [0, ship.cols * W]) {
      c.near(side, { x: end === 0 ? 100 : end - 100, y: -80 }, false);
      c.focus(side, ship.decks, false);
      const y = (ship.decks - .5) * H;
      const edge = c.screen(side, { x: end, y });
      const inner = c.screen(side, { x: end === 0 ? W : end - W, y });
      expect(edge.y).toBeCloseTo(c.h / 2);
      for (const p of [edge, inner]) {
        expect(p.x).toBeGreaterThan(0);
        expect(p.x).toBeLessThan(c.w);
      }
      c.focus(side ? 0 : 1, 0, false);
      expect(c.local(side ? 0 : 1, centre(c)).x).toBeCloseTo(ship.cols * W / 2);
    }
  });

  it('holds the enemy under the lens as the range changes mid-flight, then resizes and steps out', () => {
    const c = new Camera([hulls[0], hulls[3]], 3000);
    c.resize(844, 280);
    c.focus(0, 1, false);
    const mate = { x: 244, y: H * 3 - 80 };
    c.near(1, mate);
    c.tick(performance.now() + 160);
    expect(c.canOrder).toBe(false);
    checkPoint(c.local(1, c.screen(1, mate)), mate);
    c.setGap(960);
    c.tick(performance.now() + 500);
    c.setGap(80);
    checkPoint(c.screen(1, mate), centre(c));
    c.resize(568, 212);
    checkPoint(c.screen(1, mate), centre(c));
    c.step(1, false);
    expect(c.scale).toBe(c.max);
    for (let i = 0; i < 3; i++) c.step(-1, false);
    expect(c.whole).toBe(true);
    c.step(1, false);
    expect(c.side).toBe(0);
    expect(c.canOrder).toBe(true);
  });

  it('pins a moving pinch, pans across both ships, and limits extreme drags and zoom', () => {
    const c = new Camera([hulls[3], hulls[1]], 760);
    c.resize(568, 212);
    c.focus(0, 2, false);
    const other = { x: W, y: H / 2 };
    const p = c.screen(1, other);
    c.pan(c.w / 2 - p.x, c.h / 2 - p.y);
    expect(c.side).toBe(1);
    checkPoint(c.local(1, centre(c)), other);
    const a = { x: 350, y: 72 }, b = { x: 278, y: 123 };
    const anchor = c.local(1, a);
    c.pinch(1.5, a, b);
    checkPoint(c.screen(1, anchor), b);
    c.pan(-1e5, -1e5);
    expect(c.local(1, centre(c)).x).toBeGreaterThanOrEqual(-235);
    c.pinch(1e3, a, b);
    expect(c.scale).toBe(c.max);
    c.pinch(.001, b, a);
    expect(c.whole).toBe(true);
  });
});

// A small event surface lets us exercise pointer lifetimes without a DOM.
function touch(quiet = true) {
  const cam = new Camera([hulls[3], hulls[0]], 540);
  cam.resize(844, 280);
  const canvas = Object.assign(new EventTarget(), {
    setPointerCapture() {}, getBoundingClientRect: () => ({ left: 20, top: 32 }),
  });
  const pick = vi.fn(), press = vi.fn();
  const cancel = gestures(canvas as unknown as HTMLCanvasElement, () => cam, pick, () => {}, () => quiet, press);
  function send(type: string, x: number, y: number, ms = 0, id = 1, pointerType = 'mouse') {
    const event = new Event(type === 'lostpointercapture' ? type : 'pointer' + type);
    Object.defineProperty(event, 'timeStamp', { value: ms });
    canvas.dispatchEvent(Object.assign(event, { pointerId: id, pointerType, button: 0, clientX: x + 20, clientY: y + 32 }));
  }
  return { cam, cancel, pick, press, send };
}

describe('landscape gestures', () => {
  it('uses the first contact despite a little thumb slip and clears the preview on drag or pinch', () => {
    const { send, pick, press } = touch();
    send('down', 120, 70, 0, 1, 'touch');
    expect(press).toHaveBeenLastCalledWith({ x: 120, y: 70 });
    send('up', 128, 74, 120, 1, 'touch');
    expect(pick).toHaveBeenCalledExactlyOnceWith({ x: 120, y: 70 });
    expect(press).toHaveBeenLastCalledWith(null);
    send('down', 130, 70);
    send('move', 143, 70);
    expect(press).toHaveBeenLastCalledWith(null);
    send('up', 130, 70);
    send('down', 130, 70);
    send('down', 180, 70, 50, 2);
    expect(press).toHaveBeenLastCalledWith(null);
    send('up', 130, 70);
    send('up', 180, 70, 100, 2);
    expect(pick).toHaveBeenCalledTimes(1);
  });
  it('swipes from sea, clamps the borrowed deck and honours reduced motion', () => {
    const { cam, send, pick } = touch();
    send('down', 220, 105);
    send('up', 530, 122, 220);
    expect(cam.whole).toBe(false);
    expect(cam.moving).toBe(false);
    expect(cam.side).toBe(0);
    cam.focus(0, 3, false);
    send('down', 710, 185);
    send('move', 560, 185, 80);
    send('up', 385, 190, 185);
    expect(cam.side).toBe(1);
    expect(cam.row).toBe(1);
    expect(cam.moving).toBe(false);
    expect(pick).not.toHaveBeenCalled();
  });

  it('animates a crossing but leaves slow drags and all close-ups freely pannable', () => {
    const { cam, send } = touch(false);
    send('down', 660, 150);
    send('up', 420, 150, 220);
    expect(cam.moving).toBe(true);
    cam.tick(performance.now() + 500);
    expect(cam.side).toBe(1);
    send('down', 190, 120);
    send('up', 380, 120, 800);
    expect(cam.moving).toBe(false);
    expect(cam.side).toBe(1);
    cam.near(1, { x: W, y: H / 2 }, false);
    send('down', 190, 120);
    send('up', 500, 120, 140);
    expect(cam.moving).toBe(false);
    expect(cam.side).toBe(1);
  });

  it('never orders or swipes after a pinch, drag, cancellation, capture loss or interrupted zoom', () => {
    const { cam, send, pick, cancel } = touch();
    cam.focus(0, 1, false);
    const anchor = cam.local(0, { x: 390, y: 112 });
    send('down', 290, 112);
    send('down', 490, 112, 10, 2);
    send('move', 610, 112, 20, 2);
    checkPoint(cam.screen(0, anchor), { x: 450, y: 112 });
    send('up', 610, 112, 30, 2);
    send('up', 80, 142, 160);
    expect(cam.side).toBe(0);
    send('down', 330, 135);
    send('move', 351, 135, 20);
    send('up', 330, 135, 40);
    send('down', 250, 90);
    send('cancel', 250, 90);
    send('up', 250, 90);
    send('down', 255, 91);
    send('lostpointercapture', 255, 91);
    send('up', 255, 91);
    send('down', 270, 96);
    cancel();
    send('up', 270, 96);
    cam.sea();
    send('down', 275, 140);
    cam.tick(performance.now() + 500);
    send('up', 275, 140);
    expect(pick).not.toHaveBeenCalled();
    send('down', 55, 75);
    send('up', 57, 77);
    expect(pick).toHaveBeenCalledExactlyOnceWith({ x: 55, y: 75 });
  });
});
