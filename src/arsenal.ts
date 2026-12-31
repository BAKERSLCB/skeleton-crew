/**
 * The weapons the captain owns (#25). Roundshot is always aboard; a bought weapon stays for the voyage. One is loaded
 * (`Equipment.weapon`), the rest wait in `Equipment.stowed`, which is absent while nothing waits. So a voyage saved
 * before there was a choice reads as it always did, and two can never be loaded at once.
 */
import type { Combat } from './combat';
import type { CommandResult, Equipment, RunState } from './contracts';
import { deriveModifiers, WEAPONS, type WeaponId } from './equipment';

export const ownsWeapon = (equipment: Equipment, id: string) => id === 'roundshot' || equipment.weapon === id || !!equipment.stowed?.some(w => w === id);
export const ownedWeapons = (equipment: Equipment) => (Object.keys(WEAPONS) as WeaponId[]).filter(id => ownsWeapon(equipment, id));
/** Loads an owned weapon in place of the other: free, in port or before the first shot of a battle. */
export function loadWeapon(run: RunState, id: WeaponId, battle: Combat | null = null): CommandResult {
  const equipment = run.equipment;
  if (run.terminalOutcome || run.pendingTransition || run.screen !== (battle ? 'battle' : 'port')) return { ok: false, reason: 'Not now' };
  if (battle && (battle.elapsed > 0 || battle.result)) return { ok: false, reason: 'The guns are already loaded for this fight.' };
  if (!ownsWeapon(equipment, id)) return { ok: false, reason: `You do not own ${WEAPONS[id]?.name ?? 'that'}.` };
  const stowed = ownedWeapons(equipment).filter(w => w !== id && w !== 'roundshot');
  equipment.weapon = id;
  if (stowed.length) equipment.stowed = stowed; else delete equipment.stowed;
  // Only the weapon: whatever else shaped this battle's modifiers stays as it was.
  if (battle) battle.modifiers.weapon = deriveModifiers(equipment).weapon;
  return { ok: true };
}
/** One button for each owned weapon, or nothing while there is no choice. Tapping the loaded one changes nothing. */
export function weaponPicker(equipment: Equipment): string {
  const owned = ownedWeapons(equipment);
  return owned.length < 2 ? '' : owned.map(id => `<button type="button" data-load="${id}" aria-pressed="${id === equipment.weapon}">${id === equipment.weapon ? '✓ ' : 'Load '}${WEAPONS[id].name}</button>`).join('');
}
