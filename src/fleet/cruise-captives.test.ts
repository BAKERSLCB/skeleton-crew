import { describe, expect, it } from 'vitest';
import { snapshotBattle } from '../battle-save';
import { captiveEvents, freeAtSea, grievance, grievancesOf, isHeld, unrest, type Deed } from '../captives';
import { seeded, type Combat } from '../combat';
import { loyaltyOf, recordOf, tiesOf } from '../crew-memory';
import { HULL_IDS, HULL_PLANS, type HullId } from '../plans';
import { BERTHS, canSail, createCruise, hire, setSail, spaceLeft, type Cruise } from './cruise';
import { advance, resumeBattle, settle, toBattle } from './cruise-battle';
import { ask, canHold, canRansom, hold, HOLDING, putAshore, ransom, setFree, stayChance, survivorsAt, walkAway, wouldJoin } from './cruise-captives';
import { DEALER, dealerAt, FEE, harbourAt, HER_NAMES, herNames, LEGS, NAMES, rivalAt } from './cruise-chart';
import { restoreCruise, snapshotCruise } from './cruise-save';
import { fight, playCruise, POLICIES } from './cruise-sim';
import { harbourView } from './cruise-view';
import { lookOf } from './figures';
import { captiveMarkup, companyMarkup, offersMarkup } from './port-markup';

const text = snapshotCruise;
const reload = (cruise: Cruise): Cruise => { const r = restoreCruise(text(cruise)); if (r.status !== 'ok') throw new Error(JSON.stringify(r)); return r.cruise; };
/** Ends the battle the cruise waits for. `down` of hers are down when she sinks. */
function win(cruise: Cruise, change: (c: Combat) => void = () => {}): Combat {
  if (cruise.phase === 'harbour') setSail(cruise);
  const c = toBattle(cruise)!;
  change(c); c.enemy.hull = 0; advance(c); expect(c.result).toBe('win');
  return c;
}
function at(leg: number, seed = 4, hull: HullId = 'brigantine'): Cruise {
  const cruise = createCruise(seed, hull);
  while (cruise.leg < leg) settle(cruise, win(cruise));
  return cruise;
}
const dealing = (seed: number) => Array.from({ length: LEGS }, (_, i) => i + 1).filter(leg => dealerAt(seed, leg).length);
/** In a harbour where a dealer holds people. */
const market = (hull: HullId = 'brigantine', seed = 4) => at(dealing(seed)[0], seed, hull);
const refused = (cruise: Cruise, act: () => { ok: boolean; reason?: string }) => { const before = text(cruise), told = act(); expect(told.ok).toBe(false); expect(text(cruise)).toBe(before); return told.reason!; };
/** Does something once, and shows that a second tap or a reload adds nothing. */
function once(cruise: Cruise, act: (c: Cruise) => { ok: boolean }): Cruise {
  const twin = reload(cruise);
  expect(act(cruise).ok).toBe(true); expect(act(twin).ok).toBe(true); expect(text(twin)).toBe(text(cruise));
  const again = reload(cruise); expect(text(again)).toBe(text(cruise)); refused(again, () => act(again));
  return again;
}

describe('where people are held (#78)', () => {
  it('is one or two harbours of a voyage, never the first or the last, with nobody met anywhere else', () => {
    const counts = new Set<number>();
    for (let seed = 0; seed < 300; seed++) {
      const legs = dealing(seed), names = legs.flatMap(leg => dealerAt(seed, leg).map(d => d.person.name)), met = Array.from({ length: LEGS }, (_, i) => harbourAt(seed, i + 1).people.map(m => m.person.name)).flat();
      counts.add(legs.length); expect(legs.every(leg => leg >= DEALER.first && leg <= DEALER.last)).toBe(true);
      expect(new Set([...names, ...met]).size).toBe(names.length + met.length);
      for (const leg of legs) for (const { price, person } of dealerAt(seed, leg)) { expect(price).toBeGreaterThan(FEE.hand); expect(lookOf(person).id).not.toBe(person.id); }
      expect(dealerAt(seed, legs[0])).toEqual(dealerAt(seed, legs[0]));
    }
    expect([...counts].sort()).toEqual([1, 2]);
  });
  it('gives everybody aboard every Black Fin ship a name of their own', () => {
    expect(new Set([...HER_NAMES, ...NAMES, 'Kit', 'Rook', 'Nell', 'Vesper']).size).toBe(HER_NAMES.length + NAMES.length + 4);
    for (const seed of [1, 2, 77]) {
      const all = Array.from({ length: LEGS }, (_, i) => herNames(seed, i + 1));
      expect(new Set(all.flat()).size).toBe(all.flat().length);
      for (const hull of HULL_IDS) for (let leg = 1; leg <= LEGS; leg++) expect(all[leg - 1].length).toBeGreaterThanOrEqual(rivalAt(seed, leg, hull).crew);
    }
  });
});

describe('a dealer (#78)', () => {
  it('says the price, the space and what each choice comes to, before anything is done', () => {
    const cruise = market(), [d] = dealerAt(cruise.seed, cruise.leg), before = text(cruise), v = harbourView(cruise)!, [p] = v.captives.dealer;
    expect(p).toMatchObject({ id: d.id, cost: d.price, settled: null }); expect(p.choices.map(c => c.id)).toEqual(['ransom', 'walkAway', 'hold']);
    expect(p.choices[2].means).toMatch(/never agreed.*berth.*can refuse.*Nell/);
    const html = captiveMarkup(p); for (const word of ['Pay and set free', 'Walk away', 'Pay and hold', d.person.line, `${d.price} gold`]) expect(html).toContain(word.replace(/’/g, '’'));
    expect(offersMarkup(v)).toContain(`data-captive="${d.id}"`); expect(text(cruise)).toBe(before);
  });
  it('is paid once and the person goes free, or stays with the dealer when we walk away', () => {
    const cruise = market(), [a, b] = dealerAt(cruise.seed, cruise.leg), { gold } = cruise, crew = cruise.player.crew.length;
    let next = once(cruise, c => ransom(c, a.id));
    expect(next.gold).toBe(gold - a.price); expect(next.player.crew).toHaveLength(crew); expect(next.settled[a.id]).toBe('freed');
    expect(recordOf(next, 'kit')!.memories.at(-1)).toMatchObject({ kind: 'saw-freed', with: a.person.id });
    next = once(next, c => walkAway(c, b.id)); expect(next.settled[b.id]).toBe('declined');
    refused(next, () => hold(next, b.id));
  });
  it('sells nobody without the money, and holds nobody without a berth, but can always be paid to let them go', () => {
    const cruise = market('sloop'), [d] = dealerAt(cruise.seed, cruise.leg), { gold } = cruise;
    cruise.gold = d.price - 1; expect(refused(cruise, () => ransom(cruise, d.id))).toBe('Need 1 more gold'); expect(refused(cruise, () => hold(cruise, d.id))).toBe('Need 1 more gold');
    cruise.gold = gold;
    while (spaceLeft(cruise) > 0) cruise.player.crew.push({ ...cruise.player.crew[0], id: `x${spaceLeft(cruise)}` });
    expect(canHold(cruise, d.id)).toEqual({ ok: false, reason: `No berth free: all ${BERTHS.sloop} are taken` }); expect(canRansom(cruise, d.id)).toEqual({ ok: true });
  });
  it('holds somebody at the price of a berth, with their name, health and past, and the crew saw it', () => {
    const cruise = market(), [d] = dealerAt(cruise.seed, cruise.leg), space = spaceLeft(cruise), nell = loyaltyOf(cruise, 'nell');
    const next = once(cruise, c => hold(c, d.id)), p = next.player.crew.find(q => q.id === d.person.id)!;
    expect(spaceLeft(next)).toBe(space - 1); expect(p).toMatchObject({ name: d.person.name, trait: d.person.trait, health: d.person.health, post: HULL_PLANS.brigantine.haven });
    expect(p.captivity).toEqual({ state: 'held', story: [{ kind: 'bought', leg: next.leg }], strain: 0 });
    expect(loyaltyOf(next, 'nell')).toBeLessThan(nell); expect(recordOf(next, 'nell')!.memories.at(-1)).toMatchObject({ kind: 'saw-held', with: p.id });
    expect(harbourView(next)!.captives.held).toEqual([{ id: p.id, name: p.name, since: next.leg, grievances: ['was bought from a dealer and kept'] }]);
    expect(harbourView(next)!.next.warnings.join()).toContain(`Held aboard: ${p.name}. Unrest `);
    expect(companyMarkup(next)).toContain(`data-free="${p.id}"`);
  });
});

describe('whoever comes off the beaten ship (#78)', () => {
  /** Three legs in, with two of hers down and one of ours. */
  const beaten = (seed = 4) => { const cruise = at(2, seed); const c = win(cruise, c => { c.enemy.crew[1].health = c.enemy.crew[2].health = 0; c.enemy.crew[0].health = 33.4; }); settle(cruise, c); return { cruise, c }; };
  it('is each of them once, the people we fought, as hurt as the fight left them', () => {
    const { cruise, c } = beaten(), all = survivorsAt(cruise);
    expect(all.map(s => s.person.name)).toEqual(c.enemy.crew.map(p => p.name)); expect(new Set(all.map(s => s.id)).size).toBe(all.length);
    expect(all[0]).toMatchObject({ health: 33, water: false }); expect(all[1]).toMatchObject({ health: HOLDING.water, water: true });
    const before = text(cruise); expect(settle(cruise, c).ok).toBe(false); expect(text(cruise)).toBe(before); expect(text(reload(cruise))).toBe(before);
    expect(harbourView(cruise)!.captives.survivors[0].person.condition).toContain('badly hurt');
  });
  it('drowns whoever nobody was left to pull out, and says so', () => {
    const cruise = at(3), c = win(cruise, c => { for (const p of c.enemy.crew) p.health = 0; for (const p of c.player.crew.slice(1)) p.health = 0; });
    settle(cruise, c); expect(survivorsAt(cruise)).toHaveLength(0);
    expect(cruise.log.map(l => l.text)).toContainEqual(expect.stringContaining('Drowned with her: '));
  });
  it('goes ashore free when asked to, or when we sail without a word', () => {
    const { cruise } = beaten(), [first, ...rest] = survivorsAt(cruise), { gold } = cruise;
    const next = once(cruise, c => putAshore(c, first.offer)); expect(next.settled[first.offer]).toBe('freed');
    setSail(next); expect(next.survivors).toEqual([]); for (const s of rest) expect(next.settled[s.offer]).toBe('freed');
    expect(next.gold).toBe(gold); expect(next.player.crew).toHaveLength(4); expect(text(reload(next))).toBe(text(next));
    // It leaves no mark on anybody: it is only what is done.
    expect(next.memory.crew.some(r => r.memories.some(m => m.kind === 'saw-freed' || m.kind === 'saw-held'))).toBe(false);
  });
  it('can be asked, says yes or no in their own words, and signs on like any hand', () => {
    const said = { yes: 0, no: 0 };
    for (let seed = 1; seed < 30; seed++) {
      const { cruise } = beaten(seed), [s] = survivorsAt(cruise), { gold } = cruise, yes = wouldJoin(cruise, s.id);
      const next = once(cruise, c => ask(c, s.offer)), p = next.player.crew.find(q => q.id === s.id);
      said[yes ? 'yes' : 'no']++;
      expect(next.log.at(-1)!.text).toContain('“');
      if (yes) { expect(p).toMatchObject({ name: s.person.name, health: s.health }); expect(p!.captivity).toBeUndefined(); expect(next.gold).toBe(gold - FEE.hand); }
      else { expect(p).toBeUndefined(); expect(next.gold).toBe(gold); expect(next.settled[s.offer]).toBe('freed'); }
    }
    expect(said.yes).toBeGreaterThan(2); expect(said.no).toBeGreaterThan(said.yes);
    const { cruise } = beaten(), [s] = survivorsAt(cruise); cruise.gold = FEE.hand - 1; expect(refused(cruise, () => ask(cruise, s.offer))).toBe('Need 1 more gold');
  });
  it('can be held, and shipmates off the same ship know each other', () => {
    const { cruise } = beaten(), [a, b] = survivorsAt(cruise);
    let next = once(cruise, c => hold(c, a.offer)); next = once(next, c => hold(c, b.offer));
    expect(next.player.crew.filter(isHeld).map(p => p.name)).toEqual([a.person.name, b.person.name]);
    expect(tiesOf(next, a.id)).toContainEqual(expect.objectContaining({ kind: 'bond', with: b.id, reason: 'sailed together before' }));
    expect(captiveEvents(next.player.crew).map(e => [e.id, e.kind])).toEqual([[a.id, 'taken'], [b.id, 'taken']]);
  });
});

it('weighs on somebody who joined us off the same ship as the one we hold (#78)', () => {
  for (let seed = 1; seed < 60; seed++) {
    const cruise = at(2, seed); settle(cruise, win(cruise)); const [a, b] = survivorsAt(cruise);
    if (!wouldJoin(cruise, a.id)) continue;
    expect(ask(cruise, a.offer).ok && hold(cruise, b.offer).ok).toBe(true);
    expect(unrest(cruise.player.crew, cruise.memory).causes.find(x => x.id === a.id)!.text).toBe(`sailed with ${b.person.name} and wants them free`); return;
  }
  throw new Error('nobody joined');
});

describe('to sea with somebody held (#78)', () => {
  const holding = (n = 1, seed = 4) => { const cruise = at(2, seed); settle(cruise, win(cruise)); const them = survivorsAt(cruise).slice(0, n); for (const s of them) expect(hold(cruise, s.offer).ok).toBe(true); return { cruise, ids: them.map(s => s.id) }; };
  it('costs the crew and the held person heart before a shot is fired, and is remembered', () => {
    const { cruise, ids: [id] } = holding(), morale = (who: string) => cruise.player.crew.find(p => p.id === who)!.morale, before = { nell: morale('nell'), kit: morale('kit'), them: morale(id) };
    setSail(cruise);
    expect(before.nell - morale('nell')).toBe(HOLDING.deep); expect(before.kit - morale('kit')).toBe(HOLDING.some); expect(before.them - morale(id)).toBe(HOLDING.held);
    const c = toBattle(cruise)!; expect(isHeld(c.player.crew.find(p => p.id === id)!)).toBe(true); expect(text(reload(cruise))).toBe(text(cruise));
  });
  it('keeps what happened through the checkpoint and home again, once', () => {
    const { cruise, ids: [id] } = holding(); setSail(cruise);
    const c = toBattle(cruise)!, p = c.player.crew.find(q => q.id === id)!; c.boarding.aiEnabled = false;
    p.room = p.destination = 11; c.player.rooms[11].health = 1; p.captivity = { ...p.captivity!, strain: 999 }; for (let i = 0; i < 5; i++) advance(c);
    expect(p.captivity!.refusing).toBeDefined();
    const back = resumeBattle(cruise, snapshotBattle(c))!; expect(back.elapsed).toBe(c.elapsed); expect(back.player.crew.find(q => q.id === id)!.captivity).toEqual(p.captivity);
    // A checkpoint in which their past is different is somebody else's.
    const forged = JSON.parse(snapshotBattle(c)!); forged.player.crew.find((q: { id: string }) => q.id === id).captivity.story[0] = { kind: 'bought', leg: 3 };
    expect(resumeBattle(cruise, JSON.stringify(forged))!.elapsed).toBe(0);
    c.enemy.hull = 0; advance(c); settle(cruise, c);
    const home = cruise.player.crew.find(q => q.id === id)!; expect(home.captivity).toMatchObject({ state: 'held', strain: 0 }); expect(home.captivity!.refusing).toBeUndefined();
    expect(home.captivity!.story.map(d => d.kind)).toEqual(['taken', 'sailed', 'worked', 'refused']); expect(text(reload(cruise))).toBe(text(cruise));
    expect(recordOf(cruise, id)!.memories.map(m => m.kind)).not.toContain('victory');
  });
  it('frees somebody at sea, who says at the next harbour what they want', () => {
    const ends = { stayed: 0, left: 0 };
    for (let seed = 1; seed < 30; seed++) {
      const { cruise, ids: [id] } = holding(1, seed); setSail(cruise);
      const c = win(cruise, c => { expect(freeAtSea(c, id).ok).toBe(true); }); settle(cruise, c);
      const p = cruise.player.crew.find(q => q.id === id), gone = cruise.ashore.find(q => q.id === id);
      expect(!p).toBe(!!gone); expect(text(reload(cruise))).toBe(text(cruise));
      if (p) { ends.stayed++; expect(p.captivity!.state).toBe('joined'); expect(recordOf(cruise, id)!.memories.map(m => m.kind)).toEqual(expect.arrayContaining(['held', 'freed'])); expect(loyaltyOf(cruise, id)).toBeLessThan(50); }
      else { ends.left++; expect(gone!.story.map(d => d.kind)).toEqual(['taken', 'sailed', 'freed', 'left']); }
      expect(cruise.log.some(l => l.text.includes('“'))).toBe(true);
    }
    expect(ends.left).toBeGreaterThan(ends.stayed); expect(ends.stayed).toBeGreaterThan(0);
  });
  it('sets anybody free in harbour, always and for nothing, and keeps their past, their memories and their name', () => {
    let stayed = 0;
    for (let seed = 1; seed < 40; seed++) {
      const { cruise, ids: [id, other] } = holding(2, seed); settle(cruise, win(cruise)); cruise.gold = 0;
      const was = cruise.player.crew.find(p => p.id === id)!, story = was.captivity!.story, memories = recordOf(cruise, id)!.memories.map(m => m.kind);
      const next = once(cruise, c => setFree(c, id)), p = next.player.crew.find(q => q.id === id);
      expect(next.gold).toBe(0);
      const after = p ? p.captivity!.story : next.ashore.find(q => q.id === id)!.story; expect(after.slice(0, story.length)).toEqual(story); expect(grievance(after)).toBe(grievance(story));
      if (!p) continue;
      stayed++; expect(p.id).toBe(id); expect(recordOf(next, id)!.memories.map(m => m.kind).slice(0, memories.length)).toEqual(memories); expect(tiesOf(next, id).map(t => t.with)).toContain(other);
      // Having been held, they mind more than anybody that somebody else is.
      expect(unrest(next.player.crew, next.memory).causes.find(x => x.id === id)!.text).toBe('knows what it is to be held');
    }
    expect(stayed).toBeGreaterThan(0);
  });
  it('makes staying less likely with everything that was done to them, and never certain', () => {
    const sailed: Deed[] = [{ kind: 'bought', leg: 2 }, { kind: 'sailed', leg: 2 }]; expect(stayChance(sailed)).toBeGreaterThan(0); expect(stayChance(sailed)).toBeLessThan(.5);
    expect(stayChance([...sailed, { kind: 'worked', leg: 2 }])).toBeLessThan(stayChance(sailed));
    expect(stayChance([{ kind: 'taken', leg: 2 }, { kind: 'sailed', leg: 2 }, { kind: 'worked', leg: 2 }, { kind: 'hurt', leg: 2 }, { kind: 'refused', leg: 2, why: 'hurt' }])).toBe(0);
  });
  it('is no way to hire anybody: held and set free before we sail, they go ashore, off her or from a dealer', () => {
    let no = 0;
    for (let seed = 1; seed < 40; seed++) {
      const cruise = at(2, seed); settle(cruise, win(cruise));
      const people = [...survivorsAt(cruise).slice(0, 3).map(s => [s.offer, s.id]), ...dealerAt(seed, cruise.leg).map(d => [d.id, d.person.id])];
      for (const [offer, id] of people) {
        if (!hold(cruise, offer).ok) continue;
        no += Number(!wouldJoin(cruise, id)); const said = setFree(cruise, id); expect(said.ok && said.said).toMatch(/I am going|be thanked/);
        expect(cruise.player.crew.some(p => p.id === id)).toBe(false); expect(cruise.ashore.at(-1)!.story.map(d => d.kind)).toEqual([expect.stringMatching(/taken|bought/), 'freed', 'left']);
      }
      expect(text(reload(cruise))).toBe(text(cruise));
    }
    expect(no).toBeGreaterThan(20);
  });
  it('keeps the story of somebody who dies here, and whoever else is held grieves', () => {
    const { cruise, ids: [a, b] } = holding(2);
    settle(cruise, win(cruise, c => { for (const p of c.player.crew) p.health = p.id === 'kit' || p.id === a ? 50 : 0; }));
    expect(cruise.lost.find(l => l.id === b)!.story!.map(d => d.kind)).toEqual(['taken', 'sailed', 'hurt']);
    expect(grievancesOf(cruise.player.crew.find(p => p.id === a)!.captivity!.story).map(g => g.cause)).toContain('mourned'); expect(text(reload(cruise))).toBe(text(cruise));
  });
  it('cannot sail with nobody free aboard, and lets everybody go when nobody is left to hold them', () => {
    const { cruise, ids: [id] } = holding();
    settle(cruise, win(cruise, c => { for (const p of c.player.crew) if (p.id !== id) p.health = 0; }));
    expect(cruise).toMatchObject({ phase: 'over', ending: 'lost' }); expect(cruise.ashore.map(p => p.id)).toEqual([id]); expect(text(reload(cruise))).toBe(text(cruise));
    const other = holding().cruise; other.player.crew = other.player.crew.filter(isHeld); expect(canSail(other).ok).toBe(false);
  });
  it('holds nobody past the last fight', () => {
    const { cruise, ids: [id] } = holding();
    while (cruise.phase !== 'over') settle(cruise, win(cruise));
    expect(cruise.ending).toBe('won'); expect(cruise.player.crew.some(isHeld)).toBe(false); expect(cruise.ashore.map(p => p.id)).toContain(id); expect(text(reload(cruise))).toBe(text(cruise));
  });
});

describe('the saved voyage with people held (#78)', () => {
  it.each(HULL_IDS)('is the same after every step of a captain who tries everything twice and reloads: %s', hull => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 8; seed++) {
      const roll = seeded(seed * 77), pick = <T>(from: readonly T[]) => from[Math.floor(roll() * from.length)];
      let cruise = createCruise(seed, hull);
      while (cruise.phase !== 'over') {
        for (let tap = 0; tap < 9; tap++) {
          const { dealer, survivors, held } = harbourView(cruise)!.captives, ids = [...dealer, ...survivors].map(p => p.id), id = pick([...ids, 'nobody']), them = pick([...held.map(p => p.id), 'kit']), stranger = pick([...harbourAt(seed, cruise.leg).people.map(m => m.id)]);
          const act = pick([ransom, walkAway, putAshore, ask, ask, hold, hold, hold].map(f => () => f(cruise, id)).concat([() => setFree(cruise, them), () => hire(cruise, stranger)]));
          if (act().ok) seen.add(cruise.settled[id] ?? 'x');
          const once = text(cruise); cruise = reload(cruise); expect(text(cruise)).toBe(once);
          act(); expect(text(cruise)).toBe(once); expect(cruise.player.crew.length).toBeLessThanOrEqual(BERTHS[hull]);
          const all = [...cruise.player.crew, ...cruise.lost, ...cruise.ashore].map(p => p.id); expect(new Set(all).size).toBe(all.length);
        }
        const c = win(cruise, c => { for (const p of [...c.player.crew.slice(1), ...c.enemy.crew]) if (roll() < .3) p.health = Math.floor(roll() * 60); for (const p of c.player.crew) if (isHeld(p) && roll() < .2) freeAtSea(c, p.id); for (let i = 0; i < 5; i++) advance(c); });
        settle(cruise, c);
        const once = text(cruise); settle(cruise, c); cruise = reload(cruise); expect(text(cruise)).toBe(once);
      }
    }
    expect(seen).toEqual(new Set(['freed', 'declined', 'joined', 'held', 'x']));
  }, 60_000);
  it('refuses what does not add up', () => {
    const cruise = market(), [d, e] = dealerAt(cruise.seed, cruise.leg); hold(cruise, d.id); const [s, t] = survivorsAt(cruise); hold(cruise, s.offer);
    const good = text(cruise), bad: [string, (v: any) => void][] = [
      ['a captive nobody took', v => { delete v.settled[d.id]; }], ['no story', v => { delete v.ship.crew.at(-1).story; }], ['a story for somebody who signed on', v => { v.ship.crew[0].story = v.ship.crew.at(-1).story; }],
      ['freed without a word', v => { v.settled[d.id] = 'freed'; }], ['a different start', v => { v.ship.crew.at(-1).story[0].kind = 'bought'; }], ['a leg they were not here for', v => { v.ship.crew.at(-1).story.unshift({ kind: 'taken', leg: 1 }); }],
      ['gone and still here', v => { v.ashore.push({ id: d.person.id, name: d.person.name, story: [{ kind: 'bought', leg: v.leg }, { kind: 'freed', leg: v.leg }, { kind: 'left', leg: v.leg }] }); }],
      ['a survivor twice', v => { v.survivors.push(v.survivors[0]); }], ['a survivor already settled', v => { v.survivors.push({ id: s.id, health: 5, water: false }); }], ['a survivor she never had', v => { v.survivors.push({ id: `fin-${v.leg - 1}-14`, health: 5, water: false }); }],
      ['a survivor of another leg', v => { v.survivors[0].id = 'fin-1-0'; }], ['a price nobody could pay', v => { v.settled[e.id] = 'held'; v.gold = 5000; }], ['an unknown kind', v => { v.settled[t.offer] = 'bought'; }],
    ];
    expect(survivorsAt(cruise).length).toBeGreaterThan(0); expect(restoreCruise(good).status).toBe('ok');
    for (const [why, spoil] of bad) { const v = JSON.parse(good); spoil(v); expect(restoreCruise(JSON.stringify(v)).status, why).toBe('invalid'); }
  });
  it('refuses an answer the seed rules out, from somebody who was asked or somebody who was set free', () => {
    const tried = { ask: 0, stay: 0, go: 0 };
    for (let seed = 1; seed < 30; seed++) {
      const cruise = at(2, seed); settle(cruise, win(cruise)); const [s, q] = survivorsAt(cruise); hold(cruise, s.offer); if (q) hold(cruise, q.offer);
      const them = (v: any) => v.ship.crew.find((p: any) => p.id === s.id), changed = (from: string, change: (v: any) => void) => { const v = JSON.parse(from); change(v); return restoreCruise(JSON.stringify(v)).status; };
      if (!wouldJoin(cruise, s.id)) { tried.ask++; expect(changed(text(cruise), v => { v.settled[s.offer] = 'joined'; delete them(v).story; v.gold -= FEE.hand; })).toBe('invalid'); }
      expect(changed(text(cruise), v => { them(v).story.push({ kind: 'freed', leg: v.leg }, { kind: 'joined', leg: v.leg }); })).toBe('invalid');
      settle(cruise, win(cruise)); setFree(cruise, s.id); const good = text(cruise); expect(restoreCruise(good).status).toBe('ok');
      if (cruise.player.crew.some(p => p.id === s.id)) { tried.stay++; expect(changed(good, v => { const p = them(v), end = { kind: 'left', leg: v.leg }; v.ship.crew = v.ship.crew.filter((x: any) => x !== p); v.memory = v.memory.filter((r: any) => r.id !== s.id); v.ashore.push({ id: s.id, name: p.name, story: [...p.story.slice(0, -1), end] }); })).toBe('invalid'); }
      else { tried.go++; expect(changed(good, v => { const p = v.ashore.pop(), { trait } = s.person; v.ship.crew.push({ id: s.id, name: p.name, trait, health: 50, morale: 50, post: 2, story: [...p.story.slice(0, -1), { kind: 'joined', leg: v.leg }] }); v.memory.push({ id: s.id, loyalty: 50, mark: 24, memories: [] }); })).toBe('invalid'); }
    }
    expect(Math.min(tried.ask, tried.stay, tried.go)).toBeGreaterThan(0);
  });
  it('still reads a voyage from before anybody could be held', () => {
    const cruise = at(3), v = JSON.parse(text(cruise)); v.version = 1; delete v.survivors; delete v.ashore;
    const r = restoreCruise(JSON.stringify(v)); expect(r.status).toBe('ok'); if (r.status === 'ok') expect(r.cruise).toEqual({ ...cruise, survivors: [], ashore: [] });
  });
});

describe('a voyage that holds nobody (#78)', () => {
  it('is won on the real engine, with every offer still there', () => {
    expect(playCruise(1, 'sloop', POLICIES[0], fight).ending).toBe('won');
    const cruise = at(4); expect(harbourView(cruise)!.stops.flatMap(s => s.offers).every(o => ['hire', 'repair', 'buyFitting', 'rest'].includes(o.action))).toBe(true); expect(unrest(cruise.player.crew).score).toBe(0);
  }, 60_000);
});
