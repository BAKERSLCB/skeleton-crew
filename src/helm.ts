/**
 * The helm and the water between the ships (#73). Fleet battles only: both ships' orders meet in one gap, measured
 * rail to rail in the world units of `horizon/camera.ts`. Guns, boarding, escape and the picture all read it.
 *
 * Sails and oars give thrust (`sails.ts`, `oars.ts`), the wheel gives it direction. A ship with nobody steering, or nothing to steer with, drifts:
 * she cannot close, get away or resist. Everything here is a pure read except `stepHelm`, `steer`, `cutLine` and
 * `enemyHelm`.
 */
import { conscious, engaged, occupants, type OrderResult, type ShipId } from './boarding';
import type { Combat, Pirate } from './combat';
import { operator, taskOf } from './duty';
import { cuttingLine, harpoonLines, HARPOON, rivalHarpoon, startCut, stopCut, windOf } from './harpoon';
import { arrivalSeconds } from './movement';
import { oarNote, rowing, tire } from './oars';
import { awayNow, partLine, riders, thrower, waiting } from './parties';
import { planOf } from './plans';
import { isRebel, stewardOf } from './revolt';
import { sailCondition, sailsHeld } from './sails';
export { sailCondition } from './sails';

export const HELM_ORDERS = ['close', 'maintain', 'evade', 'disengage'] as const;
export type HelmOrder = typeof HELM_ORDERS[number];
/** World units between the facing rails. */
export const START_GAP = 540, MIN_GAP = 80, BOARD_RANGE = 600, ESCAPE_GAP = 3000;
/** Units a second for a sound ship with three power in her sails: 540 to 3000 in about 51 s with nobody resisting. */
export const FULL_SPEED = 48;
/** Multiplies the dodge that sails give. */
export const DODGE = { evade: 2, adrift: .5, cap: .3 } as const;
/** The Black Fin: runs below `flee` of her hull, chases past `standOff` when she has no raid to land, and comes `inside` a limit before easing off. */
export const RIVAL = { flee: .3, standOff: 1200, inside: 60 } as const;

/** Someone still on the wrong ship when one of them got away. */
export interface LeftBehind { id: string; name: string; faction: ShipId; ship: ShipId }
export interface HelmState {
  gap: number;
  /** Units a second this step: positive opens the gap, negative closes it, 0 holds. */
  trend: number;
  orders: Record<ShipId, HelmOrder>;
  /** Who the order was given to. It stands while they are away and ends when somebody else takes over. */
  wheel: Record<ShipId, string | null>;
  /** Whether anyone was steering last step, so that losing and regaining the helm is said once. */
  steering: Record<ShipId, boolean>;
  /** The ship that got away. */
  escaped: ShipId | null;
  leftBehind: LeftBehind[];
  /** Everyone aboard the other ship as the battle ended, however it ended (#76). `awayAtEnd` says what became of them. */
  away: LeftBehind[];
}
export const createHelm = (): HelmState => ({
  gap: START_GAP, trend: 0, orders: { player: 'maintain', enemy: 'maintain' }, wheel: { player: null, enemy: null },
  steering: { player: false, enemy: false }, escaped: null, leftBehind: [], away: [],
});

const SIDES = ['player', 'enemy'] as const;
const no = (reason: string): OrderResult => ({ ok: false, reason });
const other = (side: ShipId): ShipId => side === 'player' ? 'enemy' : 'player';
const helmOf = (c: Combat, side: ShipId) => planOf(c[side]).helm!;
/** The one pirate steering now: at the wheel, on their feet, with nothing more urgent there. */
export const helmsman = (c: Combat, side: ShipId, fighting?: Set<Pirate>) => operator(c, side, helmOf(c, side), fighting);
/** The order as it stands now. It was given to one person, so whoever has just relieved them is holding range, even before the clock runs. */
export function orderOf(c: Combat, side: ShipId, fighting?: Set<Pirate>): HelmOrder {
  const p = helmsman(c, side, fighting), h = c.helm!;
  return p && p.id !== h.wheel[side] ? 'maintain' : h.orders[side];
}

// ---- thrust and dodge -------------------------------------------------------------
/** Units a second from rowing (#77). */
export const oars = (c: Combat, side: ShipId, fighting?: Set<Pirate>) => rowing(c, side, fighting);
/** Units a second from canvas. */
export const sailThrust = (c: Combat, side: ShipId) => FULL_SPEED * c[side].power.sails / 3 * sailCondition(c, side);
/** Units a second this ship could make with someone steering. The wheel itself adds nothing. */
export const thrustOf = (c: Combat, side: ShipId, fighting?: Set<Pirate>) => sailThrust(c, side) + oars(c, side, fighting);
/** The chance to dodge a shot, from what the sails alone would give. `systemOutput` is the only caller, so every readout agrees with `impact`. */
export function dodgeUnderHelm(c: Combat, side: ShipId, sails: number, fighting?: Set<Pirate>): number {
  if (!helmsman(c, side, fighting)) return sails * DODGE.adrift;
  return orderOf(c, side, fighting) === 'evade' ? Math.min(DODGE.cap, sails * DODGE.evade) : sails;
}

// ---- the gap ----------------------------------------------------------------------
/** The voyage has no gap: her ships always lie close enough. */
export const inBoardingRange = (c: Combat) => !c.helm || c.helm.gap <= BOARD_RANGE;
/** Seconds a ball spends in the air across this gap, and across the gap now. */
export const flightOver = (gap: number) => .7 + gap / 4500;
export const flightTime = (c: Combat) => flightOver(c.helm?.gap ?? START_GAP);
const hasLine = (c: Combat, side: ShipId) => !!c.boarding.hooks[side].line;
/** A line joins the ships from the moment it is thrown until it is gone, whoever is on it. */
export const joined = (c: Combat) => SIDES.some(side => hasLine(c, side));
/** Everyone at one end of a line or on it. Someone going on by themselves after it parted holds nothing. */
export const lines = (c: Combat): Pirate[] => SIDES.flatMap(side => !hasLine(c, side) ? [] : c[side].crew.filter(p => p === thrower(c, side) || riders(c, side).includes(p)));
/** One thing holding the ships together, and whose it is: a boarding line, or a harpoon by its mount (#75). */
export type Hold = { side: ShipId } & ({ kind: 'hook' } | { kind: 'harpoon'; space: number });
/** Everything that keeps the gap from opening. Any one of them is enough. */
export const holds = (c: Combat): Hold[] => [
  ...SIDES.filter(side => hasLine(c, side)).map((side): Hold => ({ kind: 'hook', side })),
  ...SIDES.flatMap(side => harpoonLines(c, side).map(({ space }): Hold => ({ kind: 'harpoon', side, space }))),
];

export interface Motion { net: number;
  /** What each ship really steers with now: 0 while unattended. */
  thrust: Record<ShipId, number>;
  /** A line is stopping the gap from opening. */
  held: boolean }
/** What her helmsman can use: nothing at all with nobody at the wheel. */
const crewed = (c: Combat, side: ShipId, fighting?: Set<Pirate>) => helmsman(c, side, fighting) ? thrustOf(c, side, fighting) : 0;
/** How this ship pushes the gap by herself, before the other answers. A crewed harpoon hauls on the line as well as whatever drives her. */
function pushOf(c: Combat, side: ShipId, thrust: number, fighting?: Set<Pirate>): number {
  const order = orderOf(c, side, fighting);
  return (order === 'close' ? -thrust : order === 'disengage' ? thrust : 0) - windOf(c, side, fighting);
}
/**
 * Whether this ship has a use for her oars now (#77): somebody steers, and the order pulls against the water or the
 * other ship. Rowers rest while she holds range with nothing pushing, dodges, or lies as close as she can get.
 */
export function pulling(c: Combat, side: ShipId, fighting?: Set<Pirate>): boolean {
  if (!c.helm || c.result || !helmsman(c, side, fighting)) return false;
  const order = orderOf(c, side, fighting), against = other(side);
  if (order === 'disengage') return true;
  if (order === 'evade') return false;
  if (order === 'close' && c.helm.gap > MIN_GAP) return true;
  const push = pushOf(c, against, crewed(c, against, fighting), fighting);
  return order === 'close' ? push > 0 : push !== 0;
}
/** Both orders against each other. The simulation applies this and the helm panel shows it. */
export function motion(c: Combat, fighting?: Set<Pirate>): Motion {
  const orders = { player: orderOf(c, 'player', fighting), enemy: orderOf(c, 'enemy', fighting) };
  const thrust = { player: crewed(c, 'player', fighting), enemy: crewed(c, 'enemy', fighting) };
  const push = (side: ShipId) => {
    const own = pushOf(c, side, thrust[side], fighting), against = other(side);
    // A ship holding her range answers the other's push with all the thrust she has, never more.
    return orders[against] === 'maintain' ? Math.sign(own) * Math.max(0, Math.abs(own) - thrust[against]) : own;
  };
  const sum = push('player') + push('enemy'), net = Math.abs(sum) < 1e-9 ? 0 : sum, held = net > 0 && holds(c).length > 0;
  return { net: held ? 0 : net, thrust, held };
}

const DOING: Record<HelmOrder, string> = { close: 'closing in', maintain: 'holding range', evade: 'dodging shots', disengage: 'pulling away' };
const say = (c: Combat, side: ShipId, ours: string, theirs: string) => c.events.push(side === 'player' ? ours : theirs);
function takeWheel(c: Combat, side: ShipId, p: Pirate) {
  const h = c.helm!;
  if (h.wheel[side] === p.id) return;
  stopCut(c, side);
  // An order was given to one person. Whoever relieves them starts by holding range.
  if (h.wheel[side] !== null) say(c, side, `${p.name} takes the wheel: holding range.`, `Enemy ${p.name} takes their wheel.`);
  h.wheel[side] = p.id; h.orders[side] = 'maintain';
}
export function stepHelm(c: Combat, dt: number, fighting: Set<Pirate>) {
  const h = c.helm!;
  for (const side of SIDES) {
    const p = helmsman(c, side, fighting);
    if (p && !h.steering[side] && h.wheel[side] === p.id) say(c, side, `${p.name} is back at the wheel: ${DOING[h.orders[side]]}.`, `Enemy ${p.name} is back at their wheel.`);
    if (p) takeWheel(c, side, p);
    else if (h.steering[side]) say(c, side, 'Nobody is steering: we drift.', 'Nobody is steering the enemy ship: she drifts.');
    h.steering[side] = !!p;
  }
  // Whoever pulled for this step is the more tired for it.
  const { net } = motion(c, fighting), rowed = SIDES.filter(side => pulling(c, side, fighting)), free = h.gap + net * dt, gap = Math.max(MIN_GAP, Math.min(ESCAPE_GAP, free));
  h.trend = gap === free ? net : (gap - h.gap) / dt;
  h.gap = gap;
  for (const side of SIDES) tire(c, side, dt, rowed.includes(side), fighting);
}
/** Ends the battle for a ship steered clear away. True once, when it happens. If both are running, the faster one got away; a tie is ours. */
export function escape(c: Combat): boolean {
  const h = c.helm!;
  if (h.gap < ESCAPE_GAP) return false;
  const [side] = SIDES.filter(s => orderOf(c, s) === 'disengage' && helmsman(c, s)).sort((a, b) => thrustOf(c, b) - thrustOf(c, a));
  if (!side) return false;
  h.escaped = side; h.trend = 0;
  h.leftBehind = awayNow(c);
  c.events.push(escapeText(c));
  return true;
}

// ---- orders -----------------------------------------------------------------------
/** Gives one ship's helm an order. The captain and the enemy follow the same rule: somebody must be steering. */
export function steer(c: Combat, side: ShipId, order: HelmOrder): OrderResult {
  const h = c.helm;
  if (!h) return no('No helm orders on this ship');
  if (c.result) return no('Battle finished');
  if (!HELM_ORDERS.includes(order)) return no('Unknown order');
  const p = helmsman(c, side);
  if (!p) return no(unattended(c, side).text);
  takeWheel(c, side, p);
  h.steering[side] = true;
  if (h.orders[side] !== order) {
    h.orders[side] = order;
    say(c, side, `${p.name} at the wheel: ${DOING[order]}.`, `Enemy ship is ${DOING[order]}.`);
  }
  return { ok: true };
}
export function setHelm(c: Combat, order: HelmOrder): OrderResult {
  const p = stewardOf(c);
  return p ? no(`${p.name} has the wheel and takes no orders`) : steer(c, 'player', order);
}
/** Whoever is on this side's rope on their way home. */
const homeward = (c: Combat, side: ShipId) => riders(c, side).find(p => p.transit!.retreat);
/** Lines this ship would cut, by whose they are. She never cuts one that is bringing her own people home. */
const severable = (c: Combat, side: ShipId) => SIDES.filter(s => hasLine(c, s) && (s !== side || !homeward(c, s)));
/**
 * The boarding lines `cutLine` cuts now. What the other ship put on this one comes first: while a hook or a harpoon of hers
 * holds, our own line and the party on it are left alone.
 */
function cutNow(c: Combat, side: ShipId): ShipId[] {
  const all = severable(c, side), them = other(side);
  return all.includes(them) || harpoonLines(c, them).length ? all.filter(owner => owner === them) : all;
}
/** A line putting people aboard with nobody leaving on it at the moment. */
const boards = (c: Combat, side: ShipId) => !homeward(c, side) && (!!thrower(c, side) || [...riders(c, side), ...waiting(c, side)].some(p => !p.transit!.retreat));
/**
 * Cuts the ships apart, the other ship's lines before our own (`cutNow`). A boarding line goes at once: `partLine` says what
 * becomes of everyone, and the next hook must be made ready again. A harpoon line is heavier: it takes `HARPOON.cut` seconds
 * at the wheel without a break, one line after another.
 */
export function cutLine(c: Combat, side: ShipId): OrderResult {
  if (!c.helm) return no('No line to cut');
  if (c.result) return no('Battle finished');
  const p = helmsman(c, side);
  if (!p) return no(unattended(c, side).text);
  const cut = cutNow(c, side), home = homeward(c, side), cutting = cuttingLine(c, side);
  if (!cut.length && (cutting || !harpoonLines(c, other(side)).length)) return no(cutting ? 'Already cutting the line' : harpoonLines(c, side).length ? 'That is our own harpoon: let it go' : home ? `${home.name} is coming home on that line` : 'No line to cut');
  // Given to whoever has the wheel now, like any other order, so the next step does not take it for their predecessor's.
  takeWheel(c, side, p);
  c.helm.steering[side] = true;
  if (cut.length) sever(c, side, cut);
  if (startCut(c, side)) say(c, side, `Cutting the harpoon line: ${HARPOON.cut}s.`, 'The enemy is cutting our harpoon line.');
  return { ok: true };
}
function sever(c: Combat, side: ShipId, cut: ShipId[]) {
  for (const owner of cut) {
    say(c, side, owner === side ? 'We cut our own line.' : 'We cut their line.', owner === side ? 'The enemy cut their own line.' : 'The enemy cut our line.');
    partLine(c, owner, side);
  }
}
/** Badly holed, the Black Fin stops raiding, calls her people home and runs. */
export const rivalFlees = (c: Combat) => !!c.helm && c.enemy.hull < c.enemy.maxHull * RIVAL.flee;
/** The enemy's helm, on their 2 s decision (#80 will make it cleverer). `raid`: they have a boarder to send. */
export function enemyHelm(c: Combat, raid: boolean) {
  const h = c.helm!, limit = raid ? BOARD_RANGE : RIVAL.standOff, flee = rivalFlees(c);
  // Easing off well inside the limit stops the order changing every time the gap crosses it.
  const chase = h.gap > (h.orders.enemy === 'close' ? limit - RIVAL.inside : limit);
  steer(c, 'enemy', flee ? 'disengage' : chase ? 'close' : 'maintain');
  // She wants our people off her: anyone leaving may go, though their line holds her until they land.
  const cut = flee && helmsman(c, 'enemy') ? severable(c, 'enemy').filter(owner => boards(c, owner)) : [];
  if (cut.length) sever(c, 'enemy', cut);
  if (flee && helmsman(c, 'enemy') && startCut(c, 'enemy')) c.events.push('The enemy is cutting our harpoon line.');
  rivalHarpoon(c, flee);
}

// ---- what the captain reads -------------------------------------------------------
export type HelmProblemKind = 'unstaffed' | 'busy' | 'fighting' | 'captured' | 'no-power' | 'sails-wrecked' | 'sails-captured' | 'line' | 'matched';
export interface HelmProblem { kind: HelmProblemKind; text: string }
export interface HelmStatus {
  operator: Pirate | null;
  /** The next of this ship's crew walking to the wheel. They may be relieving `operator`. */
  onTheWay: { pirate: Pirate; seconds: number } | null;
  order: HelmOrder;
  /** Where the orders standing now take the gap, so a change shows while the battle is paused. */
  trend: 'opening' | 'closing' | 'holding';
  /** Signed units a second behind `trend`. */
  speed: number;
  gap: number; inBoardingRange: boolean;
  /** What she can make with someone steering, and the state of her sails from 0 to 1. */
  thrust: number; sails: number;
  /** The part of `thrust` that comes from rowing (#77). */
  oars: number;
  /** A line `cutLine` would cut now, or start on, and which ship put it there. */
  canCut: boolean; cuts: 'theirs' | 'ours' | null;
  /** Seconds until the harpoon line being cut parts, or null while nobody cuts. */
  cutting: number | null;
  /** Why the order is not doing what it says, most basic first. */
  problems: HelmProblem[];
  text: string;
}
const walkingToHelm = (c: Combat, side: ShipId) => c[side].crew
  .filter(p => conscious(p) && p.shipId === side && !p.transit && p.travel > 0 && p.destination === helmOf(c, side))
  .map(pirate => ({ pirate, seconds: arrivalSeconds(c[side].rooms, pirate, planOf(c[side])) }))
  .sort((a, b) => a.seconds - b.seconds)[0] ?? null;
const CHORES: Partial<Record<string, string>> = { fire: 'fighting a fire', breach: 'sealing a breach', bail: 'bailing', repair: 'mending the wheel' };
/** Why nobody is steering. */
function unattended(c: Combat, side: ShipId): HelmProblem {
  const helm = helmOf(c, side), here = occupants(c, side, helm).filter(conscious);
  const rebel = here.find(p => isRebel(c, p));
  if (rebel) return { kind: 'captured', text: `${rebel.name} keeps us from the wheel` };
  if (c.boarding.capture[side][helm].captured) return { kind: 'captured', text: 'The helm is captured' };
  const own = here.filter(p => p.faction === side && p.travel === 0), fighter = own.find(p => engaged(c, p));
  if (fighter) return { kind: 'fighting', text: `${fighter.name} is fighting at the helm` };
  if (here.some(p => p.faction !== side)) return { kind: 'fighting', text: 'A boarder is at the helm' };
  for (const p of own) {
    const chore = CHORES[taskOf(c, p) ?? ''];
    if (chore) return { kind: 'busy', text: `${p.name} is ${chore} at the helm` };
  }
  const next = walkingToHelm(c, side);
  return { kind: 'unstaffed', text: next ? `${next.pirate.name} is on the way to the helm` : side === 'player' ? 'Send a pirate to the helm' : 'Nobody is at their helm' };
}
/** What a line does to this order. A harpoon in her side matters under every order but closing: it winds her in. */
function lineProblem(c: Combat, side: ShipId, order: HelmOrder): string | null {
  const cutting = cuttingLine(c, side);
  if (order === 'close' || (order !== 'disengage' && !harpoonLines(c, other(side)).length)) return null;
  if (cutting) return `Cutting the harpoon line: ${Math.max(1, Math.ceil(HARPOON.cut - cutting.cut! - 1e-6))}s`;
  if (harpoonLines(c, other(side)).length) return `${side === 'player' ? 'An enemy' : 'Our'} harpoon holds ${side === 'player' ? 'us' : 'them'}${side === 'player' ? ': cut the line' : ''}`;
  const [owner] = cutNow(c, side);
  if (owner) return `${owner === 'player' ? 'Our' : 'Their'} boarding line holds the ships together: cut it`;
  return harpoonLines(c, side).length ? `${side === 'player' ? 'Our' : 'Their'} own harpoon holds the ships together: let it go` : joined(c) ? 'Our own line holds us until they are home' : null;
}
/** Whether the gap closes under Maintain because this ship's own harpoon winds, and not because the other one closes harder than she can answer. */
function windingIn(c: Combat, side: ShipId, { net, thrust }: Motion): boolean {
  const against = other(side);
  return net < 0 && orderOf(c, side) === 'maintain' && windOf(c, side) > 0 && pushOf(c, against, thrust[against]) >= -thrust[side];
}
function problemsOf(c: Combat, side: ShipId, m: Motion): HelmProblem[] {
  const { net, thrust, held } = m, problems: HelmProblem[] = [], order = orderOf(c, side), staffed = !!helmsman(c, side);
  if (!staffed) problems.push(unattended(c, side));
  if (oars(c, side) <= 0) {
    if (c[side].power.sails <= 0) problems.push({ kind: 'no-power', text: 'No power in the sails' });
    // Canvas that would still pull if the boarders were gone needs fighting for, not mending.
    if (sailCondition(c, side) <= 0) problems.push(sailsHeld(c, side)
      ? { kind: 'sails-captured', text: 'The sails are captured' } : { kind: 'sails-wrecked', text: 'The sails are wrecked' });
  }
  const line = staffed ? lineProblem(c, side, order) : null;
  if (line) problems.push({ kind: 'line', text: line });
  else if (staffed && windingIn(c, side, m)) { if (c.helm!.gap > MIN_GAP) problems.push({ kind: 'line', text: side === 'player' ? 'Our harpoon is winding them in' : 'Their harpoon is winding us in' }); }
  else if (thrust[side] > 0 && !held && order !== 'evade') {
    const wanted = order === 'close' ? -net : order === 'disengage' ? net : -Math.abs(net), closest = order === 'close' && c.helm!.gap <= MIN_GAP;
    if (wanted < 0) problems.push({ kind: 'matched', text: side === 'player' ? 'The enemy is faster' : 'We are faster' });
    else if (wanted === 0 && order !== 'maintain' && !closest) problems.push({ kind: 'matched', text: side === 'player' ? 'The enemy matches every move' : 'We match every move' });
  }
  return problems;
}
/** Everything a helm panel needs, for either ship. Null on the voyage. */
export function helmStatus(c: Combat, side: ShipId): HelmStatus | null {
  const h = c.helm;
  if (!h) return null;
  const base = { order: orderOf(c, side), gap: h.gap, inBoardingRange: inBoardingRange(c), thrust: thrustOf(c, side), sails: sailCondition(c, side), oars: oars(c, side) };
  if (c.result) return { ...base, operator: null, onTheWay: null, trend: 'holding', speed: 0, canCut: false, cuts: null, cutting: null, problems: [], text: h.escaped ? escapeText(c) : 'The battle is over.' };
  const pirate = helmsman(c, side), m = motion(c), stopped = (m.net < 0 && h.gap <= MIN_GAP) || (m.net > 0 && h.gap >= ESCAPE_GAP), speed = stopped ? 0 : m.net;
  const problems = problemsOf(c, side, m), trend = speed > 0 ? 'opening' : speed < 0 ? 'closing' : 'holding';
  const doing = pirate ? `${pirate.name} is ${DOING[base.order]}` : null, cutting = cuttingLine(c, side);
  const [owner] = cutNow(c, side), cuts = !pirate ? null : owner ? owner === side ? 'ours' : 'theirs' : harpoonLines(c, other(side)).length && !cutting ? 'theirs' : null;
  return {
    ...base, operator: pirate, onTheWay: walkingToHelm(c, side), trend, speed, canCut: !!cuts, cuts, cutting: cutting ? HARPOON.cut - cutting.cut! : null, problems,
    text: `${[doing, ...problems.map(p => p.text), oarNote(c, side)].filter(Boolean).join('. ')}.`,
  };
}
/** Who would be lost if the captain got away now, for a warning beforehand; null while everyone is aboard. */
export function disengageWarning(c: Combat): { away: LeftBehind[]; text: string } | null {
  if (!c.helm || c.result) return null;
  const away = c.player.crew.filter(p => p.shipId !== 'player').map(({ id, name, faction, shipId }) => ({ id, name, faction, ship: shipId }));
  if (!away.length) return null;
  const names = away.map(p => p.name), many = names.length > 1, list = many ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
  return { away, text: `${list} ${many ? 'are' : 'is'} aboard the enemy ship. If either ship gets away, they are left behind.${inBoardingRange(c) ? '' : ' They cannot cross until the ships are closer.'}` };
}
/** The last word on a battle that ended with a ship getting away. */
export function escapeText(c: Combat): string {
  const lost = c.helm?.leftBehind.filter(p => p.faction === 'player').map(p => p.name) ?? [];
  return `${c.helm?.escaped === 'enemy' ? 'The enemy got away' : 'We got away'}. No plunder.${lost.length ? ` Left behind: ${lost.join(', ')}.` : ''}`;
}
