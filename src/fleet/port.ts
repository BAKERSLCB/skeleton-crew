/** The harbour screen of a cruise: it shows what lies here, passes each choice to the cruise and saves it. */
import { decline, hire, repair, rest, setSail, takeSalvage, buyFitting, type Cruise, type Done } from './cruise';
import { ask, hold, putAshore, ransom, setFree, survivorsAt, walkAway } from './cruise-captives';
import { chooseAmmunition, placeFitting, removeFitting, type Ammunition, type Item } from './cruise-fittings';
import { harbourView, type CaptiveChoice, type OfferView } from './cruise-view';
import { fleetIcon } from '../explore/icons';
import { fleet } from '../horizon/fleet';
import { lookOf, portrait } from './figures';
import { drawMooring } from './mooring';
import { captiveMarkup, companyMarkup, fittingsMarkup, logMarkup, offerMarkup, offersMarkup, profileMarkup, rivalDialog, rivalMarkup, routeMarkup } from './port-markup';
import { safe } from './crew-list';

export interface PortHooks {
  modal(title: string, body: string): void; close(): void;
  /** Keeps the cruise. False when another tab has moved on: nothing here counts then, and the page has already opened what is true now. */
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
  /** The offer last opened. Its row may be made again while a dialog lies over it. */
  private row = '';
  constructor(private hooks: PortHooks) { new ResizeObserver(() => this.paint()).observe(el('mooring')); }
  get open() { return !el('port').hidden; }
  show(cruise: Cruise) { this.cruise = cruise; this.cover(true); el('port-offers').scrollTop = 0; this.render(); el('port-name').focus({ preventScroll: true }); }
  hide() { this.cover(false); }
  /** Back to that row when a closing dialog leaves the keyboard nowhere. */
  keep() { if (document.activeElement?.closest('#port')) return; (el('port-offers').querySelector<HTMLElement>(this.row || 'button') ?? el('port-name')).focus({ preventScroll: true }); }
  /** The battle behind the harbour is out of reach of a keyboard and a screen reader too. */
  private cover(on: boolean) {
    el('port').hidden = !on;
    document.querySelectorAll<HTMLElement>('main > :not(#port)').forEach(node => { node.inert = on; });
  }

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
    el('port-gold').querySelector('b')!.textContent = String(cruise.gold); el('port-gold').setAttribute('aria-label', `${cruise.gold} gold`);
    el('port-hull').querySelector('i')!.style.width = `${player.hull / player.maxHull * 100}%`;
    el('port-hull').querySelector('small')!.textContent = `Hull ${player.hull}/${player.maxHull}`;
    el('port-crew').querySelector('small')!.textContent = v ? `${v.crew} of ${v.berths}` : String(player.crew.length);
    const offers = el('port-offers'), at = offers.scrollTop, held = document.activeElement instanceof HTMLElement && offers.contains(document.activeElement) ? document.activeElement : null, again = held && (held.id ? `#${held.id}` : held.dataset.captive ? `[data-captive="${CSS.escape(held.dataset.captive)}"]` : `[data-offer="${CSS.escape(held.dataset.offer ?? '')}"]`);
    offers.innerHTML = v ? offersMarkup(v) : logMarkup(cruise);
    offers.scrollTop = at; this.faces(offers);
    // Never on to Set sail or another price: a second Enter has to be harmless.
    if (again) (offers.querySelector<HTMLElement>(again) ?? el('port-name')).focus({ preventScroll: true });
    if (v) {
      el('port-next').innerHTML = rivalMarkup(v.next);
      (el('port-sail') as HTMLButtonElement).disabled = !v.sail.available;
    }
    for (const id of ['port-next', 'port-fit', 'port-sail']) el(id).hidden = over;
    el('port-new').hidden = !over; el('port-crew').hidden = cruise.ending === 'lost';
    this.paint();
  }
  private find(id: string): OfferView | undefined { return harbourView(this.cruise)?.stops.flatMap(s => s.offers).find(o => o.id === id); }
  /** Makes one choice, keeps it and shows what changed. `text` is asked for once it is made. */
  private act(change: (cruise: Cruise) => Done, text?: () => string): boolean {
    const told = change(this.cruise);
    if (told.ok && !this.hooks.save(this.cruise)) return false;
    this.hooks.say(told.ok ? text?.() ?? this.cruise.log.at(-1)!.text : told.reason, told.ok);
    this.render();
    return told.ok;
  }
  private company() { this.hooks.modal(`Crew · ${this.cruise.player.crew.length}`, companyMarkup(this.cruise)); this.faces(document.querySelector('dialog')!); }
  private captive(id: string) { const v = harbourView(this.cruise)?.captives; return v && [...v.dealer, ...v.survivors].find(p => p.id === id); }
  private fittings() { const v = harbourView(this.cruise); if (v) this.hooks.modal('Fittings', fittingsMarkup(v.fittings)); }
  private mendAll() {
    const had = this.cruise.gold, broken = () => harbourView(this.cruise)!.stops.flatMap(s => s.offers).filter(o => o.id.split(':')[1] === 'room' && !o.settled), all = broken().length;
    let mended = 0;
    this.act(cruise => {
      for (let worst; (worst = broken().filter(o => o.available).sort((a, b) => b.cost - a.cost)[0]) && repair(cruise, worst.id).ok;) mended++;
      return { ok: true };
    }, () => `${mended < all ? `${mended} of ${all}` : all} room${all === 1 ? '' : 's'} mended for ${had - this.cruise.gold} gold`);
  }
  /** True when the button belonged to the harbour. */
  press(b: HTMLButtonElement): boolean {
    if (!this.open) return false;
    if (b.getAttribute('aria-disabled') === 'true') return true;
    const { offer, take, salvage, decline: send, socket, item, shot, captive, choice, free } = b.dataset, { cruise } = this;
    if (b.dataset.profile) {
      const p = cruise.player.crew.find(p => p.id === b.dataset.profile);
      if (!p) return true;
      this.hooks.modal(safe(p.name) + ' · Log', profileMarkup(cruise, p));
      this.faces(document.querySelector('dialog')!);
      el('company').focus();
    } else if (b.id === 'company') {
      const id = el('journal').querySelector('canvas')!.dataset.face!;
      this.company();
      const card = document.querySelector<HTMLButtonElement>(`[data-profile="${CSS.escape(id)}"]`);
      card?.focus({ preventScroll: true }); card?.scrollIntoView({ block: 'nearest' });
    } else if (offer) {
      this.row = `[data-offer="${CSS.escape(offer)}"]`;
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
    else if (free) { if (this.act(c => setFree(c, free))) this.company(); }
    else if (b.id === 'port-ashore') this.act(c => { for (const s of survivorsAt(c)) putAshore(c, s.offer); return { ok: true }; }, () => 'Everybody off the Black Fin went ashore, free');
    else if (socket) { if (b.getAttribute('aria-pressed') !== 'true' && this.act(c => item === 'none' ? removeFitting(c, Number(socket)) : placeFitting(c, item as Item, Number(socket)))) this.fittings(); }
    else if (shot) { if (b.getAttribute('aria-pressed') !== 'true' && this.act(c => chooseAmmunition(c, shot as Ammunition), () => shot === 'chain' ? 'Chain shot loaded' : 'Round shot loaded')) this.fittings(); }
    else if (b.id === 'port-mend') this.mendAll();
    else if (b.id === 'port-next') { const v = harbourView(cruise); if (v) this.hooks.modal(`Next · ${v.next.waters}`, rivalDialog(v.next)); }
    else if (b.id === 'port-fit') this.fittings();
    else if (b.id === 'port-crew') this.company();
    else if (b.id === 'port-log') this.hooks.modal('Captain’s log', logMarkup(cruise));
    else if (b.id === 'port-sail') { if (setSail(cruise).ok && this.hooks.save(cruise)) this.hooks.sail(cruise); }
    else return false;
    return true;
  }
}
