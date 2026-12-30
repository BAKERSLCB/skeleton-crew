/** Shots, blasts, lines and numbers, drawn in the shared world and aged on the battle clock, so a pause freezes them. */
import { BOARDING, type ShipId } from '../boarding';
import type { Combat } from '../combat';
import { CueReader } from '../cues';
import { bayAnchors, boardingRail } from '../explore/anchors';
import { H, W, type Vessel } from '../explore/ships';
import type { Camera, Point, Side } from '../horizon/camera';
import { popupMotion, progress, VfxState } from '../vfx';
import type { View } from './scene';
import { person } from './figures';

type Brush = CanvasRenderingContext2D;
const ink = '#0b1423', gold = '#ffbb45', paper = '#fff4c9';
const SIDE: Record<ShipId, Side> = { player: 0, enemy: 1 };
const other = (side: Side): Side => side === 0 ? 1 : 0;
interface Flight { side: Side; gun: number; room: number; at: number; flight: number }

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
      this.flights.push({ side: SIDE[cue.ship], gun: cue.gun ?? 0, room: cue.room, at: cue.at, flight: shot?.flight ?? .9 });
    }
    this.flights = this.flights.filter(f => c.elapsed - f.at < f.flight + .2);
    this.vfx.update(c);
  }
  /** After a checkpoint the log starts empty; put back the shots already in the air. */
  resume(c: Combat) {
    this.flights = (c.shots ?? []).map(s => ({ side: SIDE[s.side], gun: s.gun, room: s.room, at: c.elapsed - (s.flight - s.left), flight: s.flight }));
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

export function effects(c: Brush, cam: Camera, v: View) {
  const z = cam.scale, { c: battle, vessels, shows, now, quiet } = v;
  const spot = (side: Side, id: number, offset = .5) => { const b = vessels[side].rooms[id]; return cam.screen(side, { x: (b.col + offset) * W, y: (b.row - .5) * H }); };
  const muzzle = (side: Side, id: number) => { const at = bayAnchors(vessels[side], vessels[side].rooms[id]).muzzle; return at ? cam.screen(side, at) : spot(side, id, .84); };
  c.save(); c.lineJoin = c.lineCap = 'round';
  lines(c, cam, v);
  for (const f of shows.flights) {
    const age = now - f.at; if (age < 0) continue;
    const t = age / f.flight, a = muzzle(f.side, f.gun), b = spot(other(f.side), f.room), reach = Math.abs(b.x - a.x) / z;
    const point = (k: number) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k - z * Math.sin(Math.PI * k) * (230 + reach * .05) });
    if (age < .35) blast(c, a, age / .35, Math.max(18, 100 * z), quiet);
    if (t >= 1) continue;
    const size = Math.max(4.4, z * 25);
    if (!quiet) for (let i = 10; i > 0; i--) if (t - i * .01 >= 0) dot(c, point(t - i * .01), size * (1 - i / 11), f.side ? '#ff7752' : gold);
    const p = point(t);
    dot(c, p, size + 1.5, paper); dot(c, p, size, ink); dot(c, { x: p.x - size * .28, y: p.y - size * .36 }, size * .28, gold);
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
  const stacked = new Map<string, number>();
  for (const p of shows.vfx.popups) {
    if (now < p.born) continue;
    const key = p.ship + p.room, stack = stacked.get(key) ?? 0; stacked.set(key, stack + 1);
    const at = spot(SIDE[p.ship], p.room), { dy: lift, alpha } = popupMotion(p, now, quiet, 0), dy = lift - stack * (type + 5);
    c.globalAlpha = alpha; c.lineWidth = 4; c.strokeStyle = ink; c.strokeText(p.text, at.x, at.y + dy); c.fillStyle = TONES[p.tone]; c.fillText(p.text, at.x, at.y + dy);
  }
  c.restore();
  void battle;
}

const railOf = (cam: Camera, vessels: [Vessel, Vessel], side: Side) => cam.screen(side, boardingRail(vessels[side]).rail);
/** One rope for each boarder on their way. The hook flies out, bites, and the pirate goes over hand by hand. */
function lines(c: Brush, cam: Camera, v: View) {
  const z = cam.scale;
  for (const p of [...v.c.player.crew, ...v.c.enemy.crew]) {
    const t = p.transit; if (!t || (t.phase !== 'attachment' && t.phase !== 'crossing')) continue;
    const from = SIDE[t.originShip], a = railOf(cam, v.vessels, from), b = railOf(cam, v.vessels, other(from));
    // A line that parted still hangs from the ship they are going back to.
    const start = t.turned ? 1 - (t.remaining + v.c.elapsed - v.now) / BOARDING.cross : 0;
    const lag = v.c.elapsed - v.now, end = t.phase === 'attachment' ? Math.min(1, 1 - (t.remaining + lag) / BOARDING.attach) : 1;
    const at = (k: number) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k + (t.phase === 'crossing' ? 64 : -78) * z * Math.sin(k * Math.PI) });
    c.beginPath();
    for (let i = 0; i <= 24; i++) { const q = at(start + i * (end - start) / 24); c.lineTo(q.x, q.y); }
    c.lineWidth = Math.max(4, 20 * z); c.strokeStyle = ink; c.stroke();
    c.lineWidth = Math.max(2, 11 * z); c.strokeStyle = p.faction === 'enemy' ? '#ff9075' : gold; c.stroke();
    if (t.phase === 'attachment') {
      const q = at(end); c.save(); c.translate(q.x, q.y); c.rotate(Math.atan2(b.y - a.y, b.x - a.x)); c.scale(Math.max(.2, z), Math.max(.2, z));
      c.beginPath(); c.moveTo(48, 0); c.lineTo(-34, -25); c.lineTo(-21, 0); c.lineTo(-34, 25); c.closePath();
      c.fillStyle = paper; c.strokeStyle = ink; c.lineWidth = 6; c.stroke(); c.fill(); c.restore();
      continue;
    }
    const pose = v.poses.find(q => q.id === p.id); if (!pose || pose.action !== 'cross') continue;
    const q = at(pose.x), size = Math.max(.89 * z, .11);
    c.save(); c.translate(q.x, q.y + 36 * z); c.scale(size, size);
    person(c, { ...pose, x: 0, y: 0, facing: (b.x > a.x ? 1 : -1) }, v.now, v, 1);
    c.restore();
  }
}
