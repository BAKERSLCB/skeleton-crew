/**
 * People held aboard against their will, in a fleet battle (#78). Someone who is held is one of the crew list like
 * anybody else, with `Pirate.captivity` beside the rest of them. Everything that was done to them and everything they
 * did is one list, `story`, which only grows; grievances and unrest are read from it. A story goes on after they are free.
 *
 * They are made to work and nothing makes them willing. They do part of what a free hand does, at some things only, and
 * they stop. When is settled by what was done to them, what they are standing in and the name of the battle, never by a
 * roll of the battle's dice. They carry no arms: they strike nobody, nobody strikes them, and they hold no room.
 *
 * This is the part the engine needs. Where they come from and what they do once free is in `fleet/cruise-captives.ts`.
 */
import { conscious, moveCrewById, occupants, stationary, type OrderResult } from './boarding';
import { seeded, sickBayRoom, type Combat, type Pirate } from './combat';
import type { CrewMemory } from './crew-memory';
import { taskOf } from './duty';
import { pulling } from './helm';
import { AVOID } from './movement';
import { downTools, stewardOf, type Mind } from './revolt';
import { kindAt, type SpaceKind } from './plans';

/**
 * `sailed`: taken out of a harbour still held. `mourned`: somebody else held here died. `rose`: went to take the ship from us
 * with others, `turned`: was made to give it up, `fled`: got away in the boat (#79). One leg leaves each of them once.
 */
export const DEEDS = ['bought', 'taken', 'sailed', 'worked', 'warned', 'refused', 'hurt', 'mourned', 'rose', 'turned', 'freed', 'joined', 'left', 'fled'] as const;
export type DeedKind = typeof DEEDS[number];
export const WHYS = ['danger', 'hurt', 'worn', 'grief', 'held'] as const;
/** What a refusal is about: `held` is about being held and nothing else. */
export type Why = typeof WHYS[number];
export interface Deed { kind: DeedKind; leg: number;
  /** Whole seconds into the battle of that leg. */
  at?: number;
  /** Only for `warned` and `refused`. */
  why?: Why }
/** `freed`: nobody's to order about, and aboard only until the next harbour. `joined`: free crew like the rest. */
export type CaptiveState = 'held' | 'freed' | 'joined';
export interface Captivity { state: CaptiveState; story: Deed[];
  /** This battle only: seconds of work so far, heavier ones counted more, and why they have stopped. */
  strain: number; refusing?: Why }

export const CAPTIVE = {
  /** What somebody held gets done, against a free hand. */
  pace: .6,
  /** Seconds of work before somebody with no grievance would stop, the grievance at which nobody starts, and how far people differ. */
  patience: 120, spent: 75, spread: .25,
  /** They say so this long before they stop. */
  warning: 15,
  /** With this much against us they will not walk into a fire. */
  wary: 40,
  /** What makes a second of work count for more. */
  danger: 2, strained: 1.5, hurt: 50, worn: .6,
} as const;
const WEIGHT: Partial<Record<DeedKind, number>> = { bought: 15, taken: 20, sailed: 10, worked: 5, refused: 5, hurt: 10, mourned: 10, turned: 10 };

export const isHeld = (p: Pick<Pirate, 'captivity'>) => p.captivity?.state === 'held';
/** Held, or freed and waiting for a harbour: not crew, so no orders, no arms and no watch to keep. */
export const isBound = (p: Pick<Pirate, 'captivity'>) => p.captivity !== undefined && p.captivity.state !== 'joined';
/** The share of a free hand's work this person does. */
export const paceOf = (p: Pick<Pirate, 'captivity'>) => p.captivity && isBound(p) ? CAPTIVE.pace : 1;
/** Held, and still doing what they are told. */
export const complies = (p: Pick<Pirate, 'captivity'>) => p.captivity?.state === 'held' && !p.captivity.refusing;

// ---- the story ---------------------------------------------------------------------
const START: readonly DeedKind[] = ['bought', 'taken'], WHILE_HELD: readonly DeedKind[] = ['sailed', 'worked', 'warned', 'refused', 'hurt', 'mourned', 'rose', 'turned', 'freed', 'fled'];
/** Where a story has got to, or null if it could not have happened. `left` is for somebody who is no longer aboard. */
export function stateOf(story: readonly Deed[]): CaptiveState | 'left' | null {
  let state: CaptiveState | 'left' | null = null;
  for (const [i, d] of story.entries()) {
    if (i && (d.leg < story[i - 1].leg || story.slice(0, i).some(e => e.kind === d.kind && e.leg === d.leg))) return null;
    // They sign on in a harbour, never on a leg they were taken to sea.
    if (d.kind === 'joined' && story.some(e => e.kind === 'sailed' && e.leg === d.leg)) return null;
    if (!(i === 0 ? START : state === 'held' ? WHILE_HELD : state === 'freed' ? ['joined', 'left'] : []).includes(d.kind)) return null;
    if (d.kind === 'freed' || d.kind === 'joined' || d.kind === 'left') state = d.kind; else state = d.kind === 'fled' ? 'left' : 'held';
  }
  return state;
}
/** Adds a deed, once a leg. It never changes the list it was given: a preview may share it. */
export function tell(p: Pirate, kind: DeedKind, more: Omit<Deed, 'kind'>): boolean {
  const past = p.captivity;
  if (!past || past.story.some(d => d.kind === kind && d.leg === more.leg)) return false;
  const story = [...past.story, { kind, ...more }], state = stateOf(story);
  if (!state || state === 'left') return false;
  p.captivity = { ...past, state, story };
  return true;
}
/** Puts `names` together as somebody would say them. */
export const naming = (names: readonly string[]) => names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? 'nobody';
const times = (n: number) => n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`;
const CAUSES: Partial<Record<DeedKind, (n: number) => string>> = {
  bought: () => 'was bought from a dealer and kept', taken: () => 'was taken off a beaten ship and kept', sailed: n => `was taken to sea ${times(n)} against their will`,
  worked: n => `was put to work ${times(n)}`, refused: n => `refused ${times(n)} and is still held`, hurt: n => `was hurt here ${times(n)}`, mourned: () => 'saw somebody else who was held here die', turned: n => `was turned back ${times(n)} when they stood up to us`,
};
export interface Grievance { cause: DeedKind; count: number; weight: number; text: string }
/** What somebody has against us, heaviest first. Being set free takes none of it back. */
export function grievancesOf(story: readonly Deed[]): Grievance[] {
  return (Object.keys(WEIGHT) as DeedKind[]).flatMap(cause => {
    const count = story.filter(d => d.kind === cause).length;
    return count ? [{ cause, count, weight: count * WEIGHT[cause]!, text: CAUSES[cause]!(count) }] : [];
  }).sort((a, b) => b.weight - a.weight);
}
/** The same as one number, 0 to 100. */
export const grievance = (story: readonly Deed[]) => Math.min(100, grievancesOf(story).reduce((sum, g) => sum + g.weight, 0));

// ---- work and refusal --------------------------------------------------------------
/** A number from 0 to 1 that belongs to a sentence. Asking again gives the same one. */
export function lot(text: string): number {
  let hash = 0x811c9dc5;
  for (const ch of text) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619) >>> 0;
  return seeded(hash)();
}
/** Seconds of plain work this person would do in this battle before they stop. */
export function patienceOf(battleId: string | undefined, p: Pirate): number {
  const { patience, spent, spread } = CAPTIVE;
  return patience * Math.max(0, 1 - grievance(p.captivity!.story) / spent) * (1 - spread + 2 * spread * lot(`${battleId ?? 'fight'}:${p.id}`));
}
/** Places nobody held is ever let into. */
export const BARRED: Partial<Record<SpaceKind, string>> = { helm: 'nobody held aboard is given the wheel', armoury: 'nobody held aboard is let into the armoury' };
/** Rooms where nobody is asked for anything. Someone who has stopped, or is free, will still walk to one. */
export const REFUGE: ReadonlySet<SpaceKind> = new Set(['quarters', 'infirmary', 'cabin', 'galley', 'brig', 'cargo']);
export const isGun = (kind: SpaceKind | undefined) => kind === 'cannons' || kind === 'deckgun';
/** One of the free crew is on their feet in this room. */
export const watched = (c: Combat, space: number) => c.player.crew.some(q => !isBound(q) && !downTools(c, q) && conscious(q) && q.shipId === 'player' && !q.transit && q.room === space && stationary(q));
/** Whether somebody who is not crew may have this station: the oars, or a gun while one of the crew is there too. */
export function mayStaff(c: Combat, p: Pirate, space: number): boolean {
  const kind = kindAt(c.player, space);
  if (kind === 'helm') return stewardOf(c) === p;
  if (!complies(p)) return false;
  return kind === 'oars' || (isGun(kind) && watched(c, space));
}
const REASON: Record<Why, string> = {
  danger: 'they will not work in fire and water for whoever holds them', hurt: 'they are hurt and will not go on', worn: 'they are worn out and will not go on',
  grief: 'somebody else who was held here has died', held: 'they never agreed to any of this',
};
export const whyText = (why: Why) => REASON[why];
/** They have said they are about to stop, and why. Null before that, and once they have. */
export const warningOf = (p: Pick<Pirate, 'captivity'>): Why | null => {
  const { story, refusing } = p.captivity ?? {}, last = story?.at(-1)!.leg;
  return isHeld(p) && !refusing ? story!.find(d => d.kind === 'warned' && d.leg === last)?.why ?? null : null;
};
/** What weighs on them most now, and how much more it makes a second of work count. */
function burden(c: Combat, p: Pirate): { why: Why; load: number } {
  const r = c.player.rooms[p.room], leg = p.captivity!.story.at(-1)!.leg, on: [Why, boolean, number][] = [
    ['danger', r.fire > AVOID.fire || r.water > AVOID.water, CAPTIVE.danger], ['hurt', p.health < CAPTIVE.hurt, CAPTIVE.strained],
    ['worn', (p.fatigue ?? 0) > CAPTIVE.worn, CAPTIVE.strained], ['grief', p.captivity!.story.some(d => d.kind === 'mourned' && d.leg >= leg - 1), CAPTIVE.strained],
  ];
  return { why: on.find(([, yes]) => yes)?.[0] ?? 'held', load: on.reduce((load, [, yes, times]) => yes ? load * times : load, 1) };
}
/** Their hands are really doing something for the ship now. */
export function atWork(c: Combat, p: Pirate, fighting?: Set<Pirate>): boolean {
  const task = taskOf(c, p, fighting);
  return !!task && task !== 'idle' && task !== 'heal' && (task !== 'work' || kindAt(c.player, p.room) !== 'oars' || pulling(c, 'player', fighting));
}
/** The leg this battle belongs to. Somebody held was taken out of harbour for it, so it is the last in their story. */
const legOf = (p: Pirate) => p.captivity!.story.at(-1)!.leg;
/** They stop, for the rest of this battle. The one way it happens, so anything that makes several stop at once should call it for each. */
export function refuseWork(c: Combat, p: Pirate, why: Why): boolean {
  if (!complies(p)) return false;
  tell(p, 'refused', { leg: legOf(p), at: Math.floor(c.elapsed), why });
  p.captivity = { ...p.captivity!, refusing: why };
  c.events.push(eventText({ kind: 'refused', name: p.name, why })!);
  return true;
}
/** Seconds of work, as it is now, until they stop. 0 once they have. Null for anybody not held. */
export function willingFor(c: Combat, p: Pirate): number | null {
  if (!isHeld(p)) return null;
  return p.captivity!.refusing ? 0 : Math.max(0, patienceOf(c.battleId, p) - p.captivity!.strain) / burden(c, p).load;
}
/** One step for everyone held: what they have done, the warning, and the moment they stop. */
export function stepCaptives(c: Combat, dt: number, fighting: Set<Pirate>) {
  for (const p of c.player.crew) {
    if (!isHeld(p)) continue;
    const leg = legOf(p), at = Math.floor(c.elapsed);
    if (!conscious(p)) { tell(p, 'hurt', { leg, at }); continue; }
    if (p.captivity!.refusing) continue;
    if (patienceOf(c.battleId, p) <= 0) { refuseWork(c, p, burden(c, p).why); continue; }
    if (!atWork(c, p, fighting)) continue;
    const { why, load } = burden(c, p);
    tell(p, 'worked', { leg, at });
    p.captivity = { ...p.captivity!, strain: p.captivity!.strain + dt * load };
    const left = patienceOf(c.battleId, p) - p.captivity.strain;
    if (left <= 0) refuseWork(c, p, why);
    else if (left <= CAPTIVE.warning && tell(p, 'warned', { leg, at, why })) c.events.push(eventText({ kind: 'warned', name: p.name, why })!);
  }
}
/** Sets somebody free where they stand, at no cost. They stop work, go below and wait for the next harbour, where they decide. */
export function freeAtSea(c: Combat, id: string): OrderResult {
  const p = c.player.crew.find(q => q.id === id);
  if (c.result) return { ok: false, reason: 'The battle is over' };
  if (!p || !isHeld(p)) return { ok: false, reason: 'Nobody holds them' };
  tell(p, 'freed', { leg: legOf(p), at: Math.floor(c.elapsed) });
  p.captivity = { state: 'freed', story: p.captivity!.story, strain: 0 };
  c.events.push(`${p.name} is free.`);
  if (conscious(p)) moveCrewById(c, id, 'player', sickBayRoom(c.player));
  return { ok: true };
}

// ---- unrest ------------------------------------------------------------------------
/** How much a free hand minds that people are held aboard, and what is behind it. Nobody aboard thinks well of it. `near`: it is their own story, or a friend's. */
export function minding(p: Pirate, crew: readonly Pirate[], memory?: CrewMemory): { deep: boolean; text: string; near?: true } | null {
  if (isBound(p) || !crew.some(isHeld)) return null;
  const met = memory?.crew.find(r => r.id === p.id)?.memories.filter(m => m.kind === 'old-shipmates') ?? [], mate = crew.find(q => isHeld(q) && met.some(m => m.with === q.id));
  if (p.captivity) return { deep: true, near: true, text: 'knows what it is to be held' };
  if (mate) return { deep: true, near: true, text: `sailed with ${mate.name} and wants them free` };
  if (p.trait === 'Mender') return { deep: true, text: 'has seen what it does to people' };
  if (p.trait === 'Witch-touched') return { deep: true, text: 'hears them at night' };
  return { deep: false, text: 'did not sign on for this' };
}
export interface UnrestCause { id: string; name: string; weight: number; text: string }
export type UnrestLevel = 'none' | 'low' | 'rising' | 'high';
export interface Unrest { score: number; level: UnrestLevel; causes: UnrestCause[] }
export const UNREST = { share: .5, more: .25, stopped: 15, deep: 6, some: 2, rising: 30, high: 60 } as const;
/**
 * How near those held are to doing something together, 0 to 100, with every cause named and heaviest first. It is 0 while
 * nobody is held. It only warns: what comes of it is in `revolt.ts`. A battle has no crew memory and passes what it was told, `minds`.
 */
export function unrest(crew: readonly Pirate[], memory?: CrewMemory, minds?: readonly Mind[]): Unrest {
  const held = crew.filter(isHeld).map(p => ({ p, sum: grievance(p.captivity!.story) })).sort((a, b) => b.sum - a.sum), causes: UnrestCause[] = [];
  held.forEach(({ p, sum }, i) => {
    const { refusing, story } = p.captivity!, [first] = grievancesOf(story);
    causes.push({ id: p.id, name: p.name, weight: Math.round(sum * (i ? UNREST.more : UNREST.share)) + (refusing ? UNREST.stopped : 0), text: refusing ? `has stopped work: ${REASON[refusing]}` : first.text });
  });
  for (const p of crew) { const m = held.length && !isBound(p) && minds?.find(m => m.id === p.id) || minding(p, crew, memory); if (m) causes.push({ id: p.id, name: p.name, weight: m.deep ? UNREST.deep : UNREST.some, text: m.text }); }
  const score = Math.min(100, causes.reduce((sum, x) => sum + x.weight, 0));
  return { score, level: !held.length ? 'none' : score >= UNREST.high ? 'high' : score >= UNREST.rising ? 'rising' : 'low', causes: causes.sort((a, b) => b.weight - a.weight) };
}
export interface CaptiveEvent extends Deed { id: string; name: string }
/** What the captain is told as it happens, or null for what they did themselves. */
export const eventText = ({ kind, name, why }: Pick<CaptiveEvent, 'kind' | 'name' | 'why'>): string | null =>
  kind === 'warned' ? `${name} will not go on much longer: ${REASON[why!]}.` : kind === 'refused' ? `${name} stops work: ${REASON[why!]}.` : null;
/** Every deed of everybody aboard who is or was held, in the order it happened. `leg` keeps to one leg. */
export const captiveEvents = (crew: readonly Pirate[], leg?: number): CaptiveEvent[] => crew.flatMap(({ id, name, captivity }) =>
  (captivity?.story ?? []).filter(d => leg === undefined || d.leg === leg).map(d => ({ ...d, id, name }))).sort((a, b) => a.leg - b.leg || (a.at ?? -1) - (b.at ?? -1));

// ---- saves -------------------------------------------------------------------------
/** At most every deed once on each of the six legs. */
export const STORY_LIMIT = DEEDS.length * 6;
export function readStory(value: unknown, legs: number): Deed[] | null {
  if (!Array.isArray(value) || !value.length || value.length > STORY_LIMIT) return null;
  const story: Deed[] = [], count = (n: unknown, min: number, max: number) => Number.isInteger(n) && (n as number) >= min && (n as number) <= max;
  for (const v of value) {
    if (!v || typeof v !== 'object' || Object.keys(v).some(k => !['kind', 'leg', 'at', 'why'].includes(k))) return null;
    const { kind, leg, at, why } = v as Deed;
    if (!DEEDS.includes(kind) || !count(leg, 1, legs) || (at !== undefined && !count(at, 0, 1e6))) return null;
    if ((kind === 'warned' || kind === 'refused') ? !WHYS.includes(why!) : why !== undefined) return null;
    story.push({ kind, leg, ...(at === undefined ? {} : { at }), ...(why === undefined ? {} : { why }) });
  }
  return stateOf(story) ? story : null;
}
/** The strict reader for one person in a battle. Null when it could not be so. */
export function readCaptivity(value: unknown): Captivity | null {
  if (!value || typeof value !== 'object' || Object.keys(value).some(k => !['state', 'story', 'strain', 'refusing'].includes(k))) return null;
  const v = value as Captivity, story = readStory(v.story, 6), state = story && stateOf(story);
  if (!story || !state || state === 'left' || state !== v.state) return null;
  if (typeof v.strain !== 'number' || !(v.strain >= 0 && v.strain <= 1e4) || (state !== 'held' && v.strain !== 0)) return null;
  // Whoever has stopped said so on this leg, for this reason.
  if (v.refusing !== undefined && (state !== 'held' || !story.some(d => d.kind === 'refused' && d.leg === story.at(-1)!.leg && d.why === v.refusing))) return null;
  return { state, story, strain: v.strain, ...(v.refusing === undefined ? {} : { refusing: v.refusing }) };
}
/** Whether anybody else is in the room with somebody held: a boarder there means keeping out of the way. */
export const cornered = (c: Combat, p: Pirate) => occupants(c, p.shipId, p.room).some(q => conscious(q) && q.faction !== p.faction);
