/**
 * Spoils of the first Black Fin (#24): one lasting benefit, so the next battle plays differently whether or not
 * the captain calls at Lantern Cay. Rules only, no DOM.
 *
 * The app calls `offerSpoils` after a settled visit, like `checkMutiny`, so one checkpoint holds the win, its
 * gold and the open offer. Harnesses that only play the rules never raise one. A voyage saved before this has no
 * `spoils` at all and is never offered any.
 *
 * Nothing here adds up: a battle's modifiers are worked out from the choice each time one is created.
 */
import { createCombat, seeded, type Combat, type CombatModifiers } from './combat';
import { nodeAt } from './chart';
import type { RunState } from './contracts';
import { deriveModifiers } from './equipment';
import { enemyAt } from './profiles';
import { visitSeed } from './run';

export type SpoilId = 'cutlasses' | 'drowned-hands';
/** `pending` is the visit whose win opened the offer. At most one of the two is ever set. */
export interface Spoils { pending: string | null; taken: SpoilId | null }
export interface Spoil { name: string; use: string; effect: string; note: string; log: string; modifiers: Pick<CombatModifiers, 'boarderMelee' | 'emptyRooms'> }
export const SPOILS: Readonly<Record<SpoilId, Spoil>> = {
  cutlasses: {
    name: 'Black Fin cutlasses', use: 'For boarding', effect: 'Your boarders hit 50% harder aboard an enemy ship.', note: 'One fresh pirate now beats one fresh defender.',
    log: 'Kept the Black Fin cutlasses. Our boarders hit 50% harder aboard an enemy ship.', modifiers: { boarderMelee: 1.5 },
  },
  'drowned-hands': {
    name: 'The drowned hands', use: 'For damage at home', effect: 'Fires and leaks in your empty rooms slowly die down by themselves.', note: 'Her dead crew work where yours are not.',
    log: 'Took on the drowned hands. Fires and leaks in our empty rooms slowly die down by themselves.', modifiers: { emptyRooms: { fire: .03, breach: .03 } },
  },
};
export const SPOIL_IDS = Object.keys(SPOILS) as SpoilId[];
export const isSpoil = (value: unknown): value is SpoilId => SPOIL_IDS.includes(value as SpoilId);

/** The battles won so far. The first is always the one at depth 2. */
const won = (run: Pick<RunState, 'chart' | 'clearedNodeIds'>) => run.clearedNodeIds.filter(id => nodeAt(run.chart, id)?.kind === 'battle');
/** Opens the offer after the first battle won, once in a voyage. Returns its ID while one is open. */
export function offerSpoils(run: RunState): string | null {
  const s = run.spoils;
  if (!s || s.taken || run.terminalOutcome || run.screen !== 'map' || run.activeVisit || run.pendingTransition) return null;
  const wins = won(run);
  if (!s.pending && wins.length === 1 && wins[0] === run.currentNode) s.pending = `${run.seed}:${run.arrival}:${run.currentNode}`;
  return s.pending;
}
/** Takes one benefit and closes the offer. A second tap, another button or a stale offer does nothing. */
export function takeSpoils(run: RunState, offer: string, id: SpoilId): boolean {
  if (!run.spoils?.pending || run.spoils.pending !== offer || !isSpoil(id) || run.screen !== 'map' || run.terminalOutcome) return false;
  run.spoils = { pending: null, taken: id };
  run.journal.push(SPOILS[id].log);
  return true;
}
export const spoilOf = (run: Pick<RunState, 'spoils'>): Spoil | null => run.spoils?.taken ? SPOILS[run.spoils.taken] : null;

/** Weapon, charms and spoils together. The spoils touch neither the weapon, the ward nor the Knot's own number. */
export const voyageModifiers = (run: Pick<RunState, 'equipment' | 'spoils'>): CombatModifiers => ({ ...deriveModifiers(run.equipment), ...spoilOf(run)?.modifiers });
/** The voyage's battle, from a stable seed for each visit: a reload rebuilds the same opening (#21). */
export function openBattle(run: RunState, boss: boolean): Combat {
  const c = createCombat(run.player, enemyAt(nodeAt(run.chart, run.currentNode)!) ?? boss, seeded(run.activeVisit?.battleSeed ?? visitSeed(run.seed, run.activeVisit?.id ?? '')), voyageModifiers(run));
  if (boss && run.bell && !run.bell.spent) c.bell = { by: run.bell.by, name: run.bell.name };
  const spoil = spoilOf(run); if (spoil) c.events.push(`${spoil.name}: ${spoil.effect[0].toLowerCase()}${spoil.effect.slice(1)}`);
  return c;
}
/** What the port should say about a charm beside these spoils, or ''. One short line: only the Knot does similar work. */
export const charmNote = (run: Pick<RunState, 'spoils'>, item: string) => item === 'shipwrights-knot' && run.spoils?.taken === 'drowned-hands'
  ? 'You get both: the drowned hands tend the empty rooms.' : '';
