import { FIRE, ease, recoil } from '../study/motion';
import type { InteriorState } from '../decks/interior-state';
import { AVOID } from '../movement';
import type { Bay, Vessel } from './ships';

// Everything the drawing needs to know about one bay. The caller fills this in
// from its own simulation each frame. The drawing never writes to it.
export interface BayState {
  /** 0 to 100. */
  health: number;
  fire: number;
  water: number;
  breach: number;
  captured: boolean;
  staffed: boolean;
  powered: boolean;
  /** Guns and harpoons. 0 is just fired, 1 is run out and ready. A harpoon below 1 has no iron on its mount. */
  charge: number;
  /** Guns only. Combat seconds since the last shot, or null. */
  recoil: number | null;
  /** Ward rooms only. The share of the ship's ward that is left. */
  ward: number;
  healing: boolean;
  mending: boolean;
}

export const calm: Readonly<BayState> = {
  health: 100, fire: 0, water: 0, breach: 0, captured: false, staffed: false, powered: true,
  charge: 1, recoil: null, ward: 1, healing: false, mending: false,
};

const share = (n: number) => Math.min(1, Math.max(0, n || 0));

/** A field that is missing or undefined is normal. */
export function bayState(partial: Partial<BayState> = {}): BayState {
  const value = <K extends keyof BayState>(key: K) => (partial[key] ?? calm[key]) as BayState[K];
  const recoil = value('recoil');
  return {
    health: 100 * share(value('health') / 100), fire: share(value('fire')), water: share(value('water')),
    breach: share(value('breach')), captured: value('captured'), staffed: value('staffed'), powered: value('powered'),
    charge: share(value('charge')), recoil: recoil === null || !(recoil >= 0) ? null : recoil,
    ward: share(value('ward')), healing: value('healing'), mending: value('mending'),
  };
}

export const steps = ['sound', 'worn', 'broken', 'wrecked'] as const;
export type Step = 0 | 1 | 2 | 3;
export const WORN = 80, BROKEN = 50, WRECKED = 20;
/** An index into `steps`. */
export function damageStep(health: number): Step {
  return health < WRECKED ? 3 : health < BROKEN ? 2 : health < WORN ? 1 : 0;
}

/** Share of full work the machinery is doing, by the battle's own efficiency rule. Wreckage limps on. */
export function output(s: BayState) {
  return s.powered && !s.captured ? Math.max(.3, s.health / 100 * (1 - s.water * .65)) : 0;
}

// The breech ropes catch the gun inboard. It stays there while the hands load
// and runs out again over the last part of the charge.
const INBOARD = recoil(FIRE + 1), SETTLED = .87;
export function gunKick(s: BayState, quiet = false) {
  if (quiet) return s.charge < .95 ? INBOARD : 0;
  if (s.recoil !== null && s.recoil < SETTLED) return recoil(FIRE + s.recoil);
  return INBOARD * (1 - ease(.62, .95, s.charge));
}
/** The moment in the drill whose recoil matches this kick, so both share one gun drawing. */
export function kickTime(kick: number) {
  return kick <= 0 ? 0 : FIRE + .175 * (1 - Math.cbrt(1 - Math.min(1, kick / 68)));
}
/** The rammer waits until the gun has stopped moving. */
export const ramming = (s: BayState) => s.charge < .62 && output(s) > 0 && (s.recoil === null || s.recoil >= SETTLED);
export const ready = (s: BayState) => s.charge >= .95 && output(s) > 0;

const sickroom = (ship: Vessel) => ship.rooms.some(b => b.kind === 'infirmary') ? 'infirmary' : 'quarters';
/** The one bay with a medicine locker, on the captain's own ship only. */
export const heals = (ship: Vessel, bay: Bay) => !ship.enemy && bay.kind === sickroom(ship);
export function sickBay(ship: Vessel, bay: Bay, s: BayState): InteriorState['sickBay'] {
  if (!heals(ship, bay)) return null;
  if (s.captured || s.fire > 0 || s.water > AVOID.water) return 'closed';
  return s.healing ? 'healing' : 'ready';
}
/** Water only comes in below the waterline. A hole higher up lets in the night. */
export const leaks = (ship: Vessel, bay: Bay) => bay.row === ship.decks;
/** Bay-local height of the flood. An open deck drains. */
export const floodLine = (bay: Bay, water: number) => bay.row && water > .01 ? 187 - 171 * water : null;
