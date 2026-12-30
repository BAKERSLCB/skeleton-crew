import { BARRED, isBound, isHeld } from './captives';
import { postOf, type Combat, type Pirate, type Ship } from './combat';
import { enemyJobs, jobText, raidHands, raidParty } from './enemy-crew';
import { enemyHelm, inBoardingRange, rivalFlees } from './helm';
import { roomDistance, stand, walk, walkTo } from './movement';
import { comeToBlows, defends, foes, isRebel } from './revolt';
import { haulIn, leaveLine, stepParties, type Line } from './parties';
import { kindAt, planOf, spaceName, validLocation, type HullPlan } from './plans';
export type Faction = 'player' | 'enemy';
export type ShipId = Faction;
export type CommandMode = 'inspect' | 'move' | 'aim' | 'board' | 'retreat';
export interface Transit { originShip: ShipId; originRoom: number; destinationShip: ShipId; destinationRoom: number; phase: 'queued' | 'staging' | 'attachment' | 'crossing'; remaining: number; retreat: boolean;
  /** Fleet battles: their line parted on the way over, so they are going back to the ship they left. */
  turned?: true }
export interface Hook { active: string | null; cooldown: number; queue: string[];
  /** Fleet battles (#76): the rope between the ships while there is one, and why the last one was lost until another is ready. */
  line?: Line; lost?: 'cut' | 'range' }
export interface Capture { progress: number; captured: boolean }
export interface BoardingState { hooks: Record<Faction, Hook>; capture: Record<ShipId, Capture[]>; aiClock: number; aiEnabled: boolean; finalized: boolean }
export const BOARDING = { attach: 2, cross: 3, cooldown: 12, capture: 3, melee: 5, /** A Cutthroat's blows, times this, aboard an enemy ship only (#34). */ cutthroat: 2, aiInterval: 2, retreatHealth: 25, defenders: 2, bossDefenders: 3, defenderHealth: 100, defenderMorale: 75 } as const;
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
  if (c.helm) { leaveLine(c, p); return; }
  const hook = c.boarding.hooks[p.faction];
  if (hook.active === p.id) hook.active = null;
  hook.queue = hook.queue.filter(id => id !== p.id);
  p.transit = null;
}
/** An incapacitated pirate drops any order and lies in the room they had reached. */
export function fall(c: Combat, p: Pirate) { if (c.helm) haulIn(c, p); release(c, p); stand(p); }
export function cancelBoard(c: Combat, id: string): OrderResult {
  const p = find(c, id), result = validate(c, p); if (!result.ok || !p) return result;
  release(c, p); go(c, p, p.room); return yes;
}
export function moveCrewById(c: Combat, id: string, shipId: ShipId, room: number): OrderResult {
  const p = find(c, id), result = validate(c, p); if (!result.ok || !p) return result;
  if (p.shipId !== shipId || !validLocation(c[shipId], room) || !validLocation(c[shipId], p.room)) return no('Room unavailable');
  const barred = isHeld(p) && BARRED[kindAt(c[shipId], room)!]; if (barred) return no(`Not there: ${barred}`);
  release(c, p); go(c, p, room); return yes;
}
function queue(c: Combat, p: Pirate, room: number, retreat: boolean): OrderResult {
  // In a party a new target costs nobody their place, and never drops a hook already flying (#76).
  const again = !!c.helm && p.transit?.retreat === retreat;
  if (again) p.transit = { ...p.transit!, destinationRoom: room };
  else {
    release(c, p); go(c, p, p.room); delete p.job;
    p.transit = { originShip: p.shipId, originRoom: plan(c, p.shipId).rail, destinationShip: retreat ? p.faction : p.faction === 'player' ? 'enemy' : 'player', destinationRoom: room, phase: 'queued', remaining: 0, retreat };
    c.boarding.hooks[p.faction].queue.push(p.id);
  }
  c.events.push(`${p.name}: ${retreat ? 'retreat queued' : `boarding ${roomName(c, p.faction === 'player' ? 'enemy' : 'player', room)}`}${inBoardingRange(c) ? '' : ', once the ships are close enough'}.`);
  return yes;
}
const shortNames: Record<number, string> = { 1: 'Ward', 3: 'Pumps' };
const roomName = (c: Combat, ship: ShipId, room: number) => (c[ship].hullClass ? undefined : shortNames[room]) ?? spaceName(c[ship], room);
export function queueBoard(c: Combat, id: string, enemyRoom: number): OrderResult {
  const p = find(c, id), result = validate(c, p); if (!result.ok || !p) return result;
  if (!c[p.faction === 'player' ? 'enemy' : 'player'].rooms[enemyRoom] || p.shipId !== p.faction) return no('Room unavailable');
  if (isBound(p)) return no('Only the crew board');
  if (c.boarding.hooks[p.faction].cooldown > 0) return no('Hook cooling down');
  return queue(c, p, enemyRoom, false);
}
export function queueRetreat(c: Combat, id: string): OrderResult {
  const p = find(c, id), result = validate(c, p); if (!result.ok || !p) return result;
  if (p.shipId === p.faction) return no('Already home');
  // On a fleet hull they come back over the rail and walk to their post.
  return queue(c, p, c[p.faction].hullClass ? postOf(p) : 4, true);
}
/** The gun nearest the rail, then the wheel. */
function raidTargets(c: Combat): [number, number] {
  const { stations, rail, helm } = plan(c, 'player'), guns = [...stations.cannons];
  guns.sort((a, b) => roomDistance(a, rail, plan(c, 'player')) - roomDistance(b, rail, plan(c, 'player')) || a - b);
  return [guns[0], helm!];
}
/** The enemy's 2 s decision: a job for everyone at home (#47), then retreats, then whether to send a boarder. */
function ai(c: Combat) {
  const fleeing = rivalFlees(c);
  // Rather than wait at the rail for a hook that cannot be thrown, a raider goes back to work.
  if (c.helm && (fleeing || !inBoardingRange(c) || c.boarding.hooks.enemy.cooldown > 0)) {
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
  // She comes in close for a raid only with somebody to send, or already on their way to the rail.
  if (c.helm) enemyHelm(c, !invaded && jobs.size > 1 && !c.enemy.crew.some(p => p.shipId === 'player') && (raidHands(c, jobs).size > 0 || c.enemy.crew.some(p => p.transit)));
  if (fleeing || !inBoardingRange(c)) return;
  // The final defender never leaves the ship.
  if (invaded || jobs.size < 2 || c.boarding.hooks.enemy.cooldown > 0 || c.enemy.crew.some(p => p.shipId === 'player' || p.transit)) return;
  if (c.helm) {
    const [first, second] = raidTargets(c);
    raidParty(c, jobs).forEach((p, i) => queueBoard(c, p.id, i % 2 ? second : first));
    return;
  }
  // The next raider is always the first pirate at home: while a fire or a repair keeps them busy the raid waits,
  // rather than sending a fresh pirate and emptying another post.
  const raider = c.enemy.crew.find(p => jobs.has(p))!, { kind } = jobs.get(raider)!;
  if (kind === 'post' || kind === 'rest') queueBoard(c, raider.id, occupants(c, 'player', 0).some(q => q.faction === 'enemy') ? 1 : 0);
}
/** Movement/crossings only; combat owns the subsequent melee/work/capture/system passes. */
export function stepBoarding(c: Combat, dt: number) {
  if (c.paused || c.result || dt <= 0) return;
  if (c.helm) stepParties(c, dt); else stepHooks(c, dt);
  if (c.boarding.aiEnabled) { c.boarding.aiClock += dt; if (c.boarding.aiClock + 1e-8 >= BOARDING.aiInterval) { c.boarding.aiClock -= BOARDING.aiInterval; ai(c); } }
}
/** The voyage's hook: one pirate at a time, then a cooldown. */
function stepHooks(c: Combat, dt: number) {
  for (const faction of ['player', 'enemy'] as const) {
    const hook = c.boarding.hooks[faction]; hook.cooldown = Math.max(0, hook.cooldown - dt);
    if (hook.cooldown < 1e-8) hook.cooldown = 0;
    // Take the next request only on a tick that starts with a free slot.
    if (!hook.active) {
      hook.queue = hook.queue.filter(id => { const p = find(c, id); return !!p?.transit && conscious(p); });
      const id = hook.queue.find(id => find(c, id)!.transit!.retreat) ?? (hook.cooldown === 0 ? hook.queue[0] : undefined);
      if (id) { const p = find(c, id)!; hook.queue = hook.queue.filter(q => q !== id); hook.active = id; p.transit!.phase = 'staging'; go(c, p, plan(c, p.shipId).rail); }
    }
  }
  for (const p of allCrew(c)) {
    const t = p.transit;
    if (!conscious(p)) { if (t?.phase !== 'crossing') fall(c, p); continue; }
    if (t?.phase === 'crossing') {
      t.remaining = Math.max(0, t.remaining - dt);
      if (t.remaining < 1e-8) {
        p.shipId = t.destinationShip; p.room = t.destinationRoom; stand(p);
        if (!t.retreat) c.boarding.hooks[p.faction].cooldown = BOARDING.cooldown;
        c.events.push(`${p.name} arrived at ${p.shipId} ${roomName(c, p.shipId, p.room)}.`); release(c, p);
      }
      continue;
    }
    if (p.travel > 0) { walk(c[p.shipId].rooms, p, dt, plan(c, p.shipId)); continue; }
    if (t && !t.retreat && p.faction === 'enemy' && !occupants(c, 'enemy').some(q => q !== p && q.faction === 'enemy' && conscious(q) && !q.transit)) { release(c, p); stand(p); continue; }
    if (t?.phase === 'staging') {
      t.phase = t.retreat ? 'crossing' : 'attachment'; t.remaining = t.retreat ? BOARDING.cross : BOARDING.attach;
      c.events.push(`${p.name}: ${t.retreat ? 'return crossing' : `hook attaching to ${roomName(c, t.destinationShip, t.destinationRoom)} (2s)`}.`);
    } else if (t?.phase === 'attachment') {
      t.remaining = Math.max(0, t.remaining - dt);
      if (t.remaining < 1e-8) { t.phase = 'crossing'; t.remaining = BOARDING.cross; }
    }
  }
}
/** Somebody held, or freed and not one of the crew, carries no arms: they are in nobody's fight and hold no room (#78). */
export function engaged(c: Combat, p: Pirate) { return (!isBound(p) || !!c.revolt) && occupants(c, p.shipId, p.room).some(q => conscious(q) && foes(c, p, q)); }
export function melee(c: Combat, dt: number) {
  if (c.paused || c.result || dt <= 0) return;
  const damage = new Map<Pirate, number>(), blows: { by: Pirate; on: Pirate; amount: number }[] = [];
  for (const p of allCrew(c)) {
    if (!conscious(p) || !stationary(p) || (isBound(p) && !c.revolt)) continue;
    const target = occupants(c, p.shipId, p.room).filter(q => conscious(q) && foes(c, p, q)).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)[0];
    if (!target) continue;
    const amount = BOARDING.melee * (p.morale < 35 ? .6 : 1) * (p.faction === 'player' && p.shipId === 'enemy' ? (c.modifiers.boarderMelee ?? 1) * (p.trait === 'Cutthroat' ? BOARDING.cutthroat : 1) : 1) * dt;
    if (target.faction === p.faction) blows.push({ by: p, on: target, amount }); else damage.set(target, (damage.get(target) ?? 0) + amount);
  }
  if (blows.length) comeToBlows(c, blows);
  for (const [p, value] of damage) {
    p.health = Math.max(0, p.health - value);
    if (p.health === 0) fall(c, p);
  }
}
export function updateCapture(c: Combat, dt: number) {
  if (c.paused || c.result || dt <= 0) return;
  for (const ship of ['player', 'enemy'] as const) c.boarding.capture[ship].forEach((capture, room) => {
    const crew = occupants(c, ship, room).filter(conscious);
    const invaders = crew.filter(p => p.faction !== ship || isRebel(c, p));
    if (!invaders.length) { capture.progress = 0; capture.captured = false; }
    else if (crew.some(p => p.faction === ship && defends(c, p, invaders.some(q => q.faction !== ship))) || !invaders.some(stationary)) { capture.progress = 0; }
    else { capture.progress = Math.min(BOARDING.capture, capture.progress + dt); if (capture.progress + 1e-8 >= BOARDING.capture) capture.captured = true; }
  });
}
export function finalizeBoarding(c: Combat): string | null {
  if (c.result !== 'win' || c.boarding.finalized) return null;
  for (const p of allCrew(c)) { p.transit = null; p.shipId = p.faction; p.room = c[p.faction].hullClass ? postOf(p) : 4; stand(p); delete p.objective; }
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
