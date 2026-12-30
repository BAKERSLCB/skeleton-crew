/**
 * The last shipwright (#26): one job at the final approach, so gold earned after Lantern Cay can still help.
 * It is not a stop. It costs no jump and moves no fog, and `run.refit` records the one job for good.
 */
import { nodeAt } from './chart';
import type { CommandResult, RunState } from './contracts';
import { hullText } from './text';

export type RefitId = 'mend' | 'planks';
export const REFIT = { price: 30, mend: 40, planks: 20, depth: 5 } as const;
export const REFITS: Readonly<Record<RefitId, { title: string; done: string; /** For the end of the voyage. */ gain: string }>> = {
  mend: { title: 'Mend the hull', done: 'mended the hull', gain: 'Hull mended by the last shipwright' },
  planks: { title: 'Double the planking', done: 'doubled the planking', gain: 'Planking doubled by the last shipwright' },
};
export type RefitQuote = { ok: false; reason: string } | { ok: true; hull: number; maxHull: number; price: number; left: number; effect: string };

/** True once the last story is answered and only the Pale Sovereign lies ahead. Voyages saved before #26 have no shipwright. */
export function atApproach(run: RunState): boolean {
  return !!run.chart.edition && nodeAt(run.chart, run.currentNode)?.depth === REFIT.depth && run.clearedNodeIds.includes(run.currentNode)
    && run.screen === 'map' && !run.activeVisit && !run.terminalOutcome && !run.pendingTransition;
}
export function quoteRefit(run: RunState, id: RefitId): RefitQuote {
  if (!atApproach(run) || !Object.hasOwn(REFITS, id)) return { ok: false, reason: 'No shipwright here' };
  if (run.mutiny.pending) return { ok: false, reason: 'Answer the crew first' };
  if (run.refit) return { ok: false, reason: 'The job is done' };
  const { hull, maxHull: max } = run.player, maxHull = max + (id === 'planks' ? REFIT.planks : 0);
  const after = Math.min(maxHull, hull + REFIT[id]);
  if (after <= hull) return { ok: false, reason: 'Hull full' };
  if (run.gold < REFIT.price) return { ok: false, reason: `Need ${REFIT.price - run.gold} more gold` };
  return { ok: true, hull: after, maxHull, price: REFIT.price, left: run.gold - REFIT.price, effect: `Hull ${hullText(hull, max)}/${max} → ${hullText(after, maxHull)}/${maxHull}` };
}
export function refit(run: RunState, id: RefitId): CommandResult {
  const quote = quoteRefit(run, id);
  if (!quote.ok) return quote;
  // As at Lantern Cay: the quote is checked again here, and the price, the work and the record land together.
  run.gold = quote.left; run.player.hull = quote.hull; run.player.maxHull = quote.maxHull; run.refit = id;
  run.journal.push(`The last shipwright ${REFITS[id].done} for ${quote.price} gold. ${quote.effect}.`);
  return { ok: true };
}
/** The dialog's text and answers. Every number comes from the quote that `refit` commits. */
export function shipwrightHtml(run: RunState): string {
  const offers = (Object.keys(REFITS) as RefitId[]).map(id => {
    const quote = quoteRefit(run, id);
    return `<button class="choice" data-refit="${id}" ${quote.ok ? '' : 'disabled'}>${quote.ok ? '' : `<span class="choice-reason">${quote.reason}</span>`}<strong>${REFITS[id].title}</strong><small>${quote.ok ? quote.effect : id === 'mend' ? `Up to +${REFIT.mend} hull` : `+${REFIT.planks} hull and +${REFIT.planks} maximum`}<br>−${REFIT.price} gold${quote.ok ? ` · ${quote.left} left` : ''}</small></button>`;
  }).join('');
  return `<div class="encounter-text"><p class="eyebrow">THE FINAL APPROACH</p><h2 id="dialog-title">The last shipwright</h2><p class="story">A shipwright’s barge rides at anchor, out of the Sovereign’s sight. There is time for one job, and the fog waits while it is done. You have ${run.gold} gold. What you keep is counted at the voyage’s end.</p></div><div class="choices" data-count="2">${offers}</div><div class="dialog-actions"><button class="secondary" id="close">Not now →</button></div>`;
}
