import { brushes, type Ctx } from '../study/ink';
import { gleam } from '../study/woodcut';
import { black, deep, navy, slate, sea, teal, mist, paper, gold, wood, oak, rust, red } from '../decks/palette';
import { pin, porthole, keg, skull } from '../decks/props';

// The frigate adds rooms behind the same walk line as the battle. Place the
// recognisable part of each scene to the right of the crew and the ladder.
export function cabin(c: Ctx) {
  const { group, pop, dot, path, fill, seg, line, shade } = brushes(c);
  // The arched gallery and the red curtains frame a navigator's desk.
  path('M190 133V68Q204 15 288 19Q377 15 391 68V133Z', shade(26, 117, navy, sea, teal), black, 8);
  fill('M197 88L340 32 359 44 204 106ZM283 92L377 51 380 64Z', '#97d9c94a');
  for (const x of [238, 289, 338]) seg(x, 21 + Math.abs(x - 289) * .18, x, 127, black, 7);
  seg(198, 64, 390, 64, black, 8);
  for (const dir of [-1, 1]) {
    group(290, 0, 0, dir, 1);
    path('M4 17H114Q117 61 96 83L111 139H66L82 81Q33 66 4 17Z', rust, black, 5);
    line('M49 26Q57 60 86 72M93 25L92 62M91 92L84 122', red, 6);
    seg(78, 80, 99, 82, gold, 8);
    pop();
  }
  path('M188 121H386L381 179H351L345 146H226L221 179H196Z', oak, black, 6);
  for (const x of [207, 366]) {
    for (const y of [135, 155]) {
      seg(x - 12, y, x + 11, y, wood, 13);
      pin(c, x, y);
    }
  }
  path('M179 113H391L397 127H177Z', wood, black, 6);
  seg(182, 115, 387, 115, gold, 4);
  // The draped chart has a dotted route and a wax seal.
  path('M220 103L304 107 294 122 306 164 227 156 217 125Z', paper, black, 4);
  fill('M225 115L256 117 247 126 232 128Z M262 148L274 138 283 142 293 139 297 157 284 157Z', sea);
  line('M222 121L289 125', '#da9553', 3);
  for (const [x, y] of [[242, 140], [248, 134], [257, 133], [265, 130]]) dot(x, y, 2.4, oak);
  line('M272 127L282 116M273 116L281 128', rust, 4);
  dot(232, 151, 6, rust);
  // A quill leans over the inkwell at the near edge of the writing surface.
  path('M201 95L179 76 170 49Q198 54 198 72L189 70 200 80Z', paper, black, 4);
  seg(177, 59, 204, 102, oak, 3);
  path('M195 96H210L216 111H190Z', sea, black, 4);
  seg(193, 95, 212, 95, gold, 4);
  // Celestial globe above the book pile.
  group(337, 75, -.3);
  dot(0, 0, 36, black);
  dot(0, 0, 31, gold);
  dot(0, 0, 27, navy);
  dot(-1, -3, 24, sea);
  fill('M-22 -12L-10 -22 8 -21 4 -12 -7 -11 0 -3 -9 6 -21 2Z M19 -10L25 2 11 17 6 8Z', mist);
  line('M0 -39V39M-25 0Q0 9 24 0', '#ffbf60', 3);
  pop();
  for (let i = 0; i < 2; i++) {
    seg(305 + i * 10, 102 + 9 * i, 369, 102 + 9 * i, black, 12);
    seg(306 + i * 10, 102 + 9 * i, 368, 102 + 9 * i, i ? red : paper, 6);
  }
}

export function armoury(c: Ctx) {
  const { group, pop, path, fill, line, seg, dot } = brushes(c);
  // Pike rack, silver-edged cutlasses and a buckler with the crew's crest.
  for (let i = 0; i < 5; i++) {
    const x = 218 + i * 38;
    seg(x, 58, x, 165, black, 12);
    seg(x, 58, x, 165, wood, 6);
    path('M' + x + ' 21l13 24 -7 15h-12l-6 -15Z', mist, black, 4);
    fill('M' + x + ' 29l9 15 -5 10h-4Z', slate);
  }
  for (const y of [68, 148]) {
    seg(186, y, 405, y, black, 22);
    seg(189, y, 402, y, oak, 13);
    for (const x of [198, 387]) pin(c, x, y);
  }
  for (const d of [-1, 1]) {
    group(293, 102, 0, d, 1);
    path('M-73 40L69 -44 94 -69Q101 -34 45 -1L-58 58Z', paper, black, 6);
    fill('M-62 43L68 -32 86 -44 61 -18 -58 50Z', '#70bacc');
    line('M-43 60L-74 21M-66 40L-98 61', black, 17);
    line('M-43 60L-74 21M-66 40L-98 61', gold, 9);
    pin(c, -97, 62, 9);
    pop();
  }
  dot(293, 101, 51, black);
  dot(293, 101, 46, gold);
  dot(293, 101, 38, rust);
  skull(c, 293, 101, .57);
  for (const d of [-1, 1]) pin(c, 293 + d * 42, 101, 5);
  keg(c, 136, 175, .8);
}

function bottle(c: Ctx, x: number, y: number, color: string) {
  const { group, pop, path, seg, fill } = brushes(c);
  group(x, y);
  path('M-5 -33H5V-22Q14 -18 10 0H-10Q-14 -18 -5 -22Z', color, black, 4);
  fill('M-6 -15H-2V-5H-6Z', paper);
  seg(-6, -31, 6, -31, gold, 5);
  pop();
}

export function sickroom(c: Ctx) {
  const { path, fill, seg, line, halo } = brushes(c);
  // A curtained cot, folded quilt and clean dressings in an open cupboard.
  halo(298, 75, 130, '#55eadc52');
  path('M165 29H219Q205 77 174 93L197 151H151Z', sea, black, 5);
  line('M157 92L180 94M177 25H227', gold, 6);
  path('M196 122H348V173H324V155H219V175H196Z', oak, black, 5);
  path('M195 109Q232 83 259 107Q303 89 349 106V133H193Z', paper, black, 5);
  path('M201 111L197 96Q216 77 244 95L237 116Z', paper, black, 4);
  path('M244 104Q263 86 323 98L337 151 240 158Z', teal, black, 4);
  fill('M259 99L270 99 266 151 257 153ZM280 109L323 104 330 144 277 149Z', sea);
  line('M292 107L298 146M301 106L307 145', mist, 3);
  line('M200 95L233 97M254 111L263 109', '#d69964', 3);
  line('M196 93V163M343 90V174', black, 11);
  line('M196 94V163M343 91V172', gold, 5);
  path('M342 31H402V173H342Z', oak, black, 6);
  for (const y of [39, 83, 127]) {
    seg(350, y + 16, 396, y + 16, deep, 35);
    bottle(c, 361, y + 31, teal);
    bottle(c, 384, y + 31, y === 83 ? wood : sea);
    seg(348, y + 34, 397, y + 34, gold, 3);
  }
  for (const x of [241, 308]) seg(x, 13, x, 34, black, 5);
  path('M231 27H319V86H231Z', '#14705e', black, 5);
  path('M265 33H284V47H300V65H284V80H265V65H249V47H265Z', paper, null);
}

export function cauldron(c: Ctx) {
  const { path, fill, line, seg } = brushes(c);
  path('M-45 10Q-77 -13 -49 -12H46Q75 -13 44 9Z', gold, black, 5);
  path('M-44 -13H44Q55 33 0 27Q-52 28 -44 -13Z', wood, black, 6);
  fill('M-35 -10H-15L-14 15Q-39 14 -35 -10Z', gold);
  line('M-50 -13H50M-35 7Q4 15 33 7', black, 5);
  seg(-47, -14, 47, -14, gold, 5);
}

/** A cold galley has lost its fire, its glow and the pot from the hob. */
export function galley(c: Ctx, lit = true) {
  const { group, pop, path, line, seg, dot, halo } = brushes(c);
  seg(126, 32, 389, 32, black, 12);
  seg(128, 30, 390, 30, wood, 5);
  for (const [x, y] of [[165, 73], [204, 60], [365, 69]]) {
    seg(x, 31, x, y, black, 9);
    seg(x, 33, x, y, gold, 4);
    dot(x, y, 17, black);
    dot(x, y, 13, wood);
    dot(x, y, 8, oak);
    line('M' + (x - 9) + ' ' + y + 'q0 -8 10 -9', gold, 3);
  }
  if (lit) halo(274, 138, 106, '#ff641f8c');
  // Brick hearth with glowing coals, iron grate and a copper cauldron.
  path('M200 175L209 113H336L346 175Z', oak, black, 7);
  for (const y of [123, 143, 163]) {
    seg(209, y, 335, y, black, 20);
    for (let i = 0; i < 4; i++) seg(210 + i * 33, y, 237 + i * 33, y, y === 143 ? oak : wood, 14);
  }
  path('M221 175V144Q265 108 323 144V175Z', black, black, 5);
  for (let i = 0; lit && i < 7; i++) {
    const x = 234 + 13 * i;
    dot(x, 161 - i % 2 * 5, 9, red);
    dot(x, 158 - i % 2 * 5, 6, gold, 4);
  }
  seg(225, 165, 319, 165, slate, 5);
  seg(198, 113, 352, 113, black, 14);
  if (lit) {
    group(273, 84);
    cauldron(c);
    pop();
  }
  keg(c, 374, 174, .75);
  for (const [x, y] of [[359, 105], [376, 101], [390, 105]]) {
    dot(x, y, 11, black);
    dot(x, y - 1, 8, red);
    seg(x, y - 7, x + 3, y - 13, teal, 5);
  }
}

export function cell(c: Ctx) {
  const { group, pop, path, fill, line, seg, dot } = brushes(c);
  path('M199 174V31H378V174Z', black, black, 9);
  porthole(c, 292, 77, .89);
  fill('M274 72L311 73 365 174 232 174Z', '#75e3d124');
  path('M208 165L228 143 249 146 271 129 309 147 331 141 369 169Z', '#865335', oak, 4);
  line('M219 169L272 147M246 166L283 139M312 162L336 155', wood, 3);
  for (let i = 0; i < 6; i++) {
    const x = 204 + i * 34;
    seg(x, 33, x, 172, black, 19);
    seg(x, 32, x, 170, slate, 10);
    seg(x - 3, 35, x - 3, 159, '#769092', 3);
  }
  for (const y of [34, 146]) {
    seg(193, y, 386, y, black, 21);
    seg(193, y, 386, y, slate, 12);
    for (let i = 0; i < 6; i++) pin(c, 204 + i * 34, y);
  }
  group(289, 109);
  line('M-15 -9V-19C-15 -45 15 -45 15 -19V0', black, 16);
  line('M-15 -9V-19C-15 -45 15 -45 15 -19V0', gold, 7);
  path('M-27 -14H27V23H-27Z', gold, black, 6);
  seg(-24, -8, 22, -8, paper, 3);
  dot(0, -1, 7, black);
  fill('M-2 0H2L6 15H-6Z', black);
  pop();
}

// Vapour belongs to the pot, never to a room hazard. Keep strokes thin
// and pale, and hold the pose when the caller freezes the clock.
export function kettle(c: Ctx, t: number) {
  const { group, pop, line, halo } = brushes(c);
  halo(270, 154, 37 + Math.sin(t * 5) * 4, '#ffaf325c');
  for (let i = 0; i < 3; i++) {
    group(249 + i * 23, 63, Math.sin(t * 2 + i) * .16);
    line('M0 0Q10 -8 0 -19Q-7 -28 2 -35', '#f8f4c493', 4);
    pop();
  }
}

export function keys(c: Ctx, t: number) {
  const { group, pop, seg, dot, line } = brushes(c);
  group(383, 33, Math.sin(t * 1.9) * .13);
  seg(0, 2, 0, 37, black, 5);
  dot(0, 34, 14, black);
  dot(0, 34, 10, gold);
  dot(0, 34, 6, deep);
  for (const d of [-1, 1]) {
    group(0, 43, d * .24, d, 1);
    const key = 'M0 0V34H-11V23';
    line(key, black, 11);
    line(key, gold, 4);
    pop();
  }
  pop();
}

export function bench(c: Ctx) {
  const { line, seg, path, fill } = brushes(c);
  for (const x of [226, 349]) {
    porthole(c, x + 5, 78, 1.13);
    path('M' + (x - 44) + ' 175v-48h89v48h-17v-30h-56v30Z', oak, black, 5);
    seg(x - 51, 125, x + 52, 125, black, 16);
    seg(x - 49, 123, x + 50, 123, wood, 9);
    seg(x - 48, 121, x + 47, 121, gold, 3);
    line('M' + (x - 40) + ' 169l15 -20', wood, 4);
    for (const d of [-1, 1]) pin(c, x + d * 37, 140, 5);
    fill('M' + (x + 28) + ' 147l10 9v14h-9Z', wood);
  }
}

export function stroke(c: Ctx, t: number) {
  const { group, pop, dot, seg, path, fill } = brushes(c);
  for (const x of [242, 359]) {
    group(x, 169);
    dot(0, 0, 23, black, 13);
    dot(0, 0, 16, gold, 8);
    group(0, 0, Math.sin(t * 2.6) * .27);
    seg(-46, -83, 51, 92, black, 19);
    seg(-46, -83, 51, 92, wood, 11);
    seg(-47, -84, -30, -53, gold, 13);
    path('M37 71L52 73 87 113 61 129 35 84Z', gold, black, 5);
    fill('M48 82L79 112 60 104Z', paper);
    pop();
    pin(c, 0, 0, 8);
    // A wake curls behind each blade on the power stroke.
    const wake = Math.max(0, Math.sin(t * 2.6));
    if (wake > 0) {
      group(69 - 36 * wake, 124, 0, wake);
      fill('M-12 1L-24 -13 3 -7 21 -18 14 -6 48 -11 36 -1 16 5Z', mist);
      dot(42, -17, 3, paper);
      dot(-22, -23, 4, paper);
      pop();
    }
    pop();
  }
}

export function glint(c: Ctx, t: number, x: number, y: number) {
  gleam(c, x, y, 5 + Math.max(0, Math.cos(t * 2.2)) ** 16 * 10, paper);
}
