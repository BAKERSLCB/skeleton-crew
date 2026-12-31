import { describe, expect, it } from 'vitest';
import { ships } from '../explore/ships';
import { Duel, HOOK_RANGE, MAX_GAP, MIN_GAP } from './duel';

const [, brig, frigate] = ships;
const duel = () => new Duel([brig, frigate]);
const empty = new Set<number>();
const hands = new Set(brig.rooms.map(bay => bay.id));
const helm = new Set([0]);
const harpoon = new Set([brig.cols - 1]);
const guns = frigate.rooms.filter(bay => bay.kind === 'cannons' || bay.kind === 'deckgun');
const cargo = frigate.rooms.find(bay => bay.kind === 'cargo')!.id;

describe('helm orders', () => {
  it('lets the captain explore indefinitely without provoking fire', () => {
    const d = duel();
    expect(d.steer('close', empty)).toMatch(/Helm/);
    expect(d.steer('close', helm)).toBe('');
    d.tick(1, helm);
    const pausedGap = d.gap;
    expect(pausedGap).toBeLessThan(540);
    d.tick(1, empty);
    expect(d.gap).toBe(pausedGap);
    d.steer('close', helm);
    d.tick(80, helm);
    expect(d.gap).toBe(MIN_GAP);
    expect(d.active).toBe(false);
    expect(d.hp).toEqual([100, 100]);
    expect(d.result).toBeNull();
  });

  it('cuts a line on Open and allows escape, even after hostilities start', () => {
    const d = duel();
    d.hook(hands);
    d.tick(3, hands);
    d.board(hands);
    d.tick(1, hands);
    expect(d.steer('open', empty)).toMatch(/Helm/);
    expect(d.hooked).toBe(true);
    expect(d.steer('open', helm)).toBe('');
    expect(d.boardProgress).toBeNull();
    expect(d.hooked).toBe(false);
    d.tick(20, helm);
    expect(d.gap).toBe(MAX_GAP);
    expect(d.boarded).toBe(false);
    expect(d.result).toBe('escaped');
  });
});

describe('gunnery', () => {
  it('rejects missing hands and invalid rooms without starting a fight', () => {
    const d = duel();
    expect(d.fire(cargo, helm)).toMatch(/Cannons/);
    for (const room of [-1, 1.5, NaN, frigate.rooms.length]) expect(d.fire(room, hands)).toBeTruthy();
    expect(d.active).toBe(false);
    expect(d.shots).toEqual([]);
  });

  it('launches from a staffed gun to a local enemy room and deals damage only on impact', () => {
    const d = duel();
    expect(d.fire(cargo, hands)).toBe('');
    expect(d.active).toBe(true);
    expect(d.target).toBe(cargo);
    expect(d.shots).toEqual([{side: 0, from: 5, to: cargo, t: 0}]);
    expect(d.fire(0, hands)).toBeTruthy();
    expect(d.target).toBe(cargo);
    d.tick(.4, hands);
    expect(d.shots[0].t).toBeGreaterThan(0);
    expect(d.hp[1]).toBe(100);
    d.tick(.6, hands);
    expect(d.shots).toHaveLength(0);
    expect(d.impacts[0]).toMatchObject({side: 1, room: cargo});
    expect(d.hp[1]).toBeLessThan(100);
    d.tick(2, hands);
    expect(d.impacts).toHaveLength(0);
    expect(d.fire(cargo, hands)).toBe('');
  });

  it('allows a deck gun on its own and rewards staffing extra guns', () => {
    const one = new Duel([frigate, brig]), several = new Duel([frigate, brig]);
    const deckGun = guns.find(bay => bay.kind === 'deckgun')!;
    expect(one.fire(0, new Set([deckGun.id]))).toBe('');
    expect(one.shots[0].from).toBe(deckGun.id);
    expect(several.fire(0, new Set(guns.map(bay => bay.id)))).toBe('');
    expect(several.cooldown).toBeLessThan(one.cooldown);
  });

  it('trades extra cargo damage for delaying the next enemy volley by hitting a gun', () => {
    const powder = duel(), suppress = duel();
    powder.fire(cargo, hands);
    suppress.fire(guns[0].id, hands);
    powder.tick(5, hands);
    suppress.tick(5, hands);
    expect(powder.hp[1]).toBeLessThan(suppress.hp[1]);
    expect(powder.shots[0].side).toBe(1);
    expect(suppress.shots).toHaveLength(0);
    expect(suppress.enemyCooldown).toBeCloseTo(2);
    powder.tick(1, hands);
    expect(powder.hp[0]).toBeLessThan(100);
  });

  it('can lose if ignored, then freezes the outcome and rejects further orders', () => {
    const d = duel();
    d.fire(0, hands);
    d.tick(90, hands);
    expect(d.result).toBe('lost');
    expect(d.hp[0]).toBe(0);
    const snapshot = JSON.stringify(d);
    expect(d.fire(0, hands)).toBeTruthy();
    expect(d.steer('open', hands)).toBeTruthy();
    expect(d.hook(hands)).toBeTruthy();
    expect(d.board(hands)).toBeTruthy();
    d.tick(10, hands);
    expect(JSON.stringify(d)).toBe(snapshot);
  });

  it.each(ships)('can win with a single staffed cannon on the $type', ship => {
    const d = new Duel([ship, frigate]);
    const staffed = new Set([ship.rooms.find(bay => bay.kind === 'cannons')!.id]);
    for (let i = 0; i < 12 && !d.result; i++) {
      expect(d.fire(0, staffed)).toBe('');
      d.tick(3, staffed);
    }
    expect(d.result).toBe('won');
    expect(d.hp[1]).toBe(0);
    expect(d.hp[0]).toBeGreaterThan(0);
  });
});

describe('harpoon and boarding', () => {
  it('checks the range and crew before casting and reels in only with a staffed winch', () => {
    const d = duel();
    expect(d.hook(helm)).toMatch(/Harpoon/);
    d.gap = HOOK_RANGE + 1;
    expect(d.hook(hands)).toMatch(/clos/i);
    expect(d.active).toBe(false);
    d.gap = HOOK_RANGE;
    expect(d.board(hands)).toBeTruthy();
    expect(d.hook(hands)).toBe('');
    expect(d.active).toBe(true);
    expect(d.hook(hands)).toBeTruthy();
    d.tick(.25, hands);
    expect(d.line).toBeGreaterThan(0);
    expect(d.hooked).toBe(false);
    d.tick(1, hands);
    expect(d.hooked).toBe(true);
    expect(d.line).toBeNull();
    expect(d.gap).toBeLessThan(HOOK_RANGE);
    expect(d.board(hands)).toMatch(/reel/i);
    const gap = d.gap;
    d.tick(3, helm);
    expect(d.gap).toBe(gap);
    d.tick(3, harpoon);
    expect(d.gap).toBe(MIN_GAP);
    expect(d.board(helm)).toMatch(/Harpoon/);
    expect(d.board(harpoon)).toBe('');
    d.tick(1, hands);
    expect(d.boardProgress).toBeCloseTo(.5);
    expect(d.board(hands)).toBeTruthy();
    d.tick(1, hands);
    expect(d.boarded).toBe(true);
    expect(d.boardProgress).toBeNull();
    expect(d.board(hands)).toBeTruthy();
    const hull = d.hp[1];
    d.tick(4, hands);
    expect(d.hp[1]).toBeLessThan(hull);
  });

  it('plays identically across different refresh rates and ignores invalid elapsed time', () => {
    const a = duel(), b = duel();
    for (const d of [a, b]) {
      d.hook(hands);
      d.fire(cargo, hands);
    }
    for (const dt of [-1, NaN, Infinity, 0]) b.tick(dt, hands);
    a.tick(8, hands);
    for (let i = 0; i < 8 * 24; i++) b.tick(1 / 24, hands);
    expect(a).toEqual(b);
  });
});
