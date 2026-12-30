import type { CombatModifiers } from './combat';

export type WeaponId = 'roundshot' | 'chainshot';
export type CharmId = 'shipwrights-knot' | 'witchglass';
export interface Equipment { weapon: WeaponId; charms: CharmId[]; stowed?: WeaponId[] }
export interface Weapon { name: string; damage: number; reload: number; roomMultiplier: number;
  /** Seconds a hit past the ward stops the system it strikes (#25); 0 for none. */
  jam: number;
  /** In gold; 0 is carried from the start. */
  price: number }
/** Price, ownership and effect all read this one catalogue. */
export const WEAPONS: Readonly<Record<WeaponId, Readonly<Weapon>>> = {
  roundshot: { name: 'Roundshot', damage: 10, reload: 16, roomMultiplier: 2, jam: 0, price: 0 },
  chainshot: { name: 'Chainshot', damage: 7, reload: 14, roomMultiplier: 3, jam: 3, price: 45 },
};
export const CHARMS = {
  'shipwrights-knot': { name: 'Shipwright’s Knot', price: 25, damageControlMultiplier: 1.20 },
  witchglass: { name: 'Witchglass', price: 30, wardBonus: 4 },
} as const;
export const BASE_WARD_CAPACITY = 12;
export function defaultEquipment(): Equipment { return { weapon: 'roundshot', charms: [] }; }
// Accept the shared handoff's string slots, while deriving only known charm IDs.
// Always start from base values; neither persisted equipment nor prior snapshots mutate.
export function deriveModifiers(equipment: { weapon: WeaponId; charms: readonly string[] }): CombatModifiers {
  const weapon = WEAPONS[equipment.weapon];
  return {
    weapon: { damage: weapon.damage, reload: weapon.reload, roomMultiplier: weapon.roomMultiplier, ...(weapon.jam ? { jam: weapon.jam } : {}) },
    damageControlMultiplier: equipment.charms.includes('shipwrights-knot') ? CHARMS['shipwrights-knot'].damageControlMultiplier : 1,
    wardCapacity: BASE_WARD_CAPACITY + (equipment.charms.includes('witchglass') ? CHARMS.witchglass.wardBonus : 0),
  };
}
