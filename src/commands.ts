/**
 * One command path for every battle interaction (#17). The DOM layer only
 * forwards taps here; orders themselves still go through `routeRoomOrder` and
 * the boarding API, so the benchmark, tests and UI share the same rules.
 *
 * Prompt priority: an answer just asked for while paused (a system explanation, #44, who All hands left
 * behind, #45, or why an order was refused), then Quarters for a badly hurt pirate just selected (#50), then boarding danger, then order feedback, then a broadside about to land (#43),
 * then the selected pirate's real location and active order, then general
 * guidance. The salvage rig's bell (#28) comes ahead of a boarder who can do no harm, unless another pirate is selected.
 * While every boarder is being met or can do no harm, that danger needs no order, so fire shot (#16) comes ahead of it.
 * The Pale Sovereign's curse (#29) runs for much longer than any of these, so it leads only while no boarder needs an order, and gives way to a
 * shot that lands before it and to a pirate selected while paused. Its room keeps its mark and its seconds throughout.
 * The Salt Witch's great ward (#30) takes the same place while it rises. Once it stands it is a state of things, told after what needs an order.
 * Feedback stays until the next deliberate action or a new urgent alert.
 */
import { healingRate, homeStation, incomingBroadside, postOf, stationWorker, SICK_BAY, sickBayStop, type Combat, type Pirate, type System } from './combat';
import { cancelBoard, engaged, occupants, stationary, type CommandMode, type ShipId } from './boarding';
import { routeRoomOrder, type FeatureAdapters } from './contracts';
import { CURSE, curseBreaker, curseMet, curseText, liveCurse, ringBell } from './curse';
import { GREAT_WARD, liveWard, wardAt, wardBreaker, wardMet, wardText } from './great-ward';
import { jobText, openPosts } from './enemy-crew';
import { escapeText } from './helm';
import { arrivalSeconds, tripOf } from './movement';
import { isDeck, LOCATION_NAMES } from './locations';
import { validLocation } from './plans';
import { shipInText } from './identity';
import { enemyOf, profileOf } from './profiles';
import { upper } from './text';
import { healingText, sickBayAdvice, sickBayInfo, systemInfo } from './readouts';
import { isJammed } from './chainshot';
import { bearer, BELL, bellInfo, bellLine } from './bell';
import { harmless, isNewAlert, playerThreats, threatKey, threatText } from './threats';

export type Tone = 'danger' | 'error' | 'info' | 'ok' | 'guide';
export interface Feedback { text: string; tone: Exclude<Tone, 'danger' | 'guide'>; alertKey: string; stateKey: string;
  /** Shown ahead of a boarding alert until Resume: phones have one line, and the captain just asked. */
  leads?: boolean }
export interface CommandUI { selectedId: string | null; mode: CommandMode; feedback: Feedback | null;
  /** The enemy ship as the chart names it. Without one, the opening line names the ship by its rules alone. */
  enemy?: string }
export type OutcomeKind = 'paused' | 'aimed' | 'selected' | 'deselected' | 'ordered' | 'info' | 'rejected' | 'mode';
export interface Outcome { ok: boolean; kind: OutcomeKind; message: string }
export interface Prompt { primary: { text: string; tone: Tone }; secondary: string }

export function createCommandUI(enemy?: string): CommandUI { return { selectedId: null, mode: 'inspect', feedback: null, enemy }; }

const room = (index: number) => LOCATION_NAMES[index];
const findOwned = (c: Combat, id: string | null) => (id ? c.player.crew.find(p => p.id === id) : undefined);
const home = (p: Pirate) => p.shipId === p.faction;
const crossing = (p: Pirate) => p.transit?.phase === 'crossing';
const selectable = (p: Pirate) => p.health > 0 && home(p) && !crossing(p);

/** Where the selected pirate is and what they are doing; a change (arrival, cancel) retires feedback. */
function pirateKey(c: Combat, ui: CommandUI) {
  const p = findOwned(c, ui.selectedId);
  return p ? `${p.id}:${p.shipId}:${p.transit?.phase ?? '-'}:${p.transit?.retreat ?? '-'}:${p.health > 0}` : '';
}
/** A curse just spoken is news as well, or a great ward just begun, and retires an answer given before it. */
const omen = (c: Combat) => { const w = liveWard(c); return liveCurse(c) ? 'curse' : w?.phase === 'rising' ? `ward${w.rose + w.stopped}` : ''; };
const alerts = (c: Combat) => [threatKey(playerThreats(c)), omen(c)].join('|');
function feedback(c: Combat, ui: CommandUI, text: string, tone: Feedback['tone']) {
  ui.feedback = { text, tone, alertKey: alerts(c), stateKey: pirateKey(c, ui) };
}
function outcome(c: Combat, ui: CommandUI, ok: boolean, kind: OutcomeKind, message = '', tone?: Feedback['tone']): Outcome {
  if (message && tone) feedback(c, ui, message, tone); else ui.feedback = null;
  // A tap that did nothing has to say why, even while a boarding alert holds a phone's one line.
  if (!ok && ui.feedback) ui.feedback.leads = true;
  return { ok, kind, message };
}

/** Turns a rules-layer reason into something a captain can act on. */
export function readableReason(c: Combat, reason: string, p?: Pirate): string {
  const name = p?.name ?? 'That pirate';
  switch (reason) {
    case 'Hook cooling down': return `Hook cooling down: ready in ${Math.ceil(c.boarding.hooks.player.cooldown)}s.`;
    case 'Already home': return `${name} is already home.`;
    case 'Already crossing': return `${name} is mid-crossing; orders resume when they land.`;
    case 'Crew incapacitated': case 'Crew unavailable': return `${name} is incapacitated and can't take orders.`;
    case 'Room unavailable': return `${name} can't reach that room from where they are.`;
    case 'Battle finished': return 'The battle is over.';
    case 'Unknown crew': case 'Select a pirate first': return 'Select a pirate first.';
    case 'Boarding unavailable': return 'Boarding is unavailable on this voyage.';
    default: return reason.endsWith('.') ? reason : `${reason}.`;
  }
}

const aimedAt = (c: Combat, ship: ShipId, index: number) => { const shot = ship === 'player' ? incomingBroadside(c) : null; return shot?.room === index ? shot.fire ? 'fire shot aimed here' : 'broadside aimed here' : ''; };
const cursedAt = (c: Combat, ship: ShipId, index: number) => { const k = liveCurse(c); return !k ? '' : ship === 'player' ? k.room === index ? `cursed for ${Math.ceil(k.seconds - 1e-6)}s` : '' : index === CURSE.source ? 'hold it to break the curse' : ''; };
const wardedAt = (c: Combat, ship: ShipId, index: number) => ship === 'enemy' && index === GREAT_WARD.room ? wardAt(c) : '';
export function roomInfo(c: Combat, ship: ShipId, index: number): string {
  if (!validLocation(c[ship], index)) return 'That location is unavailable.';
  if (isDeck(index)) {
    const worker = stationWorker(c, ship, index);
    const here = occupants(c, ship, index);
    const status = worker ? `${worker.name} on duty` : here.some(p => p.faction !== ship && p.health > 0) ? 'contested' : 'unattended';
    const others = here.filter(p => p !== worker).map(p => p.name);
    return [`${ship === 'player' ? 'Your' : 'Enemy'} ${room(index)}`, status, ...others].join(' · ') + '.';
  }
  const r = c[ship].rooms[index], capture = c.boarding.capture[ship][index];
  const hazards = [r.fire > .01 ? 'fire' : '', r.breach > .01 ? 'breach' : '', r.water > .05 ? `${Math.round(r.water * 100)}% flooded` : '', capture.captured ? 'captured' : '', isJammed(c, c[ship], index) ? 'jammed by chainshot' : '', aimedAt(c, ship, index), cursedAt(c, ship, index), wardedAt(c, ship, index)].filter(Boolean);
  const crew = c[ship].crew.concat(ship === 'player' ? c.enemy.crew : c.player.crew).filter(p => p.shipId === ship && p.room === index && p.health > 0 && !crossing(p));
  return `${ship === 'player' ? 'Your' : 'Enemy'} ${room(index)}: ${Math.round(r.health)}% condition${hazards.length ? ` · ${hazards.join(', ')}` : ''}${crew.length ? ` · ${crew.map(p => p.name).join(', ')}` : ''}${ship === 'enemy' ? openPosts(c).filter(o => o.post === index).map(o => ` · ${o.pirate.name} has left: ${jobText(o.job)}`).join('') : ''}.${index === SICK_BAY.room ? ` ${sickBayInfo(c, ship)}` : ''}${index === BELL.room ? bellInfo(c, ship) : ''}${ship === 'enemy' && c.greatWard && index === GREAT_WARD.room ? ' Iron round it takes a quarter off your shots.' : ''}`;
}
/** "Cannons unguarded: Keel is putting out a fire in Ward-witch." (#47); empty while every enemy post is held. */
function openPostText(c: Combat): string {
  const left = openPosts(c);
  return left.length === 1 ? `${room(left[0].post)} unguarded: ${left[0].pirate.name} is ${jobText(left[0].job)}.` : left.length ? `${listNames(left.map(o => room(o.post)))} unguarded.` : '';
}

/** Clears prompts that no longer match the simulation: incapacitation, landing, new alerts. */
export function syncCommands(c: Combat, ui: CommandUI) {
  const p = findOwned(c, ui.selectedId);
  if (ui.selectedId && !p) { ui.selectedId = null; ui.mode = 'inspect'; }
  if (p && p.health <= 0) {
    ui.selectedId = null; ui.mode = 'inspect';
    feedback(c, ui, `${p.name} is incapacitated; their orders were cleared.`, 'error');
  }
  if (ui.mode === 'board' && (!p || !home(p) || crossing(p))) ui.mode = p ? 'move' : 'inspect';
  if (ui.mode === 'retreat') ui.mode = p ? 'move' : 'inspect';
  if (ui.feedback && (isNewAlert(ui.feedback.alertKey, playerThreats(c)) || (omen(c) && !ui.feedback.alertKey.split('|').includes(omen(c))) || (ui.feedback.stateKey && ui.feedback.stateKey !== pirateKey(c, ui)))) ui.feedback = null;
}

// A walker is drawn between two rooms while the simulation still has them in the one they are leaving.
// An explicit null means the drawn room is empty. Headless callers use occupancy.
function inspectionTarget(c: Combat, index: number, visibleId?: string | null) {
  return c.player.crew.find(p => selectable(p) && !p.transit &&
    (visibleId === undefined ? p.room === index : p.id === visibleId));
}

/** The single entry point for battlefield room taps. */
export function tapRoom(c: Combat, ui: CommandUI, ship: ShipId, index: number, features: FeatureAdapters, visibleId?: string | null): Outcome {
  if (c.result) return outcome(c, ui, false, 'rejected', 'The battle is over.', 'error');
  if (!validLocation(c[ship], index)) return outcome(c, ui, false, 'rejected', 'That room is unavailable.', 'error');
  // A running battlefield tap only pauses. It never issues an order or changes the target.
  // Pausing to read a broadside warning or a curse must not cover it, so the pause notice is dropped then.
  if (!c.paused) { c.paused = true; return outcome(c, ui, true, 'paused', 'Paused. Give your orders, then Resume ▶.', incomingBroadside(c)?.held === false || omen(c) ? undefined : 'info'); }
  syncCommands(c, ui);
  if (ship === 'enemy' && isDeck(index) && (ui.mode === 'aim' || ui.mode === 'board')) {
    const reason = ui.mode === 'aim' ? 'Aim at an interior room.' : 'Board an interior room first.';
    return outcome(c, ui, false, 'rejected', reason, 'error');
  }
  if (ui.mode === 'aim') {
    if (ship !== 'enemy') return outcome(c, ui, false, 'info', `Aim at an enemy room. ${roomInfo(c, ship, index)}`, 'info');
    const result = routeRoomOrder(c, 'aim', null, 'enemy', index, features);
    if (!result.ok) return outcome(c, ui, false, 'rejected', readableReason(c, result.reason), 'error');
    ui.mode = 'inspect';
    return outcome(c, ui, true, 'aimed', `Target: enemy ${room(index)}. Cannons fire there on every charge.`, 'ok');
  }
  const p = findOwned(c, ui.selectedId);
  if (!p) {
    if (ship === 'enemy') return outcome(c, ui, false, 'info', roomInfo(c, ship, index) + (isDeck(index) ? '' : ' To aim here, tap ✹ Cannons first.'), 'info');
    const occupant = inspectionTarget(c, index, visibleId);
    if (!occupant) return outcome(c, ui, false, 'info', `${roomInfo(c, 'player', index)} Select a pirate, then tap here to send them.`, 'info');
    ui.selectedId = occupant.id; ui.mode = 'move';
    return outcome(c, ui, true, 'selected');
  }
  if (crossing(p)) return outcome(c, ui, false, 'rejected', readableReason(c, 'Already crossing', p), 'error');
  if (home(p)) {
    if (ship === 'enemy') {
      if (ui.mode !== 'board') return outcome(c, ui, false, 'info', `${p.name} must Board first (Crew orders). ${roomInfo(c, 'enemy', index)}`, 'info');
      const result = routeRoomOrder(c, 'board', p.id, 'enemy', index, features);
      if (!result.ok) return outcome(c, ui, false, 'rejected', `Can't board: ${readableReason(c, result.reason, p)}`, 'error');
      ui.mode = 'move';
      return outcome(c, ui, true, 'ordered');
    }
    if (p.room === index && p.travel === 0 && !p.transit) {
      // Crowded rooms: tapping the selected pirate's own room cycles to the next pirate there.
      const here = c.player.crew.filter(q => selectable(q) && q.room === index && !q.transit && q.travel === 0);
      if (here.length > 1) { const next = here[(here.indexOf(p) + 1) % here.length]; ui.selectedId = next.id; ui.mode = 'move'; return outcome(c, ui, true, 'selected'); }
      const healing = healingText(c, p);
      return outcome(c, ui, false, 'info', `${p.name} is already in ${room(index)}${healing ? `, ${healing}` : ''}.`, 'info');
    }
  } else if (ship === 'player') {
    return outcome(c, ui, false, 'info', `${p.name} is aboard the enemy. Use Retreat in Crew orders to come home.`, 'info');
  }
  const result = routeRoomOrder(c, 'move', p.id, ship, index, features);
  if (!result.ok) return outcome(c, ui, false, 'rejected', `Can't move: ${readableReason(c, result.reason, p)}`, 'error');
  ui.mode = 'move';
  return outcome(c, ui, true, 'ordered');
}

export function selectCrew(c: Combat, ui: CommandUI, id: string): Outcome {
  if (c.result) return outcome(c, ui, false, 'rejected', 'The battle is over.', 'error');
  c.paused = true;
  const p = findOwned(c, id);
  if (!p) return outcome(c, ui, false, 'rejected', 'Select one of your pirates.', 'error');
  if (p.health <= 0) return outcome(c, ui, false, 'rejected', readableReason(c, 'Crew incapacitated', p), 'error');
  if (ui.selectedId === id) { ui.selectedId = null; ui.mode = 'inspect'; return outcome(c, ui, true, 'deselected'); }
  ui.selectedId = id; ui.mode = 'move';
  return outcome(c, ui, true, 'selected');
}

export function selectSystem(c: Combat, ui: CommandUI, system: System): Outcome {
  if (c.result) return outcome(c, ui, false, 'rejected', 'The battle is over.', 'error');
  c.paused = true; ui.selectedId = null;
  if (system === 'cannons' && ui.mode === 'aim') { ui.mode = 'inspect'; return outcome(c, ui, true, 'mode'); }
  ui.mode = system === 'cannons' ? 'aim' : 'inspect';
  const result = outcome(c, ui, true, system === 'cannons' ? 'mode' : 'info', systemInfo(c, system), 'info');
  ui.feedback!.leads = true;
  return result;
}

/**
 * Pirates All hands is about (#45): conscious, aboard the Wayward, without a boarding order, and neither at
 * their post nor walking to it. The button shows while there are any. One who is fighting counts, because
 * the tap explains why they stay; one who is abroad or down does not, or the button would outstay its use.
 */
export function awayFromPost(c: Combat): Pirate[] {
  return c.result ? [] : c.player.crew.filter(p => p.health > 0 && home(p) && !p.transit && p.destination !== postOf(p));
}
/** Why All hands leaves a pirate where they are, or null. */
function stayReason(c: Combat, p: Pirate): string | null {
  if (p.health <= 0) return home(p) && p.room === postOf(p) ? null : 'is down';
  if (crossing(p)) return 'is crossing';
  if (!home(p)) return 'is aboard the enemy';
  if (p.transit) return 'has boarding orders';
  // Someone walking past a boarder is not fighting them (#46), so sending them on abandons nobody.
  return engaged(c, p) && stationary(p) ? `is fighting in ${room(p.room)}` : null;
}
const listNames = (names: string[]) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/**
 * All hands (#45): one tap pauses and orders every free pirate back to their post, through the same move
 * order as a room tap. Anyone already on the way keeps their progress, so repeat taps change nothing.
 */
export function allHands(c: Combat, ui: CommandUI, features: FeatureAdapters): Outcome {
  if (c.result) return outcome(c, ui, false, 'rejected', 'The battle is over.', 'error');
  c.paused = true; ui.selectedId = null; ui.mode = 'inspect';
  const sent: string[] = [], stayed: string[] = [], away = new Set(awayFromPost(c));
  for (const p of c.player.crew) {
    const reason = stayReason(c, p);
    if (reason) { stayed.push(`${p.name} ${reason}`); continue; }
    if (!away.has(p)) continue;
    const result = routeRoomOrder(c, 'move', p.id, 'player', postOf(p), features);
    if (result.ok) sent.push(p.name); else stayed.push(`${p.name} can't move`);
  }
  const lead = sent.length ? `${listNames(sent)} to ${sent.length > 1 ? 'their posts' : 'their post'} on Resume.` : 'Nobody else to send.';
  const result = outcome(c, ui, sent.length > 0, sent.length ? 'ordered' : 'info', `All hands: ${lead}${stayed.length ? ` Staying: ${stayed.join(', ')}.` : ''}`, sent.length ? 'ok' : 'info');
  ui.feedback!.leads = true;
  return result;
}

/** The recovered bell (#29): one tap spends it on the curse, at once, whether or not the battle is paused. */
export function soundBell(c: Combat, ui: CommandUI): Outcome {
  if (c.result) return outcome(c, ui, false, 'rejected', 'The battle is over.', 'error');
  // The second tap of a double tap leaves the answer to the first in view.
  if (c.curse?.end === 'bell') return { ok: false, kind: 'rejected', message: 'The bell is spent.' };
  if (!ringBell(c)) return outcome(c, ui, false, 'rejected', 'There is no curse for a bell to break.', 'error');
  const result = outcome(c, ui, true, 'info', `The bell ${c.bell!.name} recovered breaks the curse on your ${room(c.curse!.room)}. It is spent.`, 'ok');
  ui.feedback!.leads = true;
  return result;
}

/** The room "Make this their post" would give this pirate, or null when it has nothing to offer. A walker's is where they are going. */
export function postOffer(c: Combat, p: Pirate | undefined): number | null {
  return !p || c.result || p.health <= 0 || !home(p) || p.transit || !validLocation(c.player, p.destination) || p.destination === postOf(p) ? null : p.destination;
}
export function makePost(c: Combat, ui: CommandUI): Outcome {
  const p = findOwned(c, ui.selectedId);
  if (c.result) return outcome(c, ui, false, 'rejected', 'The battle is over.', 'error');
  if (!p) return outcome(c, ui, false, 'rejected', 'Select a pirate first.', 'error');
  c.paused = true;
  if (!validLocation(c.player, p.destination)) return outcome(c, ui, false, 'rejected', 'That post is unavailable.', 'error');
  const post = postOffer(c, p);
  if (post === null) {
    const why = p.health <= 0 ? readableReason(c, 'Crew incapacitated', p) : !home(p) || p.transit ? `${p.name} must be aboard the Wayward without boarding orders.` : `${room(postOf(p))} is already ${p.name}'s post.`;
    return outcome(c, ui, false, 'rejected', why, 'error');
  }
  if (isDeck(post)) {
    const owner = c.player.crew.find(q => q !== p && postOf(q) === post);
    if (owner) {
      const why = owner.health <= 0 || owner.transit || !home(owner)
        ? `${owner.name}'s ${room(post)} post. ${p.name} can cover.` : `Reassign ${owner.name} from ${room(post)} first.`;
      return outcome(c, ui, false, 'rejected', why, 'error');
    }
  }
  if (!c.player.hullClass && post === homeStation(p)) delete p.post; else p.post = post;
  return outcome(c, ui, true, 'info', `${room(post)} is now ${p.name}'s post for this voyage. All hands and new battles send them there.`, 'ok');
}

/** Board / retreat / cancel from the crew orders dialog. */
export function chooseBoard(c: Combat, ui: CommandUI): Outcome {
  const p = findOwned(c, ui.selectedId);
  if (c.result) return outcome(c, ui, false, 'rejected', 'The battle is over.', 'error');
  if (!p) return outcome(c, ui, false, 'rejected', 'Select a pirate first.', 'error');
  c.paused = true;
  if (p.health <= 0) return outcome(c, ui, false, 'rejected', readableReason(c, 'Crew incapacitated', p), 'error');
  if (!home(p)) return outcome(c, ui, false, 'rejected', `${p.name} is already aboard the enemy.`, 'error');
  if (crossing(p)) return outcome(c, ui, false, 'rejected', readableReason(c, 'Already crossing', p), 'error');
  if (c.boarding.hooks.player.cooldown > 0) return outcome(c, ui, false, 'rejected', `Can't board: ${readableReason(c, 'Hook cooling down', p)}`, 'error');
  ui.mode = 'board';
  return outcome(c, ui, true, 'mode');
}
export function chooseRetreat(c: Combat, ui: CommandUI, features: FeatureAdapters): Outcome {
  const p = findOwned(c, ui.selectedId);
  if (!p) return outcome(c, ui, false, 'rejected', 'Select a pirate first.', 'error');
  if (!features.boarding) return outcome(c, ui, false, 'rejected', 'Boarding is unavailable on this voyage.', 'error');
  c.paused = true;
  const result = features.boarding.queueRetreat(c, p.id);
  if (!result.ok) return outcome(c, ui, false, 'rejected', `Can't retreat: ${readableReason(c, result.reason, p)}`, 'error');
  ui.mode = 'move';
  return outcome(c, ui, true, 'ordered');
}
export function chooseCancel(c: Combat, ui: CommandUI): Outcome {
  const p = findOwned(c, ui.selectedId);
  if (!p) return outcome(c, ui, false, 'rejected', 'Select a pirate first.', 'error');
  c.paused = true;
  if (!p.transit) return outcome(c, ui, false, 'rejected', `${p.name} has no pending boarding order.`, 'error');
  const result = cancelBoard(c, p.id);
  if (!result.ok) return outcome(c, ui, false, 'rejected', `Can't cancel: ${readableReason(c, result.reason, p)}`, 'error');
  ui.mode = 'move';
  return outcome(c, ui, true, 'ordered', `Order cancelled. ${p.name} stays in ${home(p) ? 'your' : 'the enemy'} ${room(p.room)}.`, 'ok');
}

/** " via Ward-witch and Sails · 3.6s": the rooms still to cross and the time until they arrive. */
function walkText(c: Combat, p: Pirate): string {
  const rooms = c[p.shipId].rooms, via = tripOf(rooms, p).route.slice(0, -1).map(room);
  return `${via.length ? ` via ${listNames(via)}` : ''} · ${arrivalSeconds(rooms, p).toFixed(1)}s`;
}
/** The next action. Taps on a running battlefield only pause, so then the line says that first. */
const nextTap = (c: Combat, target: string, purpose: string) => c.paused ? ` → tap ${target} ${purpose}` : ` · tap the battlefield to pause, then ${target} ${purpose}`;
/** The selected pirate's real location, active order and next action. */
export function pirateStatus(c: Combat, p: Pirate, mode: CommandMode): string {
  const t = p.transit;
  if (p.health <= 0) return `${p.name} is incapacitated.`;
  if (t?.phase === 'crossing') return `${p.name} crossing to ${t.destinationShip === 'player' ? 'your' : 'enemy'} ${room(t.destinationRoom)} · lands in ${t.remaining.toFixed(1)}s.`;
  if (t?.phase === 'attachment') return `${p.name}'s hook attaching to enemy ${room(t.destinationRoom)} · ${t.remaining.toFixed(1)}s, then a 3s crossing. Cancel in Crew orders.`;
  if (t?.phase === 'staging') {
    const walk = p.travel > 0 ? walkText(c, p) : '';
    return t.retreat ? `${p.name} heading to the enemy Cargo hold to retreat home${walk}.` : `${p.name} heading to Cargo hold to board enemy ${room(t.destinationRoom)}${walk}.`;
  }
  if (t) {
    const cooldown = c.boarding.hooks.player.cooldown;
    return t.retreat ? `${p.name}: retreat queued, waiting for the hook.` : `${p.name}: boarding enemy ${room(t.destinationRoom)} queued${cooldown > 0 ? ` · hook ready in ${Math.ceil(cooldown)}s` : ''}. Cancel in Crew orders.`;
  }
  if (!home(p)) return p.travel > 0 ? `${p.name} aboard the enemy, moving to enemy ${room(p.destination)}${walkText(c, p)}.` : `${p.name} aboard the enemy in ${room(p.room)}${nextTap(c, 'an enemy room', 'to move')}, or Retreat in Crew orders.`;
  if (mode === 'board') return `Board with ${p.name}: ${c.paused ? 'tap' : 'pause, then tap'} an enemy room. ${openPostText(c) || `Cannon target stays enemy ${room(c.target)}.`}`;
  if (p.travel > 0) return `${p.name} moving to ${room(p.destination)}${walkText(c, p)}.`;
  const healing = healingText(c, p), advice = sickBayAdvice(c, p);
  if (healing) return `${p.name} in ${room(p.room)}, ${healing}${nextTap(c, 'a room', 'to move them')}.`;
  if (advice) return advice.text;
  return `${p.name} in ${room(p.room)}${nextTap(c, 'one of your rooms', 'to move them')}${c.paused ? ', or open Crew orders' : ''}.`;
}

export function guidance(c: Combat, ui: CommandUI): string {
  if (c.result) return c.result === 'escaped' ? escapeText(c) : c.result === 'win' ? 'Victory! The enemy is sinking.' : 'The Wayward is sinking.';
  if (ui.mode === 'aim') return `Aim: ${c.paused ? 'tap' : 'pause, then tap'} an enemy room. Cannons fire there on every charge (now enemy ${room(c.target)}).`;
  // The initial pause always states the objective and the repeating target.
  if (c.paused && c.elapsed === 0) {
    const { habit } = profileOf(c), guns = `cannons repeat at enemy ${room(c.target)}. Aim with ✹ Cannons, then Resume ▶.`;
    return `Sink ${ui.enemy ?? shipInText(enemyOf(c))}: ${habit ? `${habit}. ${upper(guns)}` : guns}`;
  }
  return c.paused ? `Paused · target enemy ${room(c.target)}. Select a pirate, or Resume ▶.` : `Firing at enemy ${room(c.target)} · tap the battlefield to pause.`;
}

/** Whether the captain has sent somebody to this room, or has them standing there. */
const covered = (c: Combat, index: number) => c.player.crew.some(p => p.health > 0 && home(p) && !p.transit && p.destination === index);
export function commandPrompt(c: Combat, ui: CommandUI): Prompt {
  const lines: { text: string; tone: Tone }[] = [];
  const threats = c.result ? [] : playerThreats(c), aimed = threats.find(t => t.kind === 'aimed');
  const boarding = threats.find(t => t.kind !== 'aimed');
  const p = findOwned(c, ui.selectedId), spoken = liveCurse(c), great = liveWard(c), rising = great?.phase === 'rising' || !!great && !!wardBreaker(c);
  // No battle has both, so her great ward simply takes the curse's place here: while it rises, and while one of ours is at work on it.
  const curse = spoken ? { seconds: spoken.seconds, text: curseText(c, spoken), met: curseMet(c), breaker: curseBreaker(c) } : great && rising ? { seconds: great.seconds, text: wardText(c, great), met: wardMet(c), breaker: wardBreaker(c) } : null;
  const pressing = !!curse && !curse.met && !(p && c.paused);
  const ablaze = (pressing || !!aimed?.fire && !aimed.held) && threats.every(t => t.kind === 'aimed' || harmless(t) || covered(c, t.room));
  // Phones show one line. The tap paused the battle and Resume clears the answer, so leading with it
  // delays nothing; the boarded room keeps its badge on the ship meanwhile.
  const explained = !!ui.feedback?.leads && c.paused;
  if (explained) lines.push({ text: ui.feedback!.text, tone: ui.feedback!.tone });
  // The same for a badly hurt pirate selected while paused: a boarder is the usual reason they are hurt, so
  // behind the alert a phone would never show it. It gives way to any feedback and to Resume.
  const advised = !!p && c.paused && !ui.feedback && ui.mode === 'move' && !!sickBayAdvice(c, p)?.able;
  if (advised) lines.push({ text: pirateStatus(c, p, ui.mode), tone: 'info' });
  const bell = c.result ? null : bellLine(c), tolls = !!bell?.leads && (!p || p.id === c.prize!.carrier) && (!boarding || harmless(boarding));
  if (boarding && !ablaze && !tolls) lines.push({ text: threatText(boarding), tone: 'danger' });
  // A broadside comes every reload and phones show one line, so the answer to a deliberate tap goes
  // first. (A new warning clears older feedback, so it is always seen once.)
  if (ui.feedback && !explained) lines.push({ text: ui.feedback.text, tone: ui.feedback.tone });
  const live = !!aimed && !aimed.held && (!boarding || ablaze);
  const cursed = pressing && { text: curse.text, tone: 'danger' as const }, later = pressing && live && aimed.seconds <= curse.seconds;
  if (cursed && !later) lines.push(cursed);
  if (live) lines.push({ text: threatText(aimed), tone: 'danger' });
  if (cursed && later) lines.push(cursed);
  if (bell && tolls) lines.push({ text: bell.text, tone: 'info' });
  if (boarding && (ablaze || tolls)) lines.push({ text: threatText(boarding), tone: 'danger' });
  // Being stopped, it needs no order, but whoever is stopping it must not be called away unawares.
  const settled = !!curse && !pressing && (!!curse.breaker || !(p && c.paused));
  if (settled) lines.push({ text: curse.text, tone: 'info' });
  if (p && !c.result && !advised) lines.push({ text: pirateStatus(c, p, ui.mode), tone: 'guide' });
  if (aimed && !live) lines.push({ text: threatText(aimed), tone: aimed.held ? 'info' : 'danger' });
  if (bell && !tolls) lines.push({ text: bell.text, tone: 'info' });
  if (curse && !pressing && !settled) lines.push({ text: curse.text, tone: 'info' });
  if (great && !rising) lines.push({ text: wardText(c, great), tone: 'info' });
  lines.push({ text: guidance(c, ui), tone: 'guide' });
  return { primary: lines[0], secondary: lines[1]?.text ?? '' };
}

/** Accessible label that matches what a tap on this room will actually do. */
export function roomLabel(c: Combat, ui: CommandUI, ship: ShipId, index: number, visibleId?: string | null): string {
  if (!validLocation(c[ship], index)) return 'Unavailable location';
  return actionLabel(c, ui, ship, index, visibleId) + (aimedAt(c, ship, index) && ` · ${aimedAt(c, ship, index)}`) + (cursedAt(c, ship, index) && ` · ${ship === 'player' ? 'cursed' : cursedAt(c, ship, index)}`)
    + (wardedAt(c, ship, index) && ` · ${wardedAt(c, ship, index)}, hit or hold it to stop that`)
    + (ship === 'enemy' && openPosts(c).some(o => o.post === index) ? ' · unguarded' : '') + (ship === 'enemy' && index === BELL.room && c.prize && !c.prize.home ? bearer(c) ? ` · ${bearer(c)!.name} has her bell` : ' · her bell is here' : '') + (ship === 'player' && index === SICK_BAY.room ? sickBayLabel(c, ui) : '');
}
/** Who is healing in Quarters, or that the selected pirate could. */
function sickBayLabel(c: Combat, ui: CommandUI): string {
  const healing = c.player.crew.filter(p => healingRate(c, p) > 0), p = findOwned(c, ui.selectedId);
  if (healing.length) return ` · ${listNames(healing.map(q => q.name))} healing`;
  return p && c.paused && !c.result && home(p) && !crossing(p) && p.health < 100 && p.room !== SICK_BAY.room && !sickBayStop(c) ? ' · hurt crew heal here' : '';
}
function actionLabel(c: Combat, ui: CommandUI, ship: ShipId, index: number, visibleId?: string | null): string {
  const name = `${ship === 'player' ? 'Your' : 'Enemy'} ${room(index)}`;
  if (c.result) return `${name} (battle over)`;
  if (!c.paused) return `Pause battle (${name})`;
  if (ship === 'enemy' && isDeck(index) && (ui.mode === 'aim' || ui.mode === 'board')) return `${name} (choose an interior room)`;
  if (ui.mode === 'aim') return ship === 'enemy' ? `Aim cannons at enemy ${room(index)}` : `${name} (information)`;
  const p = findOwned(c, ui.selectedId);
  if (!p) {
    if (ship === 'enemy') return `${name} (information)`;
    const occupant = inspectionTarget(c, index, visibleId);
    return occupant ? `Select ${occupant.name} in ${room(index)}` : `${name} (information)`;
  }
  if (crossing(p)) return `${name} (information; ${p.name} is crossing)`;
  if (home(p)) {
    if (ship === 'enemy') return ui.mode === 'board' ? `Board enemy ${room(index)} with ${p.name}` : `${name} (information; use Board)`;
    if (p.room === index && p.travel === 0 && !p.transit) {
      const others = c.player.crew.filter(q => q !== p && selectable(q) && q.room === index && !q.transit && q.travel === 0);
      return others.length ? `Select next pirate in ${room(index)}` : `${name} (${p.name} is here)`;
    }
    return `Move ${p.name} to ${room(index)}`;
  }
  return ship === 'enemy' ? `Move ${p.name} to enemy ${room(index)}` : `${name} (information; use Retreat)`;
}
