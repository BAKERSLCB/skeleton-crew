/** The captain's question in #122. What if everybody ran to Cargo as soon as they saw the hook?
 * Replace the assignment of jobs for one replay only. The AI still issues the orders, and walking,
 * fighting, gunnery and sailing all run on the real battle clock. */
import { describe, expect, it, vi } from 'vitest';
import { conscious, occupants } from '../boarding';
import { chestRoom } from '../cargo-raid';
import { operator } from '../duty';
import * as duty from '../enemy-crew';
import { createHeist } from '../fleet-battle';
import { planOf } from '../plans';
import { advance, STEP } from './cruise-battle';
import { applyOrder } from './orders';

function attack(allHands: boolean) {
  const c = createHeist('brigantine'), plan = planOf(c.enemy);
  const usual = duty.enemyJobs;
  const changed = allHands && vi.spyOn(duty, 'enemyJobs').mockImplementation((state, weights) => {
    const jobs = usual(state, weights);
    if ([...jobs.values()].some(j => j.kind === 'repel')) {
      for (const p of occupants(state, 'enemy')) if (p.faction === 'enemy' && conscious(p)) {
        jobs.set(p, { kind: 'repel', room: chestRoom(state) });
      }
    }
    return jobs;
  });
  const ids = ['nell', 'vesper'], party = c.player.crew.filter(p => ids.includes(p.id));
  let most = 0, abandoned = 0;
  try {
    applyOrder(c, ids, { kind: 'board', space: chestRoom(c) });
    for (let i = 0; i < 60 / STEP && !c.result; i++) {
      if (i % 10 === 0 && c.raid!.chest.state === 'carried' && party.some(p => !p.transit && p.shipId === 'enemy')) {
        applyOrder(c, ids, { kind: 'retreat' });
      }
      advance(c);
      if (c.result) break;
      most = Math.max(most, c.enemy.crew.filter(p => conscious(p) && p.shipId === 'enemy' && !p.transit && p.job?.kind === 'repel').length);
      if (!operator(c, 'enemy', plan.helm!) && !plan.stations.cannons.some(id => operator(c, 'enemy', id))) abandoned += STEP;
      if (!party.some(conscious)) break;
    }
    return { most, abandoned, elapsed: c.elapsed, survivors: c.enemy.crew.filter(conscious).length,
      thieves: party.filter(conscious).length, result: c.result, chest: c.raid!.chest.state };
  } finally { if (changed) changed.mockRestore(); }
}

describe('the cost of an all-hands defence', () => {
  it('can stop a small party by leaving the wheel and every gun empty', () => {
    const rush = attack(true);
    expect(rush).toMatchObject({ most: 10, thieves: 0, survivors: 10, chest: 'hold', result: null });
    expect(rush.elapsed).toBeCloseTo(27.6);
    expect(rush.abandoned).toBeCloseTo(11.7);
    expect(attack(false)).toMatchObject({ most: 3, abandoned: 0, survivors: 10, thieves: 2, chest: 'home', result: 'win' });
  });
});
