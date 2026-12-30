import { describe, expect, it } from 'vitest';
import { spaceName, type HullId } from '../plans';
import { BERTHS, createCruise, hire, repair, setSail, takeSalvage, type Cruise } from './cruise';
import { toBattle } from './cruise-battle';
import { hold } from './cruise-captives';
import { dealerAt, harbourAt, LEGS } from './cruise-chart';
import { placeFitting } from './cruise-fittings';
import { harbourView } from './cruise-view';
import { captiveMarkup, companyMarkup, fittingsMarkup, offerMarkup, offersMarkup, rivalDialog, rivalMarkup, routeMarkup } from './port-markup';

const offers = (c: ReturnType<typeof createCruise>) => harbourView(c)!.stops.flatMap(s => s.offers);
describe('a harbour on the page', () => {
  it('shows every offer once with its price, and what is settled cannot be pressed again', () => {
    const cruise = createCruise(5, 'brigantine'), all = offers(cruise), html = offersMarkup(harbourView(cruise)!);
    for (const o of all) expect(html.split(`data-offer="${o.id}"`).length, o.id).toBe(2);
    const first = all.find(o => o.person && o.available && !o.salvage)!; expect(hire(cruise, first.id).ok).toBe(true);
    expect(offersMarkup(harbourView(cruise)!)).toMatch(new RegExp(`data-offer="${first.id}" aria-disabled="true">.*?Aboard`));
    expect(companyMarkup(cruise)).toContain(first.person!.name);
  });
  it('says why something cannot be had, and what it would rule out', () => {
    const poor = offers(createCruise(5, 'sloop')).find(o => o.reason.startsWith('Need'))!;
    expect(offerMarkup(poor)).toContain(poor.reason); expect(offerMarkup(poor)).toMatch(/data-take="[^"]+" disabled/);
    const torn = Array.from({ length: 30 }, (_, seed) => offers(createCruise(seed, 'sloop'))).flat().find(o => o.available && o.competes.length)!;
    expect(offerMarkup(torn)).toContain(`Rules out: ${torn.competes[0]}`);
  });
  it('offers a wreck as people or cargo, never both', () => {
    const seed = Array.from({ length: 50 }, (_, i) => i).find(i => harbourAt(i, 1).people.some(p => p.stop === 'wreck'))!, cruise = createCruise(seed, 'frigate'), wreck = offers(cruise).find(o => o.salvage)!;
    expect(offerMarkup(wreck)).toContain(`data-salvage="${wreck.id}"`);
    expect(takeSalvage(cruise, wreck.id).ok).toBe(true); expect(hire(cruise, wreck.id).ok).toBe(false);
    expect(offersMarkup(harbourView(cruise)!)).toContain('Salvaged');
  });
  it('gathers a badly knocked-about ship into one line', () => {
    const cruise = createCruise(5, 'galleon'); cruise.player.rooms.slice(0, 9).forEach(r => { r.health = 40; });
    expect(offersMarkup(harbourView(cruise)!)).toContain('Mend 9 rooms');
  });
  it('keeps every row in its place while rooms are mended', () => {
    const cruise = createCruise(6, 'galleon'), rows = () => [...offersMarkup(harbourView(cruise)!).matchAll(/data-offer="([^"]+)"|id="(port-mend)"/g)].map(m => m[1] ?? m[2]);
    Object.assign(cruise, { leg: 5, gold: 200 }); [2, 4, 5].forEach(i => { cruise.player.rooms[i].health = 40; });
    const before = rows(); expect(before).toContain('port-mend');
    for (const [room, says] of [[4, 'Mend 2 rooms'], [2, 'Mend the last room'], [5, 'Mend every room']] as const) {
      expect(repair(cruise, `5:room:${room}`).ok).toBe(true); expect(rows()).toEqual(before); expect(offersMarkup(harbourView(cruise)!)).toContain(says);
    }
    expect(offersMarkup(harbourView(cruise)!)).toContain('id="port-mend" aria-disabled="true"');
  });
  it('calls every place what the battle calls it', () => {
    const same = (cruise: Cruise) => {
      const sailed = structuredClone(cruise); expect(setSail(sailed).ok).toBe(true); const { player } = toBattle(sailed)!, html = companyMarkup(cruise);
      for (const p of player.crew) expect(html).toContain(`${p.name}</strong><small>${spaceName(player, p.post!)} ·`);
      return html;
    };
    const cruise = createCruise(6, 'brigantine'), rail = cruise.player.crew.find(p => p.name === 'Nell')!.post!;
    expect(same(cruise)).toMatch(/Nell<\/strong><small>Rail ·/);
    cruise.spares.deckgun = 1; expect(placeFitting(cruise, 'deckgun', rail).ok).toBe(true); expect(same(cruise)).toMatch(/Nell<\/strong><small>Deck gun( \d)? ·/);
    cruise.leg = 5; cruise.player.rooms[rail].health = 40; expect(offersMarkup(harbourView(cruise)!)).not.toContain('Mend Harpoon');
    expect(harbourView(cruise)!.ship.damaged[0].name).toMatch(/^Deck gun/);
  });
  it('names the next Black Fin beside everything that is wrong', () => {
    const cruise = createCruise(6, 'galleon'); cruise.leg = 5; expect(rivalMarkup(harbourView(cruise)!.next)).not.toContain('class="no"');
    cruise.player.hull = 1; cruise.player.crew[1].health = 10;
    const { next } = harbourView(cruise)!;
    for (const html of [rivalMarkup(next), rivalDialog(next)]) { expect(html).toMatch(/Black Fin \w+, \d+ hands/); expect(html).toContain('The hull is at 1 of 180'); expect(html).toContain(`Badly hurt: ${cruise.player.crew[1].name}`); }
  });
  it('still offers the salvage when the berths are full', () => {
    const cruise = createCruise(6, 'sloop'); cruise.leg = 5;
    while (cruise.player.crew.length < BERTHS.sloop) cruise.player.crew.push({ ...cruise.player.crew[0], id: `x${cruise.player.crew.length}` });
    const wreck = offersMarkup(harbourView(cruise)!).split('<button').find(b => b.includes(':wreck"'))!;
    expect(wreck).toContain('<small>Berths full · salvage to take</small>');
    expect(takeSalvage(cruise, '5:wreck').ok).toBe(true); expect(offersMarkup(harbourView(cruise)!)).not.toContain('Berths full');
  });
  it('only lets a spare be fitted where it goes', () => {
    const v = harbourView(createCruise(5, 'brigantine'))!, html = fittingsMarkup(v.fittings);
    expect(html).toMatch(/data-item="harpoon" aria-pressed="false" disabled/);
    expect(fittingsMarkup({ ...v.fittings, spares: { ...v.fittings.spares, harpoon: 1 } })).not.toMatch(/data-item="harpoon" aria-pressed="false" disabled/);
  });
  it('escapes whatever it is given', () => {
    const cruise = createCruise(5, 'brigantine'); cruise.player.crew[0].name = '<img onerror=x>';
    expect(companyMarkup(cruise)).not.toContain('<img');
  });
  it('marks the way travelled', () => expect(routeMarkup(3, 6).match(/past/g)).toHaveLength(2));
});
describe('people who are held, on the page (#78)', () => {
  const seed = 4, leg = Array.from({ length: LEGS }, (_, i) => i + 1).find(l => dealerAt(seed, l).length)!;
  /** Moored where the dealer is, with two of the last ship's hands waiting for a word. */
  const moored = (hull: HullId = 'brigantine') => { const cruise = createCruise(seed, hull); cruise.leg = leg; cruise.survivors = [0, 1].map(i => ({ id: `fin-${leg - 1}-${i}`, health: 20 + i * 60, water: i === 0 })); return cruise; };
  it('gives everybody one row, and nothing is done until a choice is made on their own card', () => {
    const cruise = moored(), v = harbourView(cruise)!, html = offersMarkup(v), all = [...v.captives.dealer, ...v.captives.survivors];
    expect(all.length).toBeGreaterThan(2);
    for (const p of all) { expect(html.split(`data-captive="${p.id}"`).length, p.id).toBe(2); expect(html).toContain(p.person.name); }
    expect(html).not.toContain('data-choice'); expect(html).toContain('Put all 2 ashore');
    expect(captiveMarkup(v.captives.survivors[0])).toMatch(/badly hurt/i);
  });
  it('puts letting them go first, and says what holding them is', () => {
    const v = harbourView(moored())!;
    for (const p of [...v.captives.dealer, ...v.captives.survivors]) {
      const html = captiveMarkup(p), order = [...html.matchAll(/data-choice="(\w+)"/g)].map(m => m[1]);
      expect(['ransom', 'putAshore']).toContain(order[0]); expect(order.at(-1)).toBe('hold'); expect(html).toContain('They never agreed to it.');
    }
  });
  it('says why a choice cannot be made, and leaves the way out open', () => {
    const cruise = moored('sloop'); while (cruise.player.crew.length < BERTHS.sloop) cruise.player.crew.push({ ...cruise.player.crew[0], id: `x${cruise.player.crew.length}` });
    const [p] = harbourView(cruise)!.captives.survivors, html = captiveMarkup(p);
    expect(html).toMatch(/data-choice="hold"[^>]*disabled/); expect(html).toContain('No berth free'); expect(html).not.toMatch(/data-choice="putAshore"[^>]*disabled/);
  });
  it('shows who is held, why the ship is uneasy, and a way to let them go', () => {
    const cruise = moored(), [p] = harbourView(cruise)!.captives.survivors; expect(companyMarkup(cruise)).not.toMatch(/Unrest|data-free/);
    expect(hold(cruise, p.id).ok).toBe(true);
    const html = companyMarkup(cruise); expect(html).toMatch(/Unrest \d+ of 100/); expect(html).toContain(`data-free="${cruise.player.crew.at(-1)!.id}"`); expect(html).toContain('data-status="held"');
    expect(offersMarkup(harbourView(cruise)!)).toMatch(new RegExp(`data-captive="${p.id}" aria-disabled="true">.*?Held`));
  });
});
