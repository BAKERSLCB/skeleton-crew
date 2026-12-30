/**
 * Orders for one person or a group in a fleet battle (#72). A group order is the same order given to each person
 * in the order they were picked: `give` handles one, so a group can never follow other rules or play out
 * differently. Nobody is swapped in for someone who cannot go; every person gets a line saying what they do and why.
 *
 * Orders work paused or running and never touch the pause, the random sequence or the selection.
 */
import { cancelBoard, conscious, engaged, moveCrewById, occupants, queueBoard, queueRetreat, stationary, type ShipId } from '../boarding';
import { BARRED, CAPTIVE, freeAtSea, grievance, isBound, isGun, isHeld, paceOf, REFUGE, warningOf, watched, whyText } from '../captives';
import { isStation, postOf, stationPriority, type Combat, type Pirate, type Ship } from '../combat';
import { DUTY } from '../duty';
import { sailThrust } from '../helm';
import { arrivalSeconds, AVOID } from '../movement';
import { boardingProblem, heldAtRail, waiting } from '../parties';
import { hasSystem, kindAt, planOf, spaceName, validLocation, type SpaceKind } from '../plans';
import { defiance, downTools, excused, isRebel, nextPlace, reconsider, wants } from '../revolt';
import { labelOf, placeName } from './roster';

export type Order =
  /** `ship` is where they walk: the captain's own unless the party is already aboard the enemy. */
  | { kind: 'move'; space: number; ship?: ShipId }
  /** Go there and keep it as their post. */
  | { kind: 'post'; space: number }
  /** Back to their saved posts. */
  | { kind: 'recall' }
  /** `space` is on the enemy ship. */
  | { kind: 'board'; space: number }
  /** Come home. Someone who has not crossed yet calls off the boarding and stays aboard. */
  | { kind: 'retreat' }
  /** Nobody holds them any more (#78). It costs nothing and cannot be taken back. */
  | { kind: 'free' };
/** `ok` means they do it, or were already on their way. Otherwise nothing about them changed. */
export interface Outcome { id: string; name: string; ok: boolean; note: string }
export interface Preview { people: Outcome[];
  /** Spaces on the captain's ship that had somebody in them or on the way, and will have nobody. */
  emptied: number[]; warnings: string[] }

/**
 * How many can usefully work in one space. A guide for warnings, not a limit on standing there: the engine gives
 * each station one worker and the rest repair, fight fires, brace or wait. Only the helm is strict.
 * Boarders gather at the rail, so it keeps room for them whatever is mounted there.
 */
export const WORKERS: Partial<Record<SpaceKind, number>> = { helm: 1, rigging: 2, cannons: 2, deckgun: 2, harpoon: 2, oars: DUTY.seats };
export const DEFAULT_WORKERS = 4;
export const workersAt = (ship: Ship, space: number) => space === planOf(ship).rail ? DEFAULT_WORKERS : WORKERS[kindAt(ship, space)!] ?? DEFAULT_WORKERS;

/** People of the captain's who are in a space on their own ship to stay, or walking there. */
const boundFor = (c: Combat, space: number) => c.player.crew.filter(p => conscious(p) && p.shipId === 'player' && !p.transit && p.destination === space);
const seconds = (n: number) => `${n.toFixed(1)}s`;
const others = (n: number) => `${n} other${n > 1 ? 's' : ''}`;

const boarders = (c: Combat, space: number) => occupants(c, 'player', space).filter(q => (q.faction === 'enemy' || isRebel(c, q)) && conscious(q));
/** A boarder, or one of ours who is taking the ship, has stopped here. One who only passes through does not make a room worth storming. */
const contested = (c: Combat, space: number) => boarders(c, space).some(stationary);
/**
 * Who keeps `p` from going to the helm, or null. Coming back to your own post outranks someone covering it: the
 * poster takes the wheel on arrival. With a boarder standing at the helm nobody can steer, and anyone may join the fight.
 */
function wheelTaken(c: Combat, p: Pirate, space: number, recall: boolean): Pirate | null {
  // Nor is it a place for one while people are about to take it from us (#79).
  if (space !== planOf(c.player).helm || contested(c, space) || nextPlace(c) === space || c.revolt?.place === space) return null;
  return boundFor(c, space).find(q => q !== p && (!recall || postOf(q) === space)) ?? null;
}
/** Everyone who will end up at the helm, those coming home to it included. The first of them gets the wheel. */
function helmsmen(c: Combat): Pirate[] {
  const helm = planOf(c.player).helm!, returning = c.player.crew.filter(p => conscious(p) && p.transit?.retreat && p.transit.destinationRoom === helm);
  return [...boundFor(c, helm), ...returning].sort((a, b) => stationPriority(helm, a, b));
}
/** What it means for `p` to be at the helm along with the others there: who steers and who is left over. */
function wheelNote(c: Combat, p: Pirate): string {
  const helm = planOf(c.player).helm!, first = helmsmen(c).find(q => q !== p);
  if (!first) return '';
  if (contested(c, helm)) return ' to join the fight; only one can have the wheel after it';
  if (stationPriority(helm, p, first) < 0) return first.transit ? '' : `, taking the wheel from ${labelOf(c, first)}, who is then free for other work`;
  return first.transit ? ` until ${labelOf(c, first)} is back` : ` to stand by: ${labelOf(c, first)} has the wheel`;
}
/** What someone who is refused an order goes on doing. */
const goesOn = (c: Combat, p: Pirate) => p.transit ? p.transit.retreat ? 'is still coming home' : `keeps their orders to board ${placeName(c, 'enemy', p.transit.destinationRoom)}`
  : p.travel > 0 ? `keeps walking to ${placeName(c, p.shipId, p.destination)}` : 'stays';

type Told = [ok: boolean, note: string];
function walk(c: Combat, p: Pirate, space: number, order: 'move' | 'post' | 'recall', ship: ShipId = 'player'): Told {
  const who = labelOf(c, p), t = p.transit, stays = `${who} ${goesOn(c, p)}`, place = placeName(c, ship, space), save = order === 'post' && postOf(p) !== space;
  if (!validLocation(c[ship], space)) return [false, `${stays}: there is no such place.`];
  if (p.shipId !== ship) return [false, t ? `${stays}${ship === 'player' ? '' : ' and has not crossed yet'}.` : ship === 'player' ? `${who} is away on the enemy ship. Use Come home to bring them back.` : `${who} is still aboard your ship. Use Board to send them over.`];
  const fighting = engaged(c, p) && stationary(p);
  if (order === 'recall') {
    // As All hands does (#45): it breaks up no fight and no boarding party. A plain move still can.
    if (t) return [false, `${who} has boarding orders and keeps them.`];
    if (fighting) return [false, `${who} is fighting in ${spaceName(c.player, p.room)} and stays.`];
  }
  if (save && space === planOf(c.player).helm) {
    const owner = c.player.crew.find(q => q !== p && postOf(q) === space);
    if (owner) {
      const name = labelOf(c, owner), reachable = conscious(owner) && owner.shipId === 'player' && !owner.transit;
      return [false, `${stays}: the helm is ${name}'s post. ${reachable ? `Give ${name} another post first.` : `Move ${who} there to cover it.`}`];
    }
  }
  // Someone held at the rail still means to go on, so staying there is a new order.
  const held = p.objective !== undefined, settled = !t && !held && p.travel === 0 && p.room === space, coming = !t && p.travel > 0 && p.destination === space;
  if (settled) {
    if (!save) return [false, `${who} is already ${postOf(p) === space && ship === 'player' ? 'at their post in' : 'in'} ${place}.`];
    p.post = space;
    return [true, `${who} stays in ${place}, now their post.`];
  }
  const holder = ship === 'player' && !coming ? wheelTaken(c, p, space, order === 'recall') : null;
  if (holder) return [false, `${stays}: ${labelOf(c, holder)} ${holder.travel > 0 ? 'is on the way to' : 'has'} the wheel, and only one can hold it.${t ? ' Use Call off to stop the boarding.' : ''}`];
  const there = ship === 'player' ? boundFor(c, space).filter(q => q !== p) : [];
  const leaving = t ? t.retreat ? 'gives up the way home and ' : 'calls off the boarding and ' : fighting && p.room !== space ? `leaves the fight in ${placeName(c, ship, p.room)} and ` : '';
  const result = moveCrewById(c, p.id, ship, space);
  if (!result.ok) return [false, `${stays}: ${result.reason.toLowerCase()}.`];
  if (save) p.post = space;
  const kept = save ? ', now their post' : '', wheel = ship === 'player' && space === planOf(c.player).helm ? wheelNote(c, p) : '';
  if (held && p.travel === 0) return [true, `${who} will hold ${place} and go no further.`];
  if (p.travel === 0) return [true, `${who} ${leaving}stays in ${place}${kept}${wheel}.`];
  if (ship === 'enemy' && heldAtRail(c, ship).has(p)) return [true, `${who} will go on to ${place} once nobody holds them at the rail.`];
  const time = seconds(arrivalSeconds(c[ship].rooms, p, planOf(c[ship])));
  if (coming) return [true, `${who} is already on the way to ${place}${kept} (${time}).`];
  const crowd = wheel || (space === planOf(c.player).helm || there.length < workersAt(c.player, space) ? '' : `, to help or wait: ${there.length} are there already`);
  return [true, `${who} ${leaving}goes to ${place}${kept} (${time})${crowd}.`];
}
/** Who else waits for the line the same way. It names no order: whoever stands at the rail first goes first. */
function along(c: Combat, p: Pirate): string {
  const n = waiting(c, 'player').filter(q => q !== p && q.transit!.retreat === p.transit!.retreat).length;
  return n ? `, along with ${others(n)}` : '';
}
function board(c: Combat, p: Pirate, space: number): Told {
  const who = labelOf(c, p), t = p.transit, hook = c.boarding.hooks.player;
  if (!validLocation(c.enemy, space)) return [false, `${who} ${goesOn(c, p)}: there is no such place.`];
  const place = placeName(c, 'enemy', space);
  if (p.shipId === 'enemy') return [false, `${who} is already aboard the enemy ship${t ? ' and coming home' : ''}.`];
  // Asking again would send them to the back of the line, or drop a hook already flying.
  if (t && t.destinationRoom === space) return [true, `${who} already has orders to board ${place}.`];
  if (t && hook.cooldown > 0) return [false, `${who} ${goesOn(c, p)}: the target can change when the hook is ready, in ${Math.ceil(hook.cooldown)}s.`];
  const result = queueBoard(c, p.id, space);
  if (!result.ok) return [false, `${who} cannot set off${hook.cooldown > 0 ? `: the hook is ready in ${Math.ceil(hook.cooldown)}s` : `: ${result.reason.toLowerCase()}`}.`];
  return [true, `${who} goes to the rail to board ${place}${along(c, p)}.`];
}
function retreat(c: Combat, p: Pirate): Told {
  const who = labelOf(c, p), { helm } = planOf(c.player);
  if (p.shipId === 'player') {
    if (!p.transit) return [false, `${who} is already aboard your ship.`];
    // They keep to the room they are in, so this sends nobody to the wheel, even when someone else has it by now.
    cancelBoard(c, p.id);
    const back = p.travel > 0 ? `turns back to ${spaceName(c.player, p.destination)} (${seconds(arrivalSeconds(c.player.rooms, p, planOf(c.player)))})` : `stays in ${spaceName(c.player, p.room)}`;
    return [true, `${who} calls off the boarding and ${back}${p.destination === helm ? wheelNote(c, p) : ''}.`];
  }
  if (p.transit) return [true, `${who} is already on the way home.`];
  const fighting = engaged(c, p) && stationary(p), result = queueRetreat(c, p.id);
  if (!result.ok) return [false, `${who} stays: ${result.reason.toLowerCase()}.`];
  const wheel = postOf(p) === helm && !contested(c, helm) ? wheelNote(c, p) : '';
  return [true, `${who} ${fighting ? 'leaves the fight and ' : ''}comes home over the enemy rail${along(c, p)}${wheel}.`];
}

/**
 * Why somebody who is not one of the crew will not or may not do this, or null (#78). Someone held may walk to any
 * other place; what they do there, and for how long, is theirs to settle.
 */
function unwilling(c: Combat, p: Pirate, order: Order): string | null {
  const who = labelOf(c, p), stays = `${who} ${goesOn(c, p)}`, defies = conscious(p) && order.kind !== 'free' ? defiance(c, p) : null;
  // Whoever stands up to the captain with others takes no order at all (#79). Whoever was promised rest will still go and rest.
  if (defies && !(excused(c, p) && order.kind === 'move' && order.ship !== 'enemy' && REFUGE.has(kindAt(c.player, order.space)!))) return `${who} takes no orders: ${defies}.`;
  // Nor do they go looking for a fight for a captain they have just told they are about to stop.
  if (order.kind === 'board' && c.revolt?.stage === 'warned' && c.revolt.members.includes(p.id)) return `${who} will not board: they want ${wants(c.revolt.demand)} first.`;
  if (!isBound(p)) return null;
  if (order.kind === 'free') return isHeld(p) ? null : `${who} is free already.`;
  if (!isHeld(p)) return `${who} is free and waits for the next harbour. Orders are for the crew.`;
  if (order.kind === 'board' || order.kind === 'retreat') return `${stays}: ${who} is held here, and only the crew board.`;
  if (order.kind === 'move' && order.ship === 'enemy') return `${stays}: ${who} is held here, and only the crew board.`;
  const space = order.kind === 'recall' ? postOf(p) : order.space, kind = kindAt(c.player, space), r = c.player.rooms[space], { refusing } = p.captivity!;
  if (!kind || !r) return null;
  if (BARRED[kind]) return `${stays}: ${BARRED[kind]}.`;
  if (refusing && !REFUGE.has(kind)) return `${who} will not go to ${spaceName(c.player, space)}: ${whyText(refusing)}.`;
  if (p.room !== space && grievance(p.captivity!.story) >= CAPTIVE.wary && (r.fire > AVOID.fire || r.water > AVOID.water)) return `${who} will not go to ${spaceName(c.player, space)}: ${whyText('danger')}.`;
  return null;
}
function free(c: Combat, p: Pirate): Told {
  const who = labelOf(c, p), result = freeAtSea(c, p.id);
  reconsider(c);
  return result.ok ? [true, `${who} is free and works no more. At the next harbour they go, or stay if they want to.`] : [false, `${result.reason}.`];
}
/** What sending somebody held to a place comes to: how much, how long, and who has to be there. */
function captiveWarnings(c: Combat, after: Combat, going: Set<string>, order: Order): string[] {
  if (order.kind !== 'move' && order.kind !== 'post' && order.kind !== 'recall') return [];
  return after.player.crew.filter(p => going.has(p.id) && isHeld(p)).flatMap(p => {
    const kind = kindAt(c.player, p.destination)!, who = labelOf(c, p), soon = warningOf(p);
    if (REFUGE.has(kind)) return [];
    return [...(isGun(kind) && !watched(c, p.destination) && !boundFor(after, p.destination).some(q => !isBound(q)) ? [`${who} is held and loads only while one of the crew is there`] : []),
      soon ? `${who} is held and will not go on much longer: ${whyText(soon)}` : `${who} is held: ${Math.round(paceOf(p) * 100)}% of a free hand’s work at most, and may refuse`];
  });
}

/** One order to one person: checked, then carried out. */
function give(c: Combat, id: string, order: Order): Outcome {
  const p = c.player.crew.find(q => q.id === id), told = (ok: boolean, note: string): Outcome => ({ id, name: p?.name ?? 'Unknown', ok, note });
  if (!p) return told(false, 'Not one of your crew.');
  const who = labelOf(c, p);
  if (c.result) return told(false, 'The battle is over.');
  const refused = unwilling(c, p, order);
  if (refused) return told(false, refused);
  if (order.kind === 'free') return isHeld(p) ? told(...free(c, p)) : told(false, `Nobody holds ${who}.`);
  if (!conscious(p)) return told(false, `${who} is down and cannot take orders.`);
  if (p.transit?.phase === 'crossing') return told(false, `${who} is crossing between the ships and lands in ${seconds(p.transit.remaining)}.`);
  switch (order.kind) {
    case 'move': return told(...walk(c, p, order.space, 'move', order.ship));
    case 'post': return told(...walk(c, p, order.space, 'post'));
    case 'recall': return told(...walk(c, p, postOf(p), 'recall'));
    case 'board': return told(...board(c, p, order.space));
    case 'retreat': return told(...retreat(c, p));
  }
}
/** A combat step cuts the log to this. Orders write to it too, and on a paused battle no step comes: left to grow, a save is refused. */
const LOG_LINES = 24;
/** Gives the order to each person in turn. Someone picked twice is asked once. */
export function applyOrder(c: Combat, ids: readonly string[], order: Order): Outcome[] {
  if (!c.player.hullClass) throw new Error('Not a fleet battle');
  const told = [...new Set(ids)].map(id => give(c, id, order));
  c.events = c.events.slice(-LOG_LINES);
  return told;
}

/** A copy that takes orders without the battle noticing. Orders write to people, the hook line and the log only. */
function rehearsal(c: Combat): Combat {
  const { hooks } = c.boarding;
  return {
    ...c, events: [...c.events], player: { ...c.player, crew: c.player.crew.map(p => ({ ...p })) },
    boarding: { ...c.boarding, hooks: { ...hooks, player: { ...hooks.player, queue: [...hooks.player.queue] } } },
  };
}
/** Whether anyone is left to work the captain's ship. */
const hands = (c: Combat) => c.player.crew.some(p => conscious(p) && !isBound(p) && !downTools(c, p) && p.shipId === 'player' && !p.transit);
/** What leaving this space unattended means, or nothing worth stopping for. */
function neglect(c: Combat, space: number): string[] {
  const r = c.player.rooms[space], name = spaceName(c.player, space), lines: string[] = [];
  if (isStation(c.player, space)) lines.push(`Leaves nobody at ${space === planOf(c.player).helm ? 'the helm' : name}`);
  if (boarders(c, space).length) lines.push(`Leaves ${name} to the boarders`);
  if (r.fire > 0) lines.push(`Leaves the fire in ${name} burning`);
  else if (r.breach > 0) lines.push(`Leaves the breach in ${name} open`);
  else if (r.water > DUTY.puddle && !hasSystem(c.player, 'pumps')) lines.push(`Leaves the water in ${name}`);
  return lines;
}
/** What an order to or from the oars comes to (#77): nobody left to steer what they make, or nothing left to move her. */
function rowingWarnings(c: Combat, after: Combat, going: Set<string>): string[] {
  const { banks, helm } = planOf(c.player), lines: string[] = [], bound = (of: Combat) => banks.filter(id => kindAt(c.player, id) === 'oars').flatMap(id => boundFor(of, id));
  if (bound(after).some(p => going.has(p.id)) && !boundFor(after, helm!).length) lines.push('Rowing moves nothing until somebody steers');
  if (bound(c).length && !bound(after).length && sailThrust(c, 'player') <= 0) lines.push('Leaves the ship with nothing to move her');
  return lines;
}
/** Several people will end up at the one wheel: who gets it. */
function crowdedHelm(c: Combat, going: Set<string>): string[] {
  const [first, ...rest] = helmsmen(c), helm = planOf(c.player).helm!;
  if (!rest.length || ![first, ...rest].some(p => going.has(p.id))) return [];
  const fighting = contested(c, helm), spare = fighting || rest.length > 1 ? others(rest.length) : labelOf(c, rest[0]);
  return [`${spaceName(c.player, helm)}: only ${fighting ? 'one can have the wheel after the fight' : `${labelOf(c, first)} will have the wheel`}, and ${spare} will be spare there`];
}
/** The same answers `applyOrder` would give now, and what the ship loses by it. Changes nothing. */
export function previewOrder(c: Combat, ids: readonly string[], order: Order): Preview {
  const after = rehearsal(c), people = applyOrder(after, ids, order), going = new Set(people.filter(p => p.ok).map(p => p.id));
  const emptied = planOf(c.player).spaces.map(s => s.id).filter(id => boundFor(c, id).length && !boundFor(after, id).length);
  // What the ship loses is no reason to think twice about this one.
  if (order.kind === 'free') return { people, emptied, warnings: [] };
  const warnings = emptied.flatMap(id => neglect(c, id));
  for (const { id } of planOf(c.player).spaces) {
    if (id === planOf(c.player).helm) { warnings.push(...crowdedHelm(after, going)); continue; }
    const there = boundFor(after, id), room = workersAt(c.player, id);
    if (there.length > room && there.some(p => going.has(p.id))) warnings.push(`${spaceName(c.player, id)}: ${room} can work here, ${there.length - room} will help or wait`);
  }
  warnings.push(...rowingWarnings(c, after, going), ...captiveWarnings(c, after, going, order));
  if (order.kind === 'board') {
    const problem = going.size ? boardingProblem(c, 'player') : null;
    if (problem) warnings.push(problem);
    if (hands(c) && !hands(after)) warnings.push('Leaves nobody to work the ship');
  }
  return { people, emptied, warnings };
}
