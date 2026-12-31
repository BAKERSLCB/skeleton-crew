/**
 * Canvas on the fleet's hulls (#74). Each rigging bay on the open deck works certain masts, and its health is the
 * health of their canvas: a hit there is one hit on one number. The winch in the Sails room below hauls all of it.
 *
 * Thrust, dodge, readouts and drawing ask here, and every answer is a pure read. `canvas.ts` says how far it can be mended.
 */
import type { ShipId } from './boarding';
import { CANVAS, mendable, torn } from './canvas';
import type { Combat, Ship } from './combat';
import type { CanvasState } from './decks/weather-deck';
import { taskOf } from './duty';
import { mastsByStation } from './explore/look';
import { HULL_PLANS, kindAt, planOf, spaceName, type HullId } from './plans';

const rigs = new Map<HullId, ReadonlyMap<number, number>>();
/** Masts worked from each rigging bay of a hull, stern to bow. */
export function mastsOf(hull: HullId): ReadonlyMap<number, number> {
  let rig = rigs.get(hull);
  if (!rig) rigs.set(hull, rig = new Map([...mastsByStation(HULL_PLANS[hull].vessel!)].map(([bay, masts]) => [bay, masts.length])));
  return rig;
}
const rigOf = (ship: Ship) => mastsOf(ship.hullClass!);
const winches = (ship: Ship) => planOf(ship).stations.sails.filter(id => kindAt(ship, id) === 'sails');

// ---- condition and pull -----------------------------------------------------------
/** How the canvas worked from this bay looks: whole, torn, gone, or sewn back as far as it goes. */
export function canvasState(c: Combat, side: ShipId, bay: number): CanvasState {
  const ship = c[side], { health } = ship.rooms[bay];
  return health < CANVAS.lost ? 'lost' : health < CANVAS.patch ? 'torn' : torn(ship, bay) ? 'patched' : 'sound';
}
const captured = (c: Combat, side: ShipId, id: number) => c.boarding.capture[side][id].captured;
// `boarders` and `water` can be left out below to see what each of them costs.
const working = (c: Combat, side: ShipId, id: number, boarders: boolean, water: boolean) =>
  boarders && captured(c, side, id) ? 0 : c[side].rooms[id].health / 100 * (water ? 1 - c[side].rooms[id].water * .65 : 1);
/** The share of the pull the winch leaves her: never less than hauling by hand, and all of it on a hull built without one. */
function winch(c: Combat, side: ShipId, boarders = true, water = true): number {
  const below = winches(c[side]);
  return below.length ? CANVAS.byHand + (1 - CANVAS.byHand) * below.reduce((n, id) => n + working(c, side, id, boarders, water), 0) / below.length : 1;
}
function pull(c: Combat, side: ShipId, boarders = true, water = true): number {
  let masts = 0, sum = 0;
  for (const [bay, n] of rigOf(c[side])) { masts += n; if (c[side].rooms[bay].health >= CANVAS.lost) sum += n * working(c, side, bay, boarders, water); }
  return sum > 0 ? sum / masts * winch(c, side, boarders, water) : 0;
}
/** 0 to 1: how much of her canvas still pulls, each bay counted by the masts it works. No canvas, no thrust and no dodge. */
export const sailCondition = (c: Combat, side: ShipId) => pull(c, side);
/** Boarders are all that keeps her canvas from pulling, so it needs fighting for rather than mending. */
export const sailsHeld = (c: Combat, side: ShipId) => pull(c, side) <= 0 && pull(c, side, false) > 0;
/** The share of the pull that damage, water and boarders each take away. `stuck` means nobody can mend it any further here. */
export function sailLosses(c: Combat, side: ShipId): { captured: number; damaged: number; flooded: number; stuck: boolean } {
  const all = pull(c, side), free = pull(c, side, false), dry = pull(c, side, false, false);
  return { captured: free > 0 ? 1 - all / free : 0, damaged: 1 - dry, flooded: dry > 0 ? 1 - free / dry : 0,
    stuck: !planOf(c[side]).stations.sails.some(id => mendable(c[side], id)) };
}

// ---- what the captain reads -------------------------------------------------------
export interface SailTarget { space: number; name: string; state: CanvasState;
  /** 0 to 1: the canvas itself, whoever holds the bay. */
  condition: number;
  masts: number;
  /** 0 to 1: this bay's part of the ship's canvas while it is whole. */
  share: number;
  captured: boolean;
  /** Whoever is mending it now. */
  mender: string | null;
  /** "torn, 45% left, 3 masts". */
  text: string }
const percent = (n: number) => `${Math.round(n * 100)}%`;
const atWork = (c: Combat, side: ShipId, id: number) => c[side].crew.find(p => p.room === id && taskOf(c, p) === 'repair')?.name ?? null;
/** The rigging bays of one ship, stern to bow. A gun is aimed at one like at any other room. */
export function sailTargets(c: Combat, side: ShipId): SailTarget[] {
  const ship = c[side];
  if (!ship.hullClass) return [];
  const rig = rigOf(ship), all = [...rig.values()].reduce((a, b) => a + b, 0);
  return [...rig].map(([space, masts]) => {
    const state = canvasState(c, side, space), condition = ship.rooms[space].health / 100, taken = captured(c, side, space), mender = atWork(c, side, space);
    const how = state === 'lost' ? 'canvas gone' : state === 'torn' ? `torn, ${percent(condition)} left` : state === 'patched' ? `patched to ${percent(condition)}, all it can take before harbour`
      : condition < .995 ? `holed, ${percent(condition)} left` : 'whole';
    return { space, name: spaceName(ship, space), state, condition, masts, share: masts / all, captured: taken, mender,
      text: `${how}, ${masts} mast${masts > 1 ? 's' : ''}${taken ? side === 'player' ? ', held by boarders' : ', held by our crew' : ''}${mender ? `, ${mender} is mending it` : ''}` };
  });
}
/**
 * The rigging bay that aiming at her sails means (#80): the one whose canvas still pulls the most. Asked again from
 * there, it names the next. Null once there is nothing left to shoot away.
 */
export function sailTarget(c: Combat, now: number | null = null): number | null {
  const left = sailTargets(c, 'enemy').filter(t => t.state !== 'lost').sort((a, b) => b.share * b.condition - a.share * a.condition || a.space - b.space).map(t => t.space);
  return left.length ? left[(left.indexOf(now ?? -1) + 1) % left.length] : null;
}
export interface SailReport {
  /** 0 to 1, the number thrust and dodge are made from. Power and the wheel come on top. */
  condition: number;
  stations: SailTarget[];
  /** The winch below, if she has one, and the share of the pull it leaves her. */
  winch: { space: number; keeps: number } | null;
  text: string }
/** One plain account of either ship's sails. Null on the voyage. */
export function sailReport(c: Combat, side: ShipId): SailReport | null {
  const ship = c[side];
  if (!ship.hullClass) return null;
  const condition = sailCondition(c, side), stations = sailTargets(c, side), [below] = winches(ship), keeps = winch(c, side), whose = side === 'player' ? 'Our' : 'Enemy';
  const head = condition <= 0 ? sailsHeld(c, side) ? `${whose} sails are ${side === 'player' ? 'in enemy hands' : 'in our hands'}: no thrust and no dodging.` : `${whose} sails are gone: no thrust and no dodging.`
    : condition < .995 ? `${whose} sails pull at ${percent(condition)}.` : `${whose} sails are whole.`;
  const lines = stations.filter(s => s.state !== 'sound' || s.condition < .995 || s.captured).map(s => `${s.name}: ${s.text}.`);
  if (keeps < .995) lines.push(`The winch below ${captured(c, side, below) ? side === 'player' ? 'is held by boarders' : 'is held by our crew' : 'is damaged'}: ${percent(1 - keeps)} of the pull is lost.`);
  return { condition, stations, winch: below === undefined ? null : { space: below, keeps }, text: [head, ...lines].join(' ') };
}
