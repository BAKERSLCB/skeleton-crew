/** The voyage already remembers the crew. Show the events on their cards without
 * adding to the save or awarding a second memory when a card is opened. */
import { MEMORY_TEXT, type Memory, type MemoryKind } from '../crew-memory';
import type { Cruise } from './cruise';
import { harbourAt, waters } from './cruise-chart';

type Companion = { id: string; name: string };
const together: Partial<Record<MemoryKind, string>> = {
  'side-by-side': 'Fought beside', 'old-shipmates': 'Sailed with',
  'stood-together': 'Stood up with', 'came-to-blows': 'Fought against',
};
const inPort = new Set<MemoryKind>(['rested', 'held', 'freed', 'saw-held', 'saw-freed', 'old-shipmates']);
const starters: Record<string, string> = {
  kit: 'Draws every coastline twice. Once on the chart, once inside a hat.',
  rook: 'Names each gun after a storm. Knows them by ear.',
  nell: 'Keeps a bent nail from every hull that made it home.',
  vesper: 'Covers the mirrors at dusk. Won’t say what gets in.',
};

/** Reuse what the captain heard when they first met this recruit. */
export function firstMeeting(cruise: Cruise, id: string): string {
  if (Object.hasOwn(starters, id)) return starters[id];
  for (let leg = 1; leg <= cruise.leg; leg++) {
    const met = harbourAt(cruise.seed, leg).people.find(m => m.person.id === id && cruise.settled[m.id] === 'joined');
    if (met) return met.person.line;
  }
  return '';
}

/** A rescue can be a new recruit at a wreck, somebody pulled from the sea or
 * a crew member carried home. Only a recorded fall establishes the last one. */
function words(m: Memory, all: readonly Memory[], people: readonly Companion[]) {
  const who = m.with && people.find(p => p.id === m.with);
  if (who && together[m.kind]) return together[m.kind] + ' ' + who.name;
  if (who && m.kind === 'saw-held') return `Saw ${who.name} held`;
  if (who && m.kind === 'saw-freed') return `Saw ${who.name} go free`;
  if (m.kind === 'rescued') return all.some(n => n.arrival === m.arrival && n.kind === 'downed') ?
    'Carried home after falling' : 'Rescued at sea';
  if (m.kind === 'raid') return 'Boarded and won';
  const text = MEMORY_TEXT[m.kind].text;
  return text[0].toUpperCase() + text.slice(1);
}

/** A routine victory or a night at anchor should not erase the person they fought beside. */
export function personalMemory(all: readonly Memory[], people: readonly Companion[]): string | null {
  const event = [...all].reverse().find(m => !['victory', 'rested', 'beaten', 'harsh', 'healed'].includes(m.kind));
  return event ? words(event, all, people) : null;
}

export function journal(cruise: Cruise, id: string) {
  const memories = cruise.memory.crew.find(p => p.id === id)?.memories ?? [];
  const people = [...cruise.player.crew, ...cruise.ashore, ...cruise.lost];
  return [...new Set(memories.map(m => m.arrival))].sort((a, b) => b - a).flatMap(leg => {
    const events = memories.filter(m => m.arrival === leg);
    const raid = events.some(m => m.kind === 'raid');
    const carried = events.some(m => m.kind === 'downed');
    const port = (m: Memory) => inPort.has(m.kind) || m.kind === 'rescued' && !carried;
    return [false, true].flatMap(harbour => {
      const lines = events.filter(m => port(m) === harbour && !(raid && m.kind === 'victory')).map(m => words(m, events, people));
      if (!lines.length) return [];
      const place = harbour ? harbourAt(cruise.seed, leg) : waters(cruise.seed, leg);
      return [{ leg, place: place.name, lines }];
    });
  });
}

/** One surviving pair from the fight just settled. */
export function shipmates(cruise: Cruise) {
  const leg = cruise.phase === 'harbour' ? cruise.leg - 1 : cruise.leg;
  const crew = cruise.player.crew;
  for (const p of cruise.memory.crew) {
    const pair = p.memories.find(m => m.arrival === leg && m.kind === 'side-by-side');
    if (!pair) continue;
    const a = crew.find(q => q.id === p.id), b = crew.find(q => q.id === pair.with);
    if (a && b) return `${a.name} and ${b.name} fought side by side.`;
  }
  return '';
}
