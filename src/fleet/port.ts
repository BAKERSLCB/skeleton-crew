/** The harbour screen of a cruise: it shows what lies here, passes each choice to the cruise and saves it. */
import { decline, hire, repair, rest, setSail, takeSalvage, buyFitting, type Cruise, type Done } from './cruise';
import { ask, hold, putAshore, ransom, setFree, survivorsAt, walkAway } from './cruise-captives';
import { chooseAmmunition, placeFitting, removeFitting, type Ammunition, type Item } from './cruise-fittings';
import { harbourView, type CaptiveChoice, type OfferView } from './cruise-view';
import { fleetIcon } from '../explore/icons';
import { fleet } from '../horizon/fleet';
import { lookOf, portrait } from './figures';
import { drawMooring } from './mooring';
import { captiveMarkup, companyMarkup, fittingsMarkup, logMarkup, nextText, offerMarkup, offersMarkup, routeMarkup } from './port-markup';

export interface PortHooks {
  modal(title: string, body: string): void; close(): void;
  /** Keeps the cruise. False when another tab has moved on, and then nothing here counts. */
  save(cruise: Cruise): boolean;
  sail(cruise: Cruise): void;
  /** Told after every choice, for a sound and a spoken line. */
  say(text: string, ok: boolean): void;
}
const el = (id: string) => document.getElementById(id)!;
const ENDINGS = { won: 'The Black Fin is beaten', away: 'Home, with the Black Fin still afloat', lost: 'Lost at sea' } as const;

const CHOICES: Record<CaptiveChoice, (cruise: Cruise, id: string) => Done> = { ransom, walkAway, putAshore, ask, hold };

export class Port {
  private cruise!: Cruise;
  constructor(private hooks: PortHooks) { new ResizeObserver(() => this.paint()).observe(el('mooring')); }
  get open() { return !el('port').hidden; }
  show(cruise: Cruise) { this.cruise = cruise; el('port').hidden = false; el('port-offers').scrollTop = 0; this.render(); }
  hide() { el('port').hidden = true; }

  private faces(root: ParentNode) {
    const crew = this.cruise.player.crew;
    root.querySelectorAll<HTMLCanvasElement>('canvas[data-face]').forEach(node => {
      const id = node.dataset.face!, at = crew.findIndex(p => p.id === id);
      portrait(node.getContext('2d')!, lookOf({ id, name: '' }, Math.max(0, at)));
    });
  }
  private paint() { if (this.open) drawMooring(el('mooring') as HTMLCanvasElement, this.cruise); }
  private render() {
    const { cruise } = this, v = harbourView(cruise), over = cruise.phase === 'over', { player } = cruise;
    el('port').classList.toggle('over', over);
    el('port-menu').innerHTML = fleetIcon(fleet.findIndex(f => f.id === cruise.hull) + 1);
    el('port-name').textContent = v ? v.harbour : ENDINGS[cruise.ending!];
    el('port-leg').textContent = v ? `Fight ${v.leg} of ${v.legs}` : cruise.ending === 'won' ? 'Six fights, one ship' : `Fight ${cruise.leg} of 6`;
    el('port-route').innerHTML = routeMarkup(cruise.leg, 6, cruise.ending === 'won');
    el('port-gold').querySelector('b')!.textContent = String(cruise.gold);
    el('port-hull').querySelector('i')!.style.width = `${player.hull / player.maxHull * 100}%`;
    el('port-hull').querySelector('small')!.textContent = `Hull ${player.hull}/${player.maxHull}`;
    el('port-crew').querySelector('small')!.textContent = v ? `${v.crew} of ${v.berths}` : String(player.crew.length);
    const offers = el('port-offers'), at = offers.scrollTop, held = document.activeElement instanceof HTMLElement && offers.contains(document.activeElement) ? document.activeElement.dataset.offer ?? document.activeElement.dataset.captive : undefined;
    offers.innerHTML = v ? offersMarkup(v) : logMarkup(cruise);
    offers.scrollTop = at; this.faces(offers);
    if (held) (offers.querySelector<HTMLElement>(`[data-offer="${CSS.escape(held)}"]:not(:disabled),[data-captive="${CSS.escape(held)}"]:not(:disabled)`) ?? el('port-sail')).focus({ preventScroll: true });
    if (v) {
      const next = nextText(v.next);
      el('port-next').innerHTML = `<strong></strong><small></small>`;
      el('port-next').children[0].textContent = next.name;
      el('port-next').children[1].textContent = v.next.warnings[0] ?? next.text; el('port-next').classList.toggle('bad', v.next.warnings.length > 0);
      (el('port-sail') as HTMLButtonElement).disabled = !v.sail.available;
    } else el('port-next').textContent = '';
    for (const id of ['port-fit', 'port-sail']) el(id).hidden = over;
    el('port-new').hidden = !over; el('port-crew').hidden = cruise.ending === 'lost';
    this.paint();
  }
  private find(id: string): OfferView | undefined { return harbourView(this.cruise)?.stops.flatMap(s => s.offers).find(o => o.id === id); }
  /** Makes one choice, keeps it and shows what changed. */
  private act(change: (cruise: Cruise) => Done, text?: string): boolean {
    const told = change(this.cruise);
    if (told.ok && !this.hooks.save(this.cruise)) return false;
    this.hooks.say(told.ok ? text ?? this.cruise.log.at(-1)!.text : told.reason, told.ok);
    this.render();
    return told.ok;
  }
  private company() { this.hooks.modal(`Crew · ${this.cruise.player.crew.length}`, companyMarkup(this.cruise)); this.faces(document.querySelector('dialog')!); }
  private captive(id: string) { const v = harbourView(this.cruise)?.captives; return v && [...v.dealer, ...v.survivors].find(p => p.id === id); }
  private fittings() { const v = harbourView(this.cruise); if (v) this.hooks.modal('Fittings', fittingsMarkup(v.fittings)); }
  private mendAll() {
    for (;;) {
      const v = harbourView(this.cruise)!, worst = v.stops.flatMap(s => s.offers).filter(o => o.id.split(':')[1] === 'room' && o.available)
        .sort((a, b) => b.cost - a.cost)[0];
      if (!worst || !repair(this.cruise, worst.id).ok) return;
    }
  }
  /** True when the button belonged to the harbour. */
  press(b: HTMLButtonElement): boolean {
    if (!this.open) return false;
    const { offer, take, salvage, decline: send, socket, item, shot, captive, choice, free } = b.dataset, { cruise } = this;
    if (offer) {
      const o = this.find(offer);
      if (!o) return true;
      if (o.action === 'repair') this.act(c => repair(c, offer));
      else if (o.action === 'rest') this.act(rest);
      else { this.hooks.modal(o.title, offerMarkup(o)); this.faces(document.querySelector('dialog')!); }
    } else if (take) { const o = this.find(take); this.hooks.close(); if (o) { const done = this.act(c => o.person ? hire(c, take) : buyFitting(c, take)); if (done && o.action === 'buyFitting') this.fittings(); } }
    else if (salvage) { this.hooks.close(); this.act(c => takeSalvage(c, salvage)); }
    else if (send) { this.hooks.close(); this.act(c => decline(c, send)); }
    else if (captive && choice) { this.hooks.close(); this.act(c => CHOICES[choice as CaptiveChoice](c, captive)); }
    else if (captive) { const p = this.captive(captive); if (p) { this.hooks.modal(p.person.name, captiveMarkup(p)); this.faces(document.querySelector('dialog')!); } }
    else if (free) { this.act(c => setFree(c, free)); this.company(); }
    else if (b.id === 'port-ashore') this.act(c => { for (const s of survivorsAt(c)) putAshore(c, s.offer); return { ok: true }; }, 'Everybody off the Black Fin went ashore, free');
    else if (socket) { if (b.getAttribute('aria-pressed') !== 'true') this.act(c => item === 'none' ? removeFitting(c, Number(socket)) : placeFitting(c, item as Item, Number(socket))); this.fittings(); }
    else if (shot) { if (b.getAttribute('aria-pressed') !== 'true') this.act(c => chooseAmmunition(c, shot as Ammunition), shot === 'chain' ? 'Chain shot loaded' : 'Round shot loaded'); this.fittings(); }
    else if (b.id === 'port-mend') { const had = cruise.gold; this.act(() => { this.mendAll(); return { ok: true }; }, `Rooms mended for ${had - cruise.gold} gold`); }
    else if (b.id === 'port-fit') this.fittings();
    else if (b.id === 'port-crew') this.company();
    else if (b.id === 'port-log') this.hooks.modal('Captain’s log', logMarkup(cruise));
    else if (b.id === 'port-sail') { if (setSail(cruise).ok && this.hooks.save(cruise)) this.hooks.sail(cruise); }
    else return false;
    return true;
  }
}
