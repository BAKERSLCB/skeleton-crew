/** Short texts of the fight that say whose line or whose people they mean. */
import type { Combat, Pirate } from '../combat';
import { cutLine, helmStatus, type HelmStatus } from '../helm';
import { awayAtEnd } from '../parties';

export const names = (list: Pirate[]) => list.length > 2 ? `${list.length} crew` : list.map(p => p.name).join(' and ');

/** What a tap on the Cut button would do, or how long the cut under way still takes. Short enough for two lines on the narrowest phone. */
export function cutLabel({ cuts, cutting }: HelmStatus): string {
  if (cuts === 'ours') return 'Cut ours';
  if (cuts) return cutting === null ? 'Cut theirs' : 'Cut hook';
  return cutting === null ? 'Cut line' : `Cutting ${Math.max(1, Math.ceil(cutting - 1e-6))}s`;
}
/** Cutting our own line calls off everyone still on their way out. The same button may have meant their line a moment ago, so it asks. */
export function cutWarning(c: Combat): string {
  const party = helmStatus(c, 'player')!.cuts === 'ours' ? c.player.crew.filter(p => p.transit && !p.transit.retreat) : [];
  return party.length ? `This calls ${names(party)} back` : '';
}
/** Gives the order and says which line it was, and who is turned back when it was our own. */
export function orderCut(c: Combat): string {
  const { cuts, cutting } = helmStatus(c, 'player')!, hook = !!c.boarding.hooks.enemy.line, party = c.player.crew.filter(p => p.transit && !p.transit.retreat), told = cutLine(c, 'player');
  if (!told.ok) return told.reason;
  if (cuts === 'ours') {
    const back = party.filter(p => !p.transit || p.transit.turned);
    return `Our line is cut${back.length ? ` · ${names(back)} turn${back.length > 1 ? '' : 's'} back` : ''}`;
  }
  const iron = helmStatus(c, 'player')!.cutting !== null;
  return [hook && 'Their hook is cut', iron && (cutting === null ? `Cutting their harpoon line${hook ? '' : ' · Stay at the wheel'}` : 'Still cutting their harpoon line')].filter(Boolean).join(' · ');
}

/** Who of ours was on the other ship when it ended. An escape already names them. */
export function ashore(c: Combat): string {
  const said = awayAtEnd(c).filter(p => p.faction === 'player').map(p => p.name), many = said.length > 1, all = many ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}` : said[0];
  return !said.length || c.result === 'escaped' ? '' : c.result === 'win' ? `${all} ${many ? 'come' : 'comes'} back aboard` : `${all} ${many ? 'are' : 'is'} lost aboard the Black Fin`;
}
