/**
 * People aboard who stand up to the captain together, in a fleet battle (#79). `captives.ts` says what one person held
 * here has against us and when they stop work. This is what comes of it when nobody answers: a group says what it wants,
 * stops work, then takes one place after another, the wheel last. Every step is announced and leaves time to answer it.
 *
 * They walk, capture and fight by the rules everybody else does. Who, when and where follow from what was done to them
 * and the name of the battle, never from the battle's dice. Between shipmates nobody is beaten down: whoever is hurt
 * steps back. One battle sees one of these at most. A voyage that holds nobody and treats its crew well sees none.
 *
 * `Combat.revolt` is replaced whole, never changed in place, because a preview shares it.
 */
import { conscious, occupants, stationary, type OrderResult } from './boarding';
import { freeAtSea, grievance, grievancesOf, isBound, isHeld, lot, naming, readStory, refuseWork, stateOf, tell, unrest, type Deed, type Unrest, type Why } from './captives';
import { postOf, sickBayRoom, type Combat, type Pirate } from './combat';
import { emitCue } from './cues';
import { harpoonLines, releaseHarpoon } from './harpoon';
import { BOARD_RANGE, cutLine, helmsman, holds, steer } from './helm';
import { walkTo } from './movement';
import { leaveLine } from './parties';
import { kindAt, planOf, spaceName } from './plans';

/** `warned`: they have said what they want. `stopped`: nobody in it works. `rising`: they are taking the ship from us, place by place. */
export const STAGES = ['warned', 'stopped', 'rising', 'over'] as const;
export const DEMANDS = ['rest', 'freedom', 'home'] as const;
/** `contested`: we stood in their way until they gave it up. `faded`: too few were left to go on, because of her guns or because somebody was set free. `boat`: they left in ours without asking. `wheel`: the captain lost it. */
export const OUTCOMES = ['peaceful', 'contested', 'faded', 'boat', 'wheel'] as const;
/** What the captain said to end it. */
export const ANSWERS = ['freed', 'rest', 'boat', 'wheel'] as const;
export type Stage = typeof STAGES[number];
export type Demand = typeof DEMANDS[number];
export type Outcome = typeof OUTCOMES[number];
export type Answer = typeof ANSWERS[number];
/** One of the free crew, as they came to this battle: what they have seen here and whether it is enough to stop them. A battle cannot read a cruise's memory, so it is told. */
export interface Mind { id: string;
  /** They mind people being held more than most. */
  deep: boolean;
  /** They would stand with whoever is held. */
  sides: boolean;
  /** They have been treated badly enough to stop on their own account. */
  ill: boolean;
  text: string }
/** Somebody who left in the boat. */
export interface Gone { id: string; name: string; story?: Deed[] }
export interface Revolt {
  stage: Stage; demand: Demand;
  /** Everybody in it now, whoever speaks for them first. */
  members: string[];
  /** Those who were in it and are not now: hurt, down or set free. */
  spent: string[];
  /** Seconds to the next step. Null while they walk or fight, and when nothing more comes. */
  clock: number | null;
  /** The place they are taking or have taken. */
  place: number | null;
  /** Times they found a place too well held. */
  balked: number;
  /** Shipmates who struck each other: two ids in order, with `|` between. */
  blows: string[];
  gone: Gone[];
  /** They have stopped work together. */
  stopped?: true;
  outcome?: Outcome; answer?: Answer;
  /** Who has had the wheel since the captain lost it. */
  steward?: string;
}
export const REVOLT = {
  /** Seconds from the first word to the stop, from the stop to the first place, and from each place to the next. */
  warned: 20, stopped: 20, next: 20,
  /** How long they must hold the wheel, or the rail with the boat, before it is theirs. */
  wheel: 10, boat: 10,
  /** Seconds they wait before a place that is held against them, and how often. */
  again: 20, tries: 2,
  /** Nobody aboard is beaten below this by a shipmate, and nobody this hurt takes part. */
  hurt: 30,
  /** What somebody held must have against us to stand up with others. */
  spark: 25, group: 2,
  /** When somebody who has had enough speaks up without a refusal first, and how long a promised rest lasts for the free crew. */
  patience: 25, spread: 30, rest: 40,
  /** Whoever took the wheel comes this far inside boarding range before easing off, so the order does not flicker. */
  inside: 60,
} as const;

// ---- who ---------------------------------------------------------------------------
const byId = (c: Combat, id: string) => c.player.crew.find(p => p.id === id);
const aboard = (p: Pirate | undefined): p is Pirate => !!p && conscious(p) && p.shipId === 'player' && !p.transit;
const fit = (p: Pirate) => p.health > REVOLT.hurt;
export const isFreed = (p: Pirate) => p.captivity?.state === 'freed';
export const membersOf = (c: Combat): Pirate[] => c.revolt?.members.flatMap(id => byId(c, id) ?? []) ?? [];
/** Taking the ship from us now, and able to. */
export const isRebel = (c: Combat, p: Pirate) => c.revolt?.stage === 'rising' && p.shipId === 'player' && fit(p) && c.revolt.members.includes(p.id);
/** Whoever has had the wheel since the captain lost it, while they are on their feet. */
export function stewardOf(c: Combat): Pirate | null {
  const p = c.revolt?.steward === undefined ? undefined : byId(c, c.revolt.steward);
  return aboard(p) ? p : null;
}
/** They were promised rest. For somebody held it lasts the battle. */
export const excused = (c: Combat, p: Pirate) => c.revolt?.answer === 'rest' && c.revolt.members.includes(p.id) && (isBound(p) || c.revolt.clock !== null);
/** One of the free crew who does no work now, and takes no orders. Somebody held says so with `Captivity.refusing`. */
export const downTools = (c: Combat, p: Pirate): boolean => !!c.revolt && c.revolt.members.includes(p.id)
  && (c.revolt.stage === 'stopped' || c.revolt.stage === 'rising' || excused(c, p));
/** Whether `p` would strike `q` where they stand together. Shipmates come to blows only over a place both have stopped in. */
export function foes(c: Combat, p: Pirate, q: Pirate): boolean {
  if (p.faction !== q.faction) return !isBound(p) && !isBound(q);
  if (c.revolt?.stage !== 'rising') return false;
  const rebel = isRebel(c, p);
  return rebel !== isRebel(c, q) && !isBound(rebel ? q : p) && fit(p) && fit(q) && stationary(p) && stationary(q);
}
/** Whether `p` keeps a place aboard their own ship from changing hands. Somebody badly hurt still does against a boarder (`raid`), but not against a shipmate. */
export const defends = (c: Combat, p: Pirate, raid: boolean) => !isBound(p) && !isRebel(c, p) && (raid || c.revolt?.stage !== 'rising' || fit(p));
const WANTS: Record<Demand, string> = { rest: 'rest', freedom: 'to be free', home: 'to go home' };
export const wants = (d: Demand) => WANTS[d];
const OVERWORKED: Partial<Record<Why, string>> = { danger: 'was kept at work in fire and water', hurt: 'is hurt and was kept at work', worn: 'is worn out and was kept at work' };
/** What this person has against the captain, in a few words. */
export function complaint(c: Combat, p: Pirate): string {
  const strain = c.revolt?.demand === 'rest' ? OVERWORKED[p.captivity?.refusing ?? 'held'] : undefined;
  return strain ?? (isBound(p) ? grievancesOf(p.captivity!.story)[0].text : c.minds?.find(m => m.id === p.id)?.text ?? 'stands with the others');
}
/** Why this person takes no order, or null. */
export function defiance(c: Combat, p: Pirate): string | null {
  if (stewardOf(c) === p) return 'they have the wheel and answer to nobody';
  if (!downTools(c, p)) return null;
  return excused(c, p) ? 'they were promised rest' : `they want ${WANTS[c.revolt!.demand]}: ${complaint(c, p)}`;
}
/** Unrest as this battle knows it. */
export const unrestIn = (c: Combat): Unrest => unrest(c.player.crew, undefined, c.minds);

const names = (people: readonly { name: string }[]) => naming(people.map(p => p.name));
const verb = (people: readonly unknown[], one: string, many: string) => people.length > 1 ? many : one;
/**
 * Who would stand up now, whoever has most against us first. Held people do it once one of them has stopped alone, or
 * without that when unrest is high, and never one by themselves. Free crew who were treated badly do it on their own account.
 */
function stirring(c: Combat): Pirate[] {
  const minds = (test: (m: Mind) => boolean) => (c.minds ?? []).filter(test).flatMap(m => { const p = byId(c, m.id); return aboard(p) && !isBound(p) ? [p] : []; });
  const fedUp = (p: Pirate) => c.elapsed >= REVOLT.patience + REVOLT.spread * lot(`${c.battleId ?? 'fight'}:${p.id}:up`);
  const held = c.player.crew.filter(p => isHeld(p) && aboard(p));
  if (!held.length && !c.minds) return [];
  const own = minds(m => m.ill).filter(fedUp), { level } = unrestIn(c);
  if (level === 'none' || level === 'low' || !held.some(p => p.captivity!.refusing || (level === 'high' && fedUp(p)))) return own;
  const angry = held.filter(p => p.captivity!.refusing || grievance(p.captivity!.story) >= REVOLT.spark).sort((a, b) => Number(!!b.captivity!.refusing) - Number(!!a.captivity!.refusing) || grievance(b.captivity!.story) - grievance(a.captivity!.story));
  const all = [...angry, ...minds(m => m.sides || m.ill)];
  return all.length >= REVOLT.group ? all : own;
}
function demandOf(them: Pirate[]): Demand {
  const held = them.filter(isHeld);
  if (!held.length) return 'rest';
  if (held.some(p => p.captivity!.story.filter(d => d.kind === 'sailed').length > 1)) return 'home';
  return ['danger', 'hurt', 'worn'].includes(held[0].captivity!.refusing ?? '') ? 'rest' : 'freedom';
}

// ---- where -------------------------------------------------------------------------
/** The free crew who still do as they are told and can stand in somebody's way. */
export const loyalTo = (c: Combat) => c.player.crew.filter(p => aboard(p) && !isBound(p) && !downTools(c, p));
/**
 * The places they go for, in order: the benches, the pumps, and then the wheel, or the rail and the boat if they only want
 * to go home. A ship with neither benches nor pumps starts with the hold.
 */
export function placesOf(c: Combat): number[] {
  const plan = planOf(c.player), [benches] = plan.banks.filter(id => kindAt(c.player, id) === 'oars'), [pumps] = plan.stations.pumps, first = [benches, pumps].filter(id => id !== undefined);
  return [...(first.length ? first : [plan.haven]), c.revolt?.demand === 'home' ? plan.rail : plan.helm!];
}
/** Those of them who are aboard and well enough to take a place. */
const able = (c: Combat) => membersOf(c).filter(p => aboard(p) && fit(p));
/** The place they go for next, or null when there is none or too few of them to take it. */
export function nextPlace(c: Combat): number | null {
  const r = c.revolt;
  if (!r || able(c).length < REVOLT.group || (r.stage !== 'stopped' && r.stage !== 'rising')) return null;
  const places = placesOf(c);
  return r.place === null ? places[0] : places[places.indexOf(r.place) + 1] ?? null;
}
/** Who goes where: one stays behind at each place already taken while two are left to go on. Everybody goes to the boat. */
function posts(c: Combat, place: number): Map<Pirate, number> {
  const team = able(c), places = placesOf(c), behind = place === planOf(c.player).rail ? [] : places.slice(0, places.indexOf(place)), n = Math.max(0, Math.min(behind.length, team.length - REVOLT.group));
  return new Map(team.map((p, i) => [p, i < team.length - n ? place : behind[behind.length - (team.length - i)]]));
}
/** How many come for a place, and who of ours is there or on the way to keep it. As many as they are is enough. */
export function standoff(c: Combat, place: number): { coming: number; wardens: Pirate[] } {
  return { coming: [...posts(c, place).values()].filter(to => to === place).length, wardens: loyalTo(c).filter(p => fit(p) && p.destination === place) };
}
/** Whoever waits at the rail with orders to board gives them up first. */
function send(c: Combat, p: Pirate, to: number) {
  if (p.transit) leaveLine(c, p);
  if (p.destination !== to) walkTo(c.player.rooms, p, to, planOf(c.player));
}

// ---- what happens ------------------------------------------------------------------
/** Writes it in the log and tells whoever is watching the page. */
function say(c: Combat, text: string) { c.events.push(text); emitCue(c, { kind: 'revolt', ship: 'player', room: c.revolt?.place ?? planOf(c.player).haven, text }); }
const set = (c: Combat, change: Partial<Revolt>) => { c.revolt = { ...c.revolt!, ...change }; };
/** Everybody who is or was in it and is still on the crew list. */
export const partOf = (c: Combat): Pirate[] => c.player.crew.filter(p => c.revolt?.members.includes(p.id) || c.revolt?.spent.includes(p.id));
const legOf = (p: Pirate) => p.captivity!.story.at(-1)!.leg;
const now = (c: Combat) => Math.floor(c.elapsed);
/** A place as people speak of it here: it is the wheel they want, and the boat that hangs at the rail. */
export function place(c: Combat, id: number): string {
  const { helm, rail, haven, stations } = planOf(c.player);
  return id === helm ? 'the wheel' : id === rail && c.revolt?.demand === 'home' ? 'the boat' : kindAt(c.player, id) === 'oars' ? 'the oars' : id === stations.pumps[0] ? 'the pumps' : id === haven ? 'the hold' : spaceName(c.player, id);
}
/** It is over, one way. Whoever is free and was promised nothing goes back to work. */
function close(c: Combat, outcome: Outcome, said: string, more: Partial<Revolt> = {}) {
  const back = membersOf(c).filter(p => aboard(p) && !isBound(p) && p.id !== more.steward && more.answer !== 'rest');
  set(c, { stage: 'over', outcome, clock: null, place: null, ...more });
  say(c, said);
  for (const p of back) send(c, p, postOf(p));
}
/** Whether somebody in it came to blows with a shipmate. */
const struck = (r: Revolt, id: string) => r.blows.some(x => x.split('|').includes(id));
/** They give it up and are still held. Only being put down is one more thing against us. */
function giveUp(c: Combat, outcome: 'contested' | 'faded', said: string) {
  const held = partOf(c).filter(isHeld);
  for (const p of held) if (outcome === 'contested' || struck(c.revolt!, p.id)) tell(p, 'turned', { leg: legOf(p), at: now(c) });
  close(c, outcome, said);
  for (const p of held) if (aboard(p)) send(c, p, planOf(c.player).haven);
}
/** Takes people off the ship and out of the battle. */
function row(c: Combat, people: Pirate[], given: boolean) {
  const at = now(c), gone = people.map(({ id, name, captivity }): Gone => {
    if (!captivity) return { id, name };
    const { story } = captivity, leg = story.at(-1)!.leg;
    if (captivity.state === 'joined') return { id, name, story };
    return { id, name, story: given ? [...story, ...(captivity.state === 'held' ? [{ kind: 'freed' as const, leg, at }] : []), { kind: 'left', leg, at }] : [...story, { kind: 'fled', leg, at }] };
  });
  c.player.crew = c.player.crew.filter(p => !people.includes(p));
  const h = c.helm!;
  if (people.some(p => p.id === h.wheel.player)) { h.wheel.player = null; h.orders.player = 'maintain'; h.steering.player = false; }
  set(c, { gone: [...c.revolt!.gone, ...gone] });
}
/** The captain has the wheel no longer. Nobody aboard is held from here on. */
function lose(c: Combat, steward: Pirate, given: boolean) {
  for (const p of c.player.crew.filter(isHeld)) freeAtSea(c, p.id);
  close(c, 'wheel', `${steward.name} has the wheel${given ? ', because you gave it' : ''}. Nobody aboard is held any longer, and we leave this fight.`, { steward: steward.id, ...(given ? { answer: 'wheel' as const } : {}) });
  // Whoever steers walks to the wheel and not below.
  send(c, steward, planOf(c.player).helm!);
}
/** Starts for a place, unless as many of us are there as would come. */
function setOut(c: Combat, to: number) {
  const { coming, wardens } = standoff(c, to), { balked } = c.revolt!;
  if (wardens.length >= coming) {
    const who = `${names(wardens)} ${verb(wardens, 'stands', 'stand')} between them and ${place(c, to)}`;
    if (balked + 1 >= REVOLT.tries) return giveUp(c, 'contested', `${who}, and they give it up.`);
    set(c, { balked: balked + 1, clock: REVOLT.again });
    say(c, `${who}, and they hold back.`);
    return;
  }
  for (const p of membersOf(c)) if (isHeld(p)) tell(p, 'rose', { leg: legOf(p), at: now(c) });
  set(c, { stage: 'rising', place: to, clock: null, balked: 0 });
  const them = able(c);
  say(c, `${names(them)} ${verb(them, 'goes', 'go')} for ${place(c, to)}.`);
}
/** Whether it has settled itself: everybody held was set free, or too few are left to go on. */
export function reconsider(c: Combat) {
  const r = c.revolt;
  if (!r || r.stage === 'over') return;
  const all = membersOf(c), live = all.filter(p => aboard(p) && !isFreed(p)), them = partOf(c), captives = them.filter(isBound);
  if (captives.length && captives.every(isFreed)) return close(c, 'peaceful', c.player.crew.some(isHeld) ? 'Those who stood up are free, and it ends there.' : 'Nobody is held here any longer, and it ends there.', { answer: 'freed' });
  // Put down by us only if we came to blows with them, and not when it was setting somebody free that ended it.
  const how = r.blows.length && !all.some(isFreed) ? 'contested' : 'faded';
  if (!live.length || (captives.length && !live.some(isHeld))) return giveUp(c, how, 'Nobody is left to go on with it.');
  if (live.length !== r.members.length) set(c, { members: live.map(p => p.id), spent: [...r.spent, ...r.members.filter(id => !live.some(p => p.id === id))] });
  if (r.stage === 'rising' && live.filter(fit).length < REVOLT.group) giveUp(c, how, 'Too few of them are left to go on, and they give it up.');
}
function stepRising(c: Combat, dt: number) {
  const r = c.revolt!, plan = planOf(c.player), to = r.place!, orders = posts(c, to), boat = to === plan.rail && r.demand === 'home';
  for (const [p, target] of orders) if (!struggling(c, p)) send(c, p, target);
  // Somebody hurt takes no place from anyone, but they are not left behind either.
  if (boat) for (const p of membersOf(c)) if (!fit(p)) send(c, p, to);
  const there = [...orders].filter(([p, target]) => target === to && p.room === to && stationary(p)).map(([p]) => p), taken = c.boarding.capture.player[to].captured && there.length > 0;
  if (!taken) { if (r.clock !== null) set(c, { clock: null }); return; }
  const next = nextPlace(c), who = `${names(there)} ${verb(there, 'has', 'have')} ${place(c, to)}`;
  if (r.clock === null) {
    set(c, { clock: boat ? REVOLT.boat : next === null ? REVOLT.wheel : REVOLT.next });
    say(c, boat ? `${names(there)} ${verb(there, 'is', 'are')} lowering the boat.` : next === null ? `${who} and will not give it back.` : `${who}. Next: ${place(c, next)}.`);
    return;
  }
  if (there.some(p => struggling(c, p))) return;
  const clock = r.clock - dt;
  set(c, { clock: Math.max(0, clock) });
  if (clock > 1e-8) return;
  if (next !== null) return setOut(c, next);
  if (!boat) return lose(c, there[0], false);
  // Somebody has to be left to sail her.
  const going = membersOf(c).filter(p => p.room === to && stationary(p) && (isBound(p) || loyalTo(c).length > 0));
  row(c, going, false);
  close(c, 'boat', `${names(going)} ${verb(going, 'has', 'have')} taken the boat and gone.`);
}
const struggling = (c: Combat, p: Pirate) => occupants(c, 'player', p.room).some(q => foes(c, p, q));
/** Somebody of ours who could still come home is not aboard. */
export const oursAway = (c: Combat) => c.player.crew.some(q => conscious(q) && (q.shipId === 'enemy' || q.transit?.phase === 'crossing'));
/** Whoever took the wheel gets us out of the fight, but not while one of ours is still over there: then they come close enough for a line, and wait. */
function stepSteward(c: Combat, p: Pirate) {
  send(c, p, planOf(c.player).helm!);
  if (helmsman(c, 'player') !== p) return;
  const { gap, orders, wheel } = c.helm!, away = oursAway(c), order = !away ? 'disengage' : gap > BOARD_RANGE - (orders.player === 'close' ? REVOLT.inside : 0) ? 'close' : 'maintain';
  if (orders.player !== order || wheel.player !== p.id) steer(c, 'player', order);
  if (away || !holds(c).length) return;
  for (const h of harpoonLines(c, 'player')) releaseHarpoon(c, 'player', h.space);
  if (holds(c).length) cutLine(c, 'player');
}
/** One step of it, after everybody held has had theirs. */
export function stepRevolt(c: Combat, dt: number) {
  if (!c.revolt) {
    const them = stirring(c);
    if (!them.length) return;
    const demand = demandOf(them);
    c.revolt = { stage: 'warned', demand, members: them.map(p => p.id), spent: [], clock: REVOLT.warned, place: null, balked: 0, blows: [], gone: [] };
    say(c, `${names(them)} ${verb(them, 'wants', 'want')} ${WANTS[demand]}: ${them[0].name} ${complaint(c, them[0])}. ${verb(them, 'They stop', 'They all stop')} work in ${REVOLT.warned}s.`);
    return;
  }
  reconsider(c);
  const r = c.revolt, steward = stewardOf(c);
  if (steward) return stepSteward(c, steward);
  if (r.stage === 'over') {
    if (r.clock === null) return;
    const clock = r.clock - dt;
    set(c, { clock: clock > 1e-8 ? clock : null });
    if (clock <= 1e-8) for (const p of membersOf(c)) if (aboard(p) && !isBound(p)) send(c, p, postOf(p));
    return;
  }
  if (r.stage === 'rising') return stepRising(c, dt);
  // Nobody follows a complaint of one, or of people too hurt to stand, until there are more of them.
  if (r.clock === null) {
    const more = joining(c);
    if (more.length || nextPlace(c) !== null) stop(c, more);
    return;
  }
  const clock = r.clock - dt;
  set(c, { clock: Math.max(0, clock) });
  if (clock > 1e-8) return;
  if (r.stage === 'warned') return stop(c, joining(c));
  const more = joining(c), first = (join(c, more), nextPlace(c));
  if (first === null) set(c, { clock: null }); else setOut(c, first);
}
/** Anybody who has come to feel the same since. Whoever has stepped back from it stays out of it. */
const joining = (c: Combat) => stirring(c).filter(p => ![...c.revolt!.members, ...c.revolt!.spent].includes(p.id));
function join(c: Combat, more: Pirate[]) {
  const r = c.revolt!, them = membersOf(c), all = [...them, ...more];
  set(c, { members: all.map(p => p.id), demand: them.some(isHeld) || !more.some(isHeld) ? r.demand : demandOf(all) });
  if (c.revolt!.stage !== 'warned') for (const p of more) downWithTools(c, p);
}
function downWithTools(c: Combat, p: Pirate) { if (isHeld(p)) refuseWork(c, p, 'held'); send(c, p, planOf(c.player).haven); }
/** They stop, together if there are enough of them, and say which place is next. */
function stop(c: Combat, more: Pirate[]) {
  const before = c.revolt!.stage;
  join(c, more);
  set(c, { stage: 'stopped', stopped: true, clock: null });
  const them = membersOf(c), first = nextPlace(c);
  if (first !== null) set(c, { clock: REVOLT.stopped });
  if (before === 'warned') for (const p of them) downWithTools(c, p);
  say(c, `${names(them)} ${before === 'warned' ? `${verb(them, 'stops', 'stop')} work and ${verb(them, 'goes', 'go')} below` : `${verb(them, 'stands', 'stand')} together now`}.${first === null ? '' : ` In ${REVOLT.stopped}s they take ${place(c, first)}.`}`);
}
/** Blows between shipmates. Nobody is taken below `REVOLT.hurt`: whoever gets there has had enough. */
export function comeToBlows(c: Combat, blows: readonly { by: Pirate; on: Pirate; amount: number }[]) {
  const pairs = blows.map(({ by, on }) => [by.id, on.id].sort().join('|')).filter((x, i, all) => all.indexOf(x) === i && !c.revolt!.blows.includes(x));
  if (pairs.length) set(c, { blows: [...c.revolt!.blows, ...pairs] });
  for (const { on, amount } of blows) if (fit(on)) on.health = Math.max(REVOLT.hurt, on.health - amount);
  for (const p of new Set(blows.map(b => b.on))) if (!fit(p)) {
    const { members, spent } = c.revolt!;
    say(c, `${p.name} is hurt and steps back.`);
    if (members.includes(p.id)) set(c, { members: members.filter(id => id !== p.id), spent: [...spent, p.id] });
    send(c, p, sickBayRoom(c.player));
  }
}

// ---- answers -----------------------------------------------------------------------
const no = (reason: string): OrderResult => ({ ok: false, reason });
/** Why this answer would not do now, or null. `freed` and `boat` are for people we hold. */
export function refusal(c: Combat, answer: Answer): string | null {
  const r = c.revolt, them = membersOf(c);
  if (c.result) return 'The battle is over';
  if (!r || r.stage === 'over') return 'Nobody is asking for anything';
  if (answer === 'rest') return r.demand !== 'rest' ? `They want more than rest: they want ${WANTS[r.demand]}` : r.stage === 'rising' ? 'It is too late to talk about rest' : null;
  if (answer === 'wheel') return r.stage === 'warned' || them.length < REVOLT.group ? 'Nobody has asked for the wheel' : them.some(p => aboard(p) && fit(p)) ? null : 'None of them can steer';
  return them.some(isHeld) ? null : 'None of them is held';
}
/** The captain gives in to one thing, and that ends it. */
export function concede(c: Combat, answer: Answer): OrderResult {
  const reason = refusal(c, answer), them = membersOf(c);
  if (reason) return no(reason);
  if (answer === 'wheel') lose(c, them.find(p => aboard(p) && fit(p))!, true);
  else if (answer === 'boat') {
    const going = them.filter(isHeld);
    for (const p of c.player.crew) if (isHeld(p) && !going.includes(p)) freeAtSea(c, p.id);
    row(c, going, true);
    close(c, 'peaceful', `${names(going)} ${verb(going, 'is', 'are')} free. You gave them the boat, and they row for home.`, { answer: 'boat' });
  } else if (answer === 'freed') { for (const p of c.player.crew.filter(isHeld)) freeAtSea(c, p.id); reconsider(c); }
  else {
    const free = them.some(p => !isBound(p));
    close(c, 'peaceful', `${names(them)} ${verb(them, 'has', 'have')} your word and ${verb(them, 'rests', 'rest')}.`, { answer: 'rest', clock: free ? REVOLT.rest : null });
    for (const p of them) if (aboard(p)) send(c, p, isBound(p) ? planOf(c.player).haven : sickBayRoom(c.player));
  }
  return { ok: true };
}

// ---- saves -------------------------------------------------------------------------
const MOST = 64;
const keys = (v: object, known: readonly string[]) => Object.keys(v).every(k => known.includes(k));
const ids = (v: unknown, from: readonly string[]): v is string[] => Array.isArray(v) && v.length <= MOST && new Set(v).size === v.length && v.every(id => from.includes(id));
const said = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 120;
/** The strict reader for what the free crew brought with them. */
export function readMinds(value: unknown, crew: readonly string[]): Mind[] | null {
  if (!Array.isArray(value) || !value.length || !ids(value.map(m => m?.id), crew)) return null;
  const ok = value.every(m => keys(m, ['id', 'deep', 'sides', 'ill', 'text']) && [m.deep, m.sides, m.ill].every(b => typeof b === 'boolean') && said(m.text));
  return ok ? value.map(({ id, deep, sides, ill, text }) => ({ id, deep, sides, ill, text })) : null;
}
/** The strict reader for one of these. Null when it could not be so aboard this ship. */
export function readRevolt(c: Pick<Combat, 'player'>, value: unknown): Revolt | null {
  if (!value || typeof value !== 'object' || !keys(value, ['stage', 'demand', 'members', 'spent', 'clock', 'place', 'balked', 'blows', 'gone', 'stopped', 'outcome', 'answer', 'steward'])) return null;
  const v = value as Revolt, crew = c.player.crew.map(p => p.id), plan = planOf(c.player), over = v.stage === 'over';
  if (!STAGES.includes(v.stage) || !DEMANDS.includes(v.demand)) return null;
  if (!Array.isArray(v.gone) || v.gone.length > MOST || !v.gone.every(g => g && typeof g === 'object' && keys(g, ['id', 'name', 'story']) && said(g.id) && /^[\w:.-]+$/.test(g.id) && !g.id.startsWith('enemy-') && said(g.name) && !crew.includes(g.id))) return null;
  const gone = v.gone.map(({ id, name, story }): Gone | null => {
    if (story === undefined) return { id, name };
    const read = readStory(story, 6);
    return read && ['left', 'joined'].includes(stateOf(read)!) ? { id, name, story: read } : null;
  });
  const everyone = [...crew, ...gone.map(g => g?.id ?? '')];
  if (gone.includes(null) || new Set(everyone).size !== everyone.length || !ids(v.members, everyone) || !ids(v.spent, everyone) || v.members.some(id => v.spent.includes(id))) return null;
  const clock = v.clock === null || (typeof v.clock === 'number' && v.clock >= 0 && v.clock <= (over ? REVOLT.rest : REVOLT.warned));
  if (!clock || !Number.isInteger(v.balked) || v.balked < 0 || v.balked >= REVOLT.tries) return null;
  if (!Array.isArray(v.blows) || v.blows.length > MOST ** 2 || new Set(v.blows).size !== v.blows.length || !v.blows.every(x => { const [a, b, more] = String(x).split('|'); return more === undefined && a < b && everyone.includes(a) && everyone.includes(b); })) return null;
  if ((v.stage === 'rising') !== (v.place !== null) || (v.place !== null && ![...plan.banks, ...plan.stations.pumps, plan.haven, plan.rail, plan.helm].includes(v.place))) return null;
  if ((v.stopped !== undefined && v.stopped !== true) || (!over && !!v.stopped !== (v.stage !== 'warned'))) return null;
  // How it ended is known exactly when it is over, and nobody is gone or steering before that.
  if (over !== OUTCOMES.includes(v.outcome!) || (!over && (v.outcome !== undefined || gone.length || !v.members.length || v.members.some(id => !crew.includes(id))))) return null;
  if (v.answer !== undefined && !(ANSWERS.includes(v.answer) && v.outcome === (v.answer === 'wheel' ? 'wheel' : 'peaceful'))) return null;
  if ((v.outcome === 'peaceful' && !v.answer) || (over && v.clock !== null && v.answer !== 'rest')) return null;
  if ((v.outcome === 'wheel') !== (v.steward !== undefined) || (v.steward !== undefined && !crew.includes(v.steward))) return null;
  if (gone.length > 0 !== (v.outcome === 'boat' || v.answer === 'boat')) return null;
  return { stage: v.stage, demand: v.demand, members: [...v.members], spent: [...v.spent], clock: v.clock, place: v.place, balked: v.balked, blows: [...v.blows], gone: gone as Gone[], ...(v.stopped ? { stopped: true as const } : {}),
    ...(v.outcome === undefined ? {} : { outcome: v.outcome }), ...(v.answer === undefined ? {} : { answer: v.answer }), ...(v.steward === undefined ? {} : { steward: v.steward }) };
}
/** Whether what happened and the stories of everybody it happened to say the same. A voyage could not be read again if they did not. */
export function agrees(c: Pick<Combat, 'player' | 'revolt'>): boolean {
  const r = c.revolt, them = new Set([...r?.members ?? [], ...r?.spent ?? []]), bound = c.player.crew.filter(isBound), begun = r?.stage === 'rising' || r?.stage === 'over';
  const did = (p: Pirate, kind: 'rose' | 'turned') => p.captivity!.story.some(d => d.kind === kind && d.leg === legOf(p));
  for (const p of bound) {
    const put = them.has(p.id) && (r!.outcome === 'contested' || (r!.outcome === 'faded' && struck(r!, p.id)));
    if ((did(p, 'rose') && !(begun && them.has(p.id))) || (did(p, 'turned') && !put) || (put && isHeld(p) && !did(p, 'turned'))) return false;
  }
  if (!r) return true;
  const held = bound.filter(isHeld), left = (g: Gone) => g.story?.at(-1)!.kind;
  if ((r.outcome === 'wheel' || r.answer === 'boat') && held.length) return false;
  if (r.answer === 'freed' && (held.some(p => them.has(p.id)) || !bound.some(p => them.has(p.id)))) return false;
  return (r.steward === undefined || them.has(r.steward)) && r.gone.every(g => them.has(g.id) && (r.answer === 'boat' ? left(g) === 'left' : left(g) !== 'left'))
    && (!r.blows.length || begun) && r.blows.every(x => x.split('|').some(id => them.has(id)));
}
