import { seeded, type Pirate } from './combat';
import { ensureRecords } from './crew-memory';
import { crewCapacity, VOYAGE_CAPACITY } from './roster';
import { nodeAt } from './chart';
import type { RunState, CommandResult } from './contracts';
import { ownsWeapon } from './arsenal';
import { CHARMS, WEAPONS, type CharmId, type Weapon } from './equipment';
import { hullGainText, hullText } from './text';

export const PORT = { repairPrice: 15, repairHull: 30, recruitPrice: 40, capacity: VOYAGE_CAPACITY, charmSlots: 2, recruitHealth: 100, recruitMorale: 75, recruitRoom: 5 } as const;
export type ItemId = 'repair' | 'recruit-gunner' | 'recruit-mender' | 'chainshot' | CharmId;
export interface PortItem { id: ItemId; name: string; price: number; description: string; recruit?: Pirate }
export interface PortStock { seed: number; nodeId: string; items: PortItem[]; sold: ItemId[] }
export type PurchaseQuote = { ok: false; reason: string } | { ok: true; item: PortItem; price: number; effect: string; hullGain: number };
const per = ({ damage, reload }: Weapon) => `${damage} hull every ${reload}s`;
/** What it is for and what it costs, in the three lines a low phone has room for. weapon-comparison.test.ts holds it to matched seeds. */
const CHAINSHOT_TEXT = `A hit past the ward stops a system for ${WEAPONS.chainshot.jam}s. That saves hull at the Pale Sovereign’s Cannons, but takes a quarter longer. Otherwise Roundshot is usually better. ${per(WEAPONS.chainshot)}, not ${per(WEAPONS.roundshot).replace(' hull', '')}.`;
const recruitId = (seed: number, nodeId: string, trait: Pirate['trait']) => `recruit:${seed}:${nodeId}:${trait}`;
function nameSeed(seed: number, nodeId: string) {
  let hash = seed | 0;
  for (const char of nodeId) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}
export function createPortStock(seed: number, nodeId: string, expanded = false): PortStock {
  const rng = seeded(nameSeed(seed, nodeId));
  const names = [['Flint', 'Ash', 'Reef', 'Pike'], ['Mara', 'Wren', 'Tansy', 'Briar']];
  const recruits: PortItem[] = (['Gunner', 'Mender'] as const).map((trait, i) => {
    const name = names[i][Math.floor(rng() * names[i].length)];
    return { id: i === 0 ? 'recruit-gunner' : 'recruit-mender', name: `Recruit ${name}`, price: PORT.recruitPrice,
      description: `${trait} · 100 HP / 75 morale. Joins your crew in home Quarters. Counts toward the ${crewCapacity({ expanded })}-pirate limit, including incapacitated crew.`,
      recruit: { id: recruitId(seed, nodeId, trait), faction: 'player', shipId: 'player', transit: null, name, trait, room: PORT.recruitRoom, destination: PORT.recruitRoom, travel: 0, health: PORT.recruitHealth, morale: PORT.recruitMorale } };
  });
  return { seed, nodeId, sold: [], items: [
    { id: 'repair', name: 'Oak & pitch', price: PORT.repairPrice, description: 'Repair up to 30 hull, capped at maximum hull. Fixed price of 15 gold, including partial repairs. Unlimited stock.' },
    ...recruits,
    { id: 'chainshot', name: 'Chainshot cannon', price: WEAPONS.chainshot.price, description: CHAINSHOT_TEXT },
    { id: 'shipwrights-knot', name: CHARMS['shipwrights-knot'].name, price: CHARMS['shipwrights-knot'].price, description: 'Auto-equips in one of two charm slots. Friendly crew extinguish fires, seal breaches and repair rooms 20% faster on their home ship. No bonus to hull repair, movement or melee.' },
    { id: 'witchglass', name: CHARMS.witchglass.name, price: CHARMS.witchglass.price, description: 'Auto-equips in one of two charm slots. Ward capacity 12 → 16; recharge rate unchanged. Does not refill ward now. Next combat starts at the new capacity.' },
  ] };
}
export function isPortStock(value: unknown): value is PortStock {
  return !!value && typeof value === 'object' && 'items' in value && Array.isArray(value.items) && 'sold' in value && Array.isArray(value.sold) && 'seed' in value && 'nodeId' in value;
}
const repairText = (before: number, after: number, max: number, price: number) => `${hullGainText(before, after, max)} (${hullText(before, max)} → ${hullText(after, max)}/${max}). Fixed price: ${price} gold.`;
export function quotePurchase(run: RunState, value: unknown, itemId: string): PurchaseQuote {
  if (!isPortStock(value) || run.screen !== 'port' || run.terminalOutcome || run.pendingTransition || !run.activeVisit || run.activeVisit.stock !== value || run.activeVisit.nodeId !== value.nodeId || run.currentNode !== value.nodeId || run.seed !== value.seed || nodeAt(run.chart, value.nodeId)?.kind !== 'port' || run.clearedNodeIds.includes(value.nodeId)) return { ok: false, reason: 'Port visit unavailable' };
  const item = value.items.find(item => item.id === itemId);
  if (!item) return { ok: false, reason: 'Item unavailable' };
  if (value.sold.includes(item.id)) return { ok: false, reason: 'Sold out' };
  const hullGain = item.id === 'repair' ? Math.min(PORT.repairHull, Math.max(0, run.player.maxHull - run.player.hull)) : 0;
  if (item.id === 'repair' && hullGain <= 0) return { ok: false, reason: 'Hull full' };
  const capacity = crewCapacity(run.player);
  if (item.recruit && run.player.crew.length >= capacity) return { ok: false, reason: 'Crew full' };
  if (item.recruit && run.player.crew.some(p => p.id === item.recruit!.id)) return { ok: false, reason: 'Already recruited' };
  if (item.recruit && item.recruit.id !== recruitId(run.seed, run.currentNode, item.recruit.trait)) return { ok: false, reason: 'Recruit unavailable' };
  if (item.id === 'chainshot' && ownsWeapon(run.equipment, 'chainshot')) return { ok: false, reason: 'Already owned' };
  if (item.id === 'shipwrights-knot' || item.id === 'witchglass') {
    if (run.equipment.charms.includes(item.id)) return { ok: false, reason: 'Already owned' };
    if (run.equipment.charms.length >= PORT.charmSlots) return { ok: false, reason: 'Charm slots full' };
  }
  if (run.gold < item.price) return { ok: false, reason: `Need ${item.price - run.gold} more gold` };
  const effect = item.id === 'repair' ? repairText(run.player.hull, run.player.hull + hullGain, run.player.maxHull, item.price) : item.recruit ? `${item.recruit.name} joins as ${item.recruit.trait}. Crew ${run.player.crew.length} → ${run.player.crew.length + 1}/${capacity}.` : item.id === 'chainshot' ? 'You keep Roundshot. Load either before a fight, free.' : `Equip ${item.name}. Charm slots ${run.equipment.charms.length + 1}/2.`;
  return { ok: true, item, price: item.price, effect, hullGain };
}
export function purchase(run: RunState, value: unknown, itemId: string): CommandResult {
  const quote = quotePurchase(run, value, itemId);
  if (!quote.ok) return quote;
  const stock = value as PortStock, { item } = quote;
  // Revalidation above is synchronous: debit, benefit and discrete stock commit together.
  run.gold -= quote.price;
  if (item.id === 'repair') run.player.hull += quote.hullGain;
  else if (item.recruit) { run.player.crew.push({ ...item.recruit }); ensureRecords(run); }
  else if (item.id === 'chainshot') run.equipment.weapon = 'chainshot';
  else run.equipment.charms.push(item.id as CharmId);
  if (item.id !== 'repair') stock.sold.push(item.id);
  run.journal.push(`Lantern Cay: bought ${item.name} for ${quote.price} gold. ${quote.effect}`);
  return { ok: true };
}
