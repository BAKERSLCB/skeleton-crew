import { describe, expect, it } from 'vitest';
import { fleet, opponent } from '../horizon/fleet';
import { BROKEN, WORN, WRECKED, bayState, calm, damageStep, floodLine, gunKick, heals, kickTime, leaks, output, ramming, ready, sickBay } from './bay-state';
import { recoil } from '../study/motion';

const [kestrel, wayward, tempest, crownfall] = fleet;
const only = (ship: typeof kestrel, kind: string) => ship.rooms.filter(b => b.kind === kind);

describe('bay state', () => {
  it('starts sound, dry, loaded and empty of people', () => {
    expect(bayState()).toEqual(calm);
    expect(calm).toMatchObject({ health: 100, fire: 0, water: 0, breach: 0, staffed: false, charge: 1, ward: 1, recoil: null });
    expect(bayState({ staffed: true })).toEqual({ ...calm, staffed: true });
  });

  it('treats an undefined field as normal', () => {
    const blank = Object.fromEntries(Object.keys(calm).map(key => [key, undefined]));
    expect(bayState(blank)).toEqual(calm);
    expect(bayState({ health: 40, ward: undefined, powered: false, recoil: undefined })).toEqual({ ...calm, health: 40, powered: false });
  });

  it('clamps whatever a simulation hands over without changing it', () => {
    const raw = { health: 140, fire: -1, water: 3, breach: NaN, charge: 2, ward: -.2, recoil: -4 };
    const before = { ...raw };
    expect(bayState(raw)).toMatchObject({ health: 100, fire: 0, water: 1, breach: 0, charge: 1, ward: 0, recoil: null });
    expect(raw).toEqual(before);
    expect(bayState({ recoil: 0 }).recoil).toBe(0);
  });

  it('has three damage steps below sound, each ending where the next begins', () => {
    expect([100, WORN, WORN - .1, BROKEN, BROKEN - .1, WRECKED, WRECKED - .1, 0].map(damageStep)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });

  it('works by the voyage efficiency rule and stops only for power or capture', () => {
    expect(output(bayState())).toBe(1);
    expect(output(bayState({ health: 60, water: .5 }))).toBeCloseTo(.6 * (1 - .325));
    expect(output(bayState({ health: 0 }))).toBe(.3);
    expect(output(bayState({ powered: false }))).toBe(0);
    expect(output(bayState({ captured: true }))).toBe(0);
  });
});

describe('guns', () => {
  it('jump back on the shot, load inboard and run out without a break', () => {
    const at = (recoiling: number) => gunKick(bayState({ charge: 0, recoil: recoiling }));
    expect(at(0)).toBe(0);
    expect(at(.175)).toBeCloseTo(68);
    expect(at(.869)).toBeCloseTo(gunKick(bayState({ charge: 0 })), 1);
    expect(at(30)).toBe(gunKick(bayState({ charge: 0 })));
    let last = gunKick(bayState({ charge: 0 }));
    for (let charge = 0; charge <= 1; charge += .02) {
      const kick = gunKick(bayState({ charge }));
      expect(kick).toBeLessThanOrEqual(last);
      last = kick;
    }
    expect(gunKick(bayState())).toBe(0);
  });
  it('hold one of two poses with reduced motion', () => {
    const inboard = gunKick(bayState({ charge: 0 }));
    expect(gunKick(bayState({ charge: 0, recoil: .05 }), true)).toBe(inboard);
    expect(gunKick(bayState({ charge: .8 }), true)).toBe(inboard);
    expect(gunKick(bayState(), true)).toBe(0);
  });
  it('find the drill frame with the same recoil', () => {
    for (const kick of [0, 5, 30, 55, 68]) expect(recoil(kickTime(kick))).toBeCloseTo(kick, 5);
  });
  it('wait for the recoil to end before the rammer comes out', () => {
    const at = (recoiling: number | null) => ramming(bayState({ charge: 0, recoil: recoiling }));
    expect([0, .03, .3, .86].map(at)).toEqual([false, false, false, false]);
    expect([.87, 5, null].map(at)).toEqual([true, true, true]);
    expect(ramming(bayState({ charge: .7 }))).toBe(false);
    expect(ramming(bayState({ charge: 0, powered: false }))).toBe(false);
  });
  it('are ready only when loaded and in working order', () => {
    expect(ready(bayState())).toBe(true);
    expect(ready(bayState({ charge: .9 }))).toBe(false);
    expect(ready(bayState({ captured: true }))).toBe(false);
  });
});

describe('sick bay', () => {
  it('is the infirmary on the big hulls and the berths on the small ones', () => {
    for (const ship of fleet) expect(ship.rooms.filter(b => heals(ship, b))).toHaveLength(1);
    expect(heals(kestrel, only(kestrel, 'quarters')[0])).toBe(true);
    expect(heals(wayward, only(wayward, 'quarters')[0])).toBe(true);
    expect(heals(tempest, only(tempest, 'infirmary')[0])).toBe(true);
    for (const b of only(crownfall, 'quarters')) expect(sickBay(crownfall, b, bayState({ healing: true }))).toBeNull();
  });
  it('never appears aboard the Black Fin', () => {
    for (const ship of fleet.map(opponent)) for (const b of ship.rooms)
      expect(sickBay(ship, b, bayState({ healing: true }))).toBeNull();
  });
  it('closes for fire, deep water and capture', () => {
    const bay = only(tempest, 'infirmary')[0], mode = (s: object) => sickBay(tempest, bay, bayState(s));
    expect(mode({})).toBe('ready');
    expect(mode({ healing: true, water: .4 })).toBe('healing');
    for (const s of [{ fire: .01 }, { water: .41 }, { captured: true }]) expect(mode({ healing: true, ...s })).toBe('closed');
  });
});

it('floods rooms from the floor up, drains the open deck and leaks below the waterline only', () => {
  const [deck, room] = [crownfall.rooms[0], crownfall.rooms[21]];
  expect(floodLine(deck, 1)).toBeNull();
  expect(floodLine(room, 0)).toBeNull();
  expect(floodLine(room, .5)! - floodLine(room, 1)!).toBeCloseTo(85.5);
  for (const ship of fleet) expect(ship.rooms.filter(b => leaks(ship, b)).map(b => b.row)).toEqual(Array(ship.cols).fill(ship.decks));
});
