import { black, deep, gold, mist, navy, oak, paper, slate, wood } from '../decks/palette';
import { pin, porthole } from '../decks/props';
import { brushes, type Ctx } from '../study/ink';
import { oarBays, type Look } from './look';
import { FEET, H, W, type Vessel } from './ships';

/** Turns through one stroke: catch at 0, release at .5, then the return. */
export type Stroke = number | 'still';
// Local to the bay. Each oar pivots in a port through the wale below the hold.
// The deck timber hides the loom between the slot in the floor and the port.
export const OAR = {
  x: [274, 391], stand: -116, y: H + 39, rake: -.506, swing: .27, inboard: 186, outboard: 74, floor: 174,
} as const;
const PORT = { half: 37, height: 17 }, WATER = 72;

/** Rotation of the loom and how far it is drawn in on the return. */
function pose(stroke: Stroke) {
  if (stroke === 'still') return { angle: OAR.rake, draw: 0 };
  const turn = stroke * Math.PI * 2;
  return { angle: OAR.rake - OAR.swing * Math.cos(turn), draw: 24 * Math.max(0, -Math.sin(turn)) };
}
/** Rower, hand grip, port and blade of both oars in a bank, in bay coordinates.
 * The first rower stands at the ordinary work position. */
export function oarPoints(stroke: Stroke = 'still') {
  const { angle, draw } = pose(stroke);
  const at = (x: number, along: number) => ({ x: x - Math.sin(angle) * along, y: OAR.y + Math.cos(angle) * along });
  return OAR.x.map(x => ({
    stand: { x: x + OAR.stand, y: FEET }, grip: at(x, 14 - OAR.inboard - draw),
    port: { x, y: OAR.y }, blade: at(x, OAR.outboard - draw),
  }));
}

/** Ports in the outer planking. Shutters close them where no bench is fitted. */
export function ports(c: Ctx, ship: Vessel, look: Look) {
  const { group, pop, path, seg, line, fill } = brushes(c);
  const { half, height } = PORT;
  for (const bay of oarBays(ship)) for (const [i, x] of OAR.x.entries()) {
    group(bay.col * W + x, (bay.row - 1) * H + OAR.y);
    // One plank carries both ports of a bank.
    if (!i) path(`M-57 -25H${OAR.x[1] - x + 57}L${OAR.x[1] - x + 51} 25H-51Z`, oak, black, 6);
    path(`M${-half} ${-height}H${half}V${height}H${-half}Z`, look.oars[bay.id] ? black : wood, black, 13);
    line(`M${-half} ${-height}H${half}V${height}H${-half}Z`, gold, 5);
    if (look.oars[bay.id]) fill(`M${-half + 4} ${height - 9}H${half - 4}V${height - 3}H${-half + 4}Z`, slate);
    else {
      for (const y of [-6, 6]) seg(-half + 4, y, half - 4, y, black, 3);
      for (const d of [-1, 1]) {
        seg(d * 21, -height, d * 21, height, black, 10);
        seg(d * 21, -height, d * 21, height, gold, 4);
      }
      pin(c, 0, 1, 6);
    }
    pop();
  }
}

/** Slots in the floor for the looms. Painted over the deck timbers. */
export function slots(c: Ctx, ship: Vessel, look: Look) {
  const { group, pop, path, seg } = brushes(c);
  for (const bay of oarBays(ship)) if (look.oars[bay.id]) for (const x of OAR.x) {
    group(bay.col * W + x + Math.tan(OAR.rake) * (OAR.y - OAR.floor), (bay.row - 1) * H + OAR.floor);
    path('M-38 3L-32 -7H32L38 3V15H-38Z', deep, black, 5);
    seg(-36, 17, 36, 17, gold, 5);
    pop();
  }
}

/** An unfitted rowing space: bare walls and the bolts for its benches. */
export function vacant(c: Ctx) {
  const { seg } = brushes(c);
  for (const x of [226, 349]) {
    porthole(c, x + 5, 78, 1.13);
    seg(x - 48, 172, x + 48, 172, black, 14);
    seg(x - 45, 170, x + 45, 170, slate, 6);
    for (const d of [-36, 0, 36]) pin(c, x + d, 171, 6);
  }
}

function clipped(c: Ctx, y: number, height: number, draw: () => void) {
  c.save();
  c.beginPath();
  c.rect(-W, y, 3 * W, height);
  c.clip();
  draw();
  c.restore();
}

/** Draw each frame after the flags and swell, so the blades stay in view. A single stroke
 * sets every bank, or pass a function to row each bank at its own pace. */
export function drawOars(c: Ctx, ship: Vessel, look: Look, stroke: Stroke | ((bay: number) => Stroke)) {
  const { group, pop, seg, path, fill } = brushes(c);
  c.save();
  c.lineJoin = c.lineCap = 'round';
  for (const bay of oarBays(ship)) {
    if (!look.oars[bay.id]) continue;
    const beat = typeof stroke === 'function' ? stroke(bay.id) : stroke;
    const { angle, draw } = pose(beat);
    group(bay.col * W, (bay.row - 1) * H);
    for (const x of OAR.x) {
      const oar = () => {
        group(x, OAR.y, angle);
        c.translate(0, -draw);
        seg(0, -OAR.inboard, 0, OAR.outboard - 40, black, 21);
        seg(0, -OAR.inboard, 0, OAR.outboard - 40, wood, 12);
        seg(-2, 8 - OAR.inboard, -2, OAR.outboard - 44, '#e58b4c', 3);
        seg(0, -OAR.inboard, 0, 40 - OAR.inboard, gold, 13);
        path(`M-9 ${OAR.outboard - 50}L-17 ${OAR.outboard - 24} -15 ${OAR.outboard + 12} 15 ${OAR.outboard + 12} 17 ${OAR.outboard - 24} 9 ${OAR.outboard - 50}Z`, gold, black, 6);
        fill(`M-10 ${OAR.outboard - 23}L-2 ${OAR.outboard - 40}V${OAR.outboard + 7}H-10Z`, paper);
        pop();
      };
      clipped(c, 0, OAR.floor + 4, oar);
      // One cut end hides under the lip of the port, the other in the water.
      clipped(c, OAR.y - PORT.height + 1, PORT.height + WATER + 7, oar);
      seg(x - PORT.half, OAR.y - PORT.height, x + PORT.half, OAR.y - PORT.height, black, 9);
      seg(x - PORT.half, OAR.y - PORT.height, x + PORT.half, OAR.y - PORT.height, gold, 4);
      const pull = beat === 'still' ? 0 : Math.max(0, Math.sin(beat * Math.PI * 2));
      // Water closes over the tip. The pull throws a curl ahead of the blade.
      const { blade } = oarPoints(beat)[OAR.x.indexOf(x)];
      group(blade.x, OAR.y + WATER);
      if (draw < 8) fill('M-44 6L-14 -5 9 0 38 -5 58 5 21 13 -17 11Z', navy);
      if (pull > .05) {
        group(24, 0, 0, pull);
        fill('M-34 1L-46 -13 -17 -7 1 -18 14 -6 48 -11 36 -1 16 5Z', mist);
        pop();
      }
      pop();
    }
    pop();
  }
  c.restore();
}
