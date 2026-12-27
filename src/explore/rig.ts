import { brushes, type Ctx } from '../study/ink';
import { black, deep, navy, paper, gold, teal, sea, red, wood, oak } from '../decks/palette';
import { gleam } from '../study/woodcut';
import { W, type Hull, type Vessel } from './ships';

// The shrouds stop at the back rail. The centres of the masts are between
// stations so even the deeply raked gaff leaves the walking lane free.
interface Mast {
  x: number;
  height: number;
  scale: number;
}
const rig: Record<Hull, Mast[]> = {
  sloop: [{ x: 451, height: 658, scale: 0.88 }],
  brigantine: [
    { x: 435, height: 810, scale: 1 },
    { x: 900, height: 677, scale: 0.75 },
  ],
  frigate: [
    { x: 425, height: 751, scale: 0.74 },
    { x: 895, height: 995, scale: 1.15 },
    { x: 1350, height: 829, scale: 0.85 },
  ],
};
const flax = '#edbc76',
  sunlight = '#fff8ce',
  amber = '#d8893a';
export const burgundy = '#992332',
  indigo = '#30294f';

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

// Marks remain coherent on the different aspect ratios of each sail.
function crest(c: Ctx, id: Hull) {
  const { dot, path, fill, line } = brushes(c);
  if (id === 'brigantine') {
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

function square(c: Ctx, x: number, y: number, width: number, height: number, id: Hull, mark = false) {
  const { group, pop, seg, path, line, fill, dot } = brushes(c);
  const stripe = id === 'frigate' ? burgundy : sea;
  const outline = id === 'frigate' ? indigo : teal;
  group(x, y, -0.035, width / 600, height / 255);
  seg(-296, 0, 296, 0, black, 24);
  seg(-291, -3, 292, -3, wood, 10);
  seg(-290, -6, 292, -6, flax, 3);
  const cloth = c.createLinearGradient(-263, 0, 226, 190);
  [flax, paper, sunlight, paper, flax].forEach((col, i) => cloth.addColorStop(i / 4, col));
  path('M-247 6Q-257 152 -304 241Q-144 194 -45 237Q87 273 279 211Q218 129 238 6Z', cloth, black, 8);
  fill('M-242 10H229L218 51 191 30 76 25 133 17 -95 24 -205 35 -223 67Z', '#eda75b');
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
    line(`M${x} 19Q${x - 19} 128 ${x + Math.round(0.19 * x)} ${hem}`, '#a55c3a52', 2);
  }
  fill(
    'M-279 227L-218 192 -232 210 -174 201 -148 180 -159 203 -107 211 -91 189 -97 211 -18 228Q102 251 240 212Q61 272 -67 225Q-159 194 -279 227Z',
    amber,
  );
  line('M-278 230Q-137 197 -43 233Q107 269 261 211', outline, 6);
  for (let i = 0; i < 15; i++) {
    const x = -232 + i * 33;
    seg(x, -9, x - 1, 15, black, 5);
    dot(x - 1, 12, 2, gold);
  }
  if (mark) {
    group(-12, 126, 0, ((height / width) * 600) / 255, 1);
    crest(c, id);
    pop();
  }
  pop();
}

function gaff(c: Ctx, sloop: boolean) {
  const { group, pop, seg, fill, path, line } = brushes(c);
  group(sloop ? 451 : 425, -223, 0, sloop ? 1 : 0.83, sloop ? 1 : 0.85);
  // A four-cornered mainsail hung from an angled yard. The boom is
  // carried by a topping lift extending from the masthead.
  line(sloop ? 'M0 -422L-572 -377 -617 -111' : 'M0 -600L-572 -377 -617 -111', black, 6);
  line('M-570 -369L-535 -388 -523 -370M-611 -112L-577 -138 -555 -99', gold, 4);
  seg(-603, -381, -3, -287, black, 23);
  seg(-598, -383, -4, -290, wood, 10);
  seg(-603, -111, -14, 2, black, 21);
  seg(-598, -113, -13, 0, wood, 8);
  path('M-569 -369L-18 -280 -19 -5Q-287 -121 -648 -112Q-507 -207 -569 -369Z', paper, black, 10);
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
  pop();
}

function jib(c: Ctx, m: Mast, width: number, id: Hull) {
  const { group, pop, path, fill, line } = brushes(c);
  group(m.x + 30, -m.height + 120, 0, (width + 160 - m.x) / 568, (m.height - 345) / 345);
  path('M5 0Q141 128 530 337Q334 267 43 329Q75 141 5 0Z', paper, black, 8);
  fill(
    'M27 40Q136 141 410 298L341 288Q144 180 60 103L98 292 57 310Q73 154 27 40Z',
    id === 'frigate' ? burgundy : sea,
  );
  fill('M74 72Q207 190 475 312L439 305 122 116Z', gold);
  line('M112 151Q188 202 266 255M157 226L212 264M156 288L124 176', flax, 3);
  pop();
}

export function rigging(c: Ctx, ship: Vessel) {
  const { seg, line } = brushes(c);
  const width = ship.cols * W;
  const masts = rig[ship.id];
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
  jib(c, masts[masts.length - 1], width, ship.id);
  if (ship.id === 'sloop') {
    gaff(c, true);
  } else if (ship.id === 'brigantine') {
    square(c, 900, -610, 401, 143, ship.id);
    square(c, 900, -461, 551, 222, ship.id);
    square(c, 435, -716, 502, 172, ship.id);
    square(c, 435, -549, 782, 296, ship.id, true);
  } else {
    gaff(c, false);
    square(c, 425, -688, 426, 148, ship.id);
    square(c, 1350, -730, 460, 179, ship.id);
    square(c, 1350, -545, 647, 270, ship.id);
    square(c, 895, -902, 450, 173, ship.id);
    square(c, 895, -739, 607, 211, ship.id);
    square(c, 895, -542, 814, 296, ship.id, true);
  }
  for (const m of masts) lookout(c, m);
}

export function pennants(c: Ctx, id: Hull, time: number) {
  const { group, pop, path, fill, line } = brushes(c);
  for (const { x, height, scale } of rig[id]) {
    group(x, -height + 7, 0, scale);
    const a = 12 * Math.sin(time * 3 + x),
      b = 14 * Math.sin(time * 3 - 1.2 + x);
    const colour = id === 'frigate' ? burgundy : id === 'sloop' ? gold : red;
    path(
      `M-7 0Q-65 ${a - 12} -145 -8L-271 ${b - 25} -212 ${b + 8} -269 ${b + 38}Q-166 ${a + 48} -120 ${a + 40}L-7 54Z`,
      colour,
      black,
      6,
    );
    fill(`M-9 7L-141 ${a + 5} -234 ${b - 16} -152 ${a + 16}Z`, id === 'sloop' ? red : gold);
    line('M-17 -1V53', paper, 4);
    pop();
  }
}
