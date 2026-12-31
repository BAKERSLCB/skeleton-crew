import { describe, expect, it } from 'vitest';
import { queueBoard } from './boarding';
import { benchmarkFeatures, runFight } from './benchmark';
import { WARD_ORDERS } from './benchmark-ward';
import { chartOf, generateChart, nodeAt, passages, secondEditionChart, validateChart, WITCH_EDITION, type Chart } from './chart';
import { stopOffers } from './chart-view';
import { createCombat, makeShip, seeded, step, type Combat } from './combat';
import { commandPrompt, createCommandUI, roomInfo, roomLabel, selectCrew, syncCommands, tapRoom } from './commands';
import type { RunState } from './contracts';
import { cuesSince } from './cues';
import { createCruise, setSail } from './fleet/cruise';
import { toBattle } from './fleet/cruise-battle';
import { fight as fightOn } from './fleet/cruise-sim';
import { GREAT_WARD, liveWard, pastGreatWard, wardBadge, wardLog, wardText, wardTipText } from './great-ward';
import { nodeName } from './identity';
import { HULL_IDS, type HullId } from './plans';
import { enemyAt, enemyOf, PROFILES } from './profiles';
import { commitJump, completeVisit, createRun } from './run';
import { hydrateRun, parseSave, snapshotRun, validateSave } from './save';
import { openBattle } from './spoils';
import { EDITION } from './story-deck';

const { first, rest, warning, stands, hold, room: WITCH } = GREAT_WARD, SEEDS = 1000;
/** Her fight with guns and boarders idle on both sides, so that only the great ward moves. */
function fight(seed = 5): Combat {
  const c = createCombat(makeShip(), 'salt-witch', seeded(seed));
  c.paused = false; c.boarding.aiEnabled = false; c.enemy.power.cannons = c.player.power.cannons = 0; return c;
}
const run = (c: Combat, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10) && !c.result; i++) step(c, .1); };
const kinds = (c: Combat) => cuesSince(c, 0).map(q => q.kind).filter(k => k.startsWith('ward-') && !['ward-hit', 'ward-break'].includes(k));
const rising = (seed = 5) => { const c = fight(seed); run(c, first); expect(c.greatWard!.phase).toBe('rising'); return c; };
const up = (seed = 5) => { const c = rising(seed); run(c, warning); expect(c.greatWard!.phase).toBe('up'); return c; };
/** Fires one shot at this room now and gives the hull it cost her, with her ordinary ward down. */
function shoot(c: Combat, room: number): number {
  c.enemy.ward = 0; c.target = room; c.player.charge = 1; c.player.power.cannons = 2; const before = c.enemy.hull; step(c, .1); c.player.power.cannons = 0; return before - c.enemy.hull;
}
const aboard = (c: Combat, id: string, room = WITCH) => { const p = c.player.crew.find(p => p.id === id)!; p.shipId = 'enemy'; p.room = p.destination = room; for (const e of c.enemy.crew) e.room = e.destination = 5; return p; };
const reload = (r: RunState) => { const s = parseSave(JSON.stringify(snapshotRun(r))); if (s.status !== 'ok') throw new Error(JSON.stringify(s)); return hydrateRun(s.data); };
const last = (chart: Chart) => chart.nodes.find(n => n.kind === 'battle' && n.depth === 4)!;
const WITCH_SEED = Array.from({ length: 50 }, (_, i) => i).find(s => last(generateChart(s)).enemy)!;
/** A voyage sailed to the last battle before the Sovereign; everything on the way is won or answered. */
function atWitch(seed = WITCH_SEED): RunState {
  const r = createRun(seed), goal = last(r.chart).id, leads = (from: string): boolean => from === goal || passages(r.chart, from).some(e => leads(e.to));
  while (r.currentNode !== goal) {
    expect(commitJump(r, passages(r.chart, r.currentNode).find(e => leads(e.to))!.to).ok).toBe(true); if (r.currentNode === goal) break;
    if (r.screen === 'battle') { const c = openBattle(r, false); c.result = 'win'; completeVisit(r, r.activeVisit!.id, { kind: 'battle', combat: c }); }
    else completeVisit(r, r.activeVisit!.id, r.screen === 'port' ? { kind: 'port' } : { kind: 'encounter', choice: 1 });
  }
  return r;
}

describe('her great ward (#30)', () => {
  it('is announced, stands and falls by itself, again and again, at the seconds it says', () => {
    const c = fight(); expect(liveWard(c)).toBeNull(); run(c, first - .1); expect(kinds(c)).toEqual([]); run(c, .1); expect(kinds(c)).toEqual(['ward-chant']);
    expect(wardBadge(c.greatWard!)).toBe(`RISING ${warning}s`); expect(pastGreatWard(c, 0)).toBe(1);
    expect(wardText(c, liveWard(c)!)).toBe(`⚠ Great ward in ${warning}s: your shots will do a quarter. Hit her Ward-witch, or hold it for 3s.`);
    run(c, 5); expect(wardBadge(c.greatWard!)).toBe(`RISING ${warning - 5}s`); run(c, warning - 5.1); expect(c.greatWard!.phase).toBe('rising'); run(c, .1);
    expect(c.greatWard).toMatchObject({ phase: 'up', seconds: stands, rose: 1, stopped: 0 }); expect(wardBadge(c.greatWard!)).toBe(`WARD UP ${stands}s`); expect(pastGreatWard(c, 0)).toBe(GREAT_WARD.through);
    run(c, stands); expect(c.greatWard).toMatchObject({ phase: 'quiet', seconds: rest }); expect(kinds(c)).toEqual(['ward-chant', 'ward-raised', 'ward-faded']); expect(liveWard(c)).toBeNull(); expect(pastGreatWard(c, 0)).toBe(1);
    run(c, rest + warning); expect(c.greatWard!.rose).toBe(2); expect(wardLog(c)).toBe('Her great ward rose twice.');
  });
  it('lets a quarter of every shot through while it stands', () => {
    const plain = rising(), warded = up(); const whole = shoot(plain, 3); expect(whole).toBeGreaterThan(5); expect(shoot(warded, 3)).toBeCloseTo(whole * GREAT_WARD.through, 1); expect(warded.greatWard!.phase).toBe('up');
  });
  it('one shot at her Ward-witch stops it before it rises, even as it would rise, and earns the full rest', () => {
    for (const wait of [0, warning - .1]) { const c = rising(); run(c, wait); shoot(c, WITCH); expect(c.greatWard).toMatchObject({ phase: 'quiet', rose: 0, stopped: 1 }); expect(c.greatWard!.seconds).toBeCloseTo(rest, 0); expect(kinds(c)).toEqual(['ward-chant', 'ward-felled']); expect(c.events.join()).toMatch(/Our shot stopped her great ward/); }
  });
  it('and brings it down once it stands; a shot elsewhere or one she evades does neither', () => {
    const c = up(); shoot(c, 0); expect(c.greatWard!.phase).toBe('up'); c.enemy.power.sails = 2; const luck = c.rng; c.rng = () => 0; shoot(c, WITCH); expect(c.greatWard!.phase).toBe('up'); c.rng = luck; c.enemy.power.sails = 0;
    shoot(c, WITCH); expect(c.greatWard).toMatchObject({ phase: 'quiet', rose: 1, stopped: 0 }); expect(c.events.join()).toMatch(/brought her great ward down/);
  });
  it('is stopped by whoever of ours holds the room for three seconds, and never begins while they stay', () => {
    for (const at of [rising, up]) {
      const c = at(), nell = aboard(c, 'nell'), was = c.greatWard!.phase; run(c, 1); expect(wardBadge(c.greatWard!)).toBe('BREAKING 2s'); expect(wardText(c, c.greatWard!)).toBe(`Nell is ${was === 'up' ? 'bringing down' : 'stopping'} her great ward in her Ward-witch: 2s.`);
      run(c, hold - 1.1); expect(c.greatWard!.phase).toBe(was); run(c, .1); expect(c.greatWard!.phase).toBe('quiet'); expect(c.events.join()).toMatch(was === 'up' ? /Nell brought her great ward down/ : /Nell stopped her great ward/);
      run(c, rest + 10); expect(c.greatWard!.phase).toBe('quiet'); nell.shipId = 'player'; nell.room = nell.destination = 3; run(c, .1); expect(c.greatWard!.phase).toBe('rising');
    }
  });
  it('starts the count again for one who leaves too early', () => {
    const c = rising(), nell = aboard(c, 'nell'); run(c, 2.5); nell.room = nell.destination = 0; run(c, .1); expect(c.greatWard!.breaking).toBe(0); nell.room = nell.destination = WITCH; run(c, 2.5); expect(c.greatWard!.phase).toBe('rising');
  });
  it('can be stopped by a boarding ordered when it is announced', () => {
    const c = createCombat(makeShip(), 'salt-witch', seeded(3)); c.paused = false; c.boarding.aiEnabled = false; run(c, first); expect(c.greatWard!.phase).toBe('rising');
    expect(queueBoard(c, 'nell', WITCH).ok).toBe(true); run(c, warning); expect(c.greatWard).toMatchObject({ phase: 'quiet', rose: 0, stopped: 1 });
  });
  it('waits while the battle is paused, and ends with it', () => {
    const c = rising(), before = structuredClone(c.greatWard); c.paused = true; run(c, 40); expect(c.greatWard).toEqual(before);
    c.paused = false; run(c, 5); c.enemy.hull = 0; run(c, .1); expect(c.result).toBe('win'); const over = structuredClone(c.greatWard); run(c, 30); step(c, .1); expect(c.greatWard).toEqual(over); expect(liveWard(c)).toBeNull();
  });
  it('draws no random number and moves nothing else', () => {
    const draws = (ward: boolean) => { let n = 0; const rng = seeded(9), c = createCombat(makeShip(), 'salt-witch', () => { n++; return rng(); }); c.paused = false; c.player.power.cannons = 0; if (!ward) c.greatWard!.seconds = Infinity; run(c, 80); return [n, c.player.hull, c.enemy.hull, c.player.crew.map(p => p.health)]; };
    expect(draws(true)).toEqual(draws(false));
  });
  it('is hers alone, and she has no fire shot, no bell and no hold to strip', () => {
    for (const enemy of ['black-fin', 'salvage', 'pale-sovereign'] as const) { const c = createCombat(makeShip(), enemy, seeded(3)); expect('greatWard' in c).toBe(false); expect(pastGreatWard(c, WITCH)).toBe(1); expect(enemyOf(c)).toBe(enemy); }
    const c = fight(); expect(enemyOf(c)).toBe('salt-witch'); for (const key of ['strip', 'prize', 'broadsides', 'curse']) expect(key in c, key).toBe(false); expect(PROFILES['salt-witch'].bell).toBeUndefined();
  });
  it('never touches a ship with a fleet hull: not from the start, not in any battle of a cruise', () => {
    for (const hull of HULL_IDS as HullId[]) {
      for (let leg = 1; leg <= 6; leg++) {
        const cruise = createCruise(leg, hull); cruise.leg = leg; expect(setSail(cruise).ok).toBe(true); const c = toBattle(cruise)!; if (leg % 3) { expect('greatWard' in c).toBe(false); continue; }
        c.paused = false; fightOn(c); expect(c.result).toBeTruthy(); expect('greatWard' in c).toBe(false); expect(kinds(c)).toEqual([]); expect(c.events.join()).not.toMatch(/great ward/i);
      }
      const cruise = createCruise(1, hull); setSail(cruise); const ship = toBattle(cruise)!.player; expect(ship.hullClass).toBeDefined(); expect('greatWard' in createCombat(ship, 'salt-witch', seeded(1))).toBe(false);
    }
  });
});

describe('fights with her end, whatever the captain does', () => {
  it.each(WARD_ORDERS.map(o => [o.label, o] as const))('%s: won at home without a raid', (_, o) => {
    for (let seed = 1; seed <= 8; seed++) {
      const c = createCombat(makeShip(), 'salt-witch', seeded(seed)), f = runFight(c, o.orders(), seed, 'second', benchmarkFeatures);
      expect(f.result).toBe('win'); expect(f.activeSeconds).toBeLessThan(330); expect(c.player.crew.every(p => p.shipId === 'player')).toBe(true); expect(c.player.hull).toBeGreaterThan(90);
    }
  });
  it('and answering her is quicker than leaving her to it', () => {
    const seconds = (i: number) => runFight(createCombat(makeShip(), 'salt-witch', seeded(4)), WARD_ORDERS[i].orders(), 4, 'second', benchmarkFeatures).activeSeconds;
    const swung = seconds(0), ignored = seconds(3); expect(swung).toBeLessThan(ignored - 50); expect(seconds(1)).toBeGreaterThan(swung + 20);
  });
});

describe('the one warning line', () => {
  const lead = (c: Combat, ui = createCommandUI()) => commandPrompt(c, ui).primary;
  it('says what to do, then that it is done, and gives way to a boarder', () => {
    const c = rising(), ui = createCommandUI(); expect(lead(c, ui)).toMatchObject({ tone: 'danger', text: expect.stringMatching(/^⚠ Great ward in 15s/) });
    c.player.power.cannons = 2; c.target = WITCH; c.player.charge = .5; expect(lead(c, ui)).toMatchObject({ tone: 'info', text: expect.stringMatching(/^Great ward in 15s\. Your next shot, in \d+s, will stop it\.$/) });
    c.target = 0; const raider = c.enemy.crew[0]; raider.shipId = 'player'; raider.room = raider.destination = 2; expect(lead(c, ui).text).toMatch(/fighting in your Sails/);
  });
  it('says a shot too late to stop it will bring it down', () => { const c = rising(); run(c, 5); c.player.power.cannons = 2; c.target = WITCH; c.player.charge = 0; expect(wardText(c, c.greatWard!)).toMatch(/^Great ward in 10s\. Your next shot, in 1\ds, will bring it down\.$/); });
  it('tells a standing ward as a state, below an answer and a selected pirate', () => {
    const c = up(), ui = createCommandUI(); expect(lead(c, ui)).toEqual({ tone: 'info', text: `Her great ward stands for ${stands}s: your shots do a quarter. Hit her Ward-witch, or hold it for 3s, to bring it down.` });
    c.paused = true; selectCrew(c, ui, 'vesper'); expect(lead(c, ui).text).toMatch(/^Vesper in /);
    // Whoever is bringing it down is not to be called away unawares.
    aboard(c, 'nell'); expect(lead(c, ui)).toEqual({ tone: 'info', text: 'Nell is bringing down her great ward in her Ward-witch: 3s.' });
  });
  it('retires an answer given before it is announced, each time', () => {
    const c = fight(), ui = createCommandUI(), tick = (s: number) => { for (let i = 0; i < s * 10; i++) { step(c, .1); syncCommands(c, ui); } };
    for (const wait of [first, warning + stands + rest]) { tick(wait - 1); c.paused = true; tapRoom(c, ui, 'enemy', 3, benchmarkFeatures); expect(ui.feedback).not.toBeNull(); c.paused = false; tick(1); expect(c.greatWard!.phase).toBe('rising'); expect(ui.feedback).toBeNull(); }
  });
  it('is on her Ward-witch when tapped and in its label, and the iron always', () => {
    const c = fight(), ui = createCommandUI(); expect(roomLabel(c, ui, 'enemy', WITCH)).not.toMatch(/great ward/); expect(roomInfo(c, 'enemy', WITCH)).toMatch(/Iron round it takes a quarter off your shots\.$/); expect(roomInfo(c, 'enemy', 0) + roomInfo(c, 'player', WITCH)).not.toMatch(/Iron|great/);
    run(c, first); expect(roomLabel(c, ui, 'enemy', WITCH)).toMatch(/raises a great ward in 15s, hit or hold it to stop that/); expect(roomInfo(c, 'enemy', WITCH)).toMatch(/raises a great ward in 15s/);
    run(c, warning); expect(roomInfo(c, 'enemy', WITCH)).toMatch(/keeps the great ward up for 30s/); expect(wardTipText(rising(), liveWard(rising())!)).toEqual({ title: 'She is raising a great ward!', body: 'It rises in 15s and stands for 30s. Your shots then do a quarter.', example: 'Try: tap ✹ Cannons, then her Ward-witch. Or board it and hold it for 3s.' });
  });
});

describe('who waits at the last battle before the Sovereign', () => {
  it('is the salvage rig on about half the charts and the Salt Witch on the others, and nobody else moves', () => {
    let hers = 0;
    for (let seed = 0; seed < SEEDS; seed++) {
      const chart = generateChart(seed), before = secondEditionChart(seed), at = last(chart); expect(validateChart(chart)).toBe(true); expect(chart.edition).toBe(WITCH_EDITION); if (at.enemy) hers++;
      expect({ ...chart, edition: EDITION, nodes: chart.nodes.map(({ enemy: _, ...n }) => n) }).toEqual(before); expect(chart.nodes.filter(n => n.enemy)).toEqual(at.enemy ? [at] : []);
      expect(chart.nodes.filter(n => n.kind === 'battle' && n.depth === 2).every(n => enemyAt(n) === 'black-fin')).toBe(true);
    }
    expect(hers / SEEDS).toBeGreaterThan(.45); expect(hers / SEEDS).toBeLessThan(.55); expect(enemyAt(last(generateChart(22)))).toBe('salvage');
  });
  it('is told apart on the chart before Sail, with her habit and reward, and only the rig has a bell', () => {
    for (let seed = 0; seed < 60; seed++) {
      const r = createRun(seed), said = (n: { id: string }) => stopOffers(r, n.id), at = last(r.chart);
      for (const n of r.chart.nodes.filter(n => n.kind === 'battle')) expect(!!said(n).prize, `${seed} ${n.id}`).toBe(enemyAt(n) === 'salvage');
      if (at.enemy) { expect([nodeName(at), nodeName(at, true), said(at)]).toEqual(['The Salt Witch', 'Salt Witch', { arrival: expect.anything(), offers: '⚠ Her Ward-witch raises a great ward · +35 gold if you sink her' }]); expect(JSON.stringify(said(at))).not.toMatch(/bell/i); }
      else expect([nodeName(at), said(at).offers]).toEqual(['The Black Fin salvage rig', '⚠ Her boarders strip your Cargo hold · +35 gold if you sink her']);
      const fin = r.chart.nodes.find(n => n.kind === 'battle' && n.depth === 2)!; expect([nodeName(fin), said(fin)]).toEqual(['The Black Fin', { arrival: expect.anything(), offers: '+35 gold if you sink her' }]);
    }
  });
  it('a chart that names her anywhere else is refused', () => {
    const chart = generateChart(WITCH_SEED), move = (f: (n: Chart['nodes'][number]) => boolean, enemy = 'salt-witch') => ({ ...chart, nodes: chart.nodes.map(n => f(n) ? { ...n, enemy } : n) }) as Chart;
    expect(validateChart(chart)).toBe(true); expect(validateChart(move(n => n.kind === 'boss'))).toBe(false); expect(validateChart(move(n => n.kind === 'battle' && n.depth === 2))).toBe(false); expect(validateChart(move(n => n.kind === 'battle' && n.depth === 4, 'salvage'))).toBe(false); expect(validateChart({ ...chart, edition: EDITION })).toBe(false);
  });
});

describe('a voyage with her in it', () => {
  it('meets the same ship and the same opening after a reload in the middle, and pays once', () => {
    // The app writes its checkpoint as the battle opens, never in the middle of one.
    let r = atWitch(); const saved = JSON.stringify(snapshotRun(r)), c = openBattle(r, false); expect(enemyOf(c)).toBe('salt-witch'); c.paused = false; run(c, first + warning + 1); expect(c.greatWard!.rose + c.greatWard!.stopped).toBeGreaterThan(0);
    const back = parseSave(saved); if (back.status !== 'ok') throw new Error('refused'); r = hydrateRun(back.data); const again = openBattle(r, false); expect(again.greatWard).toEqual({ phase: 'quiet', seconds: first, breaking: 0, rose: 0, stopped: 0 }); expect(again.elapsed).toBe(0); again.paused = false; run(again, first + warning + 1);
    expect([again.greatWard, again.player.hull, again.enemy.hull]).toEqual([c.greatWard, c.player.hull, c.enemy.hull]);
    const gold = r.gold, id = r.activeVisit!.id; shoot(again, WITCH); again.result = 'win'; expect(completeVisit(r, id, { kind: 'battle', combat: again })).toBe(true); expect(completeVisit(r, id, { kind: 'battle', combat: again })).toBe(false);
    r = reload(r); expect(r.gold).toBe(gold + 35); expect(r.bell).toBeUndefined(); expect(r.journal.filter(l => /great ward/.test(l))).toEqual([expect.stringMatching(/^Sank The Salt Witch\. Plundered 35 gold\. .*[Hh]er great ward/)]);
  });
  it('keeps that her tip was shown, and refuses nonsense there', () => {
    const r = atWitch(); r.tutorial!.ward = true; expect(reload(r).tutorial!.ward).toBe(true); const save = snapshotRun(createRun(WITCH_SEED))!; expect('ward' in save.tutorial!).toBe(false);
    expect(validateSave({ ...save, tutorial: { ...save.tutorial!, ward: 'yes' } })).toEqual(expect.any(String));
  });
});

describe('voyages saved before her', () => {
  it('the charts of the second edition are still drawn exactly as they were', () => {
    let h = 0x811c9dc5; for (let seed = 0; seed < 300; seed++) for (const c of JSON.stringify(secondEditionChart(seed))) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    expect(h).toBe(2068868923); // taken from the code before #30
  });
  it('load with their own chart and meet the salvage rig, bell and all, where a new voyage would meet her', () => {
    const fresh = snapshotRun(atWitch())!, old = { ...fresh, chart: secondEditionChart(WITCH_SEED) }; const s = parseSave(JSON.stringify(old)); if (s.status !== 'ok') throw new Error(JSON.stringify(s));
    const r = hydrateRun(s.data), at = nodeAt(r.chart, r.currentNode)!; expect(enemyAt(at)).toBe('salvage'); expect(enemyOf(openBattle(r, false))).toBe('salvage'); expect(r.chart.edition).toBe(EDITION); expect(snapshotRun(r)!.chart).toEqual(old.chart); expect(reload(r).chart).toEqual(old.chart);
  });
  it('no chart passes for one of another edition, and an unknown edition is refused', () => {
    const save = snapshotRun(createRun(WITCH_SEED))!; expect(typeof validateSave(save)).toBe('object');
    for (const edition of [undefined, 2, 4, '3', null]) expect(validateSave(JSON.parse(JSON.stringify({ ...save, chart: { ...save.chart, edition } }))), String(edition)).toBe('chart does not match seed');
    const swapped = structuredClone(save); delete last(swapped.chart as Chart).enemy; expect(validateSave(swapped)).toBe('chart does not match seed'); expect(chartOf(1, 9)).toBeNull();
  });
});
