import { describe, expect, it } from 'vitest';
import { BATTLE_KEY, snapshotBattle } from '../battle-save';
import { postOf, seeded, stationWorker, step, type Combat, type Pirate } from '../combat';
import { loyaltyOf, tiesOf } from '../crew-memory';
import { setHelm } from '../helm';
import { HULL_IDS, HULL_PLANS, type HullId } from '../plans';
import { BERTHS, buyFitting, createCruise, decline, hire, openPost, PRICES, repair, rest, sailor, setSail, spaceLeft, START_GOLD, takeSalvage, yardOffers, type Cruise } from './cruise';
import { advance, CRUISE_BATTLE_KEY, resumeBattle, settle, SPOILS, toBattle } from './cruise-battle';
import { harbourAt, LEGS, rivalAt, strangerId } from './cruise-chart';
import { chooseAmmunition, fittedAt, ITEMS, moveFitting, placeFitting, removeFitting, socketsOf } from './cruise-fittings';
import { CRUISE_KEY, restoreCruise, snapshotCruise } from './cruise-save';
import { fight, playCruise, POLICIES } from './cruise-sim';
import { harbourView } from './cruise-view';
import { applyOrder } from './orders';
import { EXPANDED_SAVE_KEY, SAVE_KEY } from '../save';

const reload = (cruise: Cruise): Cruise => { const r = restoreCruise(snapshotCruise(cruise)); if (r.status !== 'ok') throw new Error(JSON.stringify(r)); return r.cruise; };
const people = (cruise: Cruise) => harbourAt(cruise.seed, cruise.leg).people;
const text = (cruise: Cruise) => snapshotCruise(cruise);
/** Ends the battle the cruise waits for: her hull gives out on the next step. */
function win(cruise: Cruise, change: (c: Combat) => void = () => {}): Combat {
  setSail(cruise);
  const c = toBattle(cruise)!;
  change(c); c.enemy.hull = 0; advance(c);
  expect(c.result).toBe('win');
  return c;
}
function flee(cruise: Cruise, change: (c: Combat) => void = () => {}): Combat {
  setSail(cruise);
  const c = toBattle(cruise)!;
  change(c); expect(setHelm(c, 'disengage').ok).toBe(true); c.helm!.gap = 2999.5; c.enemy.power.sails = 0;
  for (let i = 0; i < 20 && !c.result; i++) advance(c);
  expect(c.result).toBe('escaped');
  return c;
}
/** A cruise standing in the harbour of a leg, with every fight on the way won. */
function at(leg: number, seed = 4, hull: HullId = 'brigantine'): Cruise {
  const cruise = createCruise(seed, hull);
  while (cruise.leg < leg) settle(cruise, win(cruise));
  return cruise;
}
/** The first seed whose harbour on this leg has the stop. */
function find(leg: number, stop: 'wreck' | 'yard' | 'cove' | 'tavern', hull: HullId = 'brigantine'): Cruise {
  for (let seed = 1; ; seed++) if (harbourAt(seed, leg).stops.includes(stop)) return at(leg, seed, hull);
}

describe('the course of a fleet cruise (#71)', () => {
  it('is the same for the same seed, and starts with the same four on every hull', () => {
    for (const hull of HULL_IDS) {
      const cruise = createCruise(9, hull);
      expect(text(cruise)).toBe(text(createCruise(9, hull)));
      expect(cruise.player.crew.map(p => p.name).sort()).toEqual(['Kit', 'Nell', 'Rook', 'Vesper']);
      expect(cruise).toMatchObject({ leg: 1, gold: 25, phase: 'harbour' });
      expect(spaceLeft(cruise)).toBe(BERTHS[hull] - 4);
    }
    expect(harbourView(createCruise(9, 'sloop'))).toEqual(harbourView(createCruise(9, 'sloop')));
    expect(harbourView(createCruise(9, 'sloop'))).not.toEqual(harbourView(createCruise(10, 'sloop')));
  });
  it('lets a captain start with five, on 200 seeds and every hull', () => {
    for (let seed = 0; seed < 200; seed++) for (const hull of HULL_IDS) {
      const cruise = createCruise(seed, hull), offer = harbourView(cruise)!.stops.flatMap(s => s.offers).find(o => o.action === 'hire' && o.available && o.cost <= START_GOLD);
      expect(offer, `seed ${seed} ${hull}`).toBeDefined();
      expect(hire(cruise, offer!.id)).toEqual({ ok: true });
      expect(cruise.player.crew).toHaveLength(5);
    }
  });
  it('offers two or three stops: always people, always something for the ship, and nobody twice', () => {
    for (let seed = 0; seed < 300; seed++) {
      const all: string[] = [];
      let dry = 0;
      for (let leg = 1; leg <= LEGS; leg++) {
        const { stops, people } = harbourAt(seed, leg);
        expect([2, 3]).toContain(stops.length);
        expect(new Set(people.map(m => m.person.line)).size).toBe(people.length);
        expect(stops.includes('tavern') || stops.includes('wreck')).toBe(true);
        expect(stops.includes('yard') || stops.includes('cove')).toBe(true);
        dry = stops.includes('wreck') ? 0 : dry + 1;
        expect(dry).toBeLessThan(2);
        all.push(...people.map(m => m.person.id));
      }
      expect(new Set([...all, 'kit', 'nell', 'rook', 'vesper'].map(id => id.replace('recruit-', ''))).size).toBe(all.length + 4);
    }
  });
  it('meets a bigger Black Fin later, and her flagship last', () => {
    for (let seed = 0; seed < 50; seed++) for (const hull of HULL_IDS) {
      const fins = Array.from({ length: LEGS }, (_, i) => rivalAt(seed, i + 1, hull));
      expect(fins[0].crew).toBeLessThan(4);
      expect(fins.map(f => f.flagship)).toEqual([false, false, false, false, false, true]);
      expect(fins[5].crew).toBeGreaterThan(fins[1].crew);
    }
  });
});

describe('taking people on (#71)', () => {
  it('says who they are, what they cost and what that money would also do', () => {
    const cruise = createCruise(3, 'sloop'), view = harbourView(cruise)!, tavern = view.stops.find(s => s.kind === 'tavern')!;
    const first = tavern.offers[0];
    expect(first.person).toMatchObject({ skill: 'willing to learn' });
    expect(first.text.length).toBeGreaterThan(5);
    expect(first.person!.condition).toMatch(/fit|hurt/);
    expect(view.space).toBe(4);
    const dear = tavern.offers.find(o => o.cost > START_GOLD);
    if (dear) expect(dear).toMatchObject({ available: false, reason: `Need ${dear.cost - 25} more gold` });
    cruise.gold = 40;
    const rich = harbourView(cruise)!.stops.find(s => s.kind === 'tavern')!.offers;
    expect(rich[0].competes.length).toBeGreaterThan(0);
    // The view and the action agree about everything on offer.
    for (const o of harbourView(cruise)!.stops.flatMap(s => s.offers)) {
      const copy = structuredClone(cruise), act = { hire, repair, buyFitting, rest: (c: Cruise) => rest(c) }[o.action];
      expect(act(copy, o.id)).toEqual(o.available ? { ok: true } : { ok: false, reason: o.reason });
    }
  });
  it('knows when a hull has no use for a skill', () => {
    for (let seed = 1; ; seed++) {
      const offer = harbourView(createCruise(seed, 'sloop'))!.stops.flatMap(s => s.offers).find(o => o.person?.trait === 'Witch-touched');
      if (!offer) continue;
      expect(offer.person!.skill).toContain('but this ship has none');
      return;
    }
  });
  it('charges once and never copies anyone, however often it is asked and however often it is loaded', () => {
    const cruise = createCruise(5, 'frigate'), { id, fee, person } = people(cruise)[0];
    expect(hire(cruise, id).ok).toBe(true);
    const after = text(cruise);
    let copy = cruise;
    for (let i = 0; i < 3; i++) {
      copy = reload(copy);
      for (const again of [hire, decline, takeSalvage]) expect(again(copy, id)).toEqual({ ok: false, reason: 'Already aboard' });
      expect(text(copy)).toBe(after);
    }
    expect(copy.gold).toBe(25 - fee);
    expect(copy.player.crew.filter(p => p.id === person.id)).toHaveLength(1);
    // Nor at sea, nor in a later harbour.
    setSail(copy); copy = reload(copy);
    expect(hire(copy, id)).toEqual({ ok: false, reason: 'We are at sea' });
    const c = toBattle(copy)!; c.enemy.hull = 0; advance(c); settle(copy, c); copy = reload(copy);
    expect(hire(copy, id)).toEqual({ ok: false, reason: 'Already aboard' });
    expect(copy.player.crew).toHaveLength(5);
  });
  it('refuses without a berth or without the money, and changes nothing', () => {
    const cruise = createCruise(5, 'sloop'), meet = people(cruise)[0];
    cruise.gold = meet.fee - 1;
    const poor = text(cruise);
    expect(hire(cruise, meet.id)).toEqual({ ok: false, reason: 'Need 1 more gold' });
    expect(text(cruise)).toBe(poor);
    cruise.gold = 1000;
    for (let i = 0; cruise.player.crew.length < 8; i++) cruise.player.crew.push({ ...cruise.player.crew[0], id: `spare-${i}`, name: `Spare ${i}` });
    const full = JSON.stringify(cruise);
    expect(hire(cruise, meet.id)).toEqual({ ok: false, reason: 'No berth free: all 8 are taken' });
    expect(JSON.stringify(cruise)).toBe(full);
    expect(hire(cruise, '1:tavern:9')).toEqual({ ok: false, reason: 'Nobody here by that name' });
    expect(harbourView(cruise)!.stops.find(s => s.kind === 'tavern')!.offers[0]).toMatchObject({ available: false, reason: 'No berth free: all 8 are taken' });
  });
  it('lets people go for good', () => {
    const cruise = createCruise(5, 'sloop'), { id } = people(cruise)[0];
    expect(decline(cruise, id).ok).toBe(true);
    expect(cruise).toMatchObject({ gold: 25, settled: { [id]: 'declined' } });
    expect(hire(reload(cruise), id)).toEqual({ ok: false, reason: 'Already sent on their way' });
    expect(harbourView(cruise)!.stops.flatMap(s => s.offers).find(o => o.id === id)).toMatchObject({ settled: 'declined', available: false });
  });
  it('gives the survivor or the salvage, never both', () => {
    const start = find(3, 'wreck'), m = people(start).find(m => m.stop === 'wreck')!, gold = start.gold, aboard = start.player.crew.length;
    const saved = reload(start), paid = reload(start);
    expect(hire(saved, m.id).ok).toBe(true);
    expect(saved.gold).toBe(gold);
    expect(saved.player.crew.at(-1)).toMatchObject({ name: m.person.name, health: m.person.health });
    expect(m.person.health).toBeLessThan(50);
    expect(saved.memory.crew.at(-1)!.memories.map(x => x.kind)).toEqual(['rescued']);
    expect(takeSalvage(saved, m.id).ok).toBe(false);
    expect(takeSalvage(paid, m.id).ok).toBe(true);
    expect(paid.gold).toBe(gold + m.salvage);
    expect(paid.player.crew).toHaveLength(aboard);
    expect(hire(paid, m.id)).toEqual({ ok: false, reason: 'We took the salvage instead' });
    expect(takeSalvage(start, people(createCruise(start.seed, 'sloop'))[0].id).ok).toBe(false);
  });
  it('still offers the cargo of a wreck when every berth is taken', () => {
    const cruise = find(3, 'wreck', 'sloop'), { id, salvage } = people(cruise).find(m => m.stop === 'wreck')!, gold = cruise.gold;
    const wreck = () => harbourView(cruise)!.stops.find(s => s.kind === 'wreck')!.offers[0];
    expect(wreck()).toMatchObject({ available: true, canSalvage: { available: true, reason: '' } });
    for (let i = 0; spaceLeft(cruise); i++) cruise.player.crew.push({ ...cruise.player.crew[0], id: `spare-${i}`, name: `Spare ${i}` });
    expect(wreck()).toMatchObject({ available: false, reason: 'No berth free: all 8 are taken', salvage, canSalvage: { available: true, reason: '' } });
    expect(takeSalvage(cruise, id)).toEqual({ ok: true });
    expect(cruise.gold).toBe(gold + salvage);
    expect(wreck().canSalvage).toEqual({ available: false, reason: 'We took the salvage instead' });
    expect(takeSalvage(cruise, id)).toEqual({ ok: false, reason: 'We took the salvage instead' });
  });
  it('gives newcomers a post of their own, with a gun for a gunner', () => {
    for (const hull of HULL_IDS) {
      const cruise = createCruise(5, hull);
      cruise.gold = 500;
      for (const m of people(cruise)) hire(cruise, m.id);
      const posts = cruise.player.crew.map(p => p.post);
      if (posts.length <= HULL_PLANS[hull].spaces.length) expect(new Set(posts).size).toBe(posts.length);
    }
    const cruise = createCruise(5, 'frigate');
    for (let seed = 0; ; seed++) {
      const gunner = people(Object.assign(cruise, { seed })).find(m => m.person.trait === 'Gunner');
      if (!gunner) continue;
      cruise.gold = 100; hire(cruise, gunner.id);
      expect(HULL_PLANS.frigate.stations.cannons).toContain(cruise.player.crew.at(-1)!.post);
      return;
    }
  });
  it('never leaves a gun idle for a post that works alone (#81)', () => {
    for (const hull of HULL_IDS) {
      const cruise = createCruise(5, hull), { stations: { cannons, pumps, ward }, rail } = HULL_PLANS[hull], { mounts } = cruise.loadout, idle = () => cannons.filter(id => mounts[id] !== 'empty' && !cruise.player.crew.some(p => p.post === id));
      const come = (trait: Pirate['trait']) => { const post = openPost(cruise, trait), n = cruise.player.crew.length; cruise.player.crew.push(sailor({ id: `new-${n}`, name: `New ${n}`, trait, health: 100, morale: 75 }, post)); return post; };
      for (let guns = idle(), i = 0; guns.length; guns = idle(), i++) expect(guns, hull).toContain(come((['Mender', 'Witch-touched', 'None', 'Gunner'] as const)[i % 4]));
      // Then the pumps, for whoever is quick to mend.
      if (pumps.length) expect(pumps).toContain(come('Mender'));
      // The ward has somebody from the start. With nobody there it is worth more than a second gun.
      if (!ward.length) continue;
      const fresh = createCruise(5, hull); fresh.player.crew.find(p => p.trait === 'Witch-touched')!.post = rail;
      expect([openPost(fresh, 'Witch-touched'), openPost(fresh, 'Mender')]).toEqual([ward[0], cannons.find(id => fresh.loadout.mounts[id] !== 'empty' && !fresh.player.crew.some(p => p.post === id))]);
    }
  });
  it('puts a hire under orders in the next battle, alone and in a group', () => {
    const cruise = createCruise(5, 'brigantine'), { id, person } = people(cruise)[0];
    hire(cruise, id); setSail(cruise);
    const c = toBattle(reload(cruise))!;
    expect(c.player.crew.map(p => p.name)).toContain(person.name);
    expect(applyOrder(c, [person.id], { kind: 'post', space: 9 })).toMatchObject([{ id: person.id, ok: true }]);
    expect(applyOrder(c, ['nell', person.id, 'vesper'], { kind: 'move', space: 10 }).map(o => o.ok)).toEqual([true, true, true]);
    for (let i = 0; i < 100; i++) advance(c);
    expect(c.player.crew.filter(p => p.destination === 10).map(p => p.id)).toContain(person.id);
    c.enemy.hull = 0; advance(c); settle(cruise, c);
    expect(cruise.player.crew.find(p => p.id === person.id)!.post).toBe(9);
    // And their post is still theirs in the battle after that.
    setSail(cruise);
    expect(toBattle(cruise)!.player.crew.find(p => p.id === person.id)).toMatchObject({ room: 9, post: 9 });
  });
});

describe('the ship in harbour (#71, #75, #77)', () => {
  it('sells timber by the lot, each lot once', () => {
    const cruise = createCruise(5, 'brigantine');
    cruise.player.hull = 100; cruise.gold = 39;
    expect(repair(cruise, '1:hull:1').ok).toBe(true);
    expect(cruise).toMatchObject({ gold: 24, player: { hull: 130 } });
    expect(repair(structuredClone(cruise), '1:hull:1')).toEqual({ ok: false, reason: 'Already bought' });
    expect(repair(cruise, '1:hull:2').ok).toBe(true);
    expect(repair(cruise, '1:hull:3')).toEqual({ ok: false, reason: 'Need 1 more gold' });
    expect(cruise).toMatchObject({ gold: 9, player: { hull: 160 } });
    cruise.player.hull = 175;
    expect(yardOffers(cruise).at(-1)).toMatchObject({ id: '1:hull:3', price: 3, repair: { hull: 5 } });
  });
  it('mends a room by how much of it is gone', () => {
    const cruise = createCruise(5, 'brigantine');
    cruise.player.rooms[4].health = 40;
    expect(yardOffers(cruise).find(o => o.repair && 'room' in o.repair)).toMatchObject({ id: '1:room:4', price: 3 * PRICES.roomQuarter });
    expect(repair(cruise, '1:room:4').ok).toBe(true);
    expect(cruise.player.rooms[4].health).toBe(100);
    expect(repair(cruise, '1:room:5')).toEqual({ ok: false, reason: 'Not for sale here' });
    expect(repair(cruise, '1:deckgun').ok).toBe(false);
  });
  it('rests everyone for nothing, once', () => {
    const cruise = find(2, 'cove');
    cruise.player.hull = 100; cruise.player.crew[0].health = 50; cruise.player.crew[0].morale = 40; cruise.player.rooms[3].health = 20;
    const gold = cruise.gold;
    expect(rest(cruise).ok).toBe(true);
    expect(cruise.player).toMatchObject({ hull: 120, crew: [{ health: 80, morale: 50 }, {}, {}, {}] });
    expect(cruise.player.rooms[3].health).toBe(45);
    expect(cruise.gold).toBe(gold);
    expect(cruise.memory.crew[0].memories.at(-1)!.kind).toBe('rested');
    const once = text(cruise);
    expect(rest(reload(cruise)).ok).toBe(false);
    expect(text(cruise)).toBe(once);
    expect(rest(createCruise(5, 'sloop'))).toEqual({ ok: false, reason: 'No quiet water here' });
  });
  it('fits, moves and removes what it owns without making or losing any', () => {
    // By the fifth leg there is a gun from the third among the spares.
    const cruise = at(5), { rail } = HULL_PLANS.brigantine, mount = 2;
    const owned = () => cruise.spares.deckgun + cruise.spares.harpoon + socketsOf('brigantine').filter(s => fittedAt(cruise, s.bay)).length;
    expect([fittedAt(cruise, mount), fittedAt(cruise, rail)]).toEqual(['deckgun', null]);
    expect(placeFitting(cruise, 'harpoon', rail)).toEqual({ ok: false, reason: 'No spare harpoon' });
    expect(buyFitting(cruise, '5:harpoon').ok).toBe(true);
    expect(buyFitting(cruise, '5:harpoon')).toEqual({ ok: false, reason: 'Already bought' });
    expect(owned()).toBe(3);
    for (const bay of [0, 1, 6, 99, -1]) expect(placeFitting(cruise, 'harpoon', bay)).toEqual({ ok: false, reason: 'That does not fit there' });
    expect(placeFitting(cruise, 'harpoon', rail).ok).toBe(true);
    expect(placeFitting(cruise, 'harpoon', rail)).toEqual({ ok: false, reason: 'Already fitted there' });
    expect(moveFitting(cruise, 'harpoon', rail, mount).ok).toBe(true);
    expect([fittedAt(cruise, mount), fittedAt(cruise, rail)]).toEqual(['harpoon', 'deckgun']);
    expect(moveFitting(cruise, 'harpoon', rail, mount).ok).toBe(false);
    expect(removeFitting(cruise, mount).ok).toBe(true);
    expect(removeFitting(cruise, mount).ok).toBe(false);
    expect(placeFitting(cruise, 'harpoon', rail).ok).toBe(true);
    expect(cruise.spares).toEqual({ deckgun: 2, harpoon: 0, oars: 0 });
    expect(owned()).toBe(3);
    expect(text(reload(cruise))).toBe(text(cruise));
    setSail(cruise);
    expect(placeFitting(cruise, 'deckgun', mount)).toEqual({ ok: false, reason: 'We are at sea' });
    expect((toBattle(cruise)!.player as unknown as { mounts: unknown }).mounts).toEqual({ 2: 'empty', [rail]: 'harpoon' });
  });
  it('sells benches only to a hull built for them', () => {
    const banks = (hull: HullId) => HULL_PLANS[hull].spaces.filter(s => s.kind === 'oars').map(s => s.id);
    expect(HULL_IDS.map(hull => banks(hull).length)).toEqual([0, 0, 1, 2]);
    for (const hull of HULL_IDS) {
      const cruise = createCruise(5, hull);
      cruise.gold = 500;
      expect(socketsOf(hull).filter(s => s.takes.includes('oars')).map(s => s.bay)).toEqual(banks(hull));
      const bought = buyFitting(cruise, '1:oars');
      expect(bought).toEqual(banks(hull).length ? { ok: true } : { ok: false, reason: 'Nowhere to fit rowing benches on this hull' });
      expect(cruise.gold).toBe(bought.ok ? 500 - PRICES.oars : 500);
      expect(placeFitting(cruise, 'oars', HULL_PLANS[hull].haven).ok).toBe(false);
      if (bought.ok) placeFitting(cruise, 'oars', banks(hull)[0]);
      setSail(cruise);
      // The engine takes no oars anywhere but in a rowing bank, and no mount but those on the open deck.
      const ship = toBattle(cruise)!.player as unknown as { oars: Record<number, boolean>; mounts: Record<number, string> };
      expect(ship.oars).toEqual(Object.fromEntries(banks(hull).map((bay, i) => [bay, !i])));
      for (const bay of Object.keys(ship.mounts)) expect(HULL_PLANS[hull].spaces[Number(bay)].kind).toMatch(/^(deckgun|harpoon)$/);
    }
  });
  it('leaves every row where it was when something is bought', () => {
    const cruise = createCruise(5, 'brigantine'), ids = () => harbourView(cruise)!.stops.find(s => s.kind === 'yard')!.offers.map(o => o.id);
    cruise.gold = 500; cruise.player.hull = 100; cruise.player.rooms[4].health = cruise.player.rooms[5].health = 50;
    const rows = ids();
    expect(rows).toEqual(['1:hull:1', '1:room:4', '1:room:5', '1:deckgun', '1:harpoon', '1:oars', '1:chain']);
    for (const [act, id] of [[repair, '1:room:4'], [repair, '1:hull:1'], [buyFitting, '1:deckgun'], [repair, '1:hull:2'], [repair, '1:hull:3']] as const) {
      expect(act(cruise, id)).toEqual({ ok: true });
      expect(ids().slice(0, rows.length)).toEqual(rows);
      const gold = cruise.gold;
      expect(act(cruise, id)).toEqual({ ok: false, reason: 'Already bought' });
      expect(cruise.gold).toBe(gold);
    }
    expect(cruise.player.hull).toBe(180);
    expect(ids()).toEqual([...rows, '1:hull:2', '1:hull:3']);
    const offers = harbourView(cruise)!.stops.find(s => s.kind === 'yard')!.offers;
    for (const [i, text] of [[0, 'Already nailed on.'], [1, 'Already put right.']] as const) expect(offers[i]).toMatchObject({ settled: 'bought', available: false, reason: 'Already bought', text });
    expect(offers[2]).toMatchObject({ settled: null, available: true, cost: 2 * PRICES.roomQuarter });
  });
  it('keeps benches below and chain shot in the magazine', () => {
    for (const hull of ['frigate', 'galleon'] as const) {
      const cruise = createCruise(5, hull), bench = socketsOf(hull).find(s => s.takes.includes('oars'))!.bay;
      cruise.gold = 200;
      expect(HULL_PLANS[hull].spaces[bench].row).toBe(HULL_PLANS[hull].rows.length - 1);
      expect(chooseAmmunition(cruise, 'chain')).toEqual({ ok: false, reason: 'No chain shot aboard' });
      expect(buyFitting(cruise, '1:oars').ok && buyFitting(cruise, '1:chain').ok).toBe(true);
      expect(placeFitting(cruise, 'oars', HULL_PLANS[hull].rail).ok).toBe(false);
      expect(placeFitting(cruise, 'oars', bench).ok).toBe(true);
      expect(chooseAmmunition(cruise, 'chain').ok).toBe(true);
      expect(cruise.loadout).toMatchObject({ ammunition: 'chain', oars: { [bench]: true } });
    }
  });
});

describe('to sea and back (#71)', () => {
  it('opens the same battle from the same harbour, with everybody posted and the damage still there', () => {
    const cruise = createCruise(5, 'frigate');
    cruise.player.hull = 90; cruise.player.rooms[7].health = 35;
    expect(toBattle(cruise)).toBeNull();
    setSail(cruise);
    const before = text(cruise), c = toBattle(cruise)!, again = toBattle(reload(cruise))!;
    expect(snapshotBattle(again)).toBe(snapshotBattle(c));
    expect(c.player.hull).toBe(90);
    expect(c.player.rooms[7].health).toBe(35);
    expect(stationWorker(c, 'player', HULL_PLANS.frigate.helm!)?.id).toBe('kit');
    for (let i = 0; i < 300; i++) advance(c);
    expect(text(cruise)).toBe(before);
    expect(setSail(cruise)).toEqual({ ok: false, reason: 'We are at sea' });
  });
  it('pays for a win once, whatever is handed over again', () => {
    const cruise = createCruise(5, 'brigantine'), old = win(cruise, c => { c.player.hull = 77.4; c.player.rooms[1].health = 41.6; c.player.rooms[1].fire = .5; c.player.crew[1].health = 33.3; });
    expect(settle(cruise, toBattle(cruise)!)).toEqual({ ok: false, reason: 'The battle is not over' });
    expect(settle(cruise, old).ok).toBe(true);
    expect(cruise).toMatchObject({ leg: 2, phase: 'harbour', gold: 25 + SPOILS[0].gold, battle: null, settled: { '5.0:1:battle': 'won' } });
    expect(cruise.player.hull).toBe(77);
    expect(cruise.player.rooms[1]).toEqual({ health: 42, fire: 0, water: 0, breach: 0 });
    expect(cruise.player.crew[1]).toMatchObject({ health: 33, morale: 83, room: cruise.player.crew[1].post });
    expect(cruise.memory.crew[0].memories.map(m => m.kind)).toContain('victory');
    const after = text(cruise);
    expect(settle(cruise, old)).toEqual({ ok: false, reason: 'No battle to settle' });
    expect(settle(reload(cruise), old).ok).toBe(false);
    setSail(cruise);
    expect(settle(cruise, old)).toEqual({ ok: false, reason: 'Not the battle we are waiting for' });
    expect(JSON.parse(text(cruise)).gold).toBe(JSON.parse(after).gold);
  });
  it('comes to the same result through a reload in the middle of the fight', () => {
    const cruise = createCruise(6, 'brigantine');
    hire(cruise, people(cruise)[0].id); setSail(cruise);
    const c = toBattle(cruise)!;
    applyOrder(c, ['nell', 'vesper'], { kind: 'board', space: 4 });
    for (let i = 0; i < 700; i++) advance(c);
    c.paused = true;
    expect(c.result).toBeNull();
    const later = reload(cruise), copy = resumeBattle(later, snapshotBattle(c))!;
    // Fittings are for the engine to keep.
    const plain = (b: Combat) => { const v = JSON.parse(snapshotBattle(b)!); delete v.player.mounts; delete v.player.oars; return v; };
    expect(plain(copy)).toEqual(plain(c));
    expect(c.ledger!.boarded.size).toBeGreaterThan(0); expect(c.ledger!.away.size).toBeGreaterThan(0);
    expect(copy.ledger).toEqual(c.ledger);
    fight(c); fight(copy);
    settle(cruise, c); settle(later, copy);
    expect(cruise.leg).toBe(2);
    expect(text(later)).toBe(text(cruise));
  });
  it('goes on with a fight saved before the ledger knew who was aboard the enemy, or what they held (#33)', () => {
    const cruise = createCruise(1, 'brigantine'); setSail(cruise);
    const c = toBattle(cruise)!, rook = c.player.crew.find(p => p.id === 'rook')!, far = c.enemy.rooms.length - 1;
    for (let i = 0; i < 50; i++) advance(c);
    // Rook holds the last of her rooms: a fleet ship can have more than six.
    rook.shipId = 'enemy'; rook.room = rook.destination = far; c.boarding.capture.enemy[far].captured = true; for (const p of c.enemy.crew) p.health = 0;
    advance(c); c.paused = true;
    const raw = JSON.parse(snapshotBattle(c)!), again = (ledger: object) => resumeBattle(reload(cruise), JSON.stringify({ ...raw, ledger }))!;
    expect(raw.ledger).toMatchObject({ held: [['rook', far]], away: ['rook'] }); expect(far).toBeGreaterThan(5);
    expect(again(raw.ledger).ledger).toEqual(c.ledger);
    const { held: _, away: __, ...older } = raw.ledger, copy = again(older);
    expect(copy.elapsed).toBe(c.elapsed); expect(copy.ledger).toEqual({ ...c.ledger, held: new Map(), away: new Set() });
    advance(copy); expect([...copy.ledger!.away]).toEqual(['rook']);
    for (const bad of [{ held: [['rook', far + 1]] }, { held: [['rook', 1.5]] }, { held: [['nobody', 1]] }, { away: ['nobody'] }, { away: 'rook' }]) expect(again({ ...raw.ledger, ...bad }).elapsed, JSON.stringify(bad)).toBe(0);
  });
  it('starts the fight again when the checkpoint is of another battle, or is no checkpoint', () => {
    const cruise = createCruise(6, 'brigantine'), other = createCruise(7, 'brigantine');
    setSail(cruise); setSail(other);
    const opening = snapshotBattle(toBattle(cruise)!);
    for (const raw of [null, 'junk', snapshotBattle(toBattle(other)!)]) expect(snapshotBattle(resumeBattle(cruise, raw)!)).toBe(opening);
    const raw = JSON.parse(opening!);
    for (const bad of [{ ...raw, battleId: 'x y' }, { ...raw, ledger: undefined }, { ...raw, ledger: { ...raw.ledger, burn: [['nobody', 3]] } }, { ...raw, ledger: { ...raw.ledger, startHull: 999 } }]) {
      expect(snapshotBattle(resumeBattle(cruise, JSON.stringify({ ...bad, elapsed: 50 }))!)).toBe(opening);
    }
  });
  it('never goes on with the battle of a cruise that was given up', () => {
    const old = createCruise(5, 'brigantine', 1), next = createCruise(5, 'brigantine', 2);
    setSail(old); setSail(next);
    const c = toBattle(old)!;
    for (let i = 0; i < 300; i++) advance(c);
    c.enemy.hull = 3; c.paused = true;
    const checkpoint = snapshotBattle(c);
    expect(resumeBattle(reload(old), checkpoint)).toMatchObject({ enemy: { hull: 3 } });
    expect(resumeBattle(next, checkpoint)).toMatchObject({ elapsed: 0, enemy: { hull: 180 } });
    c.enemy.hull = 0; advance(c);
    expect(settle(next, c)).toEqual({ ok: false, reason: 'Not the battle we are waiting for' });
    // Apart from its name it is the same cruise: the seed still decides the fight.
    const plain = (cruise: Cruise) => ({ ...JSON.parse(snapshotBattle(toBattle(cruise)!)!), battleId: '' });
    expect(plain(old)).toEqual(plain(next));
    // Even under one name, a ship that sailed with another hull is not this one.
    const hurt = createCruise(5, 'brigantine', 1);
    hurt.player.hull = 90; setSail(hurt);
    expect(resumeBattle(hurt, checkpoint)).toMatchObject({ elapsed: 0, player: { hull: 90 } });
    for (const start of [-1, .5, 2 ** 32]) expect(() => createCruise(5, 'brigantine', start)).toThrow(RangeError);
  });
  it('remembers being patched up only when somebody was', () => {
    const kinds = (cruise: Cruise) => cruise.memory.crew[0].memories.filter(m => m.kind === 'healed').map(m => m.arrival);
    const cruise = createCruise(5, 'brigantine'), hurt = (c: Combat) => { c.player.crew[0].health = 10; };
    for (let leg = 1; leg <= 4; leg++) {
      settle(cruise, win(cruise, hurt));
      expect(cruise.player.crew[0].health).toBe(leg === 4 ? 100 : 10);
      expect(kinds(cruise)).toEqual(leg === 4 ? [4] : []);
    }
    const away = createCruise(5, 'brigantine');
    settle(away, flee(away, hurt));
    expect(away.player.crew[0].health).toBeLessThan(50);
    expect(kinds(away)).toEqual([]);
  });
  it('keeps the dead in the log however often the ship is refitted', () => {
    const cruise = createCruise(5, 'brigantine');
    settle(cruise, win(cruise, c => { for (const id of ['kit', 'rook', 'vesper']) c.player.crew.find(p => p.id === id)!.health = 0; }));
    for (let i = 0; i < 100; i++) { removeFitting(cruise, 2); placeFitting(cruise, 'deckgun', 2); }
    expect(cruise.log).toHaveLength(80);
    expect(cruise.log.slice(0, 2).map(l => l.text)).toEqual([expect.stringMatching(/^Won in /), 'Buried at sea: Vesper.']);
    expect(cruise.log.at(-1)!.text).toBe('Fitted a deck gun at the deck mount.');
    expect(reload(cruise).log).toEqual(cruise.log);
  });
  it('pays nothing for getting away, and leaves whoever was on the wrong ship', () => {
    const cruise = createCruise(5, 'brigantine'), c = flee(cruise, c => { const p = c.player.crew[1]; p.shipId = 'enemy'; p.room = p.destination = 7; });
    expect(settle(cruise, c).ok).toBe(true);
    expect(cruise).toMatchObject({ gold: 25, leg: 2, settled: { '5.0:1:battle': 'escaped' }, lost: [{ id: 'rook', leg: 1, how: 'left behind' }] });
    expect(cruise.player.crew.map(p => p.id)).toEqual(['kit', 'nell', 'vesper']);
    expect(cruise.memory.crew.map(r => r.id)).toEqual(['kit', 'nell', 'vesper']);
    expect(loyaltyOf(cruise, 'nell')).toBeLessThan(60);
    expect(cruise.log.map(l => l.text)).toContain('Left behind on the Black Fin: Rook.');
    // The main battery never stays without an owner.
    expect(cruise.player.crew.map(postOf)).toContain(HULL_PLANS.brigantine.vessel!.watches![1][0]);
    expect(text(reload(cruise))).toBe(text(cruise));
  });
  it('saves as many of the fallen as there are hands to carry them, and remembers the rest', () => {
    const three = createCruise(5, 'brigantine');
    settle(three, win(three, c => { for (const id of ['kit', 'rook', 'vesper']) c.player.crew.find(p => p.id === id)!.health = 0; }));
    // Nell is a mender and carries two.
    expect(three.player.crew.map(p => [p.id, p.health])).toEqual([['kit', 20], ['rook', 20], ['nell', 100]]);
    expect(three.lost).toEqual([{ id: 'vesper', name: 'Vesper', leg: 1, how: 'dead' }]);
    expect(three.log.map(l => l.text)).toContain('Buried at sea: Vesper.');
    expect(three.memory.crew[0].memories.map(m => m.kind)).toEqual(['downed', 'victory', 'rescued']);
    expect(text(reload(three))).toBe(text(three));
    const all = createCruise(5, 'brigantine');
    settle(all, win(all, c => { for (const p of c.player.crew) p.health = 0; }));
    expect(all).toMatchObject({ phase: 'over', ending: 'lost', gold: 25, lost: [{}, {}, {}, {}] });
    expect(text(reload(all))).toBe(text(all));
  });
  it('ends with the ship', () => {
    const cruise = createCruise(5, 'brigantine');
    setSail(cruise);
    const c = toBattle(cruise)!; c.player.hull = 0; advance(c);
    expect(settle(cruise, c).ok).toBe(true);
    expect(cruise).toMatchObject({ phase: 'over', ending: 'lost', gold: 25 });
    expect(harbourView(cruise)).toBeNull();
    for (const act of [() => setSail(cruise), () => hire(cruise, '1:tavern:0'), () => rest(cruise), () => settle(cruise, c)]) expect(act().ok).toBe(false);
    expect(text(reload(cruise))).toBe(text(cruise));
  });
  it('sells a second locker of chain shot', () => {
    const cruise = find(2, 'yard', 'sloop');
    expect(buyFitting(cruise, '2:chain').ok && chooseAmmunition(cruise, 'chain').ok).toBe(true);
    settle(cruise, win(cruise));
    expect(cruise).toMatchObject({ gold: 25 + SPOILS[0].gold + SPOILS[1].gold, loadout: { ammunition: 'chain' } });
    expect(text(reload(cruise))).toBe(text(cruise));
    const more = JSON.parse(text(cruise)); more.gold++;
    expect(restoreCruise(JSON.stringify(more))).toEqual({ status: 'invalid', reason: 'bad gold' });
  });
  it('carries bonds from one battle to the next', () => {
    const cruise = createCruise(5, 'brigantine');
    settle(cruise, win(cruise, c => c.ledger!.together.set('nell|rook', 9)));
    expect(tiesOf(cruise, 'nell')).toMatchObject([{ kind: 'bond', with: 'rook' }]);
    expect(tiesOf(reload(cruise), 'rook')).toMatchObject([{ kind: 'bond', with: 'nell' }]);
  });
  it('hands over what each win promises, and ends with the flagship', () => {
    const cruise = createCruise(8, 'brigantine');
    for (let leg = 1; leg <= LEGS; leg++) {
      expect(cruise.leg).toBe(leg);
      settle(cruise, win(cruise, c => { c.player.hull = 50; c.player.crew[0].health = 40; }));
      const copy = reload(cruise);
      expect(text(copy)).toBe(text(cruise));
      if (leg === 2) expect(cruise).toMatchObject({ gold: 115, loadout: { ammunition: 'round' } });
      if (leg === 3) expect(cruise.spares.deckgun).toBe(1);
      if (leg === 4) expect(cruise.player.crew[0].health).toBe(100);
      if (leg === 5) expect(cruise.player.hull).toBe(110);
    }
    expect(cruise).toMatchObject({ phase: 'over', ending: 'won', gold: 25 + SPOILS.reduce((sum, s) => sum + s.gold, 0) });
    const away = at(LEGS);
    settle(away, flee(away));
    expect(away).toMatchObject({ phase: 'over', ending: 'away' });
    expect(text(reload(away))).toBe(text(away));
  });
});

describe('the saved cruise (#71)', () => {
  it('is the same cruise after every step of a careless captain who taps twice and reloads', () => {
    for (let seed = 1; seed <= 25; seed++) for (const hull of HULL_IDS) {
      const roll = seeded(seed * 31), pick = <T>(from: readonly T[]) => from[Math.floor(roll() * from.length)];
      let cruise = createCruise(seed, hull);
      while (cruise.phase !== 'over') {
        for (let tap = 0; tap < 8; tap++) {
          const id = pick(harbourView(cruise)!.stops.flatMap(s => s.offers)).id, { bay } = pick(socketsOf(hull)), item = pick(ITEMS), to = pick(socketsOf(hull)).bay, shot = pick(['round', 'chain'] as const);
          const act = pick([() => hire(cruise, id), () => hire(cruise, id), () => decline(cruise, id), () => takeSalvage(cruise, id), () => repair(cruise, id), () => buyFitting(cruise, id), () => rest(cruise),
            () => placeFitting(cruise, item, bay), () => removeFitting(cruise, bay), () => moveFitting(cruise, item, bay, to), () => chooseAmmunition(cruise, shot)]);
          act();
          const once = text(cruise);
          cruise = reload(cruise);
          expect(text(cruise)).toBe(once);
          // Asking for the same thing again changes nothing.
          act();
          expect(text(cruise)).toBe(once);
          expect(cruise.player.crew.length).toBeLessThanOrEqual(BERTHS[hull]);
        }
        const hurt = (c: Combat) => { c.player.hull = 40 + Math.floor(roll() * 140); for (const p of c.player.crew) if (roll() < .3) p.health = Math.floor(roll() * 60); };
        const c = roll() < .75 ? win(cruise, hurt) : flee(cruise, c => { const p = c.player.crew.at(-1)!; if (c.player.crew.length > 2) { p.shipId = 'enemy'; p.room = p.destination = 1; } });
        settle(cruise, c);
        const once = text(cruise);
        settle(cruise, c); cruise = reload(cruise);
        expect(text(cruise)).toBe(once);
      }
    }
  }, 30_000);
  it('has a place of its own', () => {
    expect(new Set([CRUISE_KEY, CRUISE_BATTLE_KEY, BATTLE_KEY, SAVE_KEY, EXPANDED_SAVE_KEY]).size).toBe(5);
    expect(CRUISE_KEY).toBe('skeleton-crew.fleet-cruise');
    expect(restoreCruise(null)).toEqual({ status: 'empty' });
  });
  it('refuses anything that does not add up', () => {
    const cruise = at(3), meet = people(cruise)[0];
    cruise.gold += 40; hire(cruise, meet.id); cruise.gold -= 40;
    if (cruise.gold < 0) throw new Error('fixture');
    const good = text(cruise), raw = () => JSON.parse(good);
    expect(restoreCruise(good).status).toBe('ok');
    const bad: [string, (v: any) => void][] = [
      ['unknown field', v => { v.cheat = 1; }],
      ['unknown field in a person', v => { v.ship.crew[0].wings = 2; }],
      ['version', v => { v.version = 4; }],
      ['negative gold', v => { v.gold = -1; }],
      ['more gold than was ever paid', v => { v.gold = 5000; }],
      ['a copy', v => { v.ship.crew.push(v.ship.crew[0]); v.memory.push(v.memory[0]); }],
      ['a stranger', v => { v.ship.crew[4].id = 'recruit-nobody'; v.memory[4].id = 'recruit-nobody'; }],
      ['a new trait', v => { v.ship.crew[0].trait = 'Gunner'; }],
      ['somebody gone', v => { v.ship.crew.pop(); v.memory.pop(); }],
      ['a hire nobody made', v => { delete v.settled[meet.id]; }],
      ['an offer that was not there', v => { v.settled['3:tavern:7'] = 'declined'; }],
      ['a harbour not reached', v => { v.settled['4:hull:1'] = 'bought'; }],
      ['salvage from a tavern', v => { v.settled['1:tavern:0'] = 'salvage'; }],
      ['a battle not fought', v => { v.settled['4.0:3:battle'] = 'won'; }],
      ['a battle forgotten', v => { delete v.settled['4.0:2:battle']; }],
      ['a gun from nowhere', v => { v.spares.deckgun = 1; }],
      ['a mount that is not there', v => { v.loadout.mounts['0'] = 'deckgun'; }],
      ['chain shot lost', v => { delete v.loadout.ammunition; }],
      ['a battle in harbour', v => { v.battle = { id: '4.0:3:battle', seed: 1 }; }],
      ['an ending too soon', v => { v.phase = 'over'; v.ending = 'won'; }],
      ['a sunk ship', v => { v.ship.hull = 0; }],
      ['too few rooms', v => { v.ship.rooms.pop(); }],
      ['too much power', v => { v.ship.power.cannons = 9; }],
      ['a dead hand', v => { v.ship.crew[0].health = 0; }],
      ['a post at sea', v => { v.ship.crew[0].post = 90; }],
      ['a memory from the future', v => { v.memory[0].memories[0].arrival = 5; }],
      ['a leg too far', v => { v.leg = 7; }],
      ['another hull', v => { v.hull = 'raft'; }],
    ];
    for (const [why, spoil] of bad) { const v = raw(); spoil(v); expect(restoreCruise(JSON.stringify(v)).status, why).toBe('invalid'); }
    for (const junk of ['', '{', '[]', 'null', '{"version":1}', 'x'.repeat(200_000)]) expect(restoreCruise(junk).status, junk.slice(0, 20)).toBe(junk ? 'invalid' : 'empty');
  });
  it('refuses an offer spelled twice, a lot nobody sold and anything nobody paid for', () => {
    const settle1 = (settled: object, spares = {}, hull: HullId = 'brigantine') => { const v = JSON.parse(text(createCruise(5, hull))); Object.assign(v.settled, settled); Object.assign(v.spares, spares); return restoreCruise(JSON.stringify(v)); };
    expect(settle1({}).status).toBe('ok');
    expect(settle1({ '1:deckgun': 'bought' }, { deckgun: 1 })).toEqual({ status: 'invalid', reason: 'more bought than there was gold for' });
    expect(settle1({ '1:hull:1': 'bought' }).status).toBe('invalid');
    // By the fifth harbour there is money, so only the spelling and the order can be wrong.
    const rich = at(5), save = (settled: object, change: (v: any) => void = () => {}) => { const v = JSON.parse(text(rich)); Object.assign(v.settled, settled); v.gold = 0; change(v); return restoreCruise(JSON.stringify(v)).status; };
    const gun = (n: number) => (v: any) => { v.spares.deckgun += n; };
    expect(save({ '5:deckgun': 'bought' }, gun(1))).toBe('ok');
    expect(save({ '5:deckgun': 'bought', '05:deckgun': 'bought' }, gun(2))).toBe('invalid');
    expect(save({ '5:hull:1': 'bought', '5:hull:2': 'bought', '5:room:0': 'bought' })).toBe('ok');
    for (const bad of ['5:hull:0', '5:hull:2', '5:hull:01', '5:hull:40', '5:hull', '5:room:00', '5:room:12', '5:room:99', '5:room', '5:deckgun:0', '5:oars', '05:hull:1', ' 5:hull:1']) expect(save({ [bad]: 'bought' }), bad).toBe('invalid');
    expect(save(Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map(n => [`5:hull:${n}`, 'bought'])))).toBe('invalid');
    // What was spent is gone: the gold left can be no more than what is left over.
    const spent = at(5), before = spent.gold;
    buyFitting(spent, '5:harpoon');
    const v = JSON.parse(text(spent));
    expect(restoreCruise(JSON.stringify(v)).status).toBe('ok');
    v.gold = before;
    expect(restoreCruise(JSON.stringify(v))).toEqual({ status: 'invalid', reason: 'bad gold' });
    // A hire's fee counts the same way.
    const hired = createCruise(5, 'brigantine');
    hire(hired, people(hired)[0].id); hired.gold = START_GOLD;
    expect(restoreCruise(text(hired))).toEqual({ status: 'invalid', reason: 'bad gold' });
    // Money won later does not pay for something bought before it.
    const late = JSON.parse(text(rich)); late.settled['1:deckgun'] = 'bought'; late.spares.deckgun++; late.gold = 0;
    expect(restoreCruise(JSON.stringify(late))).toEqual({ status: 'invalid', reason: 'more bought than there was gold for' });
    const again = JSON.parse(text(rich)); again.settled['5:chain'] = 'bought'; again.gold = 0;
    expect(restoreCruise(JSON.stringify(again))).toEqual({ status: 'invalid', reason: 'bad ammunition' });
  });
  it('refuses more people than there are berths, even if every one of them was hired', () => {
    const cruise = at(3, 4, 'brigantine');
    for (let leg = 1; leg <= 3; leg++) for (const m of harbourAt(4, leg).people) {
      cruise.settled[m.id] = 'joined';
      cruise.player.crew.push({ ...cruise.player.crew[0], id: strangerId(m.person.name), name: m.person.name, trait: m.person.trait });
    }
    const v = JSON.parse(text(cruise));
    if (v.ship.crew.length > 12) { expect(restoreCruise(JSON.stringify(v))).toEqual({ status: 'invalid', reason: 'too many for the berths' }); return; }
    v.hull = 'sloop';
    expect(restoreCruise(JSON.stringify(v)).status).toBe('invalid');
  });
});

describe('a crew that nobody was bought for (#71)', () => {
  it('is big enough to fight the ship by the fourth leg, and can finish', () => {
    for (const hull of ['sloop', 'galleon'] as const) {
      const { legs, ending } = playCruise(1, hull, POLICIES[0]);
      expect(legs[3].crew).toBeGreaterThanOrEqual(8);
      expect(ending).toBe('won');
    }
  }, 60_000);
  it('leaves a battle outside a cruise without a ledger', () => {
    const cruise = createCruise(5, 'sloop');
    setSail(cruise);
    expect(toBattle(cruise)!.ledger).toBeDefined();
    const c = toBattle(cruise)!; delete c.ledger; delete c.battleId;
    step(c, .1);
    expect(JSON.parse(snapshotBattle(c)!)).not.toHaveProperty('ledger');
  });
});
