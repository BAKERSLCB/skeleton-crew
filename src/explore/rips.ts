import { black, deep, gold, wood } from '../decks/palette';
import { brushes, type Ctx } from '../study/ink';

// Damage plates for the three cuts of sail, in each sail's own coordinates.
// Rips and patches share a place, so a mend covers the hole that was there.
// They stay clear of the crest in the middle of the cloth. On the gaff that is
// the kestrel, whose wing and tail reach aft to x = -424.
type Cut = 'square' | 'gaff' | 'jib';
type Paint = string | CanvasGradient;
interface Damage {
  rips: string[]; flaps: string[]; rags: string; shadow: string; stripes: string;
  ropes: string[]; frays: [number, number][]; patches: [x: number, y: number, w: number, h: number, angle: number][]; seam: [number, number][];
}
const cuts: Record<Cut, Damage> = {
  square: {
    rips: [
      'M140 34L214 46 187 78 240 160 184 128 206 204 158 160 128 96 158 84Z',
      'M-226 280L-206 176 -240 118 -190 146 -160 92 -156 172 -122 280Z',
      'M-158 22L-112 36 -128 74 -88 66 -112 108 -154 70Z',
      'M36 280L52 218 74 190 84 224 104 206 122 280Z',
    ],
    flaps: ['M187 78L240 160 196 136Z', 'M-206 176L-240 118 -216 214Z', 'M-128 74L-88 66 -106 96Z'],
    rags: 'M-247 6L-266 126 -240 98 -232 190 -210 112 -196 146 -186 62 -152 44 -140 112 -118 40 -56 24 -40 70 -16 20 64 22 84 96 100 38 126 32 138 142 160 82 178 200 196 98 220 134 238 6Z',
    shadow: 'M-244 8H236L232 34 126 24 -56 18 -188 38 -226 62Z',
    stripes: 'M-232 8H-195L-214 220H-262Z M156 8H198L214 220H168Z',
    ropes: ['M-284 4Q-338 120 -262 216Q-238 238 -252 268', 'M280 4Q322 76 292 140Q278 168 306 196'],
    frays: [[-252, 268], [306, 196]],
    patches: [[184, 112, 92, 118, .16], [-182, 170, 96, 104, -.14], [-122, 62, 66, 60, .2]],
    seam: [[56, 176], [74, 200], [66, 240]],
  },
  gaff: {
    rips: [
      'M-116 -290L-46 -278 -70 -222 -34 -140 -92 -172 -78 -84 -126 -158 -108 -226 -138 -248Z',
      'M-560 -70L-546 -166 -572 -204 -518 -192 -490 -250 -486 -172 -452 -70Z',
      'M-538 -350L-482 -336 -502 -302 -464 -306 -474 -274 -524 -300Z',
    ],
    flaps: ['M-70 -222L-34 -140 -76 -166Z', 'M-546 -166L-572 -204 -560 -130Z', 'M-502 -302L-464 -306 -480 -280Z'],
    rags: 'M-569 -369L-586 -236 -558 -276 -544 -190 -520 -292 -480 -336 -450 -262 -430 -332 -300 -310 -280 -250 -260 -304 -146 -286 -130 -172 -108 -232 -88 -106 -70 -226 -44 -176 -18 -280Z',
    shadow: 'M-566 -367L-20 -280 -24 -256 -300 -300 -540 -336Z',
    stripes: 'M-538 -366L-494 -358 -520 -180H-566Z M-131 -300L-67 -290 -66 -90H-124Z',
    ropes: ['M-600 -378Q-522 -250 -580 -168Q-600 -140 -574 -116', 'M-14 -4Q-92 40 -150 -28'],
    frays: [[-150, -28]],
    patches: [[-86, -184, 82, 132, .06], [-520, -166, 88, 92, -.16], [-502, -310, 60, 60, .2]],
    seam: [[-214, -124], [-206, -96], [-222, -72]],
  },
  jib: {
    rips: [
      'M104 116L176 152 160 190 226 226 164 220 142 268 126 196Z',
      'M272 350L292 266 322 244 334 288 368 280 372 350Z',
    ],
    flaps: ['M160 190L226 226 176 214Z'],
    rags: 'M5 0L26 142 46 84 66 214 90 110 150 146 162 226 190 170 300 224 306 290 332 244 470 308 530 337Q141 128 5 0Z',
    shadow: 'M5 0Q141 128 530 337L450 306 190 176 60 84Z',
    stripes: 'M27 40L98 108 80 260H40Z',
    ropes: ['M530 337Q380 420 262 330Q220 296 196 330'],
    frays: [[196, 330]],
    patches: [[158, 192, 84, 84, .4], [322, 286, 66, 56, .1]],
    seam: [[236, 232], [252, 262], [240, 288]],
  },
};

function plate(ds: string[], flip: number) {
  const p = new Path2D();
  for (const d of ds) p.addPath(new Path2D(d), { a: flip });
  return p;
}

/** Cut holes out of everything drawn until the returned function is called.
 * It then inks the torn edges and the cloth hanging from them. A marked sail
 * keeps only the two outer rips, clear of its crest. */
export function canvasRips(c: Ctx, cut: Cut, flip: 1 | -1, body: string, cloth: Paint, [tint, hem]: string[], mark = false) {
  const count = mark ? 2 : undefined;
  const rips = cuts[cut].rips.slice(0, count), flaps = cuts[cut].flaps.slice(0, count);
  const holes = plate(rips, flip), mask = new Path2D('M-900 -700H900V700H-900Z');
  mask.addPath(holes);
  c.save();
  c.clip(mask, 'evenodd');
  return () => {
    c.restore();
    c.save();
    c.clip(new Path2D(body));
    c.strokeStyle = hem;
    c.lineWidth = 16;
    c.stroke(holes);
    c.strokeStyle = black;
    c.lineWidth = 9;
    c.stroke(holes);
    c.restore();
    const rag = plate(flaps, flip);
    c.fillStyle = cloth;
    c.fill(rag);
    c.fillStyle = tint + '99';
    c.fill(rag);
    c.strokeStyle = black;
    c.lineWidth = 6;
    c.stroke(rag);
  };
}

/** What is left on a bare yard or stay. */
export function tatters(c: Ctx, cut: Cut, flip: 1 | -1, cloth: Paint, [stripe, shade]: string[]) {
  const { rags, shadow, stripes } = cuts[cut];
  const body = plate([rags], flip);
  c.save();
  c.fillStyle = cloth;
  c.fill(body);
  c.save();
  c.clip(body);
  c.fillStyle = stripe;
  c.fill(plate([stripes], flip));
  c.fillStyle = shade;
  c.fill(plate([shadow], flip));
  c.restore();
  c.strokeStyle = black;
  c.lineWidth = 8;
  c.stroke(body);
  c.restore();
}

export function slackRope(c: Ctx, cut: Cut, flip: 1 | -1) {
  const { group, pop, line } = brushes(c);
  const { ropes, frays } = cuts[cut];
  group(0, 0, 0, flip, 1);
  for (const d of ropes) {
    line(d, black, 10);
    line(d, '#d99a55', 4);
  }
  for (const [x, y] of frays) {
    const d = `M${x} ${y}l-9 17M${x} ${y}l1 20M${x} ${y}l11 15`;
    line(d, black, 7);
    line(d, '#d99a55', 3);
  }
  pop();
}

/** Mismatched cloth laid over each hole, with a few long sailmaker's stitches. */
export function clothPatches(c: Ctx, cut: Cut, flip: 1 | -1, [first, second, thread]: string[], mark = false) {
  const { group, pop, path, line, seg } = brushes(c);
  const { patches, seam } = cuts[cut];
  group(0, 0, 0, flip, 1);
  patches.slice(0, mark ? 2 : undefined).forEach(([x, y, w, h, angle], i) => {
    group(x, y, angle);
    const a = w / 2, b = h / 2;
    path(`M${-a} ${-b + 5}L${a - 6} ${-b} ${a} ${b - 6} ${-a + 5} ${b}Z`, i % 2 ? second : first, black, 7);
    line(`M${-a + 11} ${b - 13}L${-a + 9} ${-b + 14} ${a - 14} ${-b + 11}`, i % 2 ? gold : wood, 4);
    for (let k = -1; k <= 1; k++) for (const d of [-1, 1]) {
      seg(k * a * .62, d * (b - 10), k * a * .62 + 4, d * (b + 11), thread, 6);
      seg(d * (a - 10), k * b * .6, d * (a + 11), k * b * .6 + 4, thread, 6);
    }
    pop();
  });
  if (mark) return pop();
  line('M' + seam.join('L'), deep, 4);
  for (const [x, y] of seam) seg(x - 13, y - 3, x + 13, y + 5, thread, 5);
  pop();
}
