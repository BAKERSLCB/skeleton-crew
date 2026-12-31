import { brushes, type Ctx } from '../study/ink';
import { gleam } from '../study/woodcut';
import { fittings, winchCrank, type InteriorState } from './interior-state';
import { black, deep, navy, slate, sea, teal, mist, paper, gold, wood, oak, rust } from './palette';
import { hawser, keg, pin, porthole, skull } from './props';

// The rammer parks against the outside wall. Rook crosses the entire bay
// between loading and priming, so all stores go behind the carriage.
export function powderRack(c: Ctx) {
  const { path, dot, fill, line, seg } = brushes(c);
  const { x, y } = fittings.powder;
  // Rack the spare sponge clear of the loader's face and the working rammer.
  seg(282, 38, 394, 38, black, 10);
  seg(282, 37, 394, 37, '#b87540', 4);
  path('M268 28H290L286 47H265Z', '#e1af77', black, 4);
  seg(277, 30, 275, 43, oak, 3);
  for (const X of [306, 384]) line('M' + X + ' 29v13h6', black, 5);
  // Belaying pins and breeching tackle.
  line('M148 50Q206 80 264 46Q290 110 306 64', black, 8);
  line('M149 50Q206 80 264 46Q290 110 306 64', '#945735', 4);
  for (const X of [148, 264, 306]) pin(c, X, X === 306 ? 64 : 48, 6);
  path('M114 148V169L139 148M197 101L171 128V98', oak, black, 5);
  path('M106 140H166L171 153H106Z', wood, black, 5);
  keg(c, x, y - 7, .79);
  path('M111 99Q137 105 163 99V121Q137 127 111 121Z', rust, black, 3);
  skull(c, x, y - 33, .24);
  // Shot in a brass-edged garland, with chocks to stop it rolling.
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 4 - row; i++) {
      const X = 182 + i * 19 + row * 9.5, Y = 95 - row * 16;
      dot(X, Y, 11, black);
      dot(X, Y - 2, 8, slate);
      dot(X + 2, Y, 7, deep);
      dot(X - 3, Y - 4, 2.4, mist);
    }
  }
  path('M164 93L175 100H246L257 93 253 110H167Z', oak, black, 4);
  seg(169, 102, 251, 102, gold, 3);
  // A short coil of spare fuse on the end of the powder shelf.
  for (const r of [17, 11, 5]) {
    dot(132, 164, r + 2, black, r * .78 + 2);
    dot(132, 164, r, '#bc7841', r * .78);
  }
  fill('M126 144L137 147 135 157 128 159Z', gold);
  line('M125 151Q109 149 110 168L116 175', black, 7);
  line('M125 151Q109 149 110 168L116 175', '#cf9851', 3);
}

export function books(c: Ctx) {
  const { group, pop, path, fill, seg } = brushes(c);
  for (const [i, accent] of [sea, rust, oak].entries()) {
    group(349 + i * 4, 167 - i * 14, i === 2 ? -.08 : 0);
    path('M-28 -7H25V7H-28Q-37 0 -28 -7Z', accent, black, 4);
    fill('M-15 -4H23V3H-14Z', '#e5ac64');
    seg(-24, -6, -24, 6, gold, 3);
    pop();
  }
}

export function reliquary(c: Ctx) {
  const { group, pop, dot, path, seg, line, fill, halo } = brushes(c);
  const { x, y } = fittings.focus;
  group(x, y);
  // Astrolabe and a pair of brass sea serpents.
  dot(0, 0, 74, black);
  dot(0, 0, 69, '#8e6439');
  dot(0, 0, 65, deep);
  dot(0, 0, 58, sea);
  dot(0, 0, 54, navy);
  for (let i = 0; i < 24; i++) {
    c.rotate(Math.PI / 12);
    seg(0, -65, 0, i % 3 ? -60 : -54, i % 3 ? slate : gold, i % 3 ? 3 : 4);
  }
  for (const d of [-1, 1]) {
    group(0, 0, 0, d, 1);
    path('M22 64Q76 62 78 15L74 -10 63 -25 51 -16 52 -1 66 6 62 24 49 38 42 21 33 46 6 58Z', sea, black, 5);
    fill('M29 58L55 42 71 18 66 42 56 53Z', teal);
    path('M52 -3L38 -16 58 -25 74 -49 69 -26 83 -31 73 -11 61 -16Z', gold, black, 4);
    dot(58, -15, 3, black);
    line('M66 4L76 1M66 14L77 11M62 24L73 25', black, 3);
    pop();
  }
  path('M-58 60H57L75 78H-75Z', oak, black, 5);
  line('M-62 63H62M-69 76H68', gold, 5);
  for (let i = -2; i <= 2; i++) gleam(c, i * 20, 69, 5, mist);
  pop();

  // Books chained to a shelf and pendant charms above. Leave the centre
  // of the right wall dark behind the witch's head and raised hands.
  halo(358, 149, 64, '#669dcd54');
  books(c);
  seg(337, 11, 337, 60, black, 4);
  seg(376, 11, 376, 80, black, 4);
  path('M337 44Q353 69 329 72Q347 84 354 62Z', gold, black, 3);
  gleam(c, 376, 77, 12, mist);
}

export function wardLight(c: Ctx, t: number, state: InteriorState) {
  const { group, pop, dot, path, fill, halo, line } = brushes(c);
  const { x, y } = fittings.focus;
  const { ward, impact, charging } = state;
  group(x, y);
  if (ward > 0) {
    halo(0, 0, 76 + ward * 44, '#37f9e88c');
    dot(0, 82, 38 + ward * 52, '#40ecd45e', 5);
    dot(0, 81, 44 * ward, mist, 2);
    group(0, -3 * Math.sin(t * 2));
    // The water-bright edge climbs the crystal as charge returns.
    const gem = 'M0 -55L37 -3 26 23 0 51 -34 9 -35 -8Z';
    path(gem, slate, black, 8);
    c.clip(new Path2D(gem));
    fill('M0 -55V51L-26 18 -31 -13Z', navy);
    c.beginPath();
    c.rect(-40, 37 - ward * 94, 80, 115);
    c.clip();
    fill(gem, teal);
    fill('M0 -55L0 9 -36 -6 -18 26 0 51 0 9 37 -3 26 31 9 50Z', sea);
    fill('M0 -55L-19 -3 -35 -8ZM0 9L37 -3 21 19Z', mist);
    fill('M-27 2Q-2 -23 27 2Q-1 25 -27 2Z', black);
    gleam(c, 0, 2, 19, paper);
    pop();
    if (charging) {
      for (const d of [-1, 1]) {
        const shift = 12 * Math.sin(t * 4);
        line('M' + d * 34 + ' 39l' + d * 14 + ' -12v' + (-24 + shift), mist, 3);
        gleam(c, d * 48, 3 + shift, 10, paper);
      }
    }
  } else {
    // The cracked halves settle into the unlit stand until charge returns.
    path('M-30 5L-6 -13 -14 13 -5 27 -19 53 -42 31Z M5 1L16 -17 39 25 12 54 -1 42 9 27Z', slate, black, 6);
    line('M-25 7L-9 -10M8 6L16 -12 33 23', '#689aae', 4);
  }
  if (impact === 'ward-hit') {
    line('M0 -70L48 -53 55 5 30 48 0 67 -30 48 -55 5 -48 -53Z', paper, 6);
  } else if (impact === 'ward-break') {
    for (const d of [-1, 1]) {
      group(0, 0, 0, d, 1);
      fill('M4 -9L23 -54 29 -27ZM39 -16L72 -39 57 -10ZM2 23L7 1 18 13Z', mist);
      pop();
    }
  }
  pop();
}

export function sailLoft(c: Ctx, foe: boolean) {
  const { group, pop, path, seg, dot, line, fill } = brushes(c);
  seg(195, 12, 195, 173, black, 36);
  seg(194, 12, 194, 174, oak, 24);
  seg(188, 12, 188, 170, wood, 7);
  for (const y of [32, 151]) {
    seg(174, y, 215, y, black, 15);
    seg(176, y - 2, 213, y - 2, gold, 6);
  }
  porthole(c, 365, 88, .78);
  // Loose canvas stitched with each ship's colours on the sailmaker's spar.
  group(209, 50, -.08);
  seg(-68, 0, 77, 0, black, 14);
  seg(-67, -1, 76, -1, wood, 6);
  path('M-55 1H60Q51 48 76 81Q16 106 -75 77Q-47 44 -55 1Z', foe ? slate : paper, black, 6);
  fill('M-50 7Q-25 39 -65 75L-44 78Q-31 32 -50 7ZM45 7Q38 55 62 81L42 85Q29 27 45 7Z', foe ? rust : teal);
  fill('M-48 5H56L15 15 -26 10ZM-35 77L8 78 24 67 33 83 12 88Z', foe ? navy : '#f1b452');
  // A cut fin on the Black Fin's spare canvas, small reef ties on both.
  if (foe) fill('M-25 55Q3 52 13 18Q26 44 12 54L25 53 17 62 -14 60Z', '#ddbe94');
  line('M-30 5Q-17 44 -36 78M24 4Q18 43 33 86', foe ? '#467182' : '#e7bd7d', 2);
  for (let i = -3; i <= 3; i++) {
    const x = i * 14, y = 68 - Math.abs(i) * 1.5;
    dot(x, y, 2, oak);
    seg(x, y, x - 3, y + 7, foe ? wood : '#d29a5d', 2);
  }
  line('M-42 4Q-19 52 -49 79M40 4Q23 46 50 84', foe ? deep : oak, 3);
  for (const X of [-49, -9, 23, 53]) seg(X, -6, X + 2, 6, gold, 4);
  pop();

  // A rope hank on a cleat and the fixed horizontal windlass drum.
  for (const r of [22, 15, 8]) {
    dot(149, 157, r + 3, black, r * 1.14 + 3);
    dot(149, 157, r, '#d59b50', r * 1.14);
  }
  line('M128 150Q121 172 136 178M138 148Q134 162 145 169', paper, 2);
  line('M151 146Q166 154 162 163T175 175', black, 7);
  line('M151 146Q166 154 162 163T175 175', gold, 3);
  path('M115 122L126 117 149 124 177 119 182 127 158 134 155 141 142 141 140 135Z', slate, black, 4);
  line('M137 123L150 132 163 124M143 122L153 128', gold, 4);
  path('M187 179L199 146H334L351 179Z', oak, black, 6);
  path('M199 160Q182 142 203 123H315V161Z', wood, black, 6);
  for (let i = 206; i <= 285; i += 10) {
    line('M' + i + ' 123q-11 15 0 36', black, 10);
    line('M' + i + ' 123q-11 15 0 36', '#d69648', 7);
    seg(i - 4, 133, i - 3, 127, paper, 3);
  }
  for (const X of [198, 272]) {
    path('M' + X + ' 109l10 3 6 64h-25Z', sea, black, 4);
    pin(c, X + 1, 139, 6);
  }
}

export function rigging(c: Ctx, t: number, state: InteriorState) {
  const { group, pop, line, fill, path, dot, seg } = brushes(c);
  const slack = (1 - state.tension) * 38;
  hawser(c, 'M130 8Q' + (130 - slack * .65) + ' 62 145 124', 6);
  hawser(c, 'M301 8Q' + (293 - slack) + ' 95 316 129', 7);
  // A cheek block and its travelling tail. Stopped lines hang in a deep bight.
  const blockY = 45 + slack * .53;
  group(301, blockY);
  path('M-13 -13Q0 -31 13 -13L15 11Q0 33 -15 11Z', wood, black, 4);
  dot(0, 1, 10, black);
  pin(c, 0, 0, 7);
  pop();
  hawser(c, 'M313 ' + blockY + 'Q' + (347 + slack) + ' ' + (64 + slack * 2) + ' 350 149', 5);
  if (state.torn > 0) {
    group(213, 88, -.05, .65 + state.torn * .7);
    fill('M-22 -15L3 -5 -5 -19 24 9 8 5 20 21 -7 2 -5 8Z', black);
    if (state.torn >= 1) fill('M-22 -16L-15 -21 7 3 23 4 14 22 -4 12 -12 26 -11 3Z', deep);
    if (state.mending) {
      path('M-19 -10L8 -13 12 13 -23 9Z', wood, black, 3);
      line('M-17 -5L6 8M5 -8L-16 5', paper, 3);
      seg(9, 3, 24, -14 + 7 * Math.sin(8 * t), paper, 3);
    }
    pop();
  }
  const crank = winchCrank(t, state.tension);
  group(fittings.winch.x, fittings.winch.y, crank.angle);
  dot(0, 0, 45, black);
  dot(0, 0, 40, oak);
  dot(0, 0, 34, gold);
  dot(0, 0, 29, black);
  for (let j = 0; j < 6; j++) {
    c.rotate(Math.PI / 3);
    seg(0, 10, 0, 32, wood, 10);
    seg(-2, 11, -2, 31, gold, 3);
    dot(0, 37, 2, paper);
  }
  pin(c, 0, 0, 14);
  path('M-6 -5L21 -32 29 -25 3 7Z', slate, black, 3);
  pop();
  pin(c, crank.x, crank.y, 9);
}
