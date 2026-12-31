/**
 * A fleet battle saved where it stands (#85): both ships, everyone on their way somewhere, each gun's charge and
 * aim, shots in the air and the position of the random sequence. Version 2 adds the gap and both helms (#73), version 3
 * torn canvas, ammunition, deck mounts, harpoon lines, oars, tired rowers (#74, #75, #77) and each side's line and party (#76), version 4 whoever is held aboard (#78), version 5 a revolt (#79).
 * A battle of versions 2 to 4 is brought up to date as it is read. It lives under its own key and never touches a voyage.
 * The voyage still restarts a battle from its opening (#21, #49).
 *
 * The Black Fin's plan (#80) is an optional `rival` in any version. A battle saved without one still loads and she
 * makes a plan from where things stand; a reader that knows nothing of it skips it. It may say how the battle was asked to open.
 *
 * A checkpoint is untrusted text. Everything is checked against the hull's own plan before a battle is built.
 */
import { AMMO } from './ammo';
import { BOARDING, type BoardingState, type Capture, type Hook, type ShipId, type Transit } from './boarding';
import { CANVAS } from './canvas';
import { BARRED, isBound, readCaptivity } from './captives';
import { CARGO, chestRoom, type CargoRaid } from './cargo-raid';
import { legalPower, seeded, SYSTEMS, type Combat, type CombatModifiers, type Pirate, type Room, type Ship } from './combat';
import { packLedger, readLedger, type SavedLedger } from './battle-ledger';
import { beginCues } from './cues';
import type { Gun, Shot } from './gunnery';
import { HARPOON, type Harpoon } from './harpoon';
import { BOARD_RANGE, ESCAPE_GAP, flightOver, FULL_SPEED, HELM_ORDERS, joined, MIN_GAP, type HelmState } from './helm';
import { STEP_SECONDS } from './movement';
import { OARS } from './oars';
import { lineInUse, PARTY, riders, thrower, turnsBack, type Line } from './parties';
import { fittedPlan, hasSystem, HULL_PLANS, isHullId, isLoadout, isOarFit, planDistance, planOf, type HullPlan, type Loadout, type OarFit } from './plans';
import { agrees, readMinds, readRevolt } from './revolt';
import { openPlan, TACTICS, type Opening, type RivalState } from './rival';
import { PLAYTEST_CAPACITY } from './roster';

export const BATTLE_KEY = 'skeleton-crew.fleet-battle';
export const BATTLE_VERSION = 5;
export const BATTLE_LIMIT = 200_000;
/** Units a second with full sails and full benches on both ships, and a little for rounding. */
const TOP = 2 * FULL_SPEED * (1 + OARS.full) + 1e-6;
/** The longest a harpoon flies, and the widest gap it can bite across: both ships may run until the step in which it lands. */
const FLIGHT = flightOver(HARPOON.range), TICK = .1, REACH = HARPOON.range + TOP * TICK * Math.ceil(FLIGHT / TICK - 1e-6);
type Saved = Omit<Combat, 'rng' | 'ledger'> & { version: number; rng: number; ledger?: SavedLedger };

export function snapshotBattle(c: Combat): string | null {
  const at = c.rng.state?.();
  if (!c.player.hullClass || !c.enemy.hullClass || c.result || at === undefined) return null;
  const { rng: _, ledger, ...rest } = c;
  return JSON.stringify({ ...rest, ...(ledger ? { ledger: packLedger(ledger) } : {}), paused: true, effects: [], events: c.events.slice(-24), version: BATTLE_VERSION, rng: at } satisfies Saved);
}

class Bad extends Error {}
function need(ok: unknown, why: string): asserts ok { if (!ok) throw new Bad(why); }
type Raw = Record<string, unknown>;
const object = (v: unknown, why: string): Raw => { need(v && typeof v === 'object' && !Array.isArray(v), why); return v as Raw; };
const list = (v: unknown, max: number, why: string): unknown[] => { need(Array.isArray(v) && v.length <= max, why); return v; };
const num = (v: unknown, min: number, max: number, why: string): number => { need(typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max, why); return v; };
const int = (v: unknown, min: number, max: number, why: string): number => { need(Number.isInteger(v), why); return num(v, min, max, why); };
const text = (v: unknown, max: number, why: string): string => { need(typeof v === 'string' && v.length > 0 && v.length <= max, why); return v; };
const one = <T extends string>(v: unknown, from: readonly T[], why: string): T => { need(from.includes(v as T), why); return v as T; };
const SIDES = ['player', 'enemy'] as const;
const space = (plan: HullPlan, v: unknown, why: string) => int(v, 0, plan.spaces.length - 1, why);

function readRoom(v: unknown): Room {
  const r = object(v, 'bad room');
  return { health: num(r.health, 0, 100, 'bad room'), fire: num(r.fire, 0, 1, 'bad room'), water: num(r.water, 0, 1, 'bad room'), breach: num(r.breach, 0, 1, 'bad room') };
}
function readTransit(v: unknown, faction: ShipId, shipId: ShipId, plans: Record<ShipId, HullPlan>): Transit | null {
  if (v === null) return null;
  const t = object(v, 'bad crossing'), retreat = t.retreat === true;
  const originShip = one(t.originShip, SIDES, 'bad crossing'), destinationShip = one(t.destinationShip, SIDES, 'bad crossing');
  need(originShip !== destinationShip && (destinationShip === faction) === retreat, 'bad crossing');
  // Until they land they belong to the ship they left. One who has turned back is headed for it.
  const turned = t.turned === true;
  need(shipId === (turned ? destinationShip : originShip) && (!turned || t.phase === 'crossing'), 'bad crossing');
  return {
    originShip, destinationShip, retreat, phase: one(t.phase, ['queued', 'staging', 'attachment', 'crossing'] as const, 'bad crossing'),
    originRoom: space(plans[originShip], t.originRoom, 'bad crossing'), destinationRoom: space(plans[destinationShip], t.destinationRoom, 'bad crossing'),
    remaining: num(t.remaining, 0, Math.max(BOARDING.attach, BOARDING.cross), 'bad crossing'), ...(turned ? { turned } : {}),
  };
}
function readRoute(plan: HullPlan, from: number, v: unknown): number[] {
  const route = list(v, plan.spaces.length, 'bad route').map(id => space(plan, id, 'bad route'));
  route.forEach((id, i) => need(planDistance(plan, i ? route[i - 1] : from, id) === 1, 'bad route'));
  return route;
}
function readPirate(v: unknown, faction: ShipId, plans: Record<ShipId, HullPlan>): Pirate {
  const p = object(v, 'bad pirate'), shipId = one(p.shipId, SIDES, 'bad pirate'), plan = plans[shipId];
  const room = space(plan, p.room, 'bad pirate'), destination = space(plan, p.destination, 'bad pirate');
  const pirate: Pirate = {
    id: text(p.id, 64, 'bad pirate'), name: text(p.name, 24, 'bad pirate'), faction: one(p.faction, SIDES, 'bad pirate'), shipId,
    trait: one(p.trait, ['Gunner', 'Mender', 'Witch-touched', 'None'] as const, 'bad pirate'), transit: readTransit(p.transit, faction, shipId, plans),
    room, destination, travel: num(p.travel, 0, 60, 'bad pirate'), morale: num(p.morale, 0, 100, 'bad pirate'), health: num(p.health, 0, 100, 'bad pirate'),
    post: space(plans[faction], p.post, 'bad pirate'),
  };
  need(pirate.faction === faction && /^[\w:.-]+$/.test(pirate.id) && pirate.id.startsWith('enemy-') === (faction === 'enemy'), 'bad pirate');
  if (p.route !== undefined) {
    pirate.route = readRoute(plan, room, p.route);
    need(pirate.route.length === 0 ? room === destination : pirate.route.at(-1) === destination, 'bad route');
  }
  if (p.backtrack !== undefined) pirate.backtrack = readRoute(plan, room, p.backtrack);
  // The time left must fit the steps left, or a loaded pirate would cross the ship in a tick.
  const steps = pirate.route?.length ?? 0, back = pirate.backtrack ? 1 : 0, spare = 1e-6;
  need(pirate.travel === 0 ? room === destination && !steps && !back : steps + back > 0
    && pirate.travel >= STEP_SECONDS * (steps + back - 1) - spare && pirate.travel <= STEP_SECONDS * (steps + back) + spare, 'bad route');
  const t = pirate.transit;
  if (t) {
    const { rail } = plan;
    need(t.phase === 'attachment' || t.phase === 'crossing' || t.remaining === 0, 'bad crossing');
    need(pirate.health > 0 && t.originRoom === plans[t.originShip].rail, 'bad crossing');
    if (t.phase === 'staging') need(destination === rail, 'bad crossing');
    if (t.phase === 'attachment' || t.phase === 'crossing') need(room === rail && pirate.travel === 0, 'bad crossing');
  }
  if (p.objective !== undefined) {
    // Only a boarder kept standing at the landing rail has somewhere to go on to.
    pirate.objective = space(plan, p.objective, 'bad objective');
    need(!t && pirate.health > 0 && shipId !== faction && room === plan.rail && pirate.travel === 0 && pirate.objective !== room, 'bad objective');
  }
  if (p.job !== undefined) {
    const job = object(p.job, 'bad job');
    pirate.job = { kind: one(job.kind, ['repel', 'fire', 'breach', 'repair', 'post', 'rest'] as const, 'bad job'), room: space(plans.enemy, job.room, 'bad job') };
  }
  if (p.fatigue !== undefined) pirate.fatigue = num(p.fatigue, 0, 1, 'bad pirate');
  if (p.captivity !== undefined) {
    const captivity = readCaptivity(p.captivity);
    need(captivity && faction === 'player', 'bad captive');
    pirate.captivity = captivity;
    // Nobody held is away boarding, or given a post they are never let into.
    if (isBound(pirate)) need(!t && shipId === 'player' && !BARRED[plan.spaces[pirate.post!].kind], 'bad captive');
  }
  return pirate;
}
function readHarpoon(plan: HullPlan, v: unknown): Harpoon {
  const h = object(v, 'bad harpoon'), maybe = (n: unknown, max: number) => n === null ? null : num(n, 0, max, 'bad harpoon');
  const shot = h.shot === null ? null : object(h.shot, 'bad harpoon'), flight = shot && num(shot.flight, .01, FLIGHT + 1e-6, 'bad harpoon');
  const harpoon: Harpoon = {
    space: space(plan, h.space, 'bad harpoon'), charge: num(h.charge, 0, 1, 'bad harpoon'),
    shot: shot && { left: num(shot.left, 0, flight!, 'bad harpoon'), flight: flight! }, line: maybe(h.line, HARPOON.hold), cut: maybe(h.cut, HARPOON.cut),
  };
  // One iron: loading aboard, in the air or fast in the other ship. Only a line can be cut.
  need((!harpoon.shot || harpoon.line === null) && (harpoon.charge === 0 || (!harpoon.shot && harpoon.line === null)) && (harpoon.cut === null || harpoon.line !== null), 'bad harpoon');
  return harpoon;
}
function readShip(v: unknown, side: ShipId, plans: Record<ShipId, HullPlan>): Ship {
  const s = object(v, 'bad ship'), plan = plans[side], maxHull = num(s.maxHull, 1, 1000, 'bad hull');
  need(isHullId(s.hullClass) && legalPower(s.power), 'bad ship');
  const power = Object.fromEntries(SYSTEMS.map(k => [k, (s.power as Record<string, number>)[k]])) as Ship['power'];
  const ship: Ship = {
    expanded: true, hullClass: s.hullClass, ...(s.mounts === undefined ? {} : { mounts: { ...s.mounts as Loadout } }), ...(s.oars === undefined ? {} : { oars: { ...s.oars as OarFit } }), hull: num(s.hull, Number.MIN_VALUE, maxHull, 'bad hull'), maxHull, ward: num(s.ward, 0, 100, 'bad ward'),
    charge: num(s.charge, 0, 1, 'bad ship'), hitAgo: num(s.hitAgo, 0, 1e6, 'bad ship'), power,
    rooms: list(s.rooms, plan.rooms, 'bad rooms').map(readRoom), crew: list(s.crew, PLAYTEST_CAPACITY, 'bad crew').map(p => readPirate(p, side, plans)),
  };
  need(ship.rooms.length === plan.rooms, 'bad rooms');
  need(SYSTEMS.every(k => power[k] === 0 || hasSystem(ship, k)), 'power without a station');
  const other = plans[side === 'player' ? 'enemy' : 'player'];
  ship.guns = list(s.guns, plan.spaces.length, 'bad guns').map((v): Gun => {
    const g = object(v, 'bad guns');
    return { space: space(plan, g.space, 'bad guns'), charge: num(g.charge, 0, 1, 'bad guns'), aim: g.aim === null ? null : space(other, g.aim, 'bad guns') };
  });
  need(ship.guns.map(g => g.space).join() === plan.stations.cannons.join(), 'bad guns');
  ship.harpoons = list(s.harpoons, plan.sockets.length, 'bad harpoon').map(v => readHarpoon(plan, v));
  need(ship.harpoons.map(h => h.space).join() === plan.sockets.filter(id => plan.spaces[id].kind === 'harpoon').join(), 'bad harpoon');
  need(ship.harpoons.filter(h => h.cut !== null).length < 2, 'bad harpoon');
  if (s.patched !== undefined) {
    ship.patched = list(s.patched, plan.cols, 'bad canvas').map(id => space(plan, id, 'bad canvas'));
    need(ship.patched.length && ship.patched.every((id, i) => plan.spaces[id].kind === 'rigging' && ship.rooms[id].health <= CANVAS.patch && (!i || ship.patched![i - 1] < id)), 'bad canvas');
  }
  if (s.ammo !== undefined) ship.ammo = one(s.ammo, AMMO, 'bad shot');
  return ship;
}
function readLine(v: unknown, side: ShipId, crew: Pirate[]): Line {
  const l = object(v, 'bad line');
  need(crew.some(p => p.id === l.by && p.faction === side), 'bad line');
  return { by: l.by as string, age: num(l.age, 0, 1e6, 'bad line'), next: num(l.next, 0, PARTY.spacing, 'bad line') };
}
/** A line is there for somebody, a hook in the air has one thrower, and nobody hangs over the water without a reason. */
function checkLines(c: Combat) {
  for (const side of SIDES) {
    const { line } = c.boarding.hooks[side], fixing = c[side].crew.filter(p => p.transit?.phase === 'attachment'), rope = riders(c, side);
    need(fixing.length <= 1 && rope.length <= PARTY.rope, 'too many on the line');
    if (fixing.length) need(line && line.by === thrower(c, side)!.id && line.next === 0 && !fixing[0].transit!.retreat && Math.abs(line.age + fixing[0].transit!.remaining - BOARDING.attach) < 1e-6, 'bad line');
    if (line) need(lineInUse(c, side), 'a line for nobody');
    else need(rope.every(p => !turnsBack(p.transit!)), 'bad crossing');
    need(c[side].crew.every(p => !p.transit?.turned || p.transit.remaining <= BOARDING.cross / 2 + 1e-6), 'bad crossing');
  }
  need(!joined(c) || c.helm!.gap <= BOARD_RANGE, 'a line across open water');
}
function readBoarding(v: unknown, plans: Record<ShipId, HullPlan>, crew: Pirate[]): BoardingState {
  const b = object(v, 'bad boarding'), hooks = object(b.hooks, 'bad boarding'), capture = object(b.capture, 'bad boarding');
  const owned = (id: unknown, side: ShipId) => { need(crew.some(p => p.id === id && p.faction === side && p.transit && p.transit.phase !== 'crossing'), 'bad hook'); return id as string; };
  const hook = (side: ShipId): Hook => {
    const h = object(hooks[side], 'bad hook');
    const queue = list(h.queue, PLAYTEST_CAPACITY, 'bad hook').map(id => owned(id, side)), cooldown = num(h.cooldown, 0, BOARDING.cooldown, 'bad hook');
    // Everyone with orders is in the queue or on the rope, never both.
    need(h.active === null && new Set(queue).size === queue.length, 'bad hook');
    need(crew.every(p => !p.transit || p.faction !== side || (p.transit.phase === 'crossing') !== queue.includes(p.id)), 'bad hook');
    if (h.lost !== undefined) need(cooldown > 0, 'bad hook');
    return { active: null, queue, cooldown, ...(h.line === undefined ? {} : { line: readLine(h.line, side, crew) }), ...(h.lost === undefined ? {} : { lost: one(h.lost, ['cut', 'range'] as const, 'bad hook') }) };
  };
  const rooms = (side: ShipId) => {
    const all = list(capture[side], plans[side].rooms, 'bad capture').map((v): Capture => { const x = object(v, 'bad capture'); return { progress: num(x.progress, 0, BOARDING.capture, 'bad capture'), captured: x.captured === true }; });
    need(all.length === plans[side].rooms, 'bad capture');
    return all;
  };
  return { hooks: { player: hook('player'), enemy: hook('enemy') }, capture: { player: rooms('player'), enemy: rooms('enemy') },
    aiClock: num(b.aiClock, -1e-8, BOARDING.aiInterval, 'bad boarding'), aiEnabled: b.aiEnabled !== false, finalized: false };
}
function readHelm(v: unknown, crew: Pirate[]): HelmState {
  const h = object(v, 'bad helm'), orders = object(h.orders, 'bad helm'), wheel = object(h.wheel, 'bad helm'), steering = object(h.steering, 'bad helm');
  const side = (s: ShipId) => {
    const id = wheel[s] === null ? null : text(wheel[s], 64, 'bad helm'), order = one(orders[s], HELM_ORDERS, 'bad helm');
    // An order belongs to whoever was given it.
    need(id === null ? order === 'maintain' && steering[s] === false : crew.some(p => p.id === id && p.faction === s) && typeof steering[s] === 'boolean', 'bad helm');
    return { id, order, steering: steering[s] as boolean };
  };
  need(h.escaped === null && list(h.leftBehind, 0, 'bad helm') && list(h.away, 0, 'bad helm'), 'bad helm');
  const player = side('player'), enemy = side('enemy');
  return {
    gap: num(h.gap, MIN_GAP, ESCAPE_GAP, 'bad gap'), trend: num(h.trend, -TOP - 2 * HARPOON.wind * 3, TOP, 'bad gap'), escaped: null, leftBehind: [], away: [],
    orders: { player: player.order, enemy: enemy.order }, wheel: { player: player.id, enemy: enemy.id }, steering: { player: player.steering, enemy: enemy.steering },
  };
}
function readRival(v: unknown, elapsed: number): RivalState {
  const r = object(v, 'bad plan'), mark = object(r.mark, 'bad plan');
  return { tactic: one(r.tactic, TACTICS, 'bad plan'), since: num(r.since, 0, elapsed, 'bad plan'), turns: int(r.turns, 0, 1000, 'bad plan'),
    mark: { at: num(mark.at, 0, elapsed, 'bad plan'), gap: num(mark.gap, MIN_GAP, ESCAPE_GAP, 'bad plan') }, atBay: r.atBay === true,
    ...(r.opening === undefined ? {} : { opening: one(r.opening, ['guns', 'board'] as const satisfies readonly Opening[], 'bad plan') }) };
}
function readModifiers(v: unknown): CombatModifiers {
  const m = object(v, 'bad equipment'), w = object(m.weapon, 'bad equipment');
  return { weapon: { damage: num(w.damage, 0, 100, 'bad equipment'), reload: num(w.reload, 1, 120, 'bad equipment'), roomMultiplier: num(w.roomMultiplier, 0, 20, 'bad equipment') },
    damageControlMultiplier: num(m.damageControlMultiplier, 0, 10, 'bad equipment'), wardCapacity: num(m.wardCapacity, 0, 100, 'bad equipment') };
}

/** What versions 3 and 4 did not have yet, a battle can always do without. */
const ALIKE: readonly unknown[] = [3, 4];
/**
 * A battle of version 2 in the shape of today's. Its harpoons were there to look at, so they start unloaded. One
 * person at a time had the hook then: `active` said who, and the rope was theirs while they fixed it or crossed.
 * Only the shape changes here. Whatever it says is checked like any other save afterwards.
 */
function upgrade(v: Raw): Raw {
  const ship = (side: ShipId): Raw => {
    const s = object(v[side], 'bad ship');
    need(isHullId(s.hullClass), 'unknown hull');
    const { spaces, sockets } = HULL_PLANS[s.hullClass];
    // Nobody turned back by a lost line has more than half of it to go now.
    const crew = list(s.crew, PLAYTEST_CAPACITY, 'bad crew').map(p => object(p, 'bad pirate')).map(p => {
      const t = p.transit as Raw | null;
      return t?.turned === true ? { ...p, transit: { ...t, remaining: Math.min(num(t.remaining, 0, BOARDING.cross, 'bad crossing'), BOARDING.cross / 2) } } : p;
    });
    return { ...s, crew, mounts: undefined, oars: undefined, harpoons: sockets.filter(id => spaces[id].kind === 'harpoon').map((space): Harpoon => ({ space, charge: 0, shot: null, line: null, cut: null })) };
  };
  const player = ship('player'), enemy = ship('enemy'), boarding = object(v.boarding, 'bad boarding'), hooks = object(boarding.hooks, 'bad boarding');
  const hook = (side: ShipId): Raw => {
    const { active, queue, cooldown } = object(hooks[side], 'bad hook'), waits = list(queue, PLAYTEST_CAPACITY, 'bad hook');
    if (active === null) return { active, queue: waits, cooldown };
    const t = object(((side === 'player' ? player : enemy).crew as Raw[]).find(p => p.id === active)?.transit, 'bad hook'), roped = t.phase === 'attachment' || (t.phase === 'crossing' && t.turned !== true);
    return { active: null, queue: t.phase === 'crossing' ? waits : [active, ...waits], cooldown,
      ...(roped ? { line: { by: active, age: t.phase === 'attachment' ? BOARDING.attach - num(t.remaining, 0, BOARDING.attach, 'bad crossing') : BOARDING.attach, next: 0 } } : {}) };
  };
  return { ...v, version: BATTLE_VERSION, player, enemy, boarding: { ...boarding, hooks: { player: hook('player'), enemy: hook('enemy') } }, helm: { ...object(v.helm, 'bad helm'), away: [] } };
}

/** A prize in transit must belong to one of our living crew on the far ship, even on the return rope. */
function readRaid(raw: unknown, c: Combat): CargoRaid {
  const why = 'bad pay chest', v = object(raw, why), z = object(v.chest, why);
  const kind = c.battleId ? 'bonus' : 'heist';
  need(v.kind === kind, why);
  const state = one(z.state, ['hold', 'opening', 'carried', 'home'] as const, why);
  if (state === 'hold') return { kind, chest: { state } };
  const p = c.player.crew.find(q => q.id === z.by);
  need(p && !isBound(p), why);
  // A voyage keeps going after delivery. The carrier can set out again or fall later.
  if (state === 'home') {
    need(kind === 'bonus' && c.elapsed >= CARGO.seconds, why);
    return { kind, chest: { state, by: p.id } };
  }
  need(p.health > 0 && p.shipId === 'enemy', why);
  if (state === 'carried') {
    need(c.elapsed >= CARGO.seconds, why);
    return { kind, chest: { state, by: p.id } };
  }
  const progress = num(z.progress, 0, CARGO.seconds, why);
  need(progress > 0 && progress < CARGO.seconds && progress <= c.elapsed && p.room === chestRoom(c) && !p.transit && !p.travel, why);
  return { kind, chest: { state, by: p.id, progress } };
}

export type BattleLoad = { status: 'empty' } | { status: 'ok'; combat: Combat } | { status: 'invalid'; reason: string };
export function restoreBattle(raw: string | null): BattleLoad {
  if (!raw) return { status: 'empty' };
  try {
    need(raw.length <= BATTLE_LIMIT, 'save too large');
    const read = object(JSON.parse(raw), 'not a battle'), v = read.version === 2 ? upgrade(read) : ALIKE.includes(read.version) ? { ...read, version: BATTLE_VERSION } : read;
    need(v.version === BATTLE_VERSION, 'incompatible version');
    const [ours, theirs] = SIDES.map(side => {
      const { hullClass, mounts, oars } = object(v[side], 'bad ship');
      need(isHullId(hullClass), 'unknown hull');
      need(mounts === undefined || isLoadout(hullClass, mounts), 'bad mounts');
      need(oars === undefined || isOarFit(hullClass, oars), 'bad oars');
      return fittedPlan(hullClass, mounts, oars);
    });
    const plans = { player: ours, enemy: theirs };
    const player = readShip(v.player, 'player', plans), enemy = readShip(v.enemy, 'enemy', plans);
    const crew = [...player.crew, ...enemy.crew];
    need(player.crew.length && new Set(crew.map(p => p.id)).size === crew.length, 'duplicate pirate');
    const combat: Combat = {
      boarding: readBoarding(v.boarding, plans, crew), modifiers: readModifiers(v.modifiers), player, enemy, paused: true, result: null, effects: [], incoming: null,
      elapsed: num(v.elapsed, 0, 1e6, 'bad clock'), spreadClock: num(v.spreadClock, 0, 4, 'bad clock'), ghost: v.ghost === true,
      target: space(planOf(enemy), v.target, 'bad target'), events: list(v.events, 64, 'bad log').map(e => text(e, 400, 'bad log')),
      rng: seeded(int(v.rng, -0x80000000, 0x7fffffff, 'bad seed')),
      shots: list(v.shots, 64, 'bad shots').map((v): Shot => {
        const s = object(v, 'bad shots'), side = one(s.side, SIDES, 'bad shots'), flight = num(s.flight, .01, 30, 'bad shots');
        return { side, gun: space(plans[side], s.gun, 'bad shots'), room: space(plans[side === 'player' ? 'enemy' : 'player'], s.room, 'bad shots'),
          damage: num(s.damage, 0, 100, 'bad shots'), roomMultiplier: num(s.roomMultiplier, 0, 80, 'bad shots'), ...(s.chain === true ? { chain: true as const } : {}), left: num(s.left, 0, flight, 'bad shots'), flight };
      }),
      helm: readHelm(v.helm, crew),
    };
    checkLines(combat);
    need(!SIDES.some(side => combat[side].harpoons!.some(h => h.shot || h.line !== null)) || combat.helm!.gap <= REACH, 'a line across open water');
    if (v.revolt !== undefined) { combat.revolt = readRevolt(combat, v.revolt) ?? undefined; need(combat.revolt, 'bad revolt'); }
    const sailed = [...player.crew, ...combat.revolt?.gone ?? []].map(p => p.id);
    if (v.minds !== undefined) { combat.minds = readMinds(v.minds, sailed) ?? undefined; need(combat.minds, 'bad crew'); }
    // They are bound for the wheel or the armoury only when they mean to take the ship, or fell on the way past.
    const inIt = [...combat.revolt?.members ?? [], ...combat.revolt?.spent ?? []];
    need(player.crew.every(p => !isBound(p) || !BARRED[planOf(player).spaces[p.destination].kind] || inIt.includes(p.id) || p.health <= 0), 'bad captive');
    need(agrees(combat), 'bad revolt');
    // A battle in a cruise says which one it is, and carries its ledger with it (#71).
    need((v.battleId === undefined) === (v.ledger === undefined), 'bad battle id');
    if (v.battleId !== undefined) {
      const ledger = readLedger(v.ledger, sailed, player.maxHull, planOf(enemy).spaces.length);
      need(typeof v.battleId === 'string' && /^[\w:.-]{1,64}$/.test(v.battleId) && ledger, 'bad battle id');
      combat.battleId = v.battleId; combat.ledger = ledger;
    }
    if (v.raid !== undefined) combat.raid = readRaid(v.raid, combat);
    if (v.rival === undefined) openPlan(combat); else combat.rival = readRival(v.rival, combat.elapsed);
    // A fresh cue log starts from this state, so nothing already seen or heard repeats.
    beginCues(combat);
    return { status: 'ok', combat };
  } catch (error) {
    return { status: 'invalid', reason: error instanceof Bad ? error.message : 'not valid JSON' };
  }
}
