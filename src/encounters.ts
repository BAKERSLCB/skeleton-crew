/**
 * The rules for answering a story (#48). The stories themselves are in `catalog.ts`.
 *
 * The captain sees the two ordinary choices and at most one special answer, third, and never one they do not
 * qualify for. `encounterAnswers` is the only place that decides what is on offer. The dialog renders it and
 * `completeVisit` accepts nothing outside it. It is pure and reads only checkpointed state, so a reload shows
 * the same answers.
 */
import { clamp, moraleRate, type Pirate, type Trait } from './combat';
import { encounters, type Choice, type Deal, type EncounterId } from './catalog';
import { nodeAt } from './chart';
import type { RunState } from './contracts';
import { encounterMemory, LOYALTY_DELTA, tiesOf } from './crew-memory';
import { ownsWeapon } from './arsenal';
import { CHARMS, WEAPONS } from './equipment';
import { hullGainText } from './text';
export { encounters, type Choice, type Requirement } from './catalog';

/** What satisfies a special answer: the pirates who help (none for equipment) and how to say so. */
export interface Unlock { helpers: Pirate[]; who: string; reason: string }
const TRAIT_ICON: Record<Exclude<Trait, 'None'>, string> = { Gunner: '✹', Mender: '✚', 'Witch-touched': '◇', Cutthroat: '†' };
type CrewState = Pick<RunState, 'player' | 'memory' | 'equipment'>;

/** Checks a choice's requirement against the ship as it is now. Null when unmet (or when there is none to meet). */
export function unlockFor(run: CrewState, choice: Pick<Choice, 'requires' | 'toll'>): Unlock | null {
  const need = choice.requires; if (!need) return null;
  if (need.kind === 'item') {
    if (!ownsWeapon(run.equipment, need.item) && !run.equipment.charms.includes(need.item)) return null;
    const who = { ...WEAPONS, ...CHARMS }[need.item].name;
    return { helpers: [], who, reason: `⚒ ${who} aboard` };
  }
  const fit = run.player.crew.filter(p => p.health > (choice.toll ?? 0));
  if (need.kind === 'trait') {
    const p = fit.find(x => x.trait === need.trait);
    return p ? { helpers: [p], who: p.name, reason: `${TRAIT_ICON[need.trait]} ${p.name} can help` } : null;
  }
  // Old memories fade one pirate at a time, so one side remembering the bond is enough, unless the other now holds a grudge.
  const tie = (a: Pirate, b: Pirate) => tiesOf(run, a.id).find(t => t.with === b.id)?.kind;
  for (const [i, a] of fit.entries()) for (const b of fit.slice(i + 1)) {
    const ties = [tie(a, b), tie(b, a)];
    if (!ties.includes('bond') || ties.includes('grudge')) continue;
    const who = `${a.name} and ${b.name}`;
    return { helpers: [a, b], who, reason: `∞ ${who}, bonded` };
  }
  return null;
}

export interface Answer { index: number; choice: Choice; unlock: Unlock | null; title: string; effect: string; log: string; affordable: boolean;
  /** Gold still missing; 0 when affordable. */
  short: number }
/** The answers this captain has at the encounter they are facing: the two ordinary ones, then at most one special. */
export function encounterAnswers(run: RunState): Answer[] {
  const id = run.activeVisit && nodeAt(run.chart, run.activeVisit.nodeId)?.encounterId;
  if (!id) return [];
  const all = encounters[id].choices.map((choice, index) => describe(run, choice, index, unlockFor(run, choice)));
  const ordinary = all.filter(a => !a.choice.requires), special = all.filter(a => a.unlock);
  // Something earned on this voyage beats a trait. Equals take turns, so the same waters offer something new next time.
  const earned = special.filter(a => a.choice.requires!.kind !== 'trait'), pool = earned.length ? earned : special;
  return pool.length ? [...ordinary, pool[(run.seed + Math.floor(run.arrival / 2)) % pool.length]] : ordinary;
}
function describe(run: RunState, choice: Choice, index: number, unlock: Unlock | null): Answer {
  const fill = (text: string) => text.replace(/\{who\}/g, () => unlock?.who ?? '');
  const effect = effectText(run, choice, unlock);
  return { index, choice, unlock, title: fill(choice.title), log: `${fill(choice.log)} (${effect})`, effect, affordable: run.gold + choice.gold >= 0, short: Math.max(0, -(run.gold + choice.gold)) };
}
/** The hull after a choice, within the ship's limits. */
export const hullAfter = (run: Pick<RunState, 'player'>, choice: Pick<Choice, 'hull'>) => clamp(run.player.hull + choice.hull, 0, run.player.maxHull);
const signed = (n: number) => `${n < 0 ? '−' : '+'}${Math.abs(n)}`;
/** Below this, `moraleRate` slows work, walking and healing. */
const SLOW_MORALE = 35;
/** The morale after a choice, within a pirate's limits. */
export const moraleAfter = (p: Pick<Pirate, 'morale'>, change: number) => clamp(p.morale + change, 0, 100);
/** What the crew really gains or loses, and who starts or stops working slowly because of it. */
function moraleText(crew: Pirate[], change: number): string[] {
  // Whole numbers, as every screen shows morale.
  const changes = crew.map(p => Math.round(moraleAfter(p, change)) - Math.round(p.morale)).sort((a, b) => Math.abs(a) - Math.abs(b));
  const least = changes[0] ?? 0, most = changes.at(-1) ?? 0, cut = Math.abs(least) < Math.abs(change);
  const parts = [!most ? `morale already ${change > 0 ? 'full' : '0'}`
    : `${least === most ? signed(most) : least ? `${signed(least)} to ${signed(most)}` : `up to ${signed(most)}`} morale${cut && least === most ? ` (then ${change > 0 ? 'full' : '0'})` : ''}`];
  const crossed = crew.filter(p => moraleRate(p) !== moraleRate({ ...p, morale: moraleAfter(p, change) }));
  if (crossed.length) {
    const one = crossed.length === 1, who = one ? crossed[0].name : crossed.length === crew.length ? 'all crew' : `${crossed.length} crew`;
    parts.push(change < 0 ? `${who} below ${SLOW_MORALE}: slower work` : `${who} back to ${SLOW_MORALE}: full speed`);
  }
  return parts;
}
/** What a deal does to this ship and crew: `dealText` for the numbers, `loyaltyText` for how they will remember it. */
export function dealText(run: Pick<RunState, 'player'>, choice: Deal): string[] {
  const parts: string[] = [], after = hullAfter(run, choice);
  if (choice.gold) parts.push(`${signed(choice.gold)} gold`);
  if (choice.hull > 0) {
    const { hull, maxHull } = run.player;
    // Compared with the limit: subtracting hulls again can lose a hair and call an uncapped repair cut short.
    parts.push(after <= hull ? 'hull already full' : `${hullGainText(hull, after, maxHull)}${hull + choice.hull > maxHull ? ' (then full)' : ''}`);
  } else if (choice.hull < 0) parts.push(`${signed(choice.hull)} hull${after <= 0 ? ' (sinks the Wayward)' : ''}`);
  if (choice.morale) parts.push(...moraleText(run.player.crew, choice.morale));
  return parts;
}
export function loyaltyText(deal: Deal): string[] {
  const memory = encounterMemory(deal);
  return memory ? [`${LOYALTY_DELTA[memory] < 0 ? '−' : '+'}loyalty`] : [];
}
/** The listed price of a deal, for a ship that may look different by the time it comes true. */
const listed = (deal: Deal) => [...deal.gold ? [`${signed(deal.gold)} gold`] : [], ...deal.hull ? [`${deal.hull > 0 ? 'up to ' : ''}${signed(deal.hull)} hull`] : [], ...deal.morale ? [`${signed(deal.morale)} morale`] : []];
const promised = (choice: Choice, loyalty: string[] = []) => choice.later ? [`two stops on: ${[...listed(choice.later), ...loyalty].join(' · ')}`] : [];
/** Worded from the numbers the rules apply, including gains cut short by a full hull or full morale. */
function effectText(run: RunState, choice: Choice, unlock: Unlock | null): string {
  const toll = choice.toll && unlock ? [`${unlock.who} −${choice.toll} health${unlock.helpers.length > 1 ? ' each' : ''}`] : [];
  return [...dealText(run, choice), ...toll, ...loyaltyText(choice), ...promised(choice, choice.later && loyaltyText(choice.later))].join(' · ');
}
/** The two choices every captain has there, by their listed prices, for the chart. */
export const offersText = (id: EncounterId) => encounters[id].choices.filter(c => !c.requires).map(c => [...listed(c), ...promised(c)].join(' · '));
