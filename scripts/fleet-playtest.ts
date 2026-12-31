/** Run with `npx vite-node scripts/fleet-playtest.ts`. See docs/FLEET-PLAYTEST.md.
 * Look at cards on arrival, before shopping. Fork the same save to change one boarding order. */
import { captain, play } from '../src/fleet/captains';
import { createCruise, setSail, type Cruise } from '../src/fleet/cruise';
import { settle, toBattle } from '../src/fleet/cruise-battle';
import { restoreCruise, snapshotCruise } from '../src/fleet/cruise-save';
import { fight, FIGHT_LIMIT, POLICIES, visit } from '../src/fleet/cruise-sim';
import { personalMemory } from '../src/fleet/journal';
import { applyOrder } from '../src/fleet/orders';
import { planOf, spaceName } from '../src/plans';

const hire = POLICIES.find(p => p.id === 'hire')!;
const row = (...cells: (number | string)[]) => console.log('| ' + cells.join(' | ') + ' |');

/** The previous partner may also have the deck gun or galley post. Try each distinct choice once. */
function replay(save: Cruise) {
  const { crew } = save.player, nell = save.memory.crew.find(p => p.id === 'nell')!;
  const last = [...nell.memories].reverse().find(m => m.kind === 'side-by-side');
  // These are the same Wayward stations even after new fittings have been installed.
  const mates = [crew.find(p => p.id === last?.with), crew.find(p => p.post === 2), crew.find(p => p.post === 9)];
  const before = snapshotCruise(save);
  for (const mate of new Set([...mates, undefined])) {
    const loaded = restoreCruise(before);
    if (loaded.status !== 'ok' || !setSail(loaded.cruise).ok) throw Error('Could not replay this arrival');
    const c = toBattle(loaded.cruise)!, goal = planOf(c.enemy).stations.cannons[0];
    const ids = mate ? ['nell', mate.id] : [];
    if (mate && applyOrder(c, ids, { kind: 'board', space: goal }).some(o => !o.ok)) throw Error('Party could not set out');
    let recall = 0, low = 100;
    const { record: f } = play(c, captain('close'), battle => {
      low = Math.min(low, ...battle.player.crew.map(p => p.health));
      const hurt = battle.player.crew.some(p => ids.includes(p.id) && p.shipId === 'enemy' && p.health < 40);
      if (hurt && !recall && applyOrder(battle, ids, { kind: 'retreat' }).some(o => o.ok)) recall = battle.elapsed;
      return battle;
    }, FIGHT_LIMIT);
    row(save.seed, save.leg, save.player.hull, mate ? mate.name + (mate.id === last?.with ? ' *' : '') : 'stay home',
      mate ? spaceName(c.enemy, goal) : '—', recall ? recall.toFixed(1) : '—', f.guns.toFixed(2), low.toFixed(1), f.downed,
      f.result, f.seconds, f.hull);
  }
}

const arrivals: Cruise[] = [];
row('Captain', 'Cards', 'Last was victory', 'Detail behind victory', 'Last was side by side', 'Names a fighting partner');
row('---', '---', '---', '---', '---', '---');
for (const who of ['answer', 'board'] as const) {
  let cards = 0, victories = 0, hidden = 0, together = 0, named = 0;
  for (const seed of [11, 12, 13, 14]) {
    const c = createCruise(seed, 'brigantine');
    while (c.phase === 'harbour') {
      if (who === 'board' && (c.leg === 5 || seed === 12 && c.leg === 3)) arrivals.push(structuredClone(c));
      const people = [...c.player.crew, ...c.ashore, ...c.lost];
      if (c.leg > 1) for (const { memories } of c.memory.crew) {
        const last = memories.at(-1)?.kind, detail = personalMemory(memories, people);
        cards++;
        if (last === 'victory') { victories++; if (detail) hidden++; }
        if (last === 'side-by-side') together++;
        if (detail?.startsWith('Fought beside ')) named++;
      }
      visit(c, hire);
      if (!setSail(c).ok || !settle(c, fight(toBattle(c)!, who)).ok) throw Error(`Stalled on seed ${seed}, leg ${c.leg}`);
    }
  }
  row(who, cards, victories, hidden, together, named);
}
console.log('\n* Last person Nell fought beside. All ships are Wayward, Hire first.\n');
row('Seed', 'Leg', 'Hull in', 'With Nell', 'Goal', 'Recall at', 'Guns worked', 'Lowest health at a decision', 'Down', 'Result', 'Seconds', 'Hull out');
row('---', '---', '---', '---', '---', '---', '---', '---', '---', '---', '---', '---');
for (const arrival of arrivals) replay(arrival);
