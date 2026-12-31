/**
 * Developer command: `npx vite-node scripts/fleet-balance.ts [battles|singles|openings|distances|cruises] [first-last] [captain,captain] [who fights, or how far apart]`
 *   battles    every hull against her ship of the first and last leg, under each scripted captain (`src/fleet/captains.ts`);
 *              the last word, if given, is the distance every one of them opens at
 *   singles    single fights as the page opens them, at 1200 with full crews: all 16 pairings, she boards or stands off
 *   openings   the same first and last leg opened at 540, 900 and 1200, with and without a tie enough for her to board
 *   distances  whole voyages with every battle opened at 540, every one at 900, and as the game opens them
 *   cruises    whole voyages: what captains spend on, and what becomes of people who are not free
 * Names pick captains of the table, or `all`; the last word is who gives the orders in the battles of a voyage. Seeds 11-18 unless
 * given: below 10 every seed rolls the same dice in battle, because `battleSeed` hashes a seed with its own first digit.
 * Results and what they do not show: docs/FLEET-BALANCE.md (#81).
 */
import { seeded } from '../src/combat';
import { createFleetCombat, makeFleetShip, OPENING_GAP } from '../src/fleet-battle';
import { captain, CAPTAIN_IDS, ORDERS, play, reopen, type CaptainId, type FightRecord } from '../src/fleet/captains';
import { createCruise, setSail } from '../src/fleet/cruise';
import { RAID_GAP, toBattle } from '../src/fleet/cruise-battle';
import { fight, FIGHT_LIMIT, MORE_POLICIES, playCruise, POLICIES } from '../src/fleet/cruise-sim';
import { START_GAP } from '../src/helm';
import { HULL_IDS, HULL_PLANS, type HullId } from '../src/plans';
import type { Opening } from '../src/rival';

declare const process: { argv: string[] };
const [part = 'battles', given = '11-18', named = 'all', fighter = 'answer'] = process.argv.slice(2), only = named === 'all' ? undefined : named, [from, to = from] = given.split('-').map(Number), seeds = Array.from({ length: to - from + 1 }, (_, i) => from + i);
const mean = (all: number[]) => all.length ? (all.reduce((a, b) => a + b, 0) / all.length).toFixed(1) : '-';
const name = (hull: HullId) => HULL_PLANS[hull].vessel!.name;
/** The fight of one leg, with the ship and the four people a voyage begins with, and chain shot in the locker. */
function opening(seed: number, hull: HullId, leg: number) {
  const cruise = createCruise(seed, hull); cruise.leg = leg; cruise.loadout.ammunition = 'round'; setSail(cruise);
  return toBattle(cruise)!;
}
const ids = CAPTAIN_IDS.filter(id => !only || only.split(',').includes(id)), LAST = 6, LEGS = [1, LAST];
const row = (cells: (string | number)[]) => console.log(`| ${cells.join(' | ')} |`);
const head = (cells: string[]) => { row(cells); row(cells.map(() => '---')); };
const ends = (all: FightRecord[]) => ['win', 'lose', 'escaped', 'none'].map(r => all.filter(f => f.result === r).length).join('/');

if (part === 'battles') {
  const gap = Number(fighter) || null;
  for (const id of ids) console.log(`- ${id}: ${ORDERS[id]}`);
  console.log(`\nSeeds ${given}, legs 1 and ${LAST}, four people, chain shot aboard, opened ${gap ? `at ${gap}` : 'as the game does'}. Won / lost / got away / no end.\n`);
  head(['Captain', ...HULL_IDS.map(name), 'Longest', 'Hull lost', 'Orders a minute']);
  for (const id of ids) {
    const all = HULL_IDS.map(hull => seeds.flatMap(seed => LEGS.map(leg => { const was = opening(seed, hull, leg), c = gap ? reopen(was, { gap, opening: was.rival!.tactic as Opening }) : was, start = c.player.hull, { record } = play(c, captain(id)); return { ...record, spent: start - record.hull }; }))), flat = all.flat();
    row([id, ...all.map(ends), `${Math.max(...flat.map(f => f.seconds))} s`, mean(flat.map(f => f.spent)), mean(flat.map(f => Object.values(f.orders).reduce((a, b) => a + b, 0) / f.seconds * 60))]);
  }
} else if (part === 'singles') {
  console.log(`Seeds ${given}, single fights at ${OPENING_GAP}, full crews, all 16 pairings, she boards or stands off. Won / lost / got away / no end.\n`);
  head(['Captain', ...HULL_IDS.map(name), 'Won']);
  for (const id of ids) {
    const all = HULL_IDS.map(hull => HULL_IDS.flatMap(enemy => (['board', 'guns'] as const).flatMap(opening => seeds.map(seed => play(createFleetCombat(makeFleetShip(hull), { enemy, opening, chain: true, gap: OPENING_GAP, rng: seeded(seed) }), captain(id)).record))));
    row([id, ...all.map(ends), `${all.flat().filter(f => f.result === 'win').length} of ${all.flat().length}`]);
  }
} else if (part === 'openings') {
  console.log(`Seeds ${given}, legs 1 and ${LAST}, four people, chain shot aboard. Won / lost / got away / no end.\n`);
  head(['Captain', 'Opens at', 'Tie boards', ...HULL_IDS.map(name), 'Opened to board', 'First hook', 'First raider']);
  for (const id of ['answer', 'hold'] as CaptainId[]) for (const gap of [540, 900, 1200]) for (const tie of [false, true]) {
    const all = HULL_IDS.map(hull => seeds.flatMap(seed => LEGS.map(leg => play(reopen(opening(seed, hull, leg), { gap, tie }), captain(id)).record))), flat = all.flat(), boards = flat.filter(f => f.opening === 'board');
    row([id, gap, tie ? 'yes' : 'no', ...all.map(ends), `${boards.length} of ${flat.length}`, `${mean(boards.flatMap(f => f.hook ?? []))} s`, `${mean(boards.flatMap(f => f.landed ?? []))} s`]);
  }
} else if (part === 'distances') {
  console.log(`Seeds ${given}, battles fought by the captain called ${fighter}. Voyages won, then hull lost in a fight, fights she opened to board, and her first hook in those.\n`);
  head(['Captain', 'Opens at', ...HULL_IDS.map(name), 'Hull lost', 'Opened to board', 'First hook', 'Soonest']);
  for (const policy of POLICIES.filter(p => (only ?? 'hire,free').split(',').includes(p.id))) for (const gap of [START_GAP, RAID_GAP, null]) {
    const fights: (FightRecord & { spent: number })[] = [];
    const all = HULL_IDS.map(hull => seeds.filter(seed => playCruise(seed, hull, policy, was => {
      const start = was.player.hull, { c, record } = play(gap ? reopen(was, { gap, opening: was.rival!.tactic as Opening }) : was, captain(fighter as CaptainId), undefined, FIGHT_LIMIT);
      fights.push({ ...record, spent: start - record.hull });
      if (!c.result) { c.result = 'escaped'; c.helm!.escaped = 'enemy'; }
      return c;
    }).ending === 'won').length), raids = fights.filter(f => f.opening === 'board'), hooks = raids.flatMap(f => f.hook ?? []);
    row([policy.label, gap ?? `${RAID_GAP} to board, or ${START_GAP}`, ...all, mean(fights.map(f => f.spent)), `${raids.length} of ${fights.length}`, `${mean(hooks)} s`, hooks.length ? `${Math.min(...hooks)} s` : '-']);
  }
} else {
  console.log(`Seeds ${given}, battles fought by the captain called ${fighter}. Voyages won, people aboard on the last leg sailed, people lost.\n`);
  head(['Captain', ...HULL_IDS.map(name), 'Won', 'Aboard', 'Lost']);
  for (const policy of [...POLICIES, ...MORE_POLICIES].filter(p => !only || only.split(',').includes(p.id))) {
    const all = HULL_IDS.map(hull => seeds.map(seed => playCruise(seed, hull, policy, c => fight(c, fighter as CaptainId)))), flat = all.flat();
    row([policy.label, ...all.map(v => `${v.filter(c => c.ending === 'won').length}`), `${flat.filter(c => c.ending === 'won').length} of ${flat.length}`, mean(flat.map(c => c.legs.at(-1)!.crew)), mean(flat.map(c => c.lost))]);
  }
}
