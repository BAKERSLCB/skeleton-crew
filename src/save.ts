/**
 * Local voyage checkpoint (#21). One small, versioned, plain-data snapshot.
 *
 * Checkpoints are taken only after a committed transition: arrival, encounter
 * choice, purchase, port departure and a settled battle result. A battle is
 * captured at arrival, before `createCombat` mutates the ship, together with
 * the visit's stable battle seed, so a reload rebuilds the same paused opening.
 * The live combat object (functions, RNG closures, frame timers) is never saved.
 * Terminal outcomes retire the save.
 *
 * Wave 2 adds crew memories (loyalty, marks, remembered events) and mutiny
 * state as optional, additive fields within version 1: a checkpoint written
 * before they existed still loads, with every pirate at default loyalty and
 * no mutiny pending. A checkpoint that carries them must carry valid ones.
 * Custom crew posts (#45), promises (#23) and the last refit (#26) work the same way: absent means none.
 * The tale of the voyage (#33) is optional too: absent means nothing was written down so far.
 * So do the spoils of the first Black Fin (#24): absent means a voyage that is never offered any.
 * And the salvage rig's bell (#28): absent means nobody has brought it home.
 */
import { chartOf, nodeAt, START, type Chart } from './chart';
import { nodeName } from './identity';
import { legalPower, makeShip, postOf, SYSTEMS, type Pirate, type System, type Trait } from './combat';
import type { Equipment as RunEquipment, RunState, Screen, TutorialState } from './contracts';
import { CHARMS, WEAPONS, type CharmId, type Equipment } from './equipment';
import { readOwed, type Owed } from './owed';
import { REFIT, REFITS, type RefitId } from './shipwright';
import { createPortStock, isPortStock, type ItemId } from './port';
import { createRun, FOG, visitSeed } from './run';
import { CAPTAIN, completeRecords, createMutinyState, ensureRecords, MEMORY_KINDS, memoryLimit, type CrewMemory, type MemoryKind, type MutinyState } from './crew-memory';
import { crewCapacity, VOYAGE_CAPACITY } from './roster';
import { isDeck } from './locations';
import { validLocation } from './plans';
import { pirateMark, MARK_SHAPES, type MarkShape } from './identity';
import { hullText } from './text';
import { isSpoil, type Spoils } from './spoils';
import type { Bell } from './bell';
import { enemyAt } from './profiles';
import { readTale, type Tale } from './recap';

export const SAVE_KEY = 'skeleton-crew.voyage';
/** Opt-in store only. No implicit migration or fallback to the public voyage. */
export const EXPANDED_SAVE_KEY = 'skeleton-crew.working-decks';
export const SAVE_VERSION = 1;
export const SAVE_LIMITS = { size: 200000, gold: 100000, journal: 64, journalLength: 400, nameLength: 24, idLength: 64, crew: VOYAGE_CAPACITY, maxHull: 1000 } as const;
export type SavedScreen = Exclude<Screen, 'end'>;
export interface SavedPirate { id: string; name: string; trait: Trait; health: number; morale: number; room: number;
  /** Only written for a pirate the captain gave a post of their own (#45). */
  post?: number }
export interface SaveData {
  version: typeof SAVE_VERSION;
  seed: number; chart: Chart; currentNode: string; clearedNodeIds: string[]; arrival: number; screen: SavedScreen;
  visit: null | { id: string; nodeId: string; battleSeed?: number; sold?: ItemId[] };
  gold: number; fogFront: number; fogContacts: number; journal: string[];
  ship: { expanded?: true; hull: number; maxHull: number; power: Record<System, number>; crew: SavedPirate[] };
  equipment: Equipment;
  tutorial: TutorialState;
  /** Optional for checkpoints written before crew memory existed; always written now. */
  memory?: CrewMemory;
  mutiny?: MutinyState;
  /** Written only while a story's promise is open (#23), and once the last shipwright has done a job (#26). */
  owed?: Owed[]; refit?: RefitId;
  spoils?: Spoils;
  bell?: Bell;
  tale?: Tale;
}
export interface StorageLike { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void }
export type LoadResult =
  | { status: 'empty' }
  | { status: 'ok'; data: SaveData }
  | { status: 'invalid'; reason: string }
  | { status: 'unavailable'; reason: string };

const TRAITS: Trait[] = ['Gunner', 'Mender', 'Witch-touched', 'Cutthroat', 'None'];
const SOLD_ITEMS: ItemId[] = ['recruit-gunner', 'recruit-mender', 'chainshot', 'shipwrights-knot', 'witchglass'];

const savedEquipment = (e: RunEquipment): Equipment => ({ weapon: e.weapon, charms: [...e.charms] as CharmId[], ...(e.stowed?.length ? { stowed: [...e.stowed] } : {}) });
const savedPost = (p: { post?: number }) => (p.post === undefined ? {} : { post: p.post });

/** Plain-data snapshot of a settled run, or null while a transition is in flight or the voyage is over. */
export function snapshotRun(run: RunState): SaveData | null {
  if (run.pendingTransition || run.terminalOutcome || run.screen === 'end') return null;
  const visit = run.activeVisit;
  const stock = visit && isPortStock(visit.stock) ? visit.stock : null;
  return {
    version: SAVE_VERSION, seed: run.seed, chart: structuredClone(run.chart), currentNode: run.currentNode,
    clearedNodeIds: [...run.clearedNodeIds], arrival: run.arrival, screen: run.screen,
    visit: visit ? { id: visit.id, nodeId: visit.nodeId, ...(visit.battleSeed !== undefined ? { battleSeed: visit.battleSeed } : {}), ...(stock ? { sold: [...stock.sold] } : {}) } : null,
    gold: run.gold, fogFront: run.fogFront, fogContacts: run.fogContacts, journal: run.journal.slice(-SAVE_LIMITS.journal),
    ship: { ...(run.player.expanded ? { expanded: true } : {}), hull: run.player.hull, maxHull: run.player.maxHull, power: { ...run.player.power }, crew: run.player.crew.map(p => ({ id: p.id, name: p.name, trait: p.trait, health: p.health, morale: p.morale, room: p.room, ...savedPost(p) })) },
    equipment: savedEquipment(run.equipment),
    tutorial: { aim: !!run.tutorial?.aim, hook: !!run.tutorial?.hook, ...(run.tutorial?.fire ? { fire: true } : {}), ...(run.tutorial?.curse ? { curse: true } : {}), ...(run.tutorial?.ward ? { ward: true } : {}) },
    memory: { crew: completeRecords(run).map(r => ({ id: r.id, loyalty: r.loyalty, mark: r.mark, memories: r.memories.map(m => ({ kind: m.kind, arrival: m.arrival, ...(m.with ? { with: m.with } : {}) })) })) },
    mutiny: { pending: run.mutiny.pending ? { ...run.mutiny.pending, mutineers: [...run.mutiny.pending.mutineers] } : null, lastArrival: run.mutiny.lastArrival, quietUntil: run.mutiny.quietUntil, count: run.mutiny.count },
    ...(run.owed?.length ? { owed: run.owed.map(o => ({ ...o })) } : {}), ...(run.refit ? { refit: run.refit } : {}),
    ...(run.spoils ? { spoils: { ...run.spoils } } : {}), ...(run.bell ? { bell: { ...run.bell } } : {}),
    tale: structuredClone(run.tale),
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const isNum = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const unique = (values: unknown[]) => new Set(values).size === values.length;

/** Schema and bounds check before anything is hydrated. Returns the typed data or a reason. */
export function validateSave(value: unknown): SaveData | string {
  if (!isObject(value)) return 'not an object';
  if (value.version !== SAVE_VERSION) return `incompatible version ${String(value.version).slice(0, 12)}`;
  const v = value;
  if (!isInt(v.seed, 0, 0xffffffff)) return 'bad seed';
  // A voyage begun before #23 keeps its two stories, and one begun before #30 the salvage rig at depth 4.
  const chart = isObject(v.chart) ? chartOf(v.seed, v.chart.edition) : null;
  if (!chart || JSON.stringify(v.chart) !== JSON.stringify(chart)) return 'chart does not match seed';
  const ids = new Set(chart.nodes.map(n => n.id));
  if (typeof v.currentNode !== 'string' || !ids.has(v.currentNode)) return 'bad current node';
  if (!Array.isArray(v.clearedNodeIds) || v.clearedNodeIds.length > chart.nodes.length || !v.clearedNodeIds.every(id => typeof id === 'string' && ids.has(id)) || !unique(v.clearedNodeIds) || v.clearedNodeIds[0] !== START) return 'bad cleared nodes';
  const cleared = v.clearedNodeIds as string[], current = nodeAt(chart, v.currentNode)!;
  if (cleared.some(id => nodeAt(chart, id)!.depth > current.depth)) return 'cleared node beyond position';
  if (!['map', 'encounter', 'battle', 'port'].includes(v.screen as string)) return 'bad screen';
  const screen = v.screen as SavedScreen;
  if (!isInt(v.arrival, 0, 7) || v.arrival !== cleared.length - 1 + (screen === 'map' ? 0 : 1)) return 'bad arrival count';
  let visit: SaveData['visit'] = null;
  if (screen === 'map') {
    if (v.visit !== null || !cleared.includes(v.currentNode)) return 'map save with an open visit';
  } else {
    if (!isObject(v.visit)) return 'missing visit';
    const x = v.visit;
    if (x.nodeId !== v.currentNode || cleared.includes(v.currentNode) || x.id !== `${v.seed}:${v.arrival}:${v.currentNode}`) return 'bad visit identity';
    const kind = current.kind;
    if (screen === 'encounter' ? kind !== 'encounter' : screen === 'port' ? kind !== 'port' : kind !== 'battle' && kind !== 'boss') return 'visit does not match screen';
    visit = { id: x.id as string, nodeId: x.nodeId as string };
    if (screen === 'battle') {
      if (x.battleSeed !== visitSeed(v.seed, visit.id)) return 'bad battle seed';
      visit.battleSeed = x.battleSeed as number;
    } else if (x.battleSeed !== undefined) return 'unexpected battle seed';
    if (x.sold !== undefined) {
      if (screen !== 'port' || !Array.isArray(x.sold) || !x.sold.every(id => SOLD_ITEMS.includes(id as ItemId)) || !unique(x.sold)) return 'bad sold list';
      visit.sold = [...x.sold] as ItemId[];
    }
  }
  if (!isInt(v.gold, 0, SAVE_LIMITS.gold)) return 'bad gold';
  if (!isInt(v.fogFront, -2, 6) || !isInt(v.fogContacts, 0, 1)) return 'bad fog';
  if (!Array.isArray(v.journal) || v.journal.length > SAVE_LIMITS.journal || !v.journal.every(line => isText(line, SAVE_LIMITS.journalLength))) return 'bad journal';
  if (!isObject(v.ship)) return 'missing ship';
  const ship = v.ship;
  if (!isInt(ship.maxHull, 1, SAVE_LIMITS.maxHull) || !isNum(ship.hull, Number.MIN_VALUE, ship.maxHull)) return 'bad hull';
  if (!isObject(ship.power) || Object.keys(ship.power).length !== SYSTEMS.length || !legalPower(ship.power)) return 'illegal power';
  if (ship.expanded !== undefined && ship.expanded !== true) return 'bad crew mode';
  const mode = { expanded: ship.expanded === true };
  if (!Array.isArray(ship.crew) || !ship.crew.length || ship.crew.length > crewCapacity(mode)) return 'bad crew';
  const deckPosts = new Set<number>();
  for (const p of ship.crew) {
    if (!isObject(p) || !isText(p.id, SAVE_LIMITS.idLength) || !PIRATE_ID.test(p.id)
      || Object.hasOwn(Object.prototype, p.id) || p.id === CAPTAIN || p.id.startsWith('enemy-')
      || !isText(p.name, SAVE_LIMITS.nameLength) || !TRAITS.includes(p.trait as Trait)
      || !isNum(p.health, 0, 100) || !isNum(p.morale, 0, 100) || typeof p.room !== 'number'
      || !validLocation(mode, p.room) || (p.post !== undefined && typeof p.post !== 'number')) return 'bad pirate';
    const post = postOf({ id: p.id, post: p.post });
    if (!validLocation(mode, post)) return 'bad pirate';
    if (isDeck(post)) {
      if (deckPosts.has(post)) return 'duplicate deck post';
      deckPosts.add(post);
    }
  }
  if (!unique(ship.crew.map(p => (p as SavedPirate).id))) return 'duplicate pirate';
  if (!isObject(v.equipment) || !(typeof v.equipment.weapon === 'string' && Object.hasOwn(WEAPONS, v.equipment.weapon)) || !Array.isArray(v.equipment.charms) || v.equipment.charms.length > 2 || !v.equipment.charms.every(c => typeof c === 'string' && Object.hasOwn(CHARMS, c)) || !unique(v.equipment.charms) || !legalStowed(v.equipment)) return 'bad equipment';
  if (!isObject(v.tutorial) || typeof v.tutorial.aim !== 'boolean' || typeof v.tutorial.hook !== 'boolean' || [v.tutorial.fire, v.tutorial.curse, v.tutorial.ward].some(seen => seen !== undefined && typeof seen !== 'boolean')) return 'bad tutorial flags';
  const crewIds = (ship.crew as SavedPirate[]).map(p => p.id);
  if (mode.expanded && v.memory === undefined) return 'missing crew memory';
  const memory = v.memory === undefined ? undefined : validateMemory(v.memory, ship.crew as SavedPirate[], v.arrival, mode.expanded);
  if (typeof memory === 'string') return memory;
  const mutiny = v.mutiny === undefined ? undefined : validateMutiny(v.mutiny, crewIds, v.seed, v.arrival, screen);
  if (typeof mutiny === 'string') return mutiny;
  const owed = v.owed === undefined ? undefined : readOwed(v.owed, chart, cleared, current.depth);
  if (owed === null) return 'bad promise';
  if (v.refit !== undefined && !(chart.edition && current.depth >= REFIT.depth && typeof v.refit === 'string' && Object.hasOwn(REFITS, v.refit))) return 'bad refit';
  const battles = cleared.filter(id => nodeAt(chart, id)!.kind === 'battle');
  const spoils = v.spoils === undefined ? undefined : validateSpoils(v.spoils, battles, screen === 'map' ? `${v.seed}:${v.arrival}:${v.currentNode}` : '');
  if (typeof spoils === 'string') return spoils;
  const bell = v.bell === undefined ? undefined : readBell(v.bell, battles.filter(id => enemyAt(nodeAt(chart, id)!) === 'salvage'), ship.crew as SavedPirate[]);
  if (bell === null) return 'bad bell';
  const tale = v.tale === undefined ? undefined : readTale(v.tale, battles, ids, kept => readOwed(kept, chart, cleared, current.depth, true));
  if (tale === null) return 'bad tale';
  return {
    version: SAVE_VERSION, seed: v.seed, chart, currentNode: v.currentNode, clearedNodeIds: [...cleared], arrival: v.arrival, screen, visit,
    gold: v.gold, fogFront: v.fogFront, fogContacts: v.fogContacts, journal: [...v.journal] as string[],
    ship: { ...(mode.expanded ? { expanded: true } : {}), hull: ship.hull, maxHull: ship.maxHull, power: { ...(ship.power as Record<System, number>) }, crew: (ship.crew as SavedPirate[]).map(p => ({ id: p.id, name: p.name, trait: p.trait, health: p.health, morale: p.morale, room: p.room, ...savedPost(p) })) },
    equipment: savedEquipment(v.equipment as unknown as Equipment),
    tutorial: { aim: v.tutorial.aim, hook: v.tutorial.hook, ...(v.tutorial.fire ? { fire: true } : {}), ...(v.tutorial.curse ? { curse: true } : {}), ...(v.tutorial.ward ? { ward: true } : {}) },
    ...(memory ? { memory } : {}), ...(mutiny ? { mutiny } : {}), ...(spoils ? { spoils } : {}), ...(bell ? { bell } : {}), ...(tale ? { tale } : {}),
    ...(owed ? { owed } : {}), ...(v.refit ? { refit: v.refit as RefitId } : {}),
  };
}
/** Weapons that wait are bought ones, each once, and never the one that is loaded (#25). */
const legalStowed = ({ weapon, stowed }: Record<string, unknown>) => stowed === undefined || Array.isArray(stowed) && stowed.length > 0 && stowed.every(id => typeof id === 'string' && Object.hasOwn(WEAPONS, id) && id !== weapon && id !== 'roundshot') && unique(stowed);
/** `battles` won so far, and the visit just settled on the chart. An offer stands only where the first was won. */
function validateSpoils(value: unknown, battles: string[], visit: string): Spoils | string {
  if (!isObject(value)) return 'bad spoils';
  const { pending, taken } = value;
  if (pending === null && (taken === null || (isSpoil(taken) && battles.length))) return { pending, taken };
  return taken === null && pending === visit && battles.length === 1 && visit.endsWith(`:${battles[0]}`) ? { pending: visit, taken } : 'bad spoils';
}
/** `sunk`: the salvage rigs this voyage has beaten. Its carrier may have deserted since, but nobody aboard changes their name. */
function readBell(value: unknown, sunk: string[], crew: SavedPirate[]): Bell | null {
  if (!isObject(value)) return null;
  const { by, name, from, spent } = value, aboard = crew.find(p => p.id === by);
  if (!isText(by, SAVE_LIMITS.idLength) || !PIRATE_ID.test(by) || !isText(name, SAVE_LIMITS.nameLength) || (aboard && aboard.name !== name) || typeof from !== 'string' || !sunk.includes(from) || (spent !== undefined && spent !== true)) return null;
  return { by, name, from, ...(spent ? { spent } : {}) };
}
const PIRATE_ID = /^[\w:.-]+$/;
function validateMemory(value: unknown, pirates: SavedPirate[], arrival: number, expanded: boolean): CrewMemory | string {
  if (!isObject(value) || !Array.isArray(value.crew) || value.crew.length > pirates.length
    || (expanded && value.crew.length !== pirates.length)) return 'bad crew memory';
  const names = new Map(pirates.map(p => [p.id, p.name]));
  const crew: CrewMemory['crew'] = [];
  for (const r of value.crew) {
    if (!isObject(r) || typeof r.id !== 'string' || !names.has(r.id) || !isNum(r.loyalty, 0, 100)
      || !Array.isArray(r.memories) || r.memories.length > memoryLimit(expanded)) return 'bad crew memory';
    if (!MARK_SHAPES.includes(r.mark as MarkShape) && !(expanded && isInt(r.mark, 1, crewCapacity({ expanded })))) return 'bad crew memory';
    const memories: CrewMemory['crew'][number]['memories'] = [];
    for (const m of r.memories) {
      if (!isObject(m) || !MEMORY_KINDS.includes(m.kind as MemoryKind) || !isInt(m.arrival, 0, arrival)) return 'bad crew memory';
      if (m.with !== undefined && !(m.with === CAPTAIN || (isText(m.with, SAVE_LIMITS.idLength) && PIRATE_ID.test(m.with)))) return 'bad crew memory';
      memories.push({ kind: m.kind as MemoryKind, arrival: m.arrival, ...(m.with !== undefined ? { with: m.with as string } : {}) });
    }
    crew.push({ id: r.id, loyalty: r.loyalty, mark: r.mark as MarkShape, memories });
  }
  if (!unique(crew.map(r => r.id)) || !unique(crew.map(r => expanded ? pirateMark(names.get(r.id)!, r.mark).label : r.mark))) return 'bad crew memory';
  return { crew };
}
function validateMutiny(value: unknown, crewIds: string[], seed: number, arrival: number, screen: SavedScreen): MutinyState | string {
  if (!isObject(value) || !isInt(value.lastArrival, 0, arrival) || !isInt(value.quietUntil, 0, arrival + 8) || !isInt(value.count, 0, 64)) return 'bad mutiny state';
  if (value.pending === null) return { pending: null, lastArrival: value.lastArrival, quietUntil: value.quietUntil, count: value.count };
  const e = value.pending;
  if (!isObject(e) || screen !== 'map' || e.id !== `${seed}:${arrival}:mutiny` || e.arrival !== arrival || value.lastArrival !== arrival || !['refusal', 'showdown'].includes(e.kind as string)) return 'bad mutiny event';
  if (typeof e.ringleader !== 'string' || !crewIds.includes(e.ringleader) || !Array.isArray(e.mutineers) || !e.mutineers.length || !e.mutineers.every(id => typeof id === 'string' && crewIds.includes(id)) || !unique(e.mutineers) || !e.mutineers.includes(e.ringleader)) return 'bad mutiny event';
  return { pending: { id: e.id as string, arrival, kind: e.kind as 'refusal' | 'showdown', ringleader: e.ringleader, mutineers: [...e.mutineers] as string[] }, lastArrival: value.lastArrival, quietUntil: value.quietUntil, count: value.count };
}

/** Rebuilds the canonical run: one ship object, one active stock object, regenerated chart. */
export function hydrateRun(data: SaveData): RunState {
  const run = createRun(data.seed);
  run.chart = structuredClone(data.chart);
  if (data.owed) run.owed = data.owed.map(o => ({ ...o }));
  if (data.refit) run.refit = data.refit;
  run.currentNode = data.currentNode; run.clearedNodeIds = [...data.clearedNodeIds]; run.arrival = data.arrival; run.screen = data.screen;
  run.gold = data.gold; run.fogContacts = data.fogContacts; run.journal = [...data.journal];
  // Before #20 a first contact left the fog on top of the ship and every next jump fatal. Such a voyage slips clear on loading.
  run.fogFront = data.fogContacts ? Math.min(data.fogFront, nodeAt(run.chart, data.currentNode)!.depth - FOG.escape) : data.fogFront;
  run.equipment = savedEquipment(data.equipment);
  run.tutorial = { ...data.tutorial };
  const ship = makeShip(data.ship.maxHull, false);
  if (data.ship.expanded) ship.expanded = true;
  ship.hull = data.ship.hull; ship.power = { ...data.ship.power };
  ship.crew = data.ship.crew.map((p): Pirate => ({ id: p.id, faction: 'player', shipId: 'player', transit: null, name: p.name, trait: p.trait, room: p.room, destination: p.room, travel: 0, morale: p.morale, health: p.health, ...savedPost(p) }));
  run.player = ship;
  // Older checkpoints carry no memories: every pirate starts at default loyalty, nothing pending.
  run.memory = data.memory ? { crew: data.memory.crew.map(r => ({ ...r, memories: r.memories.map(m => ({ ...m })) })) } : { crew: [] };
  run.mutiny = data.mutiny ? { ...data.mutiny, pending: data.mutiny.pending ? { ...data.mutiny.pending, mutineers: [...data.mutiny.pending.mutineers] } : null } : createMutinyState();
  if (data.spoils) run.spoils = { ...data.spoils }; else delete run.spoils;
  if (data.bell) run.bell = { ...data.bell };
  if (data.tale) run.tale = structuredClone(data.tale);
  ensureRecords(run);
  if (data.visit) {
    run.activeVisit = { id: data.visit.id, nodeId: data.visit.nodeId };
    if (data.visit.battleSeed !== undefined) run.activeVisit.battleSeed = data.visit.battleSeed;
    if (data.visit.sold) { const stock = createPortStock(data.seed, data.visit.nodeId, ship.expanded); stock.sold = [...data.visit.sold]; run.activeVisit.stock = stock; }
  }
  return run;
}

export function parseSave(raw: string | null): LoadResult {
  if (raw === null || raw === '') return { status: 'empty' };
  if (raw.length > SAVE_LIMITS.size) return { status: 'invalid', reason: 'save too large' };
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return { status: 'invalid', reason: 'not valid JSON' }; }
  const data = validateSave(value);
  return typeof data === 'string' ? { status: 'invalid', reason: data } : { status: 'ok', data };
}

/**
 * Storage wrapper that never throws: inaccessible storage (private mode,
 * blocked cookies, quota) leaves the game playable without saving.
 */
export class VoyageStore {
  private last: SaveData | null = null;
  lastError = '';
  constructor(private readonly getStorage: () => StorageLike | null | undefined, private readonly key = SAVE_KEY) {}
  private matchesMode(ship: { expanded?: boolean }) {
    return (this.key === EXPANDED_SAVE_KEY) === !!ship.expanded;
  }
  private storage(): StorageLike | null {
    try { return this.getStorage() ?? null; } catch (error) { this.lastError = describe(error); return null; }
  }
  load(): LoadResult {
    const storage = this.storage();
    if (!storage) return { status: 'unavailable', reason: this.lastError || 'storage unavailable' };
    let raw: string | null;
    try { raw = storage.getItem(this.key); } catch (error) { this.lastError = describe(error); return { status: 'unavailable', reason: this.lastError }; }
    const result = parseSave(raw);
    if (result.status === 'ok' && !this.matchesMode(result.data.ship)) {
      this.last = null;
      return { status: 'invalid', reason: 'wrong voyage mode' };
    }
    this.last = result.status === 'ok' ? result.data : null;
    return result;
  }
  /** Writes one checkpoint for one logical transition. Returns false (and keeps playing) on failure. */
  checkpoint(run: RunState): boolean {
    if (!this.matchesMode(run.player)) { this.lastError = 'wrong voyage mode'; return false; }
    if (run.terminalOutcome) return this.clear();
    const data = snapshotRun(run);
    return data ? this.write(data) : false;
  }
  /** Updates only the tutorial flags of the current checkpoint, leaving a battle opening untouched. */
  updateTutorial(tutorial: TutorialState): boolean {
    if (!this.last) return false;
    return this.write({ ...this.last, tutorial: { ...tutorial } });
  }
  /** Updates only what is loaded and stowed, so a switch at a battle's opening survives Continue (#25). */
  updateLoadout(equipment: RunEquipment): boolean {
    if (!this.last) return false;
    const { weapon, stowed } = savedEquipment(equipment), { charms } = this.last.equipment;
    return this.write({ ...this.last, equipment: { weapon, charms, ...(stowed ? { stowed } : {}) } });
  }
  /** Updates only the crew's posts in the current checkpoint, so one given mid-battle survives Continue. */
  updatePosts(crew: readonly { id: string; post?: number }[]): boolean {
    if (!this.last) return false;
    const byId = new Map(crew.map(p => [p.id, p]));
    if (crew.length !== this.last.ship.crew.length || this.last.ship.crew.some(p => !byId.has(p.id))) return false;
    const saved = this.last.ship.crew.map(({ post: _, ...p }) => ({ ...p, ...savedPost(byId.get(p.id)!) }));
    return this.write({ ...this.last, ship: { ...this.last.ship, crew: saved } });
  }
  clear(): boolean {
    this.last = null;
    const storage = this.storage(); if (!storage) return false;
    try { storage.removeItem(this.key); return true; } catch (error) { this.lastError = describe(error); return false; }
  }
  current(): SaveData | null { return this.last ? structuredClone(this.last) : null; }
  private write(data: SaveData): boolean {
    // Reject corrupt rosters and invalid post updates before replacing a usable checkpoint.
    const checked = validateSave(data);
    if (typeof checked === 'string') { this.lastError = checked; return false; }
    const storage = this.storage(); if (!storage) return false;
    try {
      const raw = JSON.stringify(checked);
      if (raw.length > SAVE_LIMITS.size) { this.lastError = 'save too large'; return false; }
      storage.setItem(this.key, raw);
      this.last = checked; this.lastError = ''; return true;
    } catch (error) { this.lastError = describe(error); return false; }
  }
}
const describe = (error: unknown) => (error instanceof Error ? error.name || error.message : String(error)).slice(0, 80);

const SCREEN_LABEL: Record<SavedScreen, string> = { map: 'On the sea chart', encounter: 'Facing a choice', battle: 'In battle', port: 'In port' };
/** One-line preview for the Continue button; text only, rendered with textContent. */
export function describeSave(data: SaveData): { where: string; detail: string; battle: boolean } {
  const node = nodeAt(data.chart, data.currentNode)!;
  const crew = data.ship.crew.length;
  return {
    where: `${data.spoils?.pending ? 'Dividing the spoils' : data.mutiny?.pending ? 'Facing a mutiny' : SCREEN_LABEL[data.screen]} · ${nodeName(node)}`,
    detail: `Depth ${node.depth} of 6 · Hull ${hullText(data.ship.hull, data.ship.maxHull)}/${data.ship.maxHull} · ${data.gold} gold · ${crew} crew`,
    battle: data.screen === 'battle',
  };
}
