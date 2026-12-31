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
import { isBound } from './captives';
import { CARGO, carrier, chestRoom, heist } from './cargo-raid';
import { SYSTEMS, type Combat, type Pirate, type Ship, type System } from './combat';
import { DUTY, operator } from './duty';
import { incomingShots } from './gunnery';
import { harpoonLines, rivalHarpoon, startCut } from './harpoon';
import { BOARD_RANGE, cutBoarders, FULL_SPEED, helmsman, holds, inBoardingRange, motion, oars, sailCondition, steer, thrustOf } from './helm';
import { roomDistance } from './movement';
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
  /** How this battle was asked to open. Left out when she chose for herself. It only serves to fight the same battle again. */
  opening?: Opening;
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
/** Her speed with this much power in the sails she has left, and whoever is at her oars. */
const speedWith = (c: Combat, sails: number) => FULL_SPEED * sails / 3 * sailCondition(c, 'enemy') + oars(c, 'enemy');
/** What the captain is making of the water now: nothing at all with nobody at the wheel. */
const chase = (c: Combat) => helmsman(c, 'player') ? thrustOf(c, 'player') : 0;
/** She boards a smaller company she can catch, not counting anybody it holds (#78), and keeps her distance from anyone else. */
export function herChoice(c: Combat): Opening {
  const ours = c.player.crew.filter(p => conscious(p) && !isBound(p)).length;
  return canRaid(c) && hands(c).length > ours && speedWith(c, planPower(c.enemy, 'board').sails) > thrustOf(c, 'player') ? 'board' : 'guns';
}
function adopt(c: Combat, tactic: Tactic, turns: number, atBay: boolean, opening = c.rival?.opening) {
  c.rival = { tactic, since: c.elapsed, turns, mark: { at: c.elapsed, gap: c.helm!.gap }, atBay, ...(opening ? { opening } : {}) };
  c.enemy.power = planPower(c.enemy, tactic);
}
/** Her plan at the start of a battle, or for one saved before she had any: then she carries on with what she was doing. */
export function openPlan(c: Combat, opening?: Opening) {
  const raiding = raidersAway(c).length > 0 || c.enemy.crew.some(p => p.transit);
  adopt(c, c.enemy.hull < c.enemy.maxHull * CAPTAIN.flee ? 'run' : opening ?? (raiding ? 'board' : herChoice(c)), 0, false, opening);
  // Her first order stands from the start, so her plan can be read while the battle is still paused.
  rivalHelm(c);
}
export const patience = (r: RivalState) => CAPTAIN.patience + CAPTAIN.stubborn * r.turns;
const SAYS: Record<Tactic, string> = { guns: 'The Black Fin gives it up and stands off to use her guns.', board: 'The Black Fin turns to close and board.', run: 'The Black Fin has had enough and runs.' };
/** What the captain is told when she changes her plan. With raiders aboard us she stays where they can come home, so she is not standing off. */
export const rivalNews = (c: Combat) => ({ guns: raidersAway(c).length ? 'The Black Fin holds on and fires' : 'The Black Fin stands off to fire', board: 'The Black Fin turns to board', run: 'The Black Fin runs for it' })[c.rival!.tactic];
function turn(c: Combat, tactic: Tactic, atBay = c.rival!.atBay) {
  adopt(c, tactic, c.rival!.turns + 1, atBay);
  c.events.push(atBay && tactic === 'guns' ? 'The Black Fin cannot get away and turns to fight.' : tactic === 'guns' && raidersAway(c).length ? 'The Black Fin sends no more people over and uses her guns.' : SAYS[tactic]);
}
/** Whether a raid is still going somewhere: a hook out or being made ready, somebody walking, fighting or taking a room. Merely holding one is not. */
const raiding = (c: Combat) => c.enemy.crew.some(p => p.transit) || (inBoardingRange(c) && c.boarding.hooks.enemy.cooldown > 0)
  || raidersAway(c).some(p => p.travel > 0 || engaged(c, p) || !c.boarding.capture.player[p.room].captured);
/** Holds the plan to account. It changes only when she is nearly sunk, or when it has gone nowhere for as long as she can bear. */
export function captain(c: Combat) {
  if (!c.enemy.crew.some(conscious)) return;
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
    if (helmsman(c, 'enemy') && startCut(c, 'enemy')) c.events.push('The enemy is cutting our harpoon line.');
  } else if (tactic === 'board' || raidersAway(c).length) {
    // With people over there she stays where they can come home, whatever else she is doing. With nobody there and nobody to send, she comes no nearer.
    const use = raidersAway(c).length > 0 || partySize(c) > 0;
    steer(c, 'enemy', use && gap > (now === 'close' ? CAPTAIN.grapple : BOARD_RANGE) ? 'close' : 'maintain');
  } else steer(c, 'enemy', gap < (now === 'disengage' ? CAPTAIN.eased : CAPTAIN.near) ? 'disengage' : gap > (now === 'close' ? CAPTAIN.back : CAPTAIN.far) ? 'close' : 'evade');
  // Standing off, she leaves a harpoon of ours alone: it is the answer to a ship that keeps her distance.
  rivalHarpoon(c, tactic === 'board' || (tactic === 'guns' && raidersAway(c).length > 0));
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
  board: 'She wants to hook on and board. To stop her, put power in your sails and hold range, cut her lines from the helm, or meet her raiders at your rail. Shooting her sails slows her.',
  guns: 'She keeps out of reach and shoots. Evade or brace, shoot her guns or helm, or power your sails and close in. A harpoon holds her.',
  run: 'She is trying to get away. Shoot her sails, with chain if you have it, close in, or harpoon her before she is out of reach.',
};
const EXPEL = 'Her people are aboard your ship. Send two of yours against each of them until they are gone.';

/** With the last defender down, sinking the prize would still lose a heist (#122). */
function unopposed(c: Combat): Pick<Intent, 'detail' | 'advice'> {
  const chest = c.raid?.chest;
  if (!chest || chest.state === 'home') return { detail: 'Sink her', advice: 'Nobody aboard her can fight or steer. Sink her with your guns.' };
  if (chest.state === 'carried') return carrier(c)?.transit
    ? { detail: 'Stay close', advice: 'Keep both ships afloat and close together until the chest is aboard.' }
    : { detail: 'Bring it home', advice: 'Tap Come home in Sea to bring the chest back before either ship sinks.' };
  const hold = spaceName(c.enemy, chestRoom(c));
  return heist(c)
    ? { detail: 'Go to ' + hold, advice: `Take the chest from ${hold}. Bring it home before either ship sinks.` }
    : { detail: 'Optional chest', advice: `For ${CARGO.gold} extra gold, bring the chest home from ${hold} before you sink her.` };
}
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
  const empty = up ? emptyStations(c).map(id => spaceName(c.enemy, id)) : [];
  if (!c.enemy.crew.some(conscious)) return { tactic, state: 'stopped', title: 'Nobody left to fight', ...unopposed(c), empty };
  const advice = tactic !== 'run' && raidersAway(c).some(p => tactic === 'guns' || p.shipId === 'player' && !p.transit) ? EXPEL : COUNTER[tactic];
  const say = (state: Intent['state'], title: string, detail: string): Intent =>
    ({ tactic, state, title, detail, advice, empty });
  if (tactic === 'run') return say(stop || net <= 0 ? 'stopped' : 'moving', 'Running away', stop ?? (net > 0 ? 'Getting clear' : holds(c).length ? 'Held by a line' : 'Cannot shake you'));
  if (tactic === 'board') {
    const over = raidersAway(c).length, hooking = c.enemy.crew.some(p => p.transit?.phase === 'attachment' && !p.transit.retreat);
    if (over || hooking) return say('acting', 'Boarding you', over ? `${over} over the side` : 'Hook on the way');
    if (!inBoardingRange(c) && harpoonLines(c, 'enemy').length) return say('acting', 'Winding you in', stop ?? (net < 0 ? `Hook range in ${Math.ceil((gap - BOARD_RANGE) / -net)}s` : 'Held by her harpoon'));
    if (!inBoardingRange(c)) return stop || net >= 0 ? say('stopped', 'Wants to board', stop ?? 'You hold her off')
      : say('moving', 'Closing to board', `Hook range in ${Math.ceil((gap - BOARD_RANGE) / -net)}s`);
    if (c.enemy.crew.some(p => p.transit && !p.transit.retreat)) return say('ready', 'Ready to board', 'Making a hook ready');
    const busy = invaded(c) ? 'Fighting your crew' : partySize(c) ? null : 'No hands to send', ready = busy ? 0 : raidersReady(c).length, wait = Math.ceil(c.boarding.hooks.enemy.cooldown);
    return say(ready ? 'ready' : 'stopped', ready ? 'Ready to board' : 'Wants to board', wait > 0 && ready ? `Next hook in ${wait}s` : ready ? `${ready} at her rail` : busy ?? (railBroken(c) ? 'Mending her rail' : 'Nobody at her rail'));
  }
  const [shot] = incomingShots(c).filter(s => !s.held), guns = c.enemy.guns!.filter(g => operator(c, 'enemy', g.space)).length;
  if (raidersAway(c).length) return say('acting', 'Holding your ship', shot ? `Broadside in ${Math.max(1, Math.ceil(shot.seconds))}s` : `${raidersAway(c).length} over the side`);
  const title = orders.enemy === 'disengage' && !stop ? net > 0 ? 'Opening the range' : 'Wants more room' : orders.enemy === 'close' ? 'Coming into range' : 'Standing off to fire';
  return shot ? say('acting', title, `Broadside in ${Math.max(1, Math.ceil(shot.seconds))}s`)
    : guns ? say(stop ? 'stopped' : 'ready', title, stop ?? (title === 'Wants more room' && holds(c).length ? 'Held by a line' : `${guns} gun${guns > 1 ? 's' : ''} loading`)) : say('stopped', title, 'No guns manned');
}
/**
 * Where the raiders make for, turn about: the nearest gun to our rail with somebody at it, and the wheel. A room they
 * already hold is passed over for the next. Somebody held aboard is nobody to raid, and a room our own people took is not theirs.
 */
function raidTargets(c: Combat): number[] {
  const plan = planOf(c.player), free = (room: number) => !(c.boarding.capture.player[room].captured && occupants(c, 'player', room).some(p => p.faction === 'enemy' && conscious(p)));
  const guns = [...plan.stations.cannons].sort((a, b) => roomDistance(a, plan.rail, plan) - roomDistance(b, plan.rail, plan) || a - b);
  const manned = guns.filter(room => occupants(c, 'player', room).some(p => p.faction === 'player' && conscious(p) && !isBound(p)));
  const [first = plan.helm!, next = plan.helm!] = [...new Set([...manned, ...guns])].filter(free);
  return [first, free(plan.helm!) ? plan.helm! : next];
}
/** Who goes over now, and what each of them is after. The whole party has its orders at once and shares one line (#76). */
export function raidParty(c: Combat): { pirate: Pirate; goal: number }[] {
  if (c.rival!.tactic !== 'board' || invaded(c) || c.boarding.hooks.enemy.cooldown > 0 || !inBoardingRange(c) || railBroken(c) || c.enemy.crew.some(p => p.transit)) return [];
  const plan = planOf(c.enemy), stations = stationsOf(c), goals = raidTargets(c), short = Math.max(0, partySize(c) - raidersAway(c).length);
  return hands(c).filter(p => !abroad(p) && p.health >= CAPTAIN.fit && stations.get(p) === plan.rail && (p.job?.kind ?? 'post') === 'post')
    .sort((a, b) => roomDistance(a.room, plan.rail, plan) - roomDistance(b.room, plan.rail, plan)).slice(0, short).map((pirate, i) => ({ pirate, goal: goals[i % 2] }));
}
