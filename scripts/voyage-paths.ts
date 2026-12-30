/**
 * Developer command: `npx vite-node scripts/voyage-paths.ts [-- seeds]` (300 by default).
 * Sails every way through each chart by the real rules and prints what the routes and stories are worth.
 * Battles are taken as won with no hull lost, so the figures show the voyage's economy, not its fights.
 * Results are recorded in docs/SPEC.md.
 */
import { createCombat } from '../src/combat';
import { firstEditionChart, nodeAt, passages, type Chart } from '../src/chart';
import type { RunState } from '../src/contracts';
import { encounterAnswers, encounters } from '../src/encounters';
import { createPortStock, purchase, quotePurchase } from '../src/port';
import { commitJump, completeVisit, createRun, initializePort, previewJump } from '../src/run';
import { quoteRefit } from '../src/shipwright';

declare const process: { argv: string[] };
const seeds = Number(process.argv[2]) || 300;
type Taste = 'gold' | 'hull' | 'morale';
const TASTES: Taste[] = ['gold', 'hull', 'morale'];
/** A chart with this many passages through it, each as the list of places. */
function ways(chart: Chart, from = 'anchorage'): string[][] {
  const next = passages(chart, from);
  return next.length ? next.flatMap(e => ways(chart, e.to).map(way => [e.to, ...way])) : [[]];
}
/** What a story choice is worth to this taste: a repair counts only as far as it fits. */
function pick(run: RunState, taste: Taste): number {
  const worth = (a: ReturnType<typeof encounterAnswers>[number]) => {
    const c = a.choice, room = run.player.maxHull - run.player.hull, sum = { gold: c.gold + (c.later?.gold ?? 0), hull: Math.min(room, c.hull + (c.later?.hull ?? 0)), morale: c.morale + (c.later?.morale ?? 0) };
    return sum[taste] * 100 + sum.gold + sum.hull / 2 + sum.morale / 2;
  };
  return encounterAnswers(run).filter(a => a.affordable && !a.choice.requires).sort((a, b) => worth(b) - worth(a))[0].index;
}
interface Result { treacherous: number; contacts: number; port: boolean; rig: boolean; gold: number; hull: number; morale: number; canRefit: boolean; stops: string; atPort: number }
const features = { port: { createPortStock, quotePurchase, purchase, mount: () => ({ dispose() {} }) } };
/** Spends all it can at Lantern Cay, in the order of the catalogue. */
function shop(run: RunState) {
  initializePort(run, features);
  for (const item of createPortStock(run.seed, run.currentNode).items) while (purchase(run, run.activeVisit!.stock, item.id).ok);
}
function sail(seed: number, way: string[], taste: Taste, spend = false): Result | null {
  const run = createRun(seed); let treacherous = 0, atPort = -1;
  for (const to of way.slice(0, 5)) {
    const p = previewJump(run, to); if (!p.ok) throw new Error(p.reason);
    if (p.fatal) return null;
    treacherous += p.jumpCost - 1; commitJump(run, to);
    const id = run.activeVisit!.id, kind = nodeAt(run.chart, to)!.kind;
    if (kind === 'port') { atPort = run.gold; if (spend) shop(run); }
    if (kind === 'battle') { const c = createCombat(run.player); c.result = 'win'; completeVisit(run, id, { kind: 'battle', combat: c }); }
    else completeVisit(run, id, kind === 'port' ? { kind: 'port' } : { kind: 'encounter', choice: pick(run, taste) });
    if (run.terminalOutcome) return null;
  }
  const nodes = way.map(id => nodeAt(run.chart, id)!), mean = run.player.crew.reduce((n, p) => n + p.morale, 0) / run.player.crew.length;
  return { treacherous, contacts: run.fogContacts, port: nodes[2].kind === 'port', rig: nodes[3].kind === 'battle', gold: run.gold, hull: run.player.hull, morale: mean, canRefit: quoteRefit(run, 'mend').ok || quoteRefit(run, 'planks').ok, stops: nodes.map(n => n.encounterId ?? n.kind).join('>'), atPort };
}
const mean = (values: number[]) => (values.reduce((a, b) => a + b, 0) / (values.length || 1)).toFixed(1);
const row = (label: string, r: Result[]) => console.log(`${label.padEnd(44)}${String(r.length).padStart(7)}${mean(r.map(x => x.gold)).padStart(7)}${mean(r.map(x => x.hull)).padStart(7)}${mean(r.map(x => x.morale)).padStart(8)}${`${Math.round(r.filter(x => x.canRefit).length / (r.length || 1) * 100)}%`.padStart(7)}`);
const heading = (title: string) => console.log(`\n${title.padEnd(44)}${'ways'.padStart(7)}${'gold'.padStart(7)}${'hull'.padStart(7)}${'morale'.padStart(8)}${'refit'.padStart(7)}`);

let before = 0; const oldStops = new Set<string>();
for (let seed = 0; seed < seeds; seed++) { const chart = firstEditionChart(seed); for (const way of ways(chart)) { before++; oldStops.add(way.map(id => nodeAt(chart, id)!.encounterId ?? nodeAt(chart, id)!.kind).join('>')); } }
const all: Record<Taste, Result[]> = { gold: [], hull: [], morale: [] }; let lost = 0; const stops = new Set<string>();
for (let seed = 0; seed < seeds; seed++) for (const way of ways(createRun(seed).chart)) for (const taste of TASTES) {
  const r = sail(seed, way, taste); if (r) { all[taste].push(r); stops.add(r.stops); } else lost++;
}
console.log(`Seeds 0-${seeds - 1}. Ways through: ${before}. Different runs of stops: ${oldStops.size} before, ${stops.size} now. Lost to the fog or a reef: ${lost} of ${before * 3}.`);
console.log('Gold, hull and morale at the final approach, buying nothing. refit: share of ways that can pay for a job there.');
for (const taste of TASTES) {
  heading(`CHOOSING FOR ${taste.toUpperCase()}`); row('all ways', all[taste]);
  for (const n of [0, 1, 2]) row(`${n} treacherous passages`, all[taste].filter(r => r.treacherous === n));
}
heading('ROUTES, choosing for gold');
for (const port of [true, false]) for (const rig of [true, false]) row(`${port ? 'Lantern Cay' : 'past the port'} · ${rig ? 'salvage rig' : 'story at depth 4'}`, all.gold.filter(r => r.port === port && r.rig === rig));
heading('STORIES, choosing for gold');
for (const id of Object.keys(encounters)) row(id, all.gold.filter(r => r.stops.includes(id)));
heading('ALL SPENT AT LANTERN CAY, then choosing for gold');
const spent = Array.from({ length: seeds }, (_, seed) => ways(createRun(seed).chart).flatMap(way => sail(seed, way, 'gold', true) ?? [])).flat().filter(r => r.port);
for (const rig of [true, false]) row(rig ? 'then the salvage rig' : 'then a story at depth 4', spent.filter(r => r.rig === rig));
for (const [low, high] of [[60, 84], [85, 999]]) for (const rig of [true, false]) row(`${low}-${high} at the port · ${rig ? 'rig' : 'story'}`, spent.filter(r => r.rig === rig && r.atPort >= low && r.atPort <= high));
