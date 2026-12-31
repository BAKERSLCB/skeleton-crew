import { describe, expect, it } from 'vitest';
import { postOf, step, type Combat } from './combat';
import { finalizeBoarding, moveCrewById, queueBoard, queueRetreat, stepBoarding } from './boarding';
import { BOSS, nodeAt, passages, START } from './chart';
import type { FeatureAdapters, RunState } from './contracts';
import { curseRow } from './benchmark-curse';
import { POLICIES, runVoyage } from './benchmark';
import { createLedger, observeBattle, type BattleLedger } from './crew-memory';
import { CURSE, liveCurse, ringBell } from './curse';
import { recapOf } from './recap';
import { commitJump, completeVisit, createRun } from './run';
import { hydrateRun, parseSave, snapshotRun } from './save';
import { openBattle } from './spoils';

const features: FeatureAdapters = { boarding: { queueBoard, queueRetreat, moveCrewById, stepBoarding, finalizeBoarding, mount: () => ({ dispose() {} }) } };
const BELL = { by: 'nell', name: 'Nell', from: 'sea-4-0' };
/** A voyage that has just met the Pale Sovereign, by the first way there. */
function atBoss(seed = 22, bell?: RunState['bell']): RunState {
  const run = createRun(seed), way: string[] = []; for (let at = BOSS; (at = run.chart.edges.find(e => e.to === at)!.from) !== START;) way.unshift(at);
  run.arrival = way.length; run.fogFront = 3; run.currentNode = way.at(-1)!; run.clearedNodeIds.push(...way); if (bell) run.bell = { ...bell };
  expect(passages(run.chart, run.currentNode).some(e => e.to === BOSS) && commitJump(run, BOSS).ok).toBe(true); expect(nodeAt(run.chart, run.currentNode)!.kind).toBe('boss');
  return run;
}
type Orders = (c: Combat) => void;
/** Her fight from its opening to a result, on her own dice, with these orders given before every step. */
function play(run: RunState, orders: Orders = () => {}, until: (c: Combat) => boolean = c => !!c.result): { c: Combat; ledger: BattleLedger } {
  const c = openBattle(run, true), ledger = createLedger(c); c.paused = false;
  for (let i = 0; i < 9000 && !until(c); i++) { orders(c); step(c, .1); observeBattle(ledger, c, .1); }
  return { c, ledger };
}
/** Settles it twice, as two frames might. */
function settle(run: RunState, { c, ledger }: { c: Combat; ledger: BattleLedger }) {
  const visit = run.activeVisit!.id, outcome = { kind: 'battle', combat: c, ledger } as const;
  expect(completeVisit(run, visit, outcome, features)).toBe(true); const after = JSON.stringify(run);
  expect(completeVisit(run, visit, outcome, features)).toBe(false); expect(JSON.stringify(run)).toBe(after);
}
/** Nell and Vesper, eight seconds before it falls, and back to their posts after it. */
const guard: Orders = c => { const k = liveCurse(c); for (const p of c.player.crew) { const to = k && k.seconds <= 8 && p.id !== 'rook' ? k.room : postOf(p); if (p.destination !== to) moveCrewById(c, p.id, 'player', to); } };
const board: Orders = c => { if (liveCurse(c) && !c.player.crew[1].transit && c.player.crew[1].shipId === 'player') queueBoard(c, 'nell', CURSE.source); };
const lines = (run: RunState, words: RegExp) => run.journal.filter(line => words.test(line));

describe('a voyage that ends with the Pale Sovereign’s curse (#29)', () => {
  it('is won by standing in the room, by boarding without a bell, by the bell and without any answer, and paid once each time', () => {
    for (const [orders, bell, end, log, highlight] of [
      [guard, undefined, 'defended', /^Nell and Vesper stood in .* and held off her curse\.$/, null], [board, undefined, 'seized', /^Nell broke her curse in her own Ward-witch\.$/, 'Nell boarded the Pale Sovereign and broke her curse.'],
      [ringBell, BELL, 'bell', /^The bell Nell recovered broke her curse on our .* and saved 20 hull\.$/, 'The bell Nell recovered broke the curse of the Pale Sovereign and saved 20 hull.'], [undefined, undefined, 'fell', /^Her curse fell on our .*: −20 hull\.$/, null],
    ] as const) {
      const run = atBoss(22, bell), fight = play(run, orders as Orders); expect([end, fight.c.result, fight.c.curse?.end]).toEqual([end, 'win', end]); settle(run, fight);
      expect(run.gold).toBe(25 + 65); expect(run.terminalOutcome).toBe('win'); expect(lines(run, log)).toHaveLength(1); expect(lines(run, /curse/)).toHaveLength(1); expect(lines(run, /^Sank .* Plundered 65 gold/)).toHaveLength(1);
      expect(run.bell).toEqual(bell && { ...bell, spent: true }); if (highlight) expect(recapOf(run)!.highlight).toBe(highlight);
    }
  });
  it('a bell nobody rang is still there afterwards, and a spent one is not brought to the fight', () => {
    const run = atBoss(22, BELL), fight = play(run, guard); settle(run, fight); expect(run.bell).toEqual(BELL);
    expect(openBattle(atBoss(22, { ...BELL, spent: true }), true).bell).toBeUndefined(); expect(openBattle(atBoss(22), true).bell).toBeUndefined();
  });
  it('a defeat after the curse says what it cost, and what a bell had saved', () => {
    for (const bell of [undefined, BELL]) {
      const run = atBoss(22, bell), fight = play(run, bell ? ringBell as unknown as Orders : undefined, c => !!c.curse?.end); fight.c.player.hull = 0; step(fight.c, .1); settle(run, fight);
      expect(run.terminalOutcome).toBe('lose'); expect(run.gold).toBe(25); expect(run.journal.at(-1)).toBe('The Wayward sank to The Pale Sovereign');
      expect(run.journal.at(-2)).toMatch(bell ? /^The bell Nell recovered broke her curse .* saved 20 hull\.$/ : /^Her curse fell on our .*: −20 hull\.$/); expect(run.bell?.spent).toBe(bell && true);
      expect(/ A curse had cost her 20 hull\./.test(recapOf(run)!.why)).toBe(!bell);
    }
  });
  it('a ship sunk while the curse still runs takes it down with her, whichever sinks, and when both do', () => {
    for (const [ours, hers, result] of [[90, 0, 'win'], [0, 30, 'lose'], [0, 0, 'lose']] as const) {
      const run = atBoss(), fight = play(run, undefined, c => !!liveCurse(c)); fight.c.player.hull = ours; fight.c.enemy.hull = hers; step(fight.c, .1);
      expect(fight.c.result).toBe(result); settle(run, fight); expect(lines(run, /^Her curse never fell\.$/)).toHaveLength(1); expect(run.player.hull).toBe(ours); expect(run.gold).toBe(result === 'win' ? 90 : 25);
    }
  });
  it('a reload in the middle opens the same fight, with the same curse and the bell unspent', () => {
    const run = atBoss(), before = snapshotRun(run); const first = play(run, undefined, c => c.curse?.end === undefined && !!c.curse && c.curse.seconds < 10);
    const loaded = parseSave(JSON.stringify(before)); if (loaded.status !== 'ok') throw new Error(loaded.status);
    const again = hydrateRun(loaded.data), second = play(again, undefined, c => !!c.curse && c.curse.seconds < 10);
    expect(second.c.curse).toEqual(first.c.curse); expect(second.c.elapsed).toBe(first.c.elapsed); expect(second.c.player).toEqual(first.c.player); expect(second.c.enemy).toEqual(first.c.enemy);
  });
  it('remembers that its tip was answered; a save from before there was one shows it, and a broken one is refused', () => {
    const run = createRun(7), old = snapshotRun(run)!, load = (tutorial: object) => parseSave(JSON.stringify({ ...old, tutorial: { ...old.tutorial, ...tutorial } }));
    const plain = load({}); expect(plain.status === 'ok' && hydrateRun(plain.data).tutorial.curse).toBeUndefined(); const seen = load({ curse: true }); expect(seen.status === 'ok' && hydrateRun(seen.data).tutorial.curse).toBe(true);
    expect(load({ curse: 'yes' }).status).not.toBe('ok'); run.tutorial.curse = true; expect(snapshotRun(run)!.tutorial.curse).toBe(true);
  });
});

describe('the curse in the benchmark', () => {
  const seeds = [1, 2, 3, 4, 5, 6], of = (id: string) => POLICIES.find(p => p.id === id)!;
  it('compares with the fight there was, and each answer ends as it says', () => {
    const rows = (['before', 'ignored', 'defended', 'seized', 'bell'] as const).map(answer => curseRow('old-watch', () => of('original-stations'), answer, seeds)), [before, ignored, ...sensible] = rows;
    expect(before.spoken).toBe(0); expect(ignored.ends).toEqual({ fell: 6 }); expect(sensible.map(r => r.ends)).toEqual([{ defended: 6 }, { seized: 6 }, { bell: 6 }]);
    expect(ignored.hullLoss - before.hullLoss).toBeGreaterThan(10); for (const row of sensible) expect(Math.abs(row.hullLoss - before.hullLoss)).toBeLessThan(10);
    // The voyage table gives no order for it, so there it is ignored.
    const plain = seeds.map(seed => runVoyage(seed, of('original-stations')).fights.at(-1)!.hullLoss); expect(Math.round(plain.reduce((a, b) => a + b) / 6 * 10) / 10).toBe(ignored.hullLoss);
  }, 60_000);
});
