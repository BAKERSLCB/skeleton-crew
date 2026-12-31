/**
 * Developer command: `npm run benchmark [-- options]`
 *   --seeds A-B        inclusive seed range (default 1-100)
 *   --policy a,b       subset of policy IDs (default: all)
 *   --repeat N         run the whole benchmark N times and require identical output (default 2)
 *   --json             print machine-readable JSON instead of the text table
 *   --no-targets       leave out the TARGETING COMPARISON (single fights, one per enemy room aimed at)
 *   --no-sickbay       leave out the SICK BAY COMPARISON (hiding in Quarters, and resting the badly hurt)
 *   --crews            only the CREW COMPARISON: both starting crews, by post (see src/benchmark-crews.ts)
 *   --salvage          only the SALVAGE RIG COMPARISON: the optional fight, before and after, and her bell (see src/benchmark-salvage.ts)
 *   --enemies          only the ENEMY COMPARISON: all four enemies on the same seeds, and each answer to the Salt Witch's great ward (see src/benchmark-ward.ts)
 *   --curse            only the CURSE COMPARISON: voyages with each answer to the Pale Sovereign's curse, and without it (see src/benchmark-curse.ts)
 *   --no-pacing        leave out the PACING COMPARISON (how often a fight asks for an order)
 *   --items            also run the clearly labelled ISOLATED ITEM comparison
 *   --weapons          also run the WEAPON COMPARISON (Roundshot and Chainshot, six targets, two setups)
 * Output format and recorded baselines: docs/BENCHMARK.md.
 */
import { BENCHMARK, POLICIES, formatSickBay, formatSummaries, formatTargeting, runBenchmark, runIsolatedItems, runSickBay, runTargeting, seedRange } from '../src/benchmark';
import { compareCrews, formatCrews, type CrewPolicyId } from '../src/benchmark-crews';
import { compareCurse, formatCurse } from '../src/benchmark-curse';
import { compareBell, compareSalvage, formatBell, formatSalvage } from '../src/benchmark-salvage';
import { compareEnemies, compareWard, formatEnemies, formatWard } from '../src/benchmark-ward';
import { formatPacing, runPacing } from '../src/pacing';
import { formatWeapons, runWeapons } from '../src/weapon-comparison';

declare const process: { argv: string[]; exitCode?: number };
const args = process.argv.slice(2);
const option = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const [first, last] = (option('--seeds') ?? `${BENCHMARK.seeds[0]}-${BENCHMARK.seeds[1]}`).split('-').map(Number);
const ids = option('--policy')?.split(',');
const policies = ids ? POLICIES.filter(p => ids.includes(p.id)) : POLICIES;
const repeat = Math.max(1, Number(option('--repeat') ?? 2));
const seeds = seedRange(first, last ?? first);
if ((!policies.length && !args.includes('--crews')) || seeds.some(s => !Number.isInteger(s))) { console.error('Unknown policy or bad seed range'); process.exitCode = 2; }
else if (args.includes('--crews')) {
  const cutlasses = option('--kept') ? [option('--kept') === 'cutlasses'] : undefined;
  console.log(formatCrews(compareCrews(seeds, ids as CrewPolicyId[] | undefined, cutlasses)));
} else if (args.includes('--salvage')) console.log(`${formatSalvage(compareSalvage(seeds))}\n\n${formatBell(compareBell(seeds))}`);
else if (args.includes('--enemies')) console.log(`${formatEnemies(compareEnemies(seeds))}\n\n${formatWard(compareWard(seeds))}`);
else if (args.includes('--curse')) console.log(formatCurse(compareCurse(seeds)));
else {
  const started = Date.now();
  const runs = Array.from({ length: repeat }, () => ({ summaries: runBenchmark(seeds, policies), targeting: args.includes('--no-targets') ? null : runTargeting(seeds), sickBay: args.includes('--no-sickbay') ? null : runSickBay(seeds), pacing: args.includes('--no-pacing') ? null : runPacing(seeds, policies) }));
  const identical = runs.every(r => JSON.stringify(r) === JSON.stringify(runs[0]));
  const items = args.includes('--items') ? runIsolatedItems(seeds) : null;
  const weapons = args.includes('--weapons') ? runWeapons(seeds) : null;
  if (args.includes('--json')) console.log(JSON.stringify({ seeds: [seeds[0], seeds.at(-1)], dt: BENCHMARK.dt, maxSeconds: BENCHMARK.maxSeconds, repeat, identical, ...runs[0], isolatedItems: items, weapons }, null, 2));
  else {
    console.log(`Skeleton Crew combat benchmark · seeds ${seeds[0]}-${seeds.at(-1)} · dt ${BENCHMARK.dt}s · limit ${BENCHMARK.maxSeconds}s/fight · AI on · first-listed route · first affordable choice · no purchases`);
    console.log(formatSummaries(runs[0].summaries));
    if (runs[0].targeting) console.log('\n' + formatTargeting(runs[0].targeting));
    if (runs[0].sickBay) console.log('\n' + formatSickBay(runs[0].sickBay));
    if (runs[0].pacing) console.log('\n' + formatPacing(runs[0].pacing));
    if (items) for (const { item, summary } of items) console.log('\n' + formatSummaries([summary], `ISOLATED ITEM TEST (fixture wallet, not a full run) · ${item}`));
    if (weapons) console.log('\n' + formatWeapons(weapons));
    console.log(`\nRepeat check: ${identical ? 'identical' : 'DIFFERENT'} across ${repeat} run(s) · ${((Date.now() - started) / 1000).toFixed(1)}s`);
  }
  if (!identical) process.exitCode = 1;
}
