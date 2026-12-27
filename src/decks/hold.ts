import { brushes, type Ctx } from '../study/ink';
import { gleam } from '../study/woodcut';
import { fittings, type InteriorState } from './interior-state';
import { black, deep, navy, slate, sea, teal, mist, paper, gold, wood, oak, rust, red } from './palette';
import { box, hawser, keg, pin, porthole, skull } from './props';

export function pumpHouse(c: Ctx) {
  const { group, pop, path, seg, dot, line, fill, shade } = brushes(c);
  // The manifold behind the twin pumps leads up to the outlet valve.
  const riser = 'M138 154H209Q247 154 247 126V85Q247 61 272 61H348Q369 61 369 83V177';
  line(riser, black, 34);
  line(riser, '#234e5b', 23);
  line('M145 148H217Q241 146 241 125V83Q241 55 273 55H346Q373 55 375 78V177', sea, 6);
  for (const [x, y, angle] of [[247, 103, 0], [327, 61, Math.PI / 2], [369, 87, 0], [369, 162, 0]]) {
    group(x, y, angle);
    seg(-20, 0, 20, 0, black, 15);
    seg(-18, 0, 18, 0, wood, 9);
    seg(-13, -2, 3, -2, gold, 3);
    pop();
  }
  path('M106 179V159H117L127 125H206L225 159H237V179Z', slate, black, 6);
  const iron = shade(113, 166, '#39838d', sea, navy);
  for (const X of [137, 212]) {
    group(X, 116);
    path('M-20 0H20V39L25 46V54H-25V46L-20 39Z', iron, black, 5);
    fill('M-13 7H-6V33L-13 40Z', teal);
    fill('M3 7H13V39L3 32Z', slate);
    seg(-21, 8, 21, 8, black, 7);
    seg(-19, 6, 19, 6, gold, 4);
    for (const x of [-16, 16]) pin(c, x, 48);
    pop();
  }
  // Two brass straps support the gauge and a narrow sight glass.
  for (const d of [-1, 1]) {
    seg(186, 83, 177 + d * 21, 118, black, 11);
    seg(186, 83, 177 + d * 21, 118, '#b4773c', 4);
  }
  path('M163 115H186V173H163Z', deep, black, 4);
  line('M163 115H186M163 173H186', gold, 5);
  seg(167, 120, 167, 155, slate, 3);

  const { x, y } = fittings.valve;
  group(x, y);
  for (const [r, color] of [[34, black], [29, red], [23, black], [18, navy]] as const) dot(0, 0, r, color);
  for (let i = 0; i < 4; i++) {
    c.rotate(Math.PI / 2);
    seg(0, 4, 0, 24, red, 7);
    dot(0, 26, 2, paper);
  }
  pin(c, 0, 0, 11);
  pop();
}

export function pumpStroke(c: Ctx, t: number, state: InteriorState) {
  const { group, pop, path, dot, seg, line } = brushes(c);
  const { x, y } = fittings.beam;
  const stroke = Math.min(1, state.pump / 1.6) * Math.sin(t * 4);
  // Slide each rod inside its collar. Its upper pin stays on the walking
  // beam through the whole stroke. An unpowered or captured pump is level.
  const angle = stroke * .38;
  group(x, y);
  for (const dx of [-50, 25]) {
    const top = dx * Math.tan(angle);
    seg(dx, top, dx, 40, black, 18);
    seg(dx, top, dx, 40, state.pump ? mist : slate, 9);
    seg(dx - 2, top, dx - 2, 35, state.pump ? paper : sea, 3);
    seg(dx - 23, 36, dx + 23, 36, black, 13);
    seg(dx - 20, 35, dx + 20, 35, wood, 6);
  }
  group(0, 0, angle);
  path('M-75 -7L-57 -12 59 -8 73 -2 71 8 -62 10Z', wood, black, 6);
  line('M-66 -4L-54 -7 53 -4', gold, 4);
  for (const dx of [-50, 25]) pin(c, dx / Math.cos(angle), 0, 7);
  pop();
  dot(0, 0, 22, black);
  dot(0, 0, 17, state.pump ? paper : slate);
  line('M-12 1Q-12 -8 -6 -10', rust, 4);
  line('M4 -11Q12 -7 12 1', sea, 4);
  const needle = state.pump ? .6 * state.pump + stroke * .32 : -1.1;
  seg(0, 4, Math.sin(needle) * 13, -Math.cos(needle) * 13, black, 4);
  dot(0, 4, 4, black);
  pop();
  if (state.water > 0) {
    const surface = 169 - state.water * 49;
    c.fillStyle = teal;
    c.fillRect(166, surface, 17, 169 - surface);
    seg(166, surface, 183, surface, paper, 3);
  }
}

export function stores(c: Ctx) {
  const { group, pop, dot, path, line, seg, fill, halo } = brushes(c);
  // Netted rolls and a cask stowed under the beam. The whole cluster
  // behind the passage can be exchanged for benches at the rowing reserve.
  path('M216 26Q250 68 374 30L350 75 318 87 252 84Z', oak, black, 6);
  for (const [x, y] of [[258, 52], [310, 53], [347, 46]]) {
    path('M' + x + ' ' + y + 'q-19 -21 3 -23q23 -1 18 15l4 21 -41 7Z', '#a96f42', black, 3);
  }
  group();
  c.clip(new Path2D('M216 23Q250 133 381 24Z'));
  for (let i = 0; i < 8; i++) {
    const x = 190 + i * 29;
    seg(x, 27, x + 48, 83, '#332331', 4);
    seg(x + 46, 27, x, 83, '#332331', 4);
  }
  pop();
  line('M216 23Q250 133 381 24', black, 9);
  line('M216 23Q250 133 381 24', '#cb8748', 4);
  for (const x of [247, 276, 305, 334]) dot(x, 54, 2.5, '#cc9954');
  pin(c, 219, 24, 7);
  pin(c, 378, 26, 7);
  keg(c, 360, 172, .97);
  box(c, 158, 173, 1.12);
  box(c, 229, 169, .89);
  hawser(c, 'M149 100L160 172M127 108L195 162', 5);

  // The brass lid frames the loot. Cool stones separate the coins from fire.
  const { x, y } = fittings.chest;
  group(x, y);
  path('M-55 0L-59 -38Q-56 -68 -16 -68H22Q46 -70 47 -44L40 0Z', wood, black, 6);
  path('M-49 -6V-43Q-48 -58 -25 -58H16Q36 -60 36 -42L32 -6Z', deep, gold, 4);
  halo(-4, -13, 63, '#ffc44a8b');
  for (let row = 0; row < 3; row++) {
    for (let n = 0; n < 5 + row; n++) {
      const X = -32 - 4 * row + n * 14, Y = -23 + 8 * row + 3 * Math.sin(n * 4);
      dot(X, Y, 10, oak, 7);
      dot(X, Y - 2, 8, gold, 5);
      seg(X - 5, Y - 4, X + 2, Y - 5, paper, 2);
    }
  }
  path('M-38 -23L-28 -38 -14 -35 -8 -26 -24 -13Z', teal, black, 3);
  fill('M-35 -24L-28 -35 -21 -34 -23 -23Z', mist);
  path('M-57 -8H49L43 38H-53Z', oak, black, 6);
  line('M-55 -6H46M-49 33H42M-39 -5V34M29 -5V34', gold, 6);
  path('M-16 -9H8L5 12 -11 15Z', wood, black, 4);
  pin(c, -4, 2, 6);
  for (let i = 0; i < 9; i++) {
    const X = 13 + i * 5, Y = -24 + 43 * Math.sin(i * .31);
    dot(X, Y, 5, black);
    dot(X, Y, 3.5, mist);
  }
  gleam(c, 7, -26, 10, paper);
  pop();
}

export function cargoLash(c: Ctx, damage: number) {
  const { group, pop, line, fill, dot } = brushes(c);
  const broken = damage >= .15;
  group(177 - damage * 6, 101 + damage * 7, -.045 - .38 * damage);
  box(c, 0, 0, .83);
  if (broken) {
    fill('M-29 -58L-12 -24 -3 -33 -2 -13 19 0 8 -17 13 -47 -8 -39Z', black);
    line('M-26 -51L-13 -26 -6 -31', '#f8aa5e', 3);
  }
  pop();
  if (broken) {
    hawser(c, 'M128 27Q173 40 143 74M231 144Q225 162 184 165', 5);
    line('M141 71L132 80M143 71L147 83', gold, 3);
    for (const [x, y] of [[211, 163], [196, 165], [221, 172], [180, 175]]) {
      dot(x, y, 9, black, 6);
      dot(x, y - 1, 7, gold, 4);
    }
  } else {
    hawser(c, 'M128 27L228 156', 5);
  }
}

export function quarters(c: Ctx, foe: boolean) {
  const { group, pop, dot, path, fill, line, seg } = brushes(c);
  const accent = foe ? rust : sea;
  porthole(c, 353, 64, .73);
  // One rail, two canvas slings. The upper sailor has hung out a sock
  // and a neckerchief. Shoes and a spare roll live below the lower berth.
  line('M118 17Q205 56 296 18', black, 5);
  path('M145 29L161 32 157 54 147 59 133 53 138 46 145 46Z', '#e4b579', black, 3);
  path('M244 31L280 22 271 54 258 44 253 51Z', accent, black, 3);
  for (const x of [118, 290]) {
    seg(x, 16, x, 175, black, 17);
    seg(x - 1, 18, x - 1, 173, wood, 8);
    for (const y of [54, 107]) pin(c, x, y, 8);
  }
  // A folded letter with a seal stays tucked between the berth ropes.
  group(211, 53, .13);
  path('M-19 -14H20V14H-19Z', '#dda668', black, 3);
  line('M-17 -13L1 -2 19 -12', oak, 3);
  dot(1, -2, 4, rust);
  pop();
  for (const y of [54, 107]) {
    group(204, y);
    path('M-81 2Q0 29 81 0Q3 112 -81 2Z', accent, black, 5);
    path('M-76 4Q-52 -15 -38 9Q-7 5 25 14Q51 -3 73 5Q-2 49 -76 4Z', foe ? '#e7c39a' : paper, black, 4);
    path('M-73 5Q-64 -3 -47 3L-31 14 -42 22Q-57 19 -73 5Z', foe ? '#e7c39a' : paper, black, 3);
    group(0, 0, 0, y === 54 ? 1 : -1, 1);
    fill('M-42 13Q-8 15 16 13L27 45 3 54 -31 46Z', foe ? rust : teal);
    line('M-29 15L-18 46M-14 16L-5 50', foe ? gold : paper, 5);
    path('M-3 27L11 24 15 36 2 39Z', foe ? oak : sea, black, 1.8);
    line('M0 28L12 34M10 27L4 37', '#b78c49', 1.8);
    pop();
    line('M-85 0Q0 90 85 0', black, 3);
    pop();
  }
  for (const x of [129, 150]) {
    path('M' + x + ' 139h18l-3 20 13 6 -2 8h-28Z', deep, black, 3);
    seg(x, 144, x + 17, 144, gold, 3);
    line('M' + (x + 4) + ' 148l7 9 -8 0 8 -9', wood, 2);
  }
  group(248, 167);
  path('M-29 -12H26Q42 0 27 12H-26Z', accent, black, 4);
  dot(-25, 0, 13, black);
  dot(-25, 0, 10, '#e8b982');
  dot(-24, 0, 6, oak);
  for (const x of [-6, 16]) seg(x, -11, x, 11, gold, 4);
  pop();
  // The Black Fin keeps a sea chest here, never a medical symbol.
  group(fittings.locker.x, fittings.locker.y);
  path('M-39 -17H40V58H-38Z', oak, black, 5);
  path('M-32 -9H33V53H-31Z', deep, black, 4);
  seg(-38, 1, 39, 1, wood, 6);
  seg(-38, 27, 39, 27, wood, 6);
  if (foe) {
    path('M-35 3H35V53H-35Z', navy, black, 4);
    path('M-34 0Q-13 -29 22 -16L33 0Z', rust, black, 4);
    seg(-35, -1, 35, -1, gold, 3);
    skull(c, 0, 29, .36);
    seg(-31, 4, -31, 51, wood, 4);
    seg(31, 4, 31, 51, wood, 4);
  } else {
    for (const x of [-20, 0, 19]) {
      path('M' + x + ' 35h7v6l4 3v7h-15v-7l4 -3Z', x === 0 ? mist : teal, black, 2);
      seg(x, 34, x + 8, 34, gold, 3);
    }
  }
  pop();
}

export function infirmary(c: Ctx, t: number, mode: InteriorState['sickBay']) {
  if (!mode) return;
  const { group, pop, path, line, halo } = brushes(c);
  group(fittings.locker.x, fittings.locker.y);
  const closed = mode === 'closed';
  const tending = mode === 'healing';
  if (tending) halo(0, 0, 73 + Math.sin(t * 5) * 6, '#79ffb8c2');
  if (closed) {
    path('M-35 3H36V54H-35Z', wood, black, 4);
    line('M0 4V51M-33 51L32 6', black, 5);
  }
  path('M-29 -21H30V27H-29Z', closed ? navy : '#087267', black, 5);
  path('M-6 -15H7V-4H18V10H7V21H-6V10H-18V-4H-6Z', closed ? slate : paper, null);
  if (closed) line('M-26 22L24 -17', oak, 7);
  if (tending) {
    const y = -29 - Math.sin(t * 4) * 4;
    line('M-11 ' + y + 'l11 -9 11 9', mist, 5);
  }
  pop();
}
