import { brushes, type Ctx } from '../study/ink';
import { gun } from '../study/woodcut';
import { black, deep, slate, mist, paper, gold, wood, oak, red } from '../decks/palette';
import { fixture, hawser, lamp, pin, wheel } from '../decks/props';
import { drill, fittings } from '../decks/interior-state';
import { rigging, wardLight } from '../decks/gun-deck';
import { cargoLash, infirmary, pumpStroke } from '../decks/hold';
import { deckTools, lamps, stay, type BayOptions } from './bays';
import { glint, kettle, keys, stroke } from './chambers';
import { damageStep, floodLine, gunKick, kickTime, output, ramming, ready, sickBay, type BayState, type Step } from './bay-state';
import { breachBefore, breachBehind, captured, fireBefore, fireBehind, flood, hoisted, mend } from './hazards';
import { crack, gash, gloom, splinters, wreck } from './wreckage';
import { rehang } from './landmarks';
import { H, W, type Bay, type Kind, type Vessel } from './ships';

const feet = 193.12;
type Layer = (c: Ctx, ship: Vessel, bay: Bay, s: BayState, t: number, quiet: boolean, options?: BayOptions) => void;

// Keep a machine out of the box it came from. Used for a part that has come off.
function without(c: Ctx, hole: string) {
  c.clip(new Path2D('M-900 -900H1400V1400H-900Z' + hole), 'evenodd');
}

// Cut a wedge between two spokes, with ragged ends where the rim gave way.
function wedge(from: number, to: number) {
  const at = (r: number, a: number) => (r * Math.sin(a)).toFixed(1) + ' ' + (-r * Math.cos(a)).toFixed(1);
  let d = 'M' + at(19, from) + 'L' + at(44, from) + 'L' + at(52, from + .13) + 'L' + at(58, from - .04) + 'L' + at(66, from + .08);
  for (let a = from + .1; a < to; a += .2) d += 'L' + at(105, a);
  return d + 'L' + at(66, to + .08) + 'L' + at(58, to - .04) + 'L' + at(52, to + .13) + 'L' + at(44, to) + 'L' + at(19, to) + 'Z';
}
const eighth = Math.PI / 8;
const bites = ['', wedge(eighth, 3 * eighth), wedge(eighth, 5 * eighth), wedge(-eighth, 7 * eighth)];

function helm(c: Ctx, step: Step, t: number) {
  const { group, pop, path } = brushes(c);
  group(262, feet);
  if (!step) fixture(c, 0, t);
  else {
    if (step === 3) {
      group(-92, -8, -.25 * Math.PI - .12, .78);
      c.clip(new Path2D(bites[3]));
      wheel(c, 0, 0, 79, 0);
      pop();
    }
    path('M-44 0L-24 -98 20 -98 46 0Z', oak, black, 6);
    group(step > 1 ? -5 : 0, step > 1 ? -80 : -88, Math.sin(t) * .28 + (step > 1 ? .2 : 0));
    without(c, bites[step]);
    wheel(c, 0, 0, 79, 0);
    pop();
    crack(c, step > 1 ? 4 : -14, -30, step > 1 ? 1.05 : .8);
    if (step >= 2) splinters(c, step === 2 ? 70 : 60, .8);
  }
  pop();
}

function bell(c: Ctx, ship: Vessel, step: Step, t: number) {
  const { group, pop, line } = brushes(c);
  // The upper stay runs to the mainmast, behind the beam of the frame.
  group();
  without(c, 'M195 38H353V64H195Z');
  if (step < 2) hawser(c, stay(ship), 6);
  else for (const end of ship.id === 'frigate' ?
    ['M346 52Q370 62 368 92L361 108M368 92L378 106', 'M445 12Q424 30 425 56L417 72M425 56L434 71'] :
    ['M201 52Q178 62 180 92L170 106M180 92L187 108', 'M-15 16Q7 32 6 58L-3 73M6 58L14 74']) {
    line(end, black, 10);
    line(end, '#d69648', 5);
  }
  pop();
  if (step >= 1) crack(c, 233, 116, .95);
  if (step >= 2) crack(c, 313, 126, 1.1, .3);
  if (step < 2) deckTools(c, 'rigging', t);
  else {
    const [x, y, a] = step === 2 ? [14, 16, .62] : [-64, 112, 1.5];
    group(273 + x, 61 + y, a);
    c.translate(-273, -61);
    deckTools(c, 'rigging', 0);
    pop();
  }
  if (step === 3) { gash(c, 283, 50, .95); splinters(c, 332, .8); }
}

/** The iron leaves its mount with the shot, and lies there again once it is loaded. */
function bowGun(c: Ctx, s: BayState, step: Step, t: number) {
  const { group, pop, line } = brushes(c), loaded = s.charge >= 1;
  group(262, feet);
  if (step < 2) {
    fixture(c, 2, t, loaded);
    if (step) { crack(c, 26, -30, .95); line('M36 -132L52 -140M36 -132L48 -124', paper, 3); }
  } else {
    group(0, -40, step === 2 ? .2 : .5);
    c.translate(0, 40);
    without(c, step === 2 ? 'M30 -170H150V-128L64 -120 24 -108Z' : 'M20 -170H190V-58H52L38 -92Z');
    fixture(c, 2, 0, loaded);
    pop();
    line('M20 -118Q-4 -86 -14 -52', black, 9);
    line('M20 -118Q-4 -86 -14 -52', '#f4c576', 4);
    crack(c, -14, -30, 1.1);
    if (step === 3) { gash(c, 22, -48, .8); splinters(c, 104, .85); }
  }
  pop();
}

// A slow match on a linstock. It smokes and stands by the breech of a loaded gun.
function match(c: Ctx, x: number, y: number, t: number) {
  const { seg, dot, line } = brushes(c);
  seg(x - 15, y + 48, x, y, black, 9);
  seg(x - 15, y + 48, x, y, wood, 4);
  dot(x, y - 3, 7, black);
  dot(x, y - 3, 4.4, red);
  dot(x, y - 4, 2.2, gold);
  const s = 3 * Math.sin(t * 2.4);
  line('M' + x + ' ' + (y - 13) + 'q' + (5 + s) + ' -7 0 -14t' + s + ' -12', '#d8e4d6', 2.6);
}

// The rammer drives the charge home while the gun is inboard.
function rammer(c: Ctx, x: number, y: number, s: BayState, t: number) {
  if (!ramming(s)) return;
  const { seg, path } = brushes(c);
  const out = s.staffed ? 24 + 15 * Math.cos(t * 5) : 8;
  seg(x - 14, y, x + out, y, black, 11);
  seg(x - 14, y, x + out, y, '#cf9851', 5);
  path('M' + (x + out) + ' ' + (y - 9) + 'h9v18h-9Z', wood, black, 4);
}

function broadside(c: Ctx, s: BayState, step: Step, t: number, quiet: boolean) {
  const { group, pop, dot, line } = brushes(c);
  const kick = gunKick(s, quiet);
  if (step >= 2) {
    dot(290, 181, 112, black, 9);
    // Off its truck. A lost wheel first, then the whole gun on its nose.
    group(232, 168, step === 2 ? -.1 : .17);
    c.translate(-232, -168 + (step === 3 ? 6 : 0));
  }
  group(6, -32, 0, .47);
  if (step < 2) gun(c, kickTime(kick));
  else {
    group();
    without(c, step === 2 ? 'M430 340H546V480H430Z' : 'M632 340H748V480H632Z');
    // Leave the level shadow out of the tilted gun.
    const wheelAt = step === 2 ? 690 : 488;
    c.clip(new Path2D('M-900 -900H1400V424H-900ZM' + (wheelAt - 58) + ' 400a58 58 0 1 1 116 0a58 58 0 1 1 -116 0Z'));
    gun(c, kickTime(kick));
    pop();
  }
  pop();
  rammer(c, 383 - kick * .47, 111, s, t);
  if (step) crack(c, 292 - kick * .47, 122, step > 1 ? 1.15 : .85, .7);
  if (step >= 2) pop();
  if (step >= 2) {
    group(step === 2 ? 196 : 350, 184, 0, 1, .42);
    wheel(c, 0, 0, 40, .3, false);
    pop();
    hawser(c, 'M262 160Q250 190 296 188', 5);
  }
  if (step === 3) splinters(c, 250);
  if (ready(s)) match(c, 220, 86, t);
  if (kick > 50 && s.recoil !== null && s.recoil < .5) {
    // The breech rope snaps tight and holds the carriage.
    line('M212 146L166 128M212 152L170 162', black, 9);
    line('M212 146L166 128M212 152L170 162', paper, 4);
    dot(165, 128, 5, black);
    dot(169, 163, 5, black);
  }
}

function deckGun(c: Ctx, s: BayState, step: Step, t: number, quiet: boolean) {
  const { group, pop, line } = brushes(c);
  const kick = gunKick(s, quiet) * .55;
  const tight = kick > 28;
  const rope = tight ? 'M204 166L' + (212 - kick) + ' 118' : 'M204 166Q178 160 ' + (208 - kick) + ' 118';
  line(rope, black, 11);
  line(rope, tight ? paper : '#d69648', 5);
  group(274, 110, step === 2 ? .3 : step === 3 ? .52 : 0);
  if (step === 3) c.translate(0, 26);
  c.translate(-274 - kick, -110 + kick * .1);
  deckTools(c, 'deckgun', ready(s) && s.staffed ? t : 0);
  if (ramming(s)) {
    group(407, 92, -.13);
    rammer(c, 0, 0, s, t);
    pop();
  }
  if (step) crack(c, 294, 102, step > 1 ? 1.25 : 1, .4);
  pop();
  if (step >= 2) { crack(c, 304, 158, 1.1, 1.2); splinters(c, step === 2 ? 200 : 384, .8); }
  if (step === 3) {
    gash(c, 232, 140, .9);
    group(166, 186, 0, 1, .42);
    wheel(c, 0, 0, 34, .3, false);
    pop();
  }
  if (ready(s)) match(c, 214, 82, t);
}

function winch(c: Ctx, s: BayState, step: Step, t: number) {
  const { group, pop, line, path } = brushes(c);
  const state = { ...drill, tension: output(s), torn: step ? 1 - s.health / 100 : 0 };
  if (step < 3) {
    rigging(c, s.staffed ? t : 0, state);
    // With nothing pulling, the fall slumps over the drum and onto the deck.
    if (state.tension < .45) {
      hawser(c, 'M350 100Q366 152 338 172Q296 200 276 172Q264 142 290 116', 6);
      hawser(c, 'M134 62Q104 92 124 124Q134 138 152 128', 6);
    }
    if (step === 2) {
      path('M161 70L183 86 178 112 191 131 164 118 168 94Z', black, oak, 3);
      crack(c, 318, 132, 1.1, .5);
    }
    return;
  }
  const { x, y } = fittings.winch;
  const drum = 'M' + (x - 47) + ' ' + y + 'a47 47 0 1 0 94 0a47 47 0 1 0 -94 0Z';
  group();
  without(c, drum);
  rigging(c, 0, state);
  pop();
  gash(c, 318, 142, .8);
  group(x + 26, 180, 0, 1, .34);
  c.translate(-x, -y);
  c.clip(new Path2D(drum));
  rigging(c, 0, state);
  pop();
  path('M160 66L186 88 176 108 196 134 168 126 150 138 163 96Z', black, oak, 3);
  path('M252 70L238 92 249 113 232 134 262 120Z', black, oak, 3);
  line('M308 128Q296 158 330 172', black, 11);
  line('M308 128Q296 158 330 172', '#d69648', 5);
}

function pump(c: Ctx, s: BayState, step: Step, t: number, quiet: boolean) {
  const { group, pop, line, dot } = brushes(c);
  const state = { ...drill, pump: output(s) * 1.6, water: s.water };
  if (step === 3) {
    group(187, 79, -.34);
    c.translate(-187, -71);
    pumpStroke(c, 0, { ...state, pump: 0, water: 0 });
    pop();
    line('M176 72L188 64 194 78', mist, 3);
    // A jury-rigged handle keeps a little water moving.
    if (state.pump) {
      group(212, 118, .3 * Math.sin(t * 5));
      brushes(c).seg(0, 0, 44, -18, black, 12);
      brushes(c).seg(0, 0, 44, -18, wood, 6);
      pop();
      pin(c, 212, 118, 7);
    }
    return;
  }
  // Reduced motion holds a working beam mid-stroke. A stopped one lies level.
  pumpStroke(c, !state.pump ? 0 : quiet ? .3 : t, state);
  if (step) line('M179 69L187 76 183 85 195 90', black, 3);
  if (step === 2 && state.pump) for (let i = 0; i < 3; i++) {
    const p = (t * 1.3 + i / 3) % 1;
    dot(350 - i * 3, 86 + p * 88, 4, black, 6);
    dot(350 - i * 3, 86 + p * 88, 2.4, mist, 4);
  }
}

function rowing(c: Ctx, s: BayState, step: Step, t: number) {
  const clock = s.staffed && output(s) ? t : 0;
  const { group, pop, path } = brushes(c);
  if (step < 2) {
    stroke(c, clock);
    if (step) { crack(c, 262, 198, .75, -.4); crack(c, 344, 142, .7, -.5); }
    return;
  }
  group();
  // The looms stay in the rowlocks. The blades are gone.
  without(c, (step === 3 ? 'M212 176L374 150 480 340H200Z' : 'M340 176L440 150 520 340H396Z'));
  stroke(c, step === 3 ? 0 : clock);
  pop();
  for (const x of step === 3 ? [254, 371] : [371]) path('M' + (x - 13) + ' 182L' + (x - 4) + ' 168 ' + (x + 1) + ' 188 ' + (x + 7) + ' 172 ' + (x + 13) + ' 178 ' + (x + 6) + ' 192 ' + (x - 6) + ' 194Z', '#e3a25a', black, 4);
}

function wardStone(c: Ctx, s: BayState, step: Step, t: number) {
  const { group, pop, line } = brushes(c);
  const { x, y } = fittings.focus;
  const works = output(s) > 0;
  wardLight(c, t, { ...drill, ward: s.ward, charging: works && s.staffed && s.ward < 1 });
  if (s.ward <= 0) {
    // The light falls to the floor as cold glass.
    group(x, y);
    const { path } = brushes(c);
    for (const [X, Y, a] of [[-46, 82, .2], [-14, 88, -.4], [26, 86, .5], [58, 80, -.1]]) {
      group(X, Y, a);
      path('M-12 5L-3 -13 13 4Z', slate, black, 4);
      line('M-7 3L-2 -7', mist, 2);
      pop();
    }
    pop();
  }
  if (!step) return;
  group(x, y - (s.ward > 0 ? 3 * Math.sin(t * 2) : 0));
  if (s.ward > 0) {
    line('M9 -42L1 -26 12 -14 4 -5', black, 5);
    if (step >= 2) line('M-30 -3L-15 9 -20 22 -4 31M31 -2L17 11 22 24', black, 5);
    if (step === 3) line('M-14 -30L3 -20 -6 -6M-2 47L4 31 -8 24', black, 6);
  }
  pop();
}

/** A mount on the open deck carries what the captain fitted there. */
const fitted = (bay: Bay, options?: BayOptions) => bay.row ? bay.kind : options?.look?.mounts[bay.id] ?? bay.kind;

/** Layer 2. Everything that turns, slides, burns down or breaks by itself. */
export const machinery: Layer = (c, ship, bay, s, t, quiet, options) => {
  const step = damageStep(s.health);
  const work = s.staffed && output(s) ? t : 0;
  switch (fitted(bay, options)) {
    case 'helm': helm(c, step, work); break;
    case 'rigging': bell(c, ship, step, work); break;
    case 'harpoon': bowGun(c, s, step, work); break;
    case 'deckgun': deckGun(c, s, step, t, quiet); break;
    case 'cannons': broadside(c, s, step, t, quiet); break;
    case 'sails': winch(c, s, step, t); break;
    case 'ward': wardStone(c, s, step, t); break;
    case 'pumps': pump(c, s, step, t, quiet); break;
    case 'oars': if (!options?.look) rowing(c, s, step, t); break;
    case 'cargo':
      cargoLash(c, [0, .1, .42, .9][step]);
      if (options?.landmarks) rehang(c, ship, bay);
      break;
  }
};

/** Layer 1. Broken fittings and the shadow over a room that has lost its lamp. */
export const backdrop: Layer = (c, ship, bay, s, _t, _quiet, options) => {
  const step = damageStep(s.health);
  if (!step || !bay.row) return;
  c.drawImage(debris(ship, bay, step, !!options?.landmarks), -10, -20, W + 20, H + 40);
};

// Nothing in this layer moves, so each damaged bay is painted once per step,
// at about the resolution of the hull underneath it.
interface Plate { step: Step; landmarks: boolean; canvas: HTMLCanvasElement }
const painted = new WeakMap<Vessel, Map<number, Plate>>();
const grain = 1.3;
function debris(ship: Vessel, bay: Bay, step: Step, landmarks: boolean) {
  let plates = painted.get(ship);
  if (!plates) painted.set(ship, plates = new Map());
  const old = plates.get(bay.id);
  if (old && old.step === step && old.landmarks === landmarks) return old.canvas;
  const canvas = old?.canvas ?? document.createElement('canvas');
  // Setting the size also clears the last step and resets the brush.
  canvas.width = (W + 20) * grain;
  canvas.height = (H + 40) * grain;
  const c = canvas.getContext('2d')!;
  c.scale(grain, grain);
  c.translate(10, 20);
  c.lineJoin = c.lineCap = 'round';
  wreck(c, ship, bay, step, { landmarks });
  gloom(c, step);
  if (step > 1 && landmarks) rehang(c, ship, bay);
  plates.set(bay.id, { step, landmarks, canvas });
  return canvas;
}

// The hearth and the vapour over it are scenery. Water or wreckage ends both.
const cold = (bay: Bay, s: BayState, step: Step) => step > 1 || (floodLine(bay, s.water) ?? 999) < 166;

/** Layer 3. Lamps, sick bay and idle sparkle. None of it moves like a fire. */
export const light: Layer = (c, ship, bay, s, t) => {
  const { group, pop, path, seg } = brushes(c);
  const step = damageStep(s.health), spot = lamps[bay.kind];
  if (spot) {
    const [x, y] = spot;
    if (step < 3 && (floodLine(bay, s.water) ?? 999) > y + 16) lamp(c, x, y, .65);
    else {
      group(x, y, step === 3 ? .4 : 0, .65);
      path('M-16 -17L-8 -24 7 -24 16 -17 12 19 -11 19Z', oak, black, 4);
      path('M-12 -12H11L6 12H-7Z', deep, null);
      seg(-16, -15, 16, -15, black, 4);
      if (step === 3) seg(-6, -9, 4, 8, mist, 2);
      pop();
    }
  }
  const mode = sickBay(ship, bay, s);
  if (mode) {
    // The same cross as the voyage, over the cot where there is one.
    group();
    c.beginPath();
    c.rect(17, 5, W - 34, 184);
    c.clip();
    if (bay.kind === 'infirmary') {
      if (step === 3) { c.translate(241, 13); c.rotate(.24); c.translate(-241, -13); }
      const { x, y } = fittings.locker;
      group(275 - x * 1.3, 53 - y * 1.3, 0, 1.3);
      infirmary(c, t, mode);
      pop();
    } else infirmary(c, t, mode);
    pop();
  }
  if (bay.kind === 'galley') {
    if (!cold(bay, s, step)) kettle(c, t);
    else if (step < 2) path('M224 175V146Q265 112 320 146V175Z', '#0a1123e0', null);
  }
  if (step < 2) switch (bay.kind) {
    case 'brig': keys(c, t); break;
    case 'cabin': glint(c, t, 329, 59); break;
    case 'armoury': glint(c, t, 373, 54); break;
    case 'cargo': glint(c, t, 327, 115); break;
  }
};

/** Layer 4. Hazards that belong behind people, and repairs under way. */
export const hazards: Layer = (c, ship, bay, s, t, _quiet, options) => {
  breachBehind(c, ship, bay, s, t);
  fireBehind(c, bay, s, t);
  if ((s.fire > .01 || s.breach > .01) && options?.landmarks) rehang(c, ship, bay);
  if (s.captured && !bay.row) hoisted(c, ship, bay, t, !!options?.landmarks);
  if (s.mending) mend(c, benches[bay.kind] ?? 236, 128, t, !options?.hands);
};
// Where the worker's hands are, beside the usual station.
const benches: Partial<Record<Kind, number>> = { sails: 292, ward: 228, pumps: 222, quarters: 262, cargo: 246 };

/** Layer 5. Low flames, splash, flood and colours. Faces stay clear of all but deep water. */
export const foreground: Layer = (c, ship, bay, s, t) => {
  fireBefore(c, bay, s, t);
  flood(c, ship, bay, s, t);
  breachBefore(c, ship, bay, s, t);
  if (s.captured && bay.row) captured(c, ship, bay, t);
};

function pass(layers: Layer[]): (...args: Parameters<Layer>) => void {
  return (c, ship, bay, s, time, quiet, options) => {
    const { group, pop } = brushes(c);
    group(bay.col * W, (bay.row - 1) * H);
    c.lineJoin = c.lineCap = 'round';
    for (const layer of layers) {
      c.save();
      layer(c, ship, bay, s, quiet ? 0 : time, quiet, options);
      c.restore();
    }
    pop();
  };
}

/**
 * Both take ship coordinates, like `drawTools`, over a hull painted with
 * `drawBays(c, ship, { live: true })`. Draw the crew between the two.
 */
export const drawBehind = pass([backdrop, machinery, light, hazards]);
export const drawFront = pass([foreground]);
