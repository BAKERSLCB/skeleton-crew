/** Draws one pirate at a pose: who they are, what their hands are doing, and the blow they just took. */
import type { Pirate } from '../combat';
import { hand, reach } from '../decks/props';
import { black, gold, mist, oak, paper, red, sea, slate, teal, wood } from '../decks/palette';
import { crew, figure } from '../explore/crew';
import { oarPoints, type Stroke } from '../explore/oars';
import type { Kind } from '../explore/ships';
import { brushes } from '../study/ink';
import type { Pose } from './people';

type Brush = CanvasRenderingContext2D;
type Point = { x: number; y: number };
/** A pirate against the rooms around them. */
const SIZE = .89;
export interface Look { id: string; kind: number; color: string }

/** Hands beyond the fourteen in the crew study. Each borrows a build and wears a mark that changes the outline. */
const hired: Record<string, [color: string, kind: number]> = {
  hettie: ['#ffc2d4', 6], idris: ['#8fd6ff', 0], jago: ['#d8c07a', 0], oona: ['#b9f0a4', 2], pearl: ['#f4e6c8', 3],
  quin: ['#d3b1ff', 5], sal: ['#ffb27a', 2], tess: ['#ff8fa8', 3], una: ['#7fe3da', 5], wolf: ['#b8c4d6', 4],
  flint: ['#c9ced6', 0], ash: ['#b7a9a0', 2], reef: ['#5fd3b8', 6], pike: ['#9fc2ff', 0], mara: ['#ff9fb2', 3],
  wren: ['#e0a878', 6], tansy: ['#ffe07a', 2], briar: ['#7fc98a', 4], zeke: ['#ffab5e', 5],
};
const rescued = ['#e8b49a', '#a9d4c8', '#d9cf9a', '#c3b4e0', '#9fc4e8', '#e6a5b5', '#b5d99a', '#d0c4b4'];
/** The marks a named pirate wears. A stranger borrows a figure, never a name. */
export function lookOf(p: Pick<Pirate, 'id' | 'name'>, index = 0): Look {
  const id = p.id.replace('recruit-', ''), known = crew.find(([name]) => name.toLowerCase() === id), hire = hired[id];
  if (known) return { id, kind: known[2], color: known[1] };
  if (hire) return { id, kind: hire[1], color: hire[0] };
  // Somebody off a Black Fin ship keeps the build they had aboard her (#78).
  const hers = /^fin-\d-(\d+)$/.exec(p.id)?.[1];
  if (hers) return { id: p.id, kind: Number(hers) % 7, color: rescued[Number(hers) % rescued.length] };
  const [, color, kind] = crew[index % crew.length];
  return { id: p.id, kind, color };
}

/** Drawn over the head, in its own frame: the chin is near 0, the brow near -20. */
const marks: Record<string, (c: Brush, color: string) => void> = {
  bo(c) { brushes(c).path('M-22 8Q-24 44 2 56Q26 44 22 10L8 16Z', oak, black, 5); },
  gale(c, color) { const { path, dot } = brushes(c); path('M2 -48Q-52 -92 -50 -44Q-40 -26 2 -44Q46 -28 54 -52Q46 -94 2 -48Z', color, black, 5); dot(2, -48, 11, black); dot(2, -48, 6, red); },
  ivy(c) { const { path, seg } = brushes(c); seg(-8, -40, -4, -66, black, 7); path('M-4 -62Q-34 -84 -30 -54ZM-4 -62Q26 -88 28 -56Z', '#6fbf6b', black, 4); },
  lark(c, color) { const { path, seg } = brushes(c); path('M-24 -34Q-44 -86 -4 -104Q2 -66 -12 -34Z', color, black, 5); seg(-16, -40, -10, -88, black, 4); },
  moss(c, color) { const { dot } = brushes(c); for (const [x, y] of [[-30, -34], [-14, -48], [6, -50], [24, -38]]) { dot(x, y, 17, black); dot(x, y, 12, color); } },
  hettie(c, color) { const { dot, seg } = brushes(c); dot(-34, -44, 24, black); dot(-34, -44, 18, color); seg(-58, -62, -12, -26, gold, 5); },
  idris(c, color) { const { path, line, dot } = brushes(c); path('M-32 -16Q-48 -66 -2 -70Q44 -66 32 -20Z', color, black, 5); line('M-28 -28Q0 -62 30 -34M-34 -44Q-4 -52 26 -60', paper, 4); dot(20, -38, 6, red); },
  jago(c) { const { seg, dot } = brushes(c); seg(-22, -14, 26, 2, black, 6); dot(12, -2, 10, black); seg(-4, 20, 26, 14, paper, 6); },
  oona(c, color) { const { dot } = brushes(c); for (const [x, y] of [[-34, 12], [-42, 32], [-46, 52], [-44, 72]]) { dot(x, y, 14, black); dot(x, y, 9, color); } dot(-42, 86, 6, gold); },
  pearl(c, color) { const { path, seg } = brushes(c); path('M-66 -14Q-20 -34 -22 -44Q0 -66 22 -46Q24 -34 62 -22Q10 -2 -66 -14Z', color, black, 5); seg(-22, -34, 24, -38, sea, 7); },
  quin(c) { const { path, seg } = brushes(c); path('M-48 -18L-24 -22 -30 -84 22 -90 26 -28 46 -26 40 -14 -44 -6Z', slate, black, 5); seg(-26, -32, 24, -38, red, 8); },
  sal(c, color) { const { path, dot, seg } = brushes(c); path('M-34 -12Q-40 -60 0 -62Q38 -58 32 -18Z', color, black, 5); seg(-32, -18, 30, -24, paper, 9); dot(-2, -68, 14, black); dot(-2, -68, 9, paper); },
  tess(c, color) { brushes(c).path('M-34 -20L-44 -54 -22 -44 -18 -78 0 -52 14 -80 20 -46 38 -58 26 -22Z', color, black, 5); },
  una(c, color) { const { path, seg } = brushes(c); path('M-34 -16Q-40 -58 2 -64Q40 -54 32 -20Z', color, black, 5); for (const x of [-20, 2, 22]) seg(x * .4, -60, x, -22, black, 3); },
  flint(c, color) { const { path, seg } = brushes(c); path('M-34 -14L-30 -52 -10 -64 18 -60 34 -44 30 -20Z', color, black, 5); seg(-34, -30, 32, -36, gold, 7); seg(-2, -62, 2, -88, black, 11); seg(-2, -64, 2, -86, red, 5); },
  ash(c, color) { const { dot } = brushes(c); for (const [x, y, r] of [[-32, -20, 15], [-26, -46, 18], [0, -58, 20], [26, -44, 16]]) { dot(x, y, r + 5, black); dot(x, y, r, color); } },
  reef(c, color) { const { path, seg } = brushes(c); for (const [x, top] of [[-26, -78], [-2, -98], [22, -76]]) { seg(x * .7, -40, x, top, black, 15); seg(x * .7, -40, x, top, color, 8); seg(x, top + 18, x + 13, top + 4, black, 12); seg(x, top + 18, x + 12, top + 5, color, 6); } path('M-34 -14Q-30 -50 2 -52Q34 -48 32 -20Z', teal, black, 5); },
  pike(c, color) { const { path } = brushes(c); path('M-38 -12Q-34 -46 -20 -56L-2 -110 16 -54Q32 -44 34 -20Z', color, black, 5); path('M-14 -56L14 -58', null, black, 5); },
  mara(c, color) { const { path, dot } = brushes(c); path('M-30 -14Q-66 -8 -58 48Q-46 60 -36 40Q-30 14 -24 -20Z', color, black, 5); path('M-34 -14Q-40 -58 2 -62Q38 -56 32 -20L8 -40Z', color, black, 5); dot(-28, -40, 9, black); dot(-28, -40, 5, gold); },
  wren(c, color) { const { path, seg } = brushes(c); path('M-32 -16Q-36 -56 2 -60Q36 -54 32 -20Z', color, black, 5); path('M-28 -44Q-70 -56 -76 -84Q-46 -80 -18 -56Z', oak, black, 5); seg(-60, -74, -30, -52, black, 3); seg(-32, -20, 52, -14, black, 11); seg(-30, -20, 48, -14, color, 5); },
  tansy(c, color) { const { dot } = brushes(c); for (let i = 0; i < 7; i++) { const a = i * Math.PI * 2 / 7, x = -22 + 21 * Math.cos(a), y = -56 + 21 * Math.sin(a); dot(x, y, 15, black); dot(x, y, 10, color); } dot(-22, -56, 14, black); dot(-22, -56, 9, oak); },
  briar(c, color) { const { line, path } = brushes(c); path('M-36 6Q-50 -58 0 -64Q42 -60 34 -26L10 -40 -16 -34 -22 10Z', color, black, 5); line('M-34 -30L-52 -38M-22 -54L-32 -72M4 -62L6 -82M26 -52L40 -66', black, 6); },
  zeke(c, color) { const { path, seg } = brushes(c); path('M-28 -30L-22 -96 -2 -76 10 -100 26 -34Z', color, black, 5); seg(-34, -26, 32, -34, black, 13); seg(-32, -26, 30, -34, paper, 6); },
  wolf(c, color) { const { path } = brushes(c); path('M-36 -12L-44 -66 -20 -46 12 -50 32 -72 36 -24Z', color, black, 5); path('M-36 -52L-26 -44M28 -58L24 -46', null, black, 4); },
};
/** Puts a hire's mark on the head the figure has just drawn. */
function mark(c: Brush, look: Look, scale: number, clock: number) {
  const wear = marks[look.id]; if (!wear) return;
  const { group, pop } = brushes(c), phase = Math.sin(clock * 2.1 + look.kind);
  group(0, 0, 0, scale, Math.abs(scale)); group(0, -52 + phase * 2, phase * .032); group(0, -66, phase * .048);
  wear(c, look.color);
  pop(); pop(); pop();
}
/** Head and shoulders for the crew list. A tall hat gets a little more room. */
export function portrait(c: Brush, look: Look) {
  const s = ['ivy', 'lark', 'quin', 'gale', 'reef', 'pike', 'zeke', 'tansy'].includes(look.id) ? .8 : marks[look.id] ? .92 : 1;
  c.save(); c.setTransform(c.canvas.width / 112, 0, 0, c.canvas.height / 112, 0, 0); c.clearRect(0, 0, 112, 112); c.lineJoin = c.lineCap = 'round';
  c.translate(54, 112 + 65 * s); figure(c, look, 0, 0, s, 0, 'idle'); mark(c, look, s, 0); c.restore();
}

/** Where a worker's hand goes at each machine, from their own feet, and how it moves: distance each way and beats. */
const grips: Partial<Record<Kind, { x: number; y: number; dx?: number; dy?: number; turn?: boolean; pace?: number }>> = {
  helm: { x: 32, y: -98, dx: 4, dy: 22, pace: 1.4 }, rigging: { x: 66, y: -62, dx: 14, dy: 20, pace: 3.2 },
  harpoon: { x: 58, y: -66, dx: 11, dy: 11, turn: true, pace: 2.4 }, deckgun: { x: 48, y: -72, dx: 12, dy: 3, pace: 3 },
  cannons: { x: 54, y: -64, dx: 17, dy: 4, pace: 3.4 }, sails: { x: 54, y: -78, dx: 15, dy: 15, turn: true, pace: 3 },
  ward: { x: 52, y: -92, dx: 5, dy: 8, pace: 1.8 }, pumps: { x: 56, y: -78, dx: 4, dy: 24, pace: 4.2 },
};
/** The hand's position now, and what it holds. Reduced motion keeps the pose and the tool but not the movement. */
export function gesture(q: Pick<Pose, 'action' | 'task'>, kind: Kind | undefined, time: number, quiet: boolean, stroke: Stroke = 'still'): { at: Point; tool?: 'mallet' | 'bucket' | 'cutlass'; tilt: number } | null {
  const beat = (pace: number) => quiet ? .5 : Math.sin(time * pace);
  if (q.action === 'fight') { const s = quiet ? .3 : Math.sin(time * 7); return { at: { x: 50 + 14 * s, y: -80 - 22 * s }, tool: 'cutlass', tilt: -.9 + 1.1 * -s }; }
  if (q.action !== 'work') return null;
  if (q.task === 'repair' || q.task === 'breach') { const s = quiet ? .4 : Math.abs(Math.sin(time * 5)); return { at: { x: 46 + 6 * (1 - s), y: -58 - 34 * s }, tool: 'mallet', tilt: .9 - 1.4 * s }; }
  if (q.task === 'fire' || q.task === 'bail') { const s = beat(4); return { at: { x: 48 + 16 * s, y: -44 - 18 * s }, tool: 'bucket', tilt: .5 * s }; }
  // Both hands follow the oar itself, and rest with it.
  if (kind === 'oars') { const [{ stand, grip }] = oarPoints(stroke); return { at: { x: (grip.x - stand.x) / SIZE, y: (grip.y - stand.y) / SIZE }, tilt: 0 }; }
  const g = (kind && grips[kind]) ?? { x: 42, y: -46, dx: 5, dy: 9, pace: 2.6 }, s = beat(g.pace ?? 3);
  const other = quiet ? 0 : g.turn ? Math.cos(time * (g.pace ?? 3)) : s;
  return { at: { x: g.x + (g.dx ?? 0) * other, y: g.y + (g.dy ?? 0) * s }, tilt: 0 };
}
function implement(c: Brush, tool: 'mallet' | 'bucket' | 'cutlass', at: Point, tilt: number) {
  const { group, pop, seg, path, line, fill } = brushes(c);
  group(at.x, at.y, tilt);
  if (tool === 'mallet') { seg(0, 6, 0, -34, black, 13); seg(0, 6, 0, -34, wood, 7); path('M-21 -52H21V-28H-21Z', slate, black, 5); seg(-14, -45, 12, -45, mist, 4); }
  else if (tool === 'cutlass') { path('M-6 4Q22 -34 14 -82Q-4 -40 -16 0Z', mist, black, 5); line('M4 -14Q12 -38 11 -62', paper, 3); seg(-17, -2, 8, 7, gold, 8); }
  else { path('M-17 4H19L13 36H-11Z', wood, black, 5); line('M-15 4Q1 -22 17 4', slate, 4); fill('M-14 6H16L15 13H-13Z', teal); }
  pop();
}

/** How long a blow shows, in combat seconds. */
export const FLINCH = .35;
export interface Seen { picked: ReadonlySet<string>; quiet: boolean }
export function person(c: Brush, q: Pose, time: number, v: Seen, scale = SIZE, kind?: Kind, stroke?: Stroke) {
  const foe = q.faction === 'enemy', index = Number(q.id.split('-').at(-1)) || 0, look = foe ? { id: q.id, kind: index % 7, color: '#ff9075' } : lookOf(q);
  const step = v.quiet ? 'idle' : q.action === 'climb' ? 'climb' : q.action === 'walk' || q.action === 'cross' ? 'walk' : 'idle';
  const clock = time * (step === 'climb' ? 1.95 : step === 'walk' ? 1.48 : 1), act = gesture(q, kind, time + index * .37, v.quiet, stroke);
  const swing = v.quiet ? 0 : q.action === 'fight' ? 26 * Math.max(0, Math.sin(time * 7 + index)) : 0;
  const blow = q.hurt !== undefined && q.hurt < FLINCH && q.action !== 'down' ? 1 - q.hurt / FLINCH : 0;
  c.save();
  c.translate(q.x + swing * q.facing, q.y);
  if (v.picked.has(q.id)) {
    for (const [color, width] of [[black, 15], ['#79e4cf', 8]] as const) {
      c.beginPath(); c.ellipse(0, -2, 62, 13, 0, 0, 2 * Math.PI); c.strokeStyle = color; c.lineWidth = width; c.stroke();
    }
    // Lower over somebody who is down, and always the right way up.
    const top = q.action === 'down' ? -84 : -189;
    c.beginPath(); c.moveTo(-20, top); c.lineTo(20, top); c.lineTo(0, top + 21); c.closePath();
    c.fillStyle = paper; c.fill(); c.strokeStyle = black; c.lineWidth = 5; c.stroke();
  }
  if (q.action === 'down') { c.translate(0, -16); c.rotate(-Math.PI / 2 * q.facing); c.globalAlpha = .72; }
  if (blow && !v.quiet) { c.translate(-10 * blow * q.facing, 0); c.rotate(-.2 * blow * q.facing); }
  const grip = act ? reach(act.at.x, act.at.y) : undefined;
  if (foe) hand(c, 0, 0, scale * q.facing, clock, look.kind, true, step, grip);
  else { figure(c, look, 0, 0, scale * q.facing, clock, step, grip); mark(c, look, scale * q.facing, clock); }
  if (act?.tool && grip) { c.save(); c.scale(scale * q.facing, scale); implement(c, act.tool, { x: grip.x, y: grip.y - 52 }, act.tilt); c.restore(); }
  if (blow) {
    c.translate(12 * q.facing, -96); c.globalAlpha = blow; c.beginPath();
    for (let i = 0; i < 16; i++) { const r = i % 2 ? 14 : 34; c.lineTo(Math.cos(i * Math.PI / 8) * r, Math.sin(i * Math.PI / 8) * r); }
    c.closePath(); c.fillStyle = paper; c.fill(); c.strokeStyle = '#d4402f'; c.lineWidth = 6; c.stroke();
  }
  c.restore();
}
