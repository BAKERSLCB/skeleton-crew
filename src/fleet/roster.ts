/**
 * The crew list of a fleet battle (#72) as plain data: who everyone is, where, doing what and bound for where.
 * It reads the battle and never changes it, so searching, sorting and selecting cannot give or cancel an order.
 *
 * A selection is an array of ids in the order they were picked. It belongs to the page; dropping it leaves
 * every walk, job and boarding order as it was.
 */
import { conscious, engaged, occupants, stationary, type ShipId } from '../boarding';
import { isBound, warningOf, whyText, type CaptiveState } from '../captives';
import { postOf, type Combat, type Pirate, type Trait } from '../combat';
import { taskOf, type Task } from '../duty';
import { arrivalSeconds } from '../movement';
import { pulling } from '../helm';
import { tiredText } from '../oars';
import { defiance, downTools, excused, isRebel, stewardOf } from '../revolt';
import { kindAt, planOf, spaceName } from '../plans';

/** What someone's hands are doing; the job filter uses these. `away` is standing on the enemy ship without a fight. */
export type JobKey = Task | 'refuse' | 'fight' | 'walk' | 'board' | 'cross' | 'away' | 'down';
/** Where someone stands in the larger order: `boarding` and `returning` last from the order until they cross. */
export type CrewState = 'aboard' | 'boarding' | 'crossing' | 'away' | 'returning' | 'down';
export interface CrewRow {
  id: string; name: string;
  /** The name, numbered in crew order when several share it: "Nell (2)". */
  label: string;
  trait: Trait; health: number; state: CrewState;
  /** Not one of the crew: held aboard, or free and waiting for a harbour (#78). Null for everybody else. */
  status: Exclude<CaptiveState, 'joined'> | null;
  ship: ShipId;
  /** The space they are really in, or null on the open water between the ships. */
  space: number | null;
  place: string;
  /** Where this walk or crossing ends, and the seconds until then. Null while they stay put. */
  bound: { ship: ShipId; space: number; place: string; seconds: number } | null;
  /** The boarding order behind it, if any: "Boarding enemy Helm". */
  mission: string | null;
  job: JobKey; doing: string;
  /** 0 fresh, 1 worn out by rowing (#77), and what the captain should know about it: "tired: rows at 64%". For somebody held, that they refuse, or soon will, comes first. */
  fatigue: number; note: string | null;
  /** Stands up to the captain with others and takes no orders (#79). */
  defies: boolean;
  post: number; postPlace: string; atPost: boolean;
}

export const placeName = (c: Combat, ship: ShipId, space: number) => `${ship === 'enemy' ? 'enemy ' : ''}${spaceName(c[ship], space)}`;
/** Two people can share a name. Numbers follow the crew list, which never changes order during a battle. */
export function labelOf(c: Combat, p: Pirate): string {
  const same = c.player.crew.filter(q => q.name === p.name);
  return same.length > 1 ? `${p.name} (${same.indexOf(p) + 1})` : p.name;
}

const STATION_WORK: Partial<Record<string, string>> = {
  helm: 'Steering', rigging: 'Working the rigging', cannons: 'Working the gun', deckgun: 'Working the gun', harpoon: 'Working the harpoon', oars: 'At the oars',
};
const WORDS: Record<JobKey, string> = {
  fire: 'Putting out a fire', breach: 'Sealing a breach', bail: 'Bailing water', repair: 'Repairing', work: 'On duty', heal: 'Recovering', idle: 'Standing by', refuse: 'Refusing to work',
  fight: 'Fighting', walk: 'Walking', board: 'Waiting for the hook', cross: 'Crossing', away: 'Holding the room', down: 'Down',
};
function jobKey(c: Combat, p: Pirate): JobKey {
  if (!conscious(p)) return 'down';
  if (p.transit?.phase === 'crossing') return 'cross';
  if (!stationary(p)) return 'walk';
  if (engaged(c, p)) return 'fight';
  // Someone waiting for the hook still lends a hand where they stand.
  const task = taskOf(c, p);
  if ((p.captivity?.refusing || (downTools(c, p) && !excused(c, p))) && task === 'idle') return 'refuse';
  return p.transit && (!task || task === 'idle') ? 'board' : task ?? 'away';
}
function doing(c: Combat, p: Pirate, job: JobKey): string {
  if (job === 'refuse' && isRebel(c, p) && p.room === c.revolt!.place) return 'Taking the room';
  if (job === 'work' && kindAt(c[p.shipId], p.room) === 'oars' && pulling(c, p.shipId)) return 'Rowing';
  if (job === 'work') return STATION_WORK[kindAt(c[p.shipId], p.room) ?? ''] ?? WORDS.work;
  if (job === 'idle' && p.captivity?.state === 'freed') return 'Free, waiting for a harbour';
  return job === 'board' && p.transit!.phase === 'attachment' ? 'Fixing the hook' : WORDS[job];
}
function bound(c: Combat, p: Pirate): CrewRow['bound'] {
  const t = p.transit;
  if (!conscious(p)) return null;
  if (t?.phase === 'crossing') {
    const space = planOf(c[t.destinationShip]).rail;
    return { ship: t.destinationShip, space, place: placeName(c, t.destinationShip, space), seconds: t.remaining };
  }
  return p.travel > 0 ? { ship: p.shipId, space: p.destination, place: placeName(c, p.shipId, p.destination), seconds: arrivalSeconds(c[p.shipId].rooms, p, planOf(c[p.shipId])) } : null;
}
function noteOf(c: Combat, p: Pirate): string | null {
  if (!conscious(p)) return null;
  const defies = defiance(c, p);
  if (defies) return `takes no orders: ${defies}`;
  const why = p.captivity?.refusing, soon = warningOf(p);
  return why ? `refuses: ${whyText(why)}` : soon ? `close to stopping: ${whyText(soon)}` : tiredText(p);
}
export function crewRow(c: Combat, p: Pirate): CrewRow {
  const t = p.transit, crossing = t?.phase === 'crossing', job = jobKey(c, p), post = postOf(p);
  return {
    id: p.id, name: p.name, label: labelOf(c, p), trait: p.trait, health: p.health, ship: p.shipId, status: isBound(p) ? p.captivity!.state as 'held' | 'freed' : null,
    state: !conscious(p) ? 'down' : crossing ? 'crossing' : t ? t.retreat ? 'returning' : 'boarding' : p.shipId === 'enemy' ? 'away' : 'aboard',
    space: crossing ? null : p.room, place: crossing ? 'Between the ships' : placeName(c, p.shipId, p.room),
    bound: bound(c, p), mission: t ? t.retreat ? 'Coming home' : `Boarding ${placeName(c, t.destinationShip, t.destinationRoom)}` : null,
    job, doing: doing(c, p, job), fatigue: p.fatigue ?? 0, note: noteOf(c, p), defies: conscious(p) && (stewardOf(c) === p || (downTools(c, p) && !excused(c, p))), post, postPlace: spaceName(c.player, post), atPost: p.shipId === 'player' && !crossing && p.room === post && p.travel === 0,
  };
}

export interface CrewFilter {
  /** Part of a name or of its numbered label, in any case. */
  name?: string;
  /** A space on the captain's own ship, or `off` for everyone at sea or on the enemy ship. */
  place?: number | 'off';
  job?: JobKey;
  /** Ties, and the default, keep the crew's own order, so the list does not jump about as people work. */
  sort?: 'crew' | 'name' | 'place';
}
const offShip = (r: CrewRow) => r.ship === 'enemy' || r.space === null;
const plain = (text: string) => text.trim().toLowerCase();
export function crewList(c: Combat, { name = '', place, job, sort = 'crew' }: CrewFilter = {}): CrewRow[] {
  const wanted = plain(name);
  const rows = c.player.crew.map(p => crewRow(c, p)).filter(r => plain(r.label).includes(wanted)
    && (place === undefined || (place === 'off' ? offShip(r) : !offShip(r) && r.space === place)) && (!job || r.job === job));
  const by = (r: CrewRow) => (offShip(r) ? 1000 : 0) + (r.space ?? -1);
  if (sort === 'name') rows.sort((a, b) => { const x = plain(a.name), y = plain(b.name); return x < y ? -1 : x > y ? 1 : 0; });
  if (sort === 'place') rows.sort((a, b) => by(a) - by(b));
  return rows;
}

const own = (c: Combat, ship: ShipId, space?: number) => new Set(occupants(c, ship, space).filter(p => p.faction === 'player'));
/** The captain's own people really in a space now, passers-by and the fallen included, in crew order. */
export function everyoneIn(c: Combat, space: number, ship: ShipId = 'player'): string[] {
  const here = own(c, ship, space);
  return c.player.crew.filter(p => here.has(p)).map(p => p.id);
}
/** The same for a whole deck; row 0 is the open top deck. */
export function everyoneOn(c: Combat, row: number, ship: ShipId = 'player'): string[] {
  const { spaces } = planOf(c[ship]), here = own(c, ship);
  return c.player.crew.filter(p => here.has(p) && spaces[p.room]?.row === row).map(p => p.id);
}
/** Adds whoever is missing, in order; when all of them are already picked, takes them out. */
export function toggle(selection: readonly string[], ids: string | readonly string[]): string[] {
  const change = typeof ids === 'string' ? [ids] : ids;
  return change.every(id => selection.includes(id)) ? selection.filter(id => !change.includes(id)) : [...new Set([...selection, ...change])];
}
/** What a look into a room shows of the enemy: how many and their names, never their health or orders. */
export function enemiesIn(c: Combat, ship: ShipId, space: number): { count: number; names: string[] } {
  const names = occupants(c, ship, space).filter(p => p.faction === 'enemy').map(p => p.name);
  return { count: names.length, names };
}
