import { describe, expect, it } from 'vitest';
import { createCruise, hire, takeSalvage } from './cruise';
import { harbourAt } from './cruise-chart';
import { harbourView } from './cruise-view';
import { companyMarkup, fittingsMarkup, offerMarkup, offersMarkup, routeMarkup } from './port-markup';

const offers = (c: ReturnType<typeof createCruise>) => harbourView(c)!.stops.flatMap(s => s.offers);
describe('a harbour on the page', () => {
  it('shows every offer once with its price, and what is settled cannot be pressed again', () => {
    const cruise = createCruise(5, 'brigantine'), all = offers(cruise), html = offersMarkup(harbourView(cruise)!);
    for (const o of all) expect(html.split(`data-offer="${o.id}"`).length, o.id).toBe(2);
    const first = all.find(o => o.person && o.available && !o.salvage)!; expect(hire(cruise, first.id).ok).toBe(true);
    expect(offersMarkup(harbourView(cruise)!)).toMatch(new RegExp(`data-offer="${first.id}" disabled>.*?Aboard`));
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
