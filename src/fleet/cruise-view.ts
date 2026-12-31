/**
 * A harbour in words (#71): who and what is here, what it costs, what else that money would do, and why something
 * cannot be had. It reads the cruise and never changes it. Every `ok` and `reason` comes from the check the action
 * itself makes, so a page cannot offer what an action would refuse.
 */
import { grievancesOf, isBound, isHeld, minding, unrest, type Unrest } from '../captives';
import { postOf, type Trait } from '../combat';
import { hasSystem, HULL_PLANS, spaceName, type HullId } from '../plans';
import { hasChest } from '../cargo-raid';
import { berths, canBuy, canHire, canRest, canSail, canSalvage, coveId, COVE, spaceLeft, yardOffers, type Cruise, type Done, type Settlement } from './cruise';
import { canAsk, canHold, canPutAshore, canRansom, canWalkAway, survivorsAt } from './cruise-captives';
import { dealerAt, FEE, harbourAt, herHand, LEGS, rivalAt, waters, type StopKind, type Stranger } from './cruise-chart';
import { asFitted, fittedAt, ITEM_NAMES, socketName, socketsOf, type Ammunition, type Item, type Spares } from './cruise-fittings';

export interface OfferView {
  id: string;
  /** The action that takes it: `hire`, `repair`, `buyFitting` or `rest`. People can also be sent away with `decline`. */
  action: 'hire' | 'repair' | 'buyFitting' | 'rest';
  title: string; text: string; cost: number;
  /** For people: what they are good at, and how they are. */
  person?: { id: string; name: string; trait: Trait; skill: string; condition: string; health: number };
  /** Gold from a wreck with `takeSalvage` instead of its survivor, and whether that can be had. It needs no berth, so it can be open when `available` is not. */
  salvage?: number; canSalvage?: { available: boolean; reason: string };
  /** What this one rules out, or puts out of reach at this harbour. */
  competes: string[];
  available: boolean; reason: string;
  /** Settled offers stay where they were, so buying something does not shuffle the harbour under the thumb. */
  settled: Settlement | null;
}
export interface StopView { kind: StopKind; title: string; text: string; offers: OfferView[] }
export interface SocketView { bay: number; place: string; takes: Item[]; holds: Item | null }
/** What can be done about somebody who is not free: `cruise-captives.ts` has an action for each. */
export type CaptiveChoice = 'ransom' | 'walkAway' | 'putAshore' | 'ask' | 'hold';
export interface ChoiceView { id: CaptiveChoice; label: string; cost: number;
  /** What comes of it, said before it is done. */
  means: string; available: boolean; reason: string }
/** Somebody a dealer holds, or somebody off the ship we beat (#78). */
export interface CaptiveView { id: string; from: 'dealer' | 'fin'; person: NonNullable<OfferView['person']>; text: string; cost: number; choices: ChoiceView[]; settled: Settlement | null }
/** Somebody held aboard now, and what they have against us, heaviest first. */
export interface HeldView { id: string; name: string; since: number; grievances: string[] }
export interface HarbourView {
  leg: number; legs: number; harbour: string; gold: number;
  ship: { name: string; hull: number; maxHull: number; damaged: { room: number; name: string; health: number }[] };
  crew: number; berths: number; space: number;
  stops: StopView[];
  /** Apart from what is for sale: these are people. `held` are those aboard, and each can be set free here at no cost. */
  captives: { dealer: CaptiveView[]; survivors: CaptiveView[]; held: HeldView[]; unrest: Unrest };
  fittings: { sockets: SocketView[]; spares: Spares; ammunition: Ammunition | null };
  next: { waters: string; text: string; hull: HullId; hullName: string; crew: number; flagship: boolean; gunners: boolean; warnings: string[]; chest: boolean };
  sail: { available: boolean; reason: string };
}

const SKILL: Record<Trait, string> = { Gunner: 'good at the guns', Mender: 'quick to mend', 'Witch-touched': 'good with a ward', Cutthroat: 'deadly aboard an enemy', None: 'willing to learn' };
/** What somebody is good at, and whether this hull has any use for it. */
export const skillText = (hull: HullId, trait: Trait) =>
  `${SKILL[trait]}${trait === 'Witch-touched' && !hasSystem({ hullClass: hull }, 'ward') ? ', but this ship has none' : ''}`;
export const conditionText = (health: number, morale: number) =>
  `${health >= 90 ? 'fit' : health >= 65 ? 'a little hurt' : health >= 40 ? 'hurt' : 'badly hurt'}, ${morale >= 70 ? 'in good spirits' : morale >= 50 ? 'steady' : morale >= 35 ? 'low' : 'close to giving up'}`;

const STOPS: Record<StopKind, { title: string; text: string }> = {
  tavern: { title: 'The tavern', text: 'A few people here would rather be somewhere else.' },
  wreck: { title: 'A wreck on the bar', text: 'Somebody is still aboard, and so is some of the cargo. The tide leaves time for one.' },
  yard: { title: 'The yard', text: 'Timber, tar and second-hand iron.' },
  cove: { title: 'A quiet cove', text: 'Still water and nobody asking questions.' },
};
const about = (p: Stranger, hull: HullId) => ({ id: p.id, name: p.name, trait: p.trait, skill: skillText(hull, p.trait), condition: conditionText(p.health, p.morale), health: p.health });
const verdict = (d: Done) => ({ available: d.ok, reason: d.ok ? '' : d.reason });

/** Who is here that is not free, and what each choice comes to. The free crew who would mind most are named beforehand. */
function captivesOf(cruise: Cruise): HarbourView['captives'] {
  const { seed, leg, hull, settled, player, memory } = cruise, space = spaceLeft(cruise), mine = (id: string) => Object.hasOwn(settled, id) ? settled[id] : null;
  const imagined = { id: '', captivity: { state: 'held' as const, story: [], strain: 0 } };
  const minds = (id: string) => player.crew.flatMap(p => { const m = minding(p, [...player.crew, { ...player.crew[0], ...imagined, id }], memory); return m?.deep ? [`${p.name} ${m.text}.`] : []; }).slice(0, 2);
  const choice = (id: CaptiveChoice, label: string, cost: number, means: string, check: Done): ChoiceView => ({ id, label, cost, means, ...verdict(check) });
  const holding = (id: string) => { const named = minds(id); return ['They never agreed to it. They take a berth, work slower than a free hand and can refuse.', ...(named.length ? named : ['Nobody in the crew likes it.'])].join(' '); };
  const survivor = (offer: string, person: Stranger, how: string): CaptiveView => ({ id: offer, from: 'fin', person: { ...about(person, hull), skill: how }, text: person.line, cost: 0, settled: mine(offer), choices: [
    choice('putAshore', 'Put ashore', 0, 'They go free, at no cost, now or when we sail.', canPutAshore(cruise, offer)),
    choice('ask', 'Ask to join', FEE.hand, `They may say no, and then they go free. If they sign on they want ${FEE.hand} gold and a berth, like any hand.`, canAsk(cruise, offer)),
    choice('hold', 'Hold aboard', 0, holding(person.id), canHold(cruise, offer)),
  ] });
  const waiting = survivorsAt(cruise).map(s => survivor(s.offer, s.person, s.water ? 'pulled out of the water' : 'got off her on their feet'));
  // Settled ones keep their row until we sail, so the list does not move under the thumb.
  const done = Object.keys(settled).flatMap(id => {
    const index = id.startsWith(`${leg}:fin:`) ? Number(id.split(':')[2]) : -1;
    if (index < 0) return [];
    const person = herHand(seed, leg - 1, index);
    return [survivor(id, { ...person, health: player.crew.find(p => p.id === person.id)?.health ?? 100 }, 'off the Black Fin')];
  });
  return {
    dealer: dealerAt(seed, leg).map(({ id, person, price }): CaptiveView => ({ id, from: 'dealer', person: about(person, hull), text: person.line, cost: price, settled: mine(id), choices: [
      choice('ransom', 'Pay and set free', price, 'They walk off the quay free. It needs no berth.', canRansom(cruise, id)),
      choice('walkAway', 'Walk away', 0, 'They stay with the dealer.', canWalkAway(cruise, id)),
      choice('hold', 'Pay and hold', price, holding(person.id), canHold(cruise, id)),
    ] })),
    survivors: [...waiting, ...done].sort((a, b) => Number(a.id.split(':')[2]) - Number(b.id.split(':')[2])),
    held: player.crew.filter(isHeld).map(p => ({ id: p.id, name: p.name, since: p.captivity!.story[0].leg, grievances: grievancesOf(p.captivity!.story).map(g => g.text) })),
    unrest: unrest(player.crew, memory),
  };
}

/** Kept short: at most this many rivals for the same coin are named. */
const RIVALS = 3;
export function harbourView(cruise: Cruise): HarbourView | null {
  if (cruise.phase !== 'harbour') return null;
  const { seed, leg, hull, gold, player, settled } = cruise, here = harbourAt(seed, leg), rival = rivalAt(seed, leg, hull), water = waters(seed, leg);
  const base = (id: string, check: Done) => ({ id, competes: [] as string[], settled: Object.hasOwn(settled, id) ? settled[id] : null, ...verdict(check) });
  const people = (stop: 'tavern' | 'wreck') => here.people.filter(m => m.stop === stop).map((m): OfferView => ({
    ...base(m.id, canHire(cruise, m.id)), action: 'hire', title: m.person.name, text: m.person.line, cost: m.fee, person: about(m.person, hull), ...(stop === 'wreck' ? { salvage: m.salvage, canSalvage: verdict(canSalvage(cruise, m.id)) } : {}),
  }));
  const yard = (): OfferView[] => yardOffers(cruise).map(o => {
    const shared = { ...base(o.id, canBuy(cruise, o.id)), cost: o.price };
    if (o.repair && 'hull' in o.repair) return { ...shared, action: 'repair', title: 'Timber for the hull', text: shared.settled ? 'Already nailed on.' : `Hull ${player.hull} to ${player.hull + o.repair.hull} of ${player.maxHull}.` };
    if (o.repair) return { ...shared, action: 'repair', title: `Mend ${spaceName(asFitted(cruise), o.repair.room)}`, text: shared.settled ? 'Already put right.' : `Condition ${o.repair.health} to 100.` };
    return o.item === 'chain' ? { ...shared, action: 'buyFitting', title: 'Chain shot', text: 'Tears sails, which slows her. Does less to the hull.' }
      : { ...shared, action: 'buyFitting', title: ITEM_NAMES[o.item!].name, text: ITEM_NAMES[o.item!].text };
  });
  const cove = (): OfferView[] => [{ ...base(coveId(leg), canRest(cruise)), action: 'rest', title: 'Rest here', cost: 0,
    text: `Everyone mends ${COVE.health} and cheers up. Hull +${COVE.hull}, every room +${COVE.room}.` }];
  const stops = here.stops.map((kind): StopView => ({ kind, ...STOPS[kind], offers: kind === 'yard' ? yard() : kind === 'cove' ? cove() : people(kind) }));

  // What each choice costs in other choices: money spent twice, the last berth, or the other half of a wreck.
  const open = stops.flatMap(s => s.offers).filter(o => o.available), berthsLeft = spaceLeft(cruise);
  for (const o of open) {
    if (o.salvage) o.competes.push(`${o.salvage} gold of salvage`);
    const wanted = open.filter(q => q !== o && ((q.cost > 0 && o.cost > 0 && q.cost <= gold && q.cost > gold - o.cost) || (berthsLeft === 1 && !!o.person && !!q.person)));
    // People and repairs matter before ironwork, and dear things before cheap ones.
    const rank = (q: OfferView) => (q.person ? 0 : q.action === 'repair' ? 1 : 2);
    o.competes.push(...wanted.sort((a, b) => rank(a) - rank(b) || b.cost - a.cost).slice(0, RIVALS).map(q => q.title));
  }
  const captives = captivesOf(cruise), hurt = player.crew.filter(p => p.health < 40).map(p => p.name), damaged = player.rooms.flatMap(({ health }, room) => health < 100 ? [{ room, name: spaceName(asFitted(cruise), room), health }] : []);
  const guns = HULL_PLANS[hull].stations.cannons, warnings = [
    ...(player.hull < player.maxHull / 2 ? [`The hull is at ${player.hull} of ${player.maxHull}`] : []),
    ...(hurt.length ? [`Badly hurt: ${hurt.join(', ')}`] : []),
    ...(player.crew.some(p => postOf(p) === HULL_PLANS[hull].helm) ? [] : ['Nobody has the helm']),
    ...(player.crew.some(p => !isBound(p) && guns.includes(postOf(p))) ? [] : ['Nobody has a gun']),
    ...(captives.held.length ? [`Held aboard: ${captives.held.map(p => p.name).join(', ')}. Unrest ${captives.unrest.score} of 100`] : []),
  ];
  return {
    leg, legs: LEGS, harbour: here.name, gold,
    ship: { name: HULL_PLANS[hull].vessel!.name, hull: player.hull, maxHull: player.maxHull, damaged },
    crew: player.crew.length, berths: berths(cruise), space: berthsLeft, stops, captives,
    fittings: { sockets: socketsOf(hull).map(({ bay, takes }) => ({ bay, place: socketName(hull, bay), takes, holds: fittedAt(cruise, bay) })), spares: { ...cruise.spares }, ammunition: cruise.loadout.ammunition ?? null },
    next: { waters: water.name, text: water.text, hull: rival.hull, hullName: HULL_NAMES[rival.hull], crew: rival.crew, flagship: rival.flagship, gunners: rival.gunners, warnings, chest: hasChest(leg) },
    sail: verdict(canSail(cruise)),
  };
}
export const HULL_NAMES: Record<HullId, string> = { sloop: 'sloop', brigantine: 'brigantine', frigate: 'frigate', galleon: 'galleon' };
