import { describe, expect, it } from 'vitest';
import { portraitUrl } from './battle-art';
import type { Policy } from './benchmark';
import { bestOrders, compareCrews, crewRow } from './benchmark-crews';
import { answering } from './benchmark-curse';
import { finalizeBoarding, moveCrewById, queueBoard, queueRetreat, stepBoarding } from './boarding';
import { passages } from './chart';
import { createCombat, homeStation, legalPower, makeShip, step, type Pirate } from './combat';
import type { FeatureAdapters, RunState } from './contracts';
import { CREWS, shipFor, skillsText, type CrewId } from './crews';
import { crewMarks, recordOf, remember, tiesOf } from './crew-memory';
import { encounterAnswers, encounters } from './encounters';
import { HOME_MARKS, initialOf } from './identity';
import { createPortStock, purchase, quotePurchase } from './port';
import { commitJump, completeVisit, createRun, initializePort } from './run';
import { hydrateRun, parseSave, snapshotRun } from './save';
import { openBattle } from './spoils';
import { hookTipText } from './threats';

const features: FeatureAdapters = {
  boarding: { queueBoard, queueRetreat, moveCrewById, stepBoarding, finalizeBoarding, mount: () => ({ dispose() {} }) },
  port: { createPortStock, quotePurchase, purchase, mount: () => ({ dispose() {} }) },
};
const OLD = shipFor().crew, RED = shipFor('red-watch').crew;
const ids = (crew: readonly Pirate[]) => crew.map(p => p.id), reload = (run: RunState) => {
  const read = parseSave(JSON.stringify(snapshotRun(run))); if (read.status !== 'ok') throw new Error(JSON.stringify(read));
  return hydrateRun(read.data);
};
/** Drops a voyage in port, as if it had just arrived. */
function dock(run: RunState) {
  const port = run.chart.nodes.find(n => n.kind === 'port')!;
  Object.assign(run, { arrival: 3, currentNode: port.id, clearedNodeIds: ['anchorage', 'sea-1-0', 'sea-2-0'], screen: 'port', activeVisit: { id: `${run.seed}:3:${port.id}`, nodeId: port.id } });
  expect(initializePort(run, features)).toBe(true);
}
const face = (run: RunState, id: keyof typeof encounters) => { const node = run.chart.nodes.find(n => n.depth === 3 && n.encounterId)!; node.encounterId = id; Object.assign(run, { arrival: 3, currentNode: node.id, screen: 'encounter', activeVisit: { id: `${run.seed}:3:${node.id}`, nodeId: node.id } }); };

describe('the two starting crews (#34)', () => {
  it('offers the original crew first, and sails it unless told otherwise', () => {
    expect(CREWS.map(c => c.id)).toEqual(['old-watch', 'red-watch']); expect(shipFor()).toEqual(makeShip());
    expect(createRun(7)).toEqual(createRun(7, 'old-watch')); expect(ids(createRun(7).player.crew)).toEqual(['rook', 'nell', 'vesper']);
  });
  it('sails the same ship under the same limits: only who is aboard differs', () => {
    const bare = (crew: CrewId) => { const { memory: _, player, ...run } = createRun(7, crew); return { ...run, player: { ...player, crew: player.crew.map(({ morale, health, travel, transit, faction, shipId }) => ({ morale, health, travel, transit, faction, shipId })) } }; };
    expect(bare('red-watch')).toEqual(bare('old-watch')); expect(legalPower(createRun(7, 'red-watch').player.power)).toBe(true);
    expect(RED.map(p => p.trait)).toEqual(['Gunner', 'Mender', 'Cutthroat']); expect(OLD.map(p => p.trait)).toEqual(['Gunner', 'Mender', 'Witch-touched']);
  });
  it('puts everyone at a station of their own, and back there for each battle', () => {
    for (const crew of [OLD, RED]) { expect(new Set(crew.map(homeStation)).size).toBe(3); for (const p of crew) expect([p.room, p.destination, p.post]).toEqual([homeStation(p), homeStation(p), undefined]); }
    const run = createRun(22, 'red-watch'); run.player.crew.forEach(p => { p.room = p.destination = 5; });
    expect(commitJump(run, passages(run.chart, run.currentNode)[0].to).ok).toBe(true);
    expect(openBattle(run, false).player.crew.map(p => p.room)).toEqual([0, 3, 4]);
  });
  it('gives nobody a name, letter, face or mark that anyone else could be taken for', () => {
    const recruits = Array.from({ length: 60 }, (_, seed) => createPortStock(seed, 'sea-3-0').items.flatMap(i => i.recruit ?? [])).flat(), raiders = createCombat(makeShip(), true).enemy.crew;
    const names = new Set([...OLD, ...recruits, ...raiders].map(p => p.name)), letters = new Set([...OLD, ...recruits].map(p => initialOf(p.name)));
    expect(names.size).toBe(3 + 8 + 3);
    for (const p of RED) { expect(names.has(p.name)).toBe(false); expect(letters.has(initialOf(p.name))).toBe(false); }
    expect(new Set([...ids(OLD), ...ids(RED)]).size).toBe(6); expect(new Set(RED.map(p => initialOf(p.name))).size).toBe(3);
    const faces = [...OLD, ...RED, ...recruits.slice(0, 2), raiders[0]].map(portraitUrl); expect(faces.every(Boolean)).toBe(true); expect(new Set(faces).size).toBe(9);
    expect(new Set(RED.map(p => HOME_MARKS[p.id])).size).toBe(3);
  });
  it('keeps the chosen crew through reloads, a recruit from Lantern Cay and the next battle', () => {
    let run = reload(createRun(22, 'red-watch')); expect(run.player.crew).toEqual(RED);
    dock(run); run.gold = 100; run = reload(run); expect(purchase(run, run.activeVisit!.stock as never, 'recruit-mender').ok).toBe(true); expect(purchase(run, run.activeVisit!.stock as never, 'recruit-gunner').ok).toBe(true);
    remember(run, 'juno', 'side-by-side', 'hazel'); remember(run, 'hazel', 'side-by-side', 'juno');
    const again = reload(run), crew = again.player.crew; expect(ids(crew).slice(0, 3)).toEqual(['grist', 'hazel', 'juno']); expect(crew.map(p => p.trait)).toEqual(['Gunner', 'Mender', 'Cutthroat', 'Mender', 'Gunner']);
    expect(new Set(crewMarks(again).values()).size).toBe(5); expect(crewMarks(again)).toEqual(crewMarks(run)); for (const p of crew) expect(recordOf(again, p.id)).toBeDefined();
    expect(tiesOf(again, 'juno')).toEqual([expect.objectContaining({ with: 'hazel', kind: 'bond' })]);
    expect(completeVisit(again, again.activeVisit!.id, { kind: 'port' }, features)).toBe(true); expect(reload(again).player.crew.map(p => p.name)).toEqual(crew.map(p => p.name));
  });
  it('names whoever is really aboard in the field guide and the boarding tip', () => {
    expect(skillsText()).toBe('Rook reloads faster at Cannons, Nell repairs faster, Vesper boosts the Ward-witch. Each battle starts with them at those posts, recruits in Quarters;');
    expect(skillsText(RED)).toMatch(/^Grist .*Hazel .*Juno .*twice as hard aboard an enemy ship\./); expect(skillsText(RED.slice(1))).not.toContain('Grist'); expect(skillsText([])).toMatch(/^Each battle starts with everyone/);
    for (const crew of [OLD, RED]) for (let room = 0; room < 6; room++) {
      const { example } = hookTipText({ ...createCombat({ ...makeShip(), crew: structuredClone(crew) }) }, { kind: 'hook', room, attacker: 'Brine', seconds: 5 });
      expect(crew.some(p => example.includes(p.name)), example).toBe(true);
    }
  });
  it('gives each third pirate two stories nobody else can answer', () => {
    const answersOf = (crew: CrewId) => Object.keys(encounters).filter(id => { const run = createRun(3, crew); face(run, id as never); return encounterAnswers(run).some(a => a.unlock?.helpers.some(p => p.trait === shipFor(crew).crew[2].trait)); });
    // At the bell the gunner and Vesper take turns.
    expect(answersOf('red-watch')).toEqual(['weeping-idol', 'drifting-tavern']); expect(answersOf('old-watch')).toContain('lamplighter');
    for (const id of ['weeping-idol', 'drifting-tavern'] as const) {
      const run = createRun(3, 'red-watch'), old = createRun(3); face(run, id); face(old, id); expect(encounterAnswers(old).some(a => a.unlock)).toBe(false);
      const answer = encounterAnswers(run)[2], gold = run.gold; expect(answer.unlock!.reason).toBe('† Juno can help');
      expect(completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice: answer.index })).toBe(true);
      expect([run.gold, run.player.crew[2].health]).toEqual([gold + answer.choice.gold, 100 - answer.choice.toll!]); expect(run.journal.at(-1)).toMatch(/Juno/);
      expect(completeVisit(old, old.activeVisit!.id, { kind: 'encounter', choice: answer.index })).toBe(false);
    }
  });
  it('has Juno hit twice as hard aboard the enemy, and like anyone else at home', () => {
    const blow = (p: Pirate, shipId: 'player' | 'enemy') => {
      const c = createCombat({ ...makeShip(), crew: [structuredClone(p)] }), [foe] = c.enemy.crew, [me] = c.player.crew; c.boarding.aiEnabled = false; c.paused = false; c.enemy.crew.slice(1).forEach(q => { q.health = 0; });
      for (const q of [me, foe]) Object.assign(q, { shipId, room: 5, destination: 5 }); step(c, 1); return [100 - foe.health, 100 - me.health].map(Math.round);
    };
    expect(blow(RED[2], 'enemy')).toEqual([10, 5]); expect(blow(RED[2], 'player')).toEqual([5, 5]);
    for (const p of [...OLD, ...RED.slice(0, 2)]) expect(blow(p, 'enemy')).toEqual([5, 5]);
  });
  it('keeps the crews close when each gets its best orders, and the Old Watch the better one at home', () => {
    // The best orders answer the Sovereign's curse too (#29): raiders aboard go next door and break it, and otherwise whoever is left stands in the room.
    const answered = (p: Policy) => answering(answering(p, 'defended'), 'seized');
    const rows = compareCrews([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], ['defend', 'defend-power', 'raid-two-power'], [false], answered), old = bestOrders(rows, 'old-watch'), red = bestOrders(rows, 'red-watch');
    for (const best of [old, red]) { expect([best.policy, best.wins]).toEqual(['raid-two-power', 10]); expect(best.boss).toBeLessThan(6); expect(best.down).toBeGreaterThan(1); }
    // With both raiders away nobody keeps the salvage rig out of Cargo hold (#27). It costs either crew alike.
    for (const best of [old, red]) expect(best.early).toBeLessThan(16); expect(Math.abs(old.early + old.boss - red.early - red.boss)).toBeLessThan(6);
    const home = (crew: CrewId) => { const row = rows.find(r => r.crew === crew && r.policy === 'defend-power')!; expect(row.down).toBe(0); return row.early + row.boss; };
    expect(home('old-watch')).toBeLessThan(home('red-watch') - 10);
  }, 60_000);
  it('makes neither crew better at everything: the Old Watch keeps more hull at home, the Red Watch in a raid', () => {
    const seeds = Array.from({ length: 30 }, (_, i) => i + 1), hull = (crew: CrewId, id: Parameters<typeof crewRow>[1]) => { const row = crewRow(crew, id, seeds); expect(row.wins).toBe(30); return row.early + row.boss; };
    expect(hull('old-watch', 'defend')).toBeLessThan(hull('red-watch', 'defend') - 20); expect(hull('red-watch', 'raid-two')).toBeLessThan(hull('old-watch', 'raid-two') - 10);
  }, 60_000);
});
