import { describe, expect, it } from 'vitest';
import { restoreBattle, snapshotBattle } from '../battle-save';
import { stationWorker, step, type Combat } from '../combat';
import { taskOf } from '../duty';
import { createFleetCombat, makeFleetShip } from '../fleet-battle';
import { steer } from '../helm';
import { partLine } from '../parties';
import { HULL_IDS, planOf, type HullId } from '../plans';
import { applyOrder, previewOrder, workersAt, type Order } from './orders';
import { crewList, crewRow, enemiesIn, everyoneIn, everyoneOn, toggle } from './roster';

const fight = (hull: HullId, count?: number) => { const c = createFleetCombat(makeFleetShip(hull, count)); c.paused = false; return c; };
const calm = (c: Combat) => { c.boarding.aiEnabled = false; c.enemy.power.cannons = 0; c.player.power.cannons = 0; steer(c, 'enemy', 'maintain'); return c; };
const run = (c: Combat, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) step(c, .1); };
const who = (c: Combat, id: string) => c.player.crew.find(p => p.id === id)!;
const state = (c: Combat) => JSON.stringify({ ...c, rng: c.rng.state!() });
const gunOf = (c: Combat) => planOf(c.player).stations.cannons.find(id => planOf(c.player).spaces[id].kind === 'cannons')!;
const cargoOf = (c: Combat) => planOf(c.player).haven;
const oks = (people: { ok: boolean }[]) => people.map(p => p.ok);
/** Puts someone somewhere, standing still. */
const put = (c: Combat, id: string, room: number) => Object.assign(who(c, id), { room, destination: room, travel: 0 });
/** An enemy boarder stands in one of our spaces. */
const invade = (c: Combat, room: number) => Object.assign(c.enemy.crew[0], { shipId: 'player', room, destination: room, travel: 0 });

describe.each(HULL_IDS)('orders aboard the %s (#72)', hull => {
  it('repairs with a group, redirects one and recalls the rest', () => {
    const c = calm(fight(hull)), cargo = cargoOf(c), { rail, helm } = planOf(c.player), posts = c.player.crew.map(p => p.post);
    c.player.rooms[cargo].health = 20;
    expect(oks(applyOrder(c, ['rook', 'nell', 'vesper'], { kind: 'move', space: cargo }))).toEqual([true, true, true]);
    run(c, 14);
    for (const id of ['rook', 'nell', 'vesper']) expect(who(c, id).room).toBe(cargo);
    const mended = c.player.rooms[cargo].health;
    expect(mended).toBeGreaterThan(20);
    c.player.rooms[cargo].health = 30;
    expect(crewRow(c, who(c, 'rook')).job).toBe('repair');
    c.player.rooms[rail].breach = .3;
    expect(applyOrder(c, ['nell'], { kind: 'move', space: rail })[0].ok).toBe(true);
    expect(oks(applyOrder(c, ['rook', 'vesper'], { kind: 'recall' }))).toEqual([true, true]);
    expect([who(c, 'rook').destination, who(c, 'nell').destination, who(c, 'vesper').destination]).toEqual([who(c, 'rook').post, rail, who(c, 'vesper').post]);
    run(c, 1.3 * 12);
    expect(who(c, 'rook').room).toBe(who(c, 'rook').post);
    expect(who(c, 'vesper').room).toBe(who(c, 'vesper').post);
    expect(c.player.rooms[rail].breach).toBe(0);
    expect(who(c, 'kit').room).toBe(helm);
    expect(c.player.crew.map(p => p.post)).toEqual(posts);
  });

  it('says why the fallen and those crossing stay, and warns about the wheel', () => {
    const c = calm(fight(hull)), gun = gunOf(c), rival = planOf(c.enemy);
    applyOrder(c, ['nell'], { kind: 'board', space: rival.sickBay });
    while (who(c, 'nell').transit?.phase !== 'crossing') step(c, .1);
    who(c, 'vesper').health = 0;
    const before = state(c), order: Order = { kind: 'move', space: gun }, plan = previewOrder(c, ['vesper', 'nell', 'kit', 'enemy-0'], order);
    expect(state(c)).toBe(before);
    expect(oks(plan.people)).toEqual([false, false, true, false]);
    expect(plan.people[0].note).toBe('Vesper is down and cannot take orders.');
    expect(plan.people[1].note).toMatch(/^Nell is crossing between the ships and lands in \d\.\ds\.$/);
    expect(plan.people[2].note).toMatch(/^Kit goes to Cannons/);
    expect(plan.emptied).toEqual([planOf(c.player).helm]);
    expect(plan.warnings).toEqual(['Leaves nobody at the helm']);
    expect(applyOrder(c, ['vesper', 'nell', 'kit', 'enemy-0'], order)).toEqual(plan.people);
    expect(c.enemy.crew[0].destination).toBe(c.enemy.crew[0].room);
  });

  it('never sends two people to the wheel', () => {
    const c = calm(fight(hull)), helm = planOf(c.player).helm!, order: Order = { kind: 'move', space: helm };
    const atWheel = () => c.player.crew.filter(p => p.destination === helm).map(p => p.id);
    expect(applyOrder(c, ['rook', 'kit'], order).map(o => o.note)).toEqual(['Rook stays: Kit has the wheel, and only one can hold it.', 'Kit is already at their post in Helm.']);
    applyOrder(c, ['kit'], { kind: 'move', space: cargoOf(c) });
    const told = applyOrder(c, ['vesper', 'rook', 'kit', 'nell'], order);
    expect(oks(told)).toEqual([true, false, false, false]);
    expect(told[1].note).toBe('Rook stays: Vesper is on the way to the wheel, and only one can hold it.');
    expect(atWheel()).toEqual(['vesper']);
    run(c, 15);
    expect(stationWorker(c, 'player', helm)?.id).toBe('vesper');
    // All hands: the poster comes back, whoever covered goes home, and the wheel is never left without anyone.
    const everyone = c.player.crew.map(p => p.id), plan = previewOrder(c, everyone, { kind: 'recall' });
    expect(plan.warnings.filter(w => w.includes('helm'))).toEqual([]);
    expect(applyOrder(c, everyone, { kind: 'recall' }).find(o => o.id === 'kit')!.note).toMatch(/, taking the wheel from Vesper, who is then free for other work\.$/);
    expect(atWheel()).toEqual(['kit']);
  });

  it('counts the places and lets the rest help', () => {
    const c = calm(fight(hull)), gun = gunOf(c), all = ['kit', 'nell', 'vesper'];
    expect(workersAt(c.player, gun)).toBe(2);
    const plan = previewOrder(c, all, { kind: 'move', space: gun });
    expect(oks(plan.people)).toEqual([true, true, true]);
    expect(plan.people[2].note).toMatch(/, to help or wait: \d are there already\.$/);
    expect(plan.warnings.find(w => w.includes('can work here'))).toMatch(/: 2 can work here, 2 will help or wait$/);
    applyOrder(c, all, { kind: 'move', space: gun });
    run(c, 15);
    expect(c.player.crew.filter(p => taskOf(c, p) === 'work' && p.room === gun).map(p => p.id)).toEqual(['rook']);
  });

  it('plays out like the same orders given one by one', () => {
    const everyone = makeFleetShip(hull).crew.map(p => p.id).reverse();
    const script: [number, string[], Order][] = [
      [0, everyone, { kind: 'move', space: 0 }], [8, everyone.slice(1), { kind: 'post', space: 4 }], [30, everyone.slice(0, 3), { kind: 'board', space: 4 }],
      [70, everyone, { kind: 'move', space: 5 }], [90, ['rook', 'nell'], { kind: 'board', space: 0 }], [260, everyone, { kind: 'retreat' }], [330, everyone, { kind: 'recall' }],
    ];
    const play = (grouped: boolean) => {
      const c = fight(hull), notes: string[] = [];
      for (let tick = 0; tick < 500; tick++) {
        for (const [at, ids, order] of script) if (at === tick) {
          // Previews, like looking around, leave no trace.
          if (grouped) { const seen = previewOrder(c, ids, order).people; expect(applyOrder(c, ids, order)).toEqual(seen); notes.push(...seen.map(o => o.note)); }
          else for (const id of ids) notes.push(applyOrder(c, [id], order)[0].note);
        }
        step(c, .1);
      }
      return [state(c), notes];
    };
    expect(play(true)).toEqual(play(false));
  });

  it('handles 24 aboard and still saves', () => {
    const c = calm(fight(hull, 24)), all = c.player.crew.map(p => p.id), cargo = cargoOf(c);
    const plan = previewOrder(c, all, { kind: 'move', space: cargo });
    expect(plan.people.length).toBe(24);
    expect(plan.emptied).not.toContain(cargo);
    expect(plan.warnings).toContain('Leaves nobody at the helm');
    expect(plan.warnings.at(-1)).toMatch(/: 4 can work here, 20 will help or wait$/);
    applyOrder(c, all, { kind: 'move', space: cargo });
    applyOrder(c, all.slice(0, 5), { kind: 'board', space: 0 });
    expect(c.boarding.hooks.player.queue).toEqual(all.slice(0, 5));
    expect(restoreBattle(snapshotBattle(c)).status).toBe('ok');
    run(c, 1);
    expect(applyOrder(c, all, { kind: 'recall' }).filter(o => !o.ok && o.note.endsWith('has boarding orders and keeps them.')).length).toBe(5);
  });
});

describe('two gun rooms on Crownfall', () => {
  const [first, second] = [9, 11];
  it('keeps two parties, their posts and a pending order apart', () => {
    const c = calm(fight('galleon')), a = ['rook', 'recruit-ada'], b = ['nell', 'recruit-bo'];
    applyOrder(c, a, { kind: 'post', space: first });
    applyOrder(c, b, { kind: 'post', space: second });
    run(c, 15);
    expect(everyoneIn(c, first)).toEqual(expect.arrayContaining(a));
    expect(everyoneIn(c, second)).toEqual(expect.arrayContaining(b));
    for (const id of a) expect(who(c, id).post).toBe(first);
    for (const id of b) expect(who(c, id).post).toBe(second);
    expect(crewList(c, { place: second }).map(r => r.place)).toEqual(everyoneIn(c, second).map(() => 'Cannons 2'));
    expect(previewOrder(c, a, { kind: 'move', space: second }).warnings).toEqual(['Leaves nobody at Cannons 1', 'Cannons 2: 2 can work here, 3 will help or wait']);
    expect(everyoneIn(c, first)).toEqual(expect.arrayContaining(a));
    applyOrder(c, [...a, ...b], { kind: 'move', space: 0 });
    applyOrder(c, [...a, ...b], { kind: 'recall' });
    expect([...a, ...b].map(id => who(c, id).destination)).toEqual([first, first, second, second]);
  });
});

describe('single rules', () => {
  it('saves a post without moving, and leaves the helm post to its owner', () => {
    const c = calm(fight('frigate')), helm = planOf(c.player).helm!;
    put(c, 'rook', 5);
    expect(applyOrder(c, ['rook'], { kind: 'post', space: 5 })[0]).toEqual({ id: 'rook', name: 'Rook', ok: true, note: 'Rook stays in Cabin, now their post.' });
    expect(applyOrder(c, ['rook'], { kind: 'post', space: 5 })[0]).toMatchObject({ ok: false, note: 'Rook is already at their post in Cabin.' });
    put(c, 'kit', 5);
    expect(applyOrder(c, ['rook'], { kind: 'post', space: helm })[0].note).toBe("Rook stays: the helm is Kit's post. Give Kit another post first.");
    who(c, 'kit').health = 0;
    expect(applyOrder(c, ['rook'], { kind: 'post', space: helm })[0].note).toBe("Rook stays: the helm is Kit's post. Move Rook there to cover it.");
    expect(applyOrder(c, ['rook'], { kind: 'move', space: helm })[0].ok).toBe(true);
    expect(who(c, 'rook').post).toBe(5);
  });
  it('lets anyone defend the helm from a boarder', () => {
    const c = calm(fight('sloop')), helm = planOf(c.player).helm!;
    invade(c, helm);
    expect(applyOrder(c, ['rook'], { kind: 'move', space: helm })[0]).toMatchObject({ ok: true, note: expect.stringMatching(/ to join the fight; only one can have the wheel after it\.$/) });
    expect(applyOrder(c, ['kit'], { kind: 'recall' })[0].note).toBe('Kit is fighting in Helm and stays.');
    expect(previewOrder(c, ['kit'], { kind: 'move', space: 5 })).toMatchObject({ emptied: [], people: [{ note: expect.stringMatching(/^Kit leaves the fight in Helm and goes to Cargo/) }] });
  });
  it('queues a party once each, and can call it off', () => {
    const c = calm(fight('brigantine')), party = ['nell', 'rook', 'nell'], order: Order = { kind: 'board', space: 6 };
    const plan = previewOrder(c, party, order);
    expect(plan.people.map(o => o.note)).toEqual(['Nell goes to the rail to board enemy Armoury.', 'Rook goes to the rail to board enemy Armoury, along with 1 other.']);
    expect(plan.warnings).toEqual(['Leaves nobody at Harpoon', 'Leaves nobody at Cannons']);
    applyOrder(c, party, order);
    run(c, .5);
    const events = c.events.length;
    expect(applyOrder(c, party, order).map(o => o.note)).toEqual(['Nell already has orders to board enemy Armoury.', 'Rook already has orders to board enemy Armoury.']);
    expect([c.boarding.hooks.player.queue, c.events.length]).toEqual([['nell', 'rook'], events]);
    expect(applyOrder(c, ['rook'], { kind: 'move', space: who(c, 'rook').room })[0].note).toMatch(/^Rook calls off the boarding and goes to Cannons \(/);
    expect(c.boarding.hooks.player.queue).toEqual(['nell']);
    // Retreat does the same for whoever has not crossed yet. Nell is halfway out of the room and turns round.
    expect(applyOrder(c, ['nell', 'rook'], { kind: 'retreat' }).map(o => [o.ok, o.note])).toEqual([
      [true, expect.stringMatching(/^Nell calls off the boarding and (turns back to|stays in) Harpoon/)], [false, 'Rook is already aboard your ship.']]);
    expect(c.boarding.hooks.player).toMatchObject({ active: null, queue: [] });
  });
  it('lets a boarder whose helm is covered call it off, without a tap ever sending a second to the wheel', () => {
    const c = calm(fight('brigantine')), helm = planOf(c.player).helm!, to: Order = { kind: 'move', space: helm };
    applyOrder(c, ['rook', 'kit'], { kind: 'board', space: 6 });
    expect(applyOrder(c, ['nell', 'kit'], to).map(o => o.note)).toEqual([expect.stringMatching(/^Nell goes to Helm/),
      'Kit keeps their orders to board enemy Armoury: Nell is on the way to the wheel, and only one can hold it. Use Call off to stop the boarding.']);
    const plan = previewOrder(c, ['kit'], { kind: 'retreat' });
    expect(plan.people).toMatchObject([{ ok: true, note: 'Kit calls off the boarding and stays in Helm, taking the wheel from Nell, who is then free for other work.' }]);
    expect(plan.warnings).toEqual(['Helm: only Kit will have the wheel, and Nell will be spare there']);
    expect(applyOrder(c, ['kit'], { kind: 'retreat' })).toEqual(plan.people);
    run(c, 40);
    expect(who(c, 'kit')).toMatchObject({ shipId: 'player', room: helm, transit: null });
    expect(stationWorker(c, 'player', helm)?.id).toBe('kit');
  });
  it('says what those it refuses go on doing', () => {
    const c = calm(fight('frigate')), helm = planOf(c.player).helm!, to: Order = { kind: 'move', space: helm };
    applyOrder(c, ['rook'], { kind: 'move', space: 16 });
    run(c, 1);
    expect(applyOrder(c, ['rook'], to)[0].note).toBe('Rook keeps walking to Oars: Kit has the wheel, and only one can hold it.');
    applyOrder(c, ['kit'], { kind: 'move', space: 13 });
    applyOrder(c, ['rook'], to);
    run(c, 12);
    // The poster is on the way to relieve Rook; asking again does not contradict it.
    applyOrder(c, ['kit'], { kind: 'recall' });
    run(c, 1);
    expect(applyOrder(c, ['kit'], to)[0]).toMatchObject({ ok: true, note: expect.stringMatching(/^Kit is already on the way to Helm \(/) });
    // During the cooldown a boarder keeps the old target, and is told so.
    for (const p of c.enemy.crew) p.health = 0;
    applyOrder(c, ['nell'], { kind: 'board', space: 3 });
    while (!(who(c, 'nell').transit?.phase === 'crossing' && who(c, 'nell').transit!.remaining < 1)) step(c, .1);
    applyOrder(c, ['vesper'], { kind: 'board', space: 3 });
    partLine(c, 'player', 'enemy');
    expect(applyOrder(c, ['vesper'], { kind: 'board', space: 4 })[0].note).toMatch(/^Vesper keeps their orders to board enemy [\w ]+: the target can change when the hook is ready, in 12s\.$/);
    expect(who(c, 'vesper').transit?.destinationRoom).toBe(3);
    expect(previewOrder(c, ['rook'], { kind: 'board', space: 4 }).people[0].note).toBe('Rook cannot set off: the hook is ready in 12s.');
    run(c, 1.5);
    applyOrder(c, ['nell'], { kind: 'retreat' });
    expect(applyOrder(c, ['nell'], { kind: 'recall' })[0].note).toBe('Nell is still coming home.');
  });
  it('says who is spare when the poster comes back to a covered helm', () => {
    const c = calm(fight('sloop')), helm = planOf(c.player).helm!;
    for (const p of c.enemy.crew) p.health = 0;
    applyOrder(c, ['kit'], { kind: 'board', space: 2 });
    while (who(c, 'kit').shipId !== 'enemy') step(c, .1);
    applyOrder(c, ['rook'], { kind: 'move', space: helm });
    run(c, 8);
    const spare = ['Helm: only Kit will have the wheel, and Rook will be spare there'], plan = previewOrder(c, ['kit'], { kind: 'retreat' });
    expect(plan).toMatchObject({ warnings: spare, people: [{ note: 'Kit comes home over the enemy rail, taking the wheel from Rook, who is then free for other work.' }] });
    applyOrder(c, ['kit'], { kind: 'retreat' });
    applyOrder(c, ['rook'], { kind: 'move', space: 4 });
    expect(applyOrder(c, ['rook'], { kind: 'move', space: helm })[0].note).toMatch(/^Rook .*Helm.* until Kit is back\.$/);
    run(c, 30);
    expect(stationWorker(c, 'player', helm)?.id).toBe('kit');
    // Recall says the same.
    applyOrder(c, ['kit'], { kind: 'move', space: 4 });
    run(c, 6);
    expect(previewOrder(c, ['kit'], { kind: 'recall' })).toMatchObject({ warnings: ['Leaves nobody at Cannons', ...spare], people: [{ note: expect.stringMatching(/taking the wheel from Rook, who is then free for other work\.$/) }] });
  });
  it('keeps the wheel to one while a boarder only passes through', () => {
    const c = calm(fight('galleon')), helm = planOf(c.player).helm!, group = ['rook', 'nell', 'vesper'], to: Order = { kind: 'move', space: helm };
    applyOrder(c, ['kit'], { kind: 'move', space: 5 });
    invade(c, helm);
    expect(previewOrder(c, group, to)).toMatchObject({ people: group.map(() => ({ ok: true })), warnings: expect.arrayContaining(['Helm: only one can have the wheel after the fight, and 2 others will be spare there']) });
    Object.assign(c.enemy.crew[0], { destination: 3, travel: 3.6 });
    expect(oks(applyOrder(c, group, to))).toEqual([true, false, false]);
  });
  it('still saves after a paused crew is sent to one target after another', () => {
    const c = createFleetCombat(makeFleetShip('galleon', 24)), all = c.player.crew.map(p => p.id);
    for (let space = 1; space <= 6; space++) {
      applyOrder(c, all, { kind: 'board', space });
      expect(c.events.length).toBeLessThanOrEqual(24);
      expect(restoreBattle(snapshotBattle(c)).status).toBe('ok');
    }
    expect(c.events.at(-1)).toMatch(/: boarding /);
  });
  it('does not warn of an empty ship when the order changes nothing', () => {
    const c = calm(fight('sloop'));
    for (const p of c.player.crew) if (p.id === 'kit') p.shipId = 'enemy'; else p.health = 0;
    expect(previewOrder(c, ['rook'], { kind: 'board', space: 2 })).toMatchObject({ people: [{ ok: false }], emptied: [], warnings: [] });
  });
  it('orders people about the enemy ship and home again', () => {
    const c = calm(fight('sloop')), rail = planOf(c.enemy).rail;
    for (const p of c.enemy.crew) if (p.id !== 'enemy-0') p.health = 0;
    applyOrder(c, ['nell'], { kind: 'board', space: rail });
    while (who(c, 'nell').shipId !== 'enemy') step(c, .1);
    expect(applyOrder(c, ['rook'], { kind: 'board', space: 1 })[0].note).toBe('Rook cannot set off: the hook is ready in 12s.');
    expect(applyOrder(c, ['nell', 'rook'], { kind: 'move', space: rail - 1, ship: 'enemy' }).map(o => o.note)).toEqual([
      'Nell goes to enemy Deck gun (1.2s).', 'Rook is still aboard your ship. Use Board to send them over.']);
    expect(applyOrder(c, ['nell'], { kind: 'recall' })[0].note).toBe('Nell is away on the enemy ship. Use Come home to bring them back.');
    expect(applyOrder(c, ['nell', 'rook'], { kind: 'retreat' }).map(o => o.note)).toEqual(['Nell comes home over the enemy rail.', 'Rook is already aboard your ship.']);
    expect(applyOrder(c, ['nell'], { kind: 'retreat' })[0]).toMatchObject({ ok: true, note: 'Nell is already on the way home.' });
    run(c, 20);
    expect(who(c, 'nell')).toMatchObject({ shipId: 'player', room: who(c, 'nell').post });
  });
  it('warns about fires, leaks and an empty ship', () => {
    const c = calm(fight('sloop'));
    c.player.rooms[4].fire = .4; c.player.rooms[2].breach = .2;
    expect(previewOrder(c, c.player.crew.map(p => p.id), { kind: 'board', space: 1 }).warnings).toEqual(expect.arrayContaining(
      ['Leaves nobody at the helm', 'Leaves the fire in Cannons burning', 'Leaves the breach in Harpoon open', 'Leaves nobody to work the ship']));
  });
  it('refuses places that do not exist and a finished battle', () => {
    const c = calm(fight('sloop')), before = state(c);
    for (const space of [-1, 99, 1.5, NaN]) for (const kind of ['move', 'post', 'board'] as const) expect(applyOrder(c, ['rook'], { kind, space })[0].ok).toBe(false);
    expect(state(c)).toBe(before);
    c.result = 'win';
    expect(applyOrder(c, ['rook'], { kind: 'move', space: 0 })[0].note).toBe('The battle is over.');
  });
});

describe('the crew list', () => {
  it('tells repeated names apart and finds them', () => {
    const c = calm(fight('sloop', 24));
    who(c, 'recruit-ada').name = 'Nell'; who(c, 'recruit-wolf').name = 'Nell';
    const nells = crewList(c, { name: ' nELL ' });
    expect(nells.map(r => r.label)).toEqual(['Nell (1)', 'Nell (2)', 'Nell (3)']);
    expect(crewList(c, { name: 'nell (2' }).map(r => r.id)).toEqual(['recruit-ada']);
    expect(applyOrder(c, ['recruit-ada'], { kind: 'move', space: 5 })[0].note).toMatch(/^Nell \(2\) /);
    expect(new Set(crewList(c).map(r => r.label)).size).toBe(24);
  });
  it('sorts stably and filters by place and job', () => {
    const c = calm(fight('galleon', 24)), ids = c.player.crew.map(p => p.id);
    expect(crewList(c).map(r => r.id)).toEqual(ids);
    const names = crewList(c, { sort: 'name' }).map(r => r.name);
    expect(names).toEqual([...names].sort());
    applyOrder(c, ids.slice(4), { kind: 'move', space: 16 });
    run(c, 20);
    expect(crewList(c, { sort: 'place' }).filter(r => r.space === 16).map(r => r.id)).toEqual(everyoneIn(c, 16));
    expect(crewList(c, { job: 'work' }).map(r => r.id)).toContain('kit');
    expect(crewList(c, { job: 'work', place: 0 })).toMatchObject([{ id: 'kit', doing: 'Steering', atPost: true, state: 'aboard', bound: null }]);
  });
  it('follows a boarder from the queue to the enemy deck', () => {
    const c = calm(fight('sloop')), seen: string[] = [];
    for (const p of c.enemy.crew) p.health = 0;
    applyOrder(c, ['rook'], { kind: 'board', space: 8 });
    for (let i = 0; i < 200; i++) {
      const r = crewRow(c, who(c, 'rook')), at = `${r.state} · ${r.doing} · ${r.place} · ${r.bound?.place ?? '-'} · ${r.mission ?? '-'}`;
      if (seen.at(-1) !== at) seen.push(at);
      if (r.bound) expect(r.bound.seconds).toBeGreaterThan(0);
      step(c, .1);
    }
    expect(seen[0]).toBe('boarding · Waiting for the hook · Cannons · - · Boarding enemy Quarters');
    expect(seen).toContain('boarding · Walking · Cannons · Harpoon · Boarding enemy Quarters');
    expect(seen).toContain('boarding · Fixing the hook · Harpoon · - · Boarding enemy Quarters');
    expect(seen).toContain('crossing · Crossing · Between the ships · enemy Harpoon · Boarding enemy Quarters');
    expect(seen.at(-1)).toBe('away · Holding the room · enemy Quarters · - · -');
    expect(crewList(c, { place: 'off' }).map(r => r.id)).toEqual(['rook']);
    expect(everyoneIn(c, 8, 'enemy')).toEqual(['rook']);
  });
  it('selects rooms, decks and single people without giving orders', () => {
    const c = calm(fight('frigate')), before = state(c);
    let picked = toggle([], everyoneOn(c, 0));
    expect(picked).toEqual(c.player.crew.filter(p => p.room < 5).map(p => p.id));
    picked = toggle(picked, 'rook');
    expect(picked.at(-1)).toBe('rook');
    expect(toggle(picked, ['kit', 'rook'])).toEqual(picked.filter(id => id !== 'kit' && id !== 'rook'));
    expect(state(c)).toBe(before);
    applyOrder(c, picked, { kind: 'move', space: 17 });
    const walking = state(c);
    picked = [];
    expect(state(c)).toBe(walking);
    expect(crewList(c, { job: 'walk' }).length).toBeGreaterThan(0);
  });
  it('shows only a count and names for the enemy', () => {
    const c = calm(fight('sloop')), p = c.enemy.crew[0];
    expect(enemiesIn(c, 'enemy', p.room)).toEqual({ count: 1, names: [p.name] });
    invade(c, 3);
    expect(enemiesIn(c, 'player', 3)).toEqual({ count: 1, names: [p.name] });
    expect(everyoneIn(c, 3)).not.toContain(p.id);
  });
});
