/**
 * Boarding parties on the fleet's hulls (#76). Each side has one line. Whoever reaches the rail first throws it, and
 * once it holds, everyone with orders uses it, one after another and in both directions, until nobody is left to go.
 * The voyage keeps its one-at-a-time hook in `boarding.ts`.
 *
 * Everyone is in exactly one place: a room, or the rope. `Hook.queue` lists whoever has orders and is not on the rope
 * yet, first come first; `Hook.line` is the rope itself. `Hook.active` belongs to the voyage and stays null here.
 */
import { allCrew, BOARDING, conscious, occupants, queueRetreat, stationary, type Faction, type ShipId, type Transit } from './boarding';
import { isBound } from './captives';
import { heist } from './cargo-raid';
import { postOf, type Combat, type Pirate } from './combat';
import { inBoardingRange, type LeftBehind } from './helm';
import { stand, STEP_SECONDS, tripOf, walk, walkTo } from './movement';
import { planOf, spaceName } from './plans';

export interface Line {
  /** Who threw it, or made it fast from the far rail to come home. */
  by: string;
  /** Seconds since it left the rail. */
  age: number;
  /** Seconds until the next person may step on. */
  next: number;
}
export const PARTY = {
  /** Seconds between one person stepping on and the next, and how many the rope bears. */
  spacing: .9, rope: 3,
} as const;

const SIDES = ['player', 'enemy'] as const;
const EPSILON = 1e-8;
const railOf = (c: Combat, ship: ShipId) => planOf(c[ship]).rail;
const go = (c: Combat, p: Pirate, room: number) => walkTo(c[p.shipId].rooms, p, room, planOf(c[p.shipId]));

// ---- who is where -----------------------------------------------------------------
/** Between the ships, and not on the way back from a line that parted. */
const onRope = (p: Pirate) => p.transit?.phase === 'crossing' && !p.transit.turned;
export const riders = (c: Combat, side: Faction) => c[side].crew.filter(onRope);
/** Everyone with orders who has not stepped on yet, in the order they were given. */
export const waiting = (c: Combat, side: Faction) => c.boarding.hooks[side].queue.map(id => c[side].crew.find(p => p.id === id)!);
/** Whoever is fixing the hook, until it holds. */
export const thrower = (c: Combat, side: Faction) => c[side].crew.find(p => p.transit?.phase === 'attachment') ?? null;
/** Where the rope counts for: a line lost under someone short of halfway turns them back; from halfway on they make it across. */
export const turnsBack = (t: Transit) => t.remaining > BOARDING.cross / 2 + 1e-6;
/** The ship someone would be on if the rope vanished now. */
export function shipUnder(p: Pirate): ShipId {
  const t = p.transit;
  return t?.phase !== 'crossing' ? p.shipId : !t.turned && turnsBack(t) ? t.originShip : t.destinationShip;
}
/** Boarders have taken the rail, so no hook can be thrown from it. */
const railTaken = (c: Combat, side: Faction) => c.boarding.capture[side][railOf(c, side)].captured;
/** Those the line still waits for. A boarder does not count while the hook is being made ready: only the way home is open. */
const expected = (c: Combat, side: Faction) => waiting(c, side).filter(p => p.transit!.retreat || c.boarding.hooks[side].cooldown === 0);
/** Whether a line that holds still has anyone to carry. */
export const lineInUse = (c: Combat, side: Faction) => !!thrower(c, side) || riders(c, side).length > 0 || expected(c, side).length > 0;

// ---- the line ---------------------------------------------------------------------
/** Everybody has gone, so the line comes in and the next one takes time to make ready. */
function drop(c: Combat, side: Faction) {
  const hook = c.boarding.hooks[side];
  if (!hook.line || lineInUse(c, side)) return;
  delete hook.line; delete hook.lost; hook.cooldown = BOARDING.cooldown;
}
/**
 * One person gives up their orders. The rest go on: someone else at the rail takes over a hook still being fixed, and
 * a hook nobody is there to take is pulled back at no cost.
 */
export function leaveLine(c: Combat, p: Pirate) {
  const hook = c.boarding.hooks[p.faction], fixing = p.transit?.phase === 'attachment' ? p.transit.remaining : null;
  hook.queue = hook.queue.filter(id => id !== p.id);
  p.transit = null; delete p.objective;
  if (fixing !== null) {
    const next = waiting(c, p.faction).find(q => atRail(q) && !q.transit!.retreat);
    // Fresh objects throughout: a preview shares the old ones with the battle.
    if (next) {
      next.transit = { ...next.transit!, phase: 'attachment', remaining: fixing }; hook.line = { ...hook.line!, by: next.id };
      c.events.push(`${next.name} takes over the hook.`);
    } else delete hook.line;
  }
  drop(c, p.faction);
}
/**
 * The line parts: cut by one of the helms, or stretched too far. The one place that says what becomes of everybody.
 * On the rope, `turnsBack` decides. At the rail they wait for the next line, unless their own ship cut this one: then
 * the boarding is off and they go back to their posts. A hook that had not caught costs nothing unless it was cut.
 */
export function partLine(c: Combat, side: Faction, cutBy?: ShipId) {
  const hook = c.boarding.hooks[side], fixing = thrower(c, side);
  if (!hook.line) return;
  delete hook.line;
  if (cutBy || !fixing) { hook.cooldown = BOARDING.cooldown; hook.lost = cutBy ? 'cut' : 'range'; }
  for (const p of riders(c, side)) {
    const t = p.transit!;
    if (!turnsBack(t)) { c.events.push(`${p.name} loses the line but makes it across.`); continue; }
    p.transit = { originShip: t.destinationShip, originRoom: railOf(c, t.destinationShip), destinationShip: p.shipId, destinationRoom: t.retreat ? railOf(c, p.shipId) : postOf(p),
      phase: 'crossing', remaining: BOARDING.cross - t.remaining, retreat: !t.retreat, turned: true };
    c.events.push(`${p.name} loses the line and turns back.`);
  }
  if (fixing) fixing.transit = { ...fixing.transit!, phase: 'queued', remaining: 0 };
  if (cutBy === side) {
    const off = waiting(c, side).filter(p => !p.transit!.retreat);
    for (const p of off) { leaveLine(c, p); go(c, p, postOf(p)); }
    if (off.length) c.events.push(off.length > 1 ? `${off[0].name} and ${off.length - 1} more give up the boarding and head back to their posts.`
      : `${off[0].name} lets the hook go and heads back to their post.`);
  } else if (fixing) c.events.push(`${fixing.name}'s hook lets go.`);
}
const atRail = (p: Pirate) => p.transit?.phase === 'staging' && p.travel === 0;
/** Throws a line if one is wanted, or lets the next person onto the one there is. People coming home go first. */
function send(c: Combat, side: Faction, stood: ReadonlySet<Pirate>) {
  const hook = c.boarding.hooks[side], ready = waiting(c, side).filter(p => stood.has(p) && atRail(p)), home = ready.find(p => p.transit!.retreat);
  const over = hook.cooldown === 0 ? ready.find(p => !p.transit!.retreat) : undefined;
  if (!hook.line) {
    if (!inBoardingRange(c)) return;
    // Someone coming home finds the far end within reach and makes it fast at once, as they always have.
    if (home) hook.line = { by: home.id, age: 0, next: 0 };
    else if (over && !railTaken(c, side)) {
      const t = over.transit!;
      hook.line = { by: over.id, age: 0, next: 0 }; t.phase = 'attachment'; t.remaining = BOARDING.attach;
      c.events.push(`${over.name}: hook attaching to ${spaceName(c[t.destinationShip], railOf(c, t.destinationShip))} (${BOARDING.attach}s).`);
    }
  }
  if (!hook.line || thrower(c, side)) return;
  const next = home ?? over;
  if (next && hook.line.next === 0 && riders(c, side).length < PARTY.rope) {
    next.transit!.phase = 'crossing'; next.transit!.remaining = BOARDING.cross;
    hook.queue = hook.queue.filter(id => id !== next.id); hook.line.next = PARTY.spacing;
    c.events.push(`${next.name}: ${next.transit!.retreat ? 'return crossing' : 'crossing'}.`);
  }
  drop(c, side);
}

// ---- landing ----------------------------------------------------------------------
/** Already on the way through the first door. */
const leaving = (c: Combat, p: Pirate) => p.travel > 0 && (!!p.backtrack || tripOf(c[p.shipId].rooms, p, planOf(c[p.shipId])).step < STEP_SECONDS - 1e-6);
/**
 * Boarders the defenders at this ship's rail keep there. Each defender on their feet stops one, in the order `melee`
 * picks its targets, so anyone beyond that number walks on in.
 */
export function heldAtRail(c: Combat, ship: ShipId): Set<Pirate> {
  const here = occupants(c, ship, railOf(c, ship)).filter(conscious), guards = here.filter(p => p.faction === ship && stationary(p) && !isBound(p)).length;
  return new Set(here.filter(p => p.faction !== ship && !leaving(c, p)).sort((a, b) => a.id < b.id ? -1 : 1).slice(0, guards));
}
/** A boarder who is met stands and fights, and remembers where they were going for when the way is clear. */
function contest(c: Combat, ship: ShipId) {
  const landed = occupants(c, ship, railOf(c, ship)).filter(p => p.faction !== ship && conscious(p) && !p.transit);
  if (!landed.length) return;
  const held = heldAtRail(c, ship);
  for (const p of landed) {
    if (held.has(p)) { if (p.travel > 0) { p.objective = p.destination; stand(p); } }
    else if (p.objective !== undefined) { const to = p.objective; delete p.objective; go(c, p, to); }
  }
}
function land(c: Combat, p: Pirate) {
  const t = p.transit!;
  p.shipId = t.destinationShip; p.room = railOf(c, p.shipId); stand(p);
  c.events.push(`${p.name} arrived at ${p.shipId} ${spaceName(c[p.shipId], p.room)}.`);
  leaveLine(c, p); go(c, p, t.destinationRoom);
  // Turned back on the way home, they still want to go.
  if (t.turned && !t.retreat) queueRetreat(c, p.id);
}
/** Someone who goes down on the rope is hauled to the nearer rail, by the rule for a line that parts. */
export function haulIn(c: Combat, p: Pirate) {
  if (p.transit?.phase !== 'crossing') return;
  p.shipId = shipUnder(p); p.room = railOf(c, p.shipId);
}

/** One tick of mustering, throwing, crossing and landing for both ships. */
export function stepParties(c: Combat, dt: number) {
  for (const side of SIDES) {
    const hook = c.boarding.hooks[side];
    hook.cooldown = Math.max(0, hook.cooldown - dt);
    if (hook.cooldown < EPSILON) { hook.cooldown = 0; delete hook.lost; }
    if (hook.line) {
      hook.line.age += dt; hook.line.next = Math.max(0, hook.line.next - dt);
      if (hook.line.next < EPSILON) hook.line.next = 0;
      if (!inBoardingRange(c)) partLine(c, side);
    }
    // The whole party goes to the rail at once and waits there.
    for (const p of waiting(c, side)) if (p.transit!.phase === 'queued') { p.transit!.phase = 'staging'; go(c, p, railOf(c, p.shipId)); }
  }
  for (const ship of SIDES) contest(c, ship);
  // Whoever reaches the rail in this tick acts on the next.
  const stood = new Set(SIDES.flatMap(side => waiting(c, side)).filter(p => p.travel === 0));
  for (const p of allCrew(c)) {
    const t = p.transit;
    if (!conscious(p)) { haulIn(c, p); leaveLine(c, p); stand(p); continue; }
    if (t?.phase === 'crossing') {
      t.remaining = Math.max(0, t.remaining - dt);
      if (t.remaining < EPSILON) land(c, p);
      continue;
    }
    if (p.travel > 0) { walk(c[p.shipId].rooms, p, dt, planOf(c[p.shipId])); continue; }
    // Her last defender never leaves.
    if (t && !t.retreat && p.faction === 'enemy' && !occupants(c, 'enemy').some(q => q !== p && q.faction === 'enemy' && conscious(q) && !q.transit)) { leaveLine(c, p); stand(p); continue; }
    if (t?.phase === 'attachment') {
      t.remaining = Math.max(0, t.remaining - dt);
      if (t.remaining < EPSILON) { t.phase = 'staging'; t.remaining = 0; }
    }
  }
  for (const side of SIDES) send(c, side, stood);
}

// ---- the end of the battle --------------------------------------------------------
/** Everyone aboard the other ship now. Someone on the rope counts for the ship `shipUnder` gives them. */
export const awayNow = (c: Combat): LeftBehind[] => allCrew(c).filter(p => shipUnder(p) !== p.faction).map(p => ({ id: p.id, name: p.name, faction: p.faction, ship: shipUnder(p) }));
export interface AwayAtEnd extends LeftBehind {
  /** `home`: their side won, so they are simply back aboard. `left`: a ship got away without them. `lost`: gone with their own ship. */
  fate: 'home' | 'left' | 'lost' }
/** Who was on the other ship when a fleet battle ended, for both sides, each named once. Empty before the end. */
export function awayAtEnd(c: Combat): AwayAtEnd[] {
  if (!c.result || !c.helm || heist(c)) return [];
  const winner = c.result === 'win' ? 'player' : 'enemy';
  return c.helm.away.map(p => ({ ...p, fate: c.result === 'escaped' ? 'left' : p.faction === winner ? 'home' : 'lost' }));
}

// ---- what the captain reads -------------------------------------------------------
export interface PartyStatus {
  line: { by: string; name: string; age: number; phase: 'attaching' | 'fast' } | null;
  /** With orders and not on the rope yet, on either ship. `ready` once they stand at the rail. */
  waiting: { id: string; name: string; homeward: boolean; ready: boolean; goal: number }[];
  /** `share` is how far they are from the rail they left (0) to the one they will reach (1), turned back or not. */
  crossing: { id: string; name: string; share: number; homeward: boolean; turned: boolean }[];
  /** On the other ship without orders to come home. `held`: a defender keeps them at the rail. `goal`: where they are, or are going. */
  ashore: { id: string; name: string; room: number; goal: number; held: boolean; down: boolean }[];
  text: string;
}
const say = (n: number, what: string) => n ? `${n} ${what}` : '';
/** One side's boarding in one look. Everybody appears in one list at most. */
export function partyStatus(c: Combat, side: Faction): PartyStatus {
  const { line } = c.boarding.hooks[side], fixing = thrower(c, side), ours = side === 'player';
  const queue = c.helm ? waiting(c, side) : c[side].crew.filter(p => p.transit && p.transit.phase !== 'crossing');
  const status: Omit<PartyStatus, 'text'> = {
    line: line ? { by: line.by, name: c[side].crew.find(p => p.id === line.by)?.name ?? '', age: line.age, phase: fixing ? 'attaching' : 'fast' } : null,
    waiting: queue.map(p => ({ id: p.id, name: p.name, homeward: p.transit!.retreat, ready: atRail(p) || p === fixing, goal: p.transit!.destinationRoom })),
    crossing: c[side].crew.filter(p => p.transit?.phase === 'crossing')
      .map(p => ({ id: p.id, name: p.name, share: 1 - p.transit!.remaining / BOARDING.cross, homeward: p.transit!.destinationShip === side, turned: !!p.transit!.turned })),
    ashore: c[side].crew.filter(p => p.shipId !== side && !p.transit)
      .map(p => ({ id: p.id, name: p.name, room: p.room, goal: p.objective ?? p.destination, held: p.objective !== undefined, down: !conscious(p) })),
  };
  const over = status.crossing.filter(p => !p.homeward).length, back = status.crossing.length - over, down = status.ashore.filter(p => p.down).length;
  const parts = [
    fixing ? `${fixing.name} is fixing the line` : line ? 'The line is up' : '',
    say(over, 'crossing'), say(back, 'coming back over'), say(status.waiting.filter(p => !p.homeward && p.id !== fixing?.id).length, line ? 'to follow' : 'at or going to the rail'),
    say(status.waiting.filter(p => p.homeward).length, 'waiting to come home'), say(status.ashore.length - down, `aboard ${ours ? 'the enemy' : 'our'} ship`), say(down, 'down there'),
  ].filter(Boolean);
  return { ...status, text: parts.length ? `${parts.join('. ')}.` : 'Nobody is boarding.' };
}
/** Why nobody can cross to the other ship at this moment, or null. Orders are still taken when the ships are only too far apart. */
export function boardingProblem(c: Combat, side: Faction): string | null {
  const hook = c.boarding.hooks[side], ready = Math.ceil(hook.cooldown - EPSILON);
  if (c.result) return 'The battle is over';
  if (!inBoardingRange(c)) return 'Too far to board: the ships must be closer';
  if (hook.cooldown > 0) return hook.lost === 'cut' ? `The line was cut: another is ready in ${ready}s` : hook.lost === 'range' ? `The line parted: another is ready in ${ready}s` : `The hook is ready in ${ready}s`;
  if (c.helm && !hook.line && railTaken(c, side)) return side === 'player' ? 'Boarders hold our rail: drive them off first' : 'Their rail is taken';
  return null;
}
