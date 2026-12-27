import { brushes, type Ctx } from '../study/ink';
import { lamp, wheel } from './props';
import { black, deep, gold, mist, navy, oak, paper, red, rust, sea, slate, teal, wood } from './palette';

// Coordinates from the stern edge of the first bay. Mirror the complete
// assembly about x=675 on the Black Fin, including the projectile origins.
export const weather = {
  wheel: [262, -100], grip: [189, -100], mast: [675, -26],
  boarding: [1328, -82], hook: [1283, -137], muzzle: [1293, -106],
  rowlock: [762, 431], lookout: [675, -805],
} as const;
export type CanvasState = 'sound' | 'torn' | 'lost' | 'patched';
export const clothState = (health: number, mending: boolean): CanvasState =>
  health <= 0 ? 'lost' : health >= 100 ? 'sound' : mending ? 'patched' : 'torn';

// High windowed stern, four narrow lights and a brass hurricane lantern.
// A raked iron cage on the Fin replaces the Wayward's turned balusters.
export function gallery(c: Ctx, foe: boolean) {
  const { group, pop, dot, seg, path, line, shade, fill } = brushes(c);
  const metal = foe ? slate : gold, trim = foe ? red : teal;
  group(-103, -22);
  path(foe ? 'M-85 78L-113 -194H69L59 -87 115 -35 112 34Z'
    : 'M-77 83L-111 -157 -91 -180 -93 -213Q2 -250 70 -204L68 -143 91 -105 89 -51 111 -20 99 31Z', deep, black, 11);
  if (foe) {
    for (let x = -85; x < 85; x += 47) path('M'+x+' -190l-29 -72 49 41 5 31Z', slate, black, 7);
  } else {
    path('M-104 -210Q-5 -268 80 -210Z', sea, black, 8);
    line('M-99 -211Q-4 -243 72 -211', gold, 7);
    for (let x = -81; x < 73; x += 31) seg(x,-206,x,-175,gold,9);
  }
  for (let j = 0; j < 4; j++) {
    group(-72 + j * 40, -119, foe ? -.115 : -.055);
    path('M-15 35V-12Q0 -43 15 -12V35Z', shade(-25, 36, paper, gold, wood), black, 6);
    seg(0,-18,0,36,oak,4);
    seg(-14,5,13,5,oak,4);
    fill('M-11 -8L-3 -15 -5 -3 -11 3Z', paper);
    pop();
  }
  for (const [y,w] of [[-209,97],[-167,107],[-77,99],[-29,108],[13,117]]) {
    seg(-w,y,w-11,y,black,19);
    seg(-w,y-2,w-11,y-2,metal,9);
    seg(-w,y-6,w-11,y-6,foe ? red : paper,3);
    for (let x = -w+8; x < w-16; x += 32) dot(x,y,3,oak);
  }
  for (const x of [-65,-2,59]) {
    path('M'+x+' -37l-23 -24h46Z',trim,black,4);
    dot(x,-53,6,gold);
  }
  seg(-13,-224,-13,-270,black,15);
  lamp(c, -13, -276, 1.55);
  pop();
}

export function prow(c: Ctx, foe: boolean) {
  const { group, pop, dot, path, fill, line } = brushes(c);
  group(1451, 7);
  if (foe) {
    path('M-81 5L23 -64 110 -90 63 23 6 43 -53 21 -99 64Z', slate, black, 10);
    path('M-37 -17L79 -71 43 -14 -6 -5Z', red, black, 6);
    path('M-108 96L-93 16 -21 12 67 37 26 157 -99 217Z', black, black, 8);
    fill('M-72 34L46 45 16 79 10 49 -22 91 -29 51 -56 82Z M-92 172L-72 100 -58 139 -32 94 -22 121 7 95 2 140Z', paper);
    path('M-137 199L22 121 40 146 -137 237Z', slate, black, 8);
    line('M-123 203L18 135', red, 5);
    path('M27 50L58 -25Q114 -42 129 -87Q150 46 65 123L79 65 52 41Z', mist, black, 8);
    fill('M60 3L115 -43Q102 3 87 28Z', slate);
    dot(28,-36,8,black);
  } else {
    // Carved storm petrel. Its spread wing follows the bowsprit.
    path('M-85 145Q-85 64 -16 12L-46 14Q-107 8 -121 -67Q-20 -43 4 -13Q32 -84 91 -65L127 -40Q62 -44 34 7Q-23 36 -53 126Z', gold, black, 10);
    fill('M-64 90Q-33 29 -5 20L18 9Q-8 17 -64 90M-106 -51Q-62 -38 -29 -17Q-59 -22 -106 -51', paper);
    line('M-90 -30Q-50 1 -16 -6M-63 -13Q-31 12 -4 4M-11 17Q-23 40 -6 47Q11 49 13 35', oak, 6);
    dot(76,-53,7,black);
    dot(78,-55,2,paper);
  }
  pop();
}

// Access is a separate foreground layer, so the drill and original six-room
// playtest retain a closed weather deck. Do not cover the walking lane.
export function hatches(c: Ctx, width: number, height: number, x: number, feet: number) {
  const { group, pop, dot, seg, path } = brushes(c);
  for (let col = 0; col < 3; col++) {
    group(col * width + x, feet - height);
    path('M-30 22L-24 -5H25L30 22Z',deep,black,6);
    for (const d of [-1,1]) {
      seg(20*d,0,20*d,height,black,13);
      seg(20*d,0,20*d,height,wood,7);
      seg(20*d,0,20*d,24,gold,8);
      dot(20*d,-2,7,black);
      dot(20*d,-3,5,gold);
    }
    for (let y = 14; y < height; y += 27) {
      seg(-22,y,22,y,black,11);
      seg(-20,y-1,20,y-1,gold,5);
    }
    pop();
  }
  // Running lines down to the winch. Stanchions keep both runs clear of Kit.
  for (const [x, top] of [[130,195],[301,195]]) {
    seg(top,-411,x,-42,black,9);
    seg(top,-411,x,-42,wood,4);
    seg(x,-42,x,14,black,10);
    seg(x,-42,x,14,gold,4);
    dot(x,-43,12,black); dot(x,-43,7,gold); dot(x,-43,3,navy);
  }
  for (const x of [1288, 1330]) {
    seg(x,-8,x,-81,black,20);
    seg(x,-12,x,-82,wood,10);
    seg(x-11,-82,x+11,-82,gold,9);
  }
  for (let i = 0; i < 4; i++) seg(1278,-63 + i*9,1340,-53 + i*9, paper,5);
}

// Alternate loadouts are art proofs for the outfitting and rowing issues.
// Render on their own transparent layers, never on top of a live harpoon.
export function deckCannon(c: Ctx) {
  const { group, pop, seg, path } = brushes(c);
  group(...weather.muzzle);
  path('M-186 72L-157 18H-55L-31 72Z',rust,black,8);
  seg(-195,9,0,0,black,77);
  seg(-184,3,-5,-4,slate,51);
  seg(-180,-7,-7,-14,mist,7);
  for (const x of [-159,-61,-9]) seg(x,-28,x+2,30,gold,11);
  for (const x of [-148,-67]) wheel(c,x,64,24,0,false);
  pop();
}
export function rowing(c: Ctx, stroke: number) {
  const { group, pop, path, seg, dot } = brushes(c);
  for (const offset of [-147, 0]) {
    group(weather.rowlock[0]+offset, weather.rowlock[1]);
    path('M-43 -9L-33 -93H42L45 -9Z',deep,black,8);
    seg(-41,-47,42,-47,wood,12);
    dot(0,0,16,black); dot(0,0,9,gold);
    group(0,0,stroke*.29);
    seg(-47,-51,105,64,black,20); seg(-47,-51,105,64,wood,10);
    path('M66 50L96 49 160 97 150 110 83 70Z',gold,black,6);
    pop(); pop();
  }
}
