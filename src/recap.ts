/**
 * What a finished voyage tells its captain (#33). Rules only, no DOM.
 *
 * `noteBattle` writes down how each battle really ended, before a win is settled: the rescue brings everyone home
 * and the recovery heals them, so afterwards a close call looks like an easy one. These facts travel in the save.
 * `recapOf` turns them, the route and the way it ended into a few short texts. It claims only what is recorded: a
 * voyage begun before there was a record may have less to tell.
 */
import { ownsWeapon } from './arsenal';
import { ROOM_NAMES, type Combat } from './combat';
import { nodeAt, START, type ChartNode } from './chart';
import type { RunState } from './contracts';
import type { BattleLedger } from './crew-memory';
import { CHARMS, WEAPONS, type CharmId } from './equipment';
import { nodeName } from './identity';
import { dealOf, type Owed } from './owed';
import { FOG } from './run';
import { REFITS } from './shipwright';
import { SPOILS } from './spoils';
import { hullText, upper } from './text';

/** `fog`: a first contact emptied the hull. `caught`: the second contact. */
export type Ending = 'victory' | 'sunk' | 'choice' | 'fog' | 'caught';
export const ENDINGS: Readonly<Record<Ending, string>> = { victory: 'The curse breaks', sunk: 'Sunk in battle', choice: 'A price too high', fog: 'Lost to the fog', caught: 'Overtaken by the fog' };
export interface BattleFacts {
  nodeId: string; won: boolean; seconds: number;
  /** Both ships sank. */
  together?: true;
  /** Hull the salvage rig's boarders had out of Cargo hold (#27), in a battle that was lost: no save ever holds one. */
  stripped?: number;
  /** The Pale Sovereign's curse (#29): the hull it took, or who broke it with a bell or aboard her, and the hull a bell saved. Never in a save either. */
  cursed?: number; broke?: { name: string; saved?: number };
  /** The Wayward's hull going in, if known, and at the end. */
  before?: number; after: number;
  /** On their feet when it ended, of everyone aboard. */
  standing: number; crew: number;
  /** Names, since a pirate may desert before the voyage ends. */
  boarded: string[]; held: { name: string; room: number }[]; downed: string[];
  /** Those of the downed who lay aboard the enemy: the only ones a win carries home. */
  carried: string[];
  /** The worst hurt of those still standing, if below half health. */
  weakest: { name: string; health: number } | null;
}
export interface Tale {
  /** When the voyage began; with the seed, its identity. 0 if unknown. */
  begun: number;
  /** Where the fog caught the ship and she slipped clear. */
  fogAt: string | null;
  battles: BattleFacts[];
  /** Promises that came true (#23), and the hull rough water has cost. */
  kept: Owed[]; rough: number;
}
export const createTale = (): Tale => ({ begun: 0, fogAt: null, battles: [], kept: [], rough: 0 });
const HURT = 50;

/** Call once for a finished battle, before cleanup, reward and recovery. */
export function noteBattle(run: RunState, c: Combat, ledger?: BattleLedger) {
  const crew = c.player.crew, up = crew.filter(p => p.health > 0), names = (ids: Iterable<string>) => [...ids].flatMap(id => crew.find(p => p.id === id)?.name ?? []);
  const down = crew.filter(p => p.health <= 0), weakest = [...up].sort((a, b) => a.health - b.health)[0];
  run.tale.battles.push({
    nodeId: run.currentNode, won: c.result === 'win', seconds: Math.round(c.elapsed), ...(c.result === 'lose' && c.enemy.hull <= 0 ? { together: true } : {}), ...(c.result === 'lose' && c.strip?.taken ? { stripped: c.strip.taken } : {}),
    ...(c.curse?.end === 'fell' && c.curse.hull ? { cursed: c.curse.hull } : c.curse?.end === 'bell' || c.curse?.end === 'seized' ? { broke: { name: c.curse.by![0], ...(c.curse.end === 'bell' ? { saved: c.curse.hull! } : {}) } } : {}),
    ...(ledger ? { before: ledger.startHull } : {}), after: c.player.hull, standing: up.length, crew: crew.length,
    boarded: names(ledger?.boarded ?? []), held: [...ledger?.held ?? []].flatMap(([id, room]) => names([id]).map(name => ({ name, room }))),
    downed: down.map(p => p.name), carried: down.filter(p => c.result === 'win' && ledger?.away.has(p.id)).map(p => p.name), weakest: weakest && weakest.health < HURT ? { name: weakest.name, health: Math.ceil(weakest.health) } : null,
  });
}

export interface Recap {
  /** Seed and start: one per voyage, so a voyage is recorded once however often it ends. */
  id: string; begun: number; ending: Ending; place: string; depth: number;
  reason: string; why: string; highlight: string | null;
  route: string[]; gains: string[];
  gold: number; hull: number; maxHull: number; standing: number; crew: number;
}
export const voyageId = (seed: number, begun = 0) => `${seed}:${begun}`;
/** `m:ss` */
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const list = (names: string[]) => names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} others` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? '';
/** A place or ship inside a sentence. */
const called = (n: ChartNode) => nodeName(n).replace(/^The /, 'the ');

/** The passages sailed, in order. */
const sailed = (run: RunState) => { const route = [...run.clearedNodeIds, ...run.clearedNodeIds.includes(run.currentNode) ? [] : [run.currentNode]]; return route.slice(1).flatMap((to, i) => run.chart.edges.find(e => e.from === route[i] && e.to === to) ?? []); };
const keptDeals = (run: RunState) => run.tale.kept.flatMap(o => dealOf(run.chart, o) || []);

/** One true thing worth remembering: who broke the Pale Sovereign's curse, then who stole the bell, then a boarding, then a close call, then a promise that came true. */
function highlightOf(run: RunState, whole: boolean): string | null {
  const battles = [...run.tale.battles].reverse(), at = run.bell && nodeAt(run.chart, run.bell.from), enemy = (b: BattleFacts) => called(nodeAt(run.chart, b.nodeId)!);
  // What the bell did says more than how it was won, and names the same pirate.
  const broken = battles.find(b => b.broke), broke = broken?.broke;
  if (broke) return broke.saved === undefined ? `${broke.name} boarded ${enemy(broken!)} and broke her curse.` : `The bell ${broke.name} recovered broke the curse of ${enemy(broken!)} and saved ${hullText(broke.saved, run.player.maxHull)} hull.`;
  if (at) return `${run.bell!.name} took the bell of ${called(at)} and brought it home.`;
  const tell: ((b: BattleFacts) => string | false | null | undefined)[] = [
    b => { const h = b.held[0]; return h && `${h.name} boarded ${enemy(b)} and captured her ${ROOM_NAMES[h.room]}.`; },
    b => { const name = b.boarded[0]; return name && `${name} boarded ${enemy(b)}${b.won && b.carried.includes(name) ? ' and had to be carried home' : ''}.`; },
    b => b.won && b.downed.length > 0 && `${list(b.downed)} went down fighting ${enemy(b)}.`,
    b => b.won && b.weakest && `${b.weakest.name} came through the fight with ${enemy(b)} on ${b.weakest.health} health.`,
  ];
  for (const words of tell) for (const b of battles) { const text = words(b); if (text) return text; }
  const kept = keptDeals(run).at(-1); if (kept) return kept.log;
  return whole && battles.length && battles.every(b => !b.downed.length) ? 'Nobody went down in any battle.' : null;
}
/** What brought it to this, from the voyage's own numbers. */
function whyOf(run: RunState, ending: Ending, last: BattleFacts | undefined, whole: boolean): string {
  const lost = whole && run.tale.battles.every(b => b.before !== undefined) ? run.tale.battles.reduce((sum, b) => sum + b.before! - b.after, 0) : 0;
  const costs = ([['battles', lost], ['the fog', run.tale.fogAt ? FOG.damage : 0], ['rough water', run.tale.rough]] as const).filter(([, hull]) => hull >= 1).map(([who, hull], i) => `${who} ${i ? '' : 'had cost her '}${Math.round(hull)}${i ? '' : ' hull'}`);
  const before = costs.length ? ` ${upper(list(costs))} by then.` : '';
  if (ending === 'victory' || ending === 'sunk') {
    if (!last) return '';
    const enemy = called(nodeAt(run.chart, last.nodeId)!);
    if (ending === 'sunk') return `${last.before === undefined ? 'She' : `She went in with ${hullText(last.before, run.player.maxHull)} of ${run.player.maxHull} hull and`} held out for ${clock(last.seconds)}.${last.stripped ? ` Boarders had stripped ${hullText(last.stripped, run.player.maxHull)} hull from her Cargo hold.` : ''}${last.cursed ? ` A curse had cost her ${hullText(last.cursed, run.player.maxHull)} hull.` : ''}${last.together ? ` ${upper(enemy)} went down with her.` : ''}`;
    const { carried } = last, stood = last.standing ? `${last.standing} of ${last.crew} ${last.standing > 1 ? 'were' : 'was'}` : 'Nobody was';
    return `${last.boarded.length ? 'Guns and boarders' : 'The guns alone'} sank ${enemy} in ${clock(last.seconds)}.${last.standing < last.crew ? ` ${stood} still standing${carried.length ? `; ${list(carried)} ${carried.length > 1 ? 'were' : 'was'} carried home` : ''}.` : ''}`;
  }
  if (ending === 'choice') return `It cost all the hull the Wayward had left.${before}`;
  if (ending === 'fog') return `The fog’s touch costs 30 hull, and the Wayward had no more than that.${before}`;
  const rough = sailed(run).filter(e => e.jumpCost === 2).length;
  const at = run.tale.fogAt && nodeAt(run.chart, run.tale.fogAt), here = called(nodeAt(run.chart, run.currentNode)!);
  return `${at ? `The fog caught her at ${called(at)} and again at ${here}.` : `The fog had caught her once before ${here}.`}${rough ? ` ${rough} treacherous passage${rough > 1 ? 's' : ''} let it gain a depth${rough > 1 ? ' each' : ''}.` : ''}`;
}
/** The finished voyage in a few lines, or null while it is still under way. */
export function recapOf(run: RunState): Recap | null {
  if (!run.terminalOutcome || !run.ending) return null;
  const { ending } = run, here = nodeAt(run.chart, run.currentNode)!, { battles } = run.tale;
  const fought = run.clearedNodeIds.filter(id => ['battle', 'boss'].includes(nodeAt(run.chart, id)!.kind)).length + Number(ending === 'sunk');
  const last = ending === 'victory' || ending === 'sunk' ? battles.find(b => b.nodeId === run.currentNode) : undefined, whole = battles.length === fought;
  const recruits = run.player.crew.filter(p => p.id.startsWith('recruit')).map(p => p.name);
  // A passage the fog made fatal paid nothing.
  const wrecks = sailed(run).filter(e => e.salvage && !(e.to === run.currentNode && (ending === 'fog' || ending === 'caught')));
  const route = [...run.clearedNodeIds.filter(id => id !== START && id !== run.currentNode), run.currentNode];
  return {
    id: voyageId(run.seed, run.tale.begun), begun: run.tale.begun, ending, place: nodeName(here), depth: here.depth,
    reason: run.terminalReason, why: whyOf(run, ending, last, whole), highlight: highlightOf(run, whole),
    route: route.map(id => nodeName(nodeAt(run.chart, id)!, true)),
    gains: [...(run.spoils?.taken ? [SPOILS[run.spoils.taken].name] : []), ...(run.bell ? ['The salvage rig’s bell'] : []), ...(ownsWeapon(run.equipment, 'chainshot') ? [WEAPONS.chainshot.name] : []),
      ...run.equipment.charms.flatMap(id => CHARMS[id as CharmId]?.name ?? []), ...(recruits.length ? [`${list(recruits)} joined`] : []),
      ...(wrecks.length ? [`${wrecks.reduce((sum, e) => sum + e.salvage!, 0)} gold from ${wrecks.length > 1 ? `${wrecks.length} wrecks` : 'a wreck'}`] : []), ...keptDeals(run).flatMap(d => d.gain ?? []), ...(run.refit ? [REFITS[run.refit].gain] : [])].slice(0, RECAP.gains),
    gold: run.gold, hull: run.player.hull, maxHull: run.player.maxHull,
    // The recovery after a win has already healed everyone, so the count comes from before it.
    standing: last?.standing ?? run.player.crew.filter(p => p.health > 0).length, crew: last?.crew ?? run.player.crew.length,
  };
}

// ---- untrusted text: the voyage's own save and the history -------------------------------
export const RECAP = { text: 300, name: 24, route: 6, gains: 12, crew: 24, seconds: 1e6, number: 1e6, time: 8.64e15 } as const;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const isInt = (v: unknown, min: number, max: number): v is number => isNum(v, min, max) && Number.isInteger(v);
const isText = (v: unknown, max: number, min = 1): v is string => typeof v === 'string' && v.length >= min && v.length <= max;
const isTexts = (v: unknown, count: number, max: number): v is string[] => Array.isArray(v) && v.length <= count && v.every(x => isText(x, max));

/** A clean copy of a saved tale, or null. `won` are the battles this voyage has won. `readKept` checks its kept promises. Saves from before #23 name neither these nor rough water. */
export function readTale(value: unknown, won: string[], places: ReadonlySet<string>, readKept: (value: unknown) => Owed[] | null): Tale | null {
  if (!isObject(value) || !isInt(value.begun, 0, RECAP.time) || !(value.fogAt === null || (typeof value.fogAt === 'string' && places.has(value.fogAt))) || !Array.isArray(value.battles) || value.battles.length > won.length) return null;
  const battles: BattleFacts[] = [];
  for (const b of value.battles) {
    // A lost battle ends the voyage, so none is ever saved.
    if (!isObject(b) || typeof b.nodeId !== 'string' || !won.includes(b.nodeId) || battles.some(x => x.nodeId === b.nodeId) || b.won !== true || !isInt(b.seconds, 0, RECAP.seconds)
      || !(b.before === undefined || isNum(b.before, 0, RECAP.number)) || !isNum(b.after, 0, RECAP.number) || !isInt(b.crew, 1, RECAP.crew) || !isInt(b.standing, 0, b.crew)
      || !isTexts(b.boarded, RECAP.crew, RECAP.name) || !isTexts(b.downed, RECAP.crew, RECAP.name) || !isTexts(b.carried, RECAP.crew, RECAP.name) || !b.carried.every(name => (b.downed as string[]).includes(name))
      || !Array.isArray(b.held) || b.held.length > RECAP.crew || !b.held.every(h => isObject(h) && isText(h.name, RECAP.name) && isInt(h.room, 0, 5))
      || !(b.weakest === null || (isObject(b.weakest) && isText(b.weakest.name, RECAP.name) && isInt(b.weakest.health, 1, 100)))) return null;
    battles.push({
      nodeId: b.nodeId, won: true, seconds: b.seconds, ...(b.before === undefined ? {} : { before: b.before }), after: b.after, standing: b.standing, crew: b.crew, boarded: [...b.boarded],
      held: b.held.map(h => ({ name: h.name, room: h.room })), downed: [...b.downed], carried: [...b.carried], weakest: b.weakest && { name: b.weakest.name as string, health: b.weakest.health as number },
    });
  }
  const kept = readKept(value.kept ?? []), rough = value.rough ?? 0;
  if (!kept || !isNum(rough, 0, RECAP.number)) return null;
  return { begun: value.begun, fogAt: value.fogAt, battles, kept, rough };
}
/** A clean copy of one remembered voyage, or null. */
export function readRecap(v: unknown): Recap | null {
  if (!isObject(v) || !isInt(v.begun, 0, RECAP.time) || !isText(v.id, 40) || !/^\d+:\d+$/.test(v.id) || !v.id.endsWith(`:${v.begun}`)
    || typeof v.ending !== 'string' || !Object.hasOwn(ENDINGS, v.ending) || !isText(v.place, RECAP.text) || !isInt(v.depth, 1, 6)
    || !isText(v.reason, RECAP.text) || !isText(v.why, RECAP.text, 0) || !(v.highlight === null || isText(v.highlight, RECAP.text))
    || !isTexts(v.route, RECAP.route, RECAP.text) || !isTexts(v.gains, RECAP.gains, RECAP.text)
    || !isInt(v.gold, 0, RECAP.number) || !isNum(v.maxHull, 1, RECAP.number) || !isNum(v.hull, 0, v.maxHull) || !isInt(v.crew, 1, RECAP.crew) || !isInt(v.standing, 0, v.crew)) return null;
  return { id: v.id, begun: v.begun, ending: v.ending as Ending, place: v.place, depth: v.depth, reason: v.reason, why: v.why, highlight: v.highlight, route: [...v.route], gains: [...v.gains], gold: v.gold, hull: v.hull, maxHull: v.maxHull, standing: v.standing, crew: v.crew };
}
