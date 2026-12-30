/**
 * Developer command: `npx vite-node scripts/voyage-gains.ts [fights|voyages|routes] [first-last] [--only=text]` (all parts, seeds 1-100,
 * some 25 minutes). `--only` keeps the rows whose first two columns hold the text, to run the rest beside it: `--only="100 Raid"`.
 * What the lasting gains of a voyage are worth in its fights: the spoils of the first Black Fin (#24) and the last
 * shipwright (#26). The benchmark's voyages take none of them, and sail one route only; `routes` tries others.
 * Results are recorded in docs/BENCHMARK.md.
 */
import { benchmarkFeatures, POLICIES, runFight, runVoyage, seedRange, type Policy } from '../src/benchmark';
import { queueBoard, queueRetreat } from '../src/boarding';
import { nodeAt, passages } from '../src/chart';
import { createCombat, makeShip, seeded } from '../src/combat';
import type { RunState } from '../src/contracts';
import { encounterAnswers } from '../src/encounters';
import { deriveModifiers } from '../src/equipment';
import { createPortStock, PORT, purchase, quotePurchase } from '../src/port';
import { commitJump, completeVisit, createRun, initializePort, previewJump } from '../src/run';
import { atApproach, refit, type RefitId } from '../src/shipwright';
import { offerSpoils, openBattle, SPOILS, takeSpoils, type SpoilId } from '../src/spoils';

declare const process: { argv: string[] };
const args = process.argv.slice(2), part = args.find(a => /^(fights|voyages|routes)$/.test(a)), range = args.find(a => /^\d/.test(a)) ?? '1-100';
const only = args.find(a => a.startsWith('--only='))?.slice(7) ?? '', skipped = (...heading: string[]) => !heading.join(' ').includes(only);
const seeds = seedRange(...range.split('-').map(Number) as [number, number]);
const policy = (id: Policy['id']) => POLICIES.find(p => p.id === id)!, stations = policy('original-stations');
/** Nell boards the enemy Cannons once, retreats below 30 health and goes back to the pumps. */
const raid: Policy = { ...stations, label: 'Raid', setup(c, order) { stations.setup(c, order); queueBoard(c, 'nell', 0); }, react(c, order) {
  const p = c.player.crew.find(q => q.id === 'nell')!;
  if (p.health > 0 && p.shipId === 'enemy' && p.health < 30 && !p.transit) queueRetreat(c, 'nell'); else if (p.shipId === 'player' && !p.transit && p.destination === 4) order('nell', 3);
} };
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const row = (cells: (string | number)[]) => console.log(`| ${cells.map(c => typeof c === 'number' ? c.toFixed(1) : c).join(' | ')} |`);

const orders: [string, Policy][] = [['Stations', stations], ['Only the tips', policy('tips-only')], ['Defend visible threats', policy('threat-response')], ['Answer', policy('brace-broadside')], ['Race 3 / 3', policy('rook-nell-power')], ['Raid', raid]];

if (!part || part === 'fights') {
  console.log(`\nSINGLE FIGHTS with a fresh ship, seeds ${range}`); row(['Enemy', 'Orders', 'Aboard', 'Won', 'Seconds', 'Hull lost', 'Worst', 'Enemies down', 'Room-seconds on fire']);
  for (const boss of [false, true]) for (const [name, orders] of [['Stations', stations], ['Answer', policy('brace-broadside')], ['Raid', raid]] as const) for (const [kept, id, knot] of [['nothing', null, false], ['cutlasses', 'cutlasses', false], ['drowned hands', 'drowned-hands', false], ['Knot', null, true], ['drowned hands and Knot', 'drowned-hands', true]] as [string, SpoilId | null, boolean][]) {
    if (skipped(boss ? 'Sovereign' : 'Black Fin', name)) continue;
    let foes = 0, fire = 0;
    const fights = seeds.map(seed => {
      const c = createCombat(makeShip(), boss, seeded(seed), { ...deriveModifiers({ weapon: 'roundshot', charms: knot ? ['shipwrights-knot'] : [] }), ...(id ? SPOILS[id].modifiers : {}) }); let down = 0;
      const f = runFight(c, orders, seed, boss ? 'boss' : 'opening', benchmarkFeatures, () => { if (!c.result) { down = c.enemy.crew.filter(p => p.health <= 0).length; fire += c.player.rooms.filter(r => r.fire > 0).length / 10; } });
      foes += down; return f;
    });
    row([boss ? 'Sovereign' : 'Black Fin', name, kept, `${fights.filter(f => f.result === 'win').length}`, mean(fights.map(f => f.activeSeconds)), mean(fights.map(f => f.hullLoss)), Math.max(...fights.map(f => f.hullLoss)), foes / seeds.length, fire / seeds.length]);
  }
}
if (!part || part === 'voyages') {
  console.log(`\nWHOLE VOYAGES, seeds ${range}, the benchmark's route and answers. Hull left: at the end of the voyages won.`); row(['Hull at the start', 'Orders', 'Kept', 'Shipwright', 'Won', 'Hull at the approach', 'Hull left', 'Lowest']);
  const gains: [SpoilId | null, RefitId | null][] = [[null, null], ['drowned-hands', null], ['cutlasses', null], [null, 'mend'], [null, 'planks'], ['drowned-hands', 'mend']];
  for (const hull of [180, 100]) for (const [name, given] of orders) for (const [spoil, job] of gains) {
    if (skipped(`${hull}`, name) || spoil === 'cutlasses' && given !== raid) continue; // They do nothing for a crew that never boards.
    const left: number[] = [], approach: number[] = []; let won = 0;
    for (const seed of seeds) {
      const voyage = runVoyage(seed, given, { prepare: run => { run.player.hull = hull; }, settled: run => {
        const offer = spoil && offerSpoils(run); if (offer) takeSpoils(run, offer, spoil);
        if (atApproach(run)) { approach.push(run.player.hull); if (job) refit(run, job); }
        if (run.terminalOutcome === 'win') left.push(run.player.hull);
      } });
      if (voyage.outcome === 'win') won++;
    }
    row([`${hull}`, name, spoil ?? 'nothing', job ?? 'none', `${won}`, mean(approach), mean(left), Math.min(...left)]);
  }
}

/**
 * A whole voyage by another way than the benchmark's, with the dice the game itself gives each battle. `paid` takes the passage and
 * the answer that pay best, otherwise both are drawn at random; no known fatal passage either way. `mends` spends gold on the hull,
 * at Lantern Cay if the way leads there and at the last shipwright. Nothing else is bought and no spoils are kept.
 */
function sail(seed: number, given: Policy, paid: boolean, mends: boolean): { run: RunState; approach: number } {
  const run = createRun(seed), dice = seeded(seed + 1), features = { ...benchmarkFeatures, port: { createPortStock, quotePurchase, purchase, mount: () => ({ dispose() {} }) } }; let approach = 0;
  const pick = <T>(all: T[], pay: (one: T) => number) => paid ? [...all].sort((a, b) => pay(b) - pay(a))[0] : all[Math.floor(dice() * all.length)];
  while (!run.terminalOutcome) {
    if (mends && atApproach(run)) refit(run, 'mend');
    const open = passages(run.chart, run.currentNode).filter(e => { const p = previewJump(run, e.to); return p.ok && !p.fatal; });
    if (!open.length) throw new Error(`No way on for seed ${seed}`);
    commitJump(run, pick(open, e => e.jumpCost).to); if (run.terminalOutcome) break;
    const visit = run.activeVisit!.id;
    if (run.screen === 'encounter') completeVisit(run, visit, { kind: 'encounter', choice: pick(encounterAnswers(run).filter(a => !a.short), a => a.choice.gold).index }, features);
    else if (run.screen === 'port') {
      if (mends) { initializePort(run, features); while (run.player.maxHull - run.player.hull >= PORT.repairHull / 2 && purchase(run, run.activeVisit!.stock, 'repair').ok); }
      completeVisit(run, visit, { kind: 'port' }, features);
    } else {
      const boss = nodeAt(run.chart, run.currentNode)!.kind === 'boss', c = openBattle(run, boss); if (boss) approach = run.player.hull;
      runFight(c, given, seed, boss ? 'boss' : 'opening', features); completeVisit(run, visit, { kind: 'battle', combat: c }, features);
    }
  }
  return { run, approach };
}
if (!part || part === 'routes') {
  console.log(`\nOTHER ROUTES, seeds ${range}, from 180 hull, the game's own dice for each battle. Hull left: at the end of the voyages won.`); row(['Orders', 'Route and answers', 'Gold on the hull', 'Lost', 'Hull at the Sovereign', 'Lowest', 'Hull left', 'Lowest']);
  for (const [name, given] of orders) for (const paid of [true, false]) for (const mends of [false, true]) {
    if (given === raid || skipped(name, paid ? 'best paid' : 'random')) continue; // Without cutlasses a raid changes nothing.
    const sailed = seeds.map(seed => sail(seed, given, paid, mends)), met = sailed.map(v => v.approach).filter(Boolean), left = sailed.filter(v => v.run.terminalOutcome === 'win').map(v => v.run.player.hull);
    row([name, paid ? 'best paid' : 'random', mends ? 'yes' : 'no', `${seeds.length - left.length}`, mean(met), Math.min(...met), mean(left), Math.min(...left)]);
  }
}
