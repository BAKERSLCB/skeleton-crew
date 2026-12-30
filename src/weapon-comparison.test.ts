import { expect, it } from 'vitest';
import { seedRange } from './benchmark';
import { createPortStock } from './port';
import { formatWeapons, runWeapons } from './weapon-comparison';

// A slice of `npm run benchmark -- --weapons`. The full table is in docs/BENCHMARK.md.
it('each weapon has a case, as the shop says (#25)', { timeout: 120_000 }, () => {
  const seeds = seedRange(1, 12), rows = runWeapons(seeds, [0, 4], ['original-stations'], [false, true]);
  const row = (boss: boolean, target: number, weapon: string) => rows.find(r => r.boss === boss && r.target === target && r.weapon === weapon)!;
  for (const r of rows) expect(r.wins).toBe(seeds.length);
  // "That saves hull at the Pale Sovereign's Cannons": her guns stand still a fifth of the time.
  const chain = row(true, 0, 'chainshot'), round = row(true, 0, 'roundshot');
  expect(chain.hullLoss).toBeLessThan(round.hullLoss * .65); expect(chain.safer).toBeGreaterThan(seeds.length * .7); expect(chain.down).toBeGreaterThan(15); expect(round.down).toBe(0);
  // "but takes a quarter longer".
  expect(chain.seconds / round.seconds).toBeGreaterThan(1.15); expect(chain.seconds / round.seconds).toBeLessThan(1.35);
  // "Otherwise Roundshot is usually better", at the Black Fin's Cannons too: she is most buyers' next fight.
  const fin = row(false, 0, 'roundshot'), chained = row(false, 0, 'chainshot');
  expect(fin.seconds).toBeLessThan(chained.seconds); expect(fin.hullLoss).toBeLessThan(chained.hullLoss); expect(fin.safer).toBeGreaterThan(seeds.length * .7);
  for (const boss of [false, true]) { expect(row(boss, 4, 'roundshot').hullLoss).toBeLessThan(row(boss, 4, 'chainshot').hullLoss); expect(row(boss, 4, 'chainshot').down).toBe(0); }
  expect(createPortStock(1, 'x').items.find(i => i.id === 'chainshot')!.description).toMatch(/stops a system for 3s\. That saves hull at the Pale Sovereign’s Cannons, but takes a quarter longer\. Otherwise Roundshot is usually better\. 7 hull every 14s, not 10 every 16s\.$/);
  expect(formatWeapons(rows)).toMatch(/^WEAPON COMPARISON \(single fights, not voyages/);
});
