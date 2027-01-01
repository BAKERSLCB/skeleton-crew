import { expect, it } from 'vitest';
import { CLASH_TEXT, popupMotion, type Popup } from '../vfx';
import { popupRows } from './effects';

it('keeps a landing, a clash and a hit legible as they rise at different times', () => {
  const land: Popup = { seq: 1, born: 2, life: 1.6, ship: 'player', room: 3, text: 'Rust BOARDS', tone: 'danger' };
  const clash: Popup = { ...land, seq: 2, born: 2.8, text: CLASH_TEXT, tone: 'info' };
  const hit: Popup = { ...land, seq: 3, born: 3, text: '−10 HULL', tone: 'damage' };
  const events = [land, clash, hit];
  for (const quiet of [true, false]) for (const type of [12, 19]) for (const now of [2.1, 2.8, 3, 3.4]) {
    const rows = popupRows(events, now, quiet, type);
    expect(rows.map(r => r.p)).toEqual(events.filter(p => p.born <= now).reverse());
    expect(rows[0].dy).toBe(popupMotion(rows[0].p, now, quiet).dy);
    for (const [i, row] of rows.entries()) {
      expect(row.alpha).toBe(popupMotion(row.p, now, quiet).alpha);
      if (i) expect(rows[i - 1].dy - row.dy).toBeGreaterThanOrEqual(type + 5);
    }
  }
  const rooms = popupRows([land, { ...clash, room: 0 }, { ...hit, ship: 'enemy' }], 3, false, 19);
  for (const { p, dy } of rooms) expect(dy).toBe(popupMotion(p, 3, false).dy);
});
