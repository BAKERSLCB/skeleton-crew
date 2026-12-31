import { describe, expect, it } from 'vitest';
import { compareSalvage, SALVAGE_ORDERS } from './benchmark-salvage';
import { moveCrewById, queueBoard, type ShipId } from './boarding';
import { nodeAt, passages } from './chart';
import { stopOffers } from './chart-view';
import { createCombat, makeShip, seeded, step, type Combat } from './combat';
import { commandPrompt, createCommandUI } from './commands';
import type { RunState } from './contracts';
import { nodeName, shipInText } from './identity';
import { enemyAt, enemyOf, PROFILES, type EnemyId } from './profiles';
import { recapOf } from './recap';
import { commitJump, completeVisit, createRun } from './run';
import { hydrateRun, snapshotRun } from './save';
import { openBattle } from './spoils';
import { STRIP, stripper } from './strip';
import { hookTipText, playerThreats, threatBadge, threatText } from './threats';

const HOLD = STRIP.room;
const rig = (seed = 3, enemy: EnemyId = 'salvage') => { const c = createCombat(makeShip(), enemy, seeded(seed)); c.paused = false; return c; };
const play = (c: Combat, seconds: number, until: () => boolean = () => false) => { for (let i = 0; i < seconds * 10 && !c.result && !until(); i++) step(c, .1); };
const send = (c: Combat, id: string, room: number, ship: ShipId = 'player') => expect(moveCrewById(c, id, ship, room).ok).toBe(true);
const warning = (c: Combat) => playerThreats(c).find(t => t.kind !== 'aimed');
const state = (c: Combat) => JSON.stringify({ ...c, rng: c.rng.state!() });
/** Her guns kept quiet, so every point of hull lost went with the planks. */
const quiet = (seed?: number) => { const c = rig(seed); c.enemy.power.cannons = 0; return c; };
/** A voyage at the salvage rig, with a depth-2 fight behind it. */
function atRig(seed = 22): RunState {
  const run = createRun(seed), sail = (to: string) => { expect(commitJump(run, to).ok).toBe(true); };
  for (let guard = 0; guard < 6 && nodeAt(run.chart, run.currentNode)!.depth < 4; guard++) {
    const next = passages(run.chart, run.currentNode).map(e => nodeAt(run.chart, e.to)!), reaches = (id: string) => passages(run.chart, id).some(e => nodeAt(run.chart, e.to)!.kind === 'battle');
    sail((next.find(n => n.depth === 4 && n.kind === 'battle') ?? next.find(n => n.depth !== 3 || reaches(n.id)) ?? next[0]).id);
    if (nodeAt(run.chart, run.currentNode)!.depth === 4) break;
    if (run.screen === 'battle') { const c = openBattle(run, false); expect(enemyOf(c)).toBe('black-fin'); c.enemy.hull = 0; c.paused = false; step(c, .1); completeVisit(run, run.activeVisit!.id, { kind: 'battle', combat: c }); }
    else completeVisit(run, run.activeVisit!.id, run.screen === 'port' ? { kind: 'port' } : { kind: 'encounter', choice: 1 });
  }
  expect(enemyAt(nodeAt(run.chart, run.currentNode)!)).toBe('salvage'); return run;
}

describe('the salvage rig strips Cargo hold (#27)', () => {
  it('opens with a hook on Cargo hold, and the warning names the room, the time and the loss', () => {
    const c = rig(); play(c, 10, () => !!warning(c));
    expect(c.elapsed).toBeLessThan(3); expect(warning(c)).toMatchObject({ kind: 'hook', room: HOLD, attacker: 'Brine', strip: 'coming' });
    expect(threatText(warning(c)!)).toMatch(/^⚠ Enemy hook on your Cargo hold · lands in \d\.\ds to strip it: −4 hull every 8s\. Send crew there\.$/);
    play(c, 10, () => warning(c)?.kind === 'crossing'); expect(threatText(warning(c)!)).toMatch(/^⚠ Brine crossing to your Cargo hold · lands in \d\.\ds to strip it: −4 hull every 8s\. Send crew there\.$/);
    expect(hookTipText(c, warning(c)!).body).toContain(`you lose ${STRIP.hull} hull every ${STRIP.seconds}s`);
    // Whoever goes now is there before he lands, from any room aboard.
    for (const id of ['rook', 'nell', 'vesper']) { const d = rig(); play(d, 10, () => !!warning(d)); send(d, id, HOLD); play(d, 20, () => d.enemy.crew[0].shipId === 'player'); expect(d.player.crew.find(p => p.id === id)).toMatchObject({ room: HOLD, travel: 0 }); }
  });
  it('takes a load every few seconds once the hold is theirs, and says so', () => {
    const c = quiet(), hull = c.player.hull; play(c, 30, () => c.boarding.capture.player[HOLD].captured);
    expect(c.elapsed).toBeLessThan(12); expect(c.player.hull).toBe(hull);
    expect(threatText(warning(c)!)).toBe(`⚠ Brine is stripping your Cargo hold: −${STRIP.hull} hull in ${STRIP.seconds}s. Send crew there to stop it.`); expect(threatBadge(warning(c)!)).toBe(`⚠ STRIPPING ${STRIP.seconds}s`);
    play(c, STRIP.seconds - .2); expect(c.player.hull).toBe(hull);
    play(c, .3); expect(c.player.hull).toBe(hull - STRIP.hull); expect(c.events.at(-1)).toBe(`Brine tore a load of planks from our Cargo hold: −${STRIP.hull} hull.`);
    play(c, STRIP.seconds * 3); expect(c.player.hull).toBe(hull - STRIP.hull * 4); expect(c.strip!.taken).toBe(STRIP.hull * 4);
    c.paused = true; const still = state(c); for (let i = 0; i < 200; i++) step(c, .1); expect(state(c)).toBe(still);
  });
  it('costs nothing with somebody in the hold, all fight long', () => {
    const c = quiet(), hull = c.player.hull; play(c, 10, () => !!warning(c)); send(c, 'nell', HOLD); play(c, 1200);
    expect(c.result).toBe('win'); expect(c.strip!.taken).toBe(0); expect(c.player.hull).toBe(hull);
  });
  it('stops the moment the hold is fought for, and the load under way is lost to them', () => {
    const c = quiet(); play(c, 60, () => c.strip!.progress > STRIP.seconds - 2); const hull = c.player.hull;
    send(c, 'nell', HOLD); play(c, 5, () => !stripper(c)); expect(c.player.hull).toBe(hull); expect(warning(c)).toMatchObject({ kind: 'captured', strip: 'fought' });
    expect(threatText(warning(c)!)).toBe('⚠ Your crew have stopped the stripping in Cargo hold. Keep them there until Brine is beaten.');
    play(c, .1); expect(c.strip!.progress).toBe(0);
    play(c, 60, () => !warning(c)); expect(c.boarding.capture.player[HOLD].captured).toBe(false); expect(c.player.hull).toBe(hull);
  });
  it('is cut off while one of ours is in her own Cargo hold', () => {
    const c = quiet(); expect(queueBoard(c, 'rook', HOLD).ok).toBe(true); play(c, 60, () => c.player.crew[0].shipId === 'enemy' && c.boarding.capture.player[HOLD].captured); const hull = c.player.hull; step(c, .1);
    expect(stripper(c)).toBeNull(); expect(warning(c)).toMatchObject({ kind: 'captured', strip: 'cut-off' }); expect(threatText(warning(c)!)).toMatch(/^⚠ Brine cannot strip your Cargo hold while your crew are in hers\./);
    play(c, 12); expect(c.player.crew[0]).toMatchObject({ shipId: 'enemy', room: HOLD }); expect(c.player.hull).toBe(hull);
  });
  it('says so from the moment one of ours is there, never that he will strip it', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const c = rig(seed), kinds = new Set<string>(), cannot = 'cannot strip'; expect(queueBoard(c, 'nell', HOLD).ok).toBe(true);
      play(c, 40, () => {
        const t = warning(c), nell = c.player.crew.find(p => p.id === 'nell')!; if (!t || t.passing) return false;
        const there = nell.health > 0 && nell.shipId === 'enemy' && nell.room === HOLD && nell.transit?.phase !== 'crossing';
        if (there) { kinds.add(t.kind); expect(t.strip, `seed ${seed} at ${c.elapsed}`).toBe('cut-off'); expect(threatText(t)).toContain(cannot); expect(c.strip!.taken).toBe(0); expect(threatText(t)).not.toMatch(/−4 hull|Send crew there/); }
        else expect(threatText(t)).not.toContain(cannot);
        return false;
      });
      expect([...kinds]).toEqual(expect.arrayContaining(['crossing', 'capturing', 'captured']));
    }
  });
  it('gives the one warning line to the fire shot while he can do no harm', () => {
    const c = rig(), ui = createCommandUI(), fire = () => playerThreats(c).find(t => t.fire && !t.held); play(c, 7.5); expect(queueBoard(c, 'nell', HOLD).ok).toBe(true);
    play(c, 60, () => !!fire() && warning(c)?.strip === 'cut-off');
    expect(commandPrompt(c, ui)).toMatchObject({ primary: { text: threatText(fire()!), tone: 'danger' }, secondary: threatText(warning(c)!) });
    const left = rig(); play(left, 60, () => playerThreats(left).some(t => t.fire && !t.held)); expect(warning(left)).toMatchObject({ strip: 'working' }); expect(commandPrompt(left, ui).primary.text).toBe(threatText(warning(left)!));
  });
  it('keeps her one hook and her last defender', () => {
    const c = quiet(); let abroad = 0;
    play(c, 200, () => { abroad = Math.max(abroad, c.enemy.crew.filter(p => p.shipId === 'player' || p.transit).length); return false; });
    expect(abroad).toBe(1);
    const lone = quiet(); lone.enemy.crew[0].health = 0; play(lone, 100); expect(lone.enemy.crew[1]).toMatchObject({ shipId: 'enemy', transit: null }); expect(lone.strip!.taken).toBe(0);
  });
  it('can sink the ship, once, and the voyage says who did it', () => {
    const run = atRig(), c = openBattle(run, false); c.enemy.power.cannons = 0; c.player.hull = 6; c.paused = false; play(c, 100);
    expect(c).toMatchObject({ result: 'lose', strip: { taken: 6 } }); expect(c.player.hull).toBe(0);
    expect(c.events.filter(e => e.includes('planks')).map(e => e.split(': ')[1])).toEqual(['−4 hull.', '−2 hull.']);
    completeVisit(run, run.activeVisit!.id, { kind: 'battle', combat: c });
    expect(run.terminalReason).toBe('The Wayward sank to The Black Fin salvage rig'); expect(recapOf(run)!.why).toContain('Boarders had stripped 6 hull from her Cargo hold.');
  });
});

describe('one ship from chart to journal', () => {
  it('is named and described alike before Sail, in the opening and in the log, and promises only her gold', () => {
    const run = atRig(), node = nodeAt(run.chart, run.currentNode)!, name = 'The Black Fin salvage rig'; expect(nodeName(node)).toBe(name);
    const port = createRun(22); expect(stopOffers(port, node.id).offers).toBe('⚠ Her boarders strip your Cargo hold · +35 gold if you sink her');
    const fin = run.chart.nodes.find(n => n.depth === 2)!; expect(stopOffers(port, fin.id).offers).toBe('+35 gold if you sink her');
    const lost = createRun(22), first = passages(lost.chart, lost.currentNode)[0].to; commitJump(lost, first); completeVisit(lost, lost.activeVisit!.id, { kind: 'encounter', choice: 1 });
    lost.fogFront = 5; lost.fogContacts = 1; expect(stopOffers(lost, passages(lost.chart, first)[0].to).offers).toBe('');
    const c = openBattle(run, false); expect(enemyOf(c)).toBe('salvage');
    expect(commandPrompt(c, createCommandUI(shipInText(enemyOf(c)))).primary.text).toBe('Sink the Black Fin salvage rig: her boarders strip your Cargo hold. Cannons repeat at enemy Cannons. Aim with ✹ Cannons, then Resume ▶.');
    c.paused = false; play(c, 60, () => c.strip!.taken > 0); c.enemy.hull = 0; step(c, .1); const gold = run.gold;
    const visit = run.activeVisit!.id; expect(completeVisit(run, visit, { kind: 'battle', combat: c })).toBe(true); expect(completeVisit(run, visit, { kind: 'battle', combat: c })).toBe(false);
    // Sunk or sailed past, none of them is on offer any more.
    for (const n of run.chart.nodes.filter(n => n.kind === 'battle')) expect(stopOffers(run, n.id).offers, n.id).toBe('');
    expect(run.gold).toBe(gold + 35); expect(run.journal.at(-1)).toBe(`Sank ${name}. Plundered 35 gold. Her boarders had stripped ${STRIP.hull} hull from our Cargo hold.`);
  });
  it('is the same ship after a reload in the middle, and fights the same fight', () => {
    const run = atRig(), saved = JSON.stringify(snapshotRun(run)), first = openBattle(run, false), opening = state(first); first.paused = false; play(first, 25); expect(first.strip!.taken).toBeGreaterThan(0);
    const again = openBattle(hydrateRun(JSON.parse(saved)), false); expect(enemyOf(again)).toBe('salvage'); expect(state(again)).toBe(opening);
    again.paused = false; play(again, 25); expect(state(again)).toBe(state(first));
  });
});

describe('the other two', () => {
  it('have no such habit and carry nothing new', () => {
    for (const [enemy, ghost] of [['black-fin', false], ['pale-sovereign', true]] as const) {
      const named = rig(7, enemy), old = createCombat(makeShip(), ghost, seeded(7)); old.paused = false; expect(state(named)).toBe(state(old)); expect(named).not.toHaveProperty('strip');
      play(named, 10, () => !!warning(named)); expect(warning(named)).toMatchObject({ kind: 'hook', room: 0 }); expect(PROFILES[enemy].habit).toBeUndefined();
      play(named, 60); expect(stripper(named)).toBeNull();
    }
  });
});

it('can be beaten from home or by boarding, about as dearly as the Black Fin before her, and a hold left alone costs far more', () => {
  const rows = compareSalvage(Array.from({ length: 12 }, (_, i) => i + 1)), row = (i: number) => ({ before: rows[i * 2], now: rows[i * 2 + 1] });
  for (const r of rows) expect(r.wins, `${r.enemy} · ${r.orders}`).toBe(r.fights);
  expect(rows).toHaveLength(SALVAGE_ORDERS.length * 2);
  const [alone, held, defended, one, two, seized] = [0, 1, 2, 3, 4, 5].map(row);
  for (const { before, now } of [held, defended, one, seized]) { expect(now.stripped).toBe(0); expect(Math.abs(now.hullLoss - before.hullLoss)).toBeLessThan(10); }
  // Nobody at home for the hold: she is sunk all the same, for some sixty hull more.
  for (const { before, now } of [alone, two]) { expect(now.hullLoss - before.hullLoss).toBeGreaterThan(40); expect(now.hullLoss).toBeLessThan(100); }
}, 60_000);
