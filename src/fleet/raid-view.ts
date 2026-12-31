/** The raid uses the same Board order, rail and return trip as any other party.
 * This readout belongs to the chest, even when the captain has deselected the carrier. */
import { atChest, CARGO, carrier, chestRoom, heist } from '../cargo-raid';
import type { Combat, Pirate } from '../combat';
import { escapeText, inBoardingRange } from '../helm';
import { art } from '../horizon/icons';
import { planOf, spaceName } from '../plans';
import { duty, safe } from './crew-list';
import { abroad, landing, mission, rangeText, type OrderLine } from './mission';
import { previewOrder } from './orders';
import { chestIcon } from './raid-art';
import { labelOf } from './roster';
import { names } from './words';

export type Report = OrderLine & { action?: 'muster' | 'recall'; prize?: boolean };
export const chestWaiting = (c: Combat) => c.raid?.chest.state === 'hold' || c.raid?.chest.state === 'opening';
export const chestHere = (c: Combat, room: number) => chestWaiting(c) && room === chestRoom(c);
const largePrize = (c: Combat) => c.raid?.kind === 'bonus' && c.enemy.hullClass === 'galleon';
export const holdName = (c: Combat) => spaceName(c.enemy, chestRoom(c));
export const ashoreRaiders = (c: Combat) => c.player.crew.filter(p => p.health > 0 && p.shipId === 'enemy' && !p.transit);

/** Check actual orders, including refusal, before offering anyone. Never volunteer a pirate who already set off. */
export function candidates(c: Combat) {
  const here = c.player.crew.filter(p => !abroad(p) && p.health > 0);
  const { people } = previewOrder(c, here.map(p => p.id), { kind: 'board', space: chestRoom(c) });
  const ready = new Set(people.filter(p => p.ok).map(p => p.id));
  return here.filter(p => ready.has(p.id));
}
export function suggestParty(c: Combat, ready: Pirate[], picked: string[]): string[] {
  const chosen = ready.filter(p => picked.includes(p.id));
  if (chosen.length) return chosen.map(p => p.id);
  const plan = planOf(c.player);
  // Keep the wheel crewed. Prefer a spare hand to a working gunner even on ships with several batteries.
  const gun = (p: Pirate) => Number(plan.stations.cannons.includes(p.destination));
  const crew = ready.filter(p => p.destination !== plan.helm)
    .sort((a, b) => gun(a) - gun(b) || b.health - a.health);
  // The galleon's three defenders can pin a pair at the rail. Leave a gunner home if possible.
  const size = largePrize(c) ? Math.max(2, Math.min(5, crew.length - 1)) : 2;
  return crew.slice(0, size).map(p => p.id);
}
export function musterMarkup(c: Combat, ready: Pirate[], chosen: string[]) {
  const goal = heist(c) ? 'Get the chest home to win.' : `Get it home, then win for +${CARGO.gold} gold.`;
  const tip = largePrize(c) ? 'Expect a fight at the galleon’s rail. Send enough to get past the guards.' :
    `One pirate per guard, plus a free hand to grab the chest in ${CARGO.seconds}s.`;
  const tiles = ready.map(p => {
    const task = duty(c, p.id).replace(' · standing by', ''), hp = Math.ceil(p.health);
    return `<button data-raider="${safe(p.id)}" aria-pressed="${chosen.includes(p.id)}"><canvas width="84" height="84"></canvas><span><strong>${safe(labelOf(c, p))}</strong><small>${safe(task)}</small><span class="meter" role="img" aria-label="${hp}% health"><i style="width:${hp}%"></i></span></span></button>`;
  });
  return `<div id="brief">${chestIcon}<span><strong>${holdName(c)}</strong> ${tip} ${goal}</span></div>` +
    (tiles.length ? `<div id="muster">${tiles.join('')}</div><div id="send">
      <span id="pick-tip">Tap a pirate to add or drop them.</span>
      <div id="browse" hidden><button id="earlier" aria-label="Previous crew">${art.drop}</button>
        <span></span><button id="later" aria-label="More crew">${art.drop}</button></div>
      <button class="primary" id="raid-board"></button></div>` :
      '<p>No free hands aboard. Wait for someone to recover or return.</p>');
}

export function raidReport(c: Combat, normal: OrderLine | null, sea: boolean): Report | null {
  if (!c.raid) return normal;
  const { chest } = c.raid, by = carrier(c), hold = holdName(c);
  const name = by && labelOf(c, by);
  if (chest.state === 'home') return normal ?? (sea ? { prize: true, verb: 'Home', subject: 'Chest secured', detail: `+${CARGO.gold} gold on victory` } : null);
  if (chest.state === 'carried' && by) {
    const hp = Math.ceil(by.health) + ' HP';
    if (!by.transit) {
      const count = c.enemy.crew.filter(p => p.job?.kind === 'repel' && p.health > 0 && !p.transit && p.shipId === 'enemy').length;
      const danger = count ? ` · ${count} guard${count === 1 ? '' : 's'}` : '';
      return { prize: true, verb: 'Loot', subject: name + ' has the chest', detail: sea ? hp + danger : hp + ' · Sea to recall', action: 'recall' };
    }
    const subject = name + ' · ' + hp;
    const t = by.transit;
    const detail = t.phase === 'crossing' ? (t.destinationShip === 'enemy' ? 'Turned back' : 'Crossing') + ` · ${Math.ceil(t.remaining)}s` :
      !inBoardingRange(c) ? rangeText(c) : t.phase === 'attachment' ? 'Securing hook' : by.travel > 0 ? 'To the rail' : 'At the rail';
    return { prize: true, verb: 'Return', subject, detail };
  }
  if (chest.state === 'opening') return { prize: true, verb: hold, subject: name + ' opening chest', detail: 'Hold on' };
  const { party, guards } = atChest(c);
  const cooldown = c.boarding.hooks.player.cooldown;
  const wait = cooldown > 0 ? `Hook ready · ${Math.ceil(cooldown - 1e-6)}s` : '';
  if (party.length && guards.length >= party.length) {
    const help = c.player.crew.some(p => !party.includes(p) && landing(p) === chestRoom(c));
    return { prize: true, verb: hold, subject: `${party.length} vs ${guards.length} · Blocked`,
      detail: help ? 'Help on the way' : wait || 'Need a spare hand', action: help || wait ? undefined : 'muster' };
  }
  if (normal || !sea) return normal;
  if (wait) return { prize: true, verb: 'Raid', subject: hold, detail: wait };
  return { prize: true, verb: heist(c) ? 'Heist' : '+' + CARGO.gold + ' gold', subject: hold, detail: heist(c) ? 'Bring the chest home' : 'Optional raid', action: 'muster' };
}

export function raidResult(c: Combat) {
  if (c.result === 'win') {
    const alive = c.enemy.crew.filter(p => p.health > 0).length;
    const away = c.player.crew.filter(abroad);
    const coming = away.filter(p => p.transit?.destinationShip === 'player'), left = away.filter(p => !coming.includes(p));
    const line = (coming.length ? `\n${names(coming)} heading home` : '') + (left.length ? `\n${names(left)} still away` : '');
    return { title: 'Chest secured', line: `${labelOf(c, carrier(c)!)} got home in ${c.elapsed.toFixed(1)}s · ${alive} of ${c.enemy.crew.length} enemies still up${line}` };
  }
  if (c.result === 'escaped') return { title: 'Raid abandoned', line: escapeText(c) };
  if (c.player.hull <= 0) return { title: 'Ship lost', line: 'Your ship sank before the chest was safe.' };
  if (c.enemy.hull <= 0) return { title: 'Raid failed', line: 'The Black Fin sank. Bring the chest back while both ships float.' };
  return { title: 'All hands down', line: 'Nobody can bring the chest home.' };
}
