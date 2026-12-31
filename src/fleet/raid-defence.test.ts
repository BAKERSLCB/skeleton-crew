/** The captain's question in #122. What if everybody ran to stop the thieves?
 * Replace the assignment of jobs for one replay only. The AI still issues the orders, and walking,
 * fighting, gunnery and sailing all run on the real battle clock. */
import { describe, expect, it, vi } from 'vitest';
import { conscious, occupants } from '../boarding';
import { carrier, chestRoom } from '../cargo-raid';
import { operator } from '../duty';
import * as duty from '../enemy-crew';
import { createHeist } from '../fleet-battle';
import { planOf } from '../plans';
import { advance, STEP } from './cruise-battle';
import { applyOrder } from './orders';

function attack(defence: 'split' | 'cargo' | 'rail' | 'chase', target: 'chest' | 'helm' = 'chest') {
  const c = createHeist('brigantine'), plan = planOf(c.enemy);
  const usual = duty.enemyJobs;
  const changed = defence !== 'split' && vi.spyOn(duty, 'enemyJobs').mockImplementation((state, weights) => {
    const jobs = usual(state, weights);
    // Chasing starts only when the chest moves. Until then the normal guard and counterattack apply.
    const chase = state.raid?.chest.state === 'carried' ? carrier(state)?.room : undefined;
    const room = defence === 'chase' ? chase : defence === 'rail' ? planOf(state.enemy).rail : chestRoom(state);
    if (room !== undefined && [...jobs.values()].some(j => j.kind === 'repel')) {
      for (const p of occupants(state, 'enemy')) if (p.faction === 'enemy' && conscious(p)) {
        jobs.set(p, { kind: 'repel', room });
      }
    }
    return jobs;
  });
  const ids = ['nell', 'vesper'], party = c.player.crew.filter(p => ids.includes(p.id));
  let most = 0, abandoned = 0;
  try {
    applyOrder(c, ids, { kind: 'board', space: target === 'helm' ? plan.helm! : chestRoom(c) });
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
      thieves: party.filter(conscious).length, result: c.result, chest: c.raid!.chest.state,
      helmTaken: c.boarding.capture.enemy[plan.helm!].captured };
  } finally { if (changed) changed.mockRestore(); }
}

describe('the cost of an all-hands defence', () => {
  it('can stop a small party by leaving the wheel and every gun empty', () => {
    const rush = attack('cargo');
    expect(rush).toMatchObject({ most: 10, thieves: 0, survivors: 10, chest: 'hold', result: null });
    expect(rush.elapsed).toBeCloseTo(27.6);
    expect(rush.abandoned).toBeCloseTo(11.7);
    expect(attack('split')).toMatchObject({ most: 3, abandoned: 0, survivors: 10, thieves: 2, chest: 'home', result: 'win' });
  });

  it('can stop the landing at the rail, but a mass pursuit after pickup comes too late', () => {
    expect(attack('rail')).toMatchObject({ most: 10, thieves: 0, survivors: 10, chest: 'hold' });
    expect(attack('chase')).toMatchObject({ most: 8, thieves: 2, chest: 'home', result: 'win' });
  });

  it('gives away the helm if the captain guesses the wrong target', () => {
    expect(attack('cargo', 'helm')).toMatchObject({ helmTaken: true, thieves: 2, chest: 'hold', result: null });
    expect(attack('split', 'helm')).toMatchObject({ helmTaken: false, thieves: 0, chest: 'hold', result: null });
  });
});
