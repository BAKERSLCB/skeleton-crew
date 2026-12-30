import { live } from './alerts';
import type { ShipId } from '../boarding';
import type { Combat, Pirate } from '../combat';
import { ocean } from '../decks/tide';
import { hand } from '../decks/props';
import { black, paper } from '../decks/palette';
import { operator } from '../duty';
import { drawBays, drawTools } from '../explore/bays';
import { crew, figure } from '../explore/crew';
import { drawFlags, drawHull } from '../explore/hull';
import { H, W, type Vessel } from '../explore/ships';
import type { Camera, Side } from '../horizon/camera';
import { bounds, sides } from '../horizon/scene';
import type { Threat } from '../threats';
import { effects, type Shows } from './effects';
import type { Pose } from './people';
import { spaceName } from '../plans';

type Brush = CanvasRenderingContext2D;
export const SHIP: Record<Side, ShipId> = { 0: 'player', 1: 'enemy' };
const layer = () => document.createElement('canvas').getContext('2d')!;

export interface Look { id: string; kind: number; color: string }
/** The marks a named pirate wears. Anyone without a drawing of their own borrows a figure, never a name. */
export function lookOf(p: Pick<Pirate, 'id' | 'name'>, index = 0): Look {
  const id = p.id.replace('recruit-', ''), known = crew.find(([name]) => name.toLowerCase() === id);
  if (known) return { id, kind: known[2], color: known[1] };
  const [, color, kind] = crew[index % crew.length];
  return { id: p.id, kind, color };
}

export interface View {
  c: Combat; vessels: [Vessel, Vessel]; poses: Pose[]; now: number;
  picked: ReadonlySet<string>; trails: { points: { x: number; y: number }[]; ship: ShipId; color: string }[];
  aiming: boolean; aimed: ReadonlySet<number>; boarding: boolean; labels: boolean; quiet: boolean; threats: Threat[]; shows: Shows;
}

// One static texture per visible hull, at most 4 megapixels each.
function bake(c: Brush, ship: Vessel) {
  const w = ship.cols * W + 470, h = ship.rise + ship.decks * H + 120, s = Math.min(1.4, Math.sqrt(4_000_000 / (w * h)));
  c.canvas.width = Math.ceil(w * s); c.canvas.height = Math.ceil(h * s);
  c.scale(s, s); c.translate(235, ship.rise);
  c.lineJoin = c.lineCap = 'round';
  drawHull(c, ship); drawBays(c, ship);
}

export class Sea {
  private sky = layer();
  private hulls = [layer(), layer()];
  private ships: (Vessel | undefined)[] = [];
  private c: Brush;
  constructor(canvas: HTMLCanvasElement) { this.c = canvas.getContext('2d', { alpha: false })!; }
  resize(w: number, h: number) {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [this.c, this.sky]) {
      c.canvas.width = Math.round(w * ratio); c.canvas.height = Math.round(h * ratio);
      c.scale(ratio, ratio);
    }
    ocean(this.sky, w, h, false, .84);
  }
  draw(cam: Camera, v: View) {
    const { w, h, scale } = cam, c = this.c, time = v.quiet ? 0 : v.now;
    c.drawImage(this.sky.canvas, 0, 0, w, h);
    for (const side of sides) {
      const ship = v.vessels[side], id = SHIP[side], span = W * ship.cols + 470, height = ship.rise + ship.decks * H + 120;
      const p = cam.screen(side, { x: 0, y: 0 });
      if (p.x + (side ? 235 : span - 235) * scale < 0 || p.x - (side ? span - 235 : 235) * scale > w) continue;
      if (this.ships[side] !== ship) { bake(this.hulls[side], ship); this.ships[side] = ship; }
      c.save();
      c.translate(p.x, p.y);
      c.scale(side ? -scale : scale, scale);
      c.lineJoin = c.lineCap = 'round';
      c.drawImage(this.hulls[side].canvas, -235, -ship.rise, span, height);
      drawTools(c, ship, time, new Set(ship.rooms.filter(b => operator(v.c, id, b.id)).map(b => b.id)));
      drawFlags(c, ship, time);
      this.hazards(v, id, ship, time);
      for (const t of v.trails) if (t.ship === id) trail(c, t.points, t.color, time);
      const here = v.poses.filter(q => q.ship === id && q.action !== 'cross');
      for (const q of [...here.filter(q => q.action === 'down'), ...here.filter(q => q.action !== 'down' && !v.picked.has(q.id)), ...here.filter(q => v.picked.has(q.id))]) person(c, q, time, v);
      c.restore();
      if (cam.canOrder) this.rooms(cam, side, v);
    }
    effects(c, cam, v);
    if (!cam.canOrder) this.pips(cam, v);
  }
  private hazards(v: View, id: ShipId, ship: Vessel, time: number) {
    const c = this.c;
    for (const b of ship.rooms) {
      const r = v.c[id].rooms[b.id], x = b.col * W, y = (b.row - 1) * H;
      if (r.water > .01 && b.row) {
        const top = y + 187 - 171 * r.water;
        c.fillStyle = '#2f8fa6a6'; c.fillRect(x + 8, top, W - 16, y + 193 - top);
        c.strokeStyle = '#bdf3f0'; c.lineWidth = 4; c.beginPath();
        for (let i = 0; i <= 12; i++) c.lineTo(x + 8 + i * (W - 16) / 12, top + 4 * Math.sin(i * 1.7 + time * 3));
        c.stroke();
      }
      if (r.fire > .01) for (let i = 0; i < 2 + Math.ceil(r.fire * 4); i++) {
        const fx = x + 96 + (i * 137) % (W - 170), tall = 60 + 90 * r.fire + 16 * Math.sin(time * 9 + i * 2.1);
        for (const [k, color] of [[1.18, black], [1, '#fa6331'], [.62, '#ffbb45'], [.32, paper]] as const) {
          c.fillStyle = color; c.beginPath(); c.moveTo(fx - 30 * k, y + 193);
          c.quadraticCurveTo(fx - 40 * k, y + 193 - tall * k * .55, fx + 6 * k, y + 193 - tall * k);
          c.quadraticCurveTo(fx + 36 * k, y + 193 - tall * k * .5, fx + 30 * k, y + 193); c.fill();
        }
      }
    }
  }
  private rooms(cam: Camera, side: Side, v: View) {
    const c = this.c, id = SHIP[side], ship = v.vessels[side];
    c.save();
    const font = Math.min(16, Math.max(11, Math.round(cam.scale * W / 17)));
    c.font = `650 ${font}px system-ui`; c.textBaseline = 'middle';
    for (const b of ship.rooms) {
      const { left, top, width, height } = bounds(cam, side, b);
      if (width < 42 || height < 35) continue;
      const r = v.c[id].rooms[b.id], taken = v.c.boarding.capture[id][b.id].captured;
      const threat = side === 0 ? v.threats.find(t => t.room === b.id && live(t)) : undefined;
      const target = side === 1 && v.aimed.has(b.id), choosing = side === 1 && (v.aiming || v.boarding);
      if (target || choosing || threat) {
        c.strokeStyle = threat ? '#ff7a60' : target ? '#ffb84d' : '#ffdc9599'; c.lineWidth = target || threat ? 2.5 : 1;
        if (threat && !v.quiet && !v.c.paused) c.globalAlpha = .75 + .25 * Math.sin(v.now * 5.5);
        c.strokeRect(left + 1, top + 1, width - 2, height - 2); c.globalAlpha = 1;
      }
      const marks = [r.fire > .01 && 'Fire', r.breach > .01 ? 'Leak' : r.water > .15 && 'Flooded', taken && (side ? 'Yours' : 'Taken')].filter(Boolean) as string[];
      if (!v.labels && !choosing && !target && !threat && !marks.length && r.health > 99) continue;
      const name = spaceName(v.c[id], b.id), text = marks.length ? `${name} · ${marks[0]}` : name, short = marks[0] ?? name;
      const label = c.measureText(text).width + 19 <= width ? text : short, wide = c.measureText(label).width + 12;
      if (width < wide + 7) continue;
      const x = side ? left + 4 : left + width - wide - 4, hot = marks.length > 0 || !!threat, high = font + 7;
      c.fillStyle = hot ? '#5a1c1cf2' : target ? '#ffb84d' : '#061628ee';
      c.beginPath(); c.roundRect(x, top + 4, wide, high, 4); c.fill();
      c.fillStyle = target && !hot ? '#061628' : hot ? '#ffd9c8' : '#fff1ce';
      c.fillText(label, x + 6, top + 4.5 + high / 2);
      const bar = (share: number, color: string, line: number) => {
        c.fillStyle = '#061628ee'; c.fillRect(x, top + high + 6 + line * 6, wide, 5);
        c.fillStyle = color; c.fillRect(x + 1, top + high + 7 + line * 6, (wide - 2) * Math.max(0, Math.min(1, share)), 3);
      };
      let line = 0;
      if (r.health < 99) bar(r.health / 100, r.health < 50 ? '#ff7a60' : '#79e4cf', line++);
      const gun = v.c[id].guns?.find(g => g.space === b.id);
      if (gun && side === 0) bar(gun.charge, '#ffbd58', line++);
    }
    c.restore();
  }
  /** From Sea a room is too small to label. Trouble still shows as a ringed dot in the right place. */
  private pips(cam: Camera, v: View) {
    const c = this.c;
    c.save();
    for (const side of sides) for (const b of v.vessels[side].rooms) {
      const id = SHIP[side], r = v.c[id].rooms[b.id], threat = side === 0 && v.threats.some(t => t.room === b.id && live(t));
      const color = threat ? '#ff5f45' : r.fire > .01 ? '#ff9b3d' : r.breach > .01 || r.water > .4 ? '#6fd9ee' : side === 1 && v.aimed.has(b.id) ? '#ffd27a' : '';
      if (!color) continue;
      const p = cam.screen(side, { x: (b.col + .5) * W, y: (b.row - .5) * H });
      c.beginPath(); c.arc(p.x, p.y, threat ? 7 : 5, 0, 2 * Math.PI); c.lineWidth = 2.5;
      c.strokeStyle = black; c.stroke(); c.lineWidth = 1.5; c.strokeStyle = color; c.stroke();
      if (threat) { c.fillStyle = color; c.beginPath(); c.arc(p.x, p.y, 3, 0, 2 * Math.PI); c.fill(); }
    }
    c.restore();
  }
}

export function person(c: Brush, q: Pose, time: number, v: Pick<View, 'picked' | 'quiet'>, scale = .89) {
  const foe = q.faction === 'enemy', index = Number(q.id.split('-').at(-1)) || 0, look = foe ? { id: q.id, kind: index % 7, color: '#ff9075' } : lookOf(q);
  const step = v.quiet ? 'idle' : q.action === 'climb' ? 'climb' : q.action === 'walk' || q.action === 'cross' ? 'walk' : 'idle';
  const clock = step === 'idle' ? time * (q.action === 'work' || q.action === 'fight' ? 2.6 : 1) : time * (step === 'climb' ? 1.95 : 1.48);
  const swing = v.quiet ? 0 : q.action === 'fight' ? 26 * Math.max(0, Math.sin(time * 7 + index)) : q.action === 'work' ? 6 * Math.sin(time * 4 + index) : 0;
  c.save();
  c.translate(q.x + swing * q.facing, q.y);
  if (q.action === 'down') { c.translate(0, -16); c.rotate(-Math.PI / 2 * q.facing); c.globalAlpha = .72; }
  if (v.picked.has(q.id)) {
    for (const [color, width] of [[black, 12], [look.color, 7]] as const) {
      c.beginPath(); c.ellipse(0, 0, 54, 10, 0, 0, 2 * Math.PI); c.strokeStyle = color; c.lineWidth = width; c.stroke();
    }
    c.beginPath(); c.moveTo(-20, -189); c.lineTo(20, -189); c.lineTo(0, -168); c.closePath();
    c.fillStyle = paper; c.fill(); c.strokeStyle = black; c.lineWidth = 5; c.stroke();
  }
  if (foe) hand(c, 0, 0, scale * q.facing, clock, look.kind, true, step);
  else figure(c, look, 0, 0, scale * q.facing, clock, step);
  c.restore();
}

function trail(c: Brush, points: { x: number; y: number }[], color: string, time: number) {
  if (points.length < 2) return;
  c.save();
  c.beginPath();
  for (const p of points) c.lineTo(p.x, p.y);
  c.strokeStyle = black; c.lineWidth = 13; c.stroke();
  c.setLineDash([14, 17]); c.lineDashOffset = -time * 44; c.strokeStyle = color; c.lineWidth = 7; c.stroke(); c.setLineDash([]);
  const goal = points.at(-1)!;
  c.beginPath(); c.arc(goal.x, goal.y, 15, 0, 2 * Math.PI); c.fillStyle = black; c.fill(); c.lineWidth = 6; c.stroke();
  c.restore();
}
