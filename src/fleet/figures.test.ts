import { describe, expect, it } from 'vitest';
import { createFleetCombat, makeFleetShip } from '../fleet-battle';
import { planOf } from '../plans';
import { harbourAt, LEGS } from './cruise-chart';
import { oarPoints } from '../explore/oars';
import { step } from '../combat';
import { gesture, lookOf } from './figures';
import { Cast } from './people';
import { SINKING, sinking } from './scene';
import { shipLook } from './ship-look';

describe('who somebody is', () => {
  it('gives all 24 hands a different look, wherever they stand in the list', () => {
    const crew = createFleetCombat(makeFleetShip('galleon', 24)).player.crew, looks = crew.map((p, i) => lookOf(p, i));
    expect(new Set(looks.map(l => l.kind + l.color)).size).toBe(24);
    expect(crew.map(p => lookOf(p, 0))).toEqual(looks);
  });
});
it('knows everybody a voyage can meet, so no two of them share a face', () => {
  const looks = new Map<string, string>();
  for (let seed = 0; seed < 40; seed++) for (let leg = 1; leg <= LEGS; leg++) for (const { person } of harbourAt(seed, leg).people) { const l = lookOf(person); expect(l.id, person.name).not.toBe(person.id); looks.set(person.id, l.kind + l.color); }
  expect(looks.size).toBeGreaterThan(24); expect(new Set(looks.values()).size).toBe(looks.size);
});
describe('what their hands do', () => {
  it('keeps the hand on the oar through the whole stroke', () => {
    for (const stroke of ['still', 0, .2, .5, .8] as const) {
      const { at } = gesture({ action: 'work', task: 'work' }, 'oars', 3, false, stroke)!, [{ stand, grip }] = oarPoints(stroke);
      expect([stand.x + at.x * .89, stand.y + at.y * .89].map(Math.round)).toEqual([grip.x, grip.y].map(Math.round));
    }
  });
  it('holds every tool still with reduced motion', () => {
    for (const kind of ['helm', 'rigging', 'cannons', 'ward', 'pumps', 'sails', 'oars'] as const)
      expect(gesture({ action: 'work', task: 'work' }, kind, .2, true)).toEqual(gesture({ action: 'work', task: 'work' }, kind, .6, true));
  });
  it('moves only for work and fighting, and holds still with reduced motion', () => {
    expect(gesture({ action: 'walk', task: null }, 'helm', 1, false)).toBeNull();
    expect(gesture({ action: 'work', task: 'work' }, 'helm', .2, false)!.at).not.toEqual(gesture({ action: 'work', task: 'work' }, 'helm', .6, false)!.at);
    expect(gesture({ action: 'work', task: 'repair' }, 'helm', .2, true)).toEqual(gesture({ action: 'work', task: 'repair' }, 'helm', .6, true));
  });
  it('picks the tool for the job', () => {
    const tool = (task: 'repair' | 'breach' | 'fire' | 'bail' | 'work') => gesture({ action: 'work', task }, 'pumps', 0, false)!.tool;
    expect([tool('repair'), tool('breach'), tool('fire'), tool('bail'), tool('work')]).toEqual(['mallet', 'mallet', 'bucket', 'bucket', undefined]);
  });
});
it('tears only the canvas its own rigging works', () => {
  const c = createFleetCombat(makeFleetShip('galleon')), plan = planOf(c.player), [first, second] = plan.spaces.filter(s => s.kind === 'rigging');
  c.player.rooms[first.id].health = 10; c.player.rooms[second.id].health = 40;
  expect(shipLook(c, 'player', plan.vessel!).canvas).toEqual({ [first.id]: 'lost', [second.id]: 'torn' });
  expect(Object.values(shipLook(c, 'enemy', planOf(c.enemy).vessel!).canvas).every(s => s === 'sound')).toBe(true);
});

it('sinks the beaten ship and nobody else', () => {
  expect([sinking('win', 1, 1, false), sinking('win', 0, 1, false), sinking('lose', 0, SINKING * 2, false), sinking('lose', 1, 9, false)]).toEqual([1 / SINKING, 0, 1, 0]);
  expect([sinking('escaped', 0, 9, false), sinking('escaped', 1, 9, false), sinking(null, 0, 9, true), sinking('win', 1, 0, true)]).toEqual([0, 0, 0, 1]);
});
it('has someone tend the ward, and shows a blow only while the fight goes on', () => {
  const c = createFleetCombat(makeFleetShip('frigate')), ship = planOf(c.player), foe = planOf(c.enemy), cast = new Cast({ player: ship.vessel!, enemy: foe.vessel! });
  const at = (id: string) => cast.update(c, .1).find(q => q.id === id)!, tends = c.player.crew.find(p => ship.spaces[p.room].kind === 'ward')!, struck = c.player.crew[1];
  expect(at(tends.id).action).toBe('work');
  c.paused = false; step(c, .1); expect(at(struck.id).hurt).toBeUndefined();
  struck.health -= 10; expect(at(struck.id).hurt).toBe(0);
  c.result = 'lose'; expect(at(struck.id).hurt).toBeUndefined();
});
