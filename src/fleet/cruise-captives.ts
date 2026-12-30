/**
 * Where people held aboard come from in a fleet cruise, and where they go (#78). There are two ways: a dealer in one or
 * two harbours, and the ship we have just beaten. Setting somebody free is always possible in harbour, costs nothing and
 * is never undone. Whoever is free decides for themselves whether to stay. Sailing without a word sets every survivor ashore.
 *
 * What somebody held does at sea, and what they have against us, is in `../captives.ts`.
 */
import { grievance, grievancesOf, isBound, isHeld, lot, minding, naming, tell, type Deed, type DeedKind } from '../captives';
import { clamp, type Combat, type Pirate } from '../combat';
import { CAPTAIN, ensureRecords, remember } from '../crew-memory';
import { HULL_PLANS } from '../plans';
import { berths, done, first, inHarbour, note, open, openPost, purse, recorder, refuse, sailor, spaceLeft, type Cruise, type Done, type Survivor } from './cruise';
import { dealerAt, FEE, herHand, LEGS, type DealerPerson, type Stranger } from './cruise-chart';

export const HOLDING = {
  /** How likely one of hers is to sign on with whoever sank her. */
  join: .3,
  /** How likely somebody we held is to stay once free, before what they have against us comes off it. It is never certain. */
  stay: .5,
  /** Morale. What each leg held costs them, and what it costs a free hand to sail with one person held. Every further one costs it again. */
  held: 6, deep: 6, some: 3,
  /** What a survivor who was pulled out of the water has left. */
  water: 20,
} as const;

export const heldAboard = (cruise: Cruise): Pirate[] => cruise.player.crew.filter(isHeld);

// ---- who is here -------------------------------------------------------------------
export interface Rescued extends Survivor { offer: string; person: Stranger }
export const finOffer = (leg: number, index: number) => `${leg}:fin:${index}`;
const indexOf = (s: Survivor) => Number(s.id.split('-')[2]);
const known = (cruise: Cruise, s: Survivor): Rescued => ({ ...s, offer: finOffer(cruise.leg, indexOf(s)), person: { ...herHand(cruise.seed, cruise.leg - 1, indexOf(s)), health: s.health } });
/** Everyone off the last ship who still waits for a word, with who they are. */
export const survivorsAt = (cruise: Cruise): Rescued[] => cruise.survivors.map(s => known(cruise, s));
const waiting = (cruise: Cruise, id: string) => { const s = cruise.survivors.find(q => finOffer(cruise.leg, indexOf(q)) === id); return s && known(cruise, s); };
const dealt = (cruise: Cruise, id: string): DealerPerson | undefined => dealerAt(cruise.seed, cruise.leg).find(d => d.id === id);
const nobody = () => refuse('Nobody here by that name');
const berth = (cruise: Cruise): Done => spaceLeft(cruise) > 0 ? done : refuse(`No berth free: all ${berths(cruise)} are taken`);

/** Whether the dealer can be paid for this person now, and set them free. It needs no berth. */
export const canRansom = (cruise: Cruise, id: string): Done => first(() => open(cruise, id), () => {
  const d = dealt(cruise, id);
  return d ? purse(cruise, d.price) : nobody();
});
export const canWalkAway = (cruise: Cruise, id: string): Done => first(() => open(cruise, id), () => dealt(cruise, id) ? done : nobody());
export const canPutAshore = (cruise: Cruise, id: string): Done => first(() => open(cruise, id), () => waiting(cruise, id) ? done : nobody());
/** Whether we can ask: they would want a berth, and what any hand is paid to sign on. */
export const canAsk = (cruise: Cruise, id: string): Done => first(() => canPutAshore(cruise, id), () => berth(cruise), () => purse(cruise, FEE.hand));
/** Whether this person could be kept aboard against their will: a berth, and the dealer's price if there is one. */
export const canHold = (cruise: Cruise, id: string): Done => first(() => dealt(cruise, id) ? canRansom(cruise, id) : canPutAshore(cruise, id), () => berth(cruise));
export const canFree = (cruise: Cruise, id: string): Done => first(() => inHarbour(cruise), () => heldAboard(cruise).some(p => p.id === id) ? done : refuse('Nobody holds them'));

// ---- what the crew make of it ------------------------------------------------------
const crewOf = (cruise: Cruise) => cruise.player.crew.filter(p => !isBound(p));
const remembers = (cruise: Cruise, id: string, kind: 'saw-held' | 'saw-freed') => !!cruise.memory.crew.find(r => r.id === id)?.memories.some(m => m.kind === kind && m.arrival === cruise.leg);
/** Once a harbour, however many are set free: it is not a way to be liked. */
function sawFreed(cruise: Cruise, person: Pick<Pirate, 'id'>) {
  for (const p of crewOf(cruise)) if (p.id !== person.id && !remembers(cruise, p.id, 'saw-freed')) remember(recorder(cruise), p.id, 'saw-freed', person.id);
}
/** People off the same ship know each other, whatever we call them. */
function meetAgain(cruise: Cruise, id: string) {
  const ship = /^fin-\d-/.exec(id)?.[0];
  if (ship) for (const p of cruise.player.crew) if (p.id !== id && p.id.startsWith(ship)) { remember(recorder(cruise), id, 'old-shipmates', p.id); remember(recorder(cruise), p.id, 'old-shipmates', id); }
}

// ---- coming aboard -----------------------------------------------------------------
function comeAboard(cruise: Cruise, person: Stranger, deed?: DeedKind) {
  const story: Deed[] = deed ? [{ kind: deed, leg: cruise.leg }] : [];
  cruise.player.crew.push(sailor({ ...person, ...(deed ? { captivity: { state: 'held', story, strain: 0 } } : {}) }, deed ? HULL_PLANS[cruise.hull].haven : openPost(cruise, person.trait)));
  ensureRecords(cruise);
  meetAgain(cruise, person.id);
}
const settleSurvivor = (cruise: Cruise, s: Rescued, how: 'freed' | 'joined' | 'held') => { cruise.settled[s.offer] = how; cruise.survivors = cruise.survivors.filter(q => q.id !== s.id); };

/** Pays the dealer and lets the person go. */
export function ransom(cruise: Cruise, id: string): Done {
  const check = canRansom(cruise, id);
  if (!check.ok) return check;
  const { person, price } = dealt(cruise, id)!;
  cruise.gold -= price; cruise.settled[id] = 'freed';
  sawFreed(cruise, person);
  note(cruise, `Paid the dealer ${price} gold for ${person.name}, who is free and went ashore.`);
  return done;
}
/** Leaves this person with the dealer. */
export function walkAway(cruise: Cruise, id: string): Done {
  const check = canWalkAway(cruise, id);
  if (!check.ok) return check;
  cruise.settled[id] = 'declined';
  note(cruise, `Left ${dealt(cruise, id)!.person.name} with the dealer.`);
  return done;
}
export function putAshore(cruise: Cruise, id: string): Done {
  const check = canPutAshore(cruise, id);
  if (!check.ok) return check;
  const s = waiting(cruise, id)!;
  settleSurvivor(cruise, s, 'freed');
  note(cruise, `Put ${s.person.name} ashore, free.`);
  return done;
}
/** What this person would say to being asked. The seed settles it, so asking after a reload gets the same answer. */
export const wouldJoin = (cruise: Pick<Cruise, 'seed'>, id: string) => lot(`${cruise.seed}:${id}:join`) < HOLDING.join;
const YES = ['“I have nowhere to be. I will sign.”', '“You did not have to see us off her. I will sign.”', '“Pay me what you pay them and I am yours to the next port, and maybe after.”'] as const;
const NO = ['“No. I had friends aboard her.”', '“I have had enough of ships.”', '“You sank my home this morning. No.”', '“There is somebody waiting for me. No.”'] as const;
const words = <T>(key: string, from: readonly T[]): T => from[Math.floor(lot(`${key}:words`) * from.length)];
/** Asks somebody off the beaten ship to sign on, like anybody else and for the same money. A no is a no: they go ashore free. */
export function ask(cruise: Cruise, id: string): Done & { said?: string } {
  const check = canAsk(cruise, id);
  if (!check.ok) return check;
  const s = waiting(cruise, id)!, yes = wouldJoin(cruise, s.id), said = words(`${cruise.seed}:${s.id}`, yes ? YES : NO);
  settleSurvivor(cruise, s, yes ? 'joined' : 'freed');
  if (yes) {
    cruise.gold -= FEE.hand;
    comeAboard(cruise, s.person);
    if (s.water) remember(recorder(cruise), s.person.id, 'rescued');
  }
  note(cruise, `${s.person.name}: ${said} ${yes ? `Signed on for ${FEE.hand} gold.` : 'Went ashore, free.'}`);
  return { ok: true, said };
}
/** Keeps somebody aboard against their will. */
export function hold(cruise: Cruise, id: string): Done {
  const check = canHold(cruise, id);
  if (!check.ok) return check;
  const d = dealt(cruise, id), s = waiting(cruise, id), { person } = (d ?? s)!;
  if (d) { cruise.gold -= d.price; cruise.settled[id] = 'held'; } else settleSurvivor(cruise, s!, 'held');
  comeAboard(cruise, person, d ? 'bought' : 'taken');
  remember(recorder(cruise), person.id, 'held', CAPTAIN);
  for (const p of crewOf(cruise)) remember(recorder(cruise), p.id, 'saw-held', person.id);
  note(cruise, d ? `Paid the dealer ${d.price} gold for ${person.name}, who is held aboard and did not agree to it.` : `${person.name} is held aboard and did not agree to it.`);
  return done;
}

// ---- going free --------------------------------------------------------------------
/**
 * How likely this person is to stay of their own accord, 0 to `HOLDING.stay`. Only how they were treated counts. Nobody
 * stays who has not been to sea with us, or holding somebody for a minute would be a way to hire them after a no, for nothing.
 */
export const stayChance = (story: readonly Deed[]) => story.some(d => d.kind === 'sailed') ? Math.max(0, HOLDING.stay - grievance(story) / 100) : 0;
/** What they say in the harbour where they are free. The seed settles it. */
export const wouldStay = (cruise: Pick<Cruise, 'seed'>, id: string, story: readonly Deed[]) => lot(`${cruise.seed}:${id}:stay`) < stayChance(story);
const LEAVES: Partial<Record<DeedKind, string>> = {
  turned: '“We stood up and you put us down again. I am going.”',
  bought: '“You paid for me. You do not get to be thanked for it.”', taken: '“You beat her. That never made me yours. I am going.”', sailed: '“You took me out there again. I am going.”',
  worked: '“I did your work. Do it yourself now.”', refused: '“I told you no. You heard me and kept me. I am going.”', hurt: '“I bled for this ship and it was never mine. I am going.”', mourned: '“One of us did not get to walk off. I will.”',
};
const STAYS = ['“I am not staying for you. I like some of them. I will sign.”', '“Nobody ordered me to say this. I will stay a while.”', '“I would rather choose this deck than somebody else’s. I will stay.”'] as const;
/** Takes somebody free off the crew list. Their story goes with their name into `ashore`. */
function leave(cruise: Cruise, p: Pirate) {
  cruise.player.crew = cruise.player.crew.filter(q => q !== p);
  cruise.memory.crew = cruise.memory.crew.filter(r => r.id !== p.id);
  cruise.ashore.push({ id: p.id, name: p.name, story: [...p.captivity!.story, { kind: 'left', leg: cruise.leg }] });
}
/** Somebody free, in harbour, says what they want and does it. */
function decide(cruise: Cruise, p: Pirate): string {
  const { story } = p.captivity!, stays = wouldStay(cruise, p.id, story), said = stays ? words(`${cruise.seed}:${p.id}`, STAYS) : LEAVES[grievancesOf(story)[0].cause]!;
  if (stays) { tell(p, 'joined', { leg: cruise.leg }); p.post = p.room = p.destination = openPost({ ...cruise, player: { ...cruise.player, crew: cruise.player.crew.filter(q => q !== p) } }, p.trait); } else leave(cruise, p);
  note(cruise, `${p.name}: ${said} ${stays ? 'Stays, as one of the crew.' : 'Went ashore, free.'}`);
  return said;
}
/** Sets somebody we hold free, here and now. */
export function setFree(cruise: Cruise, id: string): Done & { said?: string } {
  const check = canFree(cruise, id);
  if (!check.ok) return check;
  const p = heldAboard(cruise).find(q => q.id === id)!;
  tell(p, 'freed', { leg: cruise.leg });
  remember(recorder(cruise), id, 'freed', CAPTAIN);
  sawFreed(cruise, p);
  return { ok: true, said: decide(cruise, p) };
}

// ---- to sea and back ---------------------------------------------------------------
/** Before the anchor comes up: whoever nobody spoke for goes ashore free, and whoever is held is taken along. */
export function castOff(cruise: Cruise) {
  const left = survivorsAt(cruise), held = heldAboard(cruise);
  for (const s of left) settleSurvivor(cruise, s, 'freed');
  if (left.length) note(cruise, `Put ${naming(left.map(s => s.person.name))} ashore, free.`);
  if (!held.length) return;
  const all = cruise.player.crew;
  for (const p of crewOf(cruise)) {
    const { deep } = minding(p, all, cruise.memory)!;
    p.morale = clamp(p.morale - (deep ? HOLDING.deep : HOLDING.some) * held.length, 0, 100);
    if (!remembers(cruise, p.id, 'saw-held')) remember(recorder(cruise), p.id, 'saw-held', held[0].id);
  }
  for (const p of held) { tell(p, 'sailed', { leg: cruise.leg }); p.morale = clamp(p.morale - HOLDING.held, 0, 100); }
  note(cruise, `Sailed with ${naming(held.map(p => p.name))} held aboard.`);
}
/**
 * Who comes off the beaten ship. Everybody on their feet gets away from her; whoever is down needs one of our hands to
 * pull them out, once our own are seen to. The rest drown.
 */
export function pickUp(cruise: Cruise, c: Combat, spare: number): Survivor[] {
  const { leg, seed } = cruise, people = c.enemy.crew.map((p, i) => ({ p, ...herHand(seed, leg, i) })), up = people.filter(q => q.p.health > 0), down = people.filter(q => q.p.health <= 0), out = down.slice(0, spare), drowned = down.slice(spare);
  if (up.length || out.length) note(cruise, [up.length ? `${naming(up.map(q => q.name))} got off her.` : '', out.length ? `We pulled ${naming(out.map(q => q.name))} out of the water.` : '', leg === LEGS ? 'We put them ashore, free.' : ''].filter(Boolean).join(' '));
  if (drowned.length) note(cruise, `Drowned with her: ${naming(drowned.map(q => q.name))}.`);
  return leg === LEGS ? [] : people.filter(q => up.includes(q) || out.includes(q)).map(q => ({ id: q.id, health: q.p.health > 0 ? Math.max(1, Math.min(100, Math.round(q.p.health))) : HOLDING.water, water: q.p.health <= 0 }));
}
/** In harbour again: whoever was set free at sea says what they want. */
export function landFreed(cruise: Cruise) {
  for (const p of cruise.player.crew.filter(q => q.captivity?.state === 'freed')) { remember(recorder(cruise), p.id, 'freed', CAPTAIN); sawFreed(cruise, p); decide(cruise, p); }
}
/** Nobody is held after the last page. */
export function letGo(cruise: Cruise) {
  const bound = cruise.player.crew.filter(isBound);
  for (const p of bound) { if (isHeld(p)) tell(p, 'freed', { leg: cruise.leg }); leave(cruise, p); }
  if (bound.length) note(cruise, `${naming(bound.map(p => p.name))} went ashore, free.`);
}
