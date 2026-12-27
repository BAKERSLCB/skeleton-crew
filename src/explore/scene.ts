import { ocean } from '../decks/tide';
import { drawBays, drawTools } from './bays';
import type { Lens } from './camera';
import type { Company, Mate } from './crew';
import { drawFlags, drawHull } from './hull';
import { H, W, type Vessel } from './ships';

function layer() { return document.createElement('canvas').getContext('2d')!; }

// Keep just the active ship and sky resident. Even the frigate's backing
// canvas stays below 4096 on either axis at the largest device pixel ratio.
export class Scene {
  private sky = layer();
  private hull = layer();
  private vessel?: Vessel;
  private ratio = 1;
  private c: CanvasRenderingContext2D;
  constructor(canvas: HTMLCanvasElement) { this.c = canvas.getContext('2d', { alpha: false })!; }

  resize(w: number, h: number) {
    this.ratio = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [this.c, this.sky]) {
      c.canvas.width = Math.round(w * this.ratio);
      c.canvas.height = Math.round(h * this.ratio);
      c.scale(this.ratio, this.ratio);
    }
    ocean(this.sky, w, h, false, w < h ? .8 : .84);
  }

  private bake(ship: Vessel) {
    const w = ship.cols * W + 470, h = ship.rise + ship.decks * H + 120;
    const s = Math.min(1.7, 3400 / w, Math.sqrt(8200000 / (w * h)));
    const c = this.hull;
    c.canvas.width = Math.ceil(w * s);
    c.canvas.height = Math.ceil(h * s);
    c.scale(s, s);
    c.translate(235, ship.rise);
    c.lineJoin = c.lineCap = 'round';
    drawHull(c, ship);
    drawBays(c, ship);
    this.vessel = ship;
  }

  paint(lens: Lens, party: Company, time: number, selected: Mate | null, quiet: boolean, labels: boolean) {
    const { ship, w, h, frame } = lens, c = this.c;
    if (this.vessel !== ship) this.bake(ship);
    c.drawImage(this.sky.canvas, 0, 0, w, h);
    const t = quiet ? 0 : time;
    c.save();
    c.translate(w / 2, h / 2);
    c.scale(frame.scale, frame.scale);
    c.translate(-frame.x, -frame.y);
    c.lineJoin = c.lineCap = 'round';
    c.drawImage(this.hull.canvas, -235, lens.top, lens.span + 470, lens.keel - lens.top);
    drawTools(c, ship, t, party.staffed());
    drawFlags(c, ship, t);
    party.draw(c, selected?.id ?? null, quiet);
    c.restore();
    if (frame.scale * H < 46 || frame.scale <= lens.fit * 1.08) return;
    const width = W * frame.scale, height = H * frame.scale;
    c.save();
    c.font = '650 ' + Math.min(17, Math.max(12, Math.round(width / 15))) + 'px system-ui';
    c.textBaseline = 'middle';
    for (const bay of ship.rooms) {
      const { x, y } = lens.screen({ x: bay.col * W, y: (bay.row - 1) * H });
      const right = Math.min(w, x + width);
      if (right - Math.max(0, x) < 54 || y > h - 18 || y + height < 42) continue;
      const target = selected?.destination === bay.id;
      if (target) {
        c.strokeStyle = selected.color;
        c.lineWidth = 2;
        c.strokeRect(x + 2, y + 2, width - 4, height - 4);
      }
      if (!labels) continue;
      const label = bay.name;
      const size = c.measureText(label).width + 14;
      const edge = right - 5;
      const top = Math.max(3, y + 4);
      if (edge - size < Math.max(0, x)) continue;
      c.fillStyle = target ? selected.color : '#061628ec';
      c.beginPath();
      c.roundRect(edge - size, top, size, width > 230 ? 24 : 20, 4);
      c.fill();
      c.fillStyle = target ? '#08192b' : '#fff1ce';
      c.fillText(label, edge - size + 7, top + (width > 230 ? 12 : 10));
    }
    c.restore();
  }
}
