/**
 * Scripted captains for measuring fleet battles (#81). Each gives only orders a player has, once a second, and every
 * order is counted. `play` runs one battle to its end and writes down what it cost. Nothing here is part of the game.
 */
import { conscious, occupants } from '../boarding';
import { setAmmo, type Ammo } from '../ammo';
import { complies, isBound } from '../captives';
import { allocate, isStation, postOf, type Combat, type Pirate, type System } from '../combat';
import { operator } from '../duty';
import { crewedGuns } from '../gunnery';
import { fireHarpoon, harpoonStatus } from '../harpoon';
import { BOARD_RANGE, createHelm, cutLine, helmStatus, sailCondition, setHelm, type HelmOrder } from '../helm';
import { boardingProblem } from '../parties';
import { HULL_PLANS, kindAt, planDistance, planOf } from '../plans';
import { herChoice, openPlan, type Opening } from '../rival';
import { sailTarget } from '../sails';
import { advance, STEP } from './cruise-battle';
import { choices, choose, endingOf, type Choice } from './demands';
import { applyOrder } from './orders';

/** Orders that were obeyed, by kind. */
export interface Tally { helm: number; people: number; boards: number; aim: number; power: number; lines: number; answers: number }
export const noOrders = (): Tally => ({ helm: 0, people: 0, boards: 0, aim: 0, power: 0, lines: 0, answers: 0 });
export const CAPTAIN_IDS = ['none', 'hold', 'answer', 'close', 'board', 'swarm', 'chain', 'chain-on', 'canvas', 'chain-all', 'chain-run', 'round-run'] as const;
export type CaptainId = typeof CAPTAIN_IDS[number];
/** What each captain does, in words for the report. All but the first also `tend` the ship. */
export const ORDERS: Readonly<Record<CaptainId, string>> = {
  none: 'gives no order in battle',
  hold: 'holds range and tends the ship; never touches power, lines or guns',
  answer: 'two points in the sails; holds range while she wants to board and closes on her otherwise; cuts her lines',
  close: 'two points in the sails; always closes; cuts her lines; shoots a harpoon if there is one',
  board: 'as close, and sends a third of the crew (two at least) over when in range: guns first, then the wheel; brings them home below 40 health',
  swarm: 'as board, with everybody but the helmsman and the first gunner',
  chain: 'as answer, with chain shot at her rigging until her canvas is gone once, then round shot at her guns',
  'chain-on': 'as chain, and back to chain whenever her canvas is above 40 again',
  canvas: 'as chain, with round shot at the rigging: the control for chain',
  'chain-all': 'as answer, with chain shot at her rigging for the whole fight',
  'chain-run': 'as answer, with round shot at her guns; while she runs, chain shot at her rigging until less than half of it pulls',
  'round-run': 'as chain-run, with round shot at the rigging: the control for chain-run',
};
export interface Habits { /** Whether people held aboard are put to work or left in the hold. */ captives?: 'work' | 'rest';
  /** What people who stand up to the captain are told, the first that will do. */ answers?: readonly Choice['id'][] }

/** Sends people where they are needed: the nearest spare hands to fires, leaks and boarders, to the oars when the canvas is gone, and otherwise back to their posts. */
export function tend(c: Combat, t: Tally = noOrders(), work = true) {
  const plan = planOf(c.player), battery = HULL_PLANS[c.player.hullClass!].vessel!.watches![1][0];
  const crew = c.player.crew.filter(p => conscious(p) && p.shipId === 'player' && !p.transit), vital = (p: Pirate) => postOf(p) === plan.helm || postOf(p) === battery;
  const boarders = (room: number) => occupants(c, 'player', room).some(p => p.faction === 'enemy' && conscious(p));
  const landing = new Set(c.enemy.crew.filter(p => p.transit && !p.transit.retreat && conscious(p) && ['attachment', 'crossing'].includes(p.transit.phase)).map(() => plan.rail));
  const trouble = plan.spaces.map(s => s.id).filter(id => boarders(id) || landing.has(id) || c.player.rooms[id].fire > .05 || c.player.rooms[id].breach > .05 || c.player.rooms[id].water > .3)
    .sort((a, b) => Number(boarders(b)) - Number(boarders(a)) || a - b);
  const move = (p: Pirate, space: number) => { if (applyOrder(c, [p.id], { kind: 'move', space })[0].ok) t.people++; };
  const able = (p: Pirate) => !isBound(p) || (work && complies(p)), bound = (p: Pirate) => Number(isBound(p));
  for (const room of trouble) {
    const fight = boarders(room) || landing.has(room), near = (p: Pirate) => planDistance(plan, p.room, room);
    let need = (fight ? 2 : 1) - crew.filter(p => p.destination === room && able(p)).length;
    for (const p of crew.filter(p => able(p) && !trouble.includes(p.destination) && (!vital(p) || boarders(room)) && (!fight || (p.health > 35 && !isBound(p)))).sort((a, b) => Number(vital(a)) - Number(vital(b)) || bound(b) - bound(a) || near(a) - near(b))) {
      if (need-- <= 0) break;
      move(p, room);
    }
  }
  const seats = sailCondition(c, 'player') > .2 ? [] : plan.banks.filter(id => kindAt(c.player, id) === 'oars').flatMap(id => [id, id]), rowing = new Map<Pirate, number>();
  for (const p of seats.length ? crew.filter(p => able(p) && !vital(p) && !trouble.includes(p.destination)).sort((a, b) => bound(b) - bound(a)) : []) if (seats.length) rowing.set(p, seats.shift()!);
  for (const p of crew) { const to = rowing.get(p) ?? postOf(p); if (p.destination !== to && !trouble.includes(p.destination)) move(p, to); }
}
const allot = (c: Combat, t: Tally, from: System, to: System) => { if (allocate(c.player, from, -1)) { allocate(c.player, to, 1); t.power++; } };
function steerTo(c: Combat, t: Tally, order: HelmOrder) { if (c.helm!.orders.player !== order && setHelm(c, order).ok) t.helm++; }
function cutHers(c: Combat, t: Tally) { if (helmStatus(c, 'player')!.cuts === 'theirs' && cutLine(c, 'player').ok) t.lines++; }
function aim(c: Combat, t: Tally, room: number | null) { if (room !== null && c.target !== room) { c.target = room; t.aim++; } }
function load(c: Combat, t: Tally, ammo: Ammo) { if (c.player.ammo && c.player.ammo !== ammo && setAmmo(c, 'player', ammo).ok) t.aim++; }

/** A party that keeps together: her nearest gun, then the next, then her wheel. */
function raid(c: Combat, t: Tally, all: boolean) {
  const plan = planOf(c.enemy), home = planOf(c.player), battery = HULL_PLANS[c.player.hullClass!].vessel!.watches![1][0], ours = c.player.crew.filter(p => conscious(p) && !isBound(p));
  const over = ours.filter(p => p.shipId === 'enemy' || p.transit), goal = [...[...plan.stations.cannons].sort((a, b) => planDistance(plan, a, plan.rail) - planDistance(plan, b, plan.rail)), plan.helm!].find(room => !c.boarding.capture.enemy[room].captured);
  for (const p of over) {
    if (p.shipId !== 'enemy' || p.transit) continue;
    if (p.health < 40) { if (applyOrder(c, [p.id], { kind: 'retreat' })[0].ok) t.boards++; }
    else if (goal !== undefined && p.objective === undefined && p.destination !== goal && applyOrder(c, [p.id], { kind: 'move', space: goal, ship: 'enemy' })[0].ok) t.people++;
  }
  if (over.length || goal === undefined || boardingProblem(c, 'player') || occupants(c, 'player').some(p => p.faction === 'enemy' && conscious(p))) return;
  const spare = ours.filter(p => p.health >= 60 && postOf(p) !== home.helm && postOf(p) !== battery).sort((a, b) => planDistance(home, a.room, home.rail) - planDistance(home, b.room, home.rail));
  const party = spare.slice(0, all ? spare.length : Math.max(2, Math.floor(ours.length / 3)));
  if (party.length > 1) t.boards += applyOrder(c, party.map(p => p.id), { kind: 'board', space: goal }).filter(o => o.ok).length;
}
/** Answers people who stand up to the captain with the first of these that would do now. */
function answerThem(c: Combat, t: Tally, answers: readonly Choice['id'][]) {
  const open = choices(c).filter(x => !x.reason), id = answers.find(a => open.some(x => x.id === a));
  if (id && choose(c, id).ok) t.answers++;
}
export interface Captain { id: CaptainId; react(c: Combat, t: Tally): void }
/** A new one for each battle: some of them remember what they have done. */
export function captain(id: CaptainId, { captives = 'work', answers = ['freed'] }: Habits = {}): Captain {
  let stripped = false;
  return { id, react(c, t) {
    if (id === 'none') return;
    if (c.revolt && c.revolt.stage !== 'over') answerThem(c, t, answers);
    tend(c, t, captives === 'work');
    if (id === 'hold') return;
    if (c.player.power.sails < 2 && c.player.power.ward > 1) allot(c, t, 'ward', 'sails');
    const boarding = id === 'board' || id === 'swarm', { gap } = c.helm!, closing = c.helm!.orders.player === 'close';
    steerTo(c, t, boarding ? gap > (closing ? 300 : 420) ? 'close' : 'maintain' : id !== 'close' && c.rival!.tactic === 'board' ? 'maintain' : 'close');
    cutHers(c, t);
    if (boarding || id === 'close') for (const h of c.player.harpoons ?? []) if (gap > BOARD_RANGE * .75 && harpoonStatus(c, 'player', h.space)?.action === 'fire' && fireHarpoon(c, 'player', h.space).ok) t.lines++;
    if (boarding) raid(c, t, id === 'swarm');
    if (id === 'chain' || id === 'chain-on' || id === 'canvas') {
      const left = sailCondition(c, 'enemy'), [gun] = planOf(c.enemy).stations.cannons;
      if (left <= 0) stripped = true; else if (id === 'chain-on' && left > .4) stripped = false;
      if (stripped) { aim(c, t, gun); load(c, t, 'round'); } else { aim(c, t, sailTarget(c)); load(c, t, id === 'canvas' ? 'round' : 'chain'); }
    }
    if (id === 'chain-all') { aim(c, t, sailTarget(c)); load(c, t, 'chain'); }
    if (id === 'chain-run' || id === 'round-run') {
      const tear = c.rival!.tactic === 'run' && sailCondition(c, 'enemy') > .5;
      aim(c, t, tear ? sailTarget(c) : planOf(c.enemy).stations.cannons[0]); load(c, t, tear && id === 'chain-run' ? 'chain' : 'round');
    }
  } };
}

// ---- her opening --------------------------------------------------------------------
/** Her own choice if a tie in speed were enough for her (#81). `herChoice` asks her to be strictly faster, so ours is taken a hair slower. */
export const choiceWithTie = (c: Combat): Opening => herChoice({ ...c, player: { ...c.player, power: { ...c.player.power, sails: c.player.power.sails - 1e-6 } } });
/** The same battle opened from another distance, or with her choice made another way. Only for one that has not begun. */
export function reopen(c: Combat, { gap = c.helm!.gap, tie = false, opening }: { gap?: number; tie?: boolean; opening?: Opening }): Combat {
  c.helm = { ...createHelm(), gap };
  openPlan(c, opening ?? (tie ? choiceWithTie(c) : undefined));
  return c;
}

// ---- one battle ---------------------------------------------------------------------
export interface FightRecord { result: 'win' | 'lose' | 'escaped' | 'none'; escaped: 'player' | 'enemy' | null; seconds: number; hull: number; hers: number;
  opening: string; turns: number; orders: Tally;
  /** Guns working, of those aboard, over the whole fight. */
  guns: number; mounted: number;
  /** Share of the stations somebody is posted to with nobody working them, with everyone at home and with a party away. */
  empty: number; emptyAway: number | null; away: number;
  /** Seconds to her first hook and to her first raider on our deck, how many landings, and how long any were aboard. */
  hook: number | null; landed: number | null; landings: number; aboard: number;
  /** Ours and hers who went down at any time, and ours left on the wrong ship. */
  downed: number; hersDown: number; left: number;
  revolt: string | null }
export const LIMIT = 1500, REACT = 10;
/** Plays a battle out. `watch` sees it before every order and may put another in its place, such as one from a checkpoint. */
export function play(c: Combat, who: Captain, watch: (c: Combat, tick: number) => Combat = c => c, limit = LIMIT): { c: Combat; record: FightRecord } {
  const orders = noOrders(), downed = new Set<string>(), hers = new Set<string>(), opening = c.rival!.tactic, mounted = c.player.guns!.length, stay = new Set<string>();
  let hook: number | null = null, landed: number | null = null, landings = 0, aboard = 0, looks = 0, guns = 0, away = 0, empty = 0, emptyAway = 0;
  for (let i = 0; !c.result && i < limit / STEP; i++) {
    if (i % REACT === 0) {
      c = watch(c, i); who.react(c, orders);
      const posts = [...new Set(c.player.crew.filter(p => !isBound(p)).map(postOf))].filter(id => isStation(c.player, id)), open = posts.filter(id => !operator(c, 'player', id)).length / Math.max(1, posts.length);
      looks++; guns += crewedGuns(c, 'player');
      if (c.player.crew.some(p => conscious(p) && (p.shipId === 'enemy' || p.transit))) { away++; emptyAway += open; } else empty += open;
      if (c.enemy.crew.some(p => conscious(p) && p.shipId === 'player' && p.transit?.phase !== 'crossing')) aboard++;
    }
    advance(c);
    for (const p of c.player.crew) if (!conscious(p)) downed.add(p.id);
    for (const p of c.enemy.crew) {
      if (!conscious(p)) hers.add(p.id);
      if (hook === null && p.transit?.phase === 'attachment' && !p.transit.retreat) hook = c.elapsed;
      const here = p.shipId === 'player' && p.transit?.phase !== 'crossing';
      if (here && !stay.has(p.id)) { stay.add(p.id); landings++; landed ??= c.elapsed; } else if (!here) stay.delete(p.id);
    }
  }
  const tenth = (n: number) => Math.round(n * 10) / 10, share = (n: number, of: number) => Math.round(1000 * n / Math.max(1, of)) / 1000;
  return { c, record: { result: c.result ?? 'none', escaped: c.helm!.escaped, seconds: tenth(c.elapsed), hull: tenth(c.player.hull), hers: tenth(c.enemy.hull), opening, turns: c.rival!.turns, orders, guns: share(guns, looks), mounted,
    empty: share(empty, looks - away), emptyAway: away ? share(emptyAway, away) : null, away, hook: hook && tenth(hook), landed: landed && tenth(landed), landings, aboard, downed: downed.size, hersDown: hers.size,
    left: c.helm!.leftBehind.filter(p => p.faction === 'player').length, revolt: endingOf(c) } };
}
