/** Run with `npx vite-node scripts/fleet-playtest.ts`. See docs/FLEET-PLAYTEST.md.
 * Look at cards on arrival, before shopping. Fork the same save to change one boarding order. */
import { OPENING_GAP } from '../src/fleet-battle';
import { captain, play, REACT, reopen } from '../src/fleet/captains';
import { createCruise, setSail, type Cruise } from '../src/fleet/cruise';
import { advance, settle, STEP, toBattle } from '../src/fleet/cruise-battle';
import { restoreCruise, snapshotCruise } from '../src/fleet/cruise-save';
import { fight, FIGHT_LIMIT, POLICIES, visit } from '../src/fleet/cruise-sim';
import { personalMemory } from '../src/fleet/journal';
import { applyOrder } from '../src/fleet/orders';
import { cutLine, helmStatus, setHelm } from '../src/helm';
import { planOf, spaceName } from '../src/plans';

const hire = POLICIES.find(p => p.id === 'hire')!;
const row = (...cells: (number | string)[]) => console.log('| ' + cells.join(' | ') + ' |');

function sail(before: string) {
  const loaded = restoreCruise(before);
  if (loaded.status !== 'ok' || !setSail(loaded.cruise).ok) throw Error('Could not replay this arrival');
  return toBattle(loaded.cruise)!;
}

/** The previous partner may also have the deck gun or galley post. Try each distinct choice once. */
function replay(save: Cruise) {
  const { crew } = save.player, nell = save.memory.crew.find(p => p.id === 'nell')!;
  const last = [...nell.memories].reverse().find(m => m.kind === 'side-by-side');
  // These are the same Wayward stations even after new fittings have been installed.
  const mates = [crew.find(p => p.id === last?.with), crew.find(p => p.post === 2), crew.find(p => p.post === 9)];
  const before = snapshotCruise(save);
  for (const mate of new Set([...mates, undefined])) {
    const c = sail(before), goal = planOf(c.enemy).stations.cannons[0];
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

/** #87 on the existing ship. Observe one second in Cargo as a pickup, then a living
 * carrier back aboard before the fight ends. Keep this historical estimate separate
 * from the actual pay chest, which scripts/raid-report.ts follows on the same engine. */
const tactics = ['Cut immediately', 'Cut after the first wave', 'Leave the line', 'Defend the rail'] as const;
function prize(before: string, mate: string, tactic: typeof tactics[number]) {
  const c = reopen(sail(before), { gap: OPENING_GAP, opening: 'board' });
  const crew = c.player.crew.filter(p => p.health > 0), nell = crew.find(p => p.id === 'nell')!;
  const ids = [nell.id, mate], party = crew.filter(p => ids.includes(p.id)), goal = planOf(c.enemy).haven;
  if (applyOrder(c, ids, { kind: 'board', space: goal }).some(o => !o.ok)) throw Error('Could not board for Cargo');
  if (tactic === 'Defend the rail') {
    // Keep the helm and the main battery staffed. Break ties by roster order.
    const guards = crew.filter(p => !ids.includes(p.id) && p.post !== 0 && p.post !== 6)
      .sort((a, b) => b.health - a.health).slice(0, 2).map(p => p.id);
    if (applyOrder(c, guards, { kind: 'move', space: planOf(c.player).rail }).some(o => !o.ok)) throw Error('Could not defend');
  }
  const down = new Set<string>();
  let reached: number | null = null, home: number | null = null, carrying = false, recall = false;
  let raided = false, waveOver = false, cuts = 0;
  for (let tick = 0; tick <= 60 / STEP && !c.result; tick++) {
    for (const p of crew) if (p.health <= 0) down.add(p.name);
    if (!recall && nell.health > 0 && nell.shipId === 'enemy' && !nell.transit && !nell.travel && nell.room === goal) {
      reached ??= tick;
      if ((tick - reached) * STEP >= 1) carrying = true;
    } else reached = null;
    if (carrying && nell.health > 0 && !nell.transit && nell.shipId === 'player' && c.enemy.hull > 0) home ??= tick * STEP;
    const line = c.boarding.hooks.enemy.line;
    raided ||= c.enemy.crew.some(p => p.shipId === 'player' && !p.transit && p.health > 0);
    waveOver ||= raided && !line;
    if (tick === 60 / STEP) break;
    if (tick % REACT === 0) {
      recall ||= carrying || party.some(p => p.health < 40);
      if (recall) {
        const away = party.filter(p => p.health > 0 && !p.transit?.retreat && p.transit?.phase !== 'crossing' && (p.shipId === 'enemy' || p.transit));
        if (away.length) applyOrder(c, away.map(p => p.id), { kind: 'retreat' });
      }
      if (c.helm!.orders.player !== 'close') setHelm(c, 'close');
      const cut = tactic === 'Cut immediately' || (tactic === 'Cut after the first wave' && waveOver && line);
      if (cut && helmStatus(c, 'player')!.cuts === 'theirs' && cutLine(c, 'player').ok) cuts++;
    }
    advance(c);
  }
  return { home, down: [...down], cuts };
}

const arrivals: Cruise[] = [];
row('Captain', 'Cards', 'Last was victory', 'Detail behind victory', 'Last was side by side', 'Names a fighting partner');
row('---', '---', '---', '---', '---', '---');
for (const who of ['answer', 'board'] as const) {
  let cards = 0, victories = 0, hidden = 0, together = 0, named = 0;
  for (const seed of [11, 12, 13, 14]) {
    const c = createCruise(seed, 'brigantine');
    while (c.phase === 'harbour') {
      if (who === 'board' && (c.leg === 5 || c.leg === 3)) arrivals.push(structuredClone(c));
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
for (const arrival of arrivals) if (arrival.leg === 5 || arrival.seed === 12) replay(arrival);

console.log('\nHypothetical Cargo pickup. Leave a party at home if already below the 40 health recall threshold.\n');
const parties = arrivals.flatMap(save => {
  const fit = save.player.crew.filter(p => p.health >= 40);
  if (!fit.some(p => p.id === 'nell')) return [];
  const before = snapshotCruise(save);
  return fit.filter(p => p.post === 2 || p.post === 9).map(mate => ({ before, mate, seed: save.seed, leg: save.leg }));
});
const examples: string[] = [];
row('Tactic', 'Parties', 'Prize returned', 'Someone fell', 'Prize and everyone standing', 'Most cuts');
row('---', '---', '---', '---', '---', '---');
for (const tactic of tactics) {
  const runs = parties.map(({ before, mate, seed, leg }) => {
    const result = prize(before, mate.id, tactic);
    if (seed === 12 && leg === 3 && tactic === 'Leave the line') {
      const back = result.home === null ? 'no prize' : `home at ${result.home.toFixed(1)} s`;
      examples.push(`Seed ${seed}, leg ${leg}, Nell with ${mate.name} · ${back} · down by 60 s · ${result.down.join(', ') || 'nobody'}`);
    }
    return result;
  });
  const home = runs.filter(r => r.home !== null);
  row(tactic, runs.length, home.length, runs.filter(r => r.down.length).length,
    home.filter(r => !r.down.length).length, Math.max(0, ...runs.map(r => r.cuts)));
}
console.log('\n' + examples.join('\n'));
