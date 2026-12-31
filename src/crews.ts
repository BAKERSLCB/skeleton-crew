/**
 * The crews a voyage can start with (#34). They sail the same Wayward with the same hull, gold and power, three
 * pirates each and a Gunner and a Mender in both. Only the third pirate differs, and with them the way to win.
 */
import { homeStation, makeShip, type Pirate, type Ship, type Trait } from './combat';

export type CrewId = 'old-watch' | 'red-watch';
export interface StartingCrew { id: CrewId; name: string; way: string; good: string; gives: string }
/** In the order they are offered. The first is the default. */
export const CREWS: readonly StartingCrew[] = [
  { id: 'old-watch', name: 'The Old Watch', way: 'Outlast them.', good: 'With Vesper at her post, the ward recharges 50% faster.', gives: 'Nobody is a born boarder. A raid is an even fight.' },
  { id: 'red-watch', name: 'The Red Watch', way: 'Take the fight to them.', good: 'Juno hits twice as hard aboard an enemy ship.', gives: 'Nobody can hurry the ward. More of their shots reach your hull.' },
];
const RED_WATCH: readonly Pick<Pirate, 'id' | 'name' | 'trait'>[] = [
  { id: 'grist', name: 'Grist', trait: 'Gunner' }, { id: 'hazel', name: 'Hazel', trait: 'Mender' }, { id: 'juno', name: 'Juno', trait: 'Cutthroat' },
];
/** The Wayward with this crew at their stations, sound and rested. */
export function shipFor(crew: CrewId = 'old-watch'): Ship {
  const ship = makeShip();
  if (crew === 'red-watch') ship.crew = ship.crew.map((p, i) => { const { id, name, trait } = RED_WATCH[i], room = homeStation({ id }); return { ...p, id, name, trait, room, destination: room }; });
  return ship;
}
const STARTERS: ReadonlySet<string> = new Set(CREWS.flatMap(c => shipFor(c.id).crew.map(p => p.id)));
const SKILL: Record<Trait, string> = { Gunner: 'reloads faster at Cannons', Mender: 'repairs faster', 'Witch-touched': 'boosts the Ward-witch', Cutthroat: 'waits in the Cargo hold and hits twice as hard aboard an enemy ship', None: 'lends a hand' };
/** For the field guide: what those the voyage started with do, by the names of whoever is still aboard. */
export function skillsText(crew: readonly Pirate[] = makeShip().crew): string {
  const starters = crew.filter(p => STARTERS.has(p.id));
  return `${starters.length ? `${starters.map(p => `${p.name} ${SKILL[p.trait]}`).join(', ')}. Each battle starts with them at those posts` : 'Each battle starts with everyone at their post'}, recruits in Quarters;`;
}
