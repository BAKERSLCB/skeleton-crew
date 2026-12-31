import { describe, expect, it } from 'vitest';
import { Company } from './crew';
import { H, W, ships } from './ships';

describe.each(ships)('$type watch', ship => {
  it('places a named crew on deck, staffs the wheel and starts rounds without a command', () => {
    const party = new Company(ship);
    expect(party.members).toHaveLength(ship.crew);
    expect(new Set(party.members.map(m => m.id)).size).toBe(ship.crew);
    expect(new Set(party.members.map(m => m.name)).size).toBe(ship.crew);
    const kit = party.members.find(m => m.id === 'kit')!;
    const rook = party.members.find(m => m.id === 'rook')!;
    expect(ship.rooms[kit.room].kind).toBe('helm');
    expect(ship.rooms[rook.room].kind).toBe('cannons');
    expect(party.staffed().has(kit.room)).toBe(true);
    party.tick(.5);
    expect(party.members.some(m => m.moving)).toBe(true);
    expect(kit.moving).toBe(false);
  });

  it('treats a ladder as a real path on every floor, even after a reversal', () => {
    const party = new Company(ship);
    const kit = party.members.find(m => m.id === 'kit')!;
    expect(party.send(kit.id, ship.rooms.at(-1)!.id)).toBe(true);
    expect(party.staffed().has(0)).toBe(false);
    for (let i = 0; i < 600 && !kit.climbing; i++) party.tick(1 / 60);
    expect(kit.climbing).toBe(true);
    party.tick(.5);
    const {x, y} = kit;
    expect(x % W).toBe(72);
    expect(y).toBeGreaterThan(0);
    party.send(kit.id, 0);
    expect([kit.x, kit.y]).toEqual([x, y]);
    expect(party.staffed().has(0)).toBe(false);
    party.tick(.25);
    expect(kit.x).toBe(x);
    expect(kit.y).toBeLessThan(y);
    party.tick(10);
    expect(kit.moving).toBe(false);
    expect(kit.y).toBeCloseTo(193.12 - H);
    expect(kit.room).toBe(0);
    expect(party.staffed().has(0)).toBe(true);
  });

  it('keeps ten seconds of movement independent of the frame cadence', () => {
    const a = new Company(ship), b = new Company(ship);
    a.tick(10);
    for (let i = 0; i < 240; i++) b.tick(1 / 24);
    expect(a.members).toEqual(b.members);
  });

  it('visits every compartment, steps only along planks or rungs, and holds manual assignments', () => {
    const party = new Company(ship);
    const mate = party.members.find(m => m.id === 'nell')!;
    party.tick(1);
    for (const bay of ship.rooms) {
      expect(party.send(mate.id, bay.id)).toBe(true);
      for (let i = 0; mate.moving && i < 660; i++) {
        const {x, y} = mate;
        party.tick(1 / 60);
        if (x !== mate.x) {
          expect(Math.abs(x - mate.x)).toBeLessThanOrEqual(6);
          expect(mate.y).toBe(y);
          expect((y - 193.12) / H).toBeCloseTo(Math.round((y - 193.12) / H));
        } else if (y !== mate.y) {
          expect(mate.x % W).toBe(72);
          expect(Math.abs(y - mate.y)).toBeLessThanOrEqual(4);
        }
      }
      expect(mate.room).toBe(bay.id);
      expect(mate.moving).toBe(false);
      expect(mate.y).toBeCloseTo((bay.row - 1) * H + 193.12);
    }
    party.tick(90);
    expect(mate.room).toBe(ship.rooms.at(-1)!.id);
    expect(mate.moving).toBe(false);
  });

  it('protects live orders from invalid targets and keeps arrivals distinct', () => {
    const party = new Company(ship);
    for (const m of party.members) party.send(m.id, 0);
    expect(party.send('unknown', 1)).toBe(false);
    for (const id of [-1, .5, NaN, ship.rooms.length]) expect(party.send('rook', id)).toBe(false);
    party.tick(15);
    expect(party.members.every(m => m.room === 0 && !m.moving)).toBe(true);
    expect(new Set(party.members.map(m => m.x)).size).toBe(ship.crew);
    const kit = party.members.find(m => m.id === 'kit')!;
    party.send('kit', ship.rooms.at(-1)!.id);
    party.tick(15);
    expect(party.members.filter(m => m !== kit && m.x === 158)).toHaveLength(1);
    expect(party.staffed().has(0)).toBe(true);
  });
});
