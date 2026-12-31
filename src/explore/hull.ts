import { brushes, type Ctx } from '../study/ink';
import { gleam } from '../study/woodcut';
import { lamp } from '../decks/props';
import { gallery, prow } from '../decks/weather-deck';
import { black, deep, navy, sea, teal, mist, paper, gold, wood, oak } from '../decks/palette';
import { wave } from '../decks/tide';
import { burgundy, crownfall, indigo, lapis, royal, pennants, rigging } from './rig';
import { canvasByMast, type Look } from './look';
import { ports } from './oars';
import { W, H, type Vessel, type Hull } from './ships';

const paint = {
  sloop: { band: sea, trim: teal, light: paper },
  brigantine: { band: navy, trim: sea, light: gold },
  frigate: { band: indigo, trim: burgundy, light: gold },
  galleon: { band: royal, trim: lapis, light: gold },
};

function strakes(c: Ctx, ship: Vessel, width: number, depth: number) {
  const { path, line, fill, group, pop, dot, seg } = brushes(c);
  const { band, trim, light } = paint[ship.id];
  const beam = ship.id === 'sloop' ? 148 : 195;
  // The cutaway has square corners. Keep the keel outside both bottom
  // corners, curving the wale upwards at the bow and stern.
  const sweep = (inset: number) => {
    const x = beam - inset,
      y = depth + 86 - inset * 0.76;
    return `M${-x} -62 Q${-x * 0.71} ${y} 45 ${y}H${width - 96}Q${width + x * 0.73} ${y} ${width + x} -83`;
  };
  path(sweep(0) + 'L' + width + ' -12H0Z', band, black, 15);
  line(sweep(13), trim, 17);
  line(sweep(29), black, 8);
  line(sweep(38), light, 6);
  line(sweep(49), black, 6);
  line(sweep(65), oak, 21);
  line(sweep(62), wood, 7);
  line(sweep(89), black, 12);
  for (let i = 0; i < ship.decks; i++) {
    for (const d of [-1, 1]) {
      group(d === -1 ? 0 : width, i * H, 0, d, 1);
      const reach = (beam - 28) * (1 - i / (ship.decks + 1));
      line(`M0 8L${reach} -32`, black, 21);
      line(`M0 6L${reach} -34`, light, 9);
      if (ship.id === 'galleon' && i === 0 && d === 1) {
        // The carved figurehead occupies the whole first bay of the stem.
        pop();
        continue;
      }
      // Keep the eyes of the carved figureheads clear of the brass ports.
      const windows = i === 0 && d === -1 && ship.id !== 'sloop' ? 2 : 1;
      for (let j = 0; j < windows; j++) {
        group(46 + j * 54, 84 - j * 26, 0, j ? 0.71 : 0.95);
        dot(0, 0, 27, black);
        dot(0, 0, 21, gold);
        dot(0, 0, 15, deep);
        fill('M-12 -3Q-3 -18 9 -9L-7 6Z', teal);
        dot(-7, -6, 3, paper);
        pop();
      }
      if (i === 0 && ship.decks > 1) {
        path('M19 142L47 123 81 131 68 163 25 179Z', trim, black, 5);
        line('M30 165L34 144 60 133 66 147 52 152', light, 6);
        dot(42, 155, 3, paper);
      }
      pop();
    }
  }
  for (let x = 61; x < width - 48; x += 82) {
    dot(x, depth + 37, 10, black);
    dot(x, depth + 35, 6, gold);
    seg(x - 4, depth + 32, x + 2, depth + 32, paper, 2);
  }
}

// A vaulted lantern tower with three tiers of stained glass. Keep its
// furthest cornice inside x = -235, the common stern edge of the hull cache.
function palace(c: Ctx) {
  const { group, pop, dot, path, line, seg, shade, fill } = brushes(c);
  group(-102);
  path('M-81 38L-109 -352Q-106 -432 0 -470Q80 -434 84 -359L97 39Z', royal, black, 12);
  path('M-107 -361Q-64 -478 -11 -480Q54 -477 90 -361Z', lapis, black, 9);
  line('M-101 -359Q-49 -459 -12 -461Q26 -460 85 -359', gold, 9);
  group(-10, -405, 0, 0.54);
  crownfall(c);
  pop();
  for (let i = 0; i < 3; i++) {
    group(-7 + 3 * i, -316 + i * 104);
    for (const x of [-57, 0, 57]) {
      group(x);
      path('M-23 60V10Q-22 -12 0 -22Q21 -13 23 10V60Z', gold, black, 6);
      path('M-17 55V10Q-16 -8 0 -15Q16 -7 17 10V55Z', shade(-15, 52, paper, gold, wood), oak, 4);
      line('M0 -11V56M-17 14H17M-17 41H17', oak, 4);
      fill('M-12 10L-6 -1V10Z M4 35V18H13Z', paper);
      path('M0 9L12 26 0 42 -12 26Z', teal, deep, 4);
      dot(-2, 22, 3, paper);
      pop();
    }
    pop();
  }
  for (let i = 0; i < 4; i++) {
    group(-8 + 3 * i, -354 + i * 104);
    seg(-105, 0, 101, 0, black, 31);
    seg(-104, 0, 100, 0, gold, 17);
    seg(-101, -5, 99, -5, paper, 5);
    for (let x = -90; x <= 90; x += 30) dot(x, 2, 4, oak);
    pop();
  }
  for (let x = -58; x < 70; x += 58) {
    group(x, -2);
    path('M-26 -23L0 -14 26 -23 23 4 0 24 -23 4Z', lapis, black, 5);
    gleam(c, 0, -2, 18, gold);
    pop();
  }
  lamp(c, -11, -489, 1.36);
  for (const x of [-68, 51]) lamp(c, x, -406, 0.74);
  pop();
}

// A winged skull in profile, above a gold volute at the waterward end.
function gildedProw(c: Ctx) {
  const { group, pop, path, line, dot, fill } = brushes(c);
  path('M17 213Q57 122 37 54L125 -9Q167 120 17 213Z', gold, black, 9);
  fill('M29 195Q113 92 78 44L112 42Q123 119 29 195Z', wood);
  path('M28 161Q89 111 34 83Q116 66 96 126Q88 149 63 131Z', royal, black, 6);
  line('M41 147Q82 112 54 94Q105 93 83 123L71 118', gold, 7);
  path('M113 18Q43 15 2 -85L103 -37 124 -5Z M107 37L64 68 34 50 61 39 24 24 14 -15Z', gold, black, 7);
  line('M20 -60L86 -10M39 7L80 28M52 54L68 49', paper, 7);
  group(152, 28, 0.15);
  path('M-43 29Q-73 5 -51 -32Q-34 -63 24 -51Q53 -44 54 -11L43 2 64 18 47 22 44 51H8L-6 31Z', gold, black, 9);
  fill('M-43 18Q-65 -28 -6 -40L38 -31 -12 -29Q-48 -18 -43 18Z M9 30L39 26 37 45H12Z', paper);
  fill('M-6 0L34 -17Q34 18 11 17Q-5 18 -6 0Z M39 10L48 17 35 19Z', deep);
  dot(16, 3, 5, burgundy);
  line('M8 49V31M21 50V33M34 48V31', deep, 6);
  path('M-46 -36L-69 -79 -29 -64 -14 -104 9 -68 39 -90 28 -43Z', gold, black, 8);
  line('M-44 -44L23 -51', paper, 6);
  path('M-26 -64L-15 -80 -4 -65 -14 -54Z', burgundy, deep, 4);
  pop();
}

function stern(c: Ctx, id: Hull) {
  const { group, pop, dot, path, seg, line, fill, shade } = brushes(c);
  if (id === 'galleon') return palace(c);
  if (id === 'brigantine') {
    gallery(c, false);
    return;
  }
  if (id === 'sloop') {
    path('M-190 -117L-106 -111 -45 -67H0V39L-127 12Z', sea, black, 9);
    line('M-179 -98L-112 -95 -33 -48H-8', teal, 13);
    line('M-176 -114L-99 -106 -43 -67H-5', gold, 7);
    for (const x of [-108, -60]) {
      dot(x, -31, 24, black);
      dot(x, -31, 18, gold);
      dot(x, -31, 13, paper);
      seg(x - 14, -31, x + 14, -31, oak, 4);
      seg(x, -45, x, -17, oak, 4);
    }
    seg(-138, -111, -138, -179, black, 16);
    lamp(c, -138, -184, 1.2);
    return;
  }
  // Double gallery and finials of the Tempest.
  group(-106);
  path('M-61 46L-107 -329H58L72 -126 98 -84 105 43Z', indigo, black, 11);
  path('M-109 -317Q-78 -354 -29 -386Q0 -365 70 -317Z', burgundy, black, 9);
  line('M-104 -317L-29 -379 65 -317', gold, 6);
  for (const y of [-287, -170]) {
    for (let j = 0; j < 4; j++) {
      group(-73 + j * 42, y, 0.04);
      path('M-17 76V8Q0 -33 17 8V76Z', shade(-14, 74, gold, paper, wood), black, 6);
      seg(0, -8, 0, 71, oak, 4);
      seg(-16, 20, 16, 20, oak, 4);
      seg(-16, 48, 16, 48, oak, 4);
      pop();
    }
  }
  for (const [y, x] of [
    [-322, 112],
    [-199, 106],
    [-86, 100],
    [-23, 102],
    [24, 99],
  ]) {
    seg(-x, y, x - 13, y, black, 28);
    seg(-x, y - 2, x - 13, y - 2, gold, 14);
    seg(-x, y - 7, x - 13, y - 7, paper, 4);
    for (let i = -x + 9; i < x - 16; i += 30) dot(i, y + 1, 3, oak);
  }
  for (const x of [-65, -8, 49]) {
    group(x, -54);
    fill('M-26 -14L-9 -6 0 -16 9 -6 26 -14 16 11H-16Z', gold);
    dot(0, 0, 4, burgundy);
    pop();
  }
  lamp(c, -30, -408, 1.11);
  for (const x of [-61, 46]) lamp(c, x, -348, 0.82);
  pop();
}

function bowsprit(c: Ctx, id: Hull, width: number) {
  const { group, pop, path, fill, line, seg, dot } = brushes(c);
  group(width);
  seg(-88, 0, 213, -137, black, 29);
  seg(-80, 0, 211, -136, wood, 16);
  seg(-85, -5, 208, -141, gold, 5);
  for (let i = 0; i < 4; i++) seg(111 + i * 24, -103 - i * 11, 124 + i * 24, -73 - i * 11, gold, 5);
  line('M-9 -9Q102 -49 200 -87L105 112', black, 11);
  line('M1 -8Q98 -39 189 -77L108 103', gold, 5);
  if (id === 'galleon') {
    gildedProw(c);
  } else if (id === 'brigantine') {
    group(-1350);
    prow(c, false);
    pop();
  } else if (id === 'frigate') {
    // The carved storm serpent coils down the stem.
    path(
      'M22 201Q152 80 54 -12L22 -73 92 -51 86 -96 133 -72 177 -100 163 -62 219 -34 200 -13 153 -17 181 -2 210 -1 180 17 133 0Q168 80 22 201Z',
      gold,
      black,
      10,
    );
    fill('M91 -49L136 -33 196 -26 174 -18 127 -24Q148 53 58 152Q124 70 96 8L48 -52Z', wood);
    path('M101 -51L154 -38 134 -23Z', black, black, 4);
    dot(130, -37, 5, paper);
    line('M154 -13L177 -12', paper, 8);
    line('M193 -41L200 -38', black, 6);
    for (let i = 0; i < 4; i++) line(`M82 ${i * 23 - 20}l-30 23 38 5`, burgundy, 9);
  } else {
    // A slim gilded kestrel with its wing tight against the stem.
    path('M14 110L34 -9 -7 -67 78 -39Q137 -99 196 -53L219 -30 167 -43 146 -10 98 12Z', paper, black, 9);
    fill('M24 -43L92 -18 137 -47 119 -15 80 3 36 64 51 -8Z', gold);
    dot(165, -55, 6, deep);
    line('M32 -16L73 -6 57 -2', sea, 6);
    line('M110 -26L151 -49 128 -21', teal, 4);
  }
  seg(21, -6, 21, -147, black, 14);
  seg(21, -144, 65, -144, black, 12);
  lamp(c, 60, -124, 0.91);
  pop();
}

function rail(c: Ctx, width: number, id: Hull) {
  const { seg, dot } = brushes(c);
  const { trim, light } = paint[id];
  for (let x = 0; x <= width; x += 50) {
    seg(x, -68, x, -10, black, 14);
    seg(x, -63, x, -9, wood, 5);
    dot(x, -68, 8, light);
  }
  for (const y of [-64, -32]) {
    seg(-53, y, width + 55, y, black, 15);
    seg(-53, y - 2, width + 54, y - 2, y === -64 ? light : trim, 6);
  }
  seg(-9, -13, width + 14, -13, black, 28);
  seg(-4, -17, width + 9, -17, wood, 16);
  seg(-8, -24, width + 12, -24, light, 4);
}

/** Without a look the vessel keeps the fixed dress of the studies. */
export function drawHull(c: Ctx, ship: Vessel, look?: Look) {
  const width = W * ship.cols;
  c.save();
  c.lineJoin = 'round';
  rigging(c, ship, look && canvasByMast(ship, look));
  strakes(c, ship, width, H * ship.decks);
  if (look) ports(c, ship, look);
  rail(c, width, ship.id);
  stern(c, ship.id);
  bowsprit(c, ship.id, width);
  c.restore();
}

export function drawFlags(c: Ctx, ship: Vessel, t: number) {
  c.save();
  c.lineJoin = 'round';
  pennants(c, ship, t);
  c.restore();
  drawSwell(c, ship, t);
}

/** The waves along the hull. They stay when a ship goes down. */
export function drawSwell(c: Ctx, ship: Vessel, t: number) {
  const { group, pop, fill, seg } = brushes(c);
  const width = W * ship.cols,
    keel = H * ship.decks;
  c.save();
  c.lineJoin = 'round';
  for (let i = 0; i < ship.cols * 2; i++) {
    const x = 112 + i * 225;
    group(x + 17 * Math.sin(t + i), keel + 77 + Math.sin(2 * t + i) * 6);
    fill('M-179 24Q-76 -6 -34 8L41 -4 105 9 196 7 115 32 47 23 -33 31Z', navy);
    fill('M-136 20L-40 9 33 -3 114 13 47 21 -35 20Z', sea);
    seg(-91, 17, -23, 8, teal, 5);
    seg(-60, 12, 13, 4, mist, 3);
    pop();
  }
  for (const [x, y, k] of [
    [-61, 45, 0.68],
    [width + 57, 45, -0.76],
    [width - 138, 74, -0.44],
    [138, 81, 0.49],
  ]) {
    wave(c, x + 8 * Math.cos(1.5 * t), keel + y + 8 * Math.sin(1.8 * t + x), Math.abs(k), Math.sign(k));
  }
  for (const x of [13, width - 15]) {
    const size = 8 + 5 * Math.sin(2 * t + x);
    gleam(c, x, keel + 35 + size, size, paper);
  }
  c.restore();
}
