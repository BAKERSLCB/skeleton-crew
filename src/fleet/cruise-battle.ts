/**
 * Between a cruise and its battles (#71). `toBattle` makes the fight a cruise is waiting for and `settle` folds the
 * finished one back in, once. The cruise is not touched while the fight goes on: from the same harbour the same
 * battle opens every time, and `resumeBattle` carries on from a checkpoint only if it is of that very battle.
 */
import { restoreBattle } from '../battle-save';
import { CARGO, carrier, hasChest } from '../cargo-raid';
import { isBound, isHeld, naming, tell } from '../captives';
import { seeded, step, type Combat, type Pirate, type Ship } from '../combat';
import { recordBattle, recordLowMorale, remember } from '../crew-memory';
import { beginCues } from '../cues';
import { createFleetCombat, watchPosts } from '../fleet-battle';
import { createHelm, escapeText } from '../helm';
import { HULL_PLANS } from '../plans';
import { openPlan } from '../rival';
import { REWARDS } from '../run';
import { done, note, PRICES, recorder, refuse, sailor, type Cruise, type Done, type Lost } from './cruise';
import { landFreed, letGo, pickUp } from './cruise-captives';
import { herNames, LEGS, rivalAt, waters } from './cruise-chart';
import type { Loadout, Spares } from './cruise-fittings';
import { mindsOf, recordRevolt, rowedAway, walkOff } from './cruise-revolt';

/** A checkpoint of a cruise battle has a place of its own, away from the single fleet battle's. Clear it when a cruise starts and when a battle is settled. */
export const CRUISE_BATTLE_KEY = 'skeleton-crew.fleet-cruise-battle';

/**
 * How far off she is when she means to board (#81): out of hook range, so that her card can be read and answered. One that
 * stands off still opens at `START_GAP`. From here she would have the range she wants, and that costs a Wayward half her voyages.
 */
export const RAID_GAP = 900;
/** What is found aboard her after a win, by leg. Everything else a win brings is the same each time. */
export interface Spoils { name: string; gold: number; text: string; spare?: keyof Spares; chain?: true; heal?: true; hull?: number }
export const SPOILS: readonly Spoils[] = [
  { name: 'The Black Fin’s purse', gold: 45, text: 'Small coin, and a list of who she meant to spend it on.' },
  { name: 'A locker of chain shot', gold: 45, chain: true, text: 'Chain shot for the guns.' },
  { name: 'A crated deck gun', gold: 50, spare: 'deckgun', text: 'A deck gun for the spares.' },
  { name: 'Her surgeon’s chest', gold: 60, heal: true, text: 'Everybody is patched up.' },
  { name: 'A deck cargo of oak', gold: 70, hull: 60, text: 'Timber for up to 60 hull.' },
  { name: 'The Black Fin’s own flag', gold: 120, text: 'It will never fly again.' },
];
/** How many who are down each person on their feet can carry to safety when the guns stop. The rest die where they fell. */
export const CARRY = { hand: 1, mender: 2, health: 20 } as const;

type Fitted = Ship & { mounts?: Loadout['mounts']; oars?: Loadout['oars']; ammo?: Loadout['ammunition'] };
/** The one place the engine hears about fittings. It must run before the battle is made, which is when the guns are mounted. */
export function fitOut(ship: Fitted, { mounts, oars, ammunition }: Loadout) {
  ship.mounts = { ...mounts }; ship.oars = { ...oars };
  if (ammunition) ship.ammo = ammunition;
}
/** The battle this cruise is waiting for, from its opening, or null when it is waiting for none. */
export function toBattle(cruise: Cruise): Combat | null {
  if (cruise.phase !== 'sea' || !cruise.battle) return null;
  const { hull, crew, gunners } = rivalAt(cruise.seed, cruise.leg, cruise.hull), player = structuredClone(cruise.player), rooms = player.rooms.map(r => ({ ...r }));
  fitOut(player, cruise.loadout);
  const c = createFleetCombat(player, { enemy: hull, enemyCrew: crew, rng: seeded(cruise.battle.seed), battleId: cruise.battle.id, raid: hasChest(cruise.leg) });
  if (c.rival!.tactic === 'board') { c.helm = { ...createHelm(), gap: RAID_GAP }; openPlan(c); }
  // A battle opens with a sound ship. This one sails as she left harbour.
  player.rooms = rooms; c.ghost = gunners;
  // Whoever comes off her afterwards is somebody, so they are from the start (#78).
  const hers = herNames(cruise.seed, cruise.leg);
  c.enemy.crew.forEach((p, i) => { p.name = hers[i]; });
  const minds = mindsOf(cruise);
  if (minds.length) c.minds = minds;
  beginCues(c);
  return c;
}
export function resumeBattle(cruise: Cruise, checkpoint: string | null): Combat | null {
  const opening = toBattle(cruise);
  if (!opening) return null;
  const saved = restoreBattle(checkpoint);
  return saved.status === 'ok' && saved.combat.battleId === cruise.battle!.id && manned(cruise, saved.combat) ? saved.combat : opening;
}
/** Everybody's story so far is the one they sailed with, and what happened since comes after it. */
const told = (cruise: Cruise, c: Combat) => cruise.player.crew.every(({ id, captivity }) => {
  const was = captivity?.story, now = c.player.crew.find(p => p.id === id)?.captivity?.story ?? c.revolt?.gone.find(g => g.id === id)?.story;
  return !was === !now && (was ?? []).every((d, n) => JSON.stringify(d) === JSON.stringify(now![n])) && (now ?? []).slice(was?.length).every(d => d.leg === cruise.leg);
});
/** The same hull, as whole as she sailed, with the same people aboard, but for those who have left her in the boat (#79), and of the same mind. */
function manned(cruise: Cruise, c: Combat): boolean {
  // Older checkpoints can finish the leg without a chest. A standalone raid can never settle a voyage.
  if (c.raid && (c.raid.kind !== 'bonus' || !hasChest(cruise.leg))) return false;
  const gone = new Set(c.revolt?.gone.map(g => g.id)), sailed = cruise.player.crew;
  return c.player.hullClass === cruise.hull && c.ledger?.startHull === cruise.player.hull && c.player.crew.map(p => p.id).join() === sailed.filter(p => !gone.has(p.id)).map(p => p.id).join()
    && sailed.filter(p => gone.has(p.id)).length === gone.size && told(cruise, c) && JSON.stringify(c.minds ?? []) === JSON.stringify(mindsOf(cruise));
}

/** How many the crew who are on their feet can carry between them. Nobody held is asked to. */
const carriers = (aboard: Pirate[]) => aboard.filter(p => p.health > 0 && !isBound(p)).reduce((sum, p) => sum + (p.trait === 'Mender' ? CARRY.mender : CARRY.hand), 0);
/** Everyone down, in crew order, whom nobody was left to carry. */
const fallen = (aboard: Pirate[]): Pirate[] => aboard.filter(p => p.health <= 0).slice(carriers(aboard));
/** The wheel and the main battery never stay without an owner while somebody could have them. Whoever has the least to lose takes them. */
function passWatch(cruise: Cruise) {
  const { crew } = cruise.player, vital = watchPosts(cruise.hull, 2);
  for (const post of vital) {
    if (crew.some(p => p.post === post)) continue;
    const next = [...crew].reverse().find(p => !isBound(p) && !vital.includes(p.post!));
    if (next) next.post = next.room = next.destination = post;
  }
}
const names = (people: { name: string }[]) => naming(people.map(p => p.name));
const whole = (n: number, low: number, high: number) => Math.max(low, Math.min(high, Math.round(n)));

/**
 * Folds a finished battle back in. It must be the one this cruise waits for, so a result can be handed over any
 * number of times and counts once. The battle itself is left as it was.
 */
export function settle(cruise: Cruise, c: Combat): Done {
  const { battle, leg } = cruise;
  if (cruise.phase !== 'sea' || !battle) return refuse('No battle to settle');
  if (c.battleId !== battle.id || !manned(cruise, c)) return refuse('Not the battle we are waiting for');
  if (!c.result) return refuse('The battle is not over');
  const won = c.result === 'win', place = waters(cruise.seed, leg).name, gone = new Set(won ? [] : c.helm!.leftBehind.filter(p => p.faction === 'player').map(p => p.id));
  const aboard = c.player.crew.filter(p => !gone.has(p.id)), dead = fallen(aboard);
  rowedAway(cruise, c);
  if (c.result === 'lose' || c.player.hull <= 0) {
    // What was settled before she sank was settled, and somebody may be alive because of it.
    if (c.revolt?.outcome) recordRevolt(cruise, c);
    return finish(cruise, 'lost', `The ${ship(cruise)} went down in ${place} with all hands.`, true);
  }

  const { player } = cruise, spoils = won ? SPOILS[leg - 1] : null, lift = won ? REWARDS.morale : 0;
  // Only her surgeon's chest heals anyone here, so only then is it remembered.
  recordBattle(recorder(cruise), c, c.ledger, won, !!spoils?.heal);
  if (!won) for (const p of aboard) remember(recorder(cruise), p.id, 'harsh');
  recordRevolt(cruise, c);
  const grieve = dead.some(p => p.captivity);
  const lost = (people: Pirate[], how: Lost['how']) => people.map((p): Lost => {
    const { id, name, captivity } = p, end = { ...p };
    if (isHeld(p)) tell(end, 'hurt', { leg });
    return { id, name, leg, how, ...(captivity ? { story: end.captivity!.story } : {}) };
  });
  cruise.lost.push(...lost(c.player.crew.filter(p => gone.has(p.id)), 'left behind'), ...lost(dead, 'dead'));

  player.crew = aboard.filter(p => !dead.includes(p)).map(p =>
    sailor({ ...p, health: spoils?.heal ? 100 : p.health > 0 ? whole(p.health, 1, 100) : CARRY.health, morale: whole(p.morale + (isBound(p) ? 0 : lift), 0, 100) }, p.post!));
  // Going down as the guns stop is no less of a hurt.
  for (const p of player.crew) if (isHeld(p)) { if (aboard.some(q => q.id === p.id && q.health <= 0)) tell(p, 'hurt', { leg }); if (grieve) tell(p, 'mourned', { leg }); }
  walkOff(cruise, c);
  cruise.memory.crew = cruise.memory.crew.filter(r => player.crew.some(p => p.id === r.id));
  recordLowMorale(recorder(cruise));
  passWatch(cruise);
  player.power = { ...c.player.power };
  player.hull = whole(c.player.hull + (spoils?.hull ?? 0), 1, player.maxHull);
  // Fires are put out, holes plugged and the bilge pumped once the guns stop. What was broken stays broken.
  player.rooms = c.player.rooms.map(r => ({ health: whole(r.health, 0, 100), fire: 0, water: 0, breach: 0 }));
  const { ammo } = c.player as Fitted;
  if (ammo && cruise.loadout.ammunition) cruise.loadout.ammunition = ammo;

  const buried = () => {
    if (gone.size) note(cruise, `Left behind on the Black Fin: ${names(c.player.crew.filter(p => gone.has(p.id)))}.`, true);
    if (dead.length) note(cruise, `Buried at sea: ${names(dead)}.`, true);
  };
  if (!player.crew.some(p => !isBound(p))) { buried(); return finish(cruise, 'lost', `Nobody was left to sail the ${ship(cruise)}.`); }
  if (spoils) {
    // A second locker of the same shot is only worth selling.
    const prize = c.raid?.chest.state === 'home' ? carrier(c) : undefined;
    if (prize) cruise.settled[`${leg}:chest`] = 'plunder';
    const spare = spoils.chain && cruise.loadout.ammunition ? PRICES.chain : 0, gold = spoils.gold + spare + (prize ? CARGO.gold : 0);
    cruise.gold += gold;
    if (spoils.spare) cruise.spares[spoils.spare]++;
    if (spoils.chain) cruise.loadout.ammunition ??= 'round';
    const extra = prize ? ` ${prize.name} brought back ${CARGO.gold} of that gold in the pay chest.` : '';
    note(cruise, `Won in ${place}. ${spoils.name} and ${gold} gold. ${spare ? 'We had chain shot already and sold hers.' : spoils.text}${extra}`, true);
  } else note(cruise, `${escapeText(c).split('.')[0]} in ${place}. No plunder.`, true);
  buried();
  const survivors = won ? pickUp(cruise, c, Math.max(0, carriers(aboard) - aboard.filter(p => p.health <= 0).length)) : [];
  cruise.settled[battle.id] = won ? 'won' : 'escaped';
  if (leg === LEGS) return finish(cruise, won ? 'won' : 'away', won ? 'The Black Fin is on the bottom, and we are not.' : 'The Black Fin still sails. So do we.');
  cruise.leg++; cruise.phase = 'harbour'; cruise.battle = null; cruise.survivors = survivors;
  landFreed(cruise);
  return done;
}
const ship = (cruise: Cruise) => HULL_PLANS[cruise.hull].vessel!.name;
function finish(cruise: Cruise, ending: NonNullable<Cruise['ending']>, text: string, sunk = false): Done {
  if (ending === 'lost') cruise.settled[cruise.battle!.id] = 'lost';
  // She went down with everybody still in her, or whoever is left is free to go.
  if (!sunk) letGo(cruise);
  cruise.phase = 'over'; cruise.ending = ending; cruise.battle = null;
  note(cruise, text, true);
  return done;
}
/** One fixed step, for anything that plays a cruise battle without a page. The ledger keeps itself. */
export const STEP = .1;
export const advance = (c: Combat) => { c.paused = false; step(c, STEP); };
