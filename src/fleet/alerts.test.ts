import { expect, it } from 'vitest';
import type { Threat } from '../threats';
import { warnings } from './alerts';

const shot = (room: number, seconds: number, more: Partial<Threat> = {}): Threat => ({ kind: 'aimed', room, seconds, attacker: 'Broadside', ...more });
const raid = (kind: Threat['kind'], room: number, more: Partial<Threat> = {}): Threat => ({ kind, room, seconds: 2, attacker: 'Brine', ...more });

it('shows the shot that lands first, not the one at the lowest room', () => {
  expect(warnings([shot(3, 7), shot(9, 4), shot(26, .5)]).map(t => t.room)).toEqual([26, 9]);
});
it('keeps a place for a raid and a place for a shot', () => {
  expect(warnings([raid('captured', 9), raid('boarder', 2), shot(3, 7), shot(26, .5)]).map(t => t.room)).toEqual([9, 26]);
});
it('counts two shots at one room once, and leaves out what is not coming', () => {
  expect(warnings([shot(3, 7), shot(3, 2), shot(5, 1, { held: 'captured' }), raid('boarder', 4, { passing: true })])).toEqual([shot(3, 2)]);
});
it('never hides the harpoon that holds us, which is the short way to the cut', () => {
  const iron = raid('hook', 3, { harpoon: { cut: null } }), gathering = raid('hook', 3, { mustering: true, count: 2 });
  expect(warnings([gathering, iron, shot(7, 4), shot(8, 2)])).toEqual([gathering, shot(8, 2), iron]);
  expect(warnings([raid('captured', 9), raid('boarder', 2), iron])).toEqual([raid('captured', 9), raid('boarder', 2), iron]);
  // With room to spare it keeps its usual place.
  expect(warnings([gathering, iron])).toEqual([gathering, iron]); expect(warnings([iron, shot(8, 2)])).toEqual([iron, shot(8, 2)]);
});
