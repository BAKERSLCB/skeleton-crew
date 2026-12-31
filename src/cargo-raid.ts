/** The fleet's pay chest (#122). A raid ends when the carrier gets back. A voyage keeps fighting for its usual spoils. */
import { conscious, occupants, stationary } from './boarding';
import { isBound, stateOf } from './captives';
import type { Combat, Pirate } from './combat';
import { planOf } from './plans';

export const CARGO = { seconds: 1, gold: 20 } as const;
export const hasChest = (leg: number) => leg === 3 || leg === 5;
export const RAID_KEY = 'skeleton-crew.fleet-raid';
export type Chest =
  | { state: 'hold' }
  | { state: 'opening'; by: string; progress: number }
  | { state: 'carried' | 'home'; by: string };
export interface CargoRaid { kind: 'heist' | 'bonus'; chest: Chest }
export const heist = (c: Combat) => c.raid?.kind === 'heist';
/** The plan names a particular Cargo room even when there are two. */
export const chestRoom = (c: Combat) => planOf(c.enemy).haven;
export const carrier = (c: Combat) => {
  const z = c.raid?.chest;
  return z && z.state !== 'hold' ? c.player.crew.find(p => p.id === z.by) : undefined;
};

/** Delivery survives its carrier falling, boarding again or leaving in the boat during a revolt. */
export function deliveredBy(c: Combat, chest = c.raid?.chest) {
  if (chest?.state !== 'home') return;
  const p = c.player.crew.find(q => q.id === chest.by);
  if (p) return isBound(p) ? undefined : p;
  return c.revolt?.gone.find(g => g.id === chest.by && (!g.story || stateOf(g.story) === 'joined'));
}

/** Just as at the rail, one guard can keep one thief busy. A hand passing through never opens a chest. */
export function atChest(c: Combat) {
  const here = occupants(c, 'enemy', chestRoom(c)).filter(p => conscious(p) && stationary(p) && !p.transit && !isBound(p));
  const guards = here.filter(p => p.faction === 'enemy'), party = here.filter(p => p.faction === 'player');
  return { guards, party };
}
const fittest = (a: Pirate, b: Pirate) => b.health - a.health || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** A walking order can interrupt a pickup while paused. A preview shares everything except the top level of Combat. */
export function interruptChest(c: Combat, p: Pirate) {
  const raid = c.raid;
  if (raid?.chest.state === 'opening' && raid.chest.by === p.id) c.raid = { kind: raid.kind, chest: { state: 'hold' } };
}

/** After all damage this tick, before any victory rescue. Neither the nearer end of a severed rope nor a wreck counts. */
export function stepChest(c: Combat, dt: number) {
  const raid = c.raid;
  if (!raid || c.result || c.paused || dt <= 0 || c.player.hull <= 0 || c.enemy.hull <= 0) return;
  const chest = raid.chest;
  if (chest.state === 'home') return;
  if (chest.state === 'carried') {
    const p = carrier(c);
    if (!p || !conscious(p)) {
      raid.chest = { state: 'hold' };
      c.events.push('The carrier fell. The chest is back in Cargo.');
    } else if (p.shipId === 'player' && !p.transit) {
      raid.chest = { state: 'home', by: p.id };
      c.events.push(p.name + ' brought the pay chest home.');
    }
    return;
  }
  const { party, guards } = atChest(c);
  if (party.length <= guards.length) {
    if (chest.state === 'opening') raid.chest = { state: 'hold' };
    return;
  }
  const same = chest.state === 'opening' && party.find(p => p.id === chest.by);
  const by = same || party.sort(fittest)[0];
  const progress = (same && chest.state === 'opening' ? chest.progress : 0) + dt;
  if (progress + 1e-8 < CARGO.seconds) raid.chest = { state: 'opening', by: by.id, progress };
  else {
    raid.chest = { state: 'carried', by: by.id };
    c.events.push(by.name + ' has the pay chest. Bring it home!');
  }
}
