/**
 * What a revolt (#79) takes from a fleet cruise and leaves in it: who of the free crew would stand up in the next battle
 * and why, and afterwards who has gone, what everybody remembers and one line of history. The history is what keeps one
 * wrong from raising two: somebody who has had it out with the captain needs a new reason for the next time.
 */
import { isBound, isHeld, minding, tell } from '../captives';
import type { Combat } from '../combat';
import { NEGATIVE, pirateRisk, remember, RISK, type MemoryKind } from '../crew-memory';
import { partOf, type Answer, type Demand, type Mind } from '../revolt';
import { note, recorder, type Cruise } from './cruise';
import { aftermath, endingOf, type Ending } from './demands';

export interface RevoltRecord { leg: number; demand: Demand; ending: Ending; answer?: Answer;
  /** Everybody who was in it, by id, whatever became of them. */
  people: string[] }

const WRONGS: Partial<Record<MemoryKind, string>> = {
  burned: 'was left in a fire', downed: 'was cut down out there', beaten: 'has had the ship shot to pieces under them', harsh: 'has had one bad passage after another',
  'low-morale': 'has had nothing to be glad of for a long time', 'saw-held': 'has watched people being held here', held: 'has not forgotten being held here',
  'turned-back': 'was turned back the last time they spoke up', 'came-to-blows': 'had to fight a shipmate', 'lost-wheel': 'has seen the wheel change hands', 'lost-boat': 'has seen people take the boat to get away',
};
/** The last leg on which this person had it out with the captain, or 0. */
const lastTime = (cruise: Cruise, id: string) => cruise.revolts.reduce((leg, r) => r.people.includes(id) ? r.leg : leg, 0);
/** What the free crew bring to the next battle. Nobody is on it while nobody is held and everybody is treated well. */
export function mindsOf(cruise: Cruise): Mind[] {
  const { crew } = cruise.player, held = crew.some(isHeld);
  return crew.filter(p => !isBound(p)).flatMap((p): Mind[] => {
    const m = minding(p, crew, cruise.memory), risk = pirateRisk(recorder(cruise), p), since = lastTime(cruise, p.id);
    const wrong = [...cruise.memory.crew.find(r => r.id === p.id)?.memories ?? []].reverse().find(w => NEGATIVE.has(w.kind) && w.arrival > since);
    const ill = risk >= RISK.mutinous && !!wrong, deep = !!m?.deep;
    return held || ill ? [{ id: p.id, deep, sides: deep && (!!m!.near || risk >= RISK.uneasy), ill, text: ill ? WRONGS[wrong!.kind] ?? 'has had enough' : m!.text }] : [];
  });
}
/** Takes off the books whoever left in the boat. */
export function rowedAway(cruise: Cruise, c: Combat) {
  const gone = c.revolt?.gone ?? [], left = (id: string) => gone.some(g => g.id === id);
  if (!gone.length) return;
  for (const { id, name, story } of gone) {
    if (story && !story.some(d => d.kind === 'joined')) cruise.ashore.push({ id, name, story });
    else cruise.lost.push({ id, name, leg: cruise.leg, how: 'gone', ...(story ? { story } : {}) });
  }
  cruise.player.crew = cruise.player.crew.filter(p => !left(p.id));
  cruise.memory.crew = cruise.memory.crew.filter(r => !left(r.id));
}
/** Writes it down, once: `settle` calls this for the one battle the cruise waits for. It runs while everybody who fought is still on the list. */
export function recordRevolt(cruise: Cruise, c: Combat) {
  const r = c.revolt, ending = endingOf(c);
  if (!r || !ending) return;
  const run = recorder(cruise), people = [...r.members, ...r.spent], here = c.player.crew.map(p => p.id), were = people.filter(id => here.includes(id)), rest = c.player.crew.filter(p => !isBound(p) && !people.includes(p.id)).map(p => p.id);
  cruise.revolts.push({ leg: cruise.leg, demand: r.demand, ending, ...(r.answer ? { answer: r.answer } : {}), people });
  note(cruise, aftermath(c)!, true);
  const all = (ids: string[], kind: MemoryKind) => { for (const id of ids) remember(run, id, kind); };
  if (r.stopped) for (const a of were) for (const b of were) if (a !== b) remember(run, a, 'stood-together', b);
  for (const pair of r.blows) { const [a, b] = pair.split('|'); if (here.includes(a) && here.includes(b)) { remember(run, a, 'came-to-blows', b); remember(run, b, 'came-to-blows', a); } }
  if (ending === 'peaceful') { all(were, 'heard'); if (r.answer === 'boat' && !c.player.crew.some(p => p.captivity?.state === 'freed')) all(rest, 'saw-freed'); }
  // Whoever had been set free by then was not put down. Everybody held who was has it in their story.
  if (ending === 'contested' || ending === 'faded') all(partOf(c).filter(p => (ending === 'contested' && !isBound(p)) || !!p.captivity?.story.some(d => d.kind === 'turned' && d.leg === cruise.leg)).map(p => p.id), 'turned-back');
  if (ending === 'boat') all(rest, 'lost-boat');
  if (ending === 'wheel') all(rest, 'lost-wheel');
}
/** People who held part of the ship when the guns stopped are held by nobody any more. The next harbour hears where they go. */
export function walkOff(cruise: Cruise, c: Combat) {
  if (endingOf(c) === 'ashore') for (const p of cruise.player.crew) if (isHeld(p) && c.revolt!.members.includes(p.id)) tell(p, 'freed', { leg: cruise.leg });
}
