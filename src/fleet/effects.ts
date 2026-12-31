/** Shots, blasts, lines and numbers, drawn in the shared world and aged on the battle clock, so a pause freezes them. */
import { BOARDING, type ShipId } from '../boarding';
import type { Combat } from '../combat';
import { CueReader } from '../cues';
import { bayAnchors, boardingRail } from '../explore/anchors';
import { H, W, type Vessel } from '../explore/ships';
import type { Camera, Point, Side } from '../horizon/camera';
import { popupMotion, progress, VfxState, type Popup } from '../vfx';
import type { Pose } from './people';
import type { View } from './scene';
import { person } from './figures';
import { drawChest } from './raid-art';

type Brush = CanvasRenderingContext2D;
const ink = '#0b1423', gold = '#ffbb45', paper = '#fff4c9';
const SIDE: Record<ShipId, Side> = { player: 0, enemy: 1 };
const other = (side: Side): Side => side === 0 ? 1 : 0;
interface Flight { side: Side; gun: number; room: number; at: number; flight: number; chain?: boolean }

/** Everything short-lived. It reads each cue once, whichever ship the camera is on. */
export class Shows {
  flights: Flight[] = [];
  vfx = new VfxState();
  private reader = new CueReader();
  private fired = new Map<string, number>();
  /** Seconds since a gun went off, for the way it jumps back. */
  recoil(ship: ShipId, gun: number, now: number) { const at = this.fired.get(ship + gun); return at === undefined || now < at || now - at > 1 ? null : now - at; }
  update(c: Combat) {
    for (const cue of this.reader.read(c)) if (cue.kind === 'cannon') {
      const shot = c.shots?.find(s => s.side === cue.ship && s.gun === cue.gun);
      if (cue.gun !== undefined) this.fired.set(cue.ship + cue.gun, cue.at);
      this.flights.push({ side: SIDE[cue.ship], gun: cue.gun ?? 0, room: cue.room, at: cue.at, flight: shot?.flight ?? .9, chain: shot?.chain });
    }
    this.flights = this.flights.filter(f => c.elapsed - f.at < f.flight + .2);
    this.vfx.update(c);
  }
  /** After a checkpoint the log starts empty; put back the shots already in the air. */
  resume(c: Combat) {
    this.flights = (c.shots ?? []).map(s => ({ side: SIDE[s.side], gun: s.gun, room: s.room, at: c.elapsed - (s.flight - s.left), flight: s.flight, chain: s.chain }));
  }
}

function dot(c: Brush, p: Point, radius: number, color: string) { c.fillStyle = color; c.beginPath(); c.arc(p.x, p.y, radius, 0, 2 * Math.PI); c.fill(); }
function blast(c: Brush, p: Point, t: number, size: number, quiet: boolean) {
  c.save(); c.translate(p.x, p.y); c.globalAlpha = 1 - t;
  if (quiet) { dot(c, { x: 0, y: 0 }, size * .45, gold); c.restore(); return; }
  for (let i = 0; i < 9; i++) {
    const angle = i * 2.4, r = size * (.2 + t * (1 + .35 * Math.cos(i)));
    dot(c, { x: r * Math.cos(angle), y: r * Math.sin(angle) - t * size * .65 }, size * (.15 + t * .23), i % 2 ? '#e3d4c1bc' : '#404159cd');
  }
  for (const color of ['#fa6331', gold, paper]) {
    c.beginPath();
    for (let i = 0; i < 20; i++) { const r = size * (1.07 - t) * (i % 2 ? .38 : 1.22 + .27 * Math.sin(i)); c.lineTo(Math.cos(i * Math.PI / 10) * r, Math.sin(i * Math.PI / 10) * r); }
    c.fillStyle = color; c.fill(); c.scale(.64, .64);
  }
  c.restore();
}
/** The ward is a pane of light in front of the struck room. It holds as a ring and breaks as shards. */
function ward(c: Brush, p: Point, t: number, size: number, broken: boolean, quiet: boolean) {
  c.save(); c.translate(p.x, p.y); c.globalAlpha = 1 - t * t;
  c.strokeStyle = '#9ff6e4'; c.lineWidth = Math.max(2, size * .09);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3, far = broken && !quiet ? size * t * .7 : 0, r = size * (quiet ? 1 : .8 + .3 * t);
    c.beginPath(); c.moveTo(Math.cos(a) * r + Math.cos(a + .5) * far, Math.sin(a) * r + Math.sin(a + .5) * far);
    c.lineTo(Math.cos(a + (broken ? .75 : 1.05)) * r + Math.cos(a + .5) * far, Math.sin(a + (broken ? .75 : 1.05)) * r + Math.sin(a + .5) * far); c.stroke();
  }
  c.restore();
}
const TONES = { damage: '#ff9075', ward: '#9ff6e4', danger: '#ff9075', good: '#79e4cf', info: '#fff1ce' } as const;

/** A landing can already be a line above its room by the time the first blow lands.
 * Leave space above the newest event using the actual position of the text below. */
export function popupRows(popups: readonly Popup[], now: number, quiet: boolean, type: number) {
  const above = new Map<string, number>(), rows = [];
  for (let i = popups.length - 1; i >= 0; i--) {
    const p = popups[i];
    if (now < p.born) continue;
    const key = p.ship + p.room, motion = popupMotion(p, now, quiet);
    const dy = Math.min(motion.dy, above.get(key) ?? Infinity);
    above.set(key, dy - type - 6);
    rows.push({ p, dy, alpha: motion.alpha });
  }
  return rows;
}

export function effects(c: Brush, cam: Camera, v: View) {
  const z = cam.scale, { c: battle, vessels, shows, now, quiet } = v;
  const spot = (side: Side, id: number, offset = .5) => { const b = vessels[side].rooms[id]; return cam.screen(side, { x: (b.col + offset) * W, y: (b.row - .5) * H }); };
  const muzzle = (side: Side, id: number) => { const at = bayAnchors(vessels[side], vessels[side].rooms[id]).muzzle; return at ? cam.screen(side, at) : spot(side, id, .84); };
  c.save(); c.lineJoin = c.lineCap = 'round';
  irons(c, cam, v); lines(c, cam, v);
  for (const f of shows.flights) {
    const age = now - f.at; if (age < 0) continue;
    const t = age / f.flight, a = muzzle(f.side, f.gun), b = spot(other(f.side), f.room), reach = Math.abs(b.x - a.x) / z;
    const point = (k: number) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k - z * Math.sin(Math.PI * k) * (230 + reach * .05) });
    if (age < .35) blast(c, a, age / .35, Math.max(18, 100 * z), quiet);
    if (t >= 1) continue;
    const size = Math.max(4.4, z * 25);
    if (!quiet) for (let i = 10; i > 0; i--) if (t - i * .01 >= 0) dot(c, point(t - i * .01), size * (1 - i / 11), f.side ? '#ff7752' : gold);
    const p = point(t), ball = (p: Point, size: number) => { dot(c, p, size + 1.5, paper); dot(c, p, size, ink); dot(c, { x: p.x - size * .28, y: p.y - size * .36 }, size * .28, gold); };
    if (!f.chain) { ball(p, size); continue; }
    // Two half balls on a chain, tumbling end over end.
    const turn = quiet ? .5 : age * 11, arm = size * 1.7, end = { x: Math.cos(turn) * arm, y: Math.sin(turn) * arm };
    c.beginPath(); c.moveTo(p.x - end.x, p.y - end.y); c.lineTo(p.x + end.x, p.y + end.y);
    c.lineWidth = size * .9; c.strokeStyle = ink; c.stroke(); c.setLineDash([size * .55, size * .5]); c.lineWidth = size * .4; c.strokeStyle = paper; c.stroke(); c.setLineDash([]);
    ball({ x: p.x - end.x, y: p.y - end.y }, size * .72); ball({ x: p.x + end.x, y: p.y + end.y }, size * .72);
  }
  for (const b of shows.vfx.bursts) {
    const t = progress(b.born, b.life, now), p = spot(SIDE[b.ship], b.room), size = Math.max(23, 118 * z);
    if (now < b.born || b.kind === 'muzzle') continue;
    if (b.kind === 'splinter') blast(c, p, t, size, quiet);
    else if (b.kind === 'shimmer' || b.kind === 'shatter') ward(c, p, t, size, b.kind === 'shatter', quiet);
    else { c.save(); c.globalAlpha = 1 - t; c.strokeStyle = b.kind === 'spark' ? paper : gold; c.lineWidth = Math.max(2, 9 * z); for (let i = 0; i < 6; i++) { const r = size * (.25 + .5 * (quiet ? .6 : t)); c.beginPath(); c.moveTo(p.x + Math.cos(i * 1.05) * r * .5, p.y + Math.sin(i * 1.05) * r * .5); c.lineTo(p.x + Math.cos(i * 1.05) * r, p.y + Math.sin(i * 1.05) * r); c.stroke(); } c.restore(); }
  }
  const type = Math.round(Math.max(12, Math.min(19, 44 * z)));
  c.font = `800 ${type}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const { p, dy, alpha } of popupRows(shows.vfx.popups, now, quiet, type)) {
    const at = spot(SIDE[p.ship], p.room);
    c.globalAlpha = alpha; c.lineWidth = 4; c.strokeStyle = ink; c.strokeText(p.text, at.x, at.y + dy); c.fillStyle = TONES[p.tone]; c.fillText(p.text, at.x, at.y + dy);
  }
  c.restore();
  void battle;
}

const railOf = (cam: Camera, vessels: [Vessel, Vessel], side: Side) => cam.screen(side, boardingRail(vessels[side]).rail);
/** A rope from `a` to `b`: how far it sags, and the part of it between `from` and `to`. */
function rope(c: Brush, a: Point, b: Point, sag: number, from: number, to: number, width: number, color: string) {
  const at = (k: number) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k + sag * Math.sin(k * Math.PI) });
  c.beginPath();
  for (let i = 0; i <= 24; i++) { const q = at(from + i * (to - from) / 24); c.lineTo(q.x, q.y); }
  c.lineWidth = Math.max(4, width * 1.8); c.strokeStyle = ink; c.stroke(); c.lineWidth = Math.max(2, width); c.strokeStyle = color; c.stroke();
  return at;
}
function barb(c: Brush, at: Point, angle: number, size: number, shaft = 0) {
  c.save(); c.translate(at.x, at.y); c.rotate(angle); c.scale(size, size); c.strokeStyle = ink;
  if (shaft) { c.beginPath(); c.moveTo(-shaft, 0); c.lineTo(-20, 0); c.lineWidth = 24; c.stroke(); c.lineWidth = 12; c.strokeStyle = '#a8c0cf'; c.stroke(); c.strokeStyle = ink; }
  c.beginPath(); c.moveTo(48, 0); c.lineTo(-34, -25); c.lineTo(-21, 0); c.lineTo(-34, 25); c.closePath();
  c.fillStyle = paper; c.lineWidth = 6; c.stroke(); c.fill(); c.restore();
}
/** Harpoons (#75): the iron in the air with its line behind it, then a heavy line drawn tight between the ships. */
function irons(c: Brush, cam: Camera, v: View) {
  const z = cam.scale, lag = v.c.elapsed - v.now;
  for (const id of ['player', 'enemy'] as const) for (const h of v.c[id].harpoons ?? []) {
    if (!h.shot && h.line === null) continue;
    const side = SIDE[id], ship = v.vessels[side], bow = boardingRail(v.vessels[other(side)]).rail;
    const mount = bayAnchors(ship, ship.rooms[h.space], { canvas: {}, oars: {}, mounts: { [h.space]: 'harpoon' } }).harpoon!;
    const a = cam.screen(side, mount.line), b = cam.screen(other(side), { x: bow.x + 40, y: bow.y + 150 }), color = side ? '#ff9075' : '#e8c98a';
    if (h.shot) {
      const k = Math.max(0, Math.min(1, 1 - (h.shot.left + lag) / h.shot.flight)), at = rope(c, a, b, -210 * z, 0, k, 12 * z, color), tip = at(k), near = at(Math.max(0, k - .02)), next = at(k + .02);
      barb(c, tip, Math.atan2(next.y - near.y, next.x - near.x), Math.max(.22, z), 130);
    } else {
      // Tight while somebody winds or it takes the strain, and shaking once a knife is at it.
      const worked = h.cut !== null && !v.quiet ? Math.sin(v.now * 38) * 5 * z : 0;
      rope(c, a, { x: b.x, y: b.y }, 14 * z + worked, 0, 1, 12 * z, color); barb(c, b, Math.atan2(b.y - a.y, b.x - a.x), Math.max(.22, z), 60);
    }
  }
}
/** One line for each side that has thrown one, with everybody of theirs on it. A line that has gone leaves the end they are climbing back along. */
function lines(c: Brush, cam: Camera, v: View) {
  const z = cam.scale, lag = v.c.elapsed - v.now;
  for (const id of ['player', 'enemy'] as const) {
    const side = SIDE[id], a = railOf(cam, v.vessels, side), b = railOf(cam, v.vessels, other(side)), color = side ? '#ff9075' : gold, sag = 64 * z;
    const { line } = v.c.boarding.hooks[id], fixing = v.c[id].crew.find(p => p.transit?.phase === 'attachment');
    const over = v.poses.filter(q => q.action === 'cross' && q.faction === id), share = (q: Pose) => q.ship === id ? q.x : 1 - q.x;
    if (fixing) {
      const k = Math.max(0, Math.min(1, 1 - (fixing.transit!.remaining + lag) / BOARDING.attach)), at = rope(c, a, b, -78 * z, 0, k, 11 * z, color);
      barb(c, at(k), Math.atan2(b.y - a.y, b.x - a.x), Math.max(.2, z));
    } else if (line) rope(c, a, b, sag, 0, 1, 11 * z, color);
    else if (over.length) {
      // Each half still hangs from the ship its people are making for.
      const back = over.filter(q => q.to === id).map(share), on = over.filter(q => q.to !== id).map(share);
      if (back.length) rope(c, a, b, sag, 0, Math.max(...back), 11 * z, color);
      if (on.length) rope(c, a, b, sag, Math.min(...on), 1, 11 * z, color);
    }
    for (const pose of over) {
      const k = share(pose), q = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k + sag * Math.sin(k * Math.PI) }, size = Math.max(.89 * z, .11), ahead = (b.x > a.x) === (pose.to !== id);
      c.save(); c.translate(q.x, q.y + 36 * z); c.scale(size, size);
      person(c, { ...pose, x: 0, y: 0, facing: ahead ? 1 : -1 }, v.now, v, 1);
      c.restore();
      const chest = v.c.raid?.chest;
      if (chest?.state === 'carried' && chest.by === pose.id) drawChest(c, q.x, q.y - 126 * size - 8, 22);
    }
  }
}
