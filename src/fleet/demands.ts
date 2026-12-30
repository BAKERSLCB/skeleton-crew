/**
 * What the captain hears from people who stand up to them, and what can be said or done about it (#79). `choices` is the
 * one list: the dialog shows it and `choose` goes by it, so nothing offered is refused and nothing refused is offered.
 * The rules are in `../revolt.ts`.
 */
import { conscious, engaged } from '../boarding';
import { isBound, isHeld, naming, warningOf, type Why } from '../captives';
import type { Combat, Pirate } from '../combat';
import { helmsman, motion } from '../helm';
import { planDistance, planOf } from '../plans';
import { complaint, concede, defiance, isFreed, loyalTo, membersOf, nextPlace, oursAway, partOf, place, refusal, REVOLT, standoff, stewardOf, wants, type Answer, type Outcome } from '../revolt';
import { safe } from './crew-list';
import { applyOrder } from './orders';
import { labelOf } from './roster';

export interface Choice { id: Answer | 'hold'; label: string;
  /** What it brings and what it costs. */
  text: string;
  /** Why it would not do now. Null when it would. */
  reason: string | null }
const labels = (c: Combat, people: Pirate[]) => naming(people.map(p => labelOf(c, p)));
/** The place at stake: where they go next, or the one they are fighting over now. */
export function atStake(c: Combat): number | null {
  const r = c.revolt;
  return !r || r.stage === 'over' ? null : r.stage === 'rising' && r.clock === null ? r.place : nextPlace(c) ?? r.place;
}
/** Who could go and stand in their way: the nearest of the crew with nothing more pressing, as many as it still takes. */
function holders(c: Combat, space: number): { need: number; send: Pirate[] } {
  const { coming, wardens } = standoff(c, space), plan = planOf(c.player), need = Math.max(0, coming - wardens.length), away = (p: Pirate) => planDistance(plan, p.room, space);
  const free = loyalTo(c).filter(p => p.health > REVOLT.hurt && p.destination !== space && !engaged(c, p) && (space === plan.helm || helmsman(c, 'player') !== p));
  return { need, send: free.sort((a, b) => away(a) - away(b) || (a.id < b.id ? -1 : 1)).slice(0, need) };
}
/** Everything the captain can answer now. An answer that never fits these people is left out; one that does not fit yet says why. */
export function choices(c: Combat): Choice[] {
  const r = c.revolt;
  if (!r || r.stage === 'over' || c.result) return [];
  const them = membersOf(c), held = them.filter(isHeld), all = c.player.crew.filter(isHeld), list: Choice[] = [], space = atStake(c);
  const say = (id: Answer, label: string, text: string) => list.push({ id, label, text, reason: refusal(c, id) });
  if (held.length) say('freed', all.length > 1 ? 'Set them all free' : `Set ${labelOf(c, all[0])} free`, 'It ends here. They work no more, and at the next harbour they go, or stay if they want to.');
  if (r.demand === 'rest') say('rest', 'Promise rest', held.length ? 'It ends here. Whoever is held does no more work in this fight, and is still held.' : `It ends here. ${labels(c, them)} ${them.length > 1 ? 'rest' : 'rests'} for ${REVOLT.rest}s and then ${them.length > 1 ? 'go' : 'goes'} back to work.`);
  if (held.length && r.demand === 'home') say('boat', 'Give them the boat', 'They are free and row for home now, all of them together.');
  if (space !== null) {
    const { need, send } = holders(c, space), name = place(c, space);
    list.push({ id: 'hold', label: `Hold ${name}`, text: send.length ? `${labels(c, send)} ${send.length > 1 ? 'go' : 'goes'} there. ${send.length < need ? 'They are fewer than those who come, so it can end in blows.' : 'If as many stand there as come, they hold back.'} They will not forget it.` : 'As many of us as of them, and they hold back.',
      reason: !need ? 'Enough of us are there already' : send.length ? null : 'Nobody can be spared' });
  }
  if (r.stage !== 'warned' && them.length >= REVOLT.group) say('wheel', 'Give them the wheel', `Nobody is hurt. ${all.length ? 'Whoever is held goes free, and they' : 'They'} take us out of this fight.`);
  return list;
}
/** Answers them. The clock and the choice of people stay as they are. */
export function choose(c: Combat, id: Choice['id']): { ok: boolean; note: string } {
  const pick = choices(c).find(x => x.id === id);
  if (!pick) return { ok: false, note: 'Nobody is asking for that.' };
  if (pick.reason) return { ok: false, note: `${pick.reason}.` };
  if (id === 'hold') {
    const space = atStake(c)!, told = applyOrder(c, holders(c, space).send.map(p => p.id), { kind: 'move', space });
    return { ok: told.some(o => o.ok), note: told.map(o => o.note).join('\n') };
  }
  const told = concede(c, id);
  return told.ok ? { ok: true, note: c.events.at(-1)! } : { ok: false, note: `${told.reason}.` };
}

// ---- words -------------------------------------------------------------------------
const SHORT: Record<Why, string> = { danger: 'Fire or water where they work', hurt: 'Hurt', worn: 'Worn out', grief: 'Somebody held here has died', held: 'Never agreed to be here' };
export interface Warning { title: string; detail: string;
  /** Where to look. Null when it is about people and not a place. */
  room: number | null;
  /** Seconds to the next step, when one is coming. */
  seconds: number | null;
  /** What is read out when it changes. It has no numbers in it. */
  spoken: string;
  /** Somebody who speaks for themselves only: there is nothing to answer yet, and they can be seen to. */
  who?: string }
/** How the fight goes on once the wheel is lost. It says so when it cannot end without the captain. */
function adrift(c: Combat, steward: Pirate): [title: string, detail: string] {
  const title = `${labelOf(c, steward)} has the wheel`, { helm } = planOf(c.player), way = motion(c);
  if (helmsman(c, 'player') !== steward && c.boarding.capture.player[helm!].captured) return ['A boarder has the helm', 'Send somebody to fight for it'];
  if (oursAway(c)) return [title, !c.player.crew.some(p => conscious(p) && p.transit?.retreat) ? 'Call our people home' : c.helm!.orders.player === 'close' ? 'Going back for our people' : 'Waiting for our people over there'];
  return [title, helmsman(c, 'player') === steward && c.helm!.orders.player === 'disengage' && !way.held && way.net <= 0 ? 'Cannot get away: more sail' : 'Leaving this fight'];
}
/** The one line for the top of the screen, whichever ship the captain is looking at. Null while nobody is about to stop. */
export function warning(c: Combat): Warning | null {
  const r = c.revolt, steward = stewardOf(c);
  if (c.result) return null;
  if (!r) {
    const p = c.player.crew.find(p => conscious(p) && warningOf(p));
    if (!p) return null;
    const title = `${labelOf(c, p)} is about to stop work`, detail = SHORT[warningOf(p)!];
    return { title, detail, room: p.room, seconds: null, spoken: `${title}. ${detail}`, who: p.id };
  }
  const line = (title: string, detail: string, room: number | null = null, seconds: number | null = null): Warning => ({ title, detail, room, seconds, spoken: `${title}. ${detail}` });
  if (steward) return line(...adrift(c, steward), planOf(c.player).helm);
  if (r.stage === 'over') return null;
  const them = membersOf(c), who = them.length > 2 ? `${labelOf(c, them[0])} and ${them.length - 1} others` : labels(c, them), many = them.length > 1, next = nextPlace(c), soon = next === null ? '' : `Next: ${place(c, next)}`;
  if (r.stage === 'warned') return line(`${who} ${many ? 'want' : 'wants'} ${wants(r.demand)}`, `${many ? 'They stop' : 'Stops'} work next`, null, r.clock);
  if (r.stage === 'stopped') return line(`${who} ${many ? 'have' : 'has'} stopped work`, next === null ? 'Waiting for an answer' : soon, next, next === null ? null : r.clock);
  const at = r.place!, boat = r.demand === 'home' && at === planOf(c.player).rail;
  if (r.clock === null) return line(`${who} ${many ? 'are' : 'is'} taking ${place(c, at)}`, 'Hold it or answer them', at);
  if (boat) return line('They are lowering the boat', 'Then they are gone', at, r.clock);
  return next === null ? line(`${who} ${many ? 'have' : 'has'} the wheel`, 'Then it is theirs', at, r.clock) : line(`${who} ${many ? 'hold' : 'holds'} ${place(c, at)}`, soon, next, r.clock);
}
/** The dialog: who, what they want, why, what comes next and every answer. */
export function demandsMarkup(c: Combat): { title: string; body: string } | null {
  const w = warning(c), r = c.revolt;
  if (!w || !r || w.who) return null;
  const them = membersOf(c), steward = stewardOf(c), list = steward ? [steward] : them, all = choices(c);
  const people = list.map(p => `<li><b>${safe(labelOf(c, p))}</b> ${safe(steward ? defiance(c, p)! : complaint(c, p))}${isBound(p) || steward ? '' : ' <small>Crew</small>'}</li>`).join('');
  return { title: safe(w.title), body: `<p>${safe(w.detail)}${w.seconds === null ? '' : ` · ${Math.ceil(w.seconds)}s`}</p><ul id="grievances">${people}</ul><ul id="answers">${all.map((x, i) =>
    `<li><button data-answer="${x.id}" ${x.reason ? 'disabled' : ''} ${i ? '' : 'class="primary"'}>${safe(x.label)}</button><small>${x.reason ? `<b class="no">${safe(x.reason)}.</b> ` : ''}${safe(x.text)}</small></li>`).join('')}</ul>` };
}

/** The same above the crew list, with a way to answer. */
export function standingMarkup(c: Combat): string {
  const w = warning(c);
  return !w || w.who ? '' : `<div id="standing"><span><strong>${safe(w.title)}</strong><small>${safe(w.detail)}</small></span><button data-stand="all">${stewardOf(c) ? 'Why' : 'Answer them'}</button></div>`;
}

/** How it stood when it was over: how it was settled, or `ashore` when the guns stopped while they were taking the ship, or `open` when nobody had answered them. */
export type Ending = Outcome | 'ashore' | 'open';
export const endingOf = (c: Combat): Ending | null => !c.revolt ? null : c.revolt.outcome ?? (c.revolt.stage === 'rising' ? 'ashore' : 'open');
const SETTLED: Record<Answer, (who: string) => string> = {
  freed: who => `You listened to ${who}, and the people held here went free.`, rest: who => `You promised ${who} rest and kept your word.`,
  boat: who => `You gave ${who} the boat, and they rowed for home.`, wheel: who => `You gave ${who} the wheel, and nobody was hurt.`,
};
/** What came of it, for the last page of the battle and the captain's log. Null when nothing happened. */
export function aftermath(c: Combat): string | null {
  const r = c.revolt, end = endingOf(c);
  if (!r || !end) return null;
  const known = (id: string) => c.player.crew.find(p => p.id === id)?.name ?? r.gone.find(g => g.id === id)?.name ?? 'Somebody', names = (ids: string[]) => naming(ids.map(known));
  const people = [...r.members, ...r.spent], freed = partOf(c).filter(isFreed).map(p => p.id), others = people.filter(id => !freed.includes(id));
  // Whoever was set free had their answer, and is not among those who still waited for one.
  const why = `${names(end === 'ashore' || end === 'open' ? others : people)} wanted ${wants(r.demand)}`, also = freed.length ? ` You set ${names(freed)} free.` : '';
  switch (end) {
    case 'peaceful': return r.answer === 'freed' && c.player.crew.some(isHeld) ? `You listened to ${names(people)}, and ${names(freed)} went free.` : SETTLED[r.answer!](names(people));
    case 'contested': return `${why}. We stood in their way until they gave it up.${also}`;
    case 'faded': return freed.length ? `${why}. You set ${names(freed)} free, and it went no further.${r.blows.length ? ' It had come to blows.' : ''}` : `${why}. They were hurt before they had an answer.`;
    case 'boat': return `${why}. ${r.gone.length === people.length ? 'They' : naming(r.gone.map(g => g.name))} took the boat and rowed away.${also}`;
    case 'wheel': return r.answer ? SETTLED.wheel(names(people)) : `${why} and took the wheel from us. Nobody is held aboard now.`;
    case 'ashore': return `${why} and held part of the ship when the guns stopped. Nobody will stop them going ashore.${also}`;
    case 'open': return `${why}. The guns stopped before they had an answer.${also}`;
  }
}
