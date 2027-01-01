import { expect, it } from 'vitest';
import { createLedger, remember } from '../crew-memory';
import { createCruise, hire, recorder, setSail } from './cruise';
import { settle, toBattle } from './cruise-battle';
import { harbourAt, waters } from './cruise-chart';
import { restoreCruise, snapshotCruise } from './cruise-save';
import { crewMarkup, everyone } from './crew-list';
import { firstMeeting, journal, personalMemory, shipmates } from './journal';
import { companyMarkup, profileMarkup } from './port-markup';

it('keeps the named pair through a later ordinary victory, a reload and the next muster', () => {
  const c = createCruise(12, 'brigantine');
  for (const leg of [1, 2]) {
    expect(setSail(c).ok).toBe(true);
    const fight = toBattle(c)!;
    const ledger = fight.ledger = createLedger(fight);
    if (leg === 1) {
      ledger.boarded.add('nell');
      ledger.together.set('nell|rook', 3);
    }
    fight.result = 'win'; fight.enemy.hull = 0;
    expect(settle(c, fight).ok).toBe(true);
    expect(shipmates(c)).toBe(leg === 1 ? 'Rook and Nell fought side by side.' : '');
  }
  const loaded = restoreCruise(snapshotCruise(c));
  if (loaded.status !== 'ok') throw Error('Lost the voyage');
  const ship = loaded.cruise, before = snapshotCruise(ship);
  expect(journal(ship, 'nell')).toEqual([
    { leg: 2, place: waters(12, 2).name, lines: ['Won a battle'] },
    { leg: 1, place: waters(12, 1).name, lines: ['Boarded and won', 'Fought beside Rook'] },
  ]);
  expect(companyMarkup(ship)).toContain('Fought beside Rook');
  expect(profileMarkup(ship, ship.player.crew.find(p => p.id === 'nell')!)).toContain('Fought beside Rook');
  expect(snapshotCruise(ship)).toBe(before);
  expect(setSail(ship).ok).toBe(true);
  const fight = toBattle(ship)!;
  expect(crewMarkup(fight, [], false, everyone(), ship.memory)).toContain('Fought beside Rook');
  expect(crewMarkup(fight, [], false, everyone())).not.toContain('Fought beside Rook');
});

it('keeps the recruit’s original introduction and separates a rescue at a wreck from a later battle', () => {
  const c = createCruise(12, 'brigantine');
  const port = harbourAt(c.seed, 1), offer = port.people.find(m => m.stop === 'wreck')!;
  expect(hire(c, offer.id).ok).toBe(true);
  const { id, line } = offer.person;
  expect(firstMeeting(c, id)).toBe(line);
  remember(recorder(c), id, 'victory');
  expect(journal(c, id)).toEqual([
    { leg: 1, place: waters(c.seed, 1).name, lines: ['Won a battle'] },
    { leg: 1, place: port.name, lines: ['Rescued at sea'] },
  ]);
  expect(personalMemory([{ arrival: 2, kind: 'downed' }, { arrival: 2, kind: 'rescued' }], [])).toBe('Carried home after falling');
});

it('uses an old shipmate’s name when known, never an internal id or raw markup', () => {
  const c = createCruise(11, 'brigantine');
  remember(recorder(c), 'nell', 'side-by-side', 'old-hand');
  expect(journal(c, 'nell')[0].lines).toEqual(['Fought side by side']);
  c.lost.push({ id: 'old-hand', name: '<name>', how: 'dead', leg: 1 });
  const card = profileMarkup(c, c.player.crew.find(p => p.id === 'nell')!);
  expect(card).toContain('Fought beside &#60;name&#62;');
  expect(card).not.toContain('old-hand');
  expect(companyMarkup(c)).not.toContain('<name>');
});
