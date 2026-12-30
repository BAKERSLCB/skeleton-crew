/**
 * The Black Fin's captain (#80). Fleet battles only. She follows one plan at a time and keeps to it until it has
 * plainly failed. The plan decides four things, and all four can be seen from the player's ship: her helm order,
 * where her people stand, where her power goes and what her guns aim at.
 *
 * She uses the player's own rules: someone must reach the wheel, sails must work to move her, a gun needs a hand,
 * a hook needs range and six points of power run the ship. She reads the battle and never the camera.
 *
 * `captain` and `rivalHelm` act on the 2 s decision in `boarding.ts`. Everything else here is a pure read.
 */
import { conscious, engaged, occupants } from './boarding';
import { SYSTEMS, type Combat, type Pirate, type Ship, type System } from './combat';
import { DUTY, operator } from './duty';
import { incomingShots } from './gunnery';
import { BOARD_RANGE, cutBoarders, FULL_SPEED, helmsman, inBoardingRange, lines, motion, sailCondition, steer, thrustOf } from './helm';
import { hasSystem, planOf, spaceName } from './plans';
import { abroad, CAPTAIN, hands, needed, partySize, raidersAway, stationsOf, TACTICS, type Opening, type Tactic } from './rival-crew';
export { CAPTAIN, partySize, raidersAway, stationsOf, TACTICS, type Opening, type Tactic };

export interface RivalState {
  tactic: Tactic;
  /** When she last changed her plan, and how often she has. Each change makes the next one slower. */
  since: number; turns: number;
  /** The last time the plan was getting somewhere, and the gap then. */
  mark: { at: number; gap: number };
  /** She tried to run and could not. She stands and fights unless she becomes the faster ship. */
  atBay: boolean;
}
/**
 * Six points either way. Both fighting plans share them out alike and differ in who stands where: with every gun manned
 * and three points behind them, a Frigate sank a Brigantine that did everything right. A hull that lacks a system puts
 * the spare points into sails, then guns.
 */
export const PLAN_POWER: Readonly<Record<Tactic, Readonly<Record<System, number>>>> = {
  guns: { cannons: 2, ward: 1, sails: 2, pumps: 1 },
  board: { cannons: 2, ward: 1, sails: 2, pumps: 1 },
  run: { cannons: 1, ward: 1, sails: 3, pumps: 1 },
};
export function planPower(ship: Ship, tactic: Tactic): Record<System, number> {
  const power = Object.fromEntries(SYSTEMS.map(s => [s, hasSystem(ship, s) ? PLAN_POWER[tactic][s] : 0])) as Record<System, number>;
  for (let spare = 6 - SYSTEMS.reduce((n, s) => n + power[s], 0); spare > 0; spare--) {
    const system = (['sails', 'cannons'] as const).find(s => power[s] < 3);
    if (!system) break;
    power[system]++;
  }
  return power;
}

const invaded = (c: Combat) => occupants(c, 'enemy').some(p => p.faction === 'player' && conscious(p));
/** She mends a broken rail before anyone goes over it, which is what shooting at it buys. */
const railBroken = (c: Combat) => {
  const { rail } = planOf(c.enemy);
  return c.enemy.rooms[rail].health < DUTY.broken || c.enemy.crew.some(p => conscious(p) && p.job?.kind === 'repair' && p.job.room === rail);
};
/** Those standing at her rail, fit to go over it. */
export function raidersReady(c: Combat): Pirate[] {
  const { rail } = planOf(c.enemy), stations = stationsOf(c);
  if (railBroken(c)) return [];
  return hands(c).filter(p => p.shipId === 'enemy' && !p.transit && p.health >= CAPTAIN.fit && stations.get(p) === rail && p.room === rail && p.travel === 0
    && (p.job?.kind ?? 'post') === 'post');
}
/** Whether a boarding plan could go anywhere: a hand to spare for the rail, and fit to fight. */
const canRaid = (c: Combat) => [...stationsOf(c, 'board')].some(([p, space]) => space === planOf(c.enemy).rail && p.health >= CAPTAIN.fit) && partySize(c) > 0;

// ---- choosing and changing the plan -----------------------------------------------
/** Her speed with this much power in the sails she has left. */
const speedWith = (c: Combat, sails: number) => FULL_SPEED * sails / 3 * sailCondition(c, 'enemy');
/** What the captain is making of the water now: nothing at all with nobody at the wheel. */
const chase = (c: Combat) => helmsman(c, 'player') ? thrustOf(c, 'player') : 0;
/** She boards a smaller company she can catch, and keeps her distance from anyone else. */
export function herChoice(c: Combat): Opening {
  const ours = c.player.crew.filter(conscious).length;
  return canRaid(c) && hands(c).length > ours && speedWith(c, planPower(c.enemy, 'board').sails) > thrustOf(c, 'player') ? 'board' : 'guns';
}
function adopt(c: Combat, tactic: Tactic, turns: number, atBay: boolean) {
  c.rival = { tactic, since: c.elapsed, turns, mark: { at: c.elapsed, gap: c.helm!.gap }, atBay };
  c.enemy.power = planPower(c.enemy, tactic);
}
/** Her plan at the start of a battle, or for one saved before she had any: then she carries on with what she was doing. */
export function openPlan(c: Combat, opening?: Opening) {
  const raiding = raidersAway(c).length > 0 || c.enemy.crew.some(p => p.transit);
  adopt(c, c.enemy.hull < c.enemy.maxHull * CAPTAIN.flee ? 'run' : opening ?? (raiding ? 'board' : herChoice(c)), 0, false);
  // Her first order stands from the start, so her plan can be read while the battle is still paused.
  rivalHelm(c);
}
export const patience = (r: RivalState) => CAPTAIN.patience + CAPTAIN.stubborn * r.turns;
const SAYS: Record<Tactic, string> = { guns: 'The Black Fin gives it up and stands off to use her guns.', board: 'The Black Fin turns to close and board.', run: 'The Black Fin has had enough and runs.' };
function turn(c: Combat, tactic: Tactic, atBay = c.rival!.atBay) {
  adopt(c, tactic, c.rival!.turns + 1, atBay);
  c.events.push(atBay && tactic === 'guns' ? 'The Black Fin cannot get away and turns to fight.' : SAYS[tactic]);
}
/** Whether a raid is still going somewhere: a hook out or being made ready, somebody walking, fighting or taking a room. Merely holding one is not. */
const raiding = (c: Combat) => c.enemy.crew.some(p => p.transit) || (inBoardingRange(c) && c.boarding.hooks.enemy.cooldown > 0)
  || raidersAway(c).some(p => p.travel > 0 || engaged(c, p) || !c.boarding.capture.player[p.room].captured);
/** Holds the plan to account. It changes only when she is nearly sunk, or when it has gone nowhere for as long as she can bear. */
export function captain(c: Combat) {
  const r = c.rival!, { gap } = c.helm!, late = () => c.elapsed - r.mark.at >= patience(r);
  if (r.tactic !== 'run' && c.enemy.hull < c.enemy.maxHull * CAPTAIN.flee
    && (!r.atBay || (c.elapsed - r.since >= patience(r) && speedWith(c, 3) > chase(c)))) return turn(c, 'run');
  const moved = r.tactic === 'board' ? r.mark.gap - gap : gap - r.mark.gap;
  const firing = planOf(c.enemy).stations.cannons.some(space => operator(c, 'enemy', space));
  const content = r.tactic === 'board' ? raiding(c) : r.tactic === 'guns' && firing && (!inBoardingRange(c) || raidersAway(c).length > 0);
  if (content || moved >= CAPTAIN.gain) { r.mark = { at: c.elapsed, gap }; return; }
  if (!late()) return;
  if (r.tactic === 'board') turn(c, 'guns');
  else if (r.tactic === 'run') turn(c, 'guns', true);
  // Caught, or left without a gun. She boards if she can, and otherwise goes on as she is.
  else if (canRaid(c) && !invaded(c) && c.enemy.hull >= c.enemy.maxHull * CAPTAIN.flee) turn(c, 'board');
  else r.mark = { at: c.elapsed, gap };
}
/** Her helm order for this plan. Each limit has a second one behind it, so the order does not flicker as the gap crosses. */
export function rivalHelm(c: Combat) {
  const { gap, orders } = c.helm!, now = orders.enemy, { tactic } = c.rival!;
  if (tactic === 'run') {
    steer(c, 'enemy', 'disengage');
    // She wants our people off her: anyone leaving may go, though their line holds her until they land.
    cutBoarders(c, 'enemy');
  } else if (tactic === 'board' || raidersAway(c).length) {
    // With people over there she stays where they can come home, whatever else she is doing.
    steer(c, 'enemy', gap > (now === 'close' ? CAPTAIN.grapple : BOARD_RANGE) ? 'close' : 'maintain');
  } else steer(c, 'enemy', gap < (now === 'disengage' ? CAPTAIN.eased : CAPTAIN.near) ? 'disengage' : gap > (now === 'close' ? CAPTAIN.back : CAPTAIN.far) ? 'close' : 'evade');
}
/** What a gun may be laid on, one draw from the battle's dice. To board she shoots at what lets a ship run or hold the rail. */
export function rivalTargets(c: Combat): number[] {
  const { helm, rail, stations, spaces } = planOf(c.player);
  return c.rival?.tactic === 'board' ? [...stations.sails, helm!, rail] : spaces.map(s => s.id);
}

// ---- what the captain of the other ship can read ----------------------------------
export interface Intent {
  tactic: Tactic;
  /** `stopped` when something the player did, or wrecked, is holding the plan up. */
  state: 'moving' | 'ready' | 'acting' | 'stopped';
  title: string; detail: string;
  /** What to do about it, for whoever asks. */
  advice: string;
  /** Stations her plan needs that stand empty, called down by a lookout. */
  empty: string[];
}
const COUNTER: Record<Tactic, string> = {
  board: 'She wants to hook on and board. To stop her, shoot her sails, put power in yours and hold range, or meet her raiders at your rail.',
  guns: 'She keeps out of reach and shoots. Evade or brace, shoot her guns or helm, or power your sails and close in to board her.',
  run: 'She is trying to get away. Shoot her sails, close in, or hook on before she is out of reach.',
};
/** Someone working the player's rigging has the height to see her decks. Every warning works without one. */
export const lookout = (c: Combat): Pirate | null => {
  const { stations, spaces } = planOf(c.player);
  return stations.sails.filter(id => spaces[id].kind === 'rigging').map(id => operator(c, 'player', id)).find(Boolean) ?? null;
};
/** Stations this plan calls for with nobody working them. */
export function emptyStations(c: Combat): number[] {
  const { rail } = planOf(c.enemy), away = raidersAway(c).length > 0;
  return [...new Set(needed(c, c.rival!.tactic))].filter(id => id !== rail || !away).filter(id => id === rail
    ? !occupants(c, 'enemy', id).some(p => p.faction === 'enemy' && conscious(p) && p.travel === 0) : !operator(c, 'enemy', id));
}
/** Why she is not moving, in a few words, or null. */
function hampered(c: Combat): string | null {
  if (!helmsman(c, 'enemy')) return 'Nobody steering';
  return thrustOf(c, 'enemy') <= 0 ? 'Her sails are down' : null;
}
/** Her plan in one line, from her orders, her people and the water between the ships. Null on the voyage and once it is over. */
export function rivalIntent(c: Combat): Intent | null {
  if (!c.rival || c.result) return null;
  const { tactic } = c.rival, { gap, orders } = c.helm!, { net } = motion(c), stop = hampered(c), up = !!lookout(c);
  const say = (state: Intent['state'], title: string, detail: string): Intent =>
    ({ tactic, state, title, detail, advice: COUNTER[tactic], empty: up ? emptyStations(c).map(id => spaceName(c.enemy, id)) : [] });
  if (tactic === 'run') return say(stop || net <= 0 ? 'stopped' : 'moving', 'Running away', stop ?? (net > 0 ? 'Getting clear' : lines(c).length ? 'Held by a line' : 'Cannot shake you'));
  if (tactic === 'board') {
    const over = raidersAway(c).length, hooking = c.enemy.crew.some(p => p.transit?.phase === 'attachment' && !p.transit.retreat);
    if (over || hooking) return say('acting', 'Boarding you', over ? `${over} over the side` : 'Hook on the way');
    if (!inBoardingRange(c)) return stop || net >= 0 ? say('stopped', 'Wants to board', stop ?? 'You are holding her off')
      : say('moving', 'Closing to board', `Hook range in ${Math.ceil((gap - BOARD_RANGE) / -net)}s`);
    if (c.enemy.crew.some(p => p.transit && !p.transit.retreat)) return say('ready', 'Ready to board', 'Making a hook ready');
    const ready = raidersReady(c).length, wait = Math.ceil(c.boarding.hooks.enemy.cooldown);
    return say(ready ? 'ready' : 'stopped', 'Ready to board', wait > 0 && ready ? `Next hook in ${wait}s` : ready ? `${ready} at her rail` : railBroken(c) ? 'Mending her rail' : 'Nobody at her rail');
  }
  const [shot] = incomingShots(c).filter(s => !s.held), guns = c.enemy.guns!.filter(g => operator(c, 'enemy', g.space)).length;
  if (raidersAway(c).length) return say('acting', 'Holding your ship', shot ? `Broadside in ${Math.max(1, Math.ceil(shot.seconds))}s` : `${raidersAway(c).length} over the side`);
  const title = orders.enemy === 'disengage' && !stop ? net > 0 ? 'Opening the range' : 'Wants more room' : orders.enemy === 'close' ? 'Coming into range' : 'Standing off to fire';
  return shot ? say('acting', title, `Broadside in ${Math.max(1, Math.ceil(shot.seconds))}s`)
    : guns ? say('ready', title, stop ?? `${guns} gun${guns > 1 ? 's' : ''} loading`) : say('stopped', title, 'No guns manned');
}
/** One raider at a time goes to the hook, and only while the party is under strength over there. */
export function nextRaider(c: Combat): Pirate | undefined {
  if (c.rival!.tactic !== 'board' || invaded(c) || c.boarding.hooks.enemy.cooldown > 0 || !inBoardingRange(c)) return undefined;
  if (c.enemy.crew.some(p => p.transit) || raidersAway(c).length >= partySize(c) || hands(c).filter(p => !abroad(p)).length < 2) return undefined;
  return raidersReady(c)[0];
}
