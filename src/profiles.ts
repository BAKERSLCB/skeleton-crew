/**
 * The four enemies of the voyage (#27, #30). What makes each fight its own is here: her figures, where her boarders make
 * for and her one habit. Names and looks are in `identity.ts`, under the same IDs. All four sail the same six rooms
 * under the same boarding rules. Fleet battles have captains of their own (`rival.ts`) and take only the raider's guns.
 */
import type { ChartNode } from './chart';
import type { Combat } from './combat';

export type EnemyId = 'black-fin' | 'salvage' | 'salt-witch' | 'pale-sovereign';
export interface EnemyProfile {
  hull: number; defenders: number;
  /** Power in her sails, seconds for a full-rate reload and what a ball does. */
  sails: number; reload: number; damage: number;
  /** Every other broadside is fire shot (#16). */
  fireShot: boolean;
  /** Her boarders make for our Cargo hold and strip it, not for Cannons. The rule is in `strip.ts`. */
  strips: boolean;
  /** A ship's bell hangs in her Cargo hold (#28). The rule is in `bell.ts`. */
  bell?: true;
  /** Her Ward-witch raises a great ward now and then (#30). The rule is in `great-ward.ts`. */
  greatWard?: true;
  /** Her habit in a few words, for the chart before Sail and the pause that opens the battle. */
  habit?: string;
}
export const PROFILES: Readonly<Record<EnemyId, EnemyProfile>> = {
  /** The Black Fin was 130 hull until #16: her fights took nearly four minutes and asked for nothing. */
  'black-fin': { hull: 80, defenders: 2, sails: 0, reload: 19, damage: 8, fireShot: true, strips: false },
  salvage: { hull: 80, defenders: 2, sails: 0, reload: 19, damage: 8, fireShot: true, strips: true, bell: true, habit: 'her boarders strip your Cargo hold' },
  /** No fire shot: her great ward has the warning line instead. A full ward of ours stops one of her balls whole, so the time she gains is what costs hull. */
  'salt-witch': { hull: 80, defenders: 2, sails: 0, reload: 22, damage: 12, fireShot: false, strips: false, greatWard: true, habit: 'her Ward-witch raises a great ward' },
  'pale-sovereign': { hull: 170, defenders: 3, sails: 1, reload: 16.5, damage: 10, fireShot: false, strips: false },
};
/** Who waits at a stop. The chart names her where the place alone does not say (#30); one that names nobody means whom it always meant. */
export const enemyAt = (n: Pick<ChartNode, 'kind' | 'depth' | 'enemy'>): EnemyId | null => n.kind === 'boss' ? 'pale-sovereign' : n.kind !== 'battle' ? null : n.enemy ?? (n.depth >= 4 ? 'salvage' : 'black-fin');
type Marks = Pick<Combat, 'ghost' | 'strip' | 'greatWard'>;
/** Whom this battle is against, read from what the battle itself carries. */
export const enemyOf = (c: Marks): EnemyId => c.ghost ? 'pale-sovereign' : c.strip ? 'salvage' : c.greatWard ? 'salt-witch' : 'black-fin';
export const profileOf = (c: Marks): EnemyProfile => PROFILES[enemyOf(c)];
