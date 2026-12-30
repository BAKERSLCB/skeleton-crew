import type { ShipId } from '../boarding';
import { ENEMY_WARD, SYSTEMS, type Combat } from '../combat';
import { taskOf } from '../duty';
import { bayState, type BayState } from '../explore/bay-state';
import { planOf } from '../plans';

/** Seconds since this gun fired, or null. */
export type Recoil = (ship: ShipId, gun: number) => number | null;

/** What the artwork needs to know about every room of one ship. It only reads the battle. */
export function roomStates(c: Combat, id: ShipId, recoil: Recoil = () => null): BayState[] {
  const ship = c[id], { stations } = planOf(ship), jobs = new Map<number, Set<string>>();
  for (const p of [...c.player.crew, ...c.enemy.crew]) {
    if (p.shipId !== id) continue;
    const task = taskOf(c, p);
    if (task) jobs.set(p.room, (jobs.get(p.room) ?? new Set()).add(task));
  }
  const ward = ship.ward / (id === 'enemy' ? ENEMY_WARD : c.modifiers.wardCapacity || 1);
  return ship.rooms.map((r, space) => {
    const here = jobs.get(space), system = SYSTEMS.find(s => stations[s].includes(space)), gun = ship.guns?.find(g => g.space === space), iron = ship.harpoons?.find(h => h.space === space);
    return bayState({
      health: r.health, fire: r.fire, water: r.water, breach: r.breach,
      captured: c.boarding.capture[id][space].captured, staffed: !!here?.has('work'),
      powered: !system || ship.power[system] > 0,
      charge: (gun ?? iron)?.charge, recoil: gun ? recoil(id, space) : null, ward,
      healing: !!here?.has('heal'), mending: !!here && ['repair', 'breach'].some(job => here.has(job)),
    });
  });
}
