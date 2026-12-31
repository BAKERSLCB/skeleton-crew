import { hand } from '../decks/props';
import { H, W } from '../explore/ships';
import type { Camera, Point, Side } from './camera';
import type { Duel } from './duel';

type Brush = CanvasRenderingContext2D;
const ink = '#0b1423', gold = '#ffbb45', paper = '#fff4c9';
function dot(c: Brush, p: Point, radius: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(p.x, p.y, radius, 0, 2 * Math.PI);
  c.fill();
}

function spark(c: Brush, p: Point, t: number, size: number, quiet: boolean) {
  c.save();
  c.translate(p.x, p.y);
  c.globalAlpha = 1 - t;
  if (quiet) {
    dot(c, { x: 0, y: 0 }, size * .45, gold);
    c.restore();
    return;
  }
  for (let i = 0; i < 9; i++) {
    const angle = i * 2.4, r = size * (.2 + t * (1 + .35 * Math.cos(i)));
    dot(c, { x: r * Math.cos(angle), y: r * Math.sin(angle) - t * size * .65 },
      size * (.15 + t * .23), i % 2 ? '#e3d4c1bc' : '#404159cd');
  }
  for (const color of ['#fa6331',gold,paper]) {
    c.beginPath();
    for (let i = 0; i < 20; i++) {
      const r = size * (1.07 - t) * (i % 2 ? .38 : 1.22 + .27 * Math.sin(i));
      c.lineTo(Math.cos(i * Math.PI / 10) * r, Math.sin(i * Math.PI / 10) * r);
    }
    c.fillStyle = color;
    c.fill();
    c.scale(.64, .64);
  }
  c.restore();
}

export function effects(c: Brush, camera: Camera, duel: Duel, quiet: boolean) {
  const z = camera.scale;
  const centre = (side: Side, id: number, offset = .5) => {
    const bay = duel.ships[side].rooms[id];
    return camera.screen(side, { x: (bay.col + offset) * W, y: (bay.row - .5) * H });
  };
  c.save();
  c.lineJoin = c.lineCap = 'round';
  if (duel.line !== null || duel.hooked || duel.boarded) {
    const rail = (side: Side) => camera.screen(side, { x: duel.ships[side].cols * W - 63, y: -73 });
    const a = rail(0), b = rail(1), end = duel.line ?? 1;
    const at = (t: number) => ({ x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t + (duel.hooked ? 64 : -78) * z * Math.sin(t * Math.PI) });
    if (duel.hooked || duel.line !== null) {
      c.beginPath(); c.moveTo(a.x, a.y);
      for (let i = 1; i <= 24; i++) {
        const p = at(i * end / 24);
        c.lineTo(p.x, p.y);
      }
      c.lineWidth = Math.max(4, 22 * z); c.strokeStyle = ink; c.stroke();
      c.lineWidth = Math.max(2, 13 * z); c.strokeStyle = gold; c.stroke();
      c.setLineDash([3, 5]); c.strokeStyle = paper; c.stroke(); c.setLineDash([]);
      if (duel.line !== null) {
        const p = at(end);
        c.save(); c.translate(p.x, p.y); c.rotate(Math.atan2(b.y - a.y, b.x - a.x));
        c.scale(Math.max(.2, z), Math.max(.2, z));
        c.beginPath(); c.moveTo(48, 0); c.lineTo(-34, -25); c.lineTo(-21, 0); c.lineTo(-34, 25); c.closePath();
        c.fillStyle = paper; c.strokeStyle = ink; c.lineWidth = 6; c.stroke(); c.fill(); c.restore();
      }
    }
    if (duel.boardProgress !== null || duel.boarded) {
      for (let i = 0; i < 2; i++) {
        const progress = Math.min(1, Math.max(0, (duel.boardProgress ?? 1) * 1.28 - i * .28));
        const stride = Math.min(1, progress / .78);
        const aboard = (progress - .78) / .22;
        const p = at(stride);
        // Run clear of the line onto the far deck, keeping the leading hand ahead.
        const x = p.x + Math.max(0, aboard) * (354 - 148 * i) * z;
        const y = p.y + Math.max(0, aboard) * 48 * z;
        hand(c, x, y, .93 * z, quiet ? 0 : duel.time * 1.75, 3 + i, false,
          progress >= 1 || quiet ? 'idle' : 'walk');
      }
    }
  }
  for (const shot of duel.shots) {
    const a = centre(shot.side, shot.from, .84);
    const b = centre(shot.side === 0 ? 1 : 0, shot.to);
    const point = (t: number) => ({ x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t - z * Math.sin(Math.PI * t) * (310 + duel.gap * .05) });
    if (shot.t < .4) spark(c, a, shot.t / .4, Math.max(18, 100 * z), quiet);
    const size = Math.max(4.4, z * 25);
    if (!quiet) for (let i = 10; i > 0; i--) {
      const t = shot.t - i * .01;
      if (t >= 0) dot(c, point(t), size * (1 - i / 11), shot.side ? '#ff7752' : gold);
    }
    const p = point(shot.t);
    dot(c, p, size + 1.5, paper); dot(c, p, size, ink);
    dot(c, { x: p.x - size * .28, y: p.y - size * .36 }, size * .28, gold);
  }
  for (const hit of duel.impacts) spark(c, centre(hit.side, hit.room), hit.t, Math.max(23, 122 * z), quiet);
  c.restore();
}
