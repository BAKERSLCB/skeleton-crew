/** The end of a voyage and the list of past ones (#33), as markup. Saved text is always escaped. */
import './end.css';
import { ENDINGS, type Recap } from './recap';
import { escapeHtml as esc, hullText } from './text';

const stats = (r: Recap) => `<div class="end-stats"><span><b>${r.gold}</b> GOLD</span><span><b>${hullText(r.hull, r.maxHull)}</b> HULL</span><span><b>${r.standing}/${r.crew}</b> STANDING</span></div>`;
const route = (r: Recap) => `<ol class="end-route" aria-label="Route">${r.route.map(name => `<li>${esc(name)}</li>`).join('')}</ol>`;

/** `unlocked`: this voyage was the first victory, so the second crew is ready to sail (#34). */
export function endScreen(r: Recap, log: string[], unlocked = false): string {
  const won = r.ending === 'victory';
  return `<main class="end-screen" data-ending="${r.ending}"><div class="end-body"><section class="end-story"><p class="eyebrow">${ENDINGS[r.ending]}</p><h1>${won ? 'The living <br><em>have the last word.</em>' : 'The sea keeps <br><em>her secrets.</em>'}</h1><p class="intro-copy">${esc(r.reason)}</p>${r.why ? `<p class="end-why">${esc(r.why)}</p>` : ''}${stats(r)}</section>
    <section class="end-tale">${unlocked ? '<h2>A second crew</h2><p class="end-unlock" id="end-unlock">The Red Watch has heard, and wants a berth. Choose who sails with you next time.</p>' : ''}${r.highlight ? `<h2>One to remember</h2><p class="end-highlight">${esc(r.highlight)}</p>` : ''}<h2>The route</h2>${route(r)}${r.gains.length ? `<h2>Won on the way</h2><p class="end-gains">${r.gains.map(esc).join(' · ')}</p>` : ''}<h2>The ship’s log</h2><ol class="log">${log.map(l => `<li>${esc(l)}</li>`).join('')}</ol></section></div>
    <div class="dialog-actions end-actions"><button id="restart" class="primary">Sail another day ↻</button><button id="end-title" class="secondary">Title screen</button></div></main>`;
}
const day = (time: number) => time ? new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
export function pastVoyages(voyages: Recap[]): string {
  return `<p class="eyebrow">ON THIS DEVICE</p><h2 id="dialog-title">Past voyages</h2><ol class="past-voyages">${voyages.map(r => `<li data-ending="${r.ending}"><h3>${ENDINGS[r.ending]} <small>${esc([r.place, `depth ${r.depth}`, day(r.begun)].filter(Boolean).join(' · '))}</small></h3><p>${esc([r.reason.replace(/([^.])$/, '$1.'), r.why, r.highlight].filter(Boolean).join(' '))}</p>${route(r)}<p class="past-counts">${esc([`${r.gold} gold`, `${hullText(r.hull, r.maxHull)}/${r.maxHull} hull`, `${r.standing}/${r.crew} standing`, ...r.gains].join(' · '))}</p></li>`).join('')}</ol>
    <div class="dialog-actions"><button class="primary" id="close">Back →</button><button class="secondary" id="clear-history">Clear past voyages</button></div>`;
}
