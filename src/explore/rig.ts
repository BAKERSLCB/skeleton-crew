import { skull } from '../decks/props';
import { brushes, type Ctx } from '../study/ink';
import { black, deep, navy, slate, paper, gold, teal, sea, red, wood, oak } from '../decks/palette';
import { gleam } from '../study/woodcut';
import type { CanvasState } from '../decks/weather-deck';
import { canvasRips, clothPatches, slackRope, tatters } from './rips';
import { W, type Hull, type Vessel } from './ships';

// The shrouds stop at the back rail. The centres of the masts are between
// stations so even the deeply raked gaff leaves the walking lane free.
interface Mast {
  x: number;
  height: number;
  scale: number;
  staysail?: number;
  yards: [y: number, width: number, height: number, crest?: boolean][];
}

// Heights and yard widths are measured in deck coordinates. Both explorers
// share the same gear, but the longer hulls carry more canvas between masts.
const compactCols = { sloop: 2, brigantine: 3, frigate: 4 };
const original: Record<keyof typeof compactCols, Mast[]> = {
  sloop: [{ x: 451, height: 658, scale: 0.88, yards: [] }],
  brigantine: [
    { x: 435, height: 810, scale: 1, yards: [[-716, 502, 172], [-549, 782, 296, true]] },
    { x: 900, height: 677, scale: 0.75, yards: [[-610, 401, 143], [-461, 551, 222]] },
  ],
  frigate: [
    { x: 425, height: 751, scale: 0.74, yards: [[-688, 426, 148]] },
    { x: 895, height: 995, scale: 1.15, yards: [[-902, 450, 173], [-739, 607, 211], [-542, 814, 296, true]] },
    { x: 1350, height: 829, scale: 0.85, yards: [[-730, 460, 179], [-545, 647, 270]] },
  ],
};
const wide: Record<Hull, Mast[]> = {
  sloop: [{ x: 435, height: 704, scale: 0.98, staysail: 865, yards: [] }],
  brigantine: [
    { x: 435, height: 875, scale: 1.12, yards: [[-777, 640, 208], [-576, 998, 340, true]] },
    { x: 1350, height: 759, scale: 0.93, yards: [[-682, 560, 171], [-510, 831, 266]] },
  ],
  frigate: [
    { x: 425, height: 806, scale: 0.85, staysail: 988, yards: [[-731, 566, 172]] },
    { x: 1345, height: 1043, scale: 1.19, yards: [[-943, 498, 178], [-773, 711, 206], [-576, 926, 338, true]] },
    { x: 1800, height: 856, scale: 0.93, yards: [[-776, 491, 201], [-573, 702, 308]] },
  ],
  galleon: [
    { x: 435, height: 932, scale: 0.97, yards: [[-843, 520, 157], [-695, 687, 183], [-516, 861, 271]] },
    { x: 1335, height: 1211, scale: 1.4, yards: [[-1094, 610, 191], [-912, 841, 260], [-661, 1100, 427, true]] },
    { x: 2250, height: 1040, scale: 1.13, yards: [[-943, 484, 185], [-766, 641, 207], [-565, 904, 313]] },
    { x: 2700, height: 798, scale: 0.86, yards: [[-724, 459, 185], [-542, 675, 284]] },
  ],
};
export function sailPlan({ id, cols }: Vessel): Mast[] {
  if (id !== 'galleon' && cols === compactCols[id]) return original[id];
  return wide[id];
}
const flax = '#edbc76',
  sunlight = '#fff8ce',
  amber = '#d8893a';
export const burgundy = '#992332',
  indigo = '#30294f',
  royal = '#243776',
  lapis = '#4265ad';

function mast(c: Ctx, m: Mast) {
  const { group, pop, dot, seg, path, line } = brushes(c);
  const top = -m.height;
  group(m.x);
  // Paired ratlines, metal stays and the tackles at the foot of the rig.
  for (const direction of [-1, 1]) {
    group(0, 0, 0, direction, 1);
    const start = 115 * m.scale,
      end = 207 * m.scale;
    for (const x of [start, end]) {
      seg(0, top + 83, x, -59, black, 8);
      seg(0, top + 83, x, -59, '#b5733e', 3);
      const tackle = (x * (-88 - top - 83)) / (-59 - top - 83);
      dot(tackle, -88, 12, black);
      dot(tackle, -88, 8, gold);
      dot(tackle, -88, 4, oak);
      seg(tackle - 4, -78, x - 3, -66, flax, 3);
      seg(tackle + 4, -78, x + 3, -66, flax, 3);
    }
    for (let y = -111; y > top + 110; y -= 33) {
      const f = (y - top - 83) / (-59 - top - 83);
      seg(start * f - 3, y, end * f + 3, y, black, 5);
    }
    pop();
  }
  path(`M-18 -29L-10 ${top}H10L18 -29Z`, oak, black, 6);
  line(`M-6 ${top}L-11 -31`, wood, 7);
  line(`M1 ${top}L-3 -31`, flax, 2);
  for (let y = -112; y > top; y -= 102) {
    seg(-21, y, 21, y, black, 19);
    seg(-19, y - 1, 19, y - 1, gold, 10);
    seg(-12, y - 2, -1, y - 2, paper, 4);
    dot(10, y, 2, black);
  }
  for (let j = 0; j < 5; j++) {
    seg(-26, -35 - 10 * j, 26, -42 - 10 * j, black, 12);
    seg(-24, -37 - 10 * j, 24, -44 - 10 * j, flax, 6);
  }
  dot(0, top, 15, black);
  dot(0, top - 2, 10, gold);
  dot(-3, top - 5, 4, sunlight);
  pop();
}

function lookout(c: Ctx, m: Mast) {
  const { group, pop, seg, path, fill } = brushes(c);
  group(m.x, -m.height, 0, m.scale);
  path('M-64 68H64L45 109H-45Z', oak, black, 7);
  fill('M-55 72H58L46 84H-48Z', wood);
  for (let x = -48; x <= 48; x += 24) seg(x, 71, x * 0.8, 105, black, 4);
  seg(-68, 66, 68, 66, black, 14);
  seg(-66, 63, 66, 63, gold, 6);
  seg(-51, 102, 51, 102, gold, 5);
  pop();
}

// Crownfall's winged death's-head. The crown heels to starboard, leaving one
// temple exposed. Repeat the same mark in gilt on the stern.
export function crownfall(c: Ctx) {
  const { group, pop, path, line, fill, dot } = brushes(c);
  for (const d of [-1, 1]) {
    group(0, 0, 0, d, 1);
    path('M39 4Q80 -8 147 -50L128 -13 97 -1 128 -7 108 17 85 19 103 23 82 40 39 33Z', gold, deep, 5);
    fill('M65 6L139 -40 119 -18Z M70 17L112 2 102 10Z', sunlight);
    fill('M53 19L87 30 73 37 44 27Z', amber);
    pop();
  }
  path('M-52 11Q-69 -46 -11 -49Q60 -58 54 9L48 19 52 35 32 44 25 78H-27L-32 44 -52 35 -47 19Z', paper, deep, 7);
  fill('M-48 7Q-52 -40 -8 -43L30 -39Q-30 -28 -41 9L-47 28Z', sunlight);
  fill('M31 -31L51 -12 49 9 40 18 44 31 22 39 17 74H-25L-28 62 12 61 16 32 33 22Z', flax);
  for (const d of [-1, 1]) {
    group(0, 0, 0, d, 1);
    fill('M8 8Q24 0 40 -4Q43 23 24 25Q7 25 8 8Z', deep);
    dot(29, 9, 4, red);
    line('M11 79L13 56', deep, 6);
    pop();
  }
  fill('M0 22L10 40 0 37 -10 40Z', deep);
  line('M0 79V55', deep, 6);
  group(10, -37, 0.21);
  path('M-45 13L-65 -45 -24 -25 -4 -67 19 -25 62 -53 45 12Q0 0 -45 13Z', gold, deep, 7);
  fill('M-50 -27L-38 3 28 -7 -34 -7Z M-14 -26L-4 -56 0 -40Z', sunlight);
  path('M0 -37L13 -21 0 -7 -13 -21Z', burgundy, deep, 4);
  dot(1, -25, 3, paper);
  line('M-41 12Q0 0 42 11', sunlight, 4);
  pop();
}

// Marks remain coherent on the different aspect ratios of each sail.
function crest(c: Ctx, id: Hull) {
  const { dot, path, fill, line } = brushes(c);
  if (id === 'galleon') {
    crownfall(c);
  } else if (id === 'brigantine') {
    dot(0, -64, 22, navy);
    dot(0, -64, 10, paper);
    fill(
      'M-9 -50H9L11 -24H36V-11H12L14 50Q47 48 65 24L48 23 87 -3 86 45 73 33Q48 64 0 84Q-50 62 -73 33L-87 45 -87 -3 -48 23 -65 24Q-44 49 -14 50L-12 -11H-36V-24H-10Z',
      navy,
    );
    gleam(c, 0, 15, 14, teal);
  } else if (id === 'frigate') {
    // A storm cloud with a bolt through it, topped by a three-point crown.
    path('M-75 -35L-91 -80 -35 -56 0 -96 37 -56 91 -80 75 -35Z', burgundy, deep, 5);
    dot(0, -65, 9, gold);
    fill('M-15 -26H85L58 -9H31L14 10H45L-53 96 -26 34H-57Z', indigo);
    fill(
      'M-54 -22H-25L-38 -1H-76L-118 -14 -93 -14 -138 -38Z M-43 9L-54 26 -92 11Z M49 18L64 6 116 -4 90 14 73 14 51 30Z',
      burgundy,
    );
    line('M-6 -14H39L-3 23H18L-32 67 -11 23H-32Z', gold, 6);
  } else {
    // Kestrel with wings swept back.
    fill(
      'M-121 -87Q-9 -74 26 -14Q66 -53 110 -22Q131 -20 139 -6Q87 -11 66 16L-53 69 -12 30 -116 59 -57 13 -87 1 -44 -3 -112 -37 -55 -28Z',
      deep,
    );
    fill('M-89 -66L4 -23 -24 -22Z M-59 11L68 -15 25 9Z', sea);
    dot(91, -21, 5, gold);
  }
}

function square(c: Ctx, x: number, y: number, width: number, height: number, id: Hull, mark = false, enemy = false,
  state: CanvasState = 'sound', flip: 1 | -1 = 1) {
  const { group, pop, seg, path, line, fill, dot } = brushes(c);
  const gilt = id === 'galleon';
  const silk = gilt && mark;
  const stripe = enemy ? burgundy : gilt ? (silk ? gold : royal) : id === 'frigate' ? burgundy : sea;
  const outline = enemy ? red : gilt ? (silk ? paper : gold) : id === 'frigate' ? indigo : teal;
  const cant = state === 'lost' ? .06 * flip : state === 'torn' ? .02 * flip : 0;
  group(x, y, cant - 0.035, width / 600, height / 255);
  seg(-296, 0, 296, 0, black, 24);
  seg(-291, -3, 292, -3, wood, 10);
  seg(-290, -6, 292, -6, flax, 3);
  const cloth = c.createLinearGradient(-263, 0, 226, 190);
  const colours = enemy ? [black, '#25354b', '#30435a', '#172b40', black] : silk ? [deep, royal, lapis, royal, deep] : [flax, paper, sunlight, paper, flax];
  colours.forEach((col, i) => cloth.addColorStop(i / 4, col));
  const tint = enemy ? slate : silk ? lapis : amber;
  if (state === 'lost') {
    tatters(c, 'square', flip, cloth, [stripe, tint]);
    slackRope(c, 'square', flip);
    pop();
    return;
  }
  const body = 'M-247 6Q-257 152 -304 241Q-144 194 -45 237Q87 273 279 211Q218 129 238 6Z';
  const mend = state === 'torn' ? canvasRips(c, 'square', flip, body, cloth, [tint, enemy ? burgundy : tint], mark) : undefined;
  path(body, cloth, black, 8);
  fill('M-242 10H229L218 51 191 30 76 25 133 17 -95 24 -205 35 -223 67Z', enemy ? '#532636' : silk ? deep : '#eda75b');
  fill(
    'M-232 9H-195Q-210 172 -249 223L-284 230Q-237 140 -232 9Z M156 9H198Q195 160 246 218L195 229Q148 118 156 9Z',
    stripe,
  );
  fill(
    'M-192 10L-186 10Q-195 143 -223 207L-238 215Q-199 135 -192 10Z M144 11H150Q140 111 181 221L168 224Q140 123 144 11Z',
    outline,
  );
  for (let x = -144; x <= 129; x += 43) {
    const hem = x < -69 ? 211 : 236;
    line(`M${x} 19Q${x - 19} 128 ${x + Math.round(0.19 * x)} ${hem}`, silk ? '#11133f73' : '#a55c3a52', 2);
  }
  fill(
    'M-279 227L-218 192 -232 210 -174 201 -148 180 -159 203 -107 211 -91 189 -97 211 -18 228Q102 251 240 212Q61 272 -67 225Q-159 194 -279 227Z',
    enemy ? burgundy : silk ? deep : amber,
  );
  line('M-278 230Q-137 197 -43 233Q107 269 261 211', outline, 6);
  for (let i = 0; i < 15; i++) {
    const x = -232 + i * 33;
    seg(x, -9, x - 1, 15, black, 5);
    dot(x - 1, 12, 2, gold);
  }
  if (gilt) {
    for (let i = 0; i < 4; i++) {
      for (const d of [-1, 1]) {
        group(d * (196 + 2.8 * i * i) - 18, 45 + i * 48, -0.09 * d * i);
        fill('M0 -16L9 0 0 16 -9 0Z', silk ? royal : gold);
        pop();
      }
    }
  }
  if (mark) {
    group(-12, 126, 0, ((height / width) * 600) / 255, 1);
    if (enemy) {
      skull(c, 0, 5, 1.59, paper, black);
      seg(-42, -12, -22, -6, red, 7);
      seg(42, -12, 22, -6, red, 7);
    } else crest(c, id);
    pop();
  }
  if (mend) {
    mend();
    slackRope(c, 'square', flip);
  }
  if (state === 'patched') clothPatches(c, 'square', flip, enemy || silk ? [silk ? gold : burgundy, slate, paper] : [amber, stripe, deep], mark);
  pop();
}

const gaffFrame = (m: Mast, sloop: boolean) =>
  ({ y: -223, sx: sloop ? 1 : 0.83, sy: sloop ? (m.height - 236) / 422 : (m.height - 241) / 600 });
const hasGaff = (id: Hull) => id === 'sloop' || id === 'frigate';
/** The middle of the largest sail on a mast, in ship coordinates. */
export function sailCentre(ship: Vessel, index: number) {
  const m = sailPlan(ship)[index];
  if (!index && hasGaff(ship.id)) {
    const { y, sx, sy } = gaffFrame(m, ship.id === 'sloop');
    return { x: m.x - 307 * sx, y: y - 218 * sy };
  }
  const [y, , height] = m.yards.reduce((a, b) => b[1] * b[2] > a[1] * a[2] ? b : a);
  return { x: m.x, y: y + height / 2 };
}

function gaff(c: Ctx, m: Mast, sloop: boolean, state: CanvasState = 'sound') {
  const { group, pop, seg, fill, path, line } = brushes(c);
  const { y, sx, sy } = gaffFrame(m, sloop);
  group(m.x, y, 0, sx, sy);
  // A four-cornered mainsail hung from an angled yard. The boom is
  // carried by a topping lift extending from the masthead.
  line(sloop ? 'M0 -422L-572 -377 -617 -111' : 'M0 -600L-572 -377 -617 -111', black, 6);
  line('M-570 -369L-535 -388 -523 -370M-611 -112L-577 -138 -555 -99', gold, 4);
  seg(-603, -381, -3, -287, black, 23);
  seg(-598, -383, -4, -290, wood, 10);
  seg(-603, -111, -14, 2, black, 21);
  seg(-598, -113, -13, 0, wood, 8);
  if (state === 'lost') {
    tatters(c, 'gaff', 1, paper, [sloop ? sea : burgundy, amber]);
    slackRope(c, 'gaff', 1);
    pop();
    return;
  }
  const body = 'M-569 -369L-18 -280 -19 -5Q-287 -121 -648 -112Q-507 -207 -569 -369Z';
  const mend = state === 'torn' ? canvasRips(c, 'gaff', 1, body, paper, [amber, amber]) : undefined;
  path(body, paper, black, 10);
  fill('M-551 -361L-21 -276 -21 -266 -428 -320 -545 -337Z', flax);
  fill(
    'M-538 -360L-482 -350Q-446 -212 -546 -119L-612 -117Q-490 -222 -538 -360Z M-131 -297L-67 -286Q-56 -108 -71 -32L-136 -55Q-113 -168 -131 -297Z',
    sloop ? sea : burgundy,
  );
  line('M-473 -346Q-437 -219 -531 -118M-153 -300Q-143 -163 -168 -62', sloop ? teal : indigo, 7);
  fill('M-516 -146Q-226 -152 -28 -27Q-283 -121 -559 -119L-468 -188Z', flax);
  for (let x = -440; x < -145; x += 50) {
    line(`M${x} ${-275 + x * 0.16}q30 107 -30 ${245 + x * 0.09}`, '#a65b414d', 2);
  }
  for (let i = 0; i < 14; i++) seg(-555 + i * 40, -382 + i * 6.32, -560 + i * 40, -351 + i * 6.32, black, 5);
  group(-307, -218, 0.08, 0.97);
  if (sloop) crest(c, 'sloop');
  else {
    gleam(c, 0, 0, 89, burgundy);
    gleam(c, 0, 0, 46, gold);
  }
  pop();
  if (mend) {
    mend();
    slackRope(c, 'gaff', 1);
  }
  if (state === 'patched') clothPatches(c, 'gaff', 1, [amber, sloop ? sea : burgundy, deep]);
  pop();
}

function jib(c: Ctx, m: Mast, tack: number, id: Hull, state: CanvasState = 'sound') {
  const { group, pop, path, fill, line } = brushes(c);
  group(m.x + 30, -m.height + 120, 0, (tack - m.x) / 568, (m.height - 345) / 345);
  const colour = id === 'galleon' ? royal : id === 'frigate' ? burgundy : sea;
  if (state === 'lost') {
    tatters(c, 'jib', 1, paper, [colour, amber]);
    slackRope(c, 'jib', 1);
    pop();
    return;
  }
  const body = 'M5 0Q141 128 530 337Q334 267 43 329Q75 141 5 0Z';
  const mend = state === 'torn' ? canvasRips(c, 'jib', 1, body, paper, [amber, amber]) : undefined;
  path(body, paper, black, 8);
  fill(
    'M27 40Q136 141 410 298L341 288Q144 180 60 103L98 292 57 310Q73 154 27 40Z',
    colour,
  );
  fill('M74 72Q207 190 475 312L439 305 122 116Z', gold);
  line('M112 151Q188 202 266 255M157 226L212 264M156 288L124 176', flax, 3);
  mend?.();
  if (state === 'patched') clothPatches(c, 'jib', 1, [amber, colour, deep]);
  pop();
}

/** One canvas state per mast, stern to bow. Omit them for whole sails. */
export function rigging(c: Ctx, ship: Vessel, canvas: CanvasState[] = []) {
  const { seg, line } = brushes(c);
  const width = ship.cols * W;
  const masts = sailPlan(ship);
  for (const [i, m] of masts.entries()) {
    const next = masts[i + 1];
    if (next)
      line(
        `M${m.x} ${41 - m.height}q${(next.x - m.x) / 2} 137 ${next.x - m.x} ${m.height - next.height}`,
        black,
        5,
      );
    else seg(m.x, 49 - m.height, width + 199, -126, black, 7);
    if (i === 0) seg(-123, -117, m.x, 30 - m.height, black, 6);
    mast(c, m);
  }
  jib(c, masts[masts.length - 1], width + 160, ship.id, canvas[masts.length - 1]);
  if (hasGaff(ship.id)) {
    const aft = masts[0];
    // A second staysail fills the extra bay between the gaff and the bow
    // (sloop) or main course (frigate).
    const tack = aft.staysail;
    if (tack) {
      seg(aft.x, 100 - aft.height, tack, -64, black, 5);
      jib(c, aft, tack, ship.id, canvas[0]);
    }
    gaff(c, aft, ship.id === 'sloop', canvas[0]);
  }
  // Set the main course last so the crest stays clear of overlapping sails.
  const main = masts.find(m => m.yards.some(([, , , mark]) => mark));
  const setYards = (m: Mast) => {
    const i = masts.indexOf(m);
    for (const [j, [y, w, h, mark]] of m.yards.entries())
      square(c, m.x, y, w, h, ship.id, mark, ship.enemy, canvas[i], (i + j) % 2 ? -1 : 1);
  };
  for (const m of masts) if (m !== main) setYards(m);
  if (main) setYards(main);
  for (const m of masts) lookout(c, m);
}

export function pennants(c: Ctx, ship: Vessel, time: number) {
  const { id } = ship;
  const { group, pop, path, fill, line } = brushes(c);
  for (const { x, height, scale } of sailPlan(ship)) {
    group(x, -height + 7, 0, scale);
    const a = 12 * Math.sin(time * 3 + x),
      b = 14 * Math.sin(time * 3 - 1.2 + x);
    const colour = id === 'galleon' ? royal : id === 'frigate' ? burgundy : id === 'sloop' ? gold : red;
    path(
      `M-7 0Q-65 ${a - 12} -145 -8L-271 ${b - 25} -212 ${b + 8} -269 ${b + 38}Q-166 ${a + 48} -120 ${a + 40}L-7 54Z`,
      colour,
      black,
      6,
    );
    fill(`M-9 7L-141 ${a + 5} -234 ${b - 16} -152 ${a + 16}Z`, id === 'sloop' ? red : gold);
    if (id === 'galleon') {
      line(`M-12 47Q-86 ${a + 21} -158 ${a + 36}L-237 ${b + 32}`, gold, 6);
      gleam(c, -63, 23 + a / 2, 15, paper);
    }
    line('M-17 -1V53', paper, 4);
    pop();
  }
}
