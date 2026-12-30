import { afterEach, describe, expect, it, vi } from 'vitest';
import { restoreBattle, snapshotBattle } from '../battle-save';
import { isHeld, unrest, warningOf } from '../captives';
import type { Combat } from '../combat';
import { recordOf, tiesOf } from '../crew-memory';
import { setHelm } from '../helm';
import { rowing } from '../oars';
import { planOf } from '../plans';
import { REVOLT, stewardOf } from '../revolt';
import { buyFitting, createCruise, setSail, type Cruise } from './cruise';
import { advance, resumeBattle, settle, toBattle } from './cruise-battle';
import { hold, setFree, survivorsAt } from './cruise-captives';
import { placeFitting, socketsOf } from './cruise-fittings';
import { mindsOf } from './cruise-revolt';
import { restoreCruise, snapshotCruise } from './cruise-save';
import { harbourView } from './cruise-view';
import { aftermath, choices, choose, demandsMarkup, endingOf, standingMarkup, warning } from './demands';
import { tag } from './crew-list';
import { applyOrder, previewOrder } from './orders';
import { crewRow } from './roster';

// Whole battles are played here, on machines that may be busy.
vi.setConfig({ testTimeout: 60_000 });
const reload = (cruise: Cruise): Cruise => { const r = restoreCruise(snapshotCruise(cruise)); if (r.status !== 'ok') throw new Error(JSON.stringify(r)); return r.cruise; };
const KEEL = 'fin-1-0', ORRIN = 'fin-1-1', BOTH = [KEEL, ORRIN];
/** Ends the battle the cruise waits for with everybody off her on their feet. */
function win(cruise: Cruise): Combat {
  if (cruise.phase === 'harbour') setSail(cruise);
  const c = toBattle(cruise)!;
  for (const p of c.enemy.crew) p.health = 60;
  c.enemy.hull = 0; advance(c); return c;
}
/** Seed 4 on a frigate: benches bought, and Keel and Orrin held since the first Black Fin. Then the opening of battle `leg`. */
function held(leg = 2): { cruise: Cruise; c: Combat } {
  const cruise = createCruise(4, 'frigate');
  settle(cruise, win(cruise));
  for (const s of survivorsAt(cruise)) expect(hold(cruise, s.offer).ok).toBe(true);
  expect(buyFitting(cruise, '2:oars').ok).toBe(true); expect(placeFitting(cruise, 'oars', socketsOf('frigate').find(s => s.takes.includes('oars'))!.bay).ok).toBe(true);
  while (cruise.leg < leg) settle(cruise, win(cruise));
  setSail(cruise);
  return { cruise, c: opened(cruise) };
}
/** She does nothing but keep her distance, so what happens aboard is all there is. */
function opened(cruise: Cruise): Combat {
  const c = toBattle(cruise)!;
  c.enemy.power = { cannons: 0, ward: 0, sails: 0, pumps: 0 }; c.boarding.aiEnabled = false; for (const p of c.enemy.crew.slice(1)) p.health = 0;
  c.player.power.cannons = 0;
  return c;
}
const oars = (c: Combat) => planOf(c.player).spaces.find(s => s.kind === 'oars')!.id;
const who = (c: Combat, id: string) => c.player.crew.find(p => p.id === id)!;
const chase = (c: Combat) => { expect(applyOrder(c, BOTH, { kind: 'move', space: oars(c) }).every(o => o.ok)).toBe(true); expect(setHelm(c, 'close').ok).toBe(true); };
/** The water she keeps between us. */
let near = 1500;
const tick = (c: Combat) => { c.helm!.gap = Math.max(c.helm!.gap, near); advance(c); };
function until(c: Combat, done: () => boolean, seconds = 300) { for (let i = 0; i < seconds * 10 && !c.result && !done(); i++) tick(c); expect(done(), c.events.slice(-4).join('\n')).toBe(true); }
const stage = (c: Combat, s: string) => () => c.revolt?.stage === s;
const finish = (c: Combat) => { c.enemy.hull = 0; advance(c); expect(c.result).toBeTruthy(); };
const kinds = (cruise: Cruise, id: string) => recordOf(cruise, id)!.memories.map(m => m.kind);

describe('one wrong, two captains (#79)', () => {
  it('ends with a word when it is seen to early, and with the ship at stake when it is not', () => {
    const early = held().c, late = held().c;
    chase(early); chase(late);
    // Both see the same first warning, by name and with its reason, long before anything is taken.
    for (const c of [early, late]) { until(c, () => c.player.crew.some(p => warningOf(p))); expect(warning(c)).toMatchObject({ title: 'Keel is about to stop work', detail: 'Worn out', who: KEEL }); }
    expect(early.elapsed).toBe(late.elapsed); expect(snapshotBattle(early)).toBe(snapshotBattle(late));
    expect(applyOrder(early, BOTH, { kind: 'move', space: planOf(early.player).haven }).every(o => o.ok)).toBe(true);
    const from = early.elapsed; while (early.elapsed < from + 200) tick(early);
    expect(early.revolt).toBeUndefined(); expect(BOTH.map(id => who(early, id).captivity!.refusing)).toEqual([undefined, undefined]);

    const said: string[] = [], at: number[] = [], heard = () => { const e = late.events.filter(x => /stops work|want rest|stop work and|go for|have the/.test(x) && !said.includes(x)); said.push(...e); at.push(...e.map(() => late.elapsed)); };
    until(late, () => { heard(); return late.revolt?.stage === 'over'; });
    expect(said.map(x => x.split(/[:.]/)[0])).toEqual(['Keel stops work', 'Keel and Orrin want rest', 'Orrin stops work', 'Keel and Orrin stop work and go below', 'Keel and Orrin go for the oars', 'Keel and Orrin have the oars', 'Keel and Orrin go for the pumps', 'Keel and Orrin have the pumps', 'Keel and Orrin go for the wheel']);
    // From the first word to the first place taken there are three warnings and the best part of a minute.
    expect(at[4] - from).toBeGreaterThan(REVOLT.warned + REVOLT.stopped + 9);
    expect(late.revolt!.outcome).toBeDefined();
  });
  it('comes to the same thing every time', () => {
    const play = () => { const { c } = held(); chase(c); until(c, stage(c, 'over')); return snapshotBattle(c); };
    expect(play()).toBe(play());
  });
  it('gives the captain time and something to say at every step', () => {
    const { c } = held(); chase(c); until(c, stage(c, 'warned'));
    expect(warning(c)).toMatchObject({ title: 'Keel and Orrin want rest', detail: 'They stop work next', seconds: REVOLT.warned });
    expect(choices(c).filter(x => !x.reason).map(x => x.id)).toEqual(['freed', 'rest']);
    until(c, stage(c, 'stopped')); expect(choices(c).filter(x => !x.reason).map(x => x.id)).toEqual(['freed', 'rest', 'hold', 'wheel']);
    until(c, stage(c, 'rising')); expect(choices(c).find(x => x.id === 'rest')!.reason).toMatch(/too late/); expect(choices(c)[0]).toMatchObject({ id: 'freed', reason: null });
    const html = demandsMarkup(c)!.body; for (const word of ['was kept at work', 'Set them all free', 'Hold the oars', 'Give them the wheel']) expect(html).toContain(word);
    expect(html.indexOf('data-answer="freed"')).toBeLessThan(html.indexOf('data-answer="hold"')); expect(standingMarkup(c)).toContain('Answer them');
    // Freeing them never fails, and never comes too late.
    expect(choose(c, 'freed').ok).toBe(true); expect(c.revolt).toMatchObject({ stage: 'over', outcome: 'peaceful', answer: 'freed' }); expect(choices(c)).toEqual([]); expect(warning(c)).toBeNull();
  });
});

describe('while our people are over there (#79)', () => {
  /** Kit steers, Rook is at his gun, Keel and Orrin row, and Nell and Vesper have gone over on our line. */
  function away() {
    const { cruise, c } = held(); near = 500; c.helm!.gap = near; chase(c);
    c.enemy.crew[0].room = c.enemy.crew[0].destination = c.enemy.crew[0].post = planOf(c.enemy).haven;
    expect(applyOrder(c, ['nell', 'vesper'], { kind: 'board', space: planOf(c.enemy).rail }).every(o => o.ok)).toBe(true);
    until(c, stage(c, 'warned')); expect(['nell', 'vesper'].map(id => who(c, id).shipId)).toEqual(['enemy', 'enemy']);
    return { cruise, c };
  }
  const home = (c: Combat) => expect(applyOrder(c, ['nell', 'vesper'], { kind: 'retreat' }).every(o => o.ok)).toBe(true);
  afterEach(() => { near = 1500; });
  it('stops the rowers, then takes the benches from us by walking there', () => {
    const { c } = away(), bay = oars(c); expect(rowing(c, 'player')).toBeGreaterThan(0);
    until(c, stage(c, 'stopped')); tick(c); expect(rowing(c, 'player')).toBe(0);
    const told = applyOrder(c, ['kit', KEEL], { kind: 'move', space: bay }); expect(told[0].ok).toBe(true); expect(told[1]).toMatchObject({ ok: false }); expect(told[1].note).toMatch(/Keel takes no orders: they want rest/);
    applyOrder(c, ['kit'], { kind: 'recall' });
    expect(applyOrder(c, [KEEL], { kind: 'recall' })[0].ok).toBe(false); expect(crewRow(c, who(c, KEEL))).toMatchObject({ defies: true, status: 'held' });
    until(c, stage(c, 'rising')); tick(c); expect(BOTH.map(id => who(c, id).room)).not.toContain(bay); expect(who(c, KEEL).destination).toBe(bay); expect(c.boarding.capture.player[bay].captured).toBe(false);
    const rooms = new Set<number>(); until(c, () => { rooms.add(who(c, KEEL).room); return c.boarding.capture.player[bay].captured; });
    expect(rooms.size).toBeGreaterThan(1); expect(warning(c)!.title).toMatch(/Keel and Orrin/);
  });
  it('gives it up when enough of ours come back to stand in the way, and nobody is hurt', () => {
    const { c } = away(), bay = oars(c); until(c, stage(c, 'stopped'));
    // Two of them come. One of us is not enough, and the choice says so. The other two are called home.
    expect(choices(c).find(x => x.id === 'hold')!.text).toMatch(/Rook goes there. They are fewer/);
    home(c); until(c, () => ['nell', 'vesper'].every(id => who(c, id).shipId === 'player' && !who(c, id).transit)); expect(c.revolt!.stage).not.toBe('over');
    const hold = choices(c).find(x => x.id === 'hold')!; expect(hold.text).not.toMatch(/fewer/); expect(choose(c, 'hold').ok).toBe(true);
    const sent = c.player.crew.filter(p => p.destination === bay && !isHeld(p)); expect(sent).toHaveLength(2);
    const health = c.player.crew.map(p => p.health); until(c, stage(c, 'over'));
    expect(c.revolt).toMatchObject({ outcome: 'contested', blows: [] }); expect(c.player.crew.every((p, i) => p.health >= health[i])).toBe(true); expect(BOTH.every(id => isHeld(who(c, id)))).toBe(true);
  });
  it('loses the captain the wheel when nobody comes, and the ship leaves the fight once ours are back', () => {
    const { cruise, c } = away(); for (const id of BOTH) who(c, id).health = 100;
    until(c, () => !!stewardOf(c));
    expect(c.revolt).toMatchObject({ stage: 'over', outcome: 'wheel' }); expect(c.player.crew.some(isHeld)).toBe(false);
    expect(setHelm(c, 'close')).toMatchObject({ ok: false, reason: expect.stringMatching(/has the wheel and takes no orders/) });
    until(c, () => c.helm!.wheel.player === stewardOf(c)!.id && c.helm!.orders.player === 'maintain'); expect(warning(c)!.detail).toBe('Waiting for our people over there');
    home(c);
    for (let i = 0; i < 6000 && !c.result; i++) advance(c);
    expect(c.result).toBe('escaped'); expect(settle(cruise, c).ok).toBe(true);
    expect(cruise.revolts).toEqual([{ leg: 2, demand: 'rest', ending: 'wheel', people: expect.arrayContaining(BOTH) }]);
    expect(kinds(cruise, 'kit')).toContain('lost-wheel'); expect(cruise.player.crew.some(isHeld)).toBe(false); expect(reload(cruise)).toEqual(cruise);
  });
});

describe('what is left of it afterwards (#79)', () => {
  /** Settles it, once, and shows that nothing of it happens again. */
  function close(cruise: Cruise, c: Combat) {
    if (!c.result) finish(c);
    expect(settle(cruise, c).ok).toBe(true); const text = snapshotCruise(cruise);
    expect(settle(cruise, c).ok).toBe(false); expect(snapshotCruise(cruise)).toBe(text); expect(reload(cruise)).toEqual(cruise);
    expect(cruise.log.filter(l => l.text === aftermath(c))).toHaveLength(1); expect(cruise.revolts).toHaveLength(1);
  }
  it('peaceful: a promise of rest is kept, remembered, and frees nobody', () => {
    const { cruise, c } = held(); chase(c); until(c, stage(c, 'warned')); expect(choose(c, 'rest').ok).toBe(true);
    expect(c.revolt).toMatchObject({ outcome: 'peaceful', answer: 'rest' }); for (let i = 0; i < 1000; i++) tick(c);
    expect(BOTH.map(id => who(c, id).room)).toEqual([planOf(c.player).haven, planOf(c.player).haven]);
    expect(applyOrder(c, [KEEL], { kind: 'move', space: oars(c) })[0]).toMatchObject({ ok: false, note: expect.stringMatching(/promised rest/) });
    close(cruise, c); expect(cruise.revolts[0]).toMatchObject({ ending: 'peaceful', answer: 'rest', people: BOTH }); expect(kinds(cruise, KEEL)).toContain('heard');
    expect(tiesOf(cruise, KEEL).find(t => t.with === ORRIN)!.kind).toBe('bond');
  });
  it('contested: they are still held and forget nothing, and only a new wrong starts it again', () => {
    const { cruise, c } = held(); chase(c); until(c, stage(c, 'over')); expect(c.revolt!.outcome).toBe('contested');
    const { blows } = c.revolt!; expect(blows.length).toBeGreaterThan(0); expect(c.player.crew.every(p => p.health >= REVOLT.hurt)).toBe(true);
    const from = c.elapsed, was = structuredClone(c.revolt); while (c.elapsed < from + 120) tick(c); expect(c.revolt).toEqual(was);
    close(cruise, c); expect(cruise.revolts[0].ending).toBe('contested'); expect(kinds(cruise, KEEL)).toContain('turned-back');
    expect(cruise.player.crew.find(p => p.id === KEEL)!.captivity!.story.map(d => d.kind)).toEqual(['taken', 'sailed', 'worked', 'warned', 'refused', 'rose', 'turned']);
    const [a, b] = blows[0].split('|'); expect(tiesOf(cruise, a).find(t => t.with === b)!.kind).toBe('grudge');
    // Kept and taken out again, they have a new reason, and it is a leg of its own in the record.
    const kept = reload(cruise); setSail(kept); const more = opened(kept); chase(more); until(more, stage(more, 'warned')); expect(choose(more, 'freed').ok).toBe(true); finish(more); settle(kept, more);
    expect(kept.revolts.map(r => [r.leg, r.ending])).toEqual([[2, 'contested'], [3, 'peaceful']]); expect(reload(kept)).toEqual(kept);
    // Set free in the next harbour, there is nobody left to stand up.
    for (const id of BOTH) expect(setFree(cruise, id).ok).toBe(true);
    setSail(cruise); expect(mindsOf(cruise)).toEqual([]); const next = opened(cruise); for (let i = 0; i < 1500; i++) tick(next); expect(next.revolt).toBeUndefined();
  });
  it('boat: whoever goes is off the list for good, the crew who went with them too', () => {
    const { cruise, c } = held(3); expect(c.minds!.filter(m => m.sides).map(m => m.id)).toEqual(['nell', 'vesper']); chase(c);
    until(c, stage(c, 'warned')); expect(c.revolt).toMatchObject({ demand: 'home', members: expect.arrayContaining([...BOTH, 'nell', 'vesper']) });
    expect(applyOrder(c, ['nell'], { kind: 'board', space: 0 })[0]).toMatchObject({ ok: false, note: expect.stringMatching(/will not board/) });
    until(c, stage(c, 'over')); expect(c.revolt!.outcome).toBe('boat'); expect(c.player.crew.map(p => p.id)).toEqual(['kit', 'rook']);
    close(cruise, c); expect(cruise.ashore.map(p => p.id).sort()).toEqual(BOTH); expect(cruise.ashore[0].story.at(-1)!.kind).toBe('fled'); expect(cruise.lost.map(l => [l.id, l.how])).toEqual([['nell', 'gone'], ['vesper', 'gone']]);
    expect(kinds(cruise, 'kit')).toContain('lost-boat'); expect(cruise.phase).toBe('harbour');
  });
  it('boat, given: they are free and the crew who stood by them stay', () => {
    const { cruise, c } = held(3); chase(c); until(c, stage(c, 'warned')); expect(choose(c, 'boat').ok).toBe(true);
    expect(c.revolt).toMatchObject({ outcome: 'peaceful', answer: 'boat' }); expect(c.player.crew.map(p => p.id)).toEqual(['kit', 'rook', 'nell', 'vesper']); expect(restoreBattle(snapshotBattle(c)).status).toBe('ok');
    close(cruise, c); expect(cruise.ashore[0].story.slice(-2).map(d => d.kind)).toEqual(['freed', 'left']); expect(cruise.lost).toEqual([]); expect(kinds(cruise, 'nell')).toContain('heard'); expect(kinds(cruise, 'kit')).toContain('saw-freed');
  });
  it('unfinished: whoever has part of the ship when the guns stop is free, and an unanswered demand is written down', () => {
    let { cruise, c } = held(); chase(c); until(c, stage(c, 'rising')); close(cruise, c);
    expect(endingOf(c)).toBe('ashore'); expect(cruise.player.crew.some(isHeld)).toBe(false);
    ({ cruise, c } = held()); chase(c); until(c, stage(c, 'warned')); close(cruise, c); expect(cruise.revolts[0].ending).toBe('open'); expect(cruise.player.crew.filter(isHeld)).toHaveLength(2);
  });
});

describe('put down and picked up again (#79)', () => {
  it('survives a checkpoint at any tick, and comes to the same end without doing anything twice', () => {
    for (const leg of [2, 3]) {
      const { cruise, c } = held(leg), twin = held(leg).c; chase(c); chase(twin);
      let now = twin, i = 0;
      while (c.revolt?.stage !== 'over' || i % 50) {
        tick(c); tick(now); i++;
        const text = snapshotBattle(now)!, r = restoreBattle(text); if (r.status !== 'ok') throw new Error(`${now.elapsed}: ${JSON.stringify(r)} ${text.slice(-600)}`);
        if (i % 7 === 0) now = r.combat;
        expect(i).toBeLessThan(4000);
      }
      expect(JSON.parse(snapshotBattle(now)!)).toEqual(JSON.parse(snapshotBattle(c)!));
      const back = resumeBattle(cruise, snapshotBattle(now))!; expect(back.elapsed).toBe(now.elapsed); expect(back.revolt).toEqual(c.revolt);
      const other = reload(cruise); finish(c); finish(back); settle(cruise, c); settle(other, back); expect(other).toEqual(cruise);
    }
  });
  it('takes no story of one that could not have happened', () => {
    const { cruise, c } = held(3); chase(c); until(c, stage(c, 'over')); const good = JSON.parse(snapshotBattle(c)!);
    const bad: [string, (v: any) => void][] = [
      ['nobody gone', v => { v.revolt.gone = []; }], ['somebody gone twice', v => { v.revolt.gone.push(v.revolt.gone[0]); }], ['still aboard', v => { v.revolt.gone[0].id = 'kit'; }], ['no outcome', v => { delete v.revolt.outcome; }],
      ['two answers', v => { v.revolt.answer = 'wheel'; }], ['a stranger', v => { v.revolt.members.push('x'); }], ['a clock', v => { v.revolt.clock = 5; }], ['unknown field', v => { v.revolt.prize = 1; }], ['somebody else’s mind', v => { v.minds[0].id = 'x'; }],
      ['still going', v => { v.revolt.stage = 'rising'; }], ['a steward', v => { v.revolt.steward = 'kit'; }], ['their story', v => { v.revolt.gone[0].story.pop(); }],
    ];
    expect(restoreBattle(JSON.stringify(good)).status).toBe('ok');
    for (const [name, change] of bad) { const v = structuredClone(good); change(v); expect(restoreBattle(JSON.stringify(v)).status, name).toBe('invalid'); }
    // A checkpoint in which the crew were of another mind is of another battle, and the opening is played instead.
    const v = structuredClone(good); v.minds[0].ill = true; expect(resumeBattle(cruise, JSON.stringify(v))!.elapsed).toBe(0);
    finish(c); settle(cruise, c); const saved = JSON.parse(snapshotCruise(cruise)!);
    for (const [name, change] of [
      ['twice on one leg', (v: any) => { v.revolts.push(v.revolts[0]); }], ['a leg to come', (v: any) => { v.revolts[0].leg = 5; }], ['not in the record', (v: any) => { v.revolts = []; }],
      ['peaceful with no answer', (v: any) => { v.revolts[0].ending = 'peaceful'; }], ['a stranger', (v: any) => { v.revolts[0].people.push('x'); }],
    ] as const) { const v = structuredClone(saved); change(v); expect(restoreCruise(JSON.stringify(v)).status, name).toBe('invalid'); }
    const old = structuredClone(saved); old.version = 2; delete old.revolts; expect(restoreCruise(JSON.stringify(old)).status).toBe('invalid');
  });
  it('reads a voyage from before anybody stood up', () => {
    const cruise = createCruise(4, 'frigate'); settle(cruise, win(cruise)); const v = JSON.parse(snapshotCruise(cruise)!); v.version = 2; delete v.revolts;
    const r = restoreCruise(JSON.stringify(v)); expect(r).toEqual({ status: 'ok', cruise });
  });
});

describe('free crew (#79)', () => {
  /** A crew who have been worn down for a long time, on a ship where nobody is held. */
  function worn(ids: string[]) {
    const cruise = createCruise(4, 'frigate'); settle(cruise, win(cruise)); const { crew } = cruise.player;
    for (const p of crew) if (ids.includes(p.id)) { p.morale = 5; const r = recordOf(cruise, p.id)!; r.loyalty = 10; r.memories.push({ kind: 'burned', arrival: 1 }, { kind: 'downed', arrival: 1 }, { kind: 'low-morale', arrival: 1 }); }
    setSail(cruise); return { cruise, c: opened(cruise) };
  }
  it('never stand up while nobody is held and they are treated well', () => {
    const cruise = createCruise(4, 'frigate'); settle(cruise, win(cruise)); setSail(cruise); expect(mindsOf(cruise)).toEqual([]);
    const c = opened(cruise); expect(c.minds).toBeUndefined(); for (let i = 0; i < 2400; i++) tick(c); expect(c.revolt).toBeUndefined(); expect(warning(c)).toBeNull(); expect(unrest(c.player.crew).score).toBe(0);
  });
  it('stop one by one after enough bad treatment, and one alone takes nothing', () => {
    const { cruise, c } = worn(['rook']); expect(c.minds).toEqual([expect.objectContaining({ id: 'rook', ill: true })]);
    until(c, stage(c, 'warned')); expect(c.elapsed).toBeGreaterThan(REVOLT.patience - 1); expect(c.revolt).toMatchObject({ demand: 'rest', members: ['rook'] });
    until(c, stage(c, 'stopped')); const from = c.elapsed; while (c.elapsed < from + 150) tick(c); expect(c.revolt).toMatchObject({ stage: 'stopped', clock: null, place: null });
    expect(applyOrder(c, ['rook'], { kind: 'recall' })[0].note).toMatch(/takes no orders: they want rest/); expect(choices(c).map(x => x.id)).toEqual(['rest']);
    expect(choose(c, 'rest').ok).toBe(true); until(c, () => c.revolt!.clock === null); until(c, () => who(c, 'rook').room === who(c, 'rook').post); expect(applyOrder(c, ['rook'], { kind: 'recall' })[0].note).not.toMatch(/no orders/);
    finish(c); settle(cruise, c); expect(kinds(cruise, 'rook')).toContain('heard');
    // They were heard. The same old wrongs do not bring them back.
    setSail(cruise); expect(mindsOf(cruise)).toEqual([]);
  });
  it('do it together when it is more than one, and work again once it is over', () => {
    const { cruise, c } = worn(['rook', 'nell']); until(c, stage(c, 'rising'), 200); expect(c.revolt!.members.sort()).toEqual(['nell', 'rook']);
    until(c, stage(c, 'over')); expect(['contested', 'wheel']).toContain(c.revolt!.outcome); finish(c); settle(cruise, c); expect(reload(cruise)).toEqual(cruise);
  });
});

describe('what the captain reads (#79)', () => {
  it('says it by name, safely, with a reason beside every answer that would not do', () => {
    const { c } = held(); chase(c); until(c, stage(c, 'warned')); who(c, KEEL).name = '<i>Keel';
    const { title, body } = demandsMarkup(c)!; expect(title).toBe('&#60;i&#62;Keel and Orrin want rest'); expect(body + standingMarkup(c)).not.toContain('<i>'); expect(body).toContain('</b> is worn out and was kept at work');
    expect(warning(c)!.spoken).not.toMatch(/\d/); expect(body).not.toContain('data-answer="wheel"');
    until(c, stage(c, 'rising')); expect(demandsMarkup(c)!.body).toMatch(/data-answer="rest" disabled.*?<b class="no">It is too late to talk about rest\.<\/b>/);
    expect(tag('held', true)).toContain('Held · refuses'); expect(tag(undefined, true)).toContain('Refuses');
    expect(choose(c, 'wheel')).toMatchObject({ ok: true, note: expect.stringMatching(/has the wheel, because you gave it/) }); expect(c.revolt).toMatchObject({ outcome: 'wheel', answer: 'wheel' }); expect(c.player.crew.some(isHeld)).toBe(false); expect(demandsMarkup(c)!.body).not.toContain('data-answer'); expect(standingMarkup(c)).toContain('>Why<');
  });
  it('changes nothing by looking, and a preview answers like the order', () => {
    const { c } = held(); chase(c); until(c, stage(c, 'stopped')); const was = snapshotBattle(c), order = { kind: 'move', space: oars(c) } as const;
    warning(c); choices(c); demandsMarkup(c); standingMarkup(c); aftermath(c); const seen = previewOrder(c, [KEEL, 'nell'], order);
    expect(snapshotBattle(c)).toBe(was); const told = applyOrder(c, [KEEL, 'nell'], order); expect(told.map(o => o.ok)).toEqual([false, true]); expect(JSON.stringify(seen)).toContain('takes no orders');
  });
});
