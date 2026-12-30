/**
 * Deals the stories onto a chart (#23). The places, passages and fog costs stay exactly as `chart.ts` laid them;
 * this only says which story waits where, and puts wreckage in every treacherous passage.
 *
 * Each depth draws its own two stories, so no way through the chart can meet one twice. At depth 5 a third may
 * come back from depth 4, but only where no passage joins the two. Every fork between stories offers two different ones,
 * and at the anchorage the normal passages alone already do. Later forks do too wherever the chart leaves room for it.
 */
import { encounters, type EncounterId } from './catalog';
import type { Chart, ChartNode } from './chart';
import { seeded } from './combat';

/** Gold in the wreckage along a treacherous passage. About the port's price for the 30 hull a fog contact costs. */
export const SALVAGE = 15;
/** Hull the rough water around it costs, so that even the first wreck is a trade. It never takes the last of the hull. */
export const ROUGH = 10;
/** Charts with this edition have the eight stories, the wreckage and the shipwright. Voyages saved before have none. */
export const EDITION = 2;
const WATERS = ['Shallows', 'Reach', 'Sound'], TRIES = 200;
const IDS = Object.keys(encounters) as EncounterId[];

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
/** Two different stories for each depth, each at a depth that suits it. Null if this shuffle leaves one without. */
function pairs(rng: () => number): Map<number, EncounterId[]> | null {
  let left = shuffle(IDS, rng); const drawn = new Map<number, EncounterId[]>();
  for (const depth of [1, 5, 4, 3]) {
    const pair = left.filter(id => encounters[id].depths.includes(depth)).slice(0, 2);
    if (pair.length < 2) return null;
    drawn.set(depth, pair); left = left.filter(id => !pair.includes(id));
  }
  return drawn;
}
/**
 * Every fork that leads to more than one story offers two different ones. The normal passages from the anchorage must
 * do so by themselves; `everywhere` asks it of every fork, which about one chart in 370 has no room for.
 */
export function variedForks(chart: Chart, everywhere = false): boolean {
  const told = new Map(chart.nodes.map(n => [n.id, n.encounterId]));
  return chart.nodes.every(n => (everywhere || !n.depth ? [2, 1] : [2]).every(cost => {
    const stories = chart.edges.filter(e => e.from === n.id && e.jumpCost <= cost).flatMap(e => told.get(e.to) ?? []);
    return stories.length < 2 || new Set(stories).size > 1;
  }));
}
/** Stories met twice on some way through the chart: always empty on a chart dealt here. */
export function repeats(chart: Chart): EncounterId[] {
  const at = new Map(chart.nodes.map(n => [n.id, n])), found: EncounterId[] = [];
  // The stories that can lie behind each place, gathered depth by depth.
  const behind = new Map<string, Set<EncounterId>>(chart.nodes.map(n => [n.id, new Set()]));
  for (const n of [...chart.nodes].sort((a, b) => a.depth - b.depth)) for (const e of chart.edges.filter(x => x.from === n.id)) {
    const met = behind.get(n.id)!, next = at.get(e.to)!, onward = behind.get(e.to)!;
    for (const id of [...met, ...n.encounterId ? [n.encounterId] : []]) { onward.add(id); if (next.encounterId === id) found.push(id); }
  }
  return found;
}
const tell = (n: ChartNode, id: EncounterId): ChartNode => ({ ...n, name: `${encounters[id].place} · ${WATERS[n.lane]}`, shortName: encounters[id].short, encounterId: id });

export function dealStories(base: Chart, seed: number): Chart {
  const rng = seeded(seed ^ 0x73746f72);
  const edges = base.edges.map(e => e.jumpCost === 2 ? { ...e, salvage: SALVAGE } : { ...e });
  let spare: Chart | null = null;
  for (let i = 0; i < TRIES; i++) {
    const drawn = pairs(rng); if (!drawn) continue;
    // Three lanes, two stories: one comes twice at the start, and at depth 5 unless one from depth 4 can return.
    const returning = drawn.get(4)!.filter(id => encounters[id].depths.includes(5));
    const lanes = new Map([...drawn].map(([depth, pair]) => {
      const third = depth === 1 ? pair : depth === 5 ? [...returning, ...pair] : [];
      return [depth, shuffle([...pair, ...third.length ? [third[Math.floor(rng() * third.length)]] : []], rng)];
    }));
    const nodes = base.nodes.map(n => n.kind === 'encounter' ? tell(n, lanes.get(n.depth)!.pop()!) : { ...n });
    const chart: Chart = { nodes, edges, fallback: base.fallback, edition: EDITION };
    if (repeats(chart).length || !variedForks(chart)) continue;
    if (variedForks(chart, true)) return chart;
    spare ??= chart;
  }
  if (spare) return spare;
  throw new Error('no deal fits this chart');
}
