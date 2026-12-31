/** Who sails (#34): both crews side by side, before a voyage starts. The Old Watch is picked already. */
import './crew-choice.css';
import { portraitUrl } from './battle-art';
import { CREWS, shipFor, type CrewId } from './crews';
import { emblemSvg, HOME_MARKS, markSvg, pirateMark } from './identity';
import type { Victory } from './logbook';

export function mountCrewChoice(root: HTMLElement, sail: (id: CrewId) => void, back: () => void) {
  root.innerHTML = `<p class="eyebrow">THE SAME SHIP, THE SAME GOLD</p><h2 id="dialog-title">Who sails with you?</h2>
    <div class="choices" role="group" aria-label="Starting crew">${CREWS.map((c, i) => `<button class="choice" data-start-crew="${c.id}" aria-pressed="${!i}"><strong>${c.name}</strong><em>${c.way}</em>
      <span class="watch">${shipFor(c.id).crew.map(p => `<span class="watch-hand"><span class="watch-face"><img src="${portraitUrl(p)}" alt="" draggable="false">${markSvg(pirateMark(p.name, HOME_MARKS[p.id]), 17)}</span><b>${p.name}</b><i>${p.trait}</i></span>`).join('')}</span>
      <small><b aria-hidden="true">+</b><span><span class="sr">Good at: </span>${c.good}</span></small><small class="gives"><b aria-hidden="true">−</b><span><span class="sr">Gives up: </span>${c.gives}</span></small></button>`).join('')}</div>
    <div class="dialog-actions"><button class="primary" id="sail-with"></button><button class="secondary" id="crew-back">Back</button></div>`;
  const cards = [...root.querySelectorAll<HTMLButtonElement>('[data-start-crew]')], go = root.querySelector<HTMLButtonElement>('#sail-with')!;
  let chosen: CrewId = CREWS[0].id;
  const show = () => { for (const c of cards) c.setAttribute('aria-pressed', String(c.dataset.startCrew === chosen)); go.textContent = `Sail with ${CREWS.find(c => c.id === chosen)!.name.replace(/^The /, 'the ')} →`; };
  for (const card of cards) card.addEventListener('click', () => { chosen = card.dataset.startCrew as CrewId; show(); });
  go.addEventListener('click', () => { if (go.disabled) return; go.disabled = true; sail(chosen); });
  root.querySelector('#crew-back')!.addEventListener('click', back);
  show(); go.focus({ preventScroll: true });
}
/** The logbook's mark on the title screen: the Sovereign's crown, struck, and the day she sank if it is known. It does nothing. */
export const victoryMark = (v: Victory | null) => v ? `<p class="victory-mark" id="victory-mark">${emblemSvg('bone-crown', 16)} The Pale Sovereign, sunk${v.won ? ` · ${new Date(v.won).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}</p>` : '';
