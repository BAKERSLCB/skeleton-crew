import { expect } from 'vitest';
import { nodeAt, passages } from '../chart';
import { step } from '../combat';
import type { RunState } from '../contracts';
import { enemyAt, enemyOf } from '../profiles';
import { commitJump, completeVisit, createRun } from '../run';
import { openBattle } from '../spoils';

/** A voyage at the salvage rig, with a depth-2 fight behind it. `ashore` is what the captain does at Lantern Cay on the way. */
export function atRig(seed = 22, ashore?: (run: RunState) => void): RunState {
  const run = createRun(seed), sail = (to: string) => { expect(commitJump(run, to).ok).toBe(true); };
  for (let guard = 0; guard < 6 && nodeAt(run.chart, run.currentNode)!.depth < 4; guard++) {
    const next = passages(run.chart, run.currentNode).map(e => nodeAt(run.chart, e.to)!), reaches = (id: string) => passages(run.chart, id).some(e => nodeAt(run.chart, e.to)!.kind === 'battle');
    sail((next.find(n => n.depth === 4 && n.kind === 'battle') ?? (ashore && next.find(n => n.kind === 'port')) ?? next.find(n => n.depth !== 3 || reaches(n.id)) ?? next[0]).id);
    if (nodeAt(run.chart, run.currentNode)!.depth === 4) break;
    if (run.screen === 'port') ashore?.(run);
    if (run.screen === 'battle') { const c = openBattle(run, false); expect(enemyOf(c)).toBe('black-fin'); c.enemy.hull = 0; c.paused = false; step(c, .1); completeVisit(run, run.activeVisit!.id, { kind: 'battle', combat: c }); }
    else completeVisit(run, run.activeVisit!.id, run.screen === 'port' ? { kind: 'port' } : { kind: 'encounter', choice: 1 });
  }
  expect(enemyAt(nodeAt(run.chart, run.currentNode)!)).toBe('salvage'); return run;
}
