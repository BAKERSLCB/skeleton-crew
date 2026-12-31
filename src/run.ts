import { clamp, makeShip, type Combat } from './combat';
import { shipFor, type CrewId } from './crews';
import { makeExpandedShip } from './roster';
import { generateChart, nodeAt, reachableFrom, START } from './chart';
import type { FeatureAdapters, RunState } from './contracts';
import { createCrewMemory, createMutinyState, ensureRecords, recordBattle, recordEncounter, recordFogContact, recordLowMorale, remember, type BattleLedger } from './crew-memory';
import { encounterAnswers, hullAfter, moraleAfter } from './encounters';
import { nodeName } from './identity';
import { bearer, bellWon } from './bell';
import { promise, settleOwed } from './owed';
import { ROUGH } from './story-deck';
import { hullText } from './text';
import { wardLog } from './great-ward';
import { curseLog } from './curse';
import { createTale, noteBattle, type Ending } from './recap';
export const FOG = { initialFront: -2, damage: 30, fatalContacts: 2, /** Depths between ship and fog after a first contact. */ escape: 1 } as const;
export const REWARDS = { battle: 35, boss: 65, morale: 8 } as const;
export { encounters } from './encounters';
function baseRun(seed: number, player = makeShip()): RunState {
  return { seed, player, gold: 25, equipment: { weapon: 'roundshot', charms: [] }, chart: generateChart(seed), currentNode: START, activeVisit: null, clearedNodeIds: [START], journal: [], terminalOutcome: null, terminalReason: '', fogFront: FOG.initialFront, fogContacts: 0, screen: 'map', arrival: 0, pendingTransition: false, tutorial: { aim: false, hook: false }, memory: createCrewMemory(), mutiny: createMutinyState(), spoils: { pending: null, taken: null }, tale: createTale() };
}
/** The Old Watch sails unless the captain chose another crew (#34). */
export function createRun(seed: number, crew?: CrewId): RunState {
  const run = baseRun(seed, shipFor(crew)); ensureRecords(run); return run;
}
/** Opt-in playtest only. Hydration restores the recorded roster verbatim. */
export function createExpandedRun(seed: number, count = 4): RunState {
  const run = baseRun(seed, makeExpandedShip(count)); ensureRecords(run); return run;
}
/** Stable per-visit battle seed (FNV-1a of the run seed and visit ID). */
export function visitSeed(seed: number, visitId: string): number {
  let hash = (0x811c9dc5 ^ seed) >>> 0;
  for (const char of visitId) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  return hash >>> 0;
}
export function endRun(run: RunState, outcome: 'win' | 'lose', reason: string, ending: Ending = outcome === 'win' ? 'victory' : 'sunk') {
  run.ending = ending; run.terminalOutcome = outcome; run.terminalReason = reason; run.screen = 'end'; run.pendingTransition = false;
}
export type JumpPreview = { ok: false; reason: string } | { ok: true; nodeId: string; jumpCost: 1 | 2; nextFront: number; separation: number; damage: number; contacts: number; fatal: boolean;
  /** Gold from the wreckage along a treacherous passage, and the hull its rough water costs. */
  salvage: number; rough: number };
export function previewJump(run: RunState, nodeId: string): JumpPreview {
  if (run.spoils?.pending && !run.terminalOutcome) return { ok: false, reason: 'Choose your spoils first.' };
  if (run.mutiny?.pending && !run.terminalOutcome) return { ok: false, reason: 'Answer the crew first: a mutiny is brewing.' };
  if (run.screen !== 'map' || run.terminalOutcome || run.activeVisit || run.pendingTransition || !run.clearedNodeIds.includes(run.currentNode)) return { ok: false, reason: 'Resolve the current visit first.' };
  const edge = run.chart.edges.find(e => e.from === run.currentNode && e.to === nodeId);
  const node = nodeAt(run.chart, nodeId);
  if (!edge || !node || run.clearedNodeIds.includes(nodeId)) return { ok: false, reason: 'No passage from the current position.' };
  const reached = run.fogFront + edge.jumpCost;
  const damage = node.depth <= reached ? FOG.damage : 0;
  const contacts = run.fogContacts + (damage ? 1 : 0);
  const fatal = contacts >= FOG.fatalContacts || run.player.hull - damage <= 0;
  // A ship that survives its first contact slips clear, so a normal passage is always open to it (#20).
  const nextFront = damage && !fatal ? node.depth - FOG.escape : reached;
  const salvage = fatal || edge.jumpCost === 1 ? 0 : edge.salvage ?? 0;
  // The rough water comes after the fog and always leaves a ship that got this far one hull to float on.
  const rough = salvage && Math.max(0, Math.min(ROUGH, run.player.hull - damage - 1));
  return { ok: true, nodeId, jumpCost: edge.jumpCost, nextFront, separation: node.depth - nextFront, damage, contacts, fatal, salvage, rough };
}
export type Outlook = 'here' | 'cleared' | 'safe' | 'danger' | 'fatal' | 'covered' | 'ahead' | 'unreachable';
/** What each place on the chart means from here. The next stops take their word from `previewJump`, so chart and Sail agree. */
export function chartOutlook(run: RunState): Map<string, Outlook> {
  const ahead = reachableFrom(run.chart, run.currentNode);
  return new Map(run.chart.nodes.map(n => {
    if (n.id === run.currentNode) return [n.id, 'here'];
    if (run.clearedNodeIds.includes(n.id)) return [n.id, 'cleared'];
    const p = previewJump(run, n.id);
    if (p.ok) return [n.id, p.fatal ? 'fatal' : p.damage ? 'danger' : 'safe'];
    return [n.id, n.depth <= run.fogFront ? 'covered' : ahead.has(n.id) ? 'ahead' : 'unreachable'];
  }));
}
export function commitJump(run: RunState, nodeId: string) {
  const preview = previewJump(run, nodeId);
  if (!preview.ok) return preview;
  run.pendingTransition = true;
  const visitId = `${run.seed}:${++run.arrival}:${nodeId}`, kind = nodeAt(run.chart, nodeId)!.kind;
  run.activeVisit = { id: visitId, nodeId, ...(kind === 'battle' || kind === 'boss' ? { battleSeed: visitSeed(run.seed, visitId) } : {}) };
  run.currentNode = nodeId; run.fogFront = preview.nextFront; run.fogContacts = preview.contacts;
  run.player.hull = Math.max(0, run.player.hull - preview.damage - preview.rough); run.gold += preview.salvage; run.tale.rough += preview.rough;
  run.journal.push(`Sailed to ${nodeName(nodeAt(run.chart, nodeId)!)}. Fog +${preview.jumpCost}${preview.damage && !preview.fatal ? '' : `, front ${preview.nextFront}`}.${preview.damage ? ` Ghost armada contact: −${preview.damage} hull.${preview.fatal ? '' : ` Slipped clear: front ${preview.nextFront}.`}` : ''}${preview.salvage ? ` Wreckage in rough water: +${preview.salvage} gold${preview.rough ? `, −${hullText(preview.rough, ROUGH)} hull` : ''}.` : ''}`);
  if (preview.damage && !preview.fatal) { recordFogContact(run); run.tale.fogAt = nodeId; }
  if (!preview.fatal) settleOwed(run);
  if (preview.fatal) endRun(run, 'lose', preview.contacts >= FOG.fatalContacts ? 'Overtaken by the ghost armada' : 'The ghost armada sank the Wayward', preview.contacts >= FOG.fatalContacts ? 'caught' : 'fog');
  else { const kind = nodeAt(run.chart, nodeId)!.kind; run.screen = kind === 'boss' || kind === 'battle' ? 'battle' : kind === 'port' ? 'port' : 'encounter'; }
  run.pendingTransition = false;
  return preview;
}
/** `ledger` (optional) carries what each pirate lived through in the battle, for crew memories. */
export type VisitOutcome = { kind: 'encounter'; choice: number } | { kind: 'battle'; combat: Combat; ledger?: BattleLedger } | { kind: 'port' };
export function completeVisit(run: RunState, visitId: string, outcome: VisitOutcome, features: FeatureAdapters = {}): boolean {
  const visit = run.activeVisit;
  if (!visit || visit.id !== visitId || run.terminalOutcome || run.pendingTransition) return false;
  const node = nodeAt(run.chart, visit.nodeId)!;
  let sunkBy = 'The Wayward sank';
  if (outcome.kind === 'encounter') {
    if (run.screen !== 'encounter' || !node.encounterId) return false;
    // Only an answer on offer counts: a special one whose requirement is unmet is refused, whatever the caller sends.
    const answer = encounterAnswers(run).find(a => a.index === outcome.choice);
    if (!answer?.affordable) return false;
    const { choice, unlock } = answer;
    run.gold += choice.gold; run.player.hull = hullAfter(run, choice);
    run.player.crew.forEach(p => p.morale = moraleAfter(p, choice.morale)); run.journal.push(answer.log);
    for (const p of unlock?.helpers ?? []) p.health -= choice.toll ?? 0;
    recordEncounter(run, choice); promise(run, outcome.choice);
    sunkBy = choice.fatal ?? sunkBy;
  } else if (outcome.kind === 'battle') {
    const combat = outcome.combat;
    if (run.screen !== 'battle' || !['battle', 'boss'].includes(node.kind) || combat.player !== run.player || !combat.result || combat.ghost !== (node.kind === 'boss')) return false;
    // A voyage battle ends in a win or a loss. Getting away (#73) must never pay out as a win.
    if (combat.result === 'escaped') return false;
    // The recap needs the battle as it ended: the rescue and the recovery below hide a close call.
    noteBattle(run, combat, outcome.ledger);
    if (combat.curse?.end === 'bell' && run.bell) run.bell = { ...run.bell, spent: true };
    const curse = curseLog(combat); if (curse) run.journal.push(curse);
    if (combat.result === 'lose' || run.player.hull <= 0) { endRun(run, 'lose', `The Wayward sank to ${nodeName(node)}`); run.journal.push(run.terminalReason); return true; }
    // B's rescue/cleanup must happen before the canonical award and recovery.
    run.pendingTransition = true;
    features.boarding?.finalizeBoarding(combat);
    // Memories read the battle's end state before the victory recovery heals everyone.
    recordBattle(run, combat, outcome.ledger);
    const bell = bellWon(combat), lost = bearer(combat);
    if (bell) { run.bell = { ...bell, from: node.id }; remember(run, bell.by, 'bell'); }
    const reward = node.kind === 'boss' ? REWARDS.boss : REWARDS.battle, ward = wardLog(combat);
    run.gold += reward; run.player.crew.forEach(p => { p.health = 100; p.morale = clamp(p.morale + REWARDS.morale, 0, 100); });
    run.journal.push(`Sank ${nodeName(node)}. Plundered ${reward} gold.${bell ? ` ${bell.name} had brought her bell home.` : lost ? ` ${lost.name} was not home yet with her bell, and the bell sank with the rig.` : ''}${combat.strip?.taken ? ` Her boarders had stripped ${combat.strip.taken} hull from our Cargo hold.` : ''}${ward ? ` ${ward}` : ''}${features.boarding ? ' Rescued all owned crew to Cargo hold.' : ''}`);
  } else if (run.screen !== 'port' || node.kind !== 'port') return false;
  run.pendingTransition = false;
  recordLowMorale(run);
  run.clearedNodeIds.push(node.id); run.activeVisit = null; run.screen = 'map';
  if (run.player.hull <= 0) endRun(run, 'lose', sunkBy, 'choice');
  else if (node.kind === 'boss') endRun(run, 'win', 'The Pale Sovereign is gone. Dawn belongs to your crew.');
  return true;
}
export function initializePort(run: RunState, features: FeatureAdapters): boolean {
  if (run.screen !== 'port' || !run.activeVisit || !features.port) return false;
  if (run.activeVisit.stock === undefined) run.activeVisit.stock = features.port.createPortStock(run.seed, run.currentNode, run.player.expanded);
  return true;
}
