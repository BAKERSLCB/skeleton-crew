/** Run with npx vite-node scripts/raid-report.ts. See docs/CARGO-RAID.md.
 * Every order is also available to a player. Keep measuring after a casualty so losing the prize is visible. */
import { atChest, carrier, chestRoom } from '../src/cargo-raid';
import type { Combat, Pirate } from '../src/combat';
import { operator } from '../src/duty';
import { createHeist } from '../src/fleet-battle';
import { captain, noOrders, REACT } from '../src/fleet/captains';
import { createCruise, setSail } from '../src/fleet/cruise';
import { advance, settle, STEP, toBattle } from '../src/fleet/cruise-battle';
import { restoreCruise, snapshotCruise } from '../src/fleet/cruise-save';
import { FIGHT_LIMIT, POLICIES, visit } from '../src/fleet/cruise-sim';
import { applyOrder } from '../src/fleet/orders';
import { ashoreRaiders, candidates, suggestParty } from '../src/fleet/raid-view';
import { planOf, spaceName, type HullId } from '../src/plans';

const row = (...cells: (number | string | undefined)[]) => console.log('| ' + cells.map(x => x ?? '–').join(' | ') + ' |');
const alive = (p: Pirate) => p.health > 0;
const seconds = (c: Combat) => c.elapsed.toFixed(1);
function go(c: Combat, party: string[]) {
  const out = applyOrder(c, party, { kind: 'board', space: chestRoom(c) });
  if (!out.every(r => r.ok)) throw Error(out.filter(r => !r.ok).map(r => r.note).join(' '));
}
function back(c: Combat) {
  const out = applyOrder(c, ashoreRaiders(c).map(p => p.id), { kind: 'retreat' });
  if (!out.some(r => r.ok && r.id === carrier(c)?.id)) throw Error('The carrier could not take a return order');
}

/** A single attempt. Give recall at the next whole second plus the chosen delay. No other orders. */
function run(hull: HullId, count: number, delay = 0) {
  const c = createHeist(hull), plan = planOf(c.enemy), mates = [...suggestParty(c, candidates(c), []), 'rook', 'recruit-ada', 'recruit-bo'];
  const ids = mates.slice(0, count), party = c.player.crew.filter(p => ids.includes(p.id));
  if (ids.length) go(c, ids);
  let landed: string | undefined, reached: string | undefined, taken: string | undefined, name: string | undefined;
  let defence = 0, pursuers = 0, raiders = 0, emptyWheel = 0, unarmed = 0, called = false, lost = false;
  for (let frame = 0; frame < 120 / STEP && !c.result; frame++) {
    if (frame % REACT === 0 && taken && !called && c.elapsed + 1e-6 >= Number(taken) + delay) {
      back(c); called = true;
    }
    advance(c);
    if (party.some(p => p.shipId === 'enemy')) landed ??= seconds(c);
    if (atChest(c).party.length) reached ??= seconds(c);
    if (c.raid!.chest.state === 'carried') { taken ??= seconds(c); name ??= carrier(c)!.name; }
    if (taken && c.raid!.chest.state === 'hold') { lost = true; break; }
    if (party.length && !party.some(alive)) break;
    if (c.result) break;
    const guards = c.enemy.crew.filter(p => alive(p) && p.shipId === 'enemy' && !p.transit && p.job?.kind === 'repel').length;
    if (taken) pursuers = Math.max(pursuers, guards); else defence = Math.max(defence, guards);
    raiders = Math.max(raiders, c.enemy.crew.filter(p => alive(p) && p.shipId === 'player').length);
    if (guards && !operator(c, 'enemy', plan.helm!)) emptyWheel += STEP;
    if (guards && !plan.stations.cannons.some(id => operator(c, 'enemy', id))) unarmed += STEP;
  }
  const prize = carrier(c);
  const result = c.result ?? (lost ? 'dropped' : party.length && !party.some(alive) ? 'down' : 'still fighting');
  row(hull, count, delay, landed, reached, taken, name, defence, pursuers, raiders, emptyWheel.toFixed(1), unarmed.toFixed(1),
    result, seconds(c), prize && Math.ceil(prize.health), c.enemy.crew.filter(alive).length,
    Math.ceil(c.player.hull), Math.ceil(c.enemy.hull), c.player.crew.filter(p => !alive(p)).map(p => p.name).join(', ') || 'none');
}

/** Play the actual linked battles, without a forced end, even after collecting the chest.
 * Use the same party suggestion as the phone. Close while raiding, then go back to answering her plan. */
function voyage(seed: number) {
  const v = createCruise(seed, 'brigantine'), hire = POLICIES.find(p => p.id === 'hire')!;
  while (v.phase !== 'over') {
    visit(v, hire);
    const leg = v.leg, gold = v.gold;
    if (!setSail(v).ok) throw Error('Could not set sail');
    const c = toBattle(v)!, tally = noOrders(), close = captain('close'), answer = captain('answer');
    const party = c.raid ? suggestParty(c, candidates(c), []) : [];
    if (party.length) go(c, party);
    let sent = false, delivered: string | undefined;
    for (let frame = 0; frame < FIGHT_LIMIT / STEP && !c.result; frame++) {
      if (frame % REACT === 0) {
        if (!sent && c.raid?.chest.state === 'carried') { back(c); sent = true; }
        const who = c.raid && !delivered && frame * STEP < 75 ? close : answer;
        who.react(c, tally);
      }
      advance(c);
      if (c.raid?.chest.state === 'home') delivered ??= seconds(c);
    }
    if (!c.result || !settle(v, c).ok || restoreCruise(snapshotCruise(v)).status !== 'ok') throw Error(`Check ${seed}, leg ${leg}`);
    if (c.raid) row(seed, leg, c.enemy.hullClass, spaceName(c.enemy, chestRoom(c)), party.length,
      carrier(c)?.name, delivered, c.result, seconds(c), v.gold - gold, v.settled[leg + ':chest']);
  }
}

row('Ship', 'Party', 'Wait', 'Aboard', 'Cargo', 'Taken', 'Who', 'Defence', 'Chase', 'Counter', 'No wheel', 'No guns', 'Result', 'Time', 'HP', 'Foes up', 'Hull', 'Fin', 'Ours down');
for (const hull of ['sloop', 'brigantine', 'frigate', 'galleon'] as const) run(hull, 2);
for (const n of [0, 1, 3, 5]) run('brigantine', n);
for (const delay of [4, 8, 14]) run('brigantine', 2, delay);
console.log();
row('Seed', 'Leg', 'Enemy', 'Hold', 'Party', 'Who', 'Safe', 'Result', 'Time', 'Gold', 'Chest');
for (const seed of [11, 12, 13]) voyage(seed);
