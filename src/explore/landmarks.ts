import { gleam } from '../study/woodcut';
import { brushes, type Ctx } from '../study/ink';
import { black, deep, navy, slate, sea, teal, mist, paper, gold, wood, oak, rust, red } from '../decks/palette';
import { pin } from '../decks/props';
import { H, W, type Bay, type Kind, type Vessel } from './ships';

export interface Landmark { ordinal: number; of: number; plate: string | null }
const numerals = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

/** Counts from the helm end, top deck first. A room that is the only one of its kind has no plate. */
export function landmark(ship: Vessel, bay: Bay): Landmark {
  const same = ship.rooms.filter(b => b.kind === bay.kind);
  const ordinal = same.findIndex(b => b.id === bay.id) + 1;
  return { ordinal, of: same.length, plate: same.length > 1 ? numerals[ordinal - 1] ?? String(ordinal) : null };
}

// One colour and one board shape for each number. The shape still reads
// when the colour does not.
export const accents = [
  { board: gold, mark: black, trim: oak },
  { board: teal, mark: black, trim: navy },
  { board: rust, mark: paper, trim: black },
] as const;
const boards = [
  'M-27 -20H27V20H-27Z',
  'M-19 -21H19L31 0 19 21H-19L-31 0Z',
  'M-28 -21H28V7Q24 23 0 29Q-24 23 -28 7Z',
];
const accent = (n: number) => accents[(n - 1) % accents.length];

// Strokes instead of a font, so the plates look the same on every phone. The
// numbers in use are symmetrical and survive the mirrored enemy hull.
function numeral(c: Ctx, plate: string, color: string) {
  const { seg } = brushes(c);
  let x = -(plate.length - 1) * 6.5;
  for (const ch of plate) {
    if (ch === 'V') { seg(x - 6, -11, x, 11, color, 5); seg(x + 6, -11, x, 11, color, 5); }
    else {
      seg(x, -11, x, 11, color, 6);
      seg(x - 5, -11, x + 5, -11, color, 4);
      seg(x - 5, 11, x + 5, 11, color, 4);
    }
    x += 13;
  }
}

function board(c: Ctx, plate: string, n: number) {
  const { path, seg } = brushes(c);
  const { board: fill, mark, trim } = accent(n);
  path(boards[(n - 1) % 3], fill, black, 7);
  seg(-19, -16, 19, -16, n === 3 ? red : paper, 3);
  seg(-15, 16, 15, 16, trim, 3);
  numeral(c, plate, mark);
}

export function flagpole(c: Ctx, x: number, height: number) {
  const { seg, dot } = brushes(c);
  seg(x, 193, x, height - 8, black, 11);
  seg(x, 193, x, height - 8, wood, 5);
  dot(x, height - 11, 8, black);
  dot(x, height - 11, 5, gold);
}

function pennant(c: Ctx, plate: string, n: number, x: number, height: number) {
  const { group, pop, path, seg } = brushes(c);
  const { board: fill, mark, trim } = accent(n);
  flagpole(c, x, height);
  group(x, height);
  const ends = ['L62 21 6 42Z', 'H70L56 21 70 42H6Z', 'H66V42H6Z'];
  path('M6 0' + ends[(n - 1) % 3], fill, black, 6);
  seg(9, 38, n === 1 ? 14 : 50, n === 1 ? 35 : 38, trim, 3);
  group(n === 1 ? 24 : 34, 20, 0, n === 1 ? .72 : .95);
  numeral(c, plate, mark);
  pop();
  pop();
}

const blankets = [null, [rust, gold], ['#6b4a86', paper]] as const;

// One thing to remember about each repeated room.
function keepsake(c: Ctx, kind: Kind, n: number) {
  const { group, pop, path, fill, line, seg, dot } = brushes(c);
  const { board: tint, mark, trim } = accent(n);
  switch (kind) {
    case 'quarters': {
      const cloth = blankets[(n - 1) % 3];
      if (!cloth) return;
      for (const [y, d] of [[54, 1], [107, -1]]) {
        group(204, y, 0, d, 1);
        fill('M-42 13Q-8 15 16 13L27 45 3 54 -31 46Z', cloth[0]);
        line('M-31 15L-21 46M-17 16L-8 50M-3 16L6 50M10 15L19 45', cloth[1], 5);
        line('M-42 13L-31 46', black, 2);
        line('M16 13L27 45', black, 2);
        pop();
      }
      return;
    }
    case 'cannons':
      group(184, 36);
      if (n === 1) {
        // A red fire bucket on its hook.
        line('M-15 -6Q0 -29 15 -6', black, 7);
        line('M-15 -6Q0 -29 15 -6', mist, 3);
        path('M-20 -7H20L14 22H-14Z', rust, black, 5);
        seg(-16, 2, 16, 2, gold, 4);
        dot(0, -7, 19, black, 6);
        dot(0, -7, 15, teal, 3.5);
      } else if (n === 2) {
        // A ship's bell.
        path('M-20 15Q-11 9 -11 -8Q-10 -20 0 -20Q10 -20 11 -8Q11 9 20 15Z', gold, black, 5);
        fill('M-9 11Q-5 -12 -2 -14L-1 11Z', paper);
        seg(-20, 15, 20, 15, black, 7);
        seg(-19, 15, 19, 15, gold, 3);
        dot(0, 22, 5, black);
      } else {
        // A lucky horseshoe.
        const shoe = 'M-13 18Q-26 -21 0 -21Q26 -21 13 18';
        line(shoe, black, 17);
        line(shoe, mist, 9);
        for (const [x, y] of [[-15, 5], [-14, -8], [0, -20], [14, -8], [15, 5]]) dot(x, y, 2.2, black);
      }
      pop();
      return;
    case 'ward':
      group(300, 66);
      seg(0, -55, 0, -28, black, 4);
      if (n % 2) {
        path('M12 -30Q-29 -28 -28 4Q-25 34 12 33Q-8 20 -8 1Q-7 -18 12 -30Z', gold, black, 6);
        fill('M-3 -23Q-22 -14 -21 5Q-20 18 -10 25Q-16 1 -3 -23Z', paper);
        gleam(c, 14, 3, 13, mist);
      } else {
        for (let i = 0; i < 8; i++) {
          c.rotate(Math.PI / 4);
          path('M-9 -19L0 -37 9 -19Z', i % 2 ? red : gold, black, 4);
        }
        dot(0, 0, 21, black);
        dot(0, 0, 17, gold);
        dot(-4, -4, 7, paper);
      }
      pop();
      return;
    case 'armoury':
      group(158, 84);
      if (n % 2) {
        path('M-27 24V2Q-25 -28 0 -29Q25 -28 27 2V24L13 16H-13Z', slate, black, 6);
        path('M-32 6Q0 -7 32 6L30 15Q0 3 -30 15Z', gold, black, 4);
        fill('M-19 -1Q-16 -20 -4 -22Q-11 -13 -11 -2Z', mist);
        path('M-5 -28Q2 -45 22 -39Q9 -33 8 -27Z', red, black, 4);
      } else {
        dot(0, 0, 31, black);
        for (const [r, color] of [[27, paper], [20, rust], [13, paper], [6, rust]] as const) dot(0, 0, r, color);
        seg(3, -2, 27, -23, black, 8);
        seg(4, -3, 27, -23, gold, 4);
        path('M22 -28L38 -32 32 -17Z', teal, black, 3);
      }
      pop();
      return;
    case 'cargo':
      // The merchant's mark on the lowest crate.
      group(150, 137);
      if (n % 2) {
        dot(0, 0, 25, black);
        dot(0, 0, 20, gold);
        path('M-12 9V-7L-6 0 0 -12 6 0 12 -7V9Z', rust, black, 3);
      } else {
        path('M0 -27L27 0 0 27 -27 0Z', teal, black, 6);
        gleam(c, 0, 0, 17, paper);
      }
      pop();
      return;
    case 'pumps':
      group(300, 122);
      if (n % 2) {
        // A cork ring lashed to the wall.
        dot(0, 0, 34, black);
        dot(0, 0, 29, paper);
        for (let i = 0; i < 4; i++) {
          c.rotate(Math.PI / 2);
          path('M-9 -29H9L6 -11H-6Z', red, null);
        }
        dot(0, 0, 14, black);
        dot(0, 0, 10, deep);
      } else {
        seg(0, -36, 0, -18, black, 5);
        path('M-20 -18H20L26 26H-26Z', wood, black, 6);
        seg(-22, -4, 22, -4, gold, 5);
        seg(-24, 16, 24, 16, gold, 5);
        path('M-7 0H7V11H-7Z', teal, black, 3);
      }
      pop();
      return;
    case 'oars':
      // Painted seat cushions and the stroke drum.
      for (const x of [226, 349]) {
        path('M' + (x - 46) + ' 125v-12q46 -8 92 0v12Z', tint, black, 5);
        for (const d of [-22, 0, 22]) seg(x + d, 113, x + d, 121, trim, 3);
      }
      if (n % 2) {
        path('M116 139V175Q143 184 170 175V139Z', rust, black, 5);
        line('M118 145L130 171 143 145 156 171 168 145', paper, 3);
        dot(143, 138, 28, black, 9);
        dot(143, 138, 24, paper, 6);
      } else {
        path('M126 138H160L166 179H120Z', sea, black, 5);
        for (const y of [149, 168]) seg(123, y, 163, y, gold, 4);
        dot(143, 138, 18, black, 6);
        dot(143, 138, 14, mist, 3);
      }
      return;
    case 'deckgun':
      // A stripe on the truck and the loader's kit beside it.
      group(280, 163);
      path('M-16 -11H16V11H-16Z', tint, black, 4);
      numeral(c, n === 2 ? 'II' : n === 3 ? 'III' : 'I', mark);
      pop();
      return;
    case 'rigging':
      // A little painted roof over the bell.
      path('M208 44L274 22 340 44Z', tint, black, 6);
      line('M225 41L274 27 323 41', trim, 3);
      return;
  }
}

/** Bay-local art. Draw it over the fixed fittings and under anything that moves. */
export function drawLandmark(c: Ctx, ship: Vessel, bay: Bay) {
  const { ordinal, plate } = landmark(ship, bay);
  if (!plate) return;
  const { group, pop } = brushes(c);
  group(bay.col * W, (bay.row - 1) * H);
  c.lineJoin = c.lineCap = 'round';
  keepsake(c, bay.kind, ordinal);
  drawPlate(c, bay, plate, ordinal);
  pop();
}

/** Bay-local x of the plate. Clear of the lamp, and above every head. */
export const plateAt = (kind: Kind) => kind === 'armoury' || kind === 'oars' ? 172 : 134;
/** Bay-local x of a flagpole on the open deck, clear of the machine and the ladder. */
export const poleAt = (kind: Kind) => kind === 'deckgun' ? 190 : 118;

function drawPlate(c: Ctx, bay: Bay, plate: string, ordinal: number) {
  const { group, pop, seg } = brushes(c);
  if (bay.row) {
    const x = plateAt(bay.kind);
    for (const d of [-18, 18]) {
      seg(x + d, -3, x + d, 6, black, 7);
      pin(c, x + d, -7, 4);
    }
    group(x, 17);
    board(c, plate, ordinal);
    pop();
  } else pennant(c, plate, ordinal, poleAt(bay.kind), 0);
}

/** Bay-local. Puts the board back over a shadow, a hole or a loose rope. */
export function rehang(c: Ctx, ship: Vessel, bay: Bay) {
  const { ordinal, plate } = landmark(ship, bay);
  if (plate && bay.row) drawPlate(c, bay, plate, ordinal);
}
