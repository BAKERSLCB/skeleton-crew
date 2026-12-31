/**
 * Developer command: `npx vite-node scripts/fleet-balance.ts [battles|singles|openings|distances|cruises|routes|revolts|walks|fittings|crews|trough] [first-last] [captain,captain] [who fights, or how far apart]`
 *   battles    every hull against her ship of the first and last leg, under each scripted captain (`src/fleet/captains.ts`);
 *              the last word, if given, is the distance every one of them opens at
 *   singles    single fights as the page opens them, at 1200 with full crews: all 16 pairings, she boards or stands off
 *   openings   the same first and last leg opened at 540, 900 and 1200, with and without a tie enough for her to board
 *   distances  whole voyages with every battle opened at 540, every one at 900, and as the game opens them
 *   cruises    whole voyages: what captains spend on, and what becomes of people who are not free
 *   routes     whole voyages again, with what each took: gold before and after buying, people, empty posts, hurt, lost, refusals
 *   revolts    voyages that keep people at work against their will, by what the captain says when they stand up; the last word is one answer
 *   walks      seconds to the wheel, to a gun and to a leak on every hull, by a real order in a battle where nobody shoots
 *   fittings   the last fights with one more gun, a harpoon or benches, against the hands the same gold would have paid for; the last word is how many people
 *   crews      the fights of legs 4 to 6 with 4 to 24 people, as many as the hull takes; the last word is who fights
 *   trough     voyages taken up in harbour with nothing: four people, no gold, 40 hull and every room at half
 * Names pick captains of the table, or `all`; the last word is who gives the orders in the battles of a voyage. Seeds 11-18 unless
 * given: below 10 every seed rolls the same dice in battle, because `battleSeed` hashes a seed with its own first digit.
 * Results and what they do not show: docs/FLEET-BALANCE.md (#81).
 */
import { seeded } from '../src/combat';
import { createFleetCombat, makeFleetShip, OPENING_GAP } from '../src/fleet-battle';
import { conscious } from '../src/boarding';
import { isHeld } from '../src/captives';
import { captain, CAPTAIN_IDS, ORDERS, play, reopen, type CaptainId, type FightRecord, type Habits } from '../src/fleet/captains';
import { BERTHS, createCruise, openPost, PRICES, sailor, setSail, type Cruise } from '../src/fleet/cruise';
import { advance, RAID_GAP, STEP, toBattle } from '../src/fleet/cruise-battle';
import { FEE, harbourAt } from '../src/fleet/cruise-chart';
import { fight, FIGHT_LIMIT, habitsOf, MORE_POLICIES, playCruise, POLICIES, type CruiseRecord, type LegRecord, type Policy } from '../src/fleet/cruise-sim';
import { applyOrder } from '../src/fleet/orders';
import { START_GAP } from '../src/helm';
import { operator } from '../src/duty';
import { HULL_IDS, HULL_PLANS, planDistance, planOf, type HullId } from '../src/plans';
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

/** One leg with what was measured in its fight. `free` and `held`: people aboard as she sailed. `spent`: hull lost. */
type Leg = LegRecord & { fight: FightRecord & { spent: number; free: number; held: number; refused: number } };
/** A whole voyage, every fight of it measured. `told` counts what was done in the harbours. */
function voyage(seed: number, hull: HullId, policy: Policy, who: CaptainId, answers?: Habits['answers'], from?: Cruise) {
  const fights: Leg['fight'][] = [], told: Record<string, number> = {}, count = (what: string) => { told[what] = (told[what] ?? 0) + 1; };
  const record = playCruise(seed, hull, policy, was => {
    const start = was.player.hull, { crew } = was.player, held = crew.filter(isHeld).length, free = crew.length - held, { c, record } = play(was, captain(who, habitsOf(policy, answers)), undefined, FIGHT_LIMIT);
    fights.push({ ...record, spent: start - Math.max(0, record.hull), free, held, refused: [...c.player.crew.map(p => p.captivity?.story), ...(c.revolt?.gone ?? []).map(g => g.story)].filter(story => story?.some(d => d.kind === 'refused' && d.leg === story.filter(e => e.kind === 'sailed').at(-1)?.leg)).length });
    if (!c.result) { c.result = 'escaped'; c.helm!.escaped = 'enemy'; }
    return c;
  }, (what, id, price) => count(what === 'hire' ? price ? 'paid' : 'saved' : what === 'ask' ? price ? 'asked, yes' : 'asked, no' : what), from);
  return { record, legs: record.legs.map((leg, i): Leg => ({ ...leg, fight: fights[i] })), told };
}
const sum = (all: number[]) => all.reduce((a, b) => a + b, 0), share = (all: number[]) => `${Math.round(100 * sum(all) / Math.max(1, all.length))}%`;
const won = (all: { record: CruiseRecord }[]) => all.filter(v => v.record.ending === 'won').length;
const chosen = (or: string) => [...POLICIES, ...MORE_POLICIES].filter(p => (only ?? or).split(',').includes(p.id));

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
} else if (part === 'routes') {
  const who = fighter as CaptainId, runs = chosen('small,hire,free,lent').map(policy => ({ policy, all: HULL_IDS.map(hull => seeds.map(seed => voyage(seed, hull, policy, who))) })), LEG = [1, 2, 3, 4, 5, 6];
  console.log(`Seeds ${given}, battles fought by the captain called ${fighter}. Voyages won on each hull of ${seeds.length}, then over all of them.\n`);
  head(['Captain', ...HULL_IDS.map(name), 'Somebody could be paid', 'With a craft', 'Empty posts', 'Guns worked', 'Hull lost', 'Went down', 'Lost for good', 'She got away', 'Longest']);
  for (const { policy, all } of runs) {
    const flat = all.flat(), legs = flat.flatMap(v => v.legs), first = (test: (l: Leg) => boolean) => { const at = flat.map(v => v.legs.findIndex(test) + 1), met = at.filter(Boolean); return `leg ${mean(met)}${met.length < at.length ? `, never on ${at.length - met.length}` : ''}`; };
    row([policy.label, ...all.map(won), first(l => l.hire), first(l => l.skilled), share(legs.map(l => l.fight.empty)), share(legs.map(l => l.fight.guns / l.fight.mounted)), mean(legs.map(l => l.fight.spent)), mean(flat.map(v => sum(v.legs.map(l => l.fight.downed)))), mean(flat.map(v => v.record.lost)), `${legs.filter(l => l.fight.escaped === 'enemy' || l.fight.result === 'none').length} of ${legs.length}`, `${Math.max(...legs.map(l => l.fight.seconds))} s`]);
  }
  console.log('\nGold on arrival → gold as she sails, then people aboard as she sails (+ held).\n');
  head(['Captain', ...LEG.map(leg => `Leg ${leg}`), 'Never spent']);
  for (const { policy, all } of runs) { const flat = all.flat(); row([policy.label, ...LEG.map(leg => { const at = flat.flatMap(v => v.legs.filter(l => l.leg === leg)), held = sum(at.map(l => l.fight.held)); return at.length ? `${mean(at.map(l => l.gold))} → ${mean(at.map(l => l.gold - l.spent))}, ${mean(at.map(l => l.fight.free))}${held ? ` + ${mean(at.map(l => l.fight.held))}` : ''}` : '-'; }), mean(flat.map(v => { const l = v.legs.at(-1)!; return l.gold - l.spent; }))]); }
  console.log('\nHow they came and went, a voyage.\n');
  const DID = ['paid', 'saved', 'salvage', 'asked, yes', 'asked, no', 'hold', 'free'];
  head(['Captain', 'Paid hands', 'Off wrecks', 'Salvage instead', 'Hers who said yes', 'Hers who said no', 'Held', 'Set free in harbour', 'Of those stayed', 'Stopped work', 'Revolts']);
  for (const { policy, all } of runs) { const flat = all.flat(); row([policy.label, ...DID.map(d => mean(flat.map(v => v.told[d] ?? 0))), mean(flat.map(v => Object.keys(v.record.cruise.settled).length && v.record.cruise.player.crew.filter(p => p.captivity?.state === 'joined').length)), mean(flat.map(v => sum(v.legs.map(l => l.fight.refused)))), mean(flat.map(v => v.record.cruise.revolts.length))]); }
  console.log('\nHow whole she sailed, and what came of it: legs, those won, and voyages won in the end by whoever was ever that low.\n');
  const HULLS = [[0, 60], [60, 100], [100, 140], [140, 181]];
  head(['Captain', ...HULLS.map(([low, high]) => `Hull ${low} to ${high - 1}`), 'Could not pay for timber on offer']);
  for (const { policy, all } of runs) { const flat = all.flat(), legs = flat.flatMap(v => v.legs); row([policy.label, ...HULLS.map(([low, high]) => { const at = (l: Leg) => l.hull >= low && l.hull < high, n = legs.filter(at); return n.length ? `${n.length}, ${n.filter(l => l.result === 'win').length} won, ${won(flat.filter(v => v.legs.some(at)))} of ${flat.filter(v => v.legs.some(at)).length}` : '-'; }), `${flat.flatMap(v => v.legs.filter(l => l.hull <= 160 && l.gold - l.spent < PRICES.lot / PRICES.hullPerGold && harbourAt(v.record.seed, l.leg).stops.includes('yard'))).length}`]); }
} else if (part === 'revolts') {
  const ANSWERS: Record<string, readonly NonNullable<Habits['answers']>[number][]> = { freed: ['freed'], rest: ['rest', 'freed'], boat: ['boat', 'freed'], hold: ['hold'], wheel: ['wheel'], silent: [] };
  const SAID: Record<string, string> = { freed: 'Sets them free', rest: 'Promises rest, or else frees them', boat: 'Gives them the boat, or else frees them', hold: 'Stands in their way', wheel: 'Gives them the wheel', silent: 'Says nothing' }, said = ANSWERS[fighter] ? [fighter] : Object.keys(ANSWERS);
  console.log(`Seeds ${given}, battles fought by the captain called answer.\n`);
  head(['Captain', 'What they are told', ...HULL_IDS.map(name), 'Legs with a revolt', 'How it ended', 'Of those legs won', 'Went down', 'Lost for good', 'Longest']);
  for (const policy of chosen('free-kept')) for (const id of said) {
    const all = HULL_IDS.map(hull => seeds.map(seed => voyage(seed, hull, policy, 'answer', ANSWERS[id]))), flat = all.flat(), legs = flat.flatMap(v => v.legs), rose = legs.filter(l => l.fight.revolt), ways = [...new Set(rose.map(l => l.fight.revolt!))].sort();
    row([policy.label, SAID[id], ...all.map(won), `${rose.length} of ${legs.length}`, ways.map(w => `${w} ${rose.filter(l => l.fight.revolt === w).length}`).join(', ') || '-', `${rose.filter(l => l.result === 'win').length}`, mean(flat.map(v => sum(v.legs.map(l => l.fight.downed)))), mean(flat.map(v => v.record.lost)), `${Math.max(...legs.map(l => l.fight.seconds))} s`]);
  }
} else if (part === 'trough') {
  console.log(`Seeds ${given}, battles fought by the captain called ${fighter}. Voyages won of ${seeds.length} from the harbour of that leg, or still afloat at the end.\n`);
  head(['Captain', 'From leg', ...HULL_IDS.map(name), 'Won', 'Afloat', 'Sunk', 'First fight won', 'Aboard on leg 6']);
  for (const policy of chosen('hire,free')) for (const leg of [2, 4, 5, LAST]) {
    const all = HULL_IDS.map(hull => seeds.map(seed => { const cruise = createCruise(seed, hull); Object.assign(cruise, { leg, gold: 0 }); cruise.player.hull = 40; for (const r of cruise.player.rooms) r.health = 50; return voyage(seed, hull, policy, fighter as CaptainId, undefined, cruise); })), flat = all.flat(), end = (how: string) => flat.filter(v => v.record.ending === how).length;
    row([policy.label, leg, ...all.map(won), `${end('won')} of ${flat.length}`, end('away'), end('lost'), flat.filter(v => v.legs[0].result === 'win').length, mean(flat.flatMap(v => v.legs.filter(l => l.leg === LAST).map(l => l.crew)))]);
  }
} else if (part === 'walks') {
  /** A battle in which nobody shoots or boards, so that only the walk is measured. */
  const quiet = (hull: HullId, crew: number, morale = 75) => { const c = createFleetCombat(makeFleetShip(hull, crew), { rng: seeded(11), gap: OPENING_GAP }); c.enemy.crew = []; c.enemy.guns = []; for (const p of c.player.crew) p.morale = morale; return c; };
  /** Seconds from the order until somebody is there, and until they work there if it is a station. */
  const walk = (hull: HullId, from: number, to: number, { morale, leak }: { morale?: number; leak?: boolean } = {}) => {
    const c = quiet(hull, 1, morale), [p] = c.player.crew; p.room = p.destination = p.post = from; if (leak) c.player.rooms[to].breach = .4;
    applyOrder(c, [p.id], { kind: 'move', space: to }); let there: number | null = null;
    for (let i = 0; i < 1200; i++) { if (there === null && p.room === to && p.travel === 0) { there = i * STEP; if (!leak) return { there, dry: 0, water: 0 }; } if (there !== null && c.player.rooms[to].breach <= 0) return { there, dry: i * STEP, water: Math.max(0, c.player.rooms[to].water) }; advance(c); }
    return { there: there ?? Infinity, dry: Infinity, water: c.player.rooms[to].water };
  };
  const s = (n: number) => n.toFixed(1), watch = (hull: HullId, n: number) => quiet(hull, n).player.crew.map(p => p.room);
  console.log('Seconds from the order. "Next": the nearest of the opening four, whoever stands there left out. "Farthest": from the worst place on the ship.\n');
  head(['Ship', 'Rooms', 'Wheel, next', 'Wheel, farthest', 'Gun, next', 'Gun, farthest', 'Leak, next of four', 'Leak, next of a full crew', 'Longest walk', 'The same in low spirits']);
  for (const hull of HULL_IDS) {
    const plan = planOf(quiet(hull, 4).player), all = plan.spaces.map(x => x.id), near = (to: number, crew: number[]) => Math.min(...crew.filter(p => p !== to).map(p => walk(hull, p, to).there)), far = (to: number) => Math.max(...all.filter(p => p !== to).map(p => walk(hull, p, to).there)), worst = (of: readonly number[], f: (to: number) => number) => s(Math.max(...of.map(f)));
    const four = watch(hull, 4), full = watch(hull, plan.vessel!.crew), low = plan.rows.at(-1)!, long = all.flatMap(a => all.map(b => [a, b])).sort((x, y) => planDistance(plan, y[0], y[1]) - planDistance(plan, x[0], x[1]))[0];
    row([name(hull), all.length, s(near(plan.helm!, four)), s(far(plan.helm!)), worst(plan.stations.cannons, g => near(g, four)), worst(plan.stations.cannons, far), worst(low, b => near(b, four)), worst(low, b => near(b, full)), s(walk(hull, long[0], long[1]).there), s(walk(hull, long[0], long[1], { morale: 30 }).there)]);
  }
  console.log('\nOne leak, as a ball leaves it, in the hold bay farthest from the opening four.\n');
  head(['Ship', 'Who goes', 'There after', 'Plugged after', 'Water by then']);
  for (const hull of HULL_IDS) {
    const plan = planOf(quiet(hull, 4).player), four = watch(hull, 4), dist = (b: number) => Math.min(...four.map(p => planDistance(plan, p, b))), bay = [...plan.rows.at(-1)!].sort((a, b) => dist(b) - dist(a))[0], near = [...four].sort((a, b) => planDistance(plan, a, bay) - planDistance(plan, b, bay))[0], far = [...plan.spaces].sort((a, b) => planDistance(plan, b.id, bay) - planDistance(plan, a.id, bay))[0].id;
    for (const [who, from] of [['the nearest', near], ['from the far corner', far]] as const) { const w = walk(hull, from, bay, { leak: true }); row([name(hull), who, `${s(w.there)} s`, `${s(w.dry)} s`, `${Math.round(100 * w.water)}%`]); }
  }
} else if (part === 'fittings' || part === 'crews') {
  /** A fight of the voyage with this many people aboard: the first four of every voyage and then hands without a craft. */
  const staged = (seed: number, hull: HullId, leg: number, people: number, fit: 'deckgun' | 'harpoon' | 'oars' | null = null) => {
    const cruise = createCruise(seed, hull), { mounts, oars } = cruise.loadout, plan = HULL_PLANS[hull]; cruise.leg = leg;
    if (fit === 'oars') for (const b of plan.banks.slice(0, 1)) oars[b] = true; else if (fit) mounts[plan.rail] = fit;
    const spare = makeFleetShip(hull, people).crew.slice(cruise.player.crew.length);
    // Each takes the post a newcomer gets in harbour, which is not the one a single battle gives them.
    for (const p of spare) cruise.player.crew.push(sailor(p, openPost(cruise, p.trait)));
    setSail(cruise); return toBattle(cruise)!;
  };
  const measure = (c: ReturnType<typeof staged>, who: CaptainId) => { const start = c.player.hull, { record, c: end } = play(c, captain(who), undefined, FIGHT_LIMIT); return { ...record, spent: start - Math.max(0, record.hull), idle: end.player.crew.filter(conscious).length }; };
  const tail = (all: ReturnType<typeof measure>[]) => [mean(all.map(f => f.seconds)), `${Math.max(...all.map(f => f.seconds))}`, share(all.map(f => f.empty)), mean(all.map(f => f.guns)), mean(all.map(f => f.downed))];
  const cell = (all: ReturnType<typeof measure>[]) => all.length ? `${ends(all)}, ${mean(all.map(f => f.spent))}` : '-';
  if (part === 'fittings') {
    const n = Number(fighter) || 6, WAYS = [['As she is', 0, null, 0], ['A deck gun at the rail', PRICES.deckgun, 'deckgun', 0], ['A harpoon at the rail', PRICES.harpoon, 'harpoon', 0], ['One bank of benches', PRICES.oars, 'oars', 0], ['Two hands instead', 2 * FEE.hand, null, 2], ['Three hands instead', 3 * FEE.hand, null, 3]] as const;
    console.log(`Seeds ${given}, legs 5 and 6, ${n} people unless said. Won / lost / got away / no end, then hull lost in a fight.\n`);
    head(['Who fights', 'Bought', 'Gold', ...HULL_IDS.map(name), 'Seconds', 'Longest', 'Empty posts', 'Guns worked', 'Went down']);
    for (const who of (only ?? 'answer,close').split(',') as CaptainId[]) for (const [label, gold, fit, more] of WAYS) {
      const all = HULL_IDS.map(hull => n + more > BERTHS[hull] || (fit === 'oars' && !HULL_PLANS[hull].banks.length) ? [] : seeds.flatMap(seed => [5, LAST].map(leg => measure(staged(seed, hull, leg, n + more, fit), who))));
      row([who, label, gold || '-', ...all.map(cell), ...tail(all.flat())]);
    }
  } else {
    console.log(`Seeds ${given}, legs 4 to 6, the captain called ${fighter}. Won / lost / got away / no end, then hull lost in a fight.\n`);
    head(['Ship', 'People', 'Leg 4', 'Leg 5', 'Leg 6', 'Seconds', 'Longest', 'Empty posts', 'Guns worked', 'Went down']);
    for (const hull of HULL_IDS.filter(h => !only || only.split(',').includes(h))) for (const n of [4, 6, 8, 10, 12, 14, 16, 20, 24].filter(n => n <= BERTHS[hull])) {
      const legs = [4, 5, LAST].map(leg => seeds.map(seed => measure(staged(seed, hull, leg, n), fighter as CaptainId)));
      row([name(hull), n, ...legs.map(cell), ...tail(legs.flat())]);
    }
  }
} else {
  console.log(`Seeds ${given}, battles fought by the captain called ${fighter}. Voyages won, people aboard on the last leg sailed, people lost.\n`);
  head(['Captain', ...HULL_IDS.map(name), 'Won', 'Aboard', 'Lost']);
  for (const policy of [...POLICIES, ...MORE_POLICIES].filter(p => !only || only.split(',').includes(p.id))) {
    const all = HULL_IDS.map(hull => seeds.map(seed => playCruise(seed, hull, policy, c => fight(c, fighter as CaptainId, habitsOf(policy))))), flat = all.flat();
    row([policy.label, ...all.map(v => `${v.filter(c => c.ending === 'won').length}`), `${flat.filter(c => c.ending === 'won').length} of ${flat.length}`, mean(flat.map(c => c.legs.at(-1)!.crew)), mean(flat.map(c => c.lost))]);
  }
}
