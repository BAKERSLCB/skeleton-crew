/** The crew list as markup: find people by name, deck or job, and pick one or several. The rules are in roster.ts. */
import { unrest, type Unrest } from '../captives';
import type { Combat } from '../combat';
import type { CrewMemory } from '../crew-memory';
import { planOf } from '../plans';
import { crewList, crewRow, everyoneOn, type CrewRow, type JobKey } from './roster';
import { personalMemory } from './journal';

export interface Search { name: string; deck: number | 'off' | null; job: JobKey | null }
export const everyone = (): Search => ({ name: '', deck: null, job: null });
const JOBS: Partial<Record<JobKey, string>> = { work: 'On duty', idle: 'Standing by', refuse: 'Refusing', walk: 'Walking', fight: 'Fighting', fire: 'Firefighting', breach: 'Sealing leaks', bail: 'Bailing', repair: 'Repairing', heal: 'Recovering', board: 'At the rail', cross: 'Crossing', away: 'Aboard Black Fin', down: 'Down' };
/** Only what is typed by the player ever needs this, but names pass through it too. */
export const safe = (text: string) => text.replace(/[&<>"]/g, x => `&#${x.charCodeAt(0)};`);

/** Somebody who is not one of the crew says so beside their name (#78). */
export const tag = (status: CrewRow['status'] | undefined, defies = false) => defies ? ` <b class="status" data-status="defies">${status === 'held' ? 'Held · refuses' : 'Refuses'}</b>` : status ? ` <b class="status" data-status="${status}">${status === 'held' ? 'Held' : 'Freed'}</b>` : '';
/** How near those held are to doing something about it, and why. Nothing at all while nobody is held. */
export const unrestMarkup = (u: Unrest): string => u.level === 'none' ? '' : `<div id="unrest" data-level="${u.level}"><strong>Unrest ${u.score} of 100</strong><ul>${u.causes.slice(0, 4).map(x => `<li><b>${safe(x.name)}</b> ${safe(x.text)}</li>`).join('')}</ul></div>`;
/** One line for a narrow card: where they are going first, or what they are doing and where. */
export function duty(c: Combat, id: string): string {
  const r = crewRow(c, c.player.crew.find(p => p.id === id)!);
  if (r.state === 'crossing') return `Crossing ${Math.ceil(r.bound!.seconds)}s`;
  if (r.bound) return `→ ${r.bound.place} ${Math.ceil(r.bound.seconds)}s`;
  if (r.status === 'freed' && r.job === 'idle') return `Free · ${r.place}`;
  return r.state === 'down' ? 'Down' : r.job === 'work' || r.job === 'idle' ? `${r.place}${r.job === 'idle' ? ' · standing by' : ''}` : `${r.doing} · ${r.place}`;
}
export function found(c: Combat, { name, deck, job }: Search): CrewRow[] {
  const rows = crewList(c, { name, ...(job ? { job } : {}), ...(deck === 'off' ? { place: deck } : {}) });
  if (deck === null || deck === 'off') return rows;
  const there = new Set(everyoneOn(c, deck));
  return rows.filter(r => there.has(r.id));
}
export function crewMarkup(c: Combat, picked: readonly string[], several: boolean, search: Search, memory?: CrewMemory): string {
  const rows = found(c, search), all = crewList(c), decks = planOf(c.player).vessel!.rows, jobs = [...new Set(all.map(r => r.job))];
  const option = (value: string, text: string, on: boolean) => `<option value="${value}" ${on ? 'selected' : ''}>${text}</option>`;
  const ids = rows.filter(r => r.state !== 'down').map(r => r.id), chosen = ids.length > 0 && ids.every(id => picked.includes(id));
  return `<div id="tools">${all.length > 6 ? `<input id="find" type="search" aria-label="Find by name" placeholder="Name" autocomplete="off" value="${safe(search.name)}">` : ''}` +
    `<select id="where" aria-label="Deck">${option('', 'Any deck', search.deck === null)}${decks.map((d, i) => option(String(i), d, search.deck === i)).join('')}${option('off', 'Off the ship', search.deck === 'off')}</select>` +
    `<select id="doing" aria-label="Job">${option('', 'Any job', !search.job)}${jobs.map(j => option(j, JOBS[j]!, search.job === j)).join('')}</select>` +
    `<button id="several" aria-pressed="${several}">Choose several</button>` +
    (several ? `<button id="shown" ${ids.length ? '' : 'disabled'}>${chosen ? 'Drop' : 'Pick'} these ${ids.length}</button>` : '') +
    (picked.length ? `<button id="use" class="primary">Orders for ${picked.length}</button><button id="none">Clear</button>` : '') + '</div>' + unrestMarkup(unrest(c.player.crew, memory, c.minds)) +
    `<div id="roster">${rows.map(r => {
      const past = memory && personalMemory(memory.crew.find(p => p.id === r.id)?.memories ?? [], c.player.crew);
      return `<button data-mate="${r.id}" aria-pressed="${picked.includes(r.id)}" class="${r.health < 40 ? 'hurt' : ''}"><canvas width="84" height="84"></canvas><span><strong>${safe(r.label)}${tag(r.status, r.defies)}</strong><small>${duty(c, r.id)}${r.note ? ` · ${r.note.split(':')[0]}` : ''}</small>` +
      (past ? `<small class="memory">${safe(past)}</small>` : '') +
      `<span class="meter" role="img" aria-label="${Math.round(r.health)}% health"><i style="width:${Math.round(r.health)}%"></i></span></span></button>`;
    }).join('')}</div>` +
    (rows.length ? '' : '<p>Nobody matches.</p>');
}
