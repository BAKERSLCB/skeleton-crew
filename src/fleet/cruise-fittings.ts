/**
 * What is bolted to the ship, and what lies in the hold (#75, #77). A socket is a bay of this hull that takes one kind
 * of thing; the plan of the hull decides which. Everything owned is either in a socket or among the spares, never both.
 * The engine is told only by `fitOut` in `cruise-battle.ts`.
 */
import type { Fitting } from '../explore/look';
import { HULL_PLANS, spaceName, type HullId } from '../plans';
import { canRefit, done, note, refuse, type Cruise, type Done } from './cruise';

export type Item = 'deckgun' | 'harpoon' | 'oars';
export type Ammunition = 'round' | 'chain';
export interface Loadout {
  /** What stands on each mount of the open deck, by bay. Every mount of the hull is listed. */
  mounts: Record<number, Fitting>;
  /** Whether rowing benches are fitted, by bay. */
  oars: Record<number, boolean>;
  /** What the guns are loaded with. Absent until chain shot is aboard. */
  ammunition?: Ammunition;
}
export type Spares = Record<Item, number>;
export const ITEMS: readonly Item[] = ['deckgun', 'harpoon', 'oars'];
export const AMMUNITION: readonly Ammunition[] = ['round', 'chain'];
export const ITEM_NAMES: Record<Item, { name: string; a: string; text: string }> = {
  deckgun: { name: 'Deck gun', a: 'a deck gun', text: 'A light gun for an open mount on the top deck. It needs somebody to work it.' },
  harpoon: { name: 'Harpoon', a: 'a harpoon', text: 'Holds the other ship close. It needs a mount on the top deck and somebody to work it.' },
  oars: { name: 'Rowing benches', a: 'rowing benches', text: 'Backup for torn sails. They take up a bay on the lowest deck and need rowers.' },
};

const mountsOf = (hull: HullId) => HULL_PLANS[hull].spaces.filter(s => s.row === 0 && (s.kind === 'deckgun' || s.kind === 'harpoon'));
/** Only bays the plan built for rowing. The Kestrel and the Wayward have none, and the engine refuses benches anywhere else. */
const benchesOf = (hull: HullId) => HULL_PLANS[hull].spaces.filter(s => s.kind === 'oars');
/** Every bay of this hull that takes a fitting, and what it takes. */
export const socketsOf = (hull: HullId): { bay: number; takes: Item[] }[] =>
  [...mountsOf(hull).map(s => ({ bay: s.id, takes: ['deckgun', 'harpoon'] as Item[] })), ...benchesOf(hull).map(s => ({ bay: s.id, takes: ['oars'] as Item[] }))];
/** Why this hull has no use for something, or an empty string. */
export const usable = (hull: HullId, item: Item): string => socketsOf(hull).some(s => s.takes.includes(item)) ? '' : `Nowhere to fit ${ITEM_NAMES[item].a} on this hull`;
/** She sails with the guns on her plan. The rail is bare and there are no benches: a captain pays for those. */
export const launchFittings = (hull: HullId): Loadout => ({
  mounts: Object.fromEntries(mountsOf(hull).map(s => [s.id, s.kind === 'deckgun' ? 'deckgun' : 'empty'])),
  oars: Object.fromEntries(benchesOf(hull).map(s => [s.id, false])),
});

/** The hull with what is really on it, for `spaceName`. A place is then called in harbour what it is called at sea. */
export const asFitted = ({ hull, loadout }: Pick<Cruise, 'hull' | 'loadout'>) => ({ hullClass: hull, mounts: loadout.mounts, oars: loadout.oars });
export function fittedAt({ loadout }: Pick<Cruise, 'loadout'>, bay: number): Item | null {
  const mount = loadout.mounts[bay];
  return loadout.oars[bay] ? 'oars' : mount && mount !== 'empty' ? mount : null;
}
function put({ loadout }: Cruise, bay: number, item: Item | null) {
  if (Object.hasOwn(loadout.oars, bay)) loadout.oars[bay] = item === 'oars';
  else loadout.mounts[bay] = item && item !== 'oars' ? item : 'empty';
}
const takes = (hull: HullId, bay: number, item: Item) => socketsOf(hull).some(s => s.bay === bay && s.takes.includes(item));
/** What a captain would call the place, whatever stands on it. */
export function socketName(hull: HullId, bay: number): string {
  const plan = HULL_PLANS[hull], mounts = mountsOf(hull);
  if (bay === plan.rail) return 'the rail';
  const i = mounts.findIndex(s => s.id === bay);
  return i < 0 ? `the ${spaceName({ hullClass: hull }, bay).toLowerCase()} bay` : mounts.length > 2 ? `deck mount ${i + 1}` : 'the deck mount';
}
/** Moves a spare into a socket. Whatever stood there goes into the spares. */
export function placeFitting(cruise: Cruise, item: Item, bay: number): Done {
  const here = canRefit(cruise);
  if (!here.ok) return here;
  if (!ITEMS.includes(item) || !takes(cruise.hull, bay, item)) return refuse('That does not fit there');
  const old = fittedAt(cruise, bay);
  if (old === item) return refuse('Already fitted there');
  if (cruise.spares[item] < 1) return refuse(`No spare ${ITEM_NAMES[item].name.toLowerCase()}`);
  cruise.spares[item]--; if (old) cruise.spares[old]++;
  put(cruise, bay, item);
  note(cruise, `Fitted ${ITEM_NAMES[item].a} at ${socketName(cruise.hull, bay)}.`);
  return done;
}
export function removeFitting(cruise: Cruise, bay: number): Done {
  const here = canRefit(cruise);
  if (!here.ok) return here;
  const item = fittedAt(cruise, bay);
  if (!item) return refuse('Nothing fitted there');
  cruise.spares[item]++; put(cruise, bay, null);
  note(cruise, `Took ${ITEM_NAMES[item].a} down from ${socketName(cruise.hull, bay)}.`);
  return done;
}
/** Moves a named fitting from one socket to another; what stood in the second comes back to the first. Naming it means a second tap cannot undo the first. */
export function moveFitting(cruise: Cruise, item: Item, from: number, to: number): Done {
  const here = canRefit(cruise);
  if (!here.ok) return here;
  const old = fittedAt(cruise, to);
  if (from === to || fittedAt(cruise, from) !== item) return refuse('Not fitted there');
  if (!takes(cruise.hull, to, item)) return refuse('That does not fit there');
  if (old === item) return refuse('Both are the same');
  put(cruise, from, old); put(cruise, to, item);
  note(cruise, `Moved ${ITEM_NAMES[item].a} to ${socketName(cruise.hull, to)}.`);
  return done;
}
export function chooseAmmunition(cruise: Cruise, ammunition: Ammunition): Done {
  const here = canRefit(cruise);
  if (!here.ok) return here;
  if (!AMMUNITION.includes(ammunition)) return refuse('Unknown shot');
  if (!cruise.loadout.ammunition) return refuse('No chain shot aboard');
  if (cruise.loadout.ammunition === ammunition) return refuse('Already loaded');
  cruise.loadout.ammunition = ammunition;
  return done;
}
