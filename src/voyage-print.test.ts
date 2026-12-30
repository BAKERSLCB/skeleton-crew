import { expect, it } from 'vitest';
import { queueBoard, queueRetreat } from './boarding';
import { createCombat, makeShip, moveCrew, seeded, step } from './combat';
import { cuesSince } from './cues';
import { systemInfo } from './readouts';
import { playerThreats, threatText } from './threats';

/**
 * The public voyage never changes with the fleet's rules: same rolls, same state, same words. The number is a
 * fingerprint of twelve voyage battles taken before sails and deck mounts were added (#74, #75).
 */
it('the voyage plays to the last bit as it did before the fleet had canvas and harpoons', () => {
  let print = 0x811c9dc5;
  const add = (text: string) => { for (let i = 0; i < text.length; i++) print = Math.imul(print ^ text.charCodeAt(i), 0x01000193); };
  for (const expanded of [false, true]) for (const ghost of [false, true]) for (const seed of [3, 9, 27]) {
    const ship = makeShip(); if (expanded) ship.expanded = true;
    const c = createCombat(ship, ghost, seeded(seed)); c.paused = false;
    for (let i = 0; i < 1200 && !c.result; i++) {
      if (i === 40) queueBoard(c, 'rook', 2);
      if (i === 300) queueRetreat(c, 'rook');
      if (i === 200) c.target = 2;
      if (i === 90) moveCrew(c.player, 1, 2);
      step(c, .1);
      if (i % 25 === 0) add(playerThreats(c).map(threatText).join() + systemInfo(c, 'sails') + systemInfo(c, 'cannons'));
    }
    add(JSON.stringify({ ...c, rng: c.rng.state!() }) + JSON.stringify(cuesSince(c, 0)));
  }
  expect(print >>> 0).toBe(3053133836);
});
