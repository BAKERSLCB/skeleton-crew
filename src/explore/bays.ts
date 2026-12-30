import { brushes, type Ctx } from '../study/ink';
import { gun } from '../study/woodcut';
import { black, deep, navy, slate, sea, teal, mist, paper, gold, wood, oak, rust, red, random } from '../decks/palette';
import { fixture, hawser, keg, lamp, pin, skull, wheel } from '../decks/props';
import { drill } from '../decks/interior-state';
import { powderRack, reliquary, rigging, sailLoft, wardLight } from '../decks/gun-deck';
import { cargoLash, pumpHouse, pumpStroke, quarters, stores } from '../decks/hold';
import { armoury, bench, cabin, cell, galley, glint, kettle, keys, sickroom, stroke } from './chambers';
import { heals } from './bay-state';
import { drawLandmark } from './landmarks';
import { H, W, type Bay, type Kind, type Vessel } from './ships';

/**
 * `live` leaves out everything `drawBehind` and `drawFront` draw each frame.
 * `landmarks` adds a number and a keepsake to every repeated room.
 */
export interface BayOptions { live?: boolean; landmarks?: boolean }

const feet = 193.12;
const wall: Partial<Record<Kind, string>> = {
  cabin: '#85402e', cannons: '#7a3b32', armoury: '#514150',
  quarters: '#66394b', galley: '#a04429', infirmary: '#146064',
  cargo: '#714134', ward: '#17546a', pumps: '#1c455d', brig: '#21384e', oars: '#285060',
};

export function lining(c: Ctx, bay: Bay) {
  const { seg, path, dot, shade, group, pop } = brushes(c);
  const rng = random(229 + bay.id);
  c.fillStyle = shade(7, 187, '#131427', wall[bay.kind] ?? '#753a30', '#1d1523');
  c.fillRect(0, 0, W, H);
  for (let i = 0; i < 5; i++) {
    const y = 40 + i * 32;
    seg(0, y, W, y, '#0c102467', 4);
    for (let j = 0; j < 6; j++) {
      const x = 38 + rng() * 325, v = y - 7 - rng() * 18;
      seg(x, v, x + 12 + rng() * 33, v, '#f4b56224', 2.5);
    }
  }
  for (const d of [1, -1]) {
    group(d > 0 ? 0 : W, 0, 0, d, 1);
    path('M5 7H84Q44 24 7 80Z', oak, black, 6);
    seg(18, 48, 58, 15, wood, 6);
    dot(29, 28, 4, gold);
    pop();
  }
  seg(0, 179, W, 179, black, 11);
  seg(0, 190, W, 190, wood, 16);
  seg(0, 185, W, 185, '#df8951', 4);
  seg(0, 202, W, 202, oak, 10);
  for (let x = 39; x < W; x += 82) seg(x, 183, x - 6, 197, oak, 4);
}

function beams(c: Ctx, ship: Vessel) {
  const { group, pop, line, path, seg, fill, dot } = brushes(c);
  const width = W * ship.cols;
  const trim = ship.id === 'frigate' ? rust : ship.id === 'brigantine' ? sea : wood;
  for (let col = 0; col <= ship.cols; col++) {
    const end = col === 0 || col === ship.cols;
    for (let row = 0; row < ship.decks; row++) {
      group(W * col, H * row);
      const bottom = end ? H : 49;
      seg(0, 0, 0, bottom, black, 31);
      seg(0, 0, 0, bottom, wood, 17);
      seg(-4, 0, -4, bottom, oak, 7);
      if (!end) {
        // One door straddles each adjacent pair. Leave 40..102 for the ladder.
        path('M-34 187V85Q-34 50 0 49Q34 50 34 85V187Z', deep, black, 9);
        fill('M-30 185V85Q-27 47 7 54Q-17 56 -17 95V166Z', black);
        fill('M-32 186L-17 166H17L32 186Z', oak);
        seg(-21, 176, 22, 176, wood, 3);
        line('M-33 185V86Q-33 50 0 50Q33 50 33 86V185', wood, 5);
        seg(-33, 187, 33, 187, gold, 4);
      }
      for (const y of end ? [26, 181] : [26]) {
        seg(-17, y, 17, y, black, 17);
        seg(-13, y, 13, y, slate, 10);
        dot(0, y, 3, gold);
      }
      pop();
    }
  }
  for (let y = 0; y <= H * ship.decks; y += H) {
    seg(-17, y, width + 17, y, black, 24);
    seg(-13, y - 3, width + 13, y - 3, y === 0 ? gold : wood, 9);
    seg(-9, y + 6, width + 9, y + 6, trim, 4);
    for (let x = 16; x < width; x += 90) pin(c, x, y - 2, 4);
  }
  // Paint the hatch sill after the beams so each ladder visibly continues
  // through the overlying floor, even at the scale of the entire ship.
  for (let col = 0; col < ship.cols; col++) {
    for (let row = 0; row < ship.decks; row++) {
      group(W * col + 72, H * (row - 1) + feet);
      path('M-29 26L-25 0H25L29 26Z', deep, black, 7);
      for (const x of [-19, 19]) {
        seg(x, 0, x, H, black, 13);
        seg(x, 0, x, H, wood, 6);
        seg(x, 0, x, 23, gold, 7);
        pin(c, x, 0, 7);
      }
      for (let y = 13; y < H; y += 27) {
        seg(-22, y, 22, y, black, 11);
        seg(-21, y - 1, 21, y - 1, '#f6bc5b', 5);
      }
      pop();
    }
  }
}

/** The upper stay of the bell frame. It can part, so a live room draws its own. */
export const stay = (ship: Vessel) => ship.id === 'frigate' ? 'M233 51Q361 62 445 12' : 'M233 51Q85 59 -15 16';

function deckFittings(c: Ctx, bay: Bay, ship: Vessel, live: boolean) {
  const { path, seg, dot, line } = brushes(c);
  switch (bay.kind) {
    case 'helm':
      // Binnacle to the right of the wheel.
      path('M349 191L358 130H386L394 191Z', oak, black, 5);
      path('M350 135Q350 101 372 99Q393 100 393 135Z', gold, black, 6);
      dot(371, 119, 15, navy);
      line('M366 129L375 110', paper, 5);
      seg(346, 137, 397, 137, black, 10);
      seg(345, 136, 397, 136, gold, 4);
      break;
    case 'rigging':
      // Lash the bell frame to the lower end of the mainmast.
      if (!live) hawser(c, stay(ship), 6);
      hawser(c, ship.id === 'frigate' ? 'M313 160Q401 121 445 12' : 'M233 160Q63 102 -15 16', 6);
      for (const x of [233, 313]) {
        seg(x, 190, x, 56, black, 25);
        seg(x, 190, x, 56, wood, 14);
        for (const y of [67, 160, 179]) seg(x - 9, y, x + 9, y, gold, 5);
      }
      seg(208, 51, 340, 51, black, 25);
      seg(209, 50, 339, 50, oak, 14);
      seg(210, 47, 339, 47, gold, 5);
      for (const x of [232, 314]) pin(c, x, 53, 7);
      keg(c, 373, 190, .84);
      for (let i = 0; i < 5; i++) {
        const x = 354 + i * 9;
        line('M' + x + ' 130q-9 18 0 41', black, 11);
        line('M' + x + ' 130q-9 18 0 41', gold, 5);
      }
      break;
    case 'harpoon':
      for (const x of [363, 401]) {
        seg(x, 193, x, 135, black, 20);
        seg(x, 193, x, 135, wood, 10);
        seg(x - 9, 135, x + 9, 135, gold, 8);
      }
      for (let i = 0; i < 3; i++) hawser(c, 'M351 ' + (145 + 11 * i) + 'l61 9', 6);
      break;
    case 'deckgun':
      // An iron truck with brass tyres. Only the elevation gear moves.
      path('M207 165L224 101 315 104 358 159 360 175H205Z', rust, black, 7);
      seg(231, 137, 329, 137, gold, 6);
      for (const x of [239, 330]) wheel(c, x, 167, 32, 0, false);
      break;
  }
}

export function deckTools(c: Ctx, kind: Kind, workTime: number) {
  const { group, pop, path, fill, line, seg, dot, shade } = brushes(c);
  switch (kind) {
    case 'helm':
    case 'harpoon':
      group(262, feet);
      fixture(c, kind === 'helm' ? 0 : 2, workTime);
      pop();
      break;
    case 'rigging':
      group(273, 61, Math.sin(workTime * 3.7) * .22);
      seg(0, 3, 0, 28, black, 12);
      seg(0, 3, 0, 28, gold, 6);
      dot(0, 74, 12, black);
      dot(0, 74, 8, gold);
      path('M-35 70Q-22 56 -21 36Q-19 12 0 12Q19 12 21 36Q22 56 35 70Z', gold, black, 6);
      fill('M-19 57Q-14 23 -5 22L-6 57Z', paper);
      fill('M10 27L16 59H5Z', wood);
      seg(-33, 69, 33, 69, black, 9);
      seg(-33, 69, 33, 69, gold, 5);
      line('M1 80Q4 105 -14 110', paper, 4);
      pop();
      break;
    case 'deckgun':
      group(274, 110, -.13 - Math.sin(workTime * 1.6) * .07);
      path('M-70 4Q-76 -35 -34 -39L99 -30 133 -38V31L96 24 -43 38Q-70 33 -70 4Z',
        shade(-38, 33, slate, sea, deep), black, 8);
      line('M-53 -20L97 -14', mist, 6);
      for (const x of [-47, 42, 120]) {
        seg(x, -34, x, 31, black, 18);
        seg(x, -34, x, 30, gold, 8);
      }
      dot(133, -3, 10, gold, 34);
      dot(134, -3, 6, black, 27);
      pin(c, 0, 0, 19);
      pop();
      break;
  }
}

// Keep the warm lamp silhouette clear of gauges, helmets and ladder routes.
// The Ward and the Galley have their own luminous focus.
export const lamps: Partial<Record<Kind, [number, number]>> = {
  cannons: [322, 66], sails: [118, 46], pumps: [284, 31], quarters: [309, 44],
  cargo: [393, 55], cabin: [119, 37], armoury: [120, 37], infirmary: [118, 36],
  brig: [121, 44], oars: [121, 37],
};

export function furnish(c: Ctx, bay: Bay, ship: Vessel, live = false) {
  const { group, pop, seg, path, shade } = brushes(c);
  switch (bay.kind) {
    case 'cannons':
      // Elevate the shot rack behind the gun and keep the breech at hand height.
      path('M322 132V67Q359 45 397 65V132Z', shade(59, 130, navy, teal), black, 7);
      group(50, 0, 0, .86);
      powderRack(c);
      pop();
      if (live) break;
      group(6, -32, 0, .47);
      gun(c, 0);
      pop();
      break;
    case 'sails': sailLoft(c, live && !!ship.enemy); break;
    case 'ward': reliquary(c); break;
    case 'quarters':
      if (live && ship.enemy) { quarters(c, true); break; }
      quarters(c, false);
      // A hull with a real infirmary keeps no medicine in the berths.
      if (live && !heals(ship, bay)) { footlocker(c); break; }
      // Folded laundry occupies the otherwise empty medical shelf.
      path('M322 124H370L365 112H329Z', teal, black, 3);
      seg(327, 113, 365, 113, paper, 3);
      break;
    case 'pumps': pumpHouse(c); break;
    case 'cargo':
      stores(c);
      if (!live) cargoLash(c, 0);
      break;
    case 'cabin': cabin(c); break;
    case 'armoury': armoury(c); break;
    case 'infirmary':
      sickroom(c);
      if (live && ship.enemy) colours(c);
      break;
    case 'galley': galley(c); break;
    case 'brig': cell(c); break;
    case 'oars': bench(c); break;
  }
  const light = lamps[bay.kind];
  if (light) {
    const [x, y] = light;
    seg(x, 10, x, y - 4, black, 4);
    if (!live) lamp(c, x, y, .65);
  }
}

function footlocker(c: Ctx) {
  const { path, seg, dot } = brushes(c);
  path('M311 102H384V172H311Z', wood, black, 5);
  seg(347, 105, 347, 169, black, 5);
  for (const y of [116, 158]) seg(314, y, 381, y, oak, 6);
  for (const x of [338, 356]) {
    dot(x, 137, 6, black);
    dot(x, 137, 3.6, gold);
  }
}

// The Black Fin flies its colours over the cots. Nobody gets better here.
function colours(c: Ctx) {
  const { path, seg } = brushes(c);
  path('M231 27H319V86H231Z', rust, black, 5);
  seg(236, 33, 314, 33, red, 4);
  skull(c, 275, 60, .4);
}

/** Render once per vessel onto the static hull cache. */
export function drawBays(c: Ctx, ship: Vessel, { live = false, landmarks = false }: BayOptions = {}) {
  const { group, pop } = brushes(c);
  group();
  c.lineJoin = 'round';
  for (const bay of ship.rooms) {
    group(bay.col * W, (bay.row - 1) * H);
    if (bay.row) {
      lining(c, bay);
      furnish(c, bay, ship, live);
    } else deckFittings(c, bay, ship, live);
    pop();
  }
  beams(c, ship);
  if (landmarks) for (const bay of ship.rooms) drawLandmark(c, ship, bay);
  pop();
}

const charged = { ...drill, charging: true };
const stopped = { ...drill, pump: 0, water: .27 };
const running = { ...drill, pump: 1.4, water: .27 };

/** Motion follows the caller's clock, with separate staffing for each tool. */
export function drawTools(c: Ctx, ship: Vessel, timeSeconds: number, staffed: ReadonlySet<number>) {
  const { group, pop } = brushes(c);
  group();
  c.lineJoin = 'round';
  for (const bay of ship.rooms) {
    const active = staffed.has(bay.id);
    const t = active ? timeSeconds : 0;
    group(bay.col * W, (bay.row - 1) * H);
    if (!bay.row) deckTools(c, bay.kind, t);
    else switch (bay.kind) {
      case 'sails': rigging(c, t, drill); break;
      case 'ward': wardLight(c, timeSeconds, active ? charged : drill); break;
      case 'pumps': pumpStroke(c, t, active ? running : stopped); break;
      case 'oars': stroke(c, t); break;
      case 'brig': keys(c, timeSeconds); break;
      case 'galley': kettle(c, timeSeconds); break;
      case 'cabin': glint(c, timeSeconds, 329, 59); break;
      case 'armoury': glint(c, timeSeconds, 373, 54); break;
      case 'cargo': glint(c, timeSeconds, 327, 115); break;
      case 'infirmary': glint(c, timeSeconds, 278, 53); break;
      case 'cannons': glint(c, t, 274, 118); break;
    }
    pop();
  }
  pop();
}
