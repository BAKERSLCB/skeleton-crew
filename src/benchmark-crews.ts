/**
 * CREW COMPARISON (#34): the two starting crews over the same full voyages. Separate from the voyage table, whose
 * policies name the Old Watch. These go by post instead, so either crew can play them. Nothing is bought and no
 * spoils are taken unless `cutlasses` is set. Raiders are ordered through the same boarding commands as a captain's.
 */
import { allocate, postOf, SICK_BAY, type Combat, type Pirate } from './combat';
import { BENCHMARK, benchmarkFeatures, POLICIES, runVoyage, visibleThreatRooms, type OrderFn, type Policy, type VoyageMetrics } from './benchmark';
import { BOARDING, moveCrewById, queueBoard, queueRetreat } from './boarding';
import { CREWS, type CrewId } from './crews';
import { roomDistance } from './movement';

const CANNONS = 0, WARD = 1;
const atHome = (p: Pirate) => p.health > 0 && p.shipId === 'player' && !p.transit;
/** Orders go in on a paused battle. */
export function paused(c: Combat, order: () => void) { const was = c.paused; c.paused = true; order(); c.paused = was; }
/** Someone free, a Mender first, answers each threat in sight and goes back to their post after. The gunner stays put. */
export function defend(c: Combat, order: OrderFn, away: ReadonlySet<string> = new Set()) {
  const threats = visibleThreatRooms(c), hands = c.player.crew.filter(p => atHome(p) && !away.has(p.id));
  for (const room of threats) {
    if (hands.some(p => p.destination === room)) continue;
    const near = (p: Pirate) => (p.trait === 'Mender' ? 0 : 10) + roomDistance(p.room, room);
    const free = hands.filter(p => (room === CANNONS || postOf(p) !== CANNONS) && !threats.includes(postOf(p)) && !threats.includes(p.destination)).sort((a, b) => near(a) - near(b));
    if (free[0]) order(free[0].id, room);
  }
  for (const p of hands) if (p.destination !== postOf(p) && !threats.includes(p.destination)) order(p.id, postOf(p));
}
/** These pirates board the enemy Cannons, or another room, come home when they are losing, heal in Quarters and go again. */
export function raid(raiders: (crew: Pirate[]) => Pirate[], goal = CANNONS): NonNullable<Policy['react']> {
  const resting = new WeakMap<Pirate, true>();
  return (c, order) => {
    const party = raiders(c.player.crew), busy = new Set<string>();
    for (const p of party) {
      if (p.health <= 0 || p.transit) { busy.add(p.id); continue; }
      if (p.shipId === 'enemy') {
        busy.add(p.id);
        const theirs = c.enemy.crew.filter(e => e.health > 0 && e.shipId === 'enemy'), beside = party.filter(q => q.shipId === 'enemy' && q.health > 0 && q.room === p.room && !q.transit);
        const ours = beside.reduce((n, q) => n + q.health * (q.trait === 'Cutthroat' ? BOARDING.cutthroat : 1) * (c.modifiers.boarderMelee ?? 1), 0);
        if (p.health < 30 && theirs.some(e => e.room === p.room) && ours < theirs.reduce((n, e) => n + e.health, 0) * 1.05) { resting.set(p, true); paused(c, () => queueRetreat(c, p.id)); }
        else if (p.room !== goal && !p.travel && !theirs.some(e => e.room === p.room)) paused(c, () => moveCrewById(c, p.id, 'enemy', goal));
        continue;
      }
      if (resting.has(p)) {
        if (p.health < 90) { busy.add(p.id); if (p.destination !== SICK_BAY.room && !c.player.rooms[SICK_BAY.room].fire) order(p.id, SICK_BAY.room); continue; }
        resting.delete(p);
      }
      if (p.health >= 70 && c.boarding.hooks.player.cooldown <= 0 && !c.boarding.hooks.player.active) { busy.add(p.id); paused(c, () => queueBoard(c, p.id, goal)); }
    }
    defend(c, order, busy);
  };
}
/** Whoever fits a raid best, once the gunner is at the guns: the Cutthroat, then the Mender, and the one at the ward last. */
export const boarders = (count: number) => (crew: Pirate[]) => crew.filter(p => postOf(p) !== CANNONS).sort((a, b) => fit(a) - fit(b)).slice(0, count);
const fit = (p: Pirate) => p.trait === 'Cutthroat' ? 0 : postOf(p) === WARD ? 2 : 1;
const thirdHand = (crew: Pirate[]) => crew.filter(p => p.trait === 'Witch-touched' || p.trait === 'Cutthroat');
const nothing = () => {};
function gunsAndWard(c: Combat) {
  for (const s of ['sails', 'pumps'] as const) while (allocate(c.player, s, -1));
  for (const s of ['cannons', 'ward'] as const) while (allocate(c.player, s, 1));
}
export type CrewPolicyId = 'stations' | 'defend' | 'defend-power' | 'raid-one' | 'raid-third' | 'raid-two' | 'raid-two-power';
/** A policy's id only labels its figures here; the rows of the voyage table keep their own. */
const policy = (label: string, setup: Policy['setup'], react?: Policy['react']): Policy => ({ id: POLICIES[2].id, label, setup, react });
export const CREW_POLICIES: Record<CrewPolicyId, () => Policy> = {
  stations: () => policy('Everyone at their post', nothing),
  defend: () => policy('Posts + defend visible threats', nothing, (c, order) => defend(c, order)),
  'defend-power': () => policy('Posts + defend + power 3 Cannons / 3 Ward', gunsAndWard, (c, order) => defend(c, order)),
  'raid-one': () => policy('One raider, the Mender or the Cutthroat', nothing, raid(boarders(1))),
  'raid-third': () => policy('One raider, the third pirate', nothing, raid(thirdHand)),
  'raid-two': () => policy('Two raiders, the gunner stays', nothing, raid(boarders(2))),
  'raid-two-power': () => policy('Two raiders + power 3 Cannons / 3 Ward', gunsAndWard, raid(boarders(2))),
};
export interface CrewRow { crew: CrewId; policy: CrewPolicyId; label: string; cutlasses: boolean; voyages: number; wins: number;
  /** Mean hull lost to the raiders before the boss, and to the boss with the worst tenth's figure; mean boss seconds; pirates down in the boss fight. */
  early: number; boss: number; bossWorst: number; seconds: number; down: number }
/** `add` gives these orders one more habit, such as an answer to the Pale Sovereign's curse (#29). */
export function crewRow(crew: CrewId, id: CrewPolicyId, seeds: number[], cutlasses = false, add = (p: Policy) => p): CrewRow {
  const play = add(CREW_POLICIES[id]()), voyages: VoyageMetrics[] = seeds.map(seed => runVoyage(seed, play, { crew, features: benchmarkFeatures, ...(cutlasses ? { prepare: run => { run.spoils = { pending: null, taken: 'cutlasses' }; } } : {}) }));
  const bosses = voyages.flatMap(v => v.fights.filter(f => f.stage === 'boss')), mean = (all: number[]) => all.length ? Math.round(all.reduce((a, b) => a + b, 0) / all.length * 10) / 10 : 0;
  return {
    crew, policy: id, label: play.label, cutlasses, voyages: seeds.length, wins: voyages.filter(v => v.outcome === 'win').length,
    early: mean(voyages.map(v => v.fights.reduce((n, f) => n + (f.stage === 'boss' ? 0 : f.hullLoss), 0))), boss: mean(bosses.map(f => f.hullLoss)),
    bossWorst: bosses.map(f => f.hullLoss).sort((a, b) => a - b)[Math.floor(bosses.length * .9)] ?? 0, seconds: mean(bosses.map(f => f.activeSeconds)), down: mean(bosses.map(f => f.incapacitations)),
  };
}
export const compareCrews = (seeds: number[], ids = Object.keys(CREW_POLICIES) as CrewPolicyId[], cutlasses = [false, true], add?: (p: Policy) => Policy): CrewRow[] =>
  cutlasses.flatMap(kept => ids.flatMap(id => CREWS.map(c => crewRow(c.id, id, seeds, kept, add))));
/** The orders a crew does best with: most voyages won, then least hull lost, fewest down, and soonest over. */
export const bestOrders = (rows: CrewRow[], crew: CrewId): CrewRow => rows.filter(r => r.crew === crew).sort((a, b) => b.wins - a.wins || a.early + a.boss - b.early - b.boss || a.down - b.down || a.seconds - b.seconds)[0];
export function formatCrews(rows: CrewRow[]): string {
  return [`CREW COMPARISON (full voyages, dt ${BENCHMARK.dt}s, no purchases)`, '| Orders | Kept | Crew | Won | Hull lost early | Hull lost to the Sovereign | Worst tenth from | Seconds | Down |', '| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...rows.map(r => `| ${r.label} | ${r.cutlasses ? 'cutlasses' : 'nothing'} | ${CREWS.find(c => c.id === r.crew)!.name} | ${r.wins}/${r.voyages} | ${r.early} | ${r.boss} | ${r.bossWorst} | ${r.seconds} | ${r.down} |`),
    '', 'BEST ORDERS OF EACH CREW', ...[false, true].flatMap(kept => { const all = rows.filter(r => r.cutlasses === kept); return all.length ? CREWS.map(c => { const r = bestOrders(all, c.id); return `${c.name}, ${kept ? 'cutlasses' : 'nothing'} kept: ${r.label} · ${r.wins}/${r.voyages} won · ${Math.round((r.early + r.boss) * 10) / 10} hull lost · ${r.down} down · ${r.seconds} s`; }) : []; })].join('\n');
}
