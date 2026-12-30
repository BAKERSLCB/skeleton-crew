import { postOf, type Combat, type Pirate, type Ship } from './combat';
import { enemyJobs, jobText } from './enemy-crew';
import { inBoardingRange } from './helm';
import { roomDistance, stand, walk, walkTo } from './movement';
import { planOf, spaceName, validLocation, type HullPlan } from './plans';
import { captain, nextRaider, rivalHelm } from './rival';
export type Faction = 'player' | 'enemy';
export type ShipId = Faction;
export type CommandMode = 'inspect' | 'move' | 'aim' | 'board' | 'retreat';
export interface Transit { originShip: ShipId; originRoom: number; destinationShip: ShipId; destinationRoom: number; phase: 'queued' | 'staging' | 'attachment' | 'crossing'; remaining: number; retreat: boolean;
  /** Fleet battles: their line parted on the way over, so they are going back to the ship they left. */
  turned?: true }
export interface Hook { active: string | null; cooldown: number; queue: string[] }
export interface Capture { progress: number; captured: boolean }
export interface BoardingState { hooks: Record<Faction, Hook>; capture: Record<ShipId, Capture[]>; aiClock: number; aiEnabled: boolean; finalized: boolean }
export const BOARDING = { attach: 2, cross: 3, cooldown: 12, capture: 3, melee: 5, aiInterval: 2, retreatHealth: 25, defenders: 2, bossDefenders: 3, defenderHealth: 100, defenderMorale: 75 } as const;
export type OrderResult = { ok: true } | { ok: false; reason: string };
const yes: OrderResult = { ok: true };
const no = (reason: string): OrderResult => ({ ok: false, reason });
export const allCrew = (c: Combat) => [...c.player.crew, ...c.enemy.crew];
export const occupants = (c: Combat, shipId: ShipId, room?: number) => allCrew(c).filter(p => p.shipId === shipId && p.transit?.phase !== 'crossing' && (room === undefined || p.room === room));
export const conscious = (p: Pirate) => p.health > 0;
export const stationary = (p: Pirate) => p.travel === 0 && p.transit?.phase !== 'crossing';
export function createBoarding(playerRooms = 6, enemyRooms = 6): BoardingState {
  const hook = (): Hook => ({ active: null, cooldown: 0, queue: [] });
  const rooms = (length: number) => Array.from({ length }, () => ({ progress: 0, captured: false }));
  return { hooks: { player: hook(), enemy: hook() }, capture: { player: rooms(playerRooms), enemy: rooms(enemyRooms) }, aiClock: 0, aiEnabled: true, finalized: false };
}
const plan = (c: Combat, ship: ShipId): HullPlan => planOf(c[ship]);
/** Every walking order aboard either ship, along that ship's own decks. */
const go = (c: Combat, p: Pirate, room: number) => walkTo(c[p.shipId].rooms, p, room, plan(c, p.shipId));
function find(c: Combat, id: string) { return allCrew(c).find(p => p.id === id); }
function validate(c: Combat, p?: Pirate): OrderResult {
  if (c.result) return no('Battle finished');
  if (!p) return no('Unknown crew');
  if (!conscious(p)) return no('Crew incapacitated');
  if (p.transit?.phase === 'crossing') return no('Already crossing');
  return yes;
}
function release(c: Combat, p: Pirate) {
  const hook = c.boarding.hooks[p.faction];
  if (hook.active === p.id) hook.active = null;
  hook.queue = hook.queue.filter(id => id !== p.id);
  p.transit = null;
}
/**
 * Their line parts (#73). A hook lets go and its owner waits at the rail for another go; someone on the rope turns
 * back. A line that was cut must be made ready again before the next boarding, and a ship that cuts her own hook has
 * called that boarder off: they go back to their post.
 */
export function loseLine(c: Combat, p: Pirate, cutBy?: ShipId) {
  const t = p.transit!, hook = c.boarding.hooks[p.faction];
  if (cutBy && !t.retreat) hook.cooldown = BOARDING.cooldown;
  if (t.phase === 'crossing') {
    p.transit = { originShip: t.destinationShip, originRoom: plan(c, t.destinationShip).rail, destinationShip: p.shipId, destinationRoom: t.retreat ? plan(c, p.shipId).rail : postOf(p),
      phase: 'crossing', remaining: BOARDING.cross - t.remaining, retreat: !t.retreat, turned: true };
    c.events.push(`${p.name} loses the line and turns back.`);
  } else if (cutBy === p.faction) {
    release(c, p); go(c, p, postOf(p));
    c.events.push(`${p.name} lets the hook go and heads back to their post.`);
  } else {
    t.phase = 'queued'; t.remaining = 0; hook.active = null; hook.queue.unshift(p.id);
    c.events.push(`${p.name}'s hook lets go.`);
  }
}
/** An incapacitated pirate drops any order and lies in the room they had reached. */
export function fall(c: Combat, p: Pirate) { release(c, p); stand(p); }
export function cancelBoard(c: Combat, id: string): OrderResult {
  const p = find(c, id), result = validate(c, p); if (!result.ok || !p) return result;
  release(c, p); go(c, p, p.room); return yes;
}
export function moveCrewById(c: Combat, id: string, shipId: ShipId, room: number): OrderResult {
  const p = find(c, id), result = validate(c, p); if (!result.ok || !p) return result;
  if (p.shipId !== shipId || !validLocation(c[shipId], room) || !validLocation(c[shipId], p.room)) return no('Room unavailable');
  release(c, p); go(c, p, room); return yes;
}
function queue(c: Combat, p: Pirate, room: number, retreat: boolean): OrderResult {
  release(c, p); go(c, p, p.room); delete p.job;
  p.transit = { originShip: p.shipId, originRoom: plan(c, p.shipId).rail, destinationShip: retreat ? p.faction : p.faction === 'player' ? 'enemy' : 'player', destinationRoom: room, phase: 'queued', remaining: 0, retreat };
  c.boarding.hooks[p.faction].queue.push(p.id);
  c.events.push(`${p.name}: ${retreat ? 'retreat queued' : `boarding ${roomName(c, p.faction === 'player' ? 'enemy' : 'player', room)}`}${inBoardingRange(c) ? '' : ', once the ships are close enough'}.`);
  return yes;
}
const shortNames: Record<number, string> = { 1: 'Ward', 3: 'Pumps' };
const roomName = (c: Combat, ship: ShipId, room: number) => (c[ship].hullClass ? undefined : shortNames[room]) ?? spaceName(c[ship], room);
export function queueBoard(c: Combat, id: string, enemyRoom: number): OrderResult {
  const p = find(c, id), result = validate(c, p); if (!result.ok || !p) return result;
  if (!c[p.faction === 'player' ? 'enemy' : 'player'].rooms[enemyRoom] || p.shipId !== p.faction) return no('Room unavailable');
  if (c.boarding.hooks[p.faction].cooldown > 0) return no('Hook cooling down');
  return queue(c, p, enemyRoom, false);
}
export function queueRetreat(c: Combat, id: string): OrderResult {
  const p = find(c, id), result = validate(c, p); if (!result.ok || !p) return result;
  if (p.shipId === p.faction) return no('Already home');
  // On a fleet hull they come back over the rail and walk to their post.
  return queue(c, p, c[p.faction].hullClass ? postOf(p) : 4, true);
}
/**
 * Where a fleet raider makes for: the nearest gun to the rail with somebody at it, and the next one over goes to help
 * there until it is taken. Then the wheel, then any gun.
 */
function raidTarget(c: Combat): number {
  const { stations, rail, helm } = plan(c, 'player'), guns = [...stations.cannons];
  guns.sort((a, b) => roomDistance(a, rail, plan(c, 'player')) - roomDistance(b, rail, plan(c, 'player')) || a - b);
  const manned = guns.filter(room => occupants(c, 'player', room).some(p => p.faction === 'player' && conscious(p)));
  return [...manned, helm!, ...guns].find(room => !c.boarding.capture.player[room].captured) ?? helm!;
}
/** The enemy's 2 s decision: a job for everyone at home (#47), then retreats, then whether to send a boarder. */
function ai(c: Combat) {
  // A fleet captain settles her plan first (#80): everyone's work follows from it.
  if (c.rival) captain(c);
  const fleeing = c.rival?.tactic === 'run';
  // Rather than wait at the rail for a hook that cannot be thrown, a raider goes back to work.
  if (c.rival && (c.rival.tactic !== 'board' || !inBoardingRange(c) || c.boarding.hooks.enemy.cooldown > 0)) {
    for (const p of c.enemy.crew) if (p.shipId === 'enemy' && p.transit && !p.transit.retreat) cancelBoard(c, p.id);
  }
  const jobs = enemyJobs(c);
  for (const [p, job] of jobs) {
    if (p.transit || p.destination !== job.room) {
      // Said once, as they set off from where they were standing.
      if (job.kind !== 'post' && !p.travel && p.room !== job.room) c.events.push(`Enemy ${p.name} leaves ${roomName(c, 'enemy', p.room)}: ${jobText(job, id => spaceName(c.enemy, id))}.`);
      moveCrewById(c, p.id, 'enemy', job.room);
    }
    p.job = job;
  }
  for (const p of c.enemy.crew) if (p.shipId === 'player' && conscious(p) && (fleeing || p.health < BOARDING.retreatHealth) && !p.transit) queueRetreat(c, p.id);
  const invaded = occupants(c, 'enemy').some(p => p.faction === 'player' && conscious(p));
  if (c.rival) {
    rivalHelm(c);
    const raider = nextRaider(c);
    if (raider) queueBoard(c, raider.id, raidTarget(c));
    return;
  }
  // The final defender never leaves the ship. The next raider is always the first pirate at home: while a fire
  // or a repair keeps them busy the raid waits, rather than sending a fresh pirate and emptying another post.
  if (invaded || jobs.size < 2 || c.boarding.hooks.enemy.cooldown > 0 || c.enemy.crew.some(p => p.shipId === 'player' || p.transit)) return;
  const raider = c.enemy.crew.find(p => jobs.has(p))!, { kind } = jobs.get(raider)!;
  if (kind === 'post' || kind === 'rest') queueBoard(c, raider.id, occupants(c, 'player', 0).some(q => q.faction === 'enemy') ? 1 : 0);
}
/** Movement/crossings only; combat owns the subsequent melee/work/capture/system passes. */
export function stepBoarding(c: Combat, dt: number) {
  if (c.paused || c.result || dt <= 0) return;
  for (const faction of ['player', 'enemy'] as const) {
    const hook = c.boarding.hooks[faction]; hook.cooldown = Math.max(0, hook.cooldown - dt);
    if (hook.cooldown < 1e-8) hook.cooldown = 0;
    // Out of range a boarder is only waiting, so anyone who wants to come home goes ahead of them (#73).
    const waiting = hook.active && !inBoardingRange(c) ? find(c, hook.active) : undefined;
    if (waiting?.transit?.phase === 'staging' && !waiting.transit.retreat && hook.queue.some(id => find(c, id)?.transit?.retreat)) {
      waiting.transit.phase = 'queued'; hook.active = null; hook.queue.unshift(waiting.id);
    }
    // Take the next request only on a tick that starts with a free slot.
    if (!hook.active) {
      hook.queue = hook.queue.filter(id => { const p = find(c, id); return !!p?.transit && conscious(p); });
      const id = hook.queue.find(id => find(c, id)!.transit!.retreat) ?? (hook.cooldown === 0 ? hook.queue[0] : undefined);
      if (id) { const p = find(c, id)!; hook.queue = hook.queue.filter(q => q !== id); hook.active = id; p.transit!.phase = 'staging'; go(c, p, plan(c, p.shipId).rail); }
    }
  }
  for (const p of allCrew(c)) {
    if (!inBoardingRange(c) && p.transit && !p.transit.turned && (p.transit.phase === 'attachment' || p.transit.phase === 'crossing')) loseLine(c, p);
    const t = p.transit;
    if (!conscious(p)) { if (t?.phase !== 'crossing') fall(c, p); continue; }
    if (t?.phase === 'crossing') {
      t.remaining = Math.max(0, t.remaining - dt);
      if (t.remaining < 1e-8) {
        const fleet = plan(c, t.destinationShip).vessel, landing = plan(c, t.destinationShip).rail;
        p.shipId = t.destinationShip; p.room = fleet ? landing : t.destinationRoom; stand(p);
        if (!t.retreat && !t.turned) c.boarding.hooks[p.faction].cooldown = BOARDING.cooldown;
        c.events.push(`${p.name} arrived at ${p.shipId} ${roomName(c, p.shipId, p.room)}.`); release(c, p);
        if (fleet) go(c, p, t.destinationRoom);
        // They were on their way home, so they still want to go.
        if (t.turned && !t.retreat) queue(c, p, postOf(p), true);
      }
      continue;
    }
    if (p.travel > 0) { walk(c[p.shipId].rooms, p, dt, plan(c, p.shipId)); continue; }
    if (t && !t.retreat && p.faction === 'enemy' && !occupants(c, 'enemy').some(q => q !== p && q.faction === 'enemy' && conscious(q) && !q.transit)) { release(c, p); stand(p); continue; }
    if (t?.phase === 'staging') {
      // At the rail, waiting for the ships to come close enough.
      if (!inBoardingRange(c)) continue;
      t.phase = t.retreat ? 'crossing' : 'attachment'; t.remaining = t.retreat ? BOARDING.cross : BOARDING.attach;
      c.events.push(`${p.name}: ${t.retreat ? 'return crossing' : `hook attaching to ${roomName(c, t.destinationShip, t.destinationRoom)} (2s)`}.`);
    } else if (t?.phase === 'attachment') {
      t.remaining = Math.max(0, t.remaining - dt);
      if (t.remaining < 1e-8) { t.phase = 'crossing'; t.remaining = BOARDING.cross; }
    }
  }
  if (c.boarding.aiEnabled) { c.boarding.aiClock += dt; if (c.boarding.aiClock + 1e-8 >= BOARDING.aiInterval) { c.boarding.aiClock -= BOARDING.aiInterval; ai(c); } }
}
export function engaged(c: Combat, p: Pirate) { return occupants(c, p.shipId, p.room).some(q => conscious(q) && q.faction !== p.faction); }
export function melee(c: Combat, dt: number) {
  if (c.paused || c.result || dt <= 0) return;
  const damage = new Map<Pirate, number>();
  for (const p of allCrew(c)) {
    if (!conscious(p) || !stationary(p)) continue;
    const target = occupants(c, p.shipId, p.room).filter(q => conscious(q) && q.faction !== p.faction).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)[0];
    if (target) damage.set(target, (damage.get(target) ?? 0) + BOARDING.melee * (p.morale < 35 ? .6 : 1) * dt);
  }
  for (const [p, value] of damage) {
    p.health = Math.max(0, p.health - value);
    if (p.health === 0) fall(c, p);
  }
}
export function updateCapture(c: Combat, dt: number) {
  if (c.paused || c.result || dt <= 0) return;
  for (const ship of ['player', 'enemy'] as const) c.boarding.capture[ship].forEach((capture, room) => {
    const crew = occupants(c, ship, room).filter(conscious);
    const invaders = crew.filter(p => p.faction !== ship);
    if (!invaders.length) { capture.progress = 0; capture.captured = false; }
    else if (crew.some(p => p.faction === ship) || !invaders.some(stationary)) { capture.progress = 0; }
    else { capture.progress = Math.min(BOARDING.capture, capture.progress + dt); if (capture.progress + 1e-8 >= BOARDING.capture) capture.captured = true; }
  });
}
export function finalizeBoarding(c: Combat): string | null {
  if (c.result !== 'win' || c.boarding.finalized) return null;
  for (const p of allCrew(c)) { p.transit = null; p.shipId = p.faction; p.room = c[p.faction].hullClass ? postOf(p) : 4; stand(p); }
  const enabled = c.boarding.aiEnabled; c.boarding = createBoarding(c.player.rooms.length, c.enemy.rooms.length); c.boarding.aiEnabled = enabled; c.boarding.finalized = true;
  const summary = c.player.hullClass ? 'Victory: everyone away is back aboard.' : 'Victory rescue: all owned pirates returned to player Cargo hold.';
  c.events.push(summary); return summary;
}
export function shipId(c: Combat, ship: Ship): ShipId { return ship === c.player ? 'player' : 'enemy'; }
/** Optional room-router seam for A: a running tap only pauses, and board never aims. */
export function commandRoom(c: Combat, crewId: string | null, mode: CommandMode, ship: ShipId, room: number): OrderResult {
  if (c.result) return no('Battle finished');
  if (!c.paused) { c.paused = true; return yes; }
  if (!validLocation(c[ship], room) || (!c[ship].rooms[room] && (mode === 'aim' || mode === 'board'))) return no('Room unavailable');
  if (mode === 'inspect') return yes;
  if (mode === 'aim') { if (ship !== 'enemy') return no('Choose an enemy room'); c.target = room; return yes; }
  if (!crewId) return no('Select crew');
  const p = c.player.crew.find(p => p.id === crewId);
  if (!p) return no('Select owned crew');
  if (mode === 'board') return ship === 'enemy' ? queueBoard(c, crewId, room) : no('Choose an enemy room');
  if (mode === 'retreat') return queueRetreat(c, crewId);
  return moveCrewById(c, crewId, ship, room);
}
