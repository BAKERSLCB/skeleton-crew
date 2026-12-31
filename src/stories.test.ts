import { describe, expect, it } from 'vitest';
import { encounters, type Choice, type EncounterId } from './catalog';
import { BOSS, firstEditionChart, generateChart, nodeAt, passages, START, validateChart, type Chart } from './chart';
import { passageForecast, stopOffers } from './chart-view';
import { createCombat } from './combat';
import type { RunState } from './contracts';
import { encounterAnswers, offersText } from './encounters';
import old from './fixtures/voyage-before-stories.json';
import { dueAt } from './owed';
import { commitJump, completeVisit, createRun, FOG, previewJump } from './run';
import { hydrateRun, parseSave, SAVE_LIMITS, snapshotRun, validateSave, VoyageStore } from './save';
import { atApproach } from './shipwright';
import { repeats, ROUGH, SALVAGE, variedForks } from './story-deck';

const SEEDS = 1000, IDS = Object.keys(encounters) as EncounterId[];
const ordinary = (id: EncounterId) => encounters[id].choices.filter(c => !c.requires);
const reload = (run: RunState) => {
  const result = parseSave(JSON.stringify(snapshotRun(run)));
  if (result.status !== 'ok') throw new Error(JSON.stringify(result));
  return hydrateRun(result.data);
};
/** Every way from the anchorage to the end, as the places passed. */
function ways(chart: Chart, from = START): string[][] {
  const next = passages(chart, from);
  return next.length ? next.flatMap(e => ways(chart, e.to).map(way => [e.to, ...way])) : [[]];
}
/** Answers the visit in the simplest legal way: battles are won unhurt. */
function settle(run: RunState, choice = 0) {
  const id = run.activeVisit!.id, kind = nodeAt(run.chart, run.currentNode)!.kind;
  if (kind === 'encounter') return completeVisit(run, id, { kind, choice });
  if (kind === 'port') return completeVisit(run, id, { kind });
  const combat = createCombat(run.player, kind === 'boss'); combat.result = 'win';
  return completeVisit(run, id, { kind: 'battle', combat });
}
/** A fresh voyage at a first stop that tells the wanted story. `then` may refuse a chart that does not suit. */
function facing(id: EncounterId, then: (run: RunState) => boolean = () => true): RunState {
  for (let seed = 0; seed < 500; seed++) {
    const run = createRun(seed), to = passages(run.chart, START).find(e => e.jumpCost === 1 && nodeAt(run.chart, e.to)!.encounterId === id)?.to;
    if (to && commitJump(run, to).ok && then(run)) return run;
  }
  throw new Error(`no chart opens with ${id}`);
}
const quietStep = (run: RunState) => passages(run.chart, run.currentNode).find(e => e.jumpCost === 1)!.to;

describe('the stories (#23)', () => {
  it('eight stories: each has two different ordinary choices, one of them free, and a story never costs what a ship cannot see', () => {
    expect(IDS).toHaveLength(8);
    for (const id of IDS) {
      const e = encounters[id], two = ordinary(id);
      expect(two).toHaveLength(2); expect(two.some(c => c.gold >= 0)).toBe(true);
      expect(offersText(id)[0]).not.toBe(offersText(id)[1]); expect(offersText(id).every(Boolean)).toBe(true);
      for (const c of e.choices) {
        expect(!!c.fatal, c.title).toBe(c.hull < 0);
        if (c.later) { expect(c.later.gold).toBeGreaterThanOrEqual(0); expect(c.later.hull).toBeGreaterThanOrEqual(0); expect(Math.max(...e.depths)).toBeLessThanOrEqual(4); }
      }
    }
  });
  it('no ordinary choice is simply better than the other', () => {
    const counts = (c: Choice) => (['gold', 'hull', 'morale'] as const).map(k => c[k] + (c.later?.[k] ?? 0));
    for (const id of IDS) {
      const [a, b] = ordinary(id).map(counts);
      expect(a.some((n, i) => n > b[i]) && b.some((n, i) => n > a[i]), id).toBe(true);
    }
  });
  it('each trades something different, and between them they touch gold, hull, morale and a later stop', () => {
    const shape = (id: EncounterId) => ordinary(id).map(c => [c.gold, c.hull, c.morale, ...c.later ? [c.later.gold, c.later.hull, c.later.morale] : []].map(Math.sign).join()).sort().join('/');
    expect(new Set(IDS.map(shape)).size).toBe(8);
    const all = IDS.flatMap(ordinary);
    for (const k of ['gold', 'hull', 'morale'] as const) { expect(all.some(c => c[k] < 0)).toBe(true); expect(all.some(c => c[k] > 0)).toBe(true); }
    expect(all.filter(c => c.later)).toHaveLength(3);
  });
  it('every journal line fits a save, even with the longest names aboard', () => {
    const name = 'x'.repeat(SAVE_LIMITS.nameLength);
    for (const c of IDS.flatMap(id => encounters[id].choices)) expect(c.log.replaceAll('{who}', `${name} and ${name}`).length + 160, c.title).toBeLessThan(SAVE_LIMITS.journalLength);
  });
});

describe('dealing the stories onto a chart (#23)', () => {
  const charts = [...Array.from({ length: SEEDS }, (_, seed) => generateChart(seed)), generateChart(0, () => { throw new Error('use the authored chart'); })];
  it('1,000 charts and the authored one: no way through meets a story twice, each ends at the boss, and Lantern Cay can be met or passed', () => {
    expect(charts.at(-1)!.fallback).toBe(true); expect(charts.slice(0, -1).some(c => c.fallback)).toBe(false);
    for (const chart of charts) {
      expect(validateChart(chart)).toBe(true); expect(repeats(chart)).toEqual([]);
      const all = ways(chart); let port = 0;
      for (const way of all) {
        const stories = way.flatMap(id => nodeAt(chart, id)!.encounterId ?? []);
        if (new Set(stories).size !== stories.length) throw new Error(`${stories} on ${way}`);
        if (way.length !== 6 || way[5] !== BOSS) throw new Error(`${way} does not end at the boss`);
        port += +(nodeAt(chart, way[2])!.kind === 'port');
      }
      expect(port).toBeGreaterThan(0); expect(port).toBeLessThan(all.length);
      expect(chart.nodes.filter(n => n.id !== BOSS).every(n => passages(chart, n.id).some(e => e.jumpCost === 1))).toBe(true);
    }
  });
  it('every starting fork, and every later fork between stories, offers at least two different ones', () => {
    for (const chart of charts) for (const n of chart.nodes) {
      const stories = passages(chart, n.id).flatMap(e => nodeAt(chart, e.to)!.encounterId ?? []);
      if (n.id === START || stories.length > 1) expect(new Set(stories).size).toBeGreaterThan(1);
    }
  });
  it('a captain who keeps to normal passages has two different first stories too, and at later forks wherever they fit', () => {
    let tight = 0;
    for (const chart of charts) {
      const first = passages(chart, START).filter(e => e.jumpCost === 1).map(e => nodeAt(chart, e.to)!.encounterId);
      if (first.length > 1) expect(new Set(first).size).toBeGreaterThan(1);
      tight += +!variedForks(chart, true);
    }
    // A few charts join depths 4 and 5 so closely that no deal can do it at every fork. They are dealt all the same.
    expect(tight).toBeLessThan(10);
    for (const seed of [333, 512, 523]) expect(generateChart(seed).fallback).toBe(false);
  });
  it('every story turns up at each depth it suits, and nowhere else', () => {
    const seen = new Map(IDS.map(id => [id, new Set<number>()]));
    for (const c of charts) for (const n of c.nodes) if (n.encounterId) seen.get(n.encounterId)!.add(n.depth);
    for (const id of IDS) expect([...seen.get(id)!].sort(), id).toEqual([...encounters[id].depths]);
  });
  it('every treacherous passage has wreckage on the way and no normal one has', () => {
    for (const c of charts) for (const e of c.edges) expect(e.salvage).toBe(e.jumpCost === 2 ? SALVAGE : undefined);
  });
  it('places, passages and fog costs are those of the first charts', () => {
    const bare = (c: Chart) => [c.nodes.map(n => [n.id, n.kind]), c.edges.map(e => [e.from, e.to, e.jumpCost])];
    for (let seed = 0; seed < SEEDS; seed++) expect(bare(charts[seed])).toEqual(bare(firstEditionChart(seed)));
  });
  it.each(['a repeat', 'one story at the start', 'one story on the normal passages from the start', 'a story out of its depth', 'missing wreckage', 'wreckage on a safe passage'])('refuses %s', kind => {
    const c = structuredClone(charts.find(x => passages(x, START).filter(e => e.jumpCost === 2).length === 1)!);
    const at = (depth: number) => c.nodes.filter(n => n.depth === depth && n.encounterId);
    if (kind === 'a repeat') for (const n of at(5)) n.encounterId = at(1)[0].encounterId;
    if (kind === 'one story at the start') for (const n of at(1)) n.encounterId = at(1)[0].encounterId;
    if (kind.includes('normal passages')) { const [a, b] = [...new Set(at(1).map(n => n.encounterId))]; for (const e of passages(c, START)) nodeAt(c, e.to)!.encounterId = e.jumpCost === 1 ? a : b; }
    if (kind === 'a story out of its depth') at(1)[0].encounterId = 'bone-shoal';
    if (kind === 'missing wreckage') delete c.edges.find(e => e.salvage)!.salvage;
    if (kind === 'wreckage on a safe passage') c.edges.find(e => !e.salvage)!.salvage = SALVAGE;
    expect(validateChart(c)).toBe(false);
  });
});

describe('sailing by the stories (#23)', () => {
  it('100 voyages: every stop previews what arriving does, a ship with no gold always has an answer, and a reload changes nothing', () => {
    for (let seed = 0; seed < 100; seed++) {
      let run = createRun(seed); run.player.hull = run.player.maxHull = 400;
      for (let stop = 0; stop < 6 && !run.terminalOutcome; stop++) {
        const options = passages(run.chart, run.currentNode), before = structuredClone(run);
        for (const e of options) stopOffers(run, e.to);
        expect(run).toEqual(before);
        const to = options[(seed + stop) % options.length].to, p = previewJump(run, to); if (!p.ok) throw new Error(p.reason);
        const shown = stopOffers(run, to), due = p.fatal ? [] : dueAt(run, stop + 1, p.damage + p.rough), gold = run.gold, hull = run.player.hull, lines = run.journal.length;
        expect(commitJump(run, to)).toEqual(p);
        expect(run.gold).toBe(gold + p.salvage + due.reduce((n, d) => n + d.later.gold, 0));
        expect(run.player.hull).toBe(Math.min(400, hull - p.damage - p.rough + due.reduce((n, d) => n + d.later.hull, 0)));
        expect(run.journal).toHaveLength(lines + 1 + due.length);
        for (const d of due) expect(run.journal.at(-1)).toBe(`${d.later.log} (${d.effect})`);
        expect(shown.arrival).toHaveLength(due.length + +!!p.salvage);
        if (run.terminalOutcome) break;
        const answers = encounterAnswers(run); run = reload(run);
        expect(encounterAnswers(run).map(a => [a.index, a.effect])).toEqual(answers.map(a => [a.index, a.effect]));
        if (answers.length) {
          const poor = structuredClone(run); poor.gold = 0;
          expect(encounterAnswers(poor).slice(0, 2).some(a => a.affordable)).toBe(true);
        }
        const choice = answers.findIndex(a => a.affordable), index = answers[choice]?.index ?? 0, wrote = run.journal.length;
        expect(settle(run, index)).toBe(true); expect(run.activeVisit).toBeNull();
        if (answers.length) { expect(run.journal).toHaveLength(wrote + 1); expect(run.journal.at(-1)).toContain(`(${answers[choice].effect})`); }
        if (!run.terminalOutcome) run = reload(run);
      }
    }
  }, 20_000);
  it('wreckage is taken once, journaled, and never by a ship the fog takes on the way', () => {
    const run = [...Array(50).keys()].map(seed => createRun(seed)).find(r => passages(r.chart, START).some(e => e.salvage))!, to = passages(run.chart, START).find(e => e.salvage)!.to;
    const lost = structuredClone(run); lost.fogFront = 0; lost.fogContacts = FOG.fatalContacts - 1;
    expect(stopOffers(run, to).arrival).toEqual([`◈ Wreck in rough water: +${SALVAGE} gold, −${ROUGH} hull`]);
    commitJump(run, to); expect(run.gold).toBe(25 + SALVAGE); expect(run.journal.at(-1)).toContain(`Wreckage in rough water: +${SALVAGE} gold, −${ROUGH} hull.`);
    expect(commitJump(run, to).ok).toBe(false); expect(run.gold).toBe(25 + SALVAGE); expect(reload(run).gold).toBe(25 + SALVAGE);
    expect(previewJump(lost, to)).toMatchObject({ fatal: true, salvage: 0, rough: 0 });
    commitJump(lost, to); expect(lost.terminalOutcome).toBe('lose'); expect(lost.gold).toBe(25);
  });
  it('the first treacherous passage is a trade: 10 hull for the wreck, said before sailing and taken once', () => {
    for (let seed = 0; seed < 200; seed++) for (const e of passages(createRun(seed).chart, START)) {
      const run = createRun(seed), p = previewJump(run, e.to); if (!p.ok) throw new Error(p.reason);
      const told = passageForecast(p), arrival = stopOffers(run, e.to).arrival; commitJump(run, e.to);
      if (e.jumpCost === 1) { expect(run.player.hull).toBe(180); expect(run.gold).toBe(25); expect(told).toContain('No hull damage'); expect(arrival).toEqual([]); continue; }
      expect(run.player.hull).toBe(180 - ROUGH); expect(run.gold).toBe(25 + SALVAGE); expect(arrival).toEqual(['◈ Wreck in rough water: +15 gold, −10 hull']); expect(told).not.toContain('No hull damage');
      expect(reload(run).player.hull).toBe(180 - ROUGH);
    }
  });
  it('rough water comes after the fog and never takes the last of the hull', () => {
    const rough = [...Array(50).keys()].map(seed => createRun(seed)).find(r => passages(r.chart, START).some(e => e.salvage))!, to = passages(rough.chart, START).find(e => e.salvage)!.to;
    for (const [hull, fog, cost, left] of [[60, 0, 10, 20], [35, 0, 4, 1], [31, 0, 0, 1], [5.5, -2, 4.5, 1], [.5, -2, 0, .5]]) {
      const run = structuredClone(rough); run.player.hull = hull; run.fogFront = fog;
      const p = previewJump(run, to); expect(p).toMatchObject({ rough: cost, fatal: false, salvage: SALVAGE });
      expect(stopOffers(run, to).arrival).toEqual([`◈ Wreck in rough water: +15 gold${cost ? `, −${cost} hull` : ''}`]);
      commitJump(run, to); expect(run.player.hull).toBe(left); expect(run.terminalOutcome).toBeNull(); expect(reload(run).player.hull).toBe(left);
    }
  });
});

describe('promises (#23)', () => {
  const PROMISES: [EncounterId, number][] = [['lamplighter', 0], ['weeping-idol', 0], ['dead-mans-table', 0]];
  it.each(PROMISES)('%s: comes true two stops on, once, as the chart said, with a reload at every step', (id, choice) => {
    let run = facing(id); const later = encounters[id].choices[choice].later!;
    run.player.hull = 100;
    const visit = run.activeVisit!.id;
    expect(completeVisit(run, visit, { kind: 'encounter', choice })).toBe(true);
    expect(run.owed).toEqual([{ node: run.currentNode, choice }]);
    expect(completeVisit(run, visit, { kind: 'encounter', choice })).toBe(false); expect(run.owed).toHaveLength(1);
    run = reload(run); expect(run.owed).toHaveLength(1);
    expect(stopOffers(run, quietStep(run)).arrival).toEqual([]);
    commitJump(run, quietStep(run)); expect(run.owed).toHaveLength(1); run = reload(run); settle(run); run = reload(run);
    const to = quietStep(run), before = structuredClone(run), shown = stopOffers(run, to).arrival;
    expect(shown).toHaveLength(1); expect(shown[0]).toContain(later.by);
    commitJump(run, to);
    expect(run.gold).toBe(before.gold + later.gold); expect(run.player.hull).toBe(before.player.hull + later.hull);
    run.player.crew.forEach((p, i) => expect(p.morale).toBe(Math.max(0, before.player.crew[i].morale + later.morale)));
    expect(run.journal.filter(line => line.startsWith(later.log))).toHaveLength(1);
    expect(run.owed).toBeUndefined();
    const again = reload(run); expect(again.owed).toBeUndefined(); expect(again.gold).toBe(run.gold); expect(again.player.hull).toBe(run.player.hull);
    settle(run); commitJump(run, quietStep(run)); expect(run.journal.filter(line => line.startsWith(later.log))).toHaveLength(1);
  });
  it('a promised repair stops at the hull’s limit, counts the fog’s bite first, and says so', () => {
    const run = facing('dead-mans-table'); settle(run); commitJump(run, quietStep(run)); settle(run);
    run.player.hull = run.player.maxHull - 10; const to = quietStep(run);
    expect(stopOffers(run, to).arrival[0]).toBe('Dead captain repays: +10 hull (then full)');
    run.fogFront = 2; expect(previewJump(run, to)).toMatchObject({ damage: FOG.damage, fatal: false });
    expect(stopOffers(run, to).arrival[0]).toBe('Dead captain repays: +35 hull');
    commitJump(run, to); expect(run.player.hull).toBe(run.player.maxHull - 10 - FOG.damage + 35);
  });
  it('a ship the fog takes is paid nothing', () => {
    const run = facing('lamplighter'); settle(run); commitJump(run, quietStep(run)); settle(run);
    run.fogFront = 2; run.fogContacts = 1; const gold = run.gold, to = quietStep(run);
    expect(stopOffers(run, to).arrival).toEqual([]);
    commitJump(run, to); expect(run.terminalOutcome).toBe('lose'); expect(run.gold).toBe(gold);
  });
  it('a save with a promise nobody made is refused', () => {
    const run = facing('lamplighter'); settle(run); const good = snapshotRun(run)!;
    expect(typeof validateSave(good)).toBe('object');
    const node = good.owed![0].node, other = good.chart.nodes.find(n => n.depth === 1 && n.id !== node)!.id;
    for (const owed of [[], [{ node, choice: 1 }], [{ node, choice: 9 }], [{ node: other, choice: 0 }], [{ node: 'missing', choice: 0 }], [good.owed![0], good.owed![0]], 'lots', [null]])
      expect(validateSave({ ...good, owed }), JSON.stringify(owed)).toBe('bad promise');
    // Once it has come true it cannot be claimed again.
    commitJump(run, quietStep(run)); settle(run); commitJump(run, quietStep(run));
    expect(validateSave({ ...snapshotRun(run)!, owed: good.owed })).toBe('bad promise');
  });
});

describe('voyages saved before the new stories (#23)', () => {
  const raw = JSON.stringify(old);
  it('the first charts are still drawn exactly as they were', () => {
    let h = 0x811c9dc5;
    for (let seed = 0; seed < SEEDS; seed++) for (const c of JSON.stringify(firstEditionChart(seed))) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    expect(h).toBe(4131899032); // taken from the code before #23
  });
  it('a real save from before keeps its chart, its offers and its numbers', () => {
    const loaded = parseSave(raw); if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
    const run = hydrateRun(loaded.data);
    expect(run.chart).toEqual(old.chart); expect(run.chart.edition).toBeUndefined();
    expect(encounterAnswers(run).map(a => [a.index, a.title])).toEqual([[0, 'Take the drowned gold'], [1, 'Give the dead their due'], [2, 'Let Vesper take the toll alone']]);
    expect(snapshotRun(run)!.chart).toEqual(old.chart);
    const store = new VoyageStore(() => ({ getItem: () => raw, setItem() {}, removeItem() {} })); expect(store.load().status).toBe('ok');
  });
  it('it can be sailed to a win, with a reload at every stop, and gains no wreckage, promise or shipwright', () => {
    const loaded = parseSave(raw); if (loaded.status !== 'ok') throw new Error('refused');
    let run = hydrateRun(loaded.data); run.player.hull = run.player.maxHull;
    for (let stop = 1; ; stop++) {
      expect(settle(run, encounterAnswers(run).find(a => a.affordable)?.index)).toBe(true);
      if (run.terminalOutcome) break;
      run = reload(run); expect(atApproach(run)).toBe(false);
      for (const e of passages(run.chart, run.currentNode)) { expect(stopOffers(run, e.to).arrival).toEqual([]); expect(previewJump(run, e.to)).toMatchObject({ rough: 0 }); }
      commitJump(run, quietStep(run)); run = reload(run); expect(run.owed).toBeUndefined();
      expect(run.chart).toEqual(old.chart);
      if (stop > 6) throw new Error('never ends');
    }
    expect(run.terminalOutcome).toBe('win'); expect(run.currentNode).toBe(BOSS);
  });
  it('an old chart cannot pass for a new one, nor a new one for an old', () => {
    expect(validateSave({ ...structuredClone(old), chart: { ...old.chart, edition: 2 } })).toBe('chart does not match seed');
    const run = createRun(old.seed), save = snapshotRun(run)!, chart = structuredClone(save.chart); delete chart.edition;
    expect(validateSave({ ...save, chart })).toBe('chart does not match seed');
  });
});
