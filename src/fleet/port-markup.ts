/** The harbour as markup. It reads the views in cruise-view.ts and decides nothing. Names pass through `safe`. */
import { isHeld, unrest, type Unrest } from '../captives';
import { loyaltyOf } from '../crew-memory';
import { spaceName } from '../plans';
import { CARGO } from '../cargo-raid';
import type { Cruise } from './cruise';
import { asFitted, type Ammunition, type Item } from './cruise-fittings';
import { conditionText, skillText, type CaptiveView, type HarbourView, type OfferView, type SocketView } from './cruise-view';
import { safe, tag, unrestMarkup } from './crew-list';
import { firstMeeting, journal, personalMemory } from './journal';

const glyph = (path: string) => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
export const icons = {
  coin: glyph('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v9M9.5 9.5h4a1.7 1.7 0 0 1 0 3.2h-3a1.7 1.7 0 0 0 0 3.2h4"/>'),
  timber: glyph('<path d="M3 17 17 3l4 4L7 21zM8 12l4 4m0-8 4 4"/>'),
  mend: glyph('<path d="M14 6l4 4M12 8l4 4M13 3l8 8-3 3-8-8zM11 10 3 18l3 3 8-8"/>'),
  deckgun: glyph('<path d="m3 10 14-5 2 5-14 5zM4 20h13"/><circle cx="9" cy="17" r="3"/>'),
  harpoon: glyph('<path d="M4 20 19 5M13 5h6v6M5 13l6 6"/>'),
  oars: glyph('<path d="M3 21 15 9M21 21 9 9M14 6l3-3 4 4-3 3zM10 6 7 3 3 7l3 3z"/>'),
  chain: glyph('<circle cx="6" cy="6" r="3.5"/><circle cx="18" cy="18" r="3.5"/><path d="m9 9 2 2m2 2 2 2"/>'),
  rest: glyph('<path d="M20 14A8.5 8.5 0 1 1 10 4a7 7 0 0 0 10 10z"/>'),
  done: glyph('<path d="m5 12 5 5L19 7"/>'),
  ashore: glyph('<path d="M3 20c3-3 6-3 9-3s6 0 9 3M12 4v9m-4-4 4 4 4-4"/>'),
  book: glyph('<path d="M4 4h6a2 2 0 0 1 2 2v14a3 3 0 0 0-3-2H4zM20 4h-6a2 2 0 0 0-2 2v14a3 3 0 0 1 3-2h5z"/>'),
};
const SETTLED = { joined: 'Aboard', declined: 'Sent on', salvage: 'Salvaged', bought: 'Bought', rested: 'Rested', won: '', escaped: '', lost: '', freed: 'Free', held: 'Held', plunder: 'Chest recovered' } as const;
const gold = (n: number) => `<span class="coin">${icons.coin}${n}<span class="unseen"> gold</span></span>`;
const cap = (text: string) => text[0].toUpperCase() + text.slice(1);
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
function mark(o: OfferView): string {
  if (o.person) return `<canvas width="84" height="84" data-face="${safe(o.person.id)}"></canvas>`;
  const kind = o.id.split(':')[1];
  return o.action === 'rest' ? icons.rest : kind === 'hull' ? icons.timber : kind === 'room' ? icons.mend : icons[kind as Item | 'chain'];
}
/** What the right-hand end of a row says: a price, or how it was settled. */
function price(o: OfferView): string {
  if (o.settled) return `<span class="settled">${icons.done}${SETTLED[o.settled]}</span>`;
  return o.cost ? gold(o.cost) : `<span class="free">${o.salvage ? 'Choose' : 'Free'}</span>`;
}
/** A row that is spent keeps its place and the keyboard, so nothing slides under a second tap and Enter pays only once. */
const spent = (yes: boolean) => yes ? 'aria-disabled="true"' : '';
function row(o: OfferView): string {
  const small = !o.settled && !o.available && o.canSalvage?.available ? '<small>Berths full · salvage to take</small>' : !o.settled && !o.available ? `<small class="no">${safe(o.reason)}</small>` : `<small>${safe(o.person ? `${cap(o.person.skill)} · ${o.person.condition.split(',')[0]}` : o.text)}</small>`;
  return `<button class="offer" data-offer="${safe(o.id)}" ${spent(!!o.settled)}><i>${mark(o)}</i><span><strong>${safe(o.title)}</strong>${small}</span>${price(o)}</button>`;
}
/** Somebody who is not free. The price is the dealer's, and is not on the row of anybody off the Black Fin: she has no say in it now. */
function captiveRow(p: CaptiveView): string {
  const end = p.settled ? `<span class="settled">${SETTLED[p.settled]}</span>` : p.cost ? gold(p.cost) : '<span class="free">Choose</span>';
  return `<button class="offer" data-captive="${safe(p.id)}" ${spent(!!p.settled)}><i><canvas width="84" height="84" data-face="${safe(p.person.id)}"></canvas></i><span><strong>${safe(p.person.name)}</strong>` +
    `<small>${safe(p.settled ? cap(p.from === 'fin' ? p.person.skill : 'was held by the dealer') : `${cap(p.person.condition.split(',')[0])} · ${p.person.skill}`)}</small></span>${end}</button>`;
}
function captivesMarkup({ dealer, survivors }: HarbourView['captives']): string {
  const waiting = survivors.filter(p => !p.settled);
  return (survivors.length ? `<h2>Off the Black Fin</h2>${waiting.length > 1 ? `<button class="offer" id="port-ashore"><i>${icons.ashore}</i><span><strong>Put all ${waiting.length} ashore</strong><small>Or they go when we sail</small></span><span class="free">Free</span></button>` : ''}${survivors.map(captiveRow).join('')}` : '') +
    (dealer.length ? `<h2>A dealer who holds people</h2>${dealer.map(captiveRow).join('')}` : '');
}
/** One person and every choice, each with what comes of it. Letting them go comes first. */
export function captiveMarkup(p: CaptiveView): string {
  return `<div id="offer"><canvas width="168" height="168" data-face="${safe(p.person.id)}"></canvas><div><p class="line">${safe(p.text)}</p><p>${safe(cap(p.person.skill))}. ${safe(cap(p.person.condition))}.${p.cost ? ` The dealer wants ${p.cost} gold.` : ''}</p></div></div>` +
    `<ul id="choices-made">${p.choices.map((x, i) => `<li><button ${i ? '' : 'class="primary"'} data-captive="${safe(p.id)}" data-choice="${x.id}" ${x.available ? '' : 'disabled'}>${x.label}${x.cost ? ` ${gold(x.cost)}` : ''}</button><small>${safe(x.means)}${x.available ? '' : ` <b class="no">${safe(x.reason)}.</b>`}</small></li>`).join('')}</ul>`;
}
export function offersMarkup(v: HarbourView): string {
  return captivesMarkup(v.captives) + v.stops.map(s => {
    const rooms = s.offers.filter(o => o.action === 'repair' && o.id.split(':')[1] === 'room'), broken = rooms.filter(o => !o.settled), cost = broken.reduce((n, o) => n + o.cost, 0);
    return `<h2>${safe(s.title)}</h2>${s.offers.filter(o => !rooms.includes(o)).map(row).join('')}` +
      (rooms.length > 1 ? `<button class="offer" id="port-mend" ${spent(!broken.some(o => o.available))}><i>${icons.mend}</i><span><strong>Mend ${broken.length === 1 ? 'the last room' : broken.length ? `${broken.length} rooms` : 'every room'}</strong><small>The worst first, as far as the gold goes</small></span>${broken.length ? gold(cost) : `<span class="settled">${icons.done}Mended</span>`}</button>` : '') +
      rooms.map(row).join('');
  }).join('');
}
/** One offer in full, with what it rules out. Taking somebody on or paying for iron is worth a second look. */
export function offerMarkup(o: OfferView): string {
  const p = o.person, rules = o.competes.length ? `<p>Rules out: ${o.competes.map(safe).join(', ')}.</p>` : '';
  const take = p ? o.salvage ? 'Take them aboard' : `Take them on ${gold(o.cost)}` : `Buy ${gold(o.cost)}`;
  return `<div id="offer">${p ? `<canvas width="168" height="168" data-face="${safe(p.id)}"></canvas>` : ''}<div>${p ? `<p class="line">“${safe(o.text)}”</p><p>${safe(cap(p.skill))}. ${safe(cap(p.condition))}.</p>` : `<p>${safe(o.text)}</p>`}${rules}${o.available ? '' : `<p class="no">${safe(o.reason)}</p>`}</div></div>` +
    `<div id="tools"><button class="primary" data-take="${safe(o.id)}" ${o.available ? '' : 'disabled'}>${take}</button>` +
    (o.salvage ? `<button data-salvage="${safe(o.id)}" ${o.canSalvage?.available ? '' : 'disabled'}>Work the wreck ${gold(o.salvage)}</button>` : '') + (p ? `<button data-decline="${safe(o.id)}">Send them on</button>` : '') + '</div>';
}
const NAMES: Record<Item | Ammunition | 'none', string> = { deckgun: 'Deck gun', harpoon: 'Harpoon', oars: 'Benches', round: 'Round shot', chain: 'Chain shot', none: 'Bare' };
export function fittingsMarkup({ sockets, spares, ammunition }: HarbourView['fittings']): string {
  const chip = (bay: number, item: Item | 'none', on: boolean, free: boolean) => `<button data-socket="${bay}" data-item="${item}" aria-pressed="${on}" ${on || free ? '' : 'disabled'}>${NAMES[item]}</button>`;
  const line = (s: SocketView) => `<li><strong>${safe(cap(s.place))}</strong><span>${chip(s.bay, 'none', !s.holds, true)}${s.takes.map(t => chip(s.bay, t, s.holds === t, spares[t] > 0)).join('')}</span></li>`;
  const spare = (Object.keys(spares) as Item[]).filter(k => spares[k]).map(k => `${NAMES[k]}${spares[k] > 1 ? ` × ${spares[k]}` : ''}`);
  return `<ul id="sockets">${sockets.map(line).join('')}${ammunition ? `<li><strong>Magazine</strong><span>${(['round', 'chain'] as const).map(a => `<button data-shot="${a}" aria-pressed="${ammunition === a}">${NAMES[a]}</button>`).join('')}</span></li>` : ''}</ul>` +
    `<p>${spare.length ? `Spare: ${spare.join(', ')}.` : 'No spares. A yard sells them, and some fights win one.'} Moving a fitting is free.</p>`;
}
export function companyMarkup(cruise: Cruise): string {
  const people = [...cruise.player.crew, ...cruise.ashore, ...cruise.lost];
  return unrestMarkup(unrest(cruise.player.crew, cruise.memory) satisfies Unrest) + `<div id="roster" class="company">${cruise.player.crew.map(p => {
    const past = personalMemory(cruise.memory.crew.find(r => r.id === p.id)?.memories ?? [], people);
    return `<div class="${p.health < 40 ? 'hurt' : ''}"><button data-profile="${safe(p.id)}" aria-haspopup="dialog"><canvas width="84" height="84" data-face="${safe(p.id)}"></canvas><span><strong>${safe(p.name)}${tag(isHeld(p) ? 'held' : null)}</strong><small>${safe(spaceName(asFitted(cruise), p.post!))} · ${conditionText(p.health, p.morale).split(',')[0]}</small>` +
      `<small class="${past ? 'memory' : ''}">${safe(past ?? cap(skillText(cruise.hull, p.trait)))}</small><span class="meter" role="img" aria-label="${Math.round(p.health)}% health"><i style="width:${Math.round(p.health)}%"></i></span></span></button>${isHeld(p) && cruise.phase === 'harbour' ? `<button data-free="${safe(p.id)}">Set free</button>` : ''}</div>`;
  }).join('')}</div>` + (cruise.lost.length ? `<p>Lost: ${cruise.lost.map(l => `${safe(l.name)} (${l.how === 'gone' ? 'left in the boat' : l.how})`).join(', ')}.</p>` : '') + (cruise.ashore.length ? `<p>Held here once, and gone: ${cruise.ashore.map(p => safe(p.name)).join(', ')}.</p>` : '');
}
export function profileMarkup(cruise: Cruise, p: Cruise['player']['crew'][number]): string {
  const events = journal(cruise, p.id), line = firstMeeting(cruise, p.id);
  const stats = [['Health', p.health], ['Morale', p.morale], ['Loyalty', loyaltyOf(cruise, p.id)]] as const;
  const role = p.trait === 'None' ? 'Deckhand' : p.trait;
  return `<section id="journal"><div class="mariner"><canvas width="168" height="168" data-face="${safe(p.id)}"></canvas>` +
    `<div><strong>${role} · ${safe(spaceName(asFitted(cruise), p.post!))}</strong><small>${safe(cap(skillText(cruise.hull, p.trait)))}</small>` +
    `<dl>${stats.map(([label, n]) => `<div><dt>${label}</dt><dd class="${n < 40 ? 'no' : ''}">${Math.round(n)}</dd></div>`).join('')}</dl></div>` +
    '<button id="company">‹ Crew</button></div>' +
    (line ? `<p class="character">${safe(line)}</p>` : '') +
    (events.length ? `<ol>${events.map(e => `<li><b>${e.leg}</b><div><strong>${safe(e.place)}</strong><p>${safe(e.lines.join('. '))}.</p></div></li>`).join('')}</ol>` :
      '<p>No memories yet. This log fills as you sail together.</p>') + '</section>';
}
export const logMarkup = (cruise: Cruise): string => `<ol id="log">${[...cruise.log].reverse().map(l => `<li><small>${l.leg}</small> ${safe(l.text)}</li>`).join('')}</ol>`;
export function routeMarkup(leg: number, legs: number, over = false): string {
  return Array.from({ length: legs }, (_, i) => `<i class="${i + 1 < leg || over ? 'past' : i + 1 === leg ? 'now' : ''}${i + 1 === legs ? ' flagship' : ''}"></i>`).join('');
}
export const nextText = (n: HarbourView['next']) => ({ name: n.waters, text: `${n.flagship ? 'Her flagship, a' : 'Black Fin'} ${n.hullName}, ${plural(n.crew, 'hand')}` });
/** Who waits outside, and what is not ready for her. The foot of the harbour has one line for each; a tap shows them in full. */
export function rivalMarkup(n: HarbourView['next']): string {
  const loot = n.chest ? `<span class="bounty">+${CARGO.gold} raid</span> · ` : '';
  return `<strong>${loot}${safe(n.waters)}</strong><small>${safe(nextText(n).text)}</small>${n.warnings.length ? `<small class="no">${safe(n.warnings.join(' · '))}</small>` : ''}`;
}
export function rivalDialog(n: HarbourView['next']): string {
  const loot = n.chest ? `<p><strong class="bounty">Optional raid · ${CARGO.gold} gold</strong><br>Send a party to the marked Cargo hold. Bring the pay chest home before the Black Fin sinks, then win the fight.</p>` : '';
  return `<p>${safe(n.text)}</p><p>${safe(nextText(n).text)}.${n.gunners ? ' Her best gun crews are aboard: they load faster and hit harder.' : ''}</p>${loot}${n.warnings.map(w => `<p class="no">${safe(w)}.</p>`).join('')}`;
}
