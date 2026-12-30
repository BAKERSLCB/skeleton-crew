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
import type { Kind, Vessel } from './explore/ships';
import { fleet } from './horizon/fleet';
import { DECK_STATIONS, HELM, RAIL, ROOM_NAMES } from './locations';

export type HullId = Vessel['id'];
export interface Space { id: number; row: number; col: number; kind: Kind; name: string }
export interface HullPlan {
  id: HullId | 'voyage' | 'working-decks';
  /** The approved layout this plan was read from; absent for the two voyage plans. */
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
  /** Boarders muster here, and land at the other ship's. */
  rail: number;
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
    helm: deck ? HELM : null, rail: 4, haven: 4, sickBay: 5, machinery: new Set([0, 1, 2, 3]),
  };
}
export const VOYAGE_PLAN = legacy(false);
export const WORKING_PLAN = legacy(true);
/** The rail mount on the first working deck. Boarding still musters in Cargo there. */

const SYSTEM_KINDS: Record<System, Kind[]> = {
  cannons: ['cannons', 'deckgun'], ward: ['ward'], sails: ['sails', 'rigging'], pumps: ['pumps'],
};
function read(vessel: Vessel): HullPlan {
  const total = new Map<Kind, number>(), seen = new Map<Kind, number>();
  for (const b of vessel.rooms) total.set(b.kind, (total.get(b.kind) ?? 0) + 1);
  // Repeats are numbered stern to bow, top deck first, so an order can name one of them.
  const spaces = vessel.rooms.map(({ id, row, col, kind, name }): Space => {
    const ordinal = (seen.get(kind) ?? 0) + 1;
    seen.set(kind, ordinal);
    return { id, row, col, kind, name: total.get(kind)! > 1 ? `${name} ${ordinal}` : name };
  });
  const all = (...kinds: Kind[]) => spaces.filter(s => kinds.includes(s.kind)).map(s => s.id);
  const stations = Object.fromEntries(Object.entries(SYSTEM_KINDS).map(([system, kinds]) => [system, all(...kinds)])) as unknown as HullPlan['stations'];
  const helm = all('helm')[0], rail = all('harpoon')[0];
  return {
    id: vessel.id, vessel, cols: vessel.cols, spaces, rooms: spaces.length, stations, helm, rail,
    rows: vessel.rows.map((_, row) => spaces.filter(s => s.row === row).map(s => s.id)),
    haven: all('cargo')[0], sickBay: all('infirmary')[0] ?? all('quarters')[0],
    machinery: new Set([helm, rail, ...all('oars'), ...Object.values(stations).flat()]),
  };
}
export const HULL_PLANS = Object.fromEntries(fleet.map(v => [v.id, read(v)])) as Record<HullId, HullPlan>;
export const HULL_IDS = fleet.map(v => v.id);
export const isHullId = (id: unknown): id is HullId => typeof id === 'string' && Object.hasOwn(HULL_PLANS, id);

type Hulled = Pick<Ship, 'hullClass' | 'expanded'>;
export const planOf = (ship: Hulled): HullPlan =>
  ship.hullClass ? HULL_PLANS[ship.hullClass] : ship.expanded ? WORKING_PLAN : VOYAGE_PLAN;
export const validLocation = (ship: Hulled, id: number) => Number.isInteger(id) && planOf(ship).spaces[id] !== undefined;
export const spaceName = (ship: Hulled, id: number) => planOf(ship).spaces[id]?.name ?? 'Unknown';
export const kindAt = (ship: Hulled, id: number): Kind | undefined => planOf(ship).spaces[id]?.kind;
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
