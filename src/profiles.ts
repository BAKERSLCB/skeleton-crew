/**
 * The three enemies of the voyage (#27). What makes each fight its own is here: her figures, where her boarders make
 * for and her one habit. Names and looks are in `identity.ts`, under the same IDs. All three sail the same six rooms
 * under the same boarding rules. Fleet battles have captains of their own (`rival.ts`) and take only the raider's guns.
 */
import type { ChartNode } from './chart';
import type { Combat } from './combat';

export type EnemyId = 'black-fin' | 'salvage' | 'pale-sovereign';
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
  /** Her habit in a few words, for the chart before Sail and the pause that opens the battle. */
  habit?: string;
}
export const PROFILES: Readonly<Record<EnemyId, EnemyProfile>> = {
  /** The Black Fin was 130 hull until #16: her fights took nearly four minutes and asked for nothing. */
  'black-fin': { hull: 80, defenders: 2, sails: 0, reload: 19, damage: 8, fireShot: true, strips: false },
  salvage: { hull: 80, defenders: 2, sails: 0, reload: 19, damage: 8, fireShot: true, strips: true, bell: true, habit: 'her boarders strip your Cargo hold' },
  'pale-sovereign': { hull: 170, defenders: 3, sails: 1, reload: 16.5, damage: 10, fireShot: false, strips: false },
};
/** Who waits at a stop. It follows from the place alone, so a reload meets the same ship and saved charts need nothing new. */
export const enemyAt = (n: Pick<ChartNode, 'kind' | 'depth'>): EnemyId | null => n.kind === 'boss' ? 'pale-sovereign' : n.kind !== 'battle' ? null : n.depth >= 4 ? 'salvage' : 'black-fin';
/** Whom this battle is against, read from what the battle itself carries. */
export const enemyOf = (c: Pick<Combat, 'ghost' | 'strip'>): EnemyId => c.ghost ? 'pale-sovereign' : c.strip ? 'salvage' : 'black-fin';
export const profileOf = (c: Pick<Combat, 'ghost' | 'strip'>): EnemyProfile => PROFILES[enemyOf(c)];
