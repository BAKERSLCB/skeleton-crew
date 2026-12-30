/**
 * A harbour in words (#71): who and what is here, what it costs, what else that money would do, and why something
 * cannot be had. It reads the cruise and never changes it. Every `ok` and `reason` comes from the check the action
 * itself makes, so a page cannot offer what an action would refuse.
 */
import { postOf, type Trait } from '../combat';
import { hasSystem, HULL_PLANS, spaceName, type HullId } from '../plans';
import { berths, canBuy, canHire, canRest, canSail, canSalvage, coveId, COVE, spaceLeft, yardOffers, type Cruise, type Done, type Settlement } from './cruise';
import { harbourAt, LEGS, rivalAt, waters, type StopKind, type Stranger } from './cruise-chart';
import { fittedAt, ITEM_NAMES, socketName, socketsOf, type Ammunition, type Item, type Spares } from './cruise-fittings';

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
export interface HarbourView {
  leg: number; legs: number; harbour: string; gold: number;
  ship: { name: string; hull: number; maxHull: number; damaged: { room: number; name: string; health: number }[] };
  crew: number; berths: number; space: number;
  stops: StopView[];
  fittings: { sockets: SocketView[]; spares: Spares; ammunition: Ammunition | null };
  next: { waters: string; text: string; hull: HullId; hullName: string; crew: number; flagship: boolean; gunners: boolean; warnings: string[] };
  sail: { available: boolean; reason: string };
}

const SKILL: Record<Trait, string> = { Gunner: 'good at the guns', Mender: 'quick to mend', 'Witch-touched': 'good with a ward', None: 'willing to learn' };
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
    if (o.repair) return { ...shared, action: 'repair', title: `Mend ${spaceName(player, o.repair.room)}`, text: shared.settled ? 'Already put right.' : `Condition ${o.repair.health} to 100.` };
    return o.item === 'chain' ? { ...shared, action: 'buyFitting', title: 'Chain shot', text: 'Tears sails and rigging, and does less to the hull.' }
      : { ...shared, action: 'buyFitting', title: ITEM_NAMES[o.item!].name, text: ITEM_NAMES[o.item!].text };
  });
  const cove = (): OfferView[] => [{ ...base(coveId(leg), canRest(cruise)), action: 'rest', title: 'Rest here', cost: 0,
    text: `Everybody mends ${COVE.health} health and cheers up. The crew puts ${COVE.hull} hull and ${COVE.room} condition back in every room.` }];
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
  const hurt = player.crew.filter(p => p.health < 40).map(p => p.name), damaged = player.rooms.flatMap(({ health }, room) => health < 100 ? [{ room, name: spaceName(player, room), health }] : []);
  const guns = HULL_PLANS[hull].stations.cannons, warnings = [
    ...(player.hull < player.maxHull / 2 ? [`The hull is at ${player.hull} of ${player.maxHull}`] : []),
    ...(hurt.length ? [`Badly hurt: ${hurt.join(', ')}`] : []),
    ...(player.crew.some(p => postOf(p) === HULL_PLANS[hull].helm) ? [] : ['Nobody has the helm']),
    ...(player.crew.some(p => guns.includes(postOf(p))) ? [] : ['Nobody has a gun']),
  ];
  return {
    leg, legs: LEGS, harbour: here.name, gold,
    ship: { name: HULL_PLANS[hull].vessel!.name, hull: player.hull, maxHull: player.maxHull, damaged },
    crew: player.crew.length, berths: berths(cruise), space: berthsLeft, stops,
    fittings: { sockets: socketsOf(hull).map(({ bay, takes }) => ({ bay, place: socketName(hull, bay), takes, holds: fittedAt(cruise, bay) })), spares: { ...cruise.spares }, ammunition: cruise.loadout.ammunition ?? null },
    next: { waters: water.name, text: water.text, hull: rival.hull, hullName: HULL_NAMES[rival.hull], crew: rival.crew, flagship: rival.flagship, gunners: rival.gunners, warnings },
    sail: verdict(canSail(cruise)),
  };
}
export const HULL_NAMES: Record<HullId, string> = { sloop: 'sloop', brigantine: 'brigantine', frigate: 'frigate', galleon: 'galleon' };
