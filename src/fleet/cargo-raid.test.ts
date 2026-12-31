import { describe, expect, it } from 'vitest';
import { restoreBattle, snapshotBattle } from '../battle-save';
import { conscious, moveCrewById, queueRetreat } from '../boarding';
import { CARGO, atChest, carrier, chestRoom, heist, stepChest } from '../cargo-raid';
import type { Combat, Pirate } from '../combat';
import { enemyJobs } from '../enemy-crew';
import { createFleetCombat, createHeist, makeFleetShip } from '../fleet-battle';
import { ESCAPE_GAP, setHelm } from '../helm';
import { stand } from '../movement';
import { partLine } from '../parties';
import { planOf, type HullId } from '../plans';
import { rivalIntent } from '../rival';
import { createCruise, setSail, type Cruise } from './cruise';
import { advance, resumeBattle, settle, SPOILS, toBattle } from './cruise-battle';
import { restoreCruise, snapshotCruise } from './cruise-save';
import { harbourView } from './cruise-view';
import { applyOrder, previewOrder } from './orders';
import { mission } from './mission';
import { candidates, chestHere, raidReport, raidResult, suggestParty } from './raid-view';

const two = ['nell', 'vesper'];
function enter(p: Pirate, room: number) {
  p.shipId = 'enemy'; p.room = room; p.transit = null; stand(p);
}
function hold() {
  const c = createHeist('brigantine');
  c.paused = false;
  enter(c.player.crew[2], chestRoom(c));
  return c;
}
function replay(c: Combat) {
  const raw = snapshotBattle(c), read = restoreBattle(raw);
  if (read.status !== 'ok') throw Error(JSON.stringify(read));
  expect(read.combat.paused).toBe(true);
  expect(read.combat.raid).toEqual(c.raid);
  expect(JSON.parse(snapshotBattle(read.combat)!)).toEqual(JSON.parse(raw!));
  return read.combat;
}
function until(c: Combat, when: (c: Combat) => boolean, ticks = 700) {
  for (let i = 0; i < ticks && !c.result && !when(c); i++) advance(c);
  expect(when(c), JSON.stringify([c.raid, c.result, c.elapsed, c.events.slice(-3)])).toBe(true);
}
const board = (c: Combat, ids = two) => expect(applyOrder(c, ids, { kind: 'board', space: chestRoom(c) }).every(r => r.ok)).toBe(true);
const recall = (c: Combat) => expect(applyOrder(c, two, { kind: 'retreat' }).every(r => r.ok)).toBe(true);

describe('one pay chest, one carrier (#122)', () => {
  it('only opens in the marked hold, after a continuous second by the same pirate', () => {
    const c = hold(), [,, nell, vesper] = c.player.crew;
    const target = chestRoom(c);
    expect(planOf(c.enemy).spaces[target + 1].kind).toBe('cargo');
    enter(nell, target + 1); stepChest(c, 2);
    expect(c.raid!.chest.state).toBe('hold');
    enter(nell, target); stepChest(c, .6);
    expect(c.raid!.chest).toEqual({ state: 'opening', by: 'nell', progress: .6 });
    c.paused = true;
    stepChest(c, 10);
    previewOrder(c, ['nell'], { kind: 'retreat' });
    expect(c.raid!.chest.state).toBe('opening');
    expect(moveCrewById(c, nell.id, 'enemy', target + 1).ok).toBe(true);
    expect(c.raid!.chest.state).toBe('hold');
    enter(vesper, target); c.paused = false;
    stepChest(c, .5);
    expect(c.raid!.chest).toEqual({ state: 'opening', by: 'vesper', progress: .5 });
    expect(queueRetreat(c, vesper.id).ok).toBe(true);
    expect(c.raid!.chest.state).toBe('hold');
  });

  it('one guard ties up one thief. An escort frees a pair of hands. A fallen carrier costs a fresh count', () => {
    const c = hold(), [,, nell, vesper] = c.player.crew;
    const guard = c.enemy.crew[3];
    stepChest(c, .9);
    enter(guard, chestRoom(c)); stepChest(c, 2);
    expect(c.raid!.chest.state).toBe('hold');
    enter(vesper, chestRoom(c)); nell.health = 60;
    stepChest(c, 1);
    expect(c.raid!.chest).toEqual({ state: 'carried', by: 'vesper' });
    expect(c.result).toBeNull();
    vesper.health = 0; guard.health = 0; stepChest(c, 1);
    expect(c.raid!.chest.state).toBe('hold');
    stepChest(c, .9); expect(c.raid!.chest.state).toBe('opening');
    stepChest(c, .1); expect(carrier(c)).toBe(nell);
    expect(c.raid!.chest.state).toBe('carried');
  });

  it('ignores a thief just passing through or already ordered back to the rail', () => {
    const c = hold();
    moveCrewById(c, 'nell', 'enemy', 0); stepChest(c, 2);
    expect(c.raid!.chest.state).toBe('hold');
    enter(c.player.crew[2], chestRoom(c)); queueRetreat(c, 'nell'); stepChest(c, 2);
    expect(c.raid!.chest.state).toBe('hold');
  });

  it('reinforces a landing it can see, keeps the wheel and a gun, and sends another hand after a thief', () => {
    const c = hold(), plan = planOf(c.enemy);
    enter(c.player.crew[3], 9);
    expect([...enemyJobs(c).values()].filter(j => j.kind === 'repel')).toHaveLength(2);
    enter(c.player.crew[4], 14);
    const jobs = enemyJobs(c), responders = [...jobs.values()].filter(j => j.kind === 'repel');
    expect(responders).toHaveLength(3);
    expect(responders.map(j => j.room)).toContain(plan.haven);
    expect([...jobs.values()].some(j => j.kind === 'post' && j.room === plan.helm)).toBe(true);
    expect([...jobs.values()].some(j => j.kind === 'post' && plan.stations.cannons.includes(j.room))).toBe(true);
    c.raid!.chest = { state: 'carried', by: 'nell' };
    const rooms = [...enemyJobs(c).values()].filter(j => j.kind === 'repel').map(j => j.room);
    expect(rooms.sort()).toEqual([plan.rail, plan.haven, plan.haven, plan.rail].sort());
  });

  it.each(['sloop', 'brigantine', 'frigate', 'galleon'] as HullId[])('steals with two pirates on the %s against live opposition', hull => {
    const c = createHeist(hull);
    expect(heist(c)).toBe(true);
    board(c);
    until(c, q => q.raid!.chest.state === 'carried');
    expect(c.result).toBeNull();
    expect(atChest(c).party.length).toBeGreaterThan(atChest(c).guards.length);
    recall(c);
    until(c, q => !!q.result);
    expect(c.result).toBe('win');
    expect(c.raid!.chest.state).toBe('home');
    expect(carrier(c)?.shipId).toBe('player');
    expect(carrier(c)?.health).toBeGreaterThan(0);
    expect(c.enemy.crew.filter(conscious).length).toBeGreaterThan(2);
    expect(c.enemy.hull).toBeGreaterThan(0);
    expect(c.player.hull).toBeGreaterThan(0);
    expect(c.boarding.finalized).toBe(false);
    expect(c.paused).toBe(true);
    expect(snapshotBattle(c)).toBeNull();
  });

  it('retains the objective across reloads and a severed rope. Turning around is not delivery', () => {
    let c = createHeist('brigantine');
    board(c);
    until(c, q => q.player.crew.some(p => p.transit?.phase === 'crossing'));
    c = replay(c);
    until(c, q => q.raid!.chest.state === 'opening');
    c = replay(c);
    until(c, q => q.raid!.chest.state === 'carried');
    c = replay(c);
    recall(c);
    until(c, q => carrier(q)?.transit?.phase === 'crossing');
    for (let i = 0; i < 6; i++) advance(c);
    c = replay(c);
    partLine(c, 'player', 'enemy');
    expect(carrier(c)?.transit?.turned).toBe(true);
    c = replay(c);
    advance(c);
    expect(c.result).toBeNull();
    expect(c.raid!.chest.state).toBe('carried');
    until(c, q => !!q.result);
    expect(c.result).toBe('win');
  });

  it('never credits a fall near the home end, even when the casualty is hauled aboard', () => {
    const c = createHeist('brigantine');
    board(c); until(c, q => q.raid!.chest.state === 'carried'); recall(c);
    until(c, q => carrier(q)?.transit?.phase === 'crossing' && carrier(q)!.transit!.remaining < 1);
    const p = carrier(c)!; p.health = 0; advance(c);
    expect(p.shipId).toBe('player');
    expect(c.raid!.chest.state).toBe('hold');
    expect(c.result).toBeNull();
  });

  it.each(['player', 'enemy'] as const)('checks the %s hull after the very tick that lands the chest', side => {
    const c = createHeist('brigantine');
    board(c); until(c, q => q.raid!.chest.state === 'carried'); recall(c);
    until(c, q => carrier(q)?.transit?.phase === 'crossing' && carrier(q)!.transit!.remaining < .101);
    // Flood damage comes after movement. Starting this tick with a wreck would skip landing altogether.
    c[side].hull = .001; c[side].rooms[0].water = 1;
    advance(c);
    expect(c[side].hull).toBe(0);
    expect(carrier(c)?.shipId).toBe('player');
    expect(carrier(c)?.health).toBeGreaterThan(0);
    expect(c.raid!.chest.state).toBe('carried');
    expect(c.result).toBe('lose');
    expect(raidResult(c).title).toBe(side === 'player' ? 'Ship lost' : 'Raid failed');
  });

  it('recalling the party while they work brings them back empty-handed', () => {
    const c = createHeist('brigantine'); board(c);
    until(c, q => q.raid!.chest.state === 'opening');
    recall(c);
    expect(c.raid!.chest.state).toBe('hold');
    until(c, q => q.player.crew.every(p => p.shipId === 'player' && !p.transit));
    expect(c.result).toBeNull();
    expect(c.raid!.chest.state).toBe('hold');
    expect(raidReport(c, null, true)?.detail).toContain('Hook ready');
    until(c, q => !q.boarding.hooks.player.cooldown);
    expect(raidReport(c, null, true)?.action).toBe('muster');
  });

  it('has no crew wipe victory. A wreck, separation or losing the last thief first fails the mission', () => {
    const c = hold();
    c.enemy.crew.forEach(p => p.health = 0);
    advance(c); expect(c.result).toBeNull();
    c.enemy.hull = 0; advance(c);
    expect(c.result).toBe('lose');
    const gone = createHeist('brigantine');
    setHelm(gone, 'disengage'); gone.helm!.gap = ESCAPE_GAP; advance(gone);
    expect(gone.result).toBe('escaped');
    const lost = createHeist('frigate');
    lost.player.crew.forEach(p => p.health = 0); advance(lost);
    expect(lost.result).toBe('lose');
    for (const player of [true, false]) {
      const q = createHeist('brigantine');
      q.raid!.chest = { state: 'carried', by: 'nell' };
      q[player ? 'player' : 'enemy'].hull = 0;
      stepChest(q, 1); advance(q);
      expect(q.result).toBe('lose');
      expect(q.raid!.chest.state).toBe('carried');
    }
  });

  it('guides the captain to the hold and home after the last defender falls', () => {
    const c = createHeist('galleon');
    const all = c.player.crew.map(p => p.id);
    expect(applyOrder(c, all, { kind: 'board', space: planOf(c.enemy).helm! }).every(r => r.ok)).toBe(true);
    until(c, q => !q.enemy.crew.some(conscious), 1200);
    expect(c.result).toBeNull();
    expect(c.raid!.chest.state).toBe('hold');
    const saved = replay(c);
    expect(rivalIntent(saved)).toMatchObject({ state: 'stopped', title: 'Nobody left to fight', detail: 'Go to Cargo 1',
      advice: expect.stringContaining('before either ship sinks') });
    const party = saved.player.crew.filter(conscious).map(p => p.id);
    expect(applyOrder(saved, party, { kind: 'move', ship: 'enemy', space: chestRoom(saved) }).every(r => r.ok)).toBe(true);
    until(saved, q => q.raid!.chest.state === 'opening');
    expect(rivalIntent(saved)!.advice).toContain('Cargo 1');
    until(saved, q => q.raid!.chest.state === 'carried');
    expect(rivalIntent(saved)).toMatchObject({ detail: 'Bring it home', advice: expect.stringContaining('Come home') });
    saved.paused = true;
    expect(applyOrder(saved, party, { kind: 'retreat' }).every(r => r.ok)).toBe(true);
    expect(raidReport(saved, null, true)?.detail).toBe('To the rail');
    expect(rivalIntent(saved)).toMatchObject({ detail: 'Stay close', advice: expect.stringContaining('both ships') });
    until(saved, q => !!q.result);
    expect(saved.result).toBe('win');
    expect(rivalIntent(saved)).toBeNull();
  });

  it('discards malformed chest data and keeps existing single battles independent', () => {
    const c = createHeist('sloop');
    for (const chest of [{ state: 'home', by: 'nell' }, { state: 'carried', by: 'enemy-0' }, { state: 'carried', by: 'nell' }, { state: 'opening', by: 'nell', progress: 5 }, { state: 'magic' }]) {
      const forged = JSON.parse(snapshotBattle(c)!);
      forged.elapsed = 20;
      forged.raid.chest = chest;
      expect(restoreBattle(JSON.stringify(forged)).status).toBe('invalid');
    }
    const duel = createFleetCombat(makeFleetShip('sloop'));
    expect(replay(duel).raid).toBeUndefined();
    duel.enemy.hull = 0; advance(duel);
    expect(duel.result).toBe('win');
    expect(duel.boarding.finalized).toBe(true);
  });
});

describe('who should go, and who can come home', () => {
  it.each(['sloop', 'brigantine', 'frigate', 'galleon'] as HullId[])('leaves the helm and battery staffed on a fresh %s', hull => {
    const c = createHeist(hull), before = snapshotBattle(c), available = candidates(c);
    expect(suggestParty(c, available, [])).toEqual(two);
    expect(suggestParty(c, available, ['rook'])).toEqual(['rook']);
    expect(snapshotBattle(c)).toBe(before);
    expect(c.enemy.rooms.filter((_, i) => chestHere(c, i))).toHaveLength(1);
    expect(raidReport(c, null, true)?.action).toBe('muster');
    expect(raidReport(c, null, false)).toBeNull();
  });

  it('distinguishes a tied fight, a cooling hook and an incoming escort', () => {
    const c = createHeist('brigantine'); board(c, ['nell']);
    const view = () => raidReport(c, mission(c, c.player.crew, true), true);
    until(c, q => atChest(q).party.length === 1);
    expect(view()?.subject).toContain('Blocked');
    expect(view()?.detail).toContain('Hook ready');
    expect(view()?.action).toBeUndefined();
    until(c, q => !q.boarding.hooks.player.cooldown);
    expect(view()?.action).toBe('muster');
    expect(candidates(c).map(p => p.id)).not.toContain('nell');
    board(c, ['vesper']);
    expect(view()?.detail).toBe('Help on the way');
    expect(view()?.action).toBeUndefined();
  });

  it('follows the living carrier, including after the selection changes', () => {
    const c = createHeist('brigantine'); board(c);
    until(c, q => q.raid!.chest.state === 'carried');
    expect(raidReport(c, null, true)).toMatchObject({ subject: 'Nell has the chest', action: 'recall' });
    expect(chestHere(c, chestRoom(c))).toBe(false);
    recall(c);
    until(c, q => carrier(q)?.transit?.phase === 'crossing');
    expect(raidReport(c, null, true)?.subject).toContain('Nell');
    expect(raidReport(c, null, true)?.detail).toContain('Crossing');
    until(c, q => !!q.result);
    expect(raidResult(c).line).toContain('10 of 10');
    expect(raidResult(c).title).toBe('Chest secured');
  });
});

function next(v: Cruise) {
  expect(setSail(v).ok).toBe(true);
  return toBattle(v)!;
}
function arrive(v: Cruise, leg: number) {
  while (v.leg < leg) {
    const c = next(v);
    c.enemy.hull = 0; advance(c);
    expect(settle(v, c).ok).toBe(true);
  }
}

describe('optional pay chest in a fleet voyage', () => {
  it('keeps plunder optional if the last enemy falls and calls for the guns after delivery', () => {
    const v = createCruise(12, 'brigantine', 0);
    arrive(v, 3);
    const c = next(v);
    c.enemy.crew.forEach(p => p.health = 0);
    expect(rivalIntent(c)).toMatchObject({ detail: 'Optional chest', advice: expect.stringContaining('20 extra gold') });
    enter(c.player.crew[2], chestRoom(c));
    until(c, q => q.raid!.chest.state === 'carried');
    expect(rivalIntent(c)!.detail).toBe('Bring it home');
    c.helm!.gap = 200;
    expect(queueRetreat(c, 'nell').ok).toBe(true);
    until(c, q => q.raid!.chest.state === 'home');
    expect(rivalIntent(c)).toMatchObject({ detail: 'Sink her', advice: expect.stringContaining('Sink her') });
    expect(c.result).toBeNull();
  });

  it('resumes a pre-raid save on leg three without resetting its battle', () => {
    const v = createCruise(12, 'brigantine', 0);
    arrive(v, 3);
    const c = next(v);
    delete c.raid;
    for (let i = 0; i < 10; i++) advance(c);
    const restored = resumeBattle(v, snapshotBattle(c))!;
    expect(restored.raid).toBeUndefined();
    expect(restored.elapsed).toBe(c.elapsed);
  });

  it('does not pay for a delivered chest after an escape', () => {
    const v = createCruise(12, 'brigantine', 0);
    arrive(v, 3);
    const before = v.gold, c = next(v);
    c.raid!.chest = { state: 'home', by: 'nell' };
    c.elapsed = 50; setHelm(c, 'disengage'); c.helm!.gap = ESCAPE_GAP;
    advance(c);
    expect(c.result).toBe('escaped');
    expect(settle(v, c).ok).toBe(true);
    expect(v.gold).toBe(before);
    expect(v.settled['3:chest']).toBeUndefined();
    expect(restoreCruise(snapshotCruise(v)).status).toBe('ok');
  });

  it.each([3, 5])('pays once on leg %i and preserves the normal result and next harbour', leg => {
    const v = createCruise(12, 'brigantine', 0);
    arrive(v, leg);
    expect(harbourView(v)!.next.chest).toBe(true);
    const before = v.gold, c = next(v);
    expect(c.raid?.kind).toBe('bonus');
    const p = c.player.crew[2]; enter(p, chestRoom(c));
    c.paused = false; c.elapsed = 30;
    c.enemy.crew.filter(q => q.room === p.room).forEach(q => enter(q, 0));
    stepChest(c, 1);
    expect(c.raid?.chest.state).toBe('carried');
    p.shipId = 'player'; p.room = p.destination = planOf(c.player).rail;
    advance(c);
    expect(c.raid?.chest.state).toBe('home');
    expect(c.result).toBeNull();
    const continued = resumeBattle(v, snapshotBattle(c))!;
    expect(continued.raid?.chest.state).toBe('home');
    continued.enemy.hull = 0; advance(continued);
    expect(settle(v, continued).ok).toBe(true);
    expect(settle(v, continued).ok).toBe(false);
    expect(v.gold).toBe(before + SPOILS[leg - 1].gold + CARGO.gold);
    expect(v.leg).toBe(leg + 1);
    expect(v.settled[leg + ':chest']).toBe('plunder');
    expect(harbourView(v)!.next.chest).toBe(false);
    const raw = snapshotCruise(v);
    expect(restoreCruise(raw).status).toBe('ok');
    const bad = JSON.parse(raw);
    bad.gold++; expect(restoreCruise(JSON.stringify(bad)).status).toBe('invalid');
    bad.gold--; bad.settled['1:chest'] = 'plunder';
    expect(restoreCruise(JSON.stringify(bad)).status).toBe('invalid');
  });

  it('winning with someone still carrying the chest does not bank it via the ordinary rescue', () => {
    const v = createCruise(7, 'brigantine', 0); arrive(v, 3);
    const before = v.gold, c = next(v);
    enter(c.player.crew[2], chestRoom(c)); c.raid!.chest = { state: 'carried', by: 'nell' };
    c.enemy.hull = 0; advance(c);
    expect(c.result).toBe('win');
    expect(c.player.crew[2].shipId).toBe('player');
    expect(settle(v, c).ok).toBe(true);
    expect(v.gold).toBe(before + SPOILS[2].gold);
    expect(v.settled['3:chest']).toBeUndefined();
  });
});
