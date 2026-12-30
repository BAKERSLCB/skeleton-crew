import { describe, expect, it } from 'vitest';
import { queueBoard } from '../boarding';
import { step, type Combat } from '../combat';
import { createFleetCombat, makeFleetShip } from '../fleet-battle';
import { fireHarpoon } from '../harpoon';
import { helmStatus } from '../helm';
import { planOf } from '../plans';
import { ashore, cutLabel, cutWarning, orderCut } from './words';

/** Quiet ships close enough to board. Each name in `sent` stands at a rail with a hook to throw. */
const fight = (harpooned: boolean, ...sent: string[]) => {
  const c = createFleetCombat(makeFleetShip('brigantine'), { enemy: 'brigantine' }); c.paused = false; c.boarding.aiEnabled = false; c.helm!.gap = 300;
  for (const ship of [c.player, c.enemy]) ship.power = { cannons: 0, ward: 0, sails: 0, pumps: 0 };
  if (harpooned) { const iron = c.enemy.harpoons![0]; iron.charge = 1; expect(fireHarpoon(c, 'enemy', iron.space).ok).toBe(true); while (iron.shot) step(c, .1); }
  for (const p of [...c.player.crew, ...c.enemy.crew]) if (sent.includes(p.id)) { const { rail } = planOf(c[p.faction]); Object.assign(p, { room: rail, destination: rail, travel: 0 }); expect(queueBoard(c, p.id, 1).ok).toBe(true); }
  for (let i = 0; i < 5; i++) step(c, .1);
  return c;
};
const label = (c: Combat) => cutLabel(helmStatus(c, 'player')!);

describe('what the Cut button says', () => {
  it('names the enemy’s line, then counts down', () => {
    const c = fight(true, 'nell');
    expect(label(c)).toBe('Cut theirs');
    expect(orderCut(c)).toBe('Cutting their harpoon line · Stay at the wheel');
    expect(label(c)).toBe('Cutting 4s');
    expect(c.player.crew.find(p => p.id === 'nell')!.transit?.phase).toBe('attachment');
  });
  it('says so when it would cut our own, and who that turns back', () => {
    const one = fight(false, 'nell'), many = fight(false, 'nell', 'vesper');
    expect(label(one)).toBe('Cut ours'); expect(cutWarning(one)).toBe('This calls Nell back'); expect(orderCut(one)).toBe('Our line is cut · Nell turns back'); expect(label(one)).toBe('Cut line');
    expect(orderCut(many)).toBe('Our line is cut · Nell and Vesper turn back');
  });
  it('leaves out whoever is far enough over to land', () => {
    const c = fight(false, 'nell', 'vesper'), nell = c.player.crew.find(p => p.id === 'nell')!;
    while (nell.transit?.phase !== 'crossing' || nell.transit.remaining > 1.4) step(c, .1);
    expect(orderCut(c)).toBe('Our line is cut · Vesper turns back');
  });
  it('names a hook it can cut while the harpoon is still being cut', () => {
    const c = fight(false, 'enemy-1'); expect(label(c)).toBe('Cut theirs'); expect(orderCut(c)).toBe('Their hook is cut');
    const d = fight(true); orderCut(d); d.boarding.hooks.enemy.cooldown = 0;
    const raider = d.enemy.crew[1], { rail } = planOf(d.enemy); Object.assign(raider, { room: rail, destination: rail, travel: 0 }); queueBoard(d, raider.id, 1); for (let i = 0; i < 5; i++) step(d, .1);
    expect(label(d)).toBe('Cut hook'); expect(orderCut(d)).toBe('Their hook is cut · Still cutting their harpoon line'); expect(label(d)).toMatch(/^Cutting \ds$/);
  });
});
describe('who was over there at the end', () => {
  const over = (result: 'win' | 'lose', ...ids: string[]) => {
    const c = fight(false); for (const p of c.player.crew) if (ids.includes(p.id)) Object.assign(p, { shipId: 'enemy', room: 1, destination: 1, travel: 0 });
    c[result === 'win' ? 'enemy' : 'player'].hull = 0; step(c, .1); expect(c.result).toBe(result);
    return ashore(c);
  };
  it('does not sink those who stand on the ship still afloat', () => {
    expect(over('lose', 'nell', 'vesper')).toMatch(/^(Nell and Vesper|Vesper and Nell) are lost aboard the Black Fin$/);
    expect(over('lose', 'nell')).toBe('Nell is lost aboard the Black Fin');
  });
  it('brings them back after a win, and names nobody when all are aboard', () => { expect([over('win', 'nell'), over('win')]).toEqual(['Nell comes back aboard', '']); });
});
