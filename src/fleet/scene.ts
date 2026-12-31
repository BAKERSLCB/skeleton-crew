import { live } from './alerts';
import { CARGO, chestRoom } from '../cargo-raid';
import { drawChest } from './raid-art';
import type { ShipId } from '../boarding';
import type { Combat } from '../combat';
import { helmsman, orderOf, thrustOf } from '../helm';
import { ocean } from '../decks/tide';
import { black, paper } from '../decks/palette';
import { drawBehind, drawFront } from '../explore/bay-live';
import { drawBays } from '../explore/bays';
import { drawFlags, drawHull, drawSwell } from '../explore/hull';
import { lookKey, type Look } from '../explore/look';
import { drawOars } from '../explore/oars';
import { H, W, type Bay, type Kind, type Vessel } from '../explore/ships';
import type { Camera, Point, Side } from '../horizon/camera';
import { bounds, sides } from '../horizon/scene';
import type { Threat } from '../threats';
import { effects, type Shows } from './effects';
import { person } from './figures';
import type { Pose } from './people';
import { roomStates } from './room-state';
import { shipLook } from './ship-look';
import { oarReport } from '../oars';
import { kindAt, spaceName } from '../plans';
import { station } from '../explore/crew';
import { labelOf } from './roster';
import { stationWatch } from './watch';

type Brush = CanvasRenderingContext2D;
export const SHIP: Record<Side, ShipId> = { 0: 'player', 1: 'enemy' };
const layer = () => document.createElement('canvas').getContext('2d')!;

export interface View {
  c: Combat; vessels: [Vessel, Vessel]; poses: Pose[]; now: number;
  moving: ReadonlySet<ShipId>;
  picked: ReadonlySet<string>; trails: { points: { x: number; y: number }[]; ship: ShipId; color: string }[];
  aiming: boolean; aimed: ReadonlySet<number>; boarding: boolean; landings: ReadonlySet<number>;
  labels: boolean; quiet: boolean; threats: Threat[]; shows: Shows;
  /** Real seconds since the battle ended. The loser goes down behind the waves. */
  ending: number;
}

// One static texture per visible hull, at most 4 megapixels each.
function bakeHull(c: Brush, ship: Vessel, look: Look) {
  const w = ship.cols * W + 470, h = ship.rise + ship.decks * H + 120, s = Math.min(1.4, Math.sqrt(4_000_000 / (w * h)));
  c.canvas.width = Math.ceil(w * s); c.canvas.height = Math.ceil(h * s);
  c.scale(s, s); c.translate(235, ship.rise);
  c.lineJoin = c.lineCap = 'round';
  drawHull(c, ship, look);
}
const bakeBays = (c: Brush, ship: Vessel, look: Look) => drawBays(c, ship, { live: true, landmarks: true, look });

/** Seconds for a beaten ship to go under. */
export const SINKING = 5;
/** How far under a ship is, 0 to 1. Only the beaten one goes down; with reduced motion she is gone at once. */
export const sinking = (result: Combat['result'], side: Side, ending: number, quiet: boolean) =>
  result !== (side ? 'win' : 'lose') ? 0 : quiet ? 1 : Math.min(1, ending / SINKING);
/** Air and spray where the hull goes through the surface. */
function foam(c: Brush, ship: Vessel, t: number) {
  const { cols, decks } = ship;
  for (let i = 0; i < cols * 5; i++) {
    const x = (i * 97 % 100) / 100 * cols * W, k = (t * .9 + i * .37) % 1, r = 10 + 26 * k;
    c.globalAlpha = (1 - k) * .9; c.beginPath(); c.arc(x, decks * H + 74 - 60 * k, r, 0, 2 * Math.PI);
    c.fillStyle = i % 3 ? paper : '#8fd9d4'; c.fill(); c.lineWidth = 5; c.strokeStyle = black; c.stroke();
  }
  c.globalAlpha = 1;
}

export class Sea {
  private moveLabels: { x: number; y: number; width: number; height: number }[] = [];
  /** Give a printed destination priority over a nearby hat. Open floor works as well. */
  onMoveLabel(p: Point) {
    return this.moveLabels.some(r => p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height);
  }
  private sky = layer();
  private hulls = [layer(), layer()];
  private spare = layer();
  /** The second half of a repaint is still to come, so draw again even in a pause. */
  get unfinished() { return !!(this.next[0] || this.next[1]); }
  private hull: (Vessel | undefined)[] = [];
  private next: ({ key: string } | null)[] = [null, null];
  private baked: string[] = [];
  private far = [0, 1].map(() => ({ c: layer(), ship: undefined as Vessel | undefined, scale: 0, at: 0 }));
  private c: Brush;
  constructor(canvas: HTMLCanvasElement) { this.c = canvas.getContext('2d', { alpha: false })!; }
  /** A new ship is painted at once. New canvas on the same ship is painted out of sight, half in each of two frames, so a torn sail costs no stutter. */
  private bake(side: Side, ship: Vessel, look: Look, key: string) {
    if (this.baked[side] === key) { this.next[side] = null; return; }
    const next = this.next[side];
    if (this.hull[side] === ship && next?.key !== key) {
      // One ship at a time: the other takes her turn once the spare is free.
      if (!this.next[side ? 0 : 1]) { bakeHull(this.spare, ship, look); this.next[side] = { key }; }
      return;
    }
    if (this.hull[side] === ship) { bakeBays(this.spare, ship, look); [this.hulls[side], this.spare] = [this.spare, this.hulls[side]]; }
    else { bakeHull(this.hulls[side], ship, look); bakeBays(this.hulls[side], ship, look); this.hull[side] = ship; }
    this.baked[side] = key; this.next[side] = null;
  }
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
    this.moveLabels.length = 0;
    c.drawImage(this.sky.canvas, 0, 0, w, h);
    for (const side of sides) {
      const ship = v.vessels[side], id = SHIP[side], span = W * ship.cols + 470, height = ship.rise + ship.decks * H + 120;
      // Out of view as well, or one ship would keep the spare from the other.
      const look = shipLook(v.c, id, ship), key = lookKey(ship, look);
      this.bake(side, ship, look, key);
      const p = cam.screen(side, { x: 0, y: 0 });
      if (p.x + (side ? 235 : span - 235) * scale < 0 || p.x - (side ? span - 235 : 235) * scale > w) continue;
      c.save();
      c.translate(p.x, p.y);
      c.scale(side ? -scale : scale, scale);
      c.lineJoin = c.lineCap = 'round';
      // A raid can end with two intact ships, or fail because the prize ship was sunk.
      const sunk = v.c[id].hull <= 0 ? sinking(side ? 'win' : 'lose', side, v.ending, v.quiet) : 0;
      if (sunk) {
        // Everything of hers is cut at the waterline, then the ship slides under it, stern first.
        const line = ship.decks * H + 82;
        c.save(); c.beginPath(); c.rect(-W * 3, -ship.rise * 2, span + W * 6, ship.rise * 2 + line); c.clip();
        c.translate(span / 2 - 235, line); c.rotate(-.16 * Math.min(1, sunk * 2.5)); c.translate(235 - span / 2, sunk * sunk * (height + 200) - line);
      }
      c.drawImage(this.hulls[side].canvas, -235, -ship.rise, span, height);
      const states = roomStates(v.c, id, (ship, gun) => v.shows.recoil(ship, gun, v.now));
      const inView = ship.rooms.filter(b => { const { left, top, width, height } = bounds(cam, side, b); return left < w && left + width > 0 && top < h && top + height > 0; });
      const machinery = (c: Brush, rooms: Bay[]) => { for (const b of rooms) drawBehind(c, ship, b, states[b.id], time, v.quiet, { landmarks: true, look, hands: true }); };
      if (cam.canOrder) machinery(c, inView);
      else c.drawImage(this.distant(side, ship, scale, v, c => machinery(c, ship.rooms)), -235, -ship.rise, span, height);
      drawFlags(c, ship, time);
      const rowing = new Set(oarReport(v.c, id)?.banks.filter(b => b.pulling).map(b => b.bay));
      const stroke = (bay: number) => rowing.has(bay) && !v.quiet ? time * .4 % 1 : 'still';
      drawOars(c, ship, look, stroke);
      for (const t of v.trails) if (t.ship === id) trail(c, t.points, t.color, time);
      const here = v.poses.filter(q => q.ship === id && q.action !== 'cross');
      const chest = v.c.raid?.chest;
      const depth = (p: Pose) => p.action === 'down' ? 0 : chest?.state === 'carried' && chest.by === p.id ? 3 : v.picked.has(p.id) ? 2 : 1;
      for (const q of here.sort((a, b) => depth(a) - depth(b))) {
        person(c, q, time, v, undefined, kindAt(v.c[id], q.room) as Kind, stroke(q.room));
      }
      for (const b of inView) drawFront(c, ship, b, states[b.id], time, v.quiet);
      if (sunk) { c.restore(); if (sunk < 1) foam(c, ship, v.quiet ? 0 : v.ending); drawSwell(c, ship, time); }
      c.restore();
      if (cam.canOrder && !sunk) {
        this.rooms(cam, side, v);
        if (v.picked.size === 1) {
          const q = here.find(q => v.picked.has(q.id));
          if (q) this.selected(cam, side, q, v);
        }
      }
    }
    // The battle clock stops at the end, so whatever was in the air would hang there.
    if (v.c.result) return;
    if (cam.whole) for (const side of sides) heading(c, cam, side, v);
    effects(c, cam, v);
    if (!cam.canOrder) this.pips(cam, v);
    if (v.c.raid) this.prize(cam, v);
  }
  /** Paint even without room labels. The chest has no hitbox of its own, the whole room takes the order. */
  private prize(cam: Camera, v: View) {
    const c = this.c, chest = v.c.raid!.chest;
    if (chest.state === 'home') return;
    if (chest.state === 'carried') {
      // During the crossing the marker travels with the line in effects.ts.
      const q = v.poses.find(q => q.id === chest.by);
      if (!q || q.action === 'cross') return;
      const { x, y } = cam.screen(q.ship === 'enemy' ? 1 : 0, q);
      const width = Math.min(33, Math.max(22, cam.scale * 110));
      const label = cam.canOrder && v.picked.size === 1 && v.picked.has(q.id);
      drawChest(c, x + (label ? 36 : 0), y - cam.scale * 158 - 8, width);
      return;
    }
    const room = chestRoom(v.c), b = v.vessels[1].rooms[room];
    const { left, top, width, height } = bounds(cam, 1, b);
    if (width < 16 || height < 9) return;
    const near = cam.canOrder && width >= 44 && height >= 44;
    // Once a party walks in, keep the marker clear of the fight and the movement label.
    const busy = near && !v.boarding && v.poses.some(q => q.faction === 'player' && q.ship === 'enemy' && q.room === room && q.action !== 'cross');
    const size = busy ? Math.min(40, height * .42) : near ? Math.min(52, height * .58) : 23;
    const x = busy ? left + width - size / 2 - 6 : left + width / 2;
    const y = top + height * (busy ? .47 : near ? .68 : .5);
    c.save();
    c.beginPath(); c.roundRect(left + 2, top + 2, width - 4, height - 4, 3);
    c.strokeStyle = '#241628'; c.lineWidth = near ? 5 : 3; c.stroke();
    c.strokeStyle = '#ffce5a'; c.lineWidth = near ? 3 : 1.75; c.stroke();
    if (v.boarding) { c.fillStyle = '#ffbb3d33'; c.fill(); }
    drawChest(c, x, y, size);
    if (chest.state === 'opening') {
      const w = Math.max(24, size), bottom = busy ? y + size * .4 + 5 : top + height - 5;
      c.fillStyle = black; c.fillRect(x - w / 2 - 2, bottom - 3, w + 4, 8);
      c.fillStyle = '#ffcf5a'; c.fillRect(x - w / 2, bottom - 1, w * chest.progress / CARGO.seconds, 4);
    }
    c.restore();
  }
  /**
   * From Sea every room of both ships is in view and an inch wide. Their machinery is drawn small, ten times a second
   * and one ship at a time, which keeps the sea, the shots and the crew smooth. A paused battle always shows the latest order.
   */
  private distant(side: Side, ship: Vessel, scale: number, v: View, paint: (c: Brush) => void) {
    const far = this.far[side], c = far.c, s = scale * Math.min(2, window.devicePixelRatio || 1), now = performance.now();
    const fits = far.ship === ship && Math.abs(far.scale / s - 1) < .12;
    if (fits && !v.c.paused && (now - far.at < 100 || now - this.far[side ? 0 : 1].at < 25)) return c.canvas;
    if (fits) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, c.canvas.width, c.canvas.height); }
    else { c.canvas.width = Math.ceil((ship.cols * W + 470) * s); c.canvas.height = Math.ceil((ship.rise + ship.decks * H + 120) * s); far.ship = ship; far.scale = s; }
    far.at = now;
    c.setTransform(c.canvas.width / (ship.cols * W + 470), 0, 0, c.canvas.height / (ship.rise + ship.decks * H + 120), 0, 0);
    c.translate(235, ship.rise); c.lineJoin = c.lineCap = 'round';
    paint(c);
    return c.canvas;
  }
  private selected(cam: Camera, side: Side, q: Pose, v: View) {
    const c = this.c, foot = cam.screen(side, q), { x, y } = foot;
    if (x < 0 || x > cam.w || y < 0 || y > cam.h + cam.scale * 120) return;
    const person = v.c.player.crew.find(p => p.id === q.id)!;
    const text = labelOf(v.c, person), top = Math.max(2, y - cam.scale * (q.action === 'down' ? 68 : 170) - 20);
    c.save();
    c.font = '750 12px system-ui'; c.textBaseline = 'middle';
    const width = c.measureText(text).width + 14, left = Math.min(cam.w - width - 2, Math.max(2, x - width / 2));
    c.beginPath(); c.roundRect(left, top, width, 18, 5);
    c.strokeStyle = black; c.lineWidth = 3; c.stroke(); c.fillStyle = '#79e4cf'; c.fill();
    c.fillStyle = black; c.fillText(text, left + 7, top + 9);
    c.restore();
  }
  private rooms(cam: Camera, side: Side, v: View) {
    const c = this.c, id = SHIP[side], ship = v.vessels[side];
    const move = v.moving.has(id);
    const goals = new Set(v.c.player.crew.filter(p => move && p.shipId === id && p.travel > 0 && v.picked.has(p.id)).map(p => p.destination));
    c.save();
    const font = Math.min(16, Math.max(11, Math.round(cam.scale * W / 17)));
    c.font = `650 ${font}px system-ui`; c.textBaseline = 'middle';
    for (const b of ship.rooms) {
      const { left, top, width, height } = bounds(cam, side, b);
      if (width < 44 || height < 44) continue;
      const r = v.c[id].rooms[b.id], taken = v.c.boarding.capture[id][b.id].captured;
      const threat = side === 0 ? v.threats.find(t => t.room === b.id && live(t)) : undefined;
      const target = side === 1 && v.aimed.has(b.id), choosing = side === 1 && (v.aiming || v.boarding);
      const landing = side === 1 && v.landings.has(b.id);
      const goal = goals.has(b.id);
      if (target || choosing || threat || goal || landing) {
        const active = threat || goal || landing && !v.aiming || target && !v.boarding;
        c.strokeStyle = threat ? '#ff7a60' : goal || landing && !v.aiming ? '#79e4cf' :
          target && !v.boarding ? '#ffb84d' : v.boarding ? '#79e4cfbb' : '#ffd78cbb';
        c.lineWidth = active ? 2.5 : 1.25;
        if (threat && !v.quiet && !v.c.paused) c.globalAlpha = .75 + .25 * Math.sin(v.now * 5.5);
        c.strokeRect(left + 1.5, top + 1.5, width - 3, height - 3); c.globalAlpha = 1;
        if (choosing) {
          c.fillStyle = v.boarding ? '#06333644' : '#351c0344';
          c.fillRect(left + 3, top + 3, width - 6, height - 6);
        }
        if (target) marker(c, left + width - 16, top + height - 15, 'gun');
        if (landing) marker(c, left + 16, top + height - 15, 'flag');
      }
      const marks = [r.fire > .01 && 'Fire', r.breach > .01 ? 'Leak' : r.water > .15 && 'Flooded', taken && (side ? 'Yours' : 'Taken')].filter(Boolean) as string[];
      if (!v.labels && !move && !choosing && !target && !landing && !threat && !marks.length && r.health > 99) continue;
      const watch = !move && side === 0 && v.labels ? stationWatch(v.c, b.id) : null;
      const name = (move ? '→ ' : '') + spaceName(v.c[id], b.id), state = marks[0] ?? watch?.text;
      const text = state ? `${name} · ${state}` : name, short = move ? name : marks[0] ?? name;
      const label = c.measureText(text).width + 19 <= width ? text : choosing ? name : short;
      const wide = Math.min(width - 8, c.measureText(label).width + 12);
      if (wide < 42 && c.measureText(label).width > wide) continue;
      const onLeft = !!side !== (station(b)[0] > W / 2);
      const x = onLeft ? left + 4 : left + width - wide - 4, hot = marks.length > 0 || !!threat, high = font + 7;
      if (move) this.moveLabels.push({ x: x - 3, y: top, width: wide + 6, height: Math.min(height, high + 9) });
      const green = goal || landing && !v.aiming, amber = target && !v.boarding;
      c.fillStyle = hot ? '#5a1c1cf2' : green ? '#79e4cf' : amber ? '#ffb84d' : '#061628ee';
      c.beginPath(); c.roundRect(x, top + 4, wide, high, 4); c.fill();
      c.fillStyle = hot ? '#ffd9c8' : amber || green ? '#061628' : move || choosing && v.boarding ? '#79e4cf' : watch && !watch.staffed ? '#ffbd58' : '#fff1ce';
      c.fillText(label, x + 6, top + 4.5 + high / 2, wide - 12);
      const bar = (share: number, color: string, line: number) => {
        c.fillStyle = '#061628ee'; c.fillRect(x, top + high + 6 + line * 6, wide, 5);
        c.fillStyle = color; c.fillRect(x + 1, top + high + 7 + line * 6, (wide - 2) * Math.max(0, Math.min(1, share)), 3);
      };
      let line = 0;
      if (r.health < 99) bar(r.health / 100, r.health < 50 ? '#ff7a60' : '#79e4cf', line++);
      const gun = v.c[id].guns?.find(g => g.space === b.id) ?? v.c[id].harpoons?.find(h => h.space === b.id);
      if (gun && side === 0) bar(gun.charge, '#ffbd58', line++);
    }
    c.restore();
  }
  /** From Sea a room is too small to label. Trouble still shows as a ringed dot in the right place. */
  private pips(cam: Camera, v: View) {
    const c = this.c;
    c.save();
    for (const side of sides) for (const b of v.vessels[side].rooms) {
      const id = SHIP[side], r = v.c[id].rooms[b.id], threat = side === 0 && v.threats.find(t => t.room === b.id && live(t));
      const color = threat ? '#ff5f45' : r.fire > .01 ? '#ff9b3d' : r.breach > .01 || r.water > .4 ? '#6fd9ee' : '';
      const p = cam.screen(side, { x: (b.col + .5) * W, y: (b.row - .5) * H });
      if (side === 1 && v.aimed.has(b.id)) marker(c, p.x + (color || v.landings.has(b.id) ? 9 : 0), p.y, 'gun', .68);
      if (side === 1 && v.landings.has(b.id)) marker(c, p.x - (color || v.aimed.has(b.id) ? 9 : 0), p.y, 'flag', .68);
      if (!color) continue;
      if (threat && threat.kind === 'aimed') {
        c.beginPath(); c.moveTo(p.x, p.y - 10); c.lineTo(p.x + 9, p.y + 7); c.lineTo(p.x - 9, p.y + 7); c.closePath();
        c.strokeStyle = black; c.lineWidth = 3; c.stroke(); c.fillStyle = '#ff9075'; c.fill();
        c.fillStyle = black; c.font = '900 13px system-ui'; c.textAlign = 'center'; c.fillText('!', p.x, p.y + 6);
        continue;
      }
      c.beginPath(); c.arc(p.x, p.y, threat ? 7 : 5, 0, 2 * Math.PI); c.lineWidth = 2.5;
      c.strokeStyle = black; c.stroke(); c.lineWidth = 1.5; c.strokeStyle = color; c.stroke();
      if (threat) { c.fillStyle = color; c.beginPath(); c.arc(p.x, p.y, 3, 0, 2 * Math.PI); c.fill(); }
    }
    c.restore();
  }
}

/** A flag and a sight remain distinct with sound, motion, colour or room labels turned off. */
function marker(c: Brush, x: number, y: number, kind: 'gun' | 'flag', scale = 1) {
  c.save(); c.translate(x, y); c.scale(scale, scale);
  c.fillStyle = black; c.beginPath(); c.arc(0, 0, 13, 0, Math.PI * 2); c.fill();
  c.lineWidth = 2; c.lineCap = 'round';
  if (kind === 'gun') {
    c.strokeStyle = '#ffbd58'; c.fillStyle = '#ffbd58';
    c.beginPath(); c.arc(0, 0, 7.5, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(0, 0, 2, 0, Math.PI * 2); c.fill();
    for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(5, 0); c.lineTo(11, 0); c.stroke(); c.rotate(Math.PI / 2); }
  } else {
    c.strokeStyle = '#79e4cf'; c.fillStyle = '#79e4cf';
    c.beginPath(); c.moveTo(-5, 8); c.lineTo(-5, -8); c.stroke();
    c.beginPath(); c.moveTo(-5, -8); c.lineTo(8, -3); c.lineTo(-5, 2); c.fill();
  }
  c.restore();
}

/** Chevrons on the water at her bow: which way a ship is being sailed, and one to three for how hard. None while she holds range or drifts. */
function heading(c: Brush, cam: Camera, side: Side, v: View) {
  const id = SHIP[side], order = orderOf(v.c, id), thrust = thrustOf(v.c, id), { cols, decks } = v.vessels[side];
  if ((order !== 'close' && order !== 'disengage') || !helmsman(v.c, id) || thrust <= 0 || v.c.helm!.gap * cam.scale < 56) return;
  const at = cam.screen(side, { x: cols * W + 275, y: decks * H - 60 }), ahead = side ? -1 : 1, way = order === 'close' ? ahead : -ahead;
  const count = thrust > 34 ? 3 : thrust > 18 ? 2 : 1, beat = v.quiet || v.c.paused ? 0 : v.now * 1.6 % 1;
  c.save(); c.lineJoin = c.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const x = at.x + ahead * (8 + (way === ahead ? i : count - 1 - i) * 10), lit = v.quiet ? 1 : .55 + .45 * Math.max(0, Math.cos((beat - i / 3) * 2 * Math.PI));
    c.beginPath(); c.moveTo(x - way * 4, at.y - 8); c.lineTo(x + way * 4, at.y); c.lineTo(x - way * 4, at.y + 8);
    c.globalAlpha = 1; c.strokeStyle = black; c.lineWidth = 8; c.stroke();
    c.globalAlpha = lit; c.strokeStyle = side ? '#ff9075' : '#79e4cf'; c.lineWidth = 4; c.stroke();
  }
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
