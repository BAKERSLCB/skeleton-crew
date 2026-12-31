import { brushes, type Ctx } from '../study/ink';
import { black, slate, sea, teal, mist, paper, gold, wood, oak, red, random } from '../decks/palette';
import { hawser, pin } from '../decks/props';
import { floodLine, leaks, type BayState } from './bay-state';
import { flagpole, landmark, poleAt } from './landmarks';
import { gash } from './wreckage';
import { W, type Bay, type Kind, type Vessel } from './ships';

// All of this is bay-local. Flames stand on the floor and never sit in a cage,
// so they cannot be mistaken for a lamp, a hearth or treasure.
function flame(c: Ctx, x: number, y: number, h: number, t: number, phase: number) {
  const { group, pop, path, fill } = brushes(c);
  const lick = Math.sin(t * 7 + phase * 2.4), reach = 1 + .1 * Math.sin(t * 11 + phase * 1.7);
  group(x, y, 0, h / 100, h / 100 * reach);
  c.transform(1, 0, lick * .13, 1, 0, 0);
  path('M-31 3Q-52 -24 -31 -51Q-28 -35 -18 -33Q-27 -71 5 -104Q2 -78 17 -62Q25 -68 23 -84Q48 -48 39 -20Q37 -5 29 3Z', red, black, 8);
  fill('M-23 2Q-36 -20 -24 -37Q-19 -22 -9 -21Q-13 -55 5 -78Q5 -54 17 -43Q25 -45 25 -55Q37 -26 23 2Z', gold);
  fill('M-11 2Q-18 -13 -9 -24Q-4 -14 1 -14Q-1 -32 8 -43Q9 -26 15 -19Q20 -8 12 2Z', paper);
  pop();
}

// The two tall fires stand at the ends of the bay. The machine stays visible between them.
const back = [382, 134, 330, 186, 258], fore = [292, 398, 120];
const base = (bay: Bay, s: BayState) => Math.min(191, (floodLine(bay, s.water) ?? 191) + 5);

export function fireBehind(c: Ctx, bay: Bay, s: BayState, t: number) {
  if (s.fire <= .01) return;
  const { path, line, group, pop, halo } = brushes(c);
  if (bay.row) {
    c.fillStyle = '#ff4a1a' + Math.round(24 + s.fire * 44).toString(16);
    c.fillRect(17, 12, W - 34, 169);
    // Black smoke rolls along the ceiling. A lamp makes none.
    const puffs = 2 + Math.round(s.fire * 5);
    for (let i = 0; i < puffs; i++) {
      const drift = 9 * Math.sin(t * .9 + i * 2.1);
      group(back[i % 5] - 10 + (i > 4 ? 60 : 0) + drift, 27 + i % 2 * 9, 0, .8 + s.fire * .55, .62 + s.fire * .3);
      path('M-44 12Q-62 -4 -42 -15Q-35 -34 -12 -26Q8 -42 26 -25Q52 -26 48 -5Q60 11 36 17Q18 27 2 17Q-21 28 -44 12Z', '#171b2c', black, 5);
      line('M-30 -8Q-14 -22 2 -12M12 -14Q27 -20 35 -6', slate, 4);
      pop();
    }
  }
  const count = 1 + Math.min(4, Math.floor(s.fire * 5.5));
  halo(270, 190, 90 + s.fire * 130, '#ff7a2470');
  for (let i = 0; i < count; i++)
    flame(c, back[i], base(bay, s), (58 + 62 * s.fire) * [1, .84, .68, .5, .42][i], t, i + bay.id);
}

export function fireBefore(c: Ctx, bay: Bay, s: BayState, t: number) {
  if (s.fire <= .3) return;
  // Low tongues only. Faces, tools and hands stay clear above them.
  for (let i = 0; i < (s.fire > .65 ? 3 : 2); i++)
    flame(c, fore[i], base(bay, s) + 9, 22 + 16 * s.fire, t, i + 5 + bay.id);
}

// Put the hole on the far side from the station, so the worker never hides it. In the Ward it
// goes behind the worker instead, because the crystal has to stay readable.
const worksRight: ReadonlySet<Kind> = new Set(['sails', 'pumps', 'quarters']);
function leak(bay: Bay, s: BayState) {
  const right = !worksRight.has(bay.kind);
  // Clear of the plate and the ladder on the left, and of the door on the right.
  const x = right ? 372 : 152, y = right ? 66 : 94, d = right ? -1 : 1;
  const end = Math.min(190, (floodLine(bay, s.water) ?? 190) + 4);
  const reach = d * (48 + 46 * s.breach);
  return { x, y, end, tip: x + reach, d, size: .75 + .5 * s.breach };
}

export function breachBehind(c: Ctx, ship: Vessel, bay: Bay, s: BayState, t: number) {
  if (s.breach <= .01 || !bay.row) return;
  const { group, pop, path, fill, line, dot } = brushes(c);
  const { x, y, end, tip, d, size } = leak(bay, s);
  gash(c, x, y, size * 1.25, .3 * d);
  if (!leaks(ship, bay)) {
    // Above the waterline there is only night air behind the planks.
    dot(x, y, 15 * size, '#174e6b', 13 * size);
    dot(x + 4, y - 3, 2, paper);
    dot(x - 6, y + 3, 1.6, paper);
    return;
  }
  // Deep water covers the hole. The inflow boils at the surface instead.
  if (end < y + 34) return;
  const w = 8 + 12 * s.breach;
  // A solid jet arches out and falls. Its two edges widen on the way down.
  const jet = 'M' + x + ' ' + (y - w) + 'Q' + (tip + d * w) + ' ' + (y - w) + ' ' + (tip + d * w * 1.5) + ' ' + end +
    'H' + (tip - d * w * 1.3) + 'Q' + (tip - d * w) + ' ' + (y + w * 1.3) + ' ' + x + ' ' + (y + w) + 'Z';
  path(jet, teal, black, 7);
  group();
  c.clip(new Path2D(jet));
  c.setLineDash([26, 19]);
  for (const [i, color] of [sea, paper, mist].entries()) {
    c.lineDashOffset = -t * 170 - i * 17;
    const o = (i - 1) * w * .62;
    line('M' + x + ' ' + (y + o) + 'Q' + (tip - d * o) + ' ' + (y + o) + ' ' + (tip - d * o * 1.3) + ' ' + end, color, 5);
  }
  pop();
  fill('M' + (x - 13) + ' ' + (y - 5) + 'q13 -12 26 0l-5 10h-16Z', paper);
}

export function breachBefore(c: Ctx, ship: Vessel, bay: Bay, s: BayState, t: number) {
  if (s.breach <= .01 || !leaks(ship, bay) || !bay.row) return;
  const { group, pop, path, fill, dot } = brushes(c);
  const { end, tip, size } = leak(bay, s);
  group();
  c.beginPath();
  c.rect(17, 12, W - 34, 192);
  c.clip();
  group(tip, end + 5, 0, size);
  path('M-52 6Q-46 -13 -33 -7Q-31 -31 -15 -15Q-6 -38 6 -16Q22 -34 26 -9Q43 -20 51 6Z', mist, black, 5);
  fill('M-35 4Q-26 -13 -17 -3Q-5 -23 5 -4Q18 -17 29 4Z', paper);
  for (let i = 0; i < 5; i++) {
    const p = (t * 1.7 + i * .37) % 1;
    dot((i - 2) * (13 + 9 * p), -18 - 74 * p * (1 - p) * (1 + i % 2 * .5), 4.5 * (1 - p * .5), black);
    dot((i - 2) * (13 + 9 * p), -18 - 74 * p * (1 - p) * (1 + i % 2 * .5), 2.8 * (1 - p * .5), paper);
  }
  pop();
  pop();
}

/** One see-through sheet across the whole bay, in front of the crew. */
export function flood(c: Ctx, ship: Vessel, bay: Bay, s: BayState, t: number) {
  const surface = floodLine(bay, s.water);
  if (surface === null) return;
  const { line, seg } = brushes(c);
  // Stop at the door jambs. The next room keeps its own level.
  const from = bay.col ? 37 : 16, to = bay.col < ship.cols - 1 ? W - 37 : W - 16;
  const swell = (to - from) / 10;
  let crest = 'M' + from + ' ' + surface;
  for (let i = 1; i <= 10; i++)
    crest += 'Q' + (from + (i - .5) * swell) + ' ' + (surface + (i % 2 ? -5 : 5) * Math.cos(t * 2.3)) + ' ' + (from + i * swell) + ' ' + surface;
  const depth = c.createLinearGradient(0, surface, 0, 200);
  depth.addColorStop(0, '#1f93a294');
  depth.addColorStop(1, '#10365ec4');
  c.fillStyle = depth;
  c.fill(new Path2D(crest + 'V200H' + from + 'Z'));
  line(crest, black, 7);
  line(crest, mist, 3.5);
  const rnd = random(61 + bay.id);
  for (let y = surface + 14; y < 190; y += 17) for (let i = 0; i < 4; i++) {
    const x = 44 + i * 92 + rnd() * 48 + 6 * Math.sin(t * 1.3 + y);
    seg(x, y, x + 16 + rnd() * 25, y, i % 2 ? '#9ae3cd70' : '#42c7bb80', 3);
  }
}

const colours = (ship: Vessel) => ship.enemy ? { cloth: teal, edge: paper } : { cloth: '#1a1426', edge: red };

function emblem(c: Ctx, ship: Vessel) {
  const { fill, line, dot } = brushes(c);
  if (ship.enemy) {
    line('M0 14V41M-10 19H10M-17 30Q-14 42 0 43Q14 42 17 30', paper, 5);
    dot(0, 11, 5, paper);
    dot(0, 11, 2, teal);
  } else {
    // The fin, cut like the one on their mainsail.
    fill('M-22 38Q-1 34 5 9Q22 22 12 35L24 38Z', red);
    line('M-23 43Q-12 38 -2 43T22 42', paper, 3);
  }
}

/** On the open deck the captors fly their flag from a pole, above any pennant. Drawn behind the crew. */
export function hoisted(c: Ctx, ship: Vessel, bay: Bay, t: number, landmarks: boolean) {
  const { group, pop, path, line } = brushes(c);
  const { cloth, edge } = colours(ship);
  const x = poleAt(bay.kind), y = landmarks && landmark(ship, bay).plate ? -66 : -24;
  const sway = 3 * Math.sin(t * 1.9);
  flagpole(c, x, y);
  group(x + 5, y);
  path('M0 0Q24 ' + (-5 - sway) + ' 42 1T78 ' + sway + 'L66 27 78 ' + (54 + sway) + 'Q60 ' + (60 + sway) + ' 42 55T0 54Z', cloth, black, 6);
  line('M7 7Q26 ' + (2 - sway) + ' 42 8T64 ' + (6 + sway) + 'M7 48Q26 ' + (43 - sway) + ' 42 49T64 ' + (48 + sway), edge, 4);
  group(35, 5, 0, .84);
  emblem(c, ship);
  pop();
  pop();
}

/** Below deck they hang their colours from the ceiling beam, clear of the plate and of the Ward's sun or moon. */
export function captured(c: Ctx, ship: Vessel, bay: Bay, t: number) {
  const { group, pop, path, line, seg } = brushes(c);
  const { cloth, edge } = colours(ship);
  const top = 17, x = bay.kind === 'ward' ? 226 : 264;
  hawser(c, 'M' + (x - 42) + ' ' + top + 'Q312 ' + (top + 13) + ' 404 ' + top, 5);
  for (const end of [x - 42, 404]) pin(c, end, top, 7);
  for (const [i, X] of [307, 337, 367].entries())
    if (bay.kind !== 'ward' || i === 2) path('M' + X + ' ' + (top + 6) + 'l28 1 -14 25Z', i % 2 ? cloth : edge, i % 2 ? edge : black, 4);
  group(x, top + 5);
  const sway = 3 * Math.sin(t * 1.9);
  path('M-36 0H36L' + (37 + sway) + ' 64L' + sway + ' 50 ' + (-37 + sway) + ' 64Z', cloth, black, 6);
  line('M-31 4L' + (-32 + sway) + ' 55M31 4L' + (32 + sway) + ' 55', edge, 5);
  seg(-36, 1, 36, 1, gold, 5);
  emblem(c, ship);
  pop();
}

/** A fresh board, two nails in and a mallet over the third. A page that puts the mallet in somebody's hand leaves this one out. */
export function mend(c: Ctx, x: number, y: number, t: number, mallet = true) {
  const { group, pop, path, line, seg, dot } = brushes(c);
  group(x, y, -.12);
  path('M-37 -10L36 -12 39 9 -35 12Z', '#e9b26a', black, 5);
  line('M-28 -3H22M-20 5H29', '#b9743c', 2.5);
  for (const X of [-28, 0]) dot(X, 0, 3, black);
  seg(28, -8, 28, 1, black, 4);
  if (!mallet) { pop(); return; }
  const swing = -.5 + .5 * Math.cos(t * 9);
  group(68, -8, .15 + swing * .75);
  seg(0, 0, -36, -8, black, 12);
  seg(0, 0, -36, -8, wood, 6);
  path('M-48 -23L-30 -19 -34 4 -52 0Z', oak, black, 5);
  pop();
  if (swing < -.93) for (const [X, Y] of [[17, -19], [40, -22], [47, -10]]) seg(28, -10, X, Y, paper, 3);
  pop();
}
