import { brushes, type Ctx } from '../study/ink';
import { black, slate, sea, teal, mist, paper, gold, wood, oak, rust, red } from '../decks/palette';
import { furnish, lining, type BayOptions } from './bays';
import { books } from '../decks/gun-deck';
import { cauldron, galley } from './chambers';
import { drawLandmark } from './landmarks';
import { type Step } from './bay-state';
import { H, W, type Bay, type Kind, type Vessel } from './ships';

// Damage to the fixed fittings. Each step keeps the one before it, so a room
// goes from scarred, to one part out of place, to a machine nobody could use.
type Fix = (region: string, move: [x: number, y: number, turn: number], pivot: [number, number], under?: string | (() => void), part?: () => void) => void;
interface Site { c: Ctx; step: Step; shift: Fix; bare: () => void }

/** A split in the timber, dark with a raw edge. */
export function crack(c: Ctx, x: number, y: number, size = 1, turn = 0) {
  const { group, pop, line } = brushes(c);
  group(x, y, turn, size);
  const d = 'M-3 -26L5 -13 -4 -3 7 8 0 17 5 28M-4 -3L-15 3M7 8L18 5';
  line(d, black, 9);
  line('M-1 -25L7 -13 -2 -3 9 8 2 17 7 27', '#ffc36a', 2.5);
  pop();
}

/** A hole knocked through a surface. */
export function gash(c: Ctx, x: number, y: number, size = 1, turn = 0) {
  const { group, pop, path, fill } = brushes(c);
  group(x, y, turn, size);
  path('M-30 -8L-17 -11 -19 -26 -5 -15 6 -29 10 -14 27 -18 19 -4 33 5 16 9 19 24 3 15 -7 27 -11 13 -28 17 -19 4Z', black, wood, 4);
  fill('M-30 -8L-17 -11 -14 -5ZM10 -14L27 -18 15 -7ZM19 24L3 15 12 11ZM-28 17L-19 4 -12 10Z', '#ffbe63');
  pop();
}

/** Broken boards lying on the deck at (x, 190). */
export function splinters(c: Ctx, x: number, size = 1) {
  const { group, pop, path } = brushes(c);
  group(x, 186, 0, size);
  path('M-40 2L-29 -7 7 -3 12 4 2 7 -35 8Z', wood, black, 5);
  path('M-4 0L25 -14 31 -9 22 -4 28 0 3 9Z', oak, black, 5);
  path('M31 6L44 -3 51 3 45 9Z', gold, black, 4);
  pop();
}

function shards(c: Ctx, x: number, y: number, color: string) {
  const { group, pop, path } = brushes(c);
  group(x, y);
  path('M-19 5L-12 -8 -5 6Z', color, black, 3);
  path('M0 6L6 -13 15 5Z', color, black, 3);
  path('M20 6L25 -2 32 7Z', color, black, 3);
  pop();
}

const sites: Partial<Record<Kind, (s: Site) => void>> = {
  cabin({ c, step, shift }) {
    const { line, path, seg } = brushes(c);
    if (step >= 2) shift('M308 99A40 40 0 1 1 367 99Z', [-42, 88, 0], [338, 99], () => {
      // The curtain the globe used to stand in front of.
      c.fillStyle = '#15606f';
      c.fillRect(280, 20, 104, 92);
      seg(338, 20, 338, 112, black, 7);
      seg(280, 64, 390, 64, black, 8);
      path('M294 17H404Q407 61 386 83L401 139H356L372 81Q323 66 294 17Z', rust, black, 5);
      line('M339 26Q347 60 376 72', red, 6);
    });
    if (step >= 3) {
      shift('M172 111H306V182H172Z', [2, 26, -.26], [306, 150]);
      seg(184, 113, 308, 113, black, 15);
      seg(188, 112, 304, 112, wood, 7);
    }
    line('M213 60L238 74 226 88M238 74L262 66 270 84M262 66L257 48', black, 8);
    line('M213 60L238 74 226 88M238 74L262 66 270 84M262 66L257 48', mist, 3);
    if (step >= 2) gash(c, 250, 74, 1.15);
    if (step < 3) return;
    path('M126 180L150 164 188 170 204 184 166 192Z', paper, black, 5);
    line('M146 176L184 180', rust, 4);
    splinters(c, 330);
  },
  armoury({ c, step, shift }) {
    const { path, seg } = brushes(c);
    if (step >= 3) shift('M296 38L388 28 410 42V178H296L340 118 338 76Z', [4, 46, .5], [330, 140]);
    if (step >= 2) shift('M293 51A50 50 0 1 1 292 51Z', [-34, 50, -.5], [293, 101]);
    else crack(c, 300, 92, 1.15, .5);
    // A pike has jumped out of the top rail.
    seg(147, 181, 210, 52, black, 13);
    seg(147, 181, 210, 52, wood, 6);
    path('M224 22L224 50 208 57 198 47Z', mist, black, 4);
    if (step < 2) return;
    gash(c, 296, 70, .8);
    if (step >= 3) { gash(c, 356, 72, 1); splinters(c, 204); }
  },
  infirmary({ c, step, shift }) {
    const { path, line } = brushes(c);
    if (step >= 2) shift('M193 88Q230 76 262 92L340 92V178H193Z', [0, 2, .15], [200, 170]);
    if (step >= 3) {
      shift('M340 29H405V175H340Z', [2, 7, .1], [404, 175]);
      gash(c, 382, 60, .9);
    }
    line('M228 119L247 128 239 142 261 150', black, 7);
    line('M228 119L247 128 239 142 261 150', paper, 2.5);
    shards(c, 352, 178, teal);
    path('M322 180Q340 171 361 181Q346 188 322 180Z', sea, black, 3);
    if (step >= 2) splinters(c, 318, .85);
    if (step >= 3) crack(c, 372, 122, 1.1);
  },
  galley({ c, step, shift, bare }) {
    const { group, pop, path, fill, seg } = brushes(c);
    if (step === 1) {
      crack(c, 320, 130, 1.05, -.4);
      shift('M348 35H384V92H348Z', [-30, 94, 1.3], [366, 70]);
      return;
    }
    // Everything on the hob is on the floor and the fire is out.
    bare();
    galley(c, false);
    path('M124 183Q142 166 171 176L214 181 196 191 141 192Z', gold, black, 5);
    fill('M141 182L166 178 187 184 151 187Z', paper);
    if (step === 3) {
      path('M196 121L240 128 268 146 300 136 352 120 346 177H200Z', black, null);
      for (const [x, y, a] of [[222, 168, .3], [252, 176, -.2], [284, 170, .3], [316, 177, 0], [334, 160, -.3], [268, 158, .5], [304, 154, -.5], [232, 146, -.4]]) {
        group(x, y, a);
        path('M-16 -9H16V9H-16Z', wood, black, 5);
        seg(-11, -5, 9, -5, '#e78a50', 2.5);
        pop();
      }
    } else crack(c, 320, 134, 1.15, -.4);
    group(208, step === 3 ? 124 : 138, -.95);
    cauldron(c);
    if (step === 3) crack(c, 14, 2, .8, .6);
    pop();
  },
  brig({ c, step, shift }) {
    const { path, seg } = brushes(c);
    if (step >= 2) shift('M259 92H319V135H259ZM266 94V88C266 50 312 50 312 88V94Z', [-116, 46, -.35], [289, 110], '#0d1730');
    // The bars bow outwards where somebody hit them.
    const bent = (x: number, by: number) => {
      const d = 'M' + x + ' 40Q' + (x + by) + ' 92 ' + x + ' 146';
      brushes(c).line(d, black, 19);
      brushes(c).line(d, slate, 10);
    };
    if (step >= 2) path('M238 46H340V134H238Z', '#0d1730', null);
    bent(238, -30);
    bent(340, 26);
    if (step < 3) { if (step === 2) bent(306, 34); return; }
    path('M213 46H364V134H213Z', '#0d1730', null);
    bent(206, -14);
    bent(372, 12);
    for (const [x, a] of [[232, -.5], [330, .42]]) {
      const { group, pop } = brushes(c);
      group(x, 126, a);
      seg(0, -20, 0, 54, black, 19);
      seg(0, -20, 0, 54, slate, 10);
      seg(-3, -18, -3, 50, '#769092', 3);
      pop();
    }
    gash(c, 292, 38, 1);
    splinters(c, 288);
  },
  oars({ c, step, shift }) {
    crack(c, 262, 134, 1, 1.2);
    if (step >= 2) { shift('M296 110H403V179H296Z', [0, 8, .22], [306, 170]); gash(c, 352, 128, .8); }
    if (step >= 3) { shift('M172 110H280V179H172Z', [0, 12, -.3], [270, 170]); gash(c, 224, 126, 1); splinters(c, 292); }
  },
  quarters({ c, step, shift }) {
    const { line, path } = brushes(c);
    if (step >= 3) shift('M124 98H284V160H124Z', [0, 4, -.3], [280, 107]);
    if (step >= 2) {
      shift('M124 44H166L188 37H234L240 48H284V98H124Z', [0, 2, .42], [122, 54]);
      line('M288 55Q300 82 284 104', black, 8);
      line('M288 55Q300 82 284 104', gold, 3);
    } else {
      path('M222 72L238 79 233 88 246 95 226 99 214 90Z', black, wood, 3);
    }
    crack(c, 118, 82, .9);
    if (step >= 3) { crack(c, 290, 130, 1.2); gash(c, 352, 66, 1.1); splinters(c, 236); }
  },
  cargo({ c, step, shift }) {
    const { path, dot } = brushes(c);
    if (step >= 3) {
      shift('M240 64H352V180H240Z', [6, -2, .5], [340, 172]);
      path('M196 190Q214 172 252 181L302 188 262 195Z', gold, black, 5);
      for (const [x, y] of [[222, 183], [246, 187], [272, 189]]) { dot(x, y, 8, black, 5); dot(x, y - 1, 6, gold, 3.5); }
    }
    crack(c, 142, 132, 1.1, .4);
    if (step >= 2) gash(c, 376, 134, .85);
    if (step >= 3) gash(c, 228, 140, .9, .5);
  },
  pumps({ c, step, shift }) {
    const { path, line, seg } = brushes(c);
    if (step >= 2) shift('M266 37H347V88H266Z', [-4, 15, -.24], [345, 64]);
    if (step >= 3) shift('M369 83A37 37 0 1 1 368 83Z', [-52, 40, .3], [369, 120]);
    crack(c, 214, 138, .95);
    if (step >= 2) {
      path('M349 44L357 52 349 60 358 70 349 80 338 72 340 50Z', black, gold, 3);
      crack(c, 134, 136, 1);
    }
    if (step < 3) return;
    path('M116 121L137 131 129 146 144 158 116 163Z', black, '#c98743', 3);
    seg(369, 104, 369, 134, black, 14);
    line('M369 108V130', rust, 7);
    splinters(c, 268);
  },
  sails({ c, step }) {
    const { line, path } = brushes(c);
    crack(c, 202, 136, 1);
    if (step < 2) return;
    // Turns have slipped off the drum.
    for (const [x, r] of [[228, 26], [252, 22]]) {
      line('M' + x + ' 158Q' + (x - r) + ' 192 ' + (x + 8) + ' 190Q' + (x + r + 14) + ' 188 ' + (x + 16) + ' 160', black, 11);
      line('M' + x + ' 158Q' + (x - r) + ' 192 ' + (x + 8) + ' 190Q' + (x + r + 14) + ' 188 ' + (x + 16) + ' 160', '#d69648', 6);
    }
    if (step < 3) return;
    path('M196 124H288L270 134 284 146 262 154 272 162H200L212 148 198 140Z', black, wood, 4);
    splinters(c, 290);
  },
  ward({ c, step, shift }) {
    if (step >= 3) shift('M112 22H187V112H112Z', [104, 60, -1.75], [128, 110]);
    if (step >= 2) shift('M187 22H262V112H187Z', [22, 62, .8], [246, 108]);
    crack(c, 236, 154, .9, 1.3);
    if (step >= 2) {
      shift('M310 126H389V178H310Z', [-18, 4, .35], [360, 178], undefined, () => books(c));
      crack(c, 150, 166, .9, -1.3);
    }
    if (step >= 3) { gash(c, 352, 52, 1); splinters(c, 292); }
  },
  cannons({ c, step, shift }) {
    const { dot } = brushes(c);
    // Keep the keg and the rack behind the gun, which tilts by itself.
    if (step >= 2) shift('M190 36H266V104H190Z', [-6, 14, -.3], [262, 96]);
    crack(c, 164, 126, .85, .2);
    if (step < 2) return;
    const loose = step === 3 ? [118, 142, 166, 330, 356, 384] : [128, 154, 372];
    for (const [i, x] of loose.entries()) {
      const y = 182 + i % 2 * 5;
      dot(x, y, 12, black);
      dot(x, y - 2, 9, slate);
      dot(x - 3, y - 5, 2.6, mist);
    }
    if (step === 3) gash(c, 374, 92, 1.15);
  },
};

// Fixed light sources painted into the lining. Restore them with the planks.
const glow: Partial<Record<Kind, [number, number, number, string]>> = {
  infirmary: [298, 75, 130, '#55eadc52'], galley: [274, 138, 106, '#ff641f8c'], ward: [358, 149, 64, '#669dcd54'],
};

/** Bay-local. Rows below the open deck only. */
export function wreck(c: Ctx, ship: Vessel, bay: Bay, step: Step, { landmarks }: BayOptions = {}) {
  if (!step || !bay.row) return;
  const { group, pop, halo } = brushes(c);
  // Lift one part of the painted room out, mend the planks behind it and put
  // it down somewhere else. The art itself stays in one place in the code.
  const bare = () => {
    c.save();
    c.beginPath();
    c.rect(104, 13, 306, 194);
    c.clip();
    lining(c, bay);
    c.restore();
  };
  // The bucket, bell and horseshoe hang on the wall, not on the shot rack.
  const hung = bay.kind === 'cannons';
  const keep = () => {
    c.translate(-bay.col * W, (1 - bay.row) * H);
    drawLandmark(c, ship, bay);
  };
  const shift: Fix = (region, [dx, dy, turn], [px, py], under, part) => {
    const shape = new Path2D(region);
    c.save();
    c.clip(shape);
    if (typeof under === 'string') { c.fillStyle = under; c.fillRect(0, 0, W, H); }
    else if (under) under();
    else {
      lining(c, bay);
      const g = glow[bay.kind];
      if (g) halo(...g);
    }
    c.restore();
    group(px + dx, py + dy, turn);
    c.translate(-px, -py);
    if (part) part();
    else {
      c.clip(shape);
      furnish(c, bay, ship, true);
    }
    if (landmarks && !part && !hung) {
      keep();
    }
    pop();
  };
  sites[bay.kind]?.({ c, step, shift, bare });
  if (landmarks && hung && step > 1) { group(); keep(); pop(); }
}

// Smoke stains and lost lamplight. Drawn over the fittings and under the crew.
export function gloom(c: Ctx, step: Step) {
  if (step < 2) return;
  c.fillStyle = step === 2 ? '#070a1830' : '#070a185c';
  c.fillRect(17, 12, W - 34, 169);
}
