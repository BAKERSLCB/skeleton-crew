import { expect, it } from 'vitest';
import { moveCrewById, queueBoard } from '../boarding';
import { createFleetCombat, makeFleetShip } from '../fleet-battle';
import { aimGun } from '../gunnery';
import { gunWatch, stationWatch } from './watch';

const setup = () => createFleetCombat(makeFleetShip('brigantine'), { enemy: 'frigate' });

it('distinguishes an empty gun, a walking gunner and a busy one without claiming the gun is working', () => {
  const c = setup();
  expect(stationWatch(c, 5)).toBeNull();
  expect(stationWatch(c, 0)).toEqual({ staffed: true, text: 'Kit' });
  expect(stationWatch(c, 2)).toEqual({ staffed: false, text: 'Empty' });
  c.player.rooms[6].fire = .4;
  expect(stationWatch(c, 6)).toEqual({ staffed: false, text: 'Busy' });
  expect(moveCrewById(c, 'rook', 'player', 2).ok).toBe(true);
  expect(stationWatch(c, 6)?.text).toBe('Empty');
  expect(stationWatch(c, 2)).toEqual({ staffed: false, text: '→ Rook' });
  expect(queueBoard(c, 'nell', 7).ok).toBe(true);
  expect(stationWatch(c, 3)?.text).toBe('Empty');
  c.boarding.capture.player[3].captured = true;
  expect(stationWatch(c, 3)?.text).toBe('Taken');
});

it('uses effective gun orders, including individual guns on the same room', () => {
  const c = setup();
  c.target = 0;
  expect(gunWatch(c)).toBe('Helm');
  aimGun(c, 2, 1);
  expect(gunWatch(c)).toBe('2 rooms');
  aimGun(c, 6, 1);
  expect(gunWatch(c)).toBe('Deck gun 1');
});
