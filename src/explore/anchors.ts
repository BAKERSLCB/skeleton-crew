import { HARPOON, HELM, WHEEL_GRIP } from '../decks/props';
import { MUZZLE } from '../study/woodcut';
import { BELL, DECK_GUN, FITTING_X, GUN, POSTS, RUNGS } from './bays';
import { station } from './crew';
import { mastsByStation, type Fitting, type Look } from './look';
import { oarPoints, type Stroke } from './oars';
import { sailCentre } from './rig';
import { EDGE, FEET, H, LADDER_X, SKIRT, W, level, type Bay, type Vessel } from './ships';

// Every point is in ship coordinates: x from the stern edge of the first bay,
// y = 0 at the top of the first enclosed deck. Mirror the finished point for a
// ship that faces left. The constants belong to the drawings themselves.
export interface Point { x: number; y: number }
export interface BayAnchors {
  /** The line boots stand on, between the ladder and the far side of the bay. */
  feet: { y: number; from: number; to: number };
  /** Where one worker stands at the tool, and which way they face. */
  work: Point & { facing: -1 | 1 };
  /** Mouth of an interior side gun or a fitted deck gun. */
  muzzle?: Point;
  /** Point of the loaded harpoon and the reel its line runs from. */
  harpoon?: { tip: Point; line: Point };
  /** The spoke on the side of the wheel nearest the helmsman. */
  wheel?: Point;
  /** Belaying point on the bell frame, and the middle of each mast's canvas. */
  rigging?: { belay: Point; canvas: Point[] };
  /** One entry per rower in a fitted bank. */
  oars?: { stand: Point; grip: Point; port: Point; blade: Point }[];
}
export interface Ladder { col: number; row: number; x: number; top: number; bottom: number; rungs: number[] }

const turned = ({ x, y }: Point, angle: number): Point =>
  ({ x: x * Math.cos(angle) - y * Math.sin(angle), y: x * Math.sin(angle) + y * Math.cos(angle) });

export function bayAnchors(ship: Vessel, bay: Bay, look?: Look, stroke: Stroke = 'still'): BayAnchors {
  const at = (x: number, y: number): Point => ({ x: bay.col * W + x, y: (bay.row - 1) * H + y });
  const [stand, facing] = station(bay);
  const found: BayAnchors = {
    feet: { y: level(bay.row), from: bay.col * W + LADDER_X, to: (bay.col + 1) * W },
    work: { ...at(stand, FEET), facing },
  };
  const fitting: Fitting | Bay['kind'] = bay.row ? bay.kind : look?.mounts[bay.id] ?? bay.kind;
  switch (fitting) {
    case 'cannons':
      found.muzzle = at(GUN.x + MUZZLE.x * GUN.scale, GUN.y + MUZZLE.y * GUN.scale);
      break;
    case 'deckgun': {
      const p = turned(DECK_GUN.muzzle, DECK_GUN.rest);
      found.muzzle = at(DECK_GUN.x + p.x, DECK_GUN.y + p.y);
      break;
    }
    case 'harpoon': {
      const tip = turned(HARPOON.tip, HARPOON.tilt);
      found.harpoon = {
        tip: at(FITTING_X + tip.x, FEET + HARPOON.y + tip.y),
        line: at(FITTING_X + HARPOON.reel.x, FEET + HARPOON.reel.y),
      };
      break;
    }
    case 'helm':
      found.wheel = at(FITTING_X - WHEEL_GRIP * HELM.r / 80, FEET + HELM.y);
      break;
    case 'rigging':
      found.rigging = {
        belay: at(BELL.posts[0], BELL.belay),
        canvas: mastsByStation(ship).get(bay.id)!.map(i => sailCentre(ship, i)),
      };
      break;
    case 'oars':
      if (!look || look.oars[bay.id]) found.oars = oarPoints(stroke).map(({ stand, grip, port, blade }) =>
        ({ stand: at(stand.x, stand.y), grip: at(grip.x, grip.y), port: at(port.x, port.y), blade: at(blade.x, blade.y) }));
      break;
  }
  return found;
}

/** The lashed posts at the bow: the rail to cross and where to stand for it. */
export function boardingRail(ship: Vessel): { rail: Point; feet: Point } {
  const x = (ship.cols - 1) * W + (POSTS.x[0] + POSTS.x[1]) / 2;
  return { rail: { x, y: POSTS.y - H }, feet: { x, y: level(0) } };
}

/** One ladder per column between each deck and the next one down. */
export function ladders(ship: Vessel): Ladder[] {
  return Array.from({ length: ship.cols * ship.decks }, (_, i) => {
    const col = i % ship.cols, row = Math.floor(i / ship.cols), top = level(row);
    const rungs: number[] = [];
    for (let y = RUNGS.first; y < H; y += RUNGS.step) rungs.push(top + y);
    return { col, row, x: col * W + LADDER_X, top, bottom: level(row + 1), rungs };
  });
}

/** The box of a hull layer, from pennants to swell. The oars and their water dip
 * up to 5 units below it, since they are drawn each frame and never baked. */
export const hullBounds = (ship: Vessel) =>
  ({ left: -EDGE, right: ship.cols * W + EDGE, top: -ship.rise, bottom: ship.decks * H + SKIRT });
