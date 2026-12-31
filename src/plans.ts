/**
 * One plan per hull (#85): which spaces it has, how they join up and what each is for. Crew routes, orders,
 * targeting, hazards, enemy decisions, drawing and checkpoints all read the same plan.
 *
 * A space is an enclosed room or a position on the open top deck. Its `id` says where it is; its `kind` says
 * what it does, so a second cannon or cargo bay is a different space with its own damage and occupants. Ids
 * belong to one hull. Never carry one from a ship to a ship of another class.
 *
 * The voyage keeps its six rooms (ids 0-5) and the first working deck adds three open positions (6-8), so
 * existing saves and orders mean what they always did.
 */
import type { Ship, System } from './combat';
import type { Fitting } from './explore/look';
import type { Kind, Vessel } from './explore/ships';
import { labels } from './explore/ships';
import { fleet } from './horizon/fleet';
import { DECK_STATIONS, HELM, RAIL, ROOM_NAMES } from './locations';

export type HullId = Vessel['id'];
/** What stands on each mount of the open deck (#75), by bay id. A mount that is not listed keeps the fitting on the plan. */
export type Loadout = Readonly<Record<number, Fitting>>;
/** Which rowing banks have benches and oars (#77), by bay id. As in a `Look`, a bank it leaves out has none. */
export type OarFit = Readonly<Record<number, boolean>>;
export type SpaceKind = Kind | 'empty';
export interface Space { id: number; row: number; col: number; kind: SpaceKind; name: string }
export interface HullPlan {
  id: HullId | 'voyage' | 'working-decks';
  /** The approved layout this plan was read from, as launched; absent for the two voyage plans. `spaces` says what is mounted now. */
  vessel?: Vessel;
  cols: number;
  /** Space ids by deck. Row 0 is the open top deck, empty where the hull has none to stand on. */
  rows: readonly (readonly number[])[];
  /** Indexed by id. */
  spaces: readonly Space[];
  /** Ids below this have a condition: they take shots, burn, flood and change hands. The first working deck's three positions do not. */
  rooms: number;
  /** Where each powered system stands. A hull without one simply has no stations for it. */
  stations: Readonly<Record<System, readonly number[]>>;
  helm: number | null;
  /** Boarders muster here, and land at the other ship's, whatever is mounted there. */
  rail: number;
  /** The mounts that take a deck gun, a harpoon or nothing. The helm and the rigging are never among them, and no fitting blocks a walk. */
  sockets: readonly number[];
  /** The bays built for rowing, fitted or not (#77). Two hulls have none. */
  banks: readonly number[];
  /** Rescued crew gather here after a win. */
  haven: number;
  /** Where the captain's own hurt recover. */
  sickBay: number;
  /** Spaces whose machinery is worth an enemy pirate leaving a post to repair. */
  machinery: ReadonlySet<number>;
}

const legacyKinds: Kind[] = ['cannons', 'ward', 'sails', 'pumps', 'cargo', 'quarters', 'helm', 'rigging', 'harpoon'];
const legacyGrid = [DECK_STATIONS.map(s => s.id).sort((a, b) => b - a), [0, 1, 2], [3, 4, 5]];
function legacy(deck: boolean): HullPlan {
  const spaces: Space[] = [];
  legacyGrid.forEach((row, y) => row.forEach((id, col) => {
    if (y || deck) spaces[id] = { id, row: y, col, kind: legacyKinds[id], name: ROOM_NAMES[id] ?? DECK_STATIONS[id - HELM].name };
  }));
  return {
    id: deck ? 'working-decks' : 'voyage', cols: 3, rows: deck ? legacyGrid : [[], ...legacyGrid.slice(1)], spaces, rooms: ROOM_NAMES.length,
    stations: { cannons: [0], ward: [1], sails: [2], pumps: [3] },
    helm: deck ? HELM : null, rail: 4, haven: 4, sickBay: 5, sockets: [], banks: [], machinery: new Set([0, 1, 2, 3]),
  };
}
export const VOYAGE_PLAN = legacy(false);
export const WORKING_PLAN = legacy(true);
/** The rail mount on the first working deck. Boarding still musters in Cargo there. */

const SYSTEM_KINDS: Record<System, Kind[]> = {
  cannons: ['cannons', 'deckgun'], ward: ['ward'], sails: ['sails', 'rigging'], pumps: ['pumps'],
};
const MOUNT_NAMES: Record<Fitting, string> = { deckgun: labels.deckgun, harpoon: labels.harpoon, empty: 'Open deck' };
const BARE_BANK = 'Empty hold';
function read(vessel: Vessel, mounts: Loadout = {}, oars?: OarFit): HullPlan {
  const rail = vessel.cols - 1, sockets = vessel.rooms.filter(b => b.row === 0 && (b.kind === 'deckgun' || b.kind === 'harpoon')).map(b => b.id);
  const banks = vessel.rooms.filter(b => b.kind === 'oars').map(b => b.id);
  const fitted = vessel.rooms.map(b => {
    if (oars && b.kind === 'oars' && !oars[b.id]) return { ...b, kind: 'empty' as const, name: BARE_BANK };
    const kind = sockets.includes(b.id) ? mounts[b.id] : undefined;
    return kind ? { ...b, kind, name: kind === 'empty' && b.id === rail ? 'Rail' : MOUNT_NAMES[kind] } : b;
  });
  const total = new Map<string, number>(), seen = new Map<string, number>();
  for (const b of fitted) total.set(b.name, (total.get(b.name) ?? 0) + 1);
  // Repeats are numbered stern to bow, top deck first, so an order can name one of them.
  const spaces = fitted.map(({ id, row, col, kind, name }): Space => {
    const ordinal = (seen.get(name) ?? 0) + 1;
    seen.set(name, ordinal);
    return { id, row, col, kind, name: total.get(name)! > 1 ? `${name} ${ordinal}` : name };
  });
  const all = (...kinds: SpaceKind[]) => spaces.filter(s => kinds.includes(s.kind)).map(s => s.id);
  const stations = Object.fromEntries(Object.entries(SYSTEM_KINDS).map(([system, kinds]) => [system, all(...kinds)])) as unknown as HullPlan['stations'];
  const helm = all('helm')[0];
  return {
    id: vessel.id, vessel, cols: vessel.cols, spaces, rooms: spaces.length, stations, helm, rail, sockets, banks,
    rows: vessel.rows.map((_, row) => spaces.filter(s => s.row === row).map(s => s.id)),
    haven: all('cargo')[0], sickBay: all('infirmary')[0] ?? all('quarters')[0],
    machinery: new Set([helm, ...all('harpoon', 'oars'), ...Object.values(stations).flat()]),
  };
}
export const HULL_PLANS = Object.fromEntries(fleet.map(v => [v.id, read(v)])) as Record<HullId, HullPlan>;
export const HULL_IDS = fleet.map(v => v.id);
export const isHullId = (id: unknown): id is HullId => typeof id === 'string' && Object.hasOwn(HULL_PLANS, id);

const refits = new Map<string, HullPlan>();
/** The plan with these fittings on it. One object for each arrangement, and the hull's own plan while nothing differs from it. */
export function fittedPlan(hull: HullId, mounts?: Loadout, oars?: OarFit): HullPlan {
  const plan = HULL_PLANS[hull], rowed = !oars || plan.banks.every(id => oars[id]);
  if (rowed && (!mounts || plan.sockets.every(id => (mounts[id] ?? plan.spaces[id].kind) === plan.spaces[id].kind))) return plan;
  const key = hull + plan.sockets.map(id => mounts?.[id] ?? plan.spaces[id].kind).join() + (rowed ? '' : plan.banks.map(id => oars![id] ? '+' : '-').join(''));
  let refit = refits.get(key);
  if (!refit) refits.set(key, refit = read(plan.vessel!, mounts, oars));
  return refit;
}
const FITTINGS: readonly unknown[] = ['empty', 'deckgun', 'harpoon'] satisfies Fitting[];
/** Whether every entry names a mount of this hull and something that fits it. */
export const isLoadout = (hull: HullId, mounts: unknown): mounts is Loadout => !!mounts && typeof mounts === 'object' && !Array.isArray(mounts)
  && Object.entries(mounts).every(([id, fitting]) => HULL_PLANS[hull].sockets.some(s => String(s) === id) && FITTINGS.includes(fitting));
/** Whether every entry names a rowing bank of this hull and says yes or no. */
export const isOarFit = (hull: HullId, oars: unknown): oars is OarFit => !!oars && typeof oars === 'object' && !Array.isArray(oars)
  && Object.entries(oars).every(([id, on]) => HULL_PLANS[hull].banks.some(b => String(b) === id) && typeof on === 'boolean');

type Hulled = Pick<Ship, 'hullClass' | 'expanded' | 'mounts' | 'oars'>;
export const planOf = (ship: Hulled): HullPlan =>
  ship.hullClass ? fittedPlan(ship.hullClass, ship.mounts, ship.oars) : ship.expanded ? WORKING_PLAN : VOYAGE_PLAN;
export const validLocation = (ship: Hulled, id: number) => Number.isInteger(id) && planOf(ship).spaces[id] !== undefined;
export const spaceName = (ship: Hulled, id: number) => planOf(ship).spaces[id]?.name ?? 'Unknown';
export const kindAt = (ship: Hulled, id: number): SpaceKind | undefined => planOf(ship).spaces[id]?.kind;
export const hasSystem = (ship: Hulled, system: System) => planOf(ship).stations[system].length > 0;
/** The lowest deck is below the waterline: only there does a shot let the sea in. */
export const belowWater = (plan: HullPlan, id: number) => plan.spaces[id]?.row === plan.rows.length - 1;

/** Up, down, towards the first column, away from it. Every column has a ladder between every pair of decks. */
export function neighbours(plan: HullPlan, id: number): number[] {
  const s = plan.spaces[id];
  if (!s) return [];
  return [plan.rows[s.row - 1]?.[s.col], plan.rows[s.row + 1]?.[s.col], plan.rows[s.row][s.col - 1], plan.rows[s.row][s.col + 1]]
    .filter((n): n is number => n !== undefined);
}
export function planDistance(plan: HullPlan, a: number, b: number): number {
  const p = plan.spaces[a], q = plan.spaces[b];
  return p && q ? Math.abs(p.col - q.col) + Math.abs(p.row - q.row) : Infinity;
}
