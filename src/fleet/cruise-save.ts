/**
 * A fleet cruise kept between visits (#71), under its own key and version. It never reads or writes either voyage.
 *
 * A save is untrusted text. What the seed decides is not stored but worked out again, and the rest has to add up:
 * everybody aboard must be a starter or somebody who joined at an offer that was really made, everybody who joined
 * must be aboard or lost, every fitting must have been bought or won, and everything bought must have been affordable on
 * the leg it was bought. So a save cannot hold a copy of anyone, or anything nobody paid for. Somebody held has a story
 * that starts where they were bought or taken and goes on through every leg they sailed (#78), and whoever stood up to
 * the captain is in the record of that leg (#79).
 */
import { isHeld, readStory, stateOf, type Deed } from '../captives';
import { legalPower, SYSTEMS, type Pirate, type Trait } from '../combat';
import { CAPTAIN, FLEET_MEMORY_KINDS, memoryLimit, type CrewRecord, type MemoryKind } from '../crew-memory';
import { FLEET_HULL, makeFleetShip } from '../fleet-battle';
import { MARK_SHAPES, pirateMark, type MarkShape } from '../identity';
import { hasSystem, HULL_PLANS, isHullId, type HullId } from '../plans';
import { ANSWERS, DEMANDS, OUTCOMES } from '../revolt';
import { BERTHS, LOG_LIMIT, PRICES, sailor, SETTLEMENTS, START_GOLD, STARTERS, type Ashore, type Cruise, type Ending, type Lost, type Phase, type Settlement, type Survivor } from './cruise';
import { SPOILS } from './cruise-battle';
import { CARGO, hasChest } from '../cargo-raid';
import { wouldJoin, wouldStay } from './cruise-captives';
import type { RevoltRecord } from './cruise-revolt';
import type { Ending as RevoltEnding } from './demands';
import { battleId, battleSeed, dealerAt, FEE, harbourAt, herHand, LEGS, rivalAt, type Stranger } from './cruise-chart';
import { AMMUNITION, ITEMS, launchFittings, usable, type Item, type Loadout, type Spares } from './cruise-fittings';

export const CRUISE_KEY = 'skeleton-crew.fleet-cruise';
export const CRUISE_VERSION = 3;
export const CRUISE_LIMIT = 120_000;

interface SavedPerson { id: string; name: string; trait: Trait; health: number; morale: number; post: number; story?: Deed[] }
type Saved = Omit<Cruise, 'player' | 'memory'> & { version: number; ship: { hull: number; power: Record<string, number>; rooms: number[]; crew: SavedPerson[] }; memory: CrewRecord[] };

export function snapshotCruise(cruise: Cruise): string {
  const { player, memory, ...rest } = cruise;
  return JSON.stringify({
    version: CRUISE_VERSION, ...rest, memory: memory.crew,
    ship: { hull: player.hull, power: player.power, rooms: player.rooms.map(r => r.health), crew: player.crew.map(({ id, name, trait, health, morale, post, captivity }) => ({ id, name, trait, health, morale, post: post!, ...(captivity ? { story: captivity.story } : {}) })) },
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

/** The most lots of timber one yard can sell: from one point of hull to a whole one. */
const LOTS = Math.ceil((FLEET_HULL - 1) / PRICES.lot);
/** Somebody who came aboard after the start, on which leg, and how if it was not their own idea. */
interface Came { person: Stranger; leg: number; start?: 'bought' | 'taken' }
/**
 * Checks how everything so far was settled against what the seed really put there. Returns who came aboard and how, what was bought and
 * the most gold each harbour can have left behind it. What a repair cost is not kept, so it counts for the least it can.
 */
function readOffers(raw: Raw, seed: number, leg: number, hull: HullId, beaten: (leg: number) => boolean) {
  const settled: Record<string, Settlement> = {}, came = new Map<string, Came>(), bought: Record<Item | 'chain', number[]> = { deckgun: [], harpoon: [], oars: [], chain: [] };
  const change = Array<number>(LEGS + 1).fill(0), lots = Array<number>(LEGS + 1).fill(0), why = 'bad settlement', rooms = HULL_PLANS[hull].rooms;
  for (const [id, how] of Object.entries(raw)) {
    // One spelling for each offer, or a leading zero would settle it twice.
    const [, n, what, which] = /^([1-9]):([a-z]+)(?::(0|[1-9]\d?))?$/.exec(id) ?? [];
    need(n !== undefined, why);
    const at = int(Number(n), 1, leg, why), { stops, people } = harbourAt(seed, at), m = people.find(p => p.id === id);
    settled[id] = one(how, SETTLEMENTS, why);
    if (m) {
      need(how === 'joined' || how === 'declined' || (how === 'salvage' && m.stop === 'wreck'), why);
      if (how === 'joined') { came.set(m.person.id, { person: m.person, leg: at }); change[at] -= m.fee; }
      if (how === 'salvage') change[at] += m.salvage;
    } else if (what === 'dealer') {
      const d = dealerAt(seed, at).find(d => d.id === id);
      need(d && (how === 'freed' || how === 'held' || how === 'declined'), why);
      if (how !== 'declined') change[at] -= d.price;
      if (how === 'held') came.set(d.person.id, { person: d.person, leg: at, start: 'bought' });
    } else if (what === 'fin') {
      // Off the ship beaten on the leg before, if she was.
      need(which !== undefined && beaten(at - 1) && Number(which) < rivalAt(seed, at - 1, hull).crew && (how === 'freed' || how === 'held' || how === 'joined'), why);
      const person = { ...herHand(seed, at - 1, Number(which)), health: 100 };
      need(how !== 'joined' || wouldJoin({ seed }, person.id), why);
      if (how === 'joined') { came.set(person.id, { person, leg: at }); change[at] -= FEE.hand; }
      if (how === 'held') came.set(person.id, { person, leg: at, start: 'taken' });
    } else if (what === 'chest') {
      need(which === undefined && how === 'plunder' && hasChest(at) && beaten(at), why);
    } else if (what === 'cove') need(which === undefined && how === 'rested' && stops.includes('cove'), why);
    else {
      need(how === 'bought' && stops.includes('yard'), why);
      if (what === 'hull' || what === 'room') {
        // She is launched whole, so the first yard has nothing to mend.
        need(at > 1 && which !== undefined, why);
        if (what === 'hull') { int(Number(which), 1, LOTS, why); lots[at]++; } else { int(Number(which), 0, rooms - 1, why); change[at] -= PRICES.roomQuarter; }
      } else {
        const item = one(what, [...ITEMS, 'chain'] as const, why);
        need(which === undefined && (item === 'chain' || !usable(hull, item)), why);
        bought[item].push(at); change[at] -= PRICES[item];
      }
    }
  }
  // Lots are sold in order, and only the last can be less than a whole one.
  lots.forEach((n, at) => {
    for (let lot = 1; lot <= n; lot++) need(Object.hasOwn(settled, `${at}:hull:${lot}`), why);
    if (n) change[at] -= (n - 1) * Math.ceil(PRICES.lot / PRICES.hullPerGold) + 1;
  });
  return { settled, came, bought, change };
}
/** Every battle up to now has its result, and none after. */
function readBattles(raw: Raw, cruise: { seed: number; start: number }, leg: number, phase: Phase, ending: Ending | null) {
  const settled: Record<string, Settlement> = {};
  const fought = phase === 'over' ? leg : leg - 1;
  for (let n = 1; n <= LEGS; n++) {
    const id = battleId(cruise, n), how = raw[id];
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
      return { kind: one(m.kind, FLEET_MEMORY_KINDS, why) as MemoryKind, arrival: int(m.arrival, 1, leg, why), ...(m.with === undefined ? {} : { with: m.with as string }) };
    }) };
  });
  need(records.length === crew.length, why);
  distinct(records.map((r, i) => pirateMark(crew[i].name, r.mark).label), why);
  return records;
}

/**
 * The story of somebody who came aboard as `came` says, up to `leg`. It is missing exactly when they came of their own
 * accord. They were taken to sea on every leg from the one it starts on until they were free, and nothing befell them on any other.
 */
function readTale(v: unknown, came: Came | undefined, seed: number, leg: number, phase: Phase): Deed[] | undefined {
  const why = 'bad story';
  if (!came?.start) { need(v === undefined, why); return undefined; }
  const story = readStory(v, leg);
  need(story && story[0].kind === came.start && story[0].leg === came.leg, why);
  const sailed = story.flatMap(d => d.kind === 'sailed' ? [d.leg] : []), freed = story.find(d => d.kind === 'freed'), fled = story.find(d => d.kind === 'fled'), end = story.find(d => d.kind === 'joined' || d.kind === 'left'), last = came.leg + sailed.length - 1;
  need(sailed.every((at, i) => at === came.leg + i), why);
  // Free before she sailed, or free at sea and heard at the next harbour. Otherwise held to this day.
  if (freed) need((freed.leg === last + 1 && freed.at === undefined) || freed.leg === last, why);
  else need(fled ? fled.leg === last : last === (phase === 'harbour' ? leg - 1 : leg), why);
  if (freed && end) need(end.leg === freed.leg || end.leg === freed.leg + 1, why);
  // In a harbour they say for themselves whether they stay. At sea they can only leave.
  if (freed && end && !sailed.includes(end.leg)) need((end.kind === 'joined') === wouldStay({ seed }, came.person.id, story), why);
  need(story.every(d => ['bought', 'taken', 'freed', 'joined', 'left'].includes(d.kind) || sailed.includes(d.leg)), why);
  need(story.every(d => d.at === undefined || sailed.includes(d.leg)), why);
  return story;
}

export type CruiseLoad = { status: 'empty' } | { status: 'ok'; cruise: Cruise } | { status: 'invalid'; reason: string };
export function restoreCruise(raw: string | null): CruiseLoad {
  if (!raw) return { status: 'empty' };
  try {
    need(raw.length <= CRUISE_LIMIT, 'save too large');
    const parsed: unknown = JSON.parse(raw);
    need(parsed && typeof parsed === 'object' && [1, 2, CRUISE_VERSION].includes((parsed as Raw).version as number), 'incompatible version');
    // Version 1 is from before anybody could be held (#78). It is read by the same rules, with nobody waiting and nobody gone.
    // Version 2 is from before anybody stood up to the captain (#79).
    const { version } = parsed as Raw, v = shape(version === 1 ? { ...parsed, survivors: [], ashore: [], revolts: [] } : version === 2 ? { ...parsed, revolts: [] } : parsed, ['version', 'seed', 'start', 'hull', 'leg', 'phase', 'ending', 'gold', 'ship', 'memory', 'loadout', 'spares', 'lost', 'survivors', 'ashore', 'revolts', 'settled', 'battle', 'log'], 'bad cruise');
    const seed = int(v.seed, 0, 0xffffffff, 'bad seed'), start = int(v.start, 0, 0xffffffff, 'bad start'), leg = int(v.leg, 1, LEGS, 'bad leg'), { hull } = v;
    need(isHullId(hull), 'unknown hull');
    const phase = one(v.phase, ['harbour', 'sea', 'over'] as const, 'bad phase'), ending = one(v.ending, ['won', 'away', 'lost', null] as const, 'bad ending');
    need((phase === 'over') === (ending !== null) && (leg === LEGS || ending === null || ending === 'lost'), 'bad ending');

    need(v.settled && typeof v.settled === 'object' && !Array.isArray(v.settled), 'bad settlements');
    const all = Object.entries(v.settled), battles = readBattles(v.settled as Raw, { seed, start }, leg, phase, ending), fight = (n: number) => battleId({ seed, start }, n);
    const { settled, came, bought, change } = readOffers(Object.fromEntries(all.filter(([id]) => !Object.hasOwn(battles, id))), seed, leg, hull, n => battles[fight(n)] === 'won');
    const wins = SPOILS.flatMap((s, i) => battles[fight(i + 1)] === 'won' ? [{ ...s, leg: i + 1 }] : []);

    const s = shape(v.ship, ['hull', 'power', 'rooms', 'crew'], 'bad ship'), player = makeFleetShip(hull, STARTERS), plan = HULL_PLANS[hull];
    const starters = player.crew, knownAs = (id: unknown) => starters.find(q => q.id === id) ?? came.get(id as string)?.person;
    player.hull = int(s.hull, 1, player.maxHull, 'bad hull');
    const power = shape(s.power, SYSTEMS, 'bad power');
    need(legalPower(power) && SYSTEMS.every(k => power[k] === 0 || hasSystem(player, k)), 'bad power');
    player.power = { ...power };
    const rooms = list(s.rooms, plan.rooms, 'bad rooms').map(h => int(h, 0, 100, 'bad rooms'));
    need(rooms.length === plan.rooms, 'bad rooms');
    player.rooms = rooms.map(health => ({ health, fire: 0, water: 0, breach: 0 }));
    player.crew = list(s.crew, PEOPLE, 'bad crew').map((v): Pirate => {
      const p = shape(v, ['id', 'name', 'trait', 'health', 'morale', 'post', 'story?'], 'bad pirate'), known = knownAs(p.id);
      need(known && known.name === p.name && known.trait === p.trait, 'a stranger aboard');
      const story = readTale(p.story, came.get(known.id), seed, leg, phase), state = story && stateOf(story);
      // Whoever was set free at sea has said by now whether they stay.
      need(!story || state === 'held' || state === 'joined', 'bad story');
      return sailor({ ...(story ? { captivity: { state: state as 'held' | 'joined', story, strain: 0 } } : {}), id: known.id, name: known.name, trait: known.trait, health: int(p.health, 1, 100, 'bad pirate'), morale: int(p.morale, 0, 100, 'bad pirate') }, int(p.post, 0, plan.spaces.length - 1, 'bad pirate'));
    });
    need(player.crew.length <= BERTHS[hull], 'too many for the berths');
    need(player.crew.some(p => !isHeld(p)) || ending === 'lost', 'nobody aboard');
    need(phase !== 'over' || ending === 'lost' || !player.crew.some(isHeld), 'bad story');
    const lost = list(v.lost, PEOPLE, 'bad losses').map((v): Lost => {
      const l = shape(v, ['id', 'name', 'leg', 'how', 'story?'], 'bad losses'), known = knownAs(l.id), at = int(l.leg, came.get(l.id as string)?.leg ?? 1, leg, 'bad losses');
      const how = one(l.how, ['dead', 'left behind', 'gone'] as const, 'bad losses'), result = battles[fight(at)];
      need(known && known.name === l.name && result && (how !== 'left behind' || result !== 'won'), 'bad losses');
      const story = readTale(l.story, came.get(known.id), seed, at, 'sea');
      need(!story || stateOf(story) !== 'left', 'bad story');
      return { id: known.id, name: known.name, leg: at, how, ...(story ? { story } : {}) };
    });
    const ashore = list(v.ashore, PEOPLE, 'bad story').map((v): Ashore => {
      const a = shape(v, ['id', 'name', 'story'], 'bad story'), known = knownAs(a.id);
      const story = readTale(a.story, came.get(a.id as string), seed, leg, phase);
      need(known && known.name === a.name && story && stateOf(story) === 'left', 'bad story');
      return { id: known.id, name: known.name, story };
    });
    const revolts = readRevolts(v.revolts, phase === 'over' ? leg : leg - 1, knownAs);
    // Nobody rose, was turned back or took the boat on a leg that knows nothing of it, or left with others who never did.
    for (const p of [...player.crew.map(p => ({ id: p.id, story: p.captivity?.story })), ...lost, ...ashore]) {
      const of = (at: number) => revolts.find(r => r.leg === at && r.people.includes(p.id));
      need((p.story ?? []).every(d => !['rose', 'turned', 'fled'].includes(d.kind) || of(d.leg)) && (!('how' in p) || p.how !== 'gone' || of(p.leg)?.ending === 'boat'), 'bad revolt');
    }
    // Everybody who came off her and is still waiting, each once and none of them settled yet.
    const survivors = list(v.survivors, PEOPLE, 'bad survivors').map((v): Survivor => {
      const w = shape(v, ['id', 'health', 'water'], 'bad survivors'), [, at, index] = /^fin-([1-9])-(0|[1-9]\d?)$/.exec(String(w.id)) ?? [];
      need(phase === 'harbour' && Number(at) === leg - 1 && battles[fight(leg - 1)] === 'won' && Number(index) < rivalAt(seed, leg - 1, hull).crew && !Object.hasOwn(settled, `${leg}:fin:${index}`), 'bad survivors');
      return { id: w.id as string, health: int(w.health, 1, 100, 'bad survivors'), water: one(w.water, [true, false], 'bad survivors') };
    });
    distinct(survivors.map(s => s.id), 'bad survivors');
    const everyone = [...player.crew, ...lost, ...ashore].map(p => p.id);
    distinct(everyone, 'duplicate pirate');
    need(everyone.length === starters.length + came.size, 'somebody is missing');

    const loadout = readLoadout(v.loadout, hull), blank = launchFittings(hull), raws = shape(v.spares, ITEMS, 'bad spares');
    const spares = Object.fromEntries(ITEMS.map(item => {
      const n = int(raws[item], 0, 64, 'bad spares');
      need(n + countFitted(loadout, item) === countFitted(blank, item) + bought[item].length + wins.filter(w => w.spare === item).length, 'fittings do not add up');
      return [item, n];
    })) as unknown as Spares;
    // Nobody sells chain shot to a ship that has it, and a locker won on top of it was sold.
    const chainWon = wins.find(w => w.chain)?.leg, [chainBought, twice] = bought.chain;
    need(!twice && !(chainBought && chainWon && chainBought > chainWon) && !!loadout.ammunition === !!(chainBought || chainWon), 'bad ammunition');
    // Nobody lends money: every harbour has to come out even before the next battle pays.
    let most = START_GOLD;
    for (let at = 1; at <= leg; at++) {
      most += change[at];
      need(most >= 0, 'more bought than there was gold for');
      const spoils = wins.find(w => w.leg === at);
      if (spoils) most += spoils.gold + (spoils.chain && chainBought ? PRICES.chain : 0);
      if (settled[`${at}:chest`] === 'plunder') most += CARGO.gold;
    }
    const gold = int(v.gold, 0, most, 'bad gold');

    const battle = phase === 'sea' ? shape(v.battle, ['id', 'seed'], 'bad battle') : null;
    need(battle ? battle.id === fight(leg) && battle.seed === battleSeed(seed, leg) : v.battle === null, 'bad battle');
    return { status: 'ok', cruise: {
      seed, start, hull, leg, phase, ending, gold, player, memory: { crew: readMemory(v.memory, player.crew, leg) }, loadout, spares, lost, survivors, ashore, revolts,
      settled: Object.fromEntries(all.map(([id]) => [id, (battles[id] ?? settled[id])])), battle: battle && { id: fight(leg), seed: battleSeed(seed, leg) },
      log: list(v.log, LOG_LIMIT, 'bad log').map(v => { const l = shape(v, ['leg', 'text', 'lasting?'], 'bad log'); return { leg: int(l.leg, 1, leg, 'bad log'), text: text(l.text, 400, 'bad log'), ...(l.lasting === undefined ? {} : { lasting: one(l.lasting, [true] as const, 'bad log') }) }; }),
    } };
  } catch (error) {
    return { status: 'invalid', reason: error instanceof Bad ? error.message : 'not valid JSON' };
  }
}
/** At most one a battle, in order, each of people who were really aboard. */
function readRevolts(v: unknown, fought: number, knownAs: (id: unknown) => unknown): RevoltRecord[] {
  const why = 'bad revolt', endings: readonly RevoltEnding[] = [...OUTCOMES, 'ashore', 'open'];
  const all = list(v, LEGS, why).map((v): RevoltRecord => {
    const r = shape(v, ['leg', 'demand', 'ending', 'answer?', 'people'], why), ending = one(r.ending, endings, why), answer = r.answer === undefined ? undefined : one(r.answer, ANSWERS, why);
    need(answer ? ending === (answer === 'wheel' ? 'wheel' : 'peaceful') : ending !== 'peaceful', why);
    const people = list(r.people, PEOPLE, why).map(id => { need(knownAs(id), why); return id as string; });
    distinct(people, why); need(people.length, why);
    return { leg: int(r.leg, 1, Math.max(1, fought), why), demand: one(r.demand, DEMANDS, why), ending, ...(answer ? { answer } : {}), people };
  });
  need(all.length <= fought && all.every((r, i) => !i || all[i - 1].leg < r.leg), why);
  return all;
}
/** More than a cruise could ever meet: the starters, four strangers a harbour, whoever a dealer holds and all of hers. */
const PEOPLE = 80;
