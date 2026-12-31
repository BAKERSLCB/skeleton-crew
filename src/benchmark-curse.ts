/**
 * CURSE COMPARISON (#29): full voyages with and without the Pale Sovereign's curse, on the same seeds. The orders are
 * those of the voyage table, with one answer to the curse added. In the rows "before" the curse is spent when her fight
 * opens, so she never speaks it and the fight is the one there was. Nothing is bought and no bell comes by itself.
 */
import { ringBell, CURSE, liveCurse, wardersNeeded, type CurseEnd } from './curse';
import { postOf, type Combat, type Pirate } from './combat';
import { POLICIES, runVoyage, type OrderFn, type Policy } from './benchmark';
import { boarders, CREW_POLICIES } from './benchmark-crews';
import { moveCrewById, queueBoard, queueRetreat } from './boarding';
import type { CrewId } from './crews';
import { roomDistance } from './movement';

export type CurseAnswer = 'before' | 'ignored' | 'defended' | 'seized' | 'bell';
export const CURSE_ANSWERS: readonly CurseAnswer[] = ['before', 'ignored', 'defended', 'seized', 'bell'];
/** When the captain calls them over: the longest walk aboard takes under four seconds. */
const CALL = 8;
const free = (p: Pirate) => p.health > 0 && p.shipId === 'player' && !p.transit;
function paused(c: Combat, order: () => void) { const was = c.paused; c.paused = true; order(); c.paused = was; }
/** These orders, and this answer to the curse. Whoever is needed for it takes no other order until it is over, then goes back. */
export function answering(base: Policy, answer: CurseAnswer, seen: (c: Combat) => void = () => {}): Policy {
  const away = new WeakMap<Combat, Map<string, number>>();
  return {
    ...base,
    setup(c, order) {
      away.set(c, new Map()); base.setup(c, order); if (!c.ghost) return;
      if (answer === 'before') c.curse = { room: 0, seconds: 0, breaking: 0, end: 'fell', hull: 0 };
      if (answer === 'bell') c.bell = { by: c.player.crew[0].id, name: c.player.crew[0].name };
      seen(c);
    },
    react(c, order) {
      const out = away.get(c)!, k = liveCurse(c), rest: OrderFn = (id, room) => !out.has(id) && order(id, room);
      base.react?.(c, rest);
      if (!k) {
        for (const [id, room] of out) { const p = c.player.crew.find(q => q.id === id)!; if (p.shipId === 'enemy' && p.health > 0) { if (!p.transit) paused(c, () => queueRetreat(c, id)); } else if (!p.transit) { out.delete(id); if (p.health > 0) order(id, room); } }
        return;
      }
      if (answer === 'bell') ringBell(c);
      if (answer === 'defended' && k.seconds <= CALL) {
        const due = c.player.crew.filter(p => free(p) && p.destination === k.room).length, hands = c.player.crew.filter(p => free(p) && p.destination !== k.room)
          .sort((a, b) => Number(postOf(a) === 0) - Number(postOf(b) === 0) || roomDistance(a.room, k.room) - roomDistance(b.room, k.room));
        for (const p of c.player.crew) if (free(p) && p.destination === k.room && !out.has(p.id)) out.set(p.id, k.room);
        for (const p of hands.slice(0, Math.max(0, wardersNeeded(c) - due))) { out.set(p.id, p.destination); order(p.id, k.room); }
      }
      // Whoever is aboard her already goes next door together. Their own orders take them back afterwards.
      const aboard = c.player.crew.filter(p => p.health > 0 && p.shipId === 'enemy' && !p.transit && !out.has(p.id));
      if (answer === 'seized') for (const p of aboard) if (p.destination !== CURSE.source) paused(c, () => moveCrewById(c, p.id, 'enemy', CURSE.source));
      if (answer === 'seized' && !aboard.length && !out.size && c.boarding.hooks.player.cooldown <= 0 && !c.boarding.hooks.player.active) {
        const p = boarders(1)(c.player.crew.filter(free))[0];
        if (p) { const back = p.destination; paused(c, () => { if (queueBoard(c, p.id, CURSE.source).ok) out.set(p.id, back); }); }
      }
    },
  };
}
const of = (id: Policy['id']) => POLICIES.find(p => p.id === id)!;
/** The voyage table's orders for the Old Watch, by name, and the same three habits by post, which the Red Watch can follow too. Then the raid both do best with. */
export const CURSE_ORDERS: readonly { crew: CrewId; orders: () => Policy }[] = [
  ...(['original-stations', 'threat-response', 'brace-broadside', 'tips-only', 'rook-nell-power'] as const).map(id => ({ crew: 'old-watch' as CrewId, orders: () => of(id) })),
  ...(['stations', 'defend', 'defend-power'] as const).map(id => ({ crew: 'red-watch' as CrewId, orders: CREW_POLICIES[id] })),
  ...(['old-watch', 'red-watch'] as const).map(crew => ({ crew, orders: CREW_POLICIES['raid-two-power'] })),
];
export interface CurseRow { crew: CrewId; orders: string; answer: CurseAnswer; voyages: number; wins: number;
  /** Voyages that reached the Sovereign, and those in which she was brought to half hull. */
  met: number; spoken: number; ends: Partial<Record<CurseEnd | 'unfinished', number>>; hullLoss: number; worstTenth: number; seconds: number; down: number }
const round = (n: number) => Math.round(n * 10) / 10;
export function curseRow(crew: CrewId, orders: () => Policy, answer: CurseAnswer, seeds: number[]): CurseRow {
  const fights: Combat[] = [], policy = answering(orders(), answer, c => fights.push(c)), voyages = seeds.map(seed => runVoyage(seed, policy, { crew }));
  const bosses = voyages.flatMap(v => v.fights.filter(f => f.stage === 'boss')), mean = (all: number[]) => all.length ? round(all.reduce((a, b) => a + b, 0) / all.length) : 0;
  const ends: CurseRow['ends'] = {}, spoken = answer === 'before' ? [] : fights.filter(c => c.curse);
  for (const c of spoken) { const end = c.curse!.end ?? 'unfinished'; ends[end] = (ends[end] ?? 0) + 1; }
  return {
    crew, orders: policy.label, answer, voyages: seeds.length, wins: voyages.filter(v => v.outcome === 'win').length, met: bosses.length, spoken: spoken.length, ends,
    hullLoss: mean(bosses.map(f => f.hullLoss)), worstTenth: bosses.map(f => f.hullLoss).sort((a, b) => a - b)[Math.floor(bosses.length * .9)] ?? 0, seconds: mean(bosses.map(f => f.activeSeconds)), down: mean(bosses.map(f => f.incapacitations)),
  };
}
export const compareCurse = (seeds: number[], orders = CURSE_ORDERS, answers = CURSE_ANSWERS): CurseRow[] => orders.flatMap(o => answers.map(a => curseRow(o.crew, o.orders, a, seeds)));
const NAMES: Record<CurseAnswer, string> = { before: 'none (before)', ignored: 'ignored', defended: 'two stand in the room', seized: 'one boards her Ward-witch', bell: 'the bell' };
const ENDED: Record<CurseEnd | 'unfinished', string> = { defended: 'held off', seized: 'broken aboard', bell: 'bell', fell: 'fell', unfinished: 'over first' };
export function formatCurse(rows: CurseRow[]): string {
  return ['CURSE COMPARISON (full voyages, no purchases)', '| Crew | Orders | Curse | Won | Hull lost to the Sovereign | Worst tenth from | Seconds | Down | How the curse ended |', '| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- |',
    ...rows.map(r => `| ${r.crew === 'old-watch' ? 'Old Watch' : 'Red Watch'} | ${r.orders} | ${NAMES[r.answer]} | ${r.wins}/${r.voyages} | ${r.hullLoss} | ${round(r.worstTenth)} | ${r.seconds} | ${r.down} | ${r.answer === 'before' ? '' : (Object.keys(ENDED) as (keyof typeof ENDED)[]).filter(k => r.ends[k]).map(k => `${ENDED[k]} ${r.ends[k]}`).join(', ')} |`)].join('\n');
}
