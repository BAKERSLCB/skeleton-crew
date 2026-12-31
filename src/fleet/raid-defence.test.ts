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

type Defence = 'cargo' | 'rail' | 'chase';
function sendEveryone(defence: Defence) {
  const usual = duty.enemyJobs;
  return vi.spyOn(duty, 'enemyJobs').mockImplementation((state, weights) => {
    const jobs = usual(state, weights);
    // Chasing starts only when the chest moves. Until then the normal guard and counterattack apply.
    const chase = state.raid?.chest.state === 'carried' ? carrier(state)?.room : undefined;
    const room = defence === 'chase' ? chase : defence === 'rail' ? planOf(state.enemy).rail : chestRoom(state);
    // Keep even the final helmsman and gunner fighting as long as there is a living invader.
    const aboard = occupants(state, 'enemy').filter(conscious);
    if (room !== undefined && ([...jobs.values()].some(j => j.kind === 'repel') || aboard.some(p => p.faction === 'player'))) {
      for (const p of aboard) if (p.faction === 'enemy') {
        jobs.set(p, { kind: 'repel', room });
      }
    }
    return jobs;
  });
}
function attack(defence: 'split' | Defence, target: 'chest' | 'helm' = 'chest') {
  const c = createHeist('brigantine'), plan = planOf(c.enemy);
  const changed = defence !== 'split' && sendEveryone(defence);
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

/** Same ships and same fight until Fox takes the chest. Change only when the captain calls everyone home. */
function allAboard(waitForWipe: boolean) {
  const c = createHeist('galleon'), changed = sendEveryone('cargo');
  const hands = () => c.player.crew.filter(conscious), guards = () => c.enemy.crew.filter(conscious);
  let taken = 0, wiped = 0, drops = 0;
  try {
    const out = applyOrder(c, hands().map(p => p.id), { kind: 'board', space: chestRoom(c) });
    expect(out.filter(p => p.ok)).toHaveLength(14);
    for (let tick = 1; tick <= 100 / STEP && !c.result; tick++) {
      const before = c.raid!.chest.state;
      advance(c);
      const chest = c.raid!.chest;
      if (before === 'carried' && chest.state === 'hold') drops++;
      if (!taken && chest.state === 'carried') taken = tick;
      if (!wiped && !guards().length) {
        wiped = tick;
        expect(c.result).toBeNull();
        expect(chest.state).toBe('carried');
        expect(carrier(c)?.shipId).toBe('enemy');
      }
      const recall = waitForWipe ? wiped && wiped + 2 / STEP : taken && taken + 1 / STEP;
      if (tick !== recall) continue;
      const ashore = hands().filter(p => p.shipId === 'enemy' && !p.transit);
      const orders = applyOrder(c, ashore.map(p => p.id), { kind: 'retreat' });
      expect(orders.some(r => r.ok && r.id === carrier(c)?.id)).toBe(true);
    }
    return { result: c.result, chest: c.raid!.chest.state, name: carrier(c)?.name, drops,
      wiped: Number((wiped * STEP).toFixed(1)), home: Number(c.elapsed.toFixed(1)),
      hands: hands().length, guards: guards().length };
  } finally { changed.mockRestore(); }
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

  it('can lose all ten defenders to a galleon and still require a living thief to get home', () => {
    expect(allAboard(false)).toEqual({ result: 'win', chest: 'home', name: 'Fox', drops: 0, wiped: 0, home: 55.2, hands: 7, guards: 7 });
    expect(allAboard(true)).toEqual({ result: 'win', chest: 'home', name: 'Moss', drops: 2, wiped: 69.7, home: 82.6, hands: 3, guards: 0 });
  });
});
