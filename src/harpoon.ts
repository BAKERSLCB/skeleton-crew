/**
 * Harpoons on the open deck of the fleet's hulls (#75). A harpoon is a weapon with its own reload and somebody working
 * it. The iron flies like a cannonball and can be dodged; the ward does not stop it. When it bites, a line joins the
 * ships: neither can open the gap, and the crew at the mount winds the other ship in. Nobody crosses on it. That still
 * takes the boarding hook, in range.
 *
 * `helm.ts` adds these lines to the hooks and decides what the gap does. A line ends when it is cut from the held
 * ship's helm, let go, torn out with its mount, or after `hold` seconds.
 */
import type { OrderResult, ShipId } from './boarding';
import { efficiency, systemOutput, type Combat, type Pirate, type Ship } from './combat';
import { emitCue } from './cues';
import { DUTY, operator } from './duty';
import { BOARD_RANGE, flightTime, helmsman } from './helm';
import { planOf, spaceName } from './plans';

export const HARPOON = {
  /** Seconds to load with one pirate at a sound mount. It takes no power. */
  reload: 14,
  range: 1300,
  /** Units a second one crew winds in with nothing pulling the other way. Each further crew adds `extra` of that. */
  wind: 20, extra: .5,
  /** Seconds of work at the helm to cut one line, and the longest any line lasts. */
  cut: 4, hold: 25,
} as const;
export interface Harpoon { space: number; charge: number;
  /** The iron in the air: seconds until it lands, out of `flight`. */
  shot: { left: number; flight: number } | null;
  /** Seconds this line has held the ships, or null while nothing is caught. */
  line: number | null;
  /** Seconds of cutting so far at the held ship's helm, or null while nobody cuts. */
  cut: number | null }

const SIDES = ['player', 'enemy'] as const;
const other = (side: ShipId): ShipId => side === 'player' ? 'enemy' : 'player';
const no = (reason: string): OrderResult => ({ ok: false, reason });
const say = (c: Combat, side: ShipId, ours: string, theirs: string) => { c.events.push(side === 'player' ? ours : theirs); };

export const mountHarpoons = (ship: Ship): Harpoon[] =>
  planOf(ship).sockets.filter(id => planOf(ship).spaces[id].kind === 'harpoon').map(space => ({ space, charge: 0, shot: null, line: null, cut: null }));
export const harpoonAt = (c: Combat, side: ShipId, bay: number) => c[side].harpoons?.find(h => h.space === bay);
const captured = (c: Combat, side: ShipId, h: Harpoon) => c.boarding.capture[side][h.space].captured;
/** A mount below half condition holds no line, like any machinery nobody can work. */
const holdsFast = (c: Combat, side: ShipId, h: Harpoon) => !captured(c, side, h) && c[side].rooms[h.space].health >= DUTY.broken;

/** The harpoons of this ship that hold the other one, the longest first. */
export const harpoonLines = (c: Combat, side: ShipId): Harpoon[] =>
  (c[side].harpoons ?? []).filter(h => h.line !== null).sort((a, b) => b.line! - a.line! || a.space - b.space);
/** Units a second this ship winds the other in, before anything the helms do. */
export function windOf(c: Combat, side: ShipId, fighting?: Set<Pirate>): number {
  const crews = harpoonLines(c, side).filter(h => operator(c, side, h.space, fighting)).length;
  return crews ? HARPOON.wind * (1 + HARPOON.extra * (crews - 1)) : 0;
}

// ---- orders -----------------------------------------------------------------------
/** Shoots one loaded harpoon at the other ship. The captain and the Black Fin follow the same rule. */
export function fireHarpoon(c: Combat, side: ShipId, bay: number): OrderResult {
  const status = harpoonStatus(c, side, bay), h = harpoonAt(c, side, bay);
  if (!status || !h) return no('No harpoon there');
  if (c.result) return no('Battle finished');
  if (status.action !== 'fire') return no(status.problems[0]?.text ?? status.text);
  const flight = flightTime(c);
  h.charge = 0; h.shot = { left: flight, flight };
  say(c, side, `${spaceName(c[side], bay)} away!`, 'The enemy shoots a harpoon!');
  emitCue(c, { kind: 'harpoon', ship: side, room: bay, gun: bay });
  return { ok: true };
}
/** The owner lets a line go. It takes a moment and nobody in particular, so a ship is never stuck to her own harpoon. */
export function releaseHarpoon(c: Combat, side: ShipId, bay: number): OrderResult {
  const h = harpoonAt(c, side, bay);
  if (!h) return no('No harpoon there');
  if (c.result) return no('Battle finished');
  if (h.line === null) return no('No line to let go');
  part(c, side, h, 'We let the harpoon line go.', 'The enemy let their harpoon line go.');
  return { ok: true };
}
function part(c: Combat, side: ShipId, h: Harpoon, ours: string, theirs: string) {
  h.line = null; h.cut = null;
  say(c, side, ours, theirs);
  emitCue(c, { kind: 'line-parted', ship: side, room: h.space, gun: h.space });
}
const halfCut = (c: Combat, side: ShipId) => harpoonLines(c, other(side)).find(h => h.cut !== null);
/** The line this ship is cutting, if any. The work is lost once whoever began it has left the wheel, even before the clock runs. */
export function cuttingLine(c: Combat, side: ShipId): Harpoon | undefined {
  const line = halfCut(c, side);
  return line && helmsman(c, side)?.id === c.helm!.wheel[side] ? line : undefined;
}
/** Starts on the oldest line holding this ship. `cutLine` in `helm.ts` is the order. */
export function startCut(c: Combat, side: ShipId): boolean {
  const [line] = harpoonLines(c, other(side));
  if (!line || halfCut(c, side)) return false;
  line.cut = 0;
  return true;
}
/** Whoever was cutting has left the wheel or has something more urgent to do. The next try starts again. */
export function stopCut(c: Combat, side: ShipId) {
  const line = halfCut(c, side);
  if (!line) return;
  line.cut = null;
  say(c, side, 'Cutting the line stops. It has to be started again.', 'The enemy stops cutting our line.');
}
/** The Black Fin shoots when she is closing and too far off to board. She lets go of her own line as soon as she would sooner be apart (`together`, from her plan). */
export function rivalHarpoon(c: Combat, together: boolean) {
  if (!together) { for (const h of harpoonLines(c, 'enemy')) releaseHarpoon(c, 'enemy', h.space); return; }
  if (c.helm!.orders.enemy !== 'close' || c.helm!.gap <= BOARD_RANGE || harpoonLines(c, 'enemy').length || c.enemy.harpoons?.some(h => h.shot)) return;
  const ready = c.enemy.harpoons?.find(h => harpoonStatus(c, 'enemy', h.space)!.action === 'fire');
  if (ready) fireHarpoon(c, 'enemy', ready.space);
}

// ---- the clock --------------------------------------------------------------------
function land(c: Combat, side: ShipId, h: Harpoon) {
  h.shot = null;
  // One roll for every iron that lands, whatever became of its mount.
  const target = other(side), dodged = c.rng() < systemOutput(c, c[target], 'sails').amount, { rail } = planOf(c[target]);
  if (dodged || !holdsFast(c, side, h)) {
    say(c, side, dodged ? 'Our harpoon missed.' : 'Our harpoon hit, but its mount could not hold the line.', dodged ? 'The enemy harpoon missed.' : 'The enemy harpoon hit, but its mount could not hold the line.');
    emitCue(c, { kind: 'harpoon-miss', ship: target, room: rail, gun: h.space });
    return;
  }
  h.line = 0;
  say(c, side, 'Our harpoon bites: the ships are held together.', 'An enemy harpoon bites: we are held. Cut the line from the helm.');
  emitCue(c, { kind: 'harpoon-hit', ship: target, room: rail, gun: h.space });
}
export function stepHarpoons(c: Combat, dt: number, fighting: Set<Pirate>) {
  for (const side of SIDES) for (const h of c[side].harpoons ?? []) {
    if (h.shot) {
      h.shot.left = Math.max(0, h.shot.left - dt);
      if (h.shot.left < 1e-8) land(c, side, h);
    } else if (h.line !== null) holdLine(c, side, h, dt, fighting);
    else if (!captured(c, side, h) && operator(c, side, h.space, fighting)) h.charge = Math.min(1, h.charge + dt / HARPOON.reload * efficiency(c[side], h.space));
  }
}
function holdLine(c: Combat, side: ShipId, h: Harpoon, dt: number, fighting: Set<Pirate>) {
  const held = other(side);
  h.line = Math.min(HARPOON.hold, h.line! + dt);
  if (h.cut !== null && !helmsman(c, held, fighting)) stopCut(c, held);
  if (h.cut !== null) h.cut = Math.min(HARPOON.cut, h.cut + dt);
  if (!holdsFast(c, side, h)) part(c, side, h, 'Our harpoon mount is lost, and its line with it.', 'The enemy harpoon mount is lost, and its line with it.');
  else if (h.cut !== null && h.cut + 1e-8 >= HARPOON.cut) {
    part(c, side, h, 'The enemy cut our harpoon line.', 'We cut the enemy harpoon line.');
    startCut(c, held);
  } else if (h.line + 1e-8 >= HARPOON.hold) part(c, side, h, 'Our harpoon line has worn through.', 'The enemy harpoon line has worn through.');
}

// ---- what the captain reads -------------------------------------------------------
export type HarpoonProblemKind = 'captured' | 'broken' | 'unmanned' | 'busy' | 'loading' | 'range';
export interface HarpoonProblem { kind: HarpoonProblemKind; text: string }
export interface HarpoonStatus {
  space: number; name: string;
  state: 'loading' | 'ready' | 'flying' | 'holding';
  /** 0 to 1 of a reload, and the seconds left at the present rate; null while nobody loads. */
  charge: number; ready: number | null;
  /** How far it shoots, the gap now, and whether that is near enough. */
  range: number; gap: number; inRange: boolean;
  /** Whoever is working it now. */
  worker: Pirate | null;
  /** Seconds until the iron lands. */
  lands: number | null;
  line: { held: number;
    /** Seconds until it wears through. */
    left: number;
    /** Somebody is winding, whether or not the other ship lets it tell. */
    winding: boolean;
    /** Seconds until the held ship has cut it, or null while nobody cuts. */
    cut: number | null } | null;
  /** The one order that would be obeyed now. */
  action: 'fire' | 'release' | null;
  /** What keeps it from shooting or winding, most basic first. */
  problems: HarpoonProblem[];
  text: string;
}
const whole = (seconds: number) => `${Math.max(1, Math.ceil(seconds - 1e-6))}s`;
/** Everything a harpoon button needs, for either ship. Null where no harpoon is mounted. */
export function harpoonStatus(c: Combat, side: ShipId, bay: number): HarpoonStatus | null {
  const h = harpoonAt(c, side, bay);
  if (!h || !c.helm) return null;
  const ship = c[side], name = spaceName(ship, bay), worker = c.result ? null : operator(c, side, bay), { gap } = c.helm, inRange = gap <= HARPOON.range, ours = side === 'player';
  const rate = !worker || captured(c, side, h) ? 0 : efficiency(ship, bay) / HARPOON.reload, ready = h.charge >= 1 ? 0 : rate > 0 && !h.shot && h.line === null ? (1 - h.charge) / rate : null;
  const state = h.line !== null ? 'holding' : h.shot ? 'flying' : h.charge >= 1 ? 'ready' : 'loading';
  const problems: HarpoonProblem[] = [], add = (kind: HarpoonProblemKind, text: string) => { problems.push({ kind, text }); };
  if (captured(c, side, h)) add('captured', `${name} is captured`);
  else if (ship.rooms[bay].health < DUTY.broken) add('broken', `${name} is broken: mend it to half first`);
  else if (!worker) {
    const here = ship.crew.find(p => p.shipId === side && p.room === bay && p.health > 0 && p.travel === 0 && p.transit?.phase !== 'crossing');
    if (here) add('busy', here.transit ? `${here.name} is leaving the mount to board` : `${here.name} is busy at the mount`); else add('unmanned', ours ? `Send a pirate to ${name}` : `Nobody is at their ${name}`);
  }
  if (state === 'loading') add('loading', ready === null ? `${name} is not loaded` : `${name} is loaded in ${whole(ready)}`);
  if (!inRange && (state === 'loading' || state === 'ready')) add('range', `Too far: the harpoon reaches ${HARPOON.range}, the gap is ${Math.round(gap)}`);
  const line = h.line === null ? null : { held: h.line, left: HARPOON.hold - h.line, winding: !!worker, cut: cuttingLine(c, other(side)) === h ? HARPOON.cut - h.cut! : null };
  const doing = line ? `Holding ${ours ? 'the enemy' : 'us'} for up to ${whole(line.left)}${worker ? `, ${worker.name} is winding in` : ''}${line.cut === null ? '' : `, ${ours ? 'they' : 'we'} cut it in ${whole(line.cut)}`}`
    : h.shot ? 'The harpoon is in the air' : !problems.length ? `${name} is ready` : null;
  return {
    space: bay, name, state, charge: h.charge, ready, range: HARPOON.range, gap, inRange, worker, lands: h.shot?.left ?? null, line,
    action: c.result ? null : line ? 'release' : state === 'ready' && !problems.length ? 'fire' : null, problems,
    text: c.result ? 'The battle is over.' : `${[doing, ...problems.map(p => p.text)].filter(Boolean).join('. ')}.`,
  };
}
