/**
 * Promises (#23): some choices settle two stops later. A promise is kept as the place it was made and the choice
 * taken there, so what it is worth always comes from the catalogue. It is settled once, on arriving.
 */
import { encounters } from './catalog';
import { nodeAt, type Chart } from './chart';
import { clamp } from './combat';
import type { RunState } from './contracts';
import { recordEncounter } from './crew-memory';
import { dealText, hullAfter, loyaltyText, moraleAfter } from './encounters';

export interface Owed { node: string; choice: number }
export const LATER_STOPS = 2;
const dueDepth = (chart: Chart, o: Owed) => nodeAt(chart, o.node)!.depth + LATER_STOPS;
export const dealOf = (chart: Chart, o: Owed) => { const id = nodeAt(chart, o.node)?.encounterId; return id && encounters[id].choices[o.choice]?.later; };

/** Remembers what the choice just made at this stop has promised, if anything. */
export function promise(run: RunState, choice: number) {
  const owed = { node: run.currentNode, choice };
  if (dealOf(run.chart, owed)) run.owed = [...run.owed ?? [], owed];
}
/** What comes true on arriving at `depth`, worded for the ship as it will be after `damage` from the fog. */
export function dueAt(run: RunState, depth: number, damage = 0) {
  const arriving = { player: { ...run.player, hull: clamp(run.player.hull - damage, 0, run.player.maxHull) } };
  return (run.owed ?? []).filter(o => dueDepth(run.chart, o) === depth).map(o => {
    const later = dealOf(run.chart, o)!;
    return { owed: o, later, effect: [...dealText(arriving, later), ...loyaltyText(later)].join(' · ') };
  });
}
/** Settles what is due at the stop just reached. */
export function settleOwed(run: RunState) {
  const depth = nodeAt(run.chart, run.currentNode)!.depth;
  for (const { owed, later, effect } of dueAt(run, depth)) {
    run.gold += later.gold; run.player.hull = hullAfter(run, later);
    for (const p of run.player.crew) p.morale = moraleAfter(p, later.morale);
    recordEncounter(run, later);
    run.journal.push(`${later.log} (${effect})`); run.tale.kept.push(owed);
  }
  const left = run.owed?.filter(o => dueDepth(run.chart, o) > depth);
  if (left?.length) run.owed = left; else delete run.owed;
}
/** Promises read back from a save: each made at a place this voyage has answered, and not yet due, or all `kept`. Null if any is not. */
export function readOwed(value: unknown, chart: Chart, cleared: readonly string[], depth: number, kept = false): Owed[] | null {
  if (!Array.isArray(value) || (!kept && !value.length) || value.length > (kept ? cleared.length : LATER_STOPS)) return null;
  const owed = value.map((o): Owed => ({ node: String(o?.node), choice: Number(o?.choice) }));
  const sound = owed.every(o => cleared.includes(o.node) && dealOf(chart, o) && dueDepth(chart, o) > depth !== kept);
  return sound && new Set(owed.map(o => o.node)).size === owed.length ? owed : null;
}
