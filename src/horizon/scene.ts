import { ocean } from '../decks/tide';
import { drawBays, drawTools } from '../explore/bays';
import type { Company, Mate } from '../explore/crew';
import { drawFlags, drawHull } from '../explore/hull';
import { H, W, type Bay, type Vessel } from '../explore/ships';
import type { Camera, Side } from './camera';
import type { Duel } from './duel';
import { effects } from './effects';

type Brush = CanvasRenderingContext2D;
export const sides = [0, 1] as const;
const layer = () => document.createElement('canvas').getContext('2d')!;

export function bounds(camera: Camera, side: Side, bay: Bay) {
  const p = camera.screen(side, { x: (bay.col + side) * W, y: (bay.row - 1) * H });
  const left = Math.max(0, p.x), top = Math.max(0, p.y);
  return { left, top, width: Math.min(camera.w, p.x + W * camera.scale) - left,
    height: Math.min(camera.h, p.y + H * camera.scale) - top };
}

// One static texture per visible hull, reused across shots and camera moves.
// Limit each layer to 4 megapixels, including the seven-column galleon.
function bake(c: Brush, ship: Vessel) {
  const w = ship.cols * W + 470, h = ship.rise + ship.decks * H + 120;
  const s = Math.min(1.4, Math.sqrt(4_000_000 / (w * h)));
  c.canvas.width = Math.ceil(w * s);
  c.canvas.height = Math.ceil(h * s);
  c.scale(s, s); c.translate(235, ship.rise);
  c.lineJoin = c.lineCap = 'round';
  drawHull(c, ship);
  drawBays(c, ship);
}

export class Water {
  private sky = layer();
  private hulls = [layer(), layer()];
  private ships: Vessel[] = [];
  private c: Brush;
  constructor(canvas: HTMLCanvasElement) {
    this.c = canvas.getContext('2d', { alpha: false })!;
  }
  resize(w: number, h: number) {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [this.c, this.sky]) {
      c.canvas.width = Math.round(w * ratio);
      c.canvas.height = Math.round(h * ratio);
      c.scale(ratio, ratio);
    }
    ocean(this.sky, w, h, false, .84);
  }
  draw(cam: Camera, duel: Duel, hands: Company[], selected: Mate | null,
       aiming: boolean, labels: boolean, quiet: boolean) {
    const { w, h, scale } = cam, c = this.c, time = quiet ? 0 : duel.time;
    c.drawImage(this.sky.canvas, 0, 0, w, h);
    for (const side of sides) {
      const ship = duel.ships[side], span = W * ship.cols + 470, height = ship.rise + ship.decks * H + 120;
      const p = cam.screen(side, { x: 0, y: 0 });
      if (p.x + (side ? 235 : span - 235) * scale < 0 || p.x - (side ? span - 235 : 235) * scale > w) continue;
      if (this.ships[side] !== ship) {
        bake(this.hulls[side], ship);
        this.ships[side] = ship;
      }
      c.save();
      c.translate(p.x, p.y);
      c.scale(side ? -scale : scale, scale);
      c.lineJoin = c.lineCap = 'round';
      c.drawImage(this.hulls[side].canvas, -235, -ship.rise, span, height);
      drawTools(c, ship, time, hands[side].staffed());
      drawFlags(c, ship, time);
      hands[side].draw(c, side ? null : selected?.id ?? null, quiet);
      c.restore();
      if (cam.canOrder && (duel.boardProgress === null || aiming || selected)) this.rooms(cam, side, duel, selected, labels, aiming);
    }
    effects(c, cam, duel, quiet);
  }
  private rooms(cam: Camera, side: Side, duel: Duel, mate: Mate | null, labels: boolean, aiming: boolean) {
    const c = this.c;
    c.save();
    c.font = '650 ' + Math.min(17, Math.max(12, Math.round(cam.scale * W / 16))) + 'px system-ui';
    c.textBaseline = 'middle';
    for (const b of duel.ships[side].rooms) {
      const { left, top, width, height } = bounds(cam, side, b);
      if (width < 42 || height < 35) continue;
      const highlight = side ? duel.target === b.id : mate?.destination === b.id;
      const color = side ? '#ffb84d' : mate?.color ?? '#79e4cf';
      if (highlight || side && aiming) {
        c.strokeStyle = highlight ? color : '#ffdc9599';
        c.lineWidth = highlight ? 2.5 : 1;
        c.strokeRect(left + 1, top + 1, width - 2, height - 2);
      }
      if (!labels && !(side && aiming) && !highlight) continue;
      const label = b.name;
      const gap = c.measureText(label).width + 12;
      if (width < gap + 7) continue;
      const x = side ? left + 4 : left + width - gap - 4;
      c.fillStyle = highlight ? color : '#061628ee';
      c.beginPath(); c.roundRect(x, top + 4, gap, 21, 4); c.fill();
      c.fillStyle = highlight ? '#061628' : '#fff1ce';
      c.fillText(label, x + 6, top + 14.5);
    }
    c.restore();
  }
}
