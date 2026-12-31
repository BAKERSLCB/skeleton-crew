import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFleetCombat, makeFleetShip } from '../fleet-battle';
import { planOf } from '../plans';
import { roomStates } from './room-state';
import { fireHarpoon } from '../harpoon';
import { createCruise } from './cruise';
import { lying } from './mooring';
import { drawBehind } from '../explore/bay-live';

describe.each(['sloop', 'brigantine', 'frigate', 'galleon'] as const)('what the rooms of a %s show', hull => {
  it('shows a sound, staffed ship at the start and never changes the battle', () => {
    const c = createFleetCombat(makeFleetShip(hull)), before = JSON.stringify(c), states = roomStates(c, 'player');
    expect(states).toHaveLength(planOf(c.player).spaces.length);
    expect(states[planOf(c.player).helm!]).toMatchObject({ staffed: true, health: 100, captured: false });
    expect(states.every(s => !s.fire && !s.mending && s.powered)).toBe(true);
    expect(JSON.stringify(c)).toBe(before);
  });
  it('shows damage, capture, lost power and a gun that has just fired', () => {
    const c = createFleetCombat(makeFleetShip(hull)), gun = c.player.guns![0].space, sails = planOf(c.player).stations.sails[0];
    c.player.rooms[gun].health = 40; c.boarding.capture.player[gun].captured = true; c.player.guns![0].charge = .3;
    c.player.power.sails = 0;
    const states = roomStates(c, 'player', (_, space) => space === gun ? .2 : null);
    expect(states[gun]).toMatchObject({ health: 40, captured: true, charge: .3, recoil: .2 });
    if (sails !== undefined) expect(states[sails].powered).toBe(false);
  });
  it('shows somebody mending a room below half', () => {
    const c = createFleetCombat(makeFleetShip(hull)), helm = planOf(c.player).helm!;
    c.player.rooms[helm].health = 30;
    expect(roomStates(c, 'player')[helm]).toMatchObject({ mending: true, staffed: false });
  });
});

describe('the iron on its mount', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const c = createFleetCombat(makeFleetShip('brigantine')), { rail, vessel } = planOf(c.player), iron = c.player.harpoons!.find(h => h.space === rail)!;
  /** Whether the dart is painted on the mount as it stands now, at this condition. */
  const loaded = (health = 100) => {
    vi.stubGlobal('Path2D', class { constructor(readonly d: string) {} });
    const drawn: string[] = [], brush = new Proxy({ fill: (p?: { d: string }) => { if (p?.d) drawn.push(p.d); } }, { get: (o, k) => Reflect.get(o, k) ?? (() => {}) });
    drawBehind(brush as never, vessel!, vessel!.rooms[rail], { ...roomStates(c, 'player')[rail], health }, 0, true);
    return drawn.some(d => d.startsWith('M71 -11L53 -43'));
  };
  it('lies there only while it is loaded', () => {
    for (const health of [100, 60, 30, 10]) {
      Object.assign(iron, { charge: 1, shot: null, line: null }); expect(loaded(health)).toBe(true);
      iron.charge = .9; expect(loaded(health)).toBe(false);
    }
    iron.charge = 1; expect(fireHarpoon(c, 'player', rail).ok).toBe(true); expect(loaded()).toBe(false);
    Object.assign(iron, { shot: null, line: 3 }); expect(loaded()).toBe(false);
  });
  it('lies there in harbour, where nothing has been fired', () => {
    const cruise = createCruise(1, 'brigantine'); cruise.loadout.mounts[rail] = 'harpoon';
    expect(lying(cruise).player.harpoons!.map(h => h.charge)).toEqual([1]);
  });
});
