import './chart.css';
import { nodeAt, passages, reachableFrom, type ChartNode } from './chart';
import { chartOutlook, FOG, previewJump, REWARDS, type JumpPreview, type Outlook } from './run';
import type { MountedView, RunState } from './contracts';
import { bellSvg, emblemSvg, nodeName, SHIPS } from './identity';
import { riskWarning } from './crew-memory';
import { offersText } from './encounters';
import { dueAt } from './owed';
import { enemyAt, PROFILES } from './profiles';
import { BELL } from './bell';
import { ROUGH } from './story-deck';
import { atApproach, REFIT, REFITS } from './shipwright';
import { escapeHtml as esc, hullText, upper } from './text';
/** Battle and boss nodes show the enemy ship's emblem (shape, not colour) beside the name. */
function nodeIcon(n: ChartNode) {
  const id = enemyAt(n);
  return id ? `<span class="node-emblem">${emblemSvg(SHIPS[id].emblem, 15)}</span>${icons[n.kind]}` : icons[n.kind];
}
/** The word under each place. Shape and words carry the meaning, never colour alone. */
const OUTLOOK: Record<Outlook, { label: string; spoken: string }> = {
  here: { label: '● YOU', spoken: 'current position' }, cleared: { label: '✓ CLEARED', spoken: 'cleared' },
  safe: { label: 'SAFE', spoken: 'next stop, safe from the fog' }, danger: { label: `⚠ −${FOG.damage} HULL`, spoken: `next stop, the fog catches you for ${FOG.damage} hull` }, fatal: { label: '✖ FATAL', spoken: 'next stop, ends the voyage' },
  covered: { label: '▧ COVERED', spoken: 'covered by fog' }, ahead: { label: 'FARTHER ON', spoken: 'farther on, not the next stop' }, unreachable: { label: 'NO ROUTE', spoken: 'no route from here' },
};
/** Where the fog stands now. */
export function fogStatus(run: RunState): string {
  return `Fog advances on sailing · Front ${run.fogFront} · Separation ${nodeAt(run.chart, run.currentNode)!.depth - run.fogFront}${run.fogContacts ? ' · Next contact is fatal' : ''}`;
}
/** What the fog will do on a passage, before Sail. The wreck and its rough water are in `stopOffers`. */
export function passageForecast(p: JumpPreview): string {
  if (!p.ok) return p.reason;
  const after = `front ${p.nextFront}, separation ${p.separation}`, sail = `${p.jumpCost === 2 ? '⚠ Treacherous' : 'Normal'} passage · Fog +${p.jumpCost}`;
  if (!p.damage) return `${sail} → ${after}${p.rough ? '' : ' · No hull damage'}`;
  if (!p.fatal) return `${sail}: −${p.damage} hull, then you slip clear → ${after}`;
  return `${sail} → ${after} · −${p.damage} hull · FATAL: ${p.contacts >= FOG.fatalContacts ? 'second contact' : 'ship sinks'}`;
}
/** What a stop pays, before Sail: the wreckage on the way and what it costs, a promise that comes true there, and the story's two offers or the gold and habit of a raider who can still be met. `prize`: the bell in her hold (#28), what it asks and what it is good for, or who brought it home. */
export function stopOffers(run: RunState, id: string): { arrival: string[]; offers: string; prize?: string } {
  const n = nodeAt(run.chart, id)!, p = previewJump(run, id);
  const arrival = p.ok && !p.fatal ? [...p.salvage ? [`◈ Wreck in rough water: +${p.salvage} gold${p.rough ? `, −${hullText(p.rough, ROUGH)} hull` : ''}`] : [], ...dueAt(run, n.depth, p.damage + p.rough).map(d => `${d.later.by}: ${d.effect}`)] : [];
  if (n.encounterId) return { arrival, offers: `Offers: ${offersText(n.encounterId).join(' <i>or</i> ')}` };
  const enemy = enemyAt(n), habit = enemy && PROFILES[enemy].habit;
  if (n.kind === 'battle') {
    if (run.bell?.from === id) return { arrival, offers: '', prize: `${run.bell.name} brought her bell home. ${BELL.use}` };
    if (p.ok ? p.fatal : id === run.currentNode || !reachableFrom(run.chart, run.currentNode).has(id)) return { arrival, offers: '' };
    return { arrival, offers: `${habit ? `⚠ ${upper(habit)} · ` : ''}+${REWARDS.battle} gold if you sink her`, ...(PROFILES[enemy!].bell ? { prize: `Optional: her bell. Whoever takes it from her Cargo hold must get home alive before she sinks. ${BELL.use}` } : {}) };
  }
  if (n.kind !== 'boss' || !atApproach(run)) return { arrival, offers: '' };
  return { arrival, offers: run.refit ? `✓ The last shipwright ${REFITS[run.refit].done}.` : '' };
}
const icons = { start: '⚓', encounter: '◇', battle: '☠', port: '☼', boss: '♛' };
const x = (n: ChartNode) => 20 + n.depth * 150;
const y = (n: ChartNode) => 6 + n.lane * 56;
export function mountChart(root: HTMLElement, read: () => RunState, commands: { sail(nodeId: string): void; journal(): void; crew?(): void; shipwright?(): void }): MountedView {
  const run = read(), choices = passages(run.chart, run.currentNode), outlook = chartOutlook(run);
  let selected = choices[0]?.to || run.currentNode, disposed = false;
  const controller = new AbortController();
  root.className = 'chart-r2';
  const warning = run.memory ? riskWarning(run) : null;
  root.innerHTML = `<div class="status-strip"><span>WAYWARD ${hullText(run.player.hull, run.player.maxHull)}/${run.player.maxHull} hull · ${run.player.crew.length} crew · ${Math.round(run.player.crew.reduce((n,p) => n + p.morale,0) / (run.player.crew.length || 1))} morale<br><small>${fogStatus(run)}</small>${warning ? `<br><b class="mutiny-risk" data-level="${warning.level}" role="status"></b>` : ''}</span><span class="strip-actions">${commands.crew ? '<button data-crew-roster aria-haspopup="dialog">Crew</button>' : ''}<button data-log>Ship’s log</button></span></div>
    <div class="chart-nav"><button data-scroll="-1" aria-label="Previous chart section">←</button><span>☠ Battle · ◇ Encounter · ☼ Port · ♛ Boss · ▧ Covered fog<br>— Normal +1 · ┄ Treacherous +2, rough, ◈ wreck · Depth 5 → final approach</span><button data-scroll="1" aria-label="Next chart section">→</button></div>
    <div class="chart-scroll" tabindex="0" aria-label="Three lane sea chart"><div class="chart-map">
    <div class="fog-bank" style="width:${Math.max(0, Math.min(1050, 150 * run.fogFront + 140))}px" aria-hidden="true"></div>
    <svg width="1070" height="168" aria-hidden="true">${run.chart.edges.map(e => { const a=nodeAt(run.chart,e.from)!,b=nodeAt(run.chart,e.to)!;return `<path class="${e.jumpCost === 2 ? 'treacherous' : ''}" d="M${x(a)+55},${y(a)+22} L${x(b)+55},${y(b)+22}"/>`; }).join('')}</svg>
    ${run.chart.nodes.map(n => { const state = outlook.get(n.id)!, enemy = enemyAt(n), p = previewJump(run, n.id), salvage = p.ok ? p.salvage : 0, rough = p.ok && p.rough ? hullText(p.rough, ROUGH) : ''; return `<button class="sea-node ${state} ${rough ? 'rough' : ''} ${n.depth <= run.fogFront ? 'in-fog' : ''}" data-node="${n.id}" style="left:${x(n)}px;top:${y(n)}px" aria-label="${nodeName(n)}, ${n.kind}${enemy ? ` (${SHIPS[enemy].epithet})` : ''}, depth ${n.depth}, ${OUTLOOK[state].spoken}${run.bell?.from === n.id ? ', her bell is aboard' : ''}${rough ? `, rough water costs ${rough} hull` : ''}${salvage ? `, a wreck on the way pays ${salvage} gold` : ''}">${nodeIcon(n)} ${nodeName(n, true)}<small>${p.ok && rough ? `${p.damage ? '⚠ ' : ''}−${hullText(p.damage + p.rough, p.damage + ROUGH)} HULL` : OUTLOOK[state].label}${run.bell?.from === n.id ? ' · BELL' : ''}${salvage ? ` ◈+${salvage}` : ''}</small></button>`; }).join('')}</div></div>
    <div class="chart-details"><div data-detail aria-live="polite"></div>${commands.shipwright && atApproach(run) && !run.refit ? '<button data-shipwright class="secondary" aria-haspopup="dialog">Shipwright · ◈' + REFIT.price + '</button>' : ''}<button data-sail class="primary">Sail →</button></div>`;
  const scroll = root.querySelector<HTMLElement>('.chart-scroll')!;
  const detail = root.querySelector<HTMLElement>('[data-detail]')!, sail = root.querySelector<HTMLButtonElement>('[data-sail]')!;
  function select(id: string) {
    selected = id; const n=nodeAt(read().chart,id)!, p=previewJump(read(),id);
    root.querySelectorAll<HTMLButtonElement>('[data-node]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.node === id)));
    const enemy = enemyAt(n), ship = enemy ? SHIPS[enemy] : null, paid = stopOffers(read(), id);
    detail.classList.toggle('pays', !!paid.arrival.length);
    detail.innerHTML = `<strong>${nodeName(n)}</strong> · ${n.kind}${ship ? ` <span class="enemy-preview">${emblemSvg(ship.emblem, 16)} <span class="enemy-looks">${ship.epithet}</span></span>` : ''}${paid.arrival.map(line => ` <b class="stop-pays">${esc(line)}</b>`).join('')}<br>${passageForecast(p)}${paid.offers ? `<br><span class="stop-offers">${paid.offers}</span>` : ''}${paid.prize ? `<br><span class="stop-offers">${bellSvg()} ${esc(paid.prize)}</span>` : ''}`;
    sail.disabled = !p.ok; sail.textContent = p.ok && p.damage ? `${p.fatal ? 'Fatal' : 'Dangerous'} Sail · confirm →` : 'Sail →';
  }
  const listen = (element: Element, callback: () => void) => element.addEventListener('click',callback,{signal:controller.signal});
  root.querySelectorAll<HTMLButtonElement>('[data-node]').forEach(b=>listen(b,()=>select(b.dataset.node!)));
  root.querySelectorAll<HTMLButtonElement>('[data-scroll]').forEach(b=>listen(b,()=>scroll.scrollBy({left:Number(b.dataset.scroll)*150,behavior:'auto'})));
  listen(root.querySelector('[data-log]')!,commands.journal);
  const crewButton = root.querySelector('[data-crew-roster]'); if (crewButton && commands.crew) listen(crewButton, commands.crew);
  const shipwright = root.querySelector('[data-shipwright]'); if (shipwright && commands.shipwright) listen(shipwright, commands.shipwright);
  // Restored names reach the warning as text, never markup.
  const risk = root.querySelector('.mutiny-risk'); if (risk && warning) risk.textContent = warning.text;
  listen(sail,()=>{ if (disposed || sail.disabled) return; sail.disabled=true; commands.sail(selected); });
  select(selected);
  scroll.scrollLeft = Math.max(0,x(nodeAt(run.chart,run.currentNode)!)-30);
  return { dispose() { disposed=true; controller.abort(); root.replaceChildren(); } };
}
