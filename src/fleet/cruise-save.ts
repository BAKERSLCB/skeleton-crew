/**
 * A fleet cruise kept between visits (#71), under its own key and version. It never reads or writes either voyage.
 *
 * A save is untrusted text. What the seed decides is not stored but worked out again, and the rest has to add up:
 * everybody aboard must be a starter or somebody who joined at an offer that was really made, everybody who joined
 * must be aboard or lost, and every fitting must have been bought or won. So a save cannot hold a copy of anyone.
 */
import { legalPower, SYSTEMS, type Pirate, type Trait } from '../combat';
import { CAPTAIN, MEMORY_KINDS, memoryLimit, type CrewRecord, type MemoryKind } from '../crew-memory';
import { makeFleetShip } from '../fleet-battle';
import { MARK_SHAPES, pirateMark, type MarkShape } from '../identity';
import { hasSystem, HULL_PLANS, isHullId, type HullId } from '../plans';
import { BERTHS, LOG_LIMIT, PRICES, sailor, SETTLEMENTS, START_GOLD, STARTERS, type Cruise, type Ending, type Lost, type Phase, type Settlement } from './cruise';
import { SPOILS } from './cruise-battle';
import { battleId, battleSeed, harbourAt, LEGS, type Stranger } from './cruise-chart';
import { AMMUNITION, ITEMS, launchFittings, type Item, type Loadout, type Spares } from './cruise-fittings';

export const CRUISE_KEY = 'skeleton-crew.fleet-cruise';
export const CRUISE_VERSION = 1;
export const CRUISE_LIMIT = 120_000;

interface SavedPerson { id: string; name: string; trait: Trait; health: number; morale: number; post: number }
type Saved = Omit<Cruise, 'player' | 'memory'> & { version: number; ship: { hull: number; power: Record<string, number>; rooms: number[]; crew: SavedPerson[] }; memory: CrewRecord[] };

export function snapshotCruise(cruise: Cruise): string {
  const { player, memory, ...rest } = cruise;
  return JSON.stringify({
    version: CRUISE_VERSION, ...rest, memory: memory.crew,
    ship: { hull: player.hull, power: player.power, rooms: player.rooms.map(r => r.health), crew: player.crew.map(({ id, name, trait, health, morale, post }) => ({ id, name, trait, health, morale, post: post! })) },
  } satisfies Saved);
}

class Bad extends Error {}
function need(ok: unknown, why: string): asserts ok { if (!ok) throw new Bad(why); }
type Raw = Record<string, unknown>;
/** An object with these fields and no others. A trailing `?` marks one that may be missing. */
function shape(v: unknown, fields: readonly string[], why: string): Raw {
  need(v && typeof v === 'object' && !Array.isArray(v), why);
  const known = fields.map(f => f.replace('?', ''));
  need(Object.keys(v).every(k => known.includes(k)), `${why}: unknown field`);
  need(fields.every(f => f.endsWith('?') || Object.hasOwn(v, f)), why);
  return v as Raw;
}
const list = (v: unknown, max: number, why: string): unknown[] => { need(Array.isArray(v) && v.length <= max, why); return v; };
const int = (v: unknown, min: number, max: number, why: string): number => { need(Number.isInteger(v) && (v as number) >= min && (v as number) <= max, why); return v as number; };
const text = (v: unknown, max: number, why: string): string => { need(typeof v === 'string' && v.length > 0 && v.length <= max, why); return v; };
const one = <T>(v: unknown, from: readonly T[], why: string): T => { need(from.includes(v as T), why); return v as T; };
const distinct = (v: unknown[], why: string) => need(new Set(v).size === v.length, why);

/** Checks how everything so far was settled against what the seed really put there. Returns who joined and what was bought. */
function readOffers(raw: Raw, seed: number, leg: number, rooms: number) {
  const settled: Record<string, Settlement> = {}, joined = new Map<string, { person: Stranger; leg: number }>(), bought: Record<Item | 'chain', number> = { deckgun: 0, harpoon: 0, oars: 0, chain: 0 };
  let income = START_GOLD;
  for (const [id, how] of Object.entries(raw)) {
    const why = 'bad settlement', [, n, what, which] = /^(\d+):([a-z]+)(?::(\d+))?$/.exec(id) ?? [];
    need(n !== undefined && id.length <= 24, why);
    const at = int(Number(n), 1, leg, why), { stops, people } = harbourAt(seed, at), m = people.find(p => p.id === id);
    settled[id] = one(how, SETTLEMENTS, why);
    if (m) {
      need(how === 'joined' || how === 'declined' || (how === 'salvage' && m.stop === 'wreck'), why);
      if (how === 'joined') joined.set(m.person.id, { person: m.person, leg: at });
      if (how === 'salvage') income += m.salvage;
    } else if (what === 'cove') need(which === undefined && how === 'rested' && stops.includes('cove'), why);
    else {
      need(how === 'bought' && stops.includes('yard'), why);
      if (what === 'hull' || what === 'room') int(which === undefined ? null : Number(which), 0, what === 'room' ? rooms - 1 : 64, why);
      else { need(which === undefined, why); bought[one(what, [...ITEMS, 'chain'] as const, why)]++; }
    }
  }
  return { settled, joined, bought, income };
}
/** Every battle up to now has its result, and none after. */
function readBattles(raw: Raw, seed: number, leg: number, phase: Phase, ending: Ending | null) {
  const settled: Record<string, Settlement> = {};
  const fought = phase === 'over' ? leg : leg - 1;
  for (let n = 1; n <= LEGS; n++) {
    const id = battleId(seed, n), how = raw[id];
    if (n > fought) { need(how === undefined, 'bad battle record'); continue; }
    const allowed: Settlement[] = n < leg ? ['won', 'escaped'] : [ending === 'away' ? 'escaped' : ending!];
    settled[id] = one(how, allowed, 'bad battle record');
  }
  return settled;
}
function readLoadout(v: unknown, hull: HullId): Loadout {
  const l = shape(v, ['mounts', 'oars', 'ammunition?'], 'bad loadout'), blank = launchFittings(hull);
  const bays = Object.keys(blank.mounts), benches = Object.keys(blank.oars), mounts = shape(l.mounts, bays, 'bad mounts'), oars = shape(l.oars, benches, 'bad oars');
  return {
    mounts: Object.fromEntries(bays.map(b => [b, one(mounts[b], ['empty', 'deckgun', 'harpoon'] as const, 'bad mounts')])),
    oars: Object.fromEntries(benches.map(b => [b, one(oars[b], [true, false], 'bad oars')])),
    ...(l.ammunition === undefined ? {} : { ammunition: one(l.ammunition, AMMUNITION, 'bad ammunition') }),
  };
}
const countFitted = ({ mounts, oars }: Loadout, item: Item) => item === 'oars' ? Object.values(oars).filter(Boolean).length : Object.values(mounts).filter(m => m === item).length;
function readMemory(v: unknown, crew: Pirate[], leg: number): CrewRecord[] {
  const why = 'bad crew memory', records = list(v, crew.length, why).map((v, i): CrewRecord => {
    const r = shape(v, ['id', 'loyalty', 'mark', 'memories'], why);
    need(r.id === crew[i].id && typeof r.loyalty === 'number' && r.loyalty >= 0 && r.loyalty <= 100, why);
    need(MARK_SHAPES.includes(r.mark as MarkShape) || (Number.isInteger(r.mark) && (r.mark as number) >= 1 && (r.mark as number) <= 24), why);
    return { id: r.id as string, loyalty: r.loyalty, mark: r.mark as MarkShape, memories: list(r.memories, memoryLimit(true), why).map(v => {
      const m = shape(v, ['kind', 'arrival', 'with?'], why);
      if (m.with !== undefined) need(m.with === CAPTAIN || /^[\w:.-]{1,64}$/.test(text(m.with, 64, why)), why);
      return { kind: one(m.kind, MEMORY_KINDS, why) as MemoryKind, arrival: int(m.arrival, 1, leg, why), ...(m.with === undefined ? {} : { with: m.with as string }) };
    }) };
  });
  need(records.length === crew.length, why);
  distinct(records.map((r, i) => pirateMark(crew[i].name, r.mark).label), why);
  return records;
}

export type CruiseLoad = { status: 'empty' } | { status: 'ok'; cruise: Cruise } | { status: 'invalid'; reason: string };
export function restoreCruise(raw: string | null): CruiseLoad {
  if (!raw) return { status: 'empty' };
  try {
    need(raw.length <= CRUISE_LIMIT, 'save too large');
    const parsed: unknown = JSON.parse(raw);
    need(parsed && typeof parsed === 'object' && (parsed as Raw).version === CRUISE_VERSION, 'incompatible version');
    const v = shape(parsed, ['version', 'seed', 'hull', 'leg', 'phase', 'ending', 'gold', 'ship', 'memory', 'loadout', 'spares', 'lost', 'settled', 'battle', 'log'], 'bad cruise');
    const seed = int(v.seed, 0, 0xffffffff, 'bad seed'), leg = int(v.leg, 1, LEGS, 'bad leg'), { hull } = v;
    need(isHullId(hull), 'unknown hull');
    const phase = one(v.phase, ['harbour', 'sea', 'over'] as const, 'bad phase'), ending = one(v.ending, ['won', 'away', 'lost', null] as const, 'bad ending');
    need((phase === 'over') === (ending !== null) && (leg === LEGS || ending === null || ending === 'lost'), 'bad ending');

    need(v.settled && typeof v.settled === 'object' && !Array.isArray(v.settled), 'bad settlements');
    const all = Object.entries(v.settled), battles = readBattles(v.settled as Raw, seed, leg, phase, ending);
    const { settled, joined, bought, income } = readOffers(Object.fromEntries(all.filter(([id]) => !Object.hasOwn(battles, id))), seed, leg, HULL_PLANS[hull].rooms);
    const wins = SPOILS.filter((_, i) => battles[battleId(seed, i + 1)] === 'won');
    const gold = int(v.gold, 0, income + wins.reduce((sum, s) => sum + s.gold + (s.chain ? PRICES.chain : 0), 0), 'bad gold');

    const s = shape(v.ship, ['hull', 'power', 'rooms', 'crew'], 'bad ship'), player = makeFleetShip(hull, STARTERS), plan = HULL_PLANS[hull];
    const starters = player.crew;
    player.hull = int(s.hull, 1, player.maxHull, 'bad hull');
    const power = shape(s.power, SYSTEMS, 'bad power');
    need(legalPower(power) && SYSTEMS.every(k => power[k] === 0 || hasSystem(player, k)), 'bad power');
    player.power = { ...power };
    const rooms = list(s.rooms, plan.rooms, 'bad rooms').map(h => int(h, 0, 100, 'bad rooms'));
    need(rooms.length === plan.rooms, 'bad rooms');
    player.rooms = rooms.map(health => ({ health, fire: 0, water: 0, breach: 0 }));
    player.crew = list(s.crew, PEOPLE, 'bad crew').map((v): Pirate => {
      const p = shape(v, ['id', 'name', 'trait', 'health', 'morale', 'post'], 'bad pirate'), known = starters.find(q => q.id === p.id) ?? joined.get(p.id as string)?.person;
      need(known && known.name === p.name && known.trait === p.trait, 'a stranger aboard');
      return sailor({ id: known.id, name: known.name, trait: known.trait, health: int(p.health, 1, 100, 'bad pirate'), morale: int(p.morale, 0, 100, 'bad pirate') }, int(p.post, 0, plan.spaces.length - 1, 'bad pirate'));
    });
    need(player.crew.length <= BERTHS[hull], 'too many for the berths');
    need(player.crew.length || ending === 'lost', 'nobody aboard');
    const lost = list(v.lost, PEOPLE, 'bad losses').map((v): Lost => {
      const l = shape(v, ['id', 'name', 'leg', 'how'], 'bad losses'), known = starters.find(q => q.id === l.id) ?? joined.get(l.id as string)?.person, at = int(l.leg, joined.get(l.id as string)?.leg ?? 1, leg, 'bad losses');
      const how = one(l.how, ['dead', 'left behind'] as const, 'bad losses'), result = battles[battleId(seed, at)];
      need(known && known.name === l.name && result && (how === 'dead' || result !== 'won'), 'bad losses');
      return { id: known.id, name: known.name, leg: at, how };
    });
    const everyone = [...player.crew, ...lost].map(p => p.id);
    distinct(everyone, 'duplicate pirate');
    need(everyone.length === starters.length + joined.size, 'somebody is missing');

    const loadout = readLoadout(v.loadout, hull), blank = launchFittings(hull), raws = shape(v.spares, ITEMS, 'bad spares');
    const spares = Object.fromEntries(ITEMS.map(item => {
      const n = int(raws[item], 0, 64, 'bad spares');
      need(n + countFitted(loadout, item) === countFitted(blank, item) + bought[item] + wins.filter(w => w.spare === item).length, 'fittings do not add up');
      return [item, n];
    })) as unknown as Spares;
    need(!!loadout.ammunition === (bought.chain > 0 || wins.some(w => w.chain)), 'bad ammunition');

    const battle = phase === 'sea' ? shape(v.battle, ['id', 'seed'], 'bad battle') : null;
    need(battle ? battle.id === battleId(seed, leg) && battle.seed === battleSeed(seed, leg) : v.battle === null, 'bad battle');
    return { status: 'ok', cruise: {
      seed, hull, leg, phase, ending, gold, player, memory: { crew: readMemory(v.memory, player.crew, leg) }, loadout, spares, lost,
      settled: Object.fromEntries(all.map(([id]) => [id, (battles[id] ?? settled[id])])), battle: battle && { id: battleId(seed, leg), seed: battleSeed(seed, leg) },
      log: list(v.log, LOG_LIMIT, 'bad log').map(v => { const l = shape(v, ['leg', 'text'], 'bad log'); return { leg: int(l.leg, 1, leg, 'bad log'), text: text(l.text, 400, 'bad log') }; }),
    } };
  } catch (error) {
    return { status: 'invalid', reason: error instanceof Bad ? error.message : 'not valid JSON' };
  }
}
/** Every person a cruise could ever meet, and the starters. */
const PEOPLE = STARTERS + LEGS * 4;
