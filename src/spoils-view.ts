/** The one choice after the first Black Fin (#24). Pick a card, then take it: a tap left over from the battle keeps nothing. */
import './spoils.css';
import { SPOILS, SPOIL_IDS, type SpoilId } from './spoils';

export function mountSpoils(root: HTMLElement, take: (id: SpoilId) => void) {
  root.innerHTML = `<p class="eyebrow">SPOILS OF THE BLACK FIN</p><h2 id="dialog-title">She is going down. Keep one thing.</h2>
    <div class="choices" role="group" aria-label="What to keep">${SPOIL_IDS.map(id => { const s = SPOILS[id]; return `<button class="choice" data-spoil="${id}" aria-pressed="false"><span class="choice-reason">${s.use}</span><strong>${s.name}</strong><small>${s.effect} ${s.note}</small></button>`; }).join('')}</div>
    <div class="spoils-take"><button class="primary" id="take-spoils" disabled>Choose one</button><p>It lasts for the whole voyage.</p></div>`;
  const cards = [...root.querySelectorAll<HTMLButtonElement>('[data-spoil]')], button = root.querySelector<HTMLButtonElement>('#take-spoils')!;
  let chosen: SpoilId | null = null;
  for (const card of cards) card.addEventListener('click', () => {
    chosen = card.dataset.spoil as SpoilId;
    for (const c of cards) c.setAttribute('aria-pressed', String(c === card));
    button.disabled = false; button.textContent = `Keep ${SPOILS[chosen].name.replace(/^The /, 'the ')} →`;
  });
  button.addEventListener('click', () => { if (!chosen || button.disabled) return; button.disabled = true; take(chosen); });
  cards[0].focus();
}
