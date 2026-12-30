import { describe, expect, it } from 'vitest';
import { nodeAt, passages } from './chart';
import { createCombat, seeded } from './combat';
import type { RunState } from './contracts';
import { encounterAnswers, encounters } from './encounters';
import { commitJump, completeVisit, createRun, FOG, previewJump, REWARDS } from './run';
import { hydrateRun, parseSave, snapshotRun, validateSave } from './save';
import { atApproach, quoteRefit, REFIT, refit, shipwrightHtml } from './shipwright';

const reload = (run: RunState) => {
  const result = parseSave(JSON.stringify(snapshotRun(run)));
  if (result.status !== 'ok') throw new Error(JSON.stringify(result));
  return hydrateRun(result.data);
};
function settle(run: RunState, choice?: number) {
  const id = run.activeVisit!.id, kind = nodeAt(run.chart, run.currentNode)!.kind;
  if (kind === 'encounter') return completeVisit(run, id, { kind, choice: choice ?? encounterAnswers(run).find(a => a.affordable)!.index });
  if (kind === 'port') return completeVisit(run, id, { kind });
  const combat = createCombat(run.player, kind === 'boss'); combat.result = 'win';
  return completeVisit(run, id, { kind: 'battle', combat });
}
/** A voyage at the final approach by normal passages, with this much gold and hull. */
function approach(gold: number, hull: number, seed = 7): RunState {
  const run = createRun(seed);
  for (let stop = 0; stop < 5; stop++) { expect(commitJump(run, passages(run.chart, run.currentNode).find(e => e.jumpCost === 1)!.to).ok).toBe(true); expect(settle(run)).toBe(true); }
  run.gold = gold; run.player.hull = hull; return run;
}
const BOSS_ID = 'pale-sovereign';

describe('the last shipwright (#26)', () => {
  it('is met only at the final approach, once the last story is answered, and never costs a jump', () => {
    const run = createRun(7);
    for (let stop = 0; stop < 5; stop++) {
      expect(atApproach(run)).toBe(false); expect(refit(run, 'mend')).toEqual({ ok: false, reason: 'No shipwright here' });
      commitJump(run, passages(run.chart, run.currentNode).find(e => e.jumpCost === 1)!.to); expect(atApproach(run)).toBe(false); settle(run);
    }
    expect(atApproach(run)).toBe(true); expect(passages(run.chart, run.currentNode).map(e => e.to)).toEqual([BOSS_ID]);
  });
  it('a captain with no gold sails on at once, and is told what is missing', () => {
    const run = approach(0, 100), before = structuredClone(run);
    for (const id of ['mend', 'planks'] as const) expect(refit(run, id)).toEqual({ ok: false, reason: 'Need 30 more gold' });
    expect(run).toEqual(before); expect(commitJump(run, BOSS_ID).ok).toBe(true); expect(run.screen).toBe('battle');
  });
  it('29 gold is refused, 30 is exact, and the price is taken once', () => {
    const poor = approach(29, 100); expect(refit(poor, 'mend')).toEqual({ ok: false, reason: 'Need 1 more gold' }); expect(poor.gold).toBe(29);
    const run = approach(30, 100); expect(refit(run, 'mend')).toEqual({ ok: true });
    expect([run.gold, run.player.hull, run.player.maxHull]).toEqual([0, 140, 180]);
  });
  it('a repair is capped at 40 and at the hull’s limit, and the quote shows the hull it leaves', () => {
    const run = approach(80, 165.5), quote = quoteRefit(run, 'mend');
    expect(quote).toMatchObject({ ok: true, hull: 180, left: 50 }); expect(shipwrightHtml(run)).toContain('→ 180/180');
    refit(run, 'mend'); expect(run.player.hull).toBe(180); expect(run.gold).toBe(50);
  });
  it('a full hull cannot be mended, but can be made stronger, and the extra hull lasts into the final fight', () => {
    let run = approach(45, 180);
    expect(quoteRefit(run, 'mend')).toEqual({ ok: false, reason: 'Hull full' });
    expect(refit(run, 'planks')).toEqual({ ok: true }); expect([run.gold, run.player.hull, run.player.maxHull]).toEqual([15, 200, 200]);
    run = reload(run); expect([run.player.hull, run.player.maxHull, run.refit]).toEqual([200, 200, 'planks']);
    commitJump(run, BOSS_ID); run = reload(run);
    const c = createCombat(run.player, true, seeded(run.activeVisit!.battleSeed!)); expect([c.player.hull, c.player.maxHull]).toEqual([200, 200]);
  });
  it('one job a voyage: a second tap, the other job, a stale quote or a reload changes nothing', () => {
    let run = approach(200, 60); const stale = run;
    expect(refit(run, 'mend').ok).toBe(true); const done = structuredClone(run);
    for (const id of ['mend', 'planks'] as const) expect(refit(run, id)).toEqual({ ok: false, reason: 'The job is done' });
    expect(run).toEqual(done);
    run = reload(run); expect(refit(run, 'planks').ok).toBe(false); expect(snapshotRun(run)).toEqual(snapshotRun(done as RunState));
    commitJump(run, BOSS_ID); expect(refit(run, 'planks')).toEqual({ ok: false, reason: 'No shipwright here' });
    expect(stale.journal.filter(line => line.startsWith('The last shipwright'))).toEqual(['The last shipwright mended the hull for 30 gold. Hull 60/180 → 100/180.']);
  });
  it('looking, declining, reopening and reloading give the same offer and touch nothing', () => {
    let run = approach(62, 112.4); const before = structuredClone(run), html = shipwrightHtml(run);
    for (let i = 0; i < 5; i++) { shipwrightHtml(run); quoteRefit(run, 'mend'); run = reload(run); }
    expect(shipwrightHtml(run)).toBe(html); expect(snapshotRun(run)).toEqual(snapshotRun(before as RunState));
  });
  it('a job is no visit: the fog, the arrival and the last passage are as they were', () => {
    const run = approach(62, 112), plain = structuredClone(run) as RunState; refit(run, 'mend');
    for (const key of ['fogFront', 'fogContacts', 'arrival', 'currentNode', 'clearedNodeIds', 'screen', 'activeVisit'] as const) expect(run[key]).toEqual(plain[key]);
    const p = previewJump(run, BOSS_ID); expect(p).toEqual(previewJump(plain, BOSS_ID));
    commitJump(run, BOSS_ID); commitJump(plain, BOSS_ID); expect(run.activeVisit).toEqual(plain.activeVisit);
  });
  it('lethal fog on the last passage still ends the voyage before the boss, refit or not', () => {
    for (const id of [null, 'mend', 'planks'] as const) {
      const run = approach(80, 100); run.fogFront = 5; run.fogContacts = FOG.fatalContacts - 1;
      if (id) expect(refit(run, id).ok).toBe(true);
      expect(previewJump(run, BOSS_ID)).toMatchObject({ fatal: true });
      commitJump(run, BOSS_ID); expect(run.screen).toBe('end'); expect(run.terminalOutcome).toBe('lose'); expect(run.player.crew.length).toBeGreaterThan(0);
    }
    // The first contact is not lethal to a mended ship: 30 hull sinks one and not the other.
    const weak = approach(30, 30); weak.fogFront = 5; const mended = structuredClone(weak) as RunState; refit(mended, 'mend');
    expect(previewJump(weak, BOSS_ID)).toMatchObject({ fatal: true }); expect(previewJump(mended, BOSS_ID)).toMatchObject({ fatal: false });
  });
  it('waits while a mutiny is unanswered', () => {
    const run = approach(80, 100); run.mutiny.pending = { id: 'x', kind: 'demand', arrival: run.arrival, ringleader: 'rook', mutineers: ['rook'] } as never;
    expect(refit(run, 'mend')).toEqual({ ok: false, reason: 'Answer the crew first' }); expect(run.gold).toBe(80);
  });
  it('a save cannot claim a job done early, or one that does not exist', () => {
    const run = approach(80, 100), save = snapshotRun(run)!;
    expect(typeof validateSave({ ...save, refit: 'mend' })).toBe('object');
    for (const id of ['', 'toString', 'both', 1, null]) expect(validateSave({ ...save, refit: id })).toBe('bad refit');
    expect(validateSave({ ...snapshotRun(createRun(7))!, refit: 'mend' })).toBe('bad refit');
  });
});

describe('gold on the way to the last shipwright (#26)', () => {
  const [START_GOLD, WIN] = [createRun(1).gold, REWARDS.battle];
  /** Bell and Widow first, then one Black Fin: what a captain brings to Lantern Cay. */
  const BUDGETS: [string, 'drowned-bell' | 'widows-passage', number, number][] = [['Bell, gold taken', 'drowned-bell', 0, 85], ['Bell, respect paid', 'drowned-bell', 1, 50], ['Widow, ferryman paid', 'widows-passage', 0, 40], ['Widow, reef run', 'widows-passage', 1, 80]];
  /** From an opening to the final approach by quiet passages. After the opening every story gets its best free answer. */
  function voyage(opening: 'drowned-bell' | 'widows-passage', choice: number, port: boolean, rig: boolean) {
    for (let seed = 0; seed < 2000; seed++) {
      const run = createRun(seed), at = (id: string) => nodeAt(run.chart, id)!, quiet = (from: string) => passages(run.chart, from).filter(e => e.jumpCost === 1).map(e => e.to);
      const way = quiet(run.currentNode).filter(a => at(a).encounterId === opening).flatMap(a => quiet(a).flatMap(b => quiet(b).filter(c => (at(c).kind === 'port') === port).flatMap(c => quiet(c).filter(d => (at(d).kind === 'battle') === rig).flatMap(d => quiet(d).map(e => [a, b, c, d, e])))))[0];
      if (!way) continue;
      let atPort = -1;
      for (const [i, to] of way.entries()) {
        commitJump(run, to);
        if (run.screen === 'port') { atPort = run.gold; run.gold = 0; } // every coin spent
        settle(run, i ? encounterAnswers(run).filter(a => a.choice.gold >= 0 && !a.choice.requires).sort((a, b) => b.choice.gold - a.choice.gold)[0]?.index : choice);
      }
      return { run, atPort };
    }
    throw new Error('no such voyage');
  }
  it.each(BUDGETS)('%s: the port budget is as before, and with all of it spent the rig still pays for the last job', (_, opening, choice, gold) => {
    expect(START_GOLD + WIN + encounters[opening].choices[choice].gold).toBe(gold);
    const { run, atPort } = voyage(opening, choice, true, true);
    expect(atPort).toBe(gold); expect(run.gold).toBeGreaterThanOrEqual(WIN); expect(WIN).toBeGreaterThanOrEqual(REFIT.price);
    run.player.hull = 100; expect(refit(run, 'mend').ok).toBe(true);
  });
  it.each(BUDGETS)('%s: a captain who sails past Lantern Cay can pay for it too, by the rig or by the story', (_, opening, choice, gold) => {
    for (const rig of [true, false]) {
      const { run, atPort } = voyage(opening, choice, false, rig); expect(atPort).toBe(-1);
      expect(run.gold).toBeGreaterThanOrEqual(gold + (rig ? WIN : 0));
      run.player.hull = 100; expect(refit(run, 'mend').ok).toBe(true);
    }
  });
});
