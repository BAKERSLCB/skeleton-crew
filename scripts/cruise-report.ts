/**
 * Developer command: `npx vite-node scripts/cruise-report.ts [-- options]`
 *   --seeds N     cruises for each hull and captain in the money table, battles replaced by a stand-in (default 200)
 *   --battles N   cruises for each hull and captain fought out on the real engine, about 1 s each (default 3)
 * Results and what they can and cannot show: docs/FLEET-CRUISE.md.
 */
import { LEGS } from '../src/fleet/cruise-chart';
import { fight, playCruise, POLICIES, standIn, type CruiseRecord } from '../src/fleet/cruise-sim';
import { HULL_IDS, HULL_PLANS } from '../src/plans';

declare const process: { argv: string[] };
const option = (name: string, or: number) => { const i = process.argv.indexOf(name); return i >= 0 ? Number(process.argv[i + 1]) : or; };
const seeds = option('--seeds', 200), battles = option('--battles', 3), started = Date.now();
const mean = (values: number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : NaN;
const cell = (value: number | string, width = 6) => (typeof value === 'number' ? Number.isNaN(value) ? '-' : value.toFixed(value >= 100 ? 0 : 1) : value).padStart(width);
const byLeg = (records: CruiseRecord[], read: (leg: CruiseRecord['legs'][number]) => number) =>
  Array.from({ length: LEGS }, (_, i) => cell(mean(records.flatMap(r => r.legs[i] ? [read(r.legs[i])] : [])))).join('');
const title = (hull: string, label: string) => `${HULL_PLANS[hull as keyof typeof HULL_PLANS].vessel!.name.padEnd(10)}${label.padEnd(15)}`;
const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

function report(name: string, count: number, play: typeof fight, results: boolean) {
  console.log(`\n${name}\n${' '.repeat(25)}${'people sailing, legs 1 to 6'.padEnd(38)}${'gold on arrival, legs 1 to 6'.padEnd(38)}${results ? 'won  away lost  legs' : ''}`);
  for (const hull of HULL_IDS) for (const policy of POLICIES) {
    const records = range(count).map(seed => playCruise(seed, hull, policy, play)), ended = (how: string) => cell(String(records.filter(r => r.ending === how).length), 5);
    const line = `${title(hull, policy.label)}${byLeg(records, l => l.crew)}  ${byLeg(records, l => l.gold)}`;
    console.log(results ? `${line}  ${ended('won')}${ended('away')}${ended('lost')}${cell(mean(records.map(r => r.legs.length)))}` : line);
  }
}
const firstHire = range(seeds).map(seed => playCruise(seed, 'sloop', POLICIES[0], standIn).legs.findIndex(l => l.hire) + 1);
console.log(`Fleet cruise report · seeds 1-${seeds} for money, 1-${battles} for battles`);
console.log(`Someone could be taken on at the first harbour in ${firstHire.filter(leg => leg === 1).length} of ${seeds} cruises; the latest was harbour ${Math.max(...firstHire)}.`);
report('MONEY · every battle won by the stand-in', seeds, standIn, false);
report('BATTLES · fought out on the real engine by a simple captain', battles, fight, true);
console.log(`\n${((Date.now() - started) / 1000).toFixed(0)} s`);
