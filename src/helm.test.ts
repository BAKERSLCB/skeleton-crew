import { describe, expect, it } from 'vitest';
import { BATTLE_KEY, restoreBattle, snapshotBattle } from './battle-save';
import { BOARDING, moveCrewById, queueBoard, queueRetreat, type ShipId } from './boarding';
import { createCombat, makeShip, postOf, seeded, step, systemOutput, type Combat } from './combat';
import { cuesSince } from './cues';
import { createFleetCombat, makeFleetShip } from './fleet-battle';
import { incomingShots } from './gunnery';
import { BOARD_RANGE, createHelm, cutLine, disengageWarning, ESCAPE_GAP, flightTime, FULL_SPEED, helmStatus, HELM_ORDERS, inBoardingRange, lines, MIN_GAP, sailCondition, setHelm, START_GAP, steer, thrustOf, type HelmOrder } from './helm';
import { Camera } from './horizon/camera';
import { fleet } from './horizon/fleet';
import { HULL_IDS, planOf, type HullId } from './plans';

const fight = (hull: HullId = 'brigantine', enemy?: HullId) => { const c = createFleetCombat(makeFleetShip(hull), { enemy }); c.paused = false; return c; };
/** Nobody shoots and the enemy keeps to the orders given here. */
const calm = (c: Combat) => { c.boarding.aiEnabled = false; c.enemy.power.cannons = 0; c.player.power.cannons = 0; steer(c, 'enemy', 'maintain'); return c; };
const run = (c: Combat, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) step(c, .1); };
const until = (c: Combat, done: () => boolean, seconds = 120) => { for (let i = 0; i < seconds * 10 && !done(); i++) step(c, .1); expect(done()).toBe(true); };
const who = (c: Combat, id: string) => [...c.player.crew, ...c.enemy.crew].find(p => p.id === id)!;
const state = (c: Combat) => JSON.stringify({ ...c, rng: c.rng.state!() });
const kinds = (c: Combat, side: ShipId = 'player') => helmStatus(c, side)!.problems.map(p => p.kind);
const sails = (c: Combat, side: ShipId, power: number) => { c[side].power = { cannons: 0, ward: 0, sails: power, pumps: 0 }; };

describe.each(HULL_IDS)('%s under helm orders (#73)', hull => {
  it('gives each order its own result against a ship holding her range', () => {
    const after = Object.fromEntries(HELM_ORDERS.map(order => {
      const c = calm(fight(hull));
      sails(c, 'player', 3); sails(c, 'enemy', 1);
      expect(setHelm(c, order)).toEqual({ ok: true });
      run(c, 10);
      return [order, c.helm!];
    })) as Record<HelmOrder, Combat['helm'] & object>;
    // Two thirds of full speed is left once the enemy has resisted with one power.
    expect(after.close.gap).toBeCloseTo(START_GAP - FULL_SPEED * 2 / 3 * 10, 6);
    expect(after.disengage.gap).toBeCloseTo(START_GAP + FULL_SPEED * 2 / 3 * 10, 6);
    expect(after.maintain).toMatchObject({ gap: START_GAP, trend: 0 });
    expect(after.evade).toMatchObject({ gap: START_GAP, trend: 0 });
    expect(after.close.trend).toBeLessThan(0);
    expect(after.disengage.trend).toBeGreaterThan(0);
  });
  it('holds against a push it can match and leaves it to the enemy under evade', () => {
    const gap = (order: HelmOrder, power: number) => {
      const c = calm(fight(hull));
      sails(c, 'player', power); sails(c, 'enemy', 2);
      setHelm(c, order); steer(c, 'enemy', 'close');
      run(c, 10);
      return c.helm!.gap;
    };
    expect(gap('maintain', 2)).toBe(START_GAP);
    expect(gap('maintain', 3)).toBe(START_GAP);
    expect(gap('maintain', 1)).toBeCloseTo(START_GAP - FULL_SPEED / 3 * 10, 6);
    expect(gap('evade', 3)).toBeCloseTo(START_GAP - FULL_SPEED * 2 / 3 * 10, 6);
    expect(gap('disengage', 3)).toBeCloseTo(START_GAP + FULL_SPEED / 3 * 10, 6);
  });
  it('gets a sound ship at full power clear in 45 to 60 seconds', () => {
    const c = calm(fight(hull));
    sails(c, 'player', 3); who(c, 'enemy-0').health = 0;
    setHelm(c, 'disengage');
    until(c, () => !!c.result, 60);
    expect(c.elapsed).toBeGreaterThan(45);
    expect(c.result).toBe('escaped');
  });
  it('plays on the same from a checkpoint in the middle of a manoeuvre', () => {
    for (const order of HELM_ORDERS) for (const seconds of [2.3, 14.7, 31.1]) {
      const c = fight(hull);
      setHelm(c, order); queueBoard(c, 'nell', planOf(c.enemy).helm!);
      run(c, seconds);
      const raw = snapshotBattle(c)!, loaded = restoreBattle(raw);
      if (loaded.status !== 'ok') throw new Error(loaded.status === 'invalid' ? loaded.reason : loaded.status);
      expect(JSON.parse(snapshotBattle(loaded.combat)!)).toEqual(JSON.parse(raw));
      loaded.combat.paused = false; c.effects = [];
      run(c, 25); run(loaded.combat, 25);
      expect(JSON.parse(state(loaded.combat))).toEqual(JSON.parse(state(c)));
    }
  });
  it('sails the same course wherever the captain looks', () => {
    const camera = new Camera([fleet.find(v => v.id === hull)!, fleet[2]], START_GAP);
    camera.resize(844, 284);
    const sail = (look: boolean) => {
      const c = fight(hull);
      for (let i = 0; i < 600 && !c.result; i++) {
        if (i === 50) setHelm(c, 'close');
        if (i === 300) setHelm(c, 'disengage');
        if (look) { helmStatus(c, 'player'); helmStatus(c, 'enemy'); disengageWarning(c); camera.setGap(c.helm!.gap); camera.pan(i % 40 - 20, 2); camera.step(i % 3 ? 1 : -1, false); }
        step(c, .1);
      }
      return state(c);
    };
    expect(sail(true)).toBe(sail(false));
  });
});

describe('who is at the wheel', () => {
  it('drifts with nobody steering, with someone on the way and with the helm captured', () => {
    const c = calm(fight()), { helm, rail } = planOf(c.player), kit = who(c, 'kit');
    sails(c, 'player', 3);
    moveCrewById(c, 'kit', 'player', rail);
    run(c, 6);
    expect(setHelm(c, 'close')).toEqual({ ok: false, reason: 'Send a pirate to the helm' });
    expect(kinds(c)).toEqual(['unstaffed']);
    moveCrewById(c, 'kit', 'player', helm!);
    step(c, .1);
    expect(helmStatus(c, 'player')).toMatchObject({ operator: null, onTheWay: { pirate: kit }, trend: 'holding' });
    expect(setHelm(c, 'close')).toEqual({ ok: false, reason: 'Kit is on the way to the helm' });
    steer(c, 'enemy', 'disengage');
    run(c, 1);
    // Adrift: an order to hold range cannot answer the enemy.
    expect(c.helm!.gap).toBeGreaterThan(START_GAP);
    until(c, () => !!helmStatus(c, 'player')!.operator);
    expect(setHelm(c, 'close')).toEqual({ ok: true });
    expect(helmStatus(c, 'player')).toMatchObject({ operator: kit, onTheWay: null, trend: 'closing', problems: [] });
    // A raider fights for the wheel, then holds it.
    const raider = who(c, 'enemy-1');
    Object.assign(raider, { shipId: 'player', room: helm, destination: helm });
    step(c, .1);
    expect(kinds(c)).toEqual(['fighting']);
    expect(setHelm(c, 'close').ok).toBe(false);
    kit.health = 0;
    run(c, BOARDING.capture + .2);
    expect(kinds(c)).toEqual(['captured']);
    expect(helmStatus(c, 'player')!.text).toBe('The helm is captured.');
    const gap = c.helm!.gap;
    steer(c, 'enemy', 'maintain'); run(c, 2);
    expect(c.helm!.gap).toBe(gap);
  });
  it('keeps the order for whoever was given it and resets it for anyone else', () => {
    const c = calm(fight()), { helm } = planOf(c.player);
    sails(c, 'player', 3); setHelm(c, 'close');
    run(c, 1);
    // A fire at the wheel comes first; Kit steers again once it is out.
    c.player.rooms[helm!].fire = .2;
    const before = c.helm!.gap;
    step(c, .1);
    expect(kinds(c)).toEqual(['busy']);
    expect(c.helm!.gap).toBe(before);
    until(c, () => c.helm!.steering.player);
    expect(c.helm!.orders.player).toBe('close');
    expect(c.events.join(' ')).toContain('Kit is back at the wheel: closing in.');
    moveCrewById(c, 'kit', 'player', planOf(c.player).rail);
    moveCrewById(c, 'rook', 'player', helm!);
    until(c, () => helmStatus(c, 'player')!.operator?.id === 'rook');
    expect(c.helm!.orders.player).toBe('maintain');
    expect(c.events.join(' ')).toContain('Rook takes the wheel: holding range.');
  });
  it('takes an order in the same paused moment somebody new arrives', () => {
    const c = calm(fight());
    sails(c, 'player', 3); setHelm(c, 'close'); run(c, 1);
    Object.assign(who(c, 'kit'), { health: 0 });
    Object.assign(who(c, 'rook'), { room: 0, destination: 0 });
    c.paused = true;
    expect(setHelm(c, 'disengage').ok).toBe(true);
    expect(helmStatus(c, 'player')).toMatchObject({ order: 'disengage', trend: 'opening' });
    c.paused = false; step(c, .1);
    expect(c.helm!.orders.player).toBe('disengage');
  });
  it('never shows or uses an old order under a new hand while paused', () => {
    const c = calm(fight()), { helm, rail } = planOf(c.player), read = () => { const s = helmStatus(c, 'player')!; return [s.operator?.id, s.order, s.trend, s.text]; };
    const relieve = (order: HelmOrder) => {
      Object.assign(who(c, 'kit'), { room: helm, destination: helm, travel: 0 }); Object.assign(who(c, 'rook'), { room: rail, destination: rail, travel: 0 });
      delete who(c, 'kit').route; step(c, .1);
      expect(setHelm(c, order).ok).toBe(true);
      Object.assign(who(c, 'rook'), { room: helm, destination: helm });
      moveCrewById(c, 'kit', 'player', rail);
      expect(helmStatus(c, 'player')!.operator?.id).toBe('rook');
    };
    sails(c, 'player', 3); sails(c, 'enemy', 0);
    relieve('disengage');
    const paused = read();
    expect(paused).toEqual(['rook', 'maintain', 'holding', 'Rook is holding range.']);
    step(c, .1);
    expect(read()).toEqual(paused);
    relieve('evade');
    const dodge = systemOutput(c, c.player, 'sails').amount;
    expect(dodge).toBeCloseTo(.15);
    step(c, .1);
    expect(systemOutput(c, c.player, 'sails').amount).toBe(dodge);
    // Nor does it carry the ship away on the last tick.
    relieve('disengage'); c.helm!.gap = ESCAPE_GAP; step(c, .1);
    expect(c.result).toBe(null);
  });
  it('halves the dodge while adrift and doubles it under evade, everywhere it is read', () => {
    const c = calm(fight()), dodge = () => systemOutput(c, c.player, 'sails').amount;
    sails(c, 'player', 2);
    expect(dodge()).toBeCloseTo(.1);
    setHelm(c, 'evade');
    expect(dodge()).toBeCloseTo(.2);
    for (const id of planOf(c.player).stations.sails) c.player.rooms[id].health = 0;
    expect(dodge()).toBe(0);
    who(c, 'kit').health = 0;
    expect(dodge()).toBe(0);
    expect(systemOutput(c, c.player, 'sails').problems.map(p => p.kind)).toContain('unmanned');
  });
});

describe('what drives her', () => {
  it('gets nothing from the wheel without sails that work and have power', () => {
    const c = calm(fight()), { stations } = planOf(c.player);
    sails(c, 'player', 0); setHelm(c, 'close');
    expect(thrustOf(c, 'player')).toBe(0);
    expect(kinds(c)).toEqual(['no-power']);
    sails(c, 'player', 3);
    c.player.rooms[stations.sails[0]].health = 50;
    c.boarding.capture.player[stations.sails[1]].captured = true;
    expect(sailCondition(c, 'player')).toBeCloseTo(.25);
    for (const id of stations.sails) c.player.rooms[id].health = 0;
    expect(thrustOf(c, 'player')).toBe(0);
    expect(kinds(c)).toEqual(['sails-wrecked']);
    for (const p of c.player.crew) if (p.id !== 'kit') p.health = 0;
    const { gap } = c.helm!;
    run(c, 3);
    expect(c.helm).toMatchObject({ gap, trend: 0 });
  });
  it('tells sails that need retaking from sails that need mending', () => {
    const c = calm(fight('galleon')), { stations, rows } = planOf(c.player), [first, ...rest] = stations.sails.filter(id => rows[0].includes(id));
    sails(c, 'player', 3);
    for (const id of stations.sails) c.boarding.capture.player[id].captured = true;
    expect(helmStatus(c, 'player')!.problems).toEqual([{ kind: 'sails-captured', text: 'The sails are captured' }]);
    // One wrecked and the rest taken: retaking them still brings some canvas back.
    c.player.rooms[first].health = 0;
    expect(kinds(c)).toEqual(['sails-captured']);
    for (const id of rest) c.player.rooms[id].health = 0;
    expect(kinds(c)).toEqual(['sails-wrecked']);
  });
  it('says when the enemy matches us and when they are faster', () => {
    const c = calm(fight());
    sails(c, 'player', 2); sails(c, 'enemy', 2);
    setHelm(c, 'disengage');
    expect(helmStatus(c, 'player')).toMatchObject({ trend: 'holding', problems: [{ kind: 'matched' }] });
    c.enemy.power.sails = 3; steer(c, 'enemy', 'close');
    expect(helmStatus(c, 'player')).toMatchObject({ trend: 'closing', problems: [{ kind: 'matched', text: 'The enemy is faster' }] });
    expect(kinds(c, 'enemy')).toEqual([]);
  });
  it('stops rail to rail', () => {
    const c = calm(fight());
    sails(c, 'player', 3); setHelm(c, 'close'); run(c, 40);
    expect(c.helm).toMatchObject({ gap: MIN_GAP, trend: 0 });
    expect(helmStatus(c, 'player')).toMatchObject({ trend: 'holding', problems: [] });
  });
});

describe('shots across the gap', () => {
  it('take longer the wider it is, settled as they leave the gun', () => {
    const c = fight();
    c.boarding.aiEnabled = false; c.enemy.power.cannons = 0;
    c.helm!.gap = 1500;
    until(c, () => c.shots!.length > 0);
    const [shot] = c.shots!;
    expect(shot.flight).toBeCloseTo(.7 + 1500 / 4500);
    c.helm!.gap = 200;
    step(c, .1);
    expect(shot.flight).toBeCloseTo(.7 + 1500 / 4500);
    expect(flightTime(c)).toBeCloseTo(.7 + 200 / 4500);
  });
  it('are counted down from the same gap before and after they are fired', () => {
    const c = fight('brigantine');
    c.boarding.aiEnabled = false; c.helm!.gap = 2400;
    until(c, () => c.enemy.guns!.some(g => g.aim !== null));
    const near = () => incomingShots(c)[0].seconds;
    const wide = near(); c.helm!.gap = 600;
    expect(wide - near()).toBeCloseTo(1800 / 4500);
  });
});

describe('lines and range', () => {
  /** Nell's hook, stopped in the phase asked for. */
  const hooked = (phase: 'attachment' | 'crossing') => {
    const c = calm(fight());
    sails(c, 'player', 3); sails(c, 'enemy', 0);
    queueBoard(c, 'nell', planOf(c.enemy).sickBay);
    until(c, () => who(c, 'nell').transit?.phase === phase);
    step(c, .1);
    return c;
  };
  it('holds the ships together until the line is cut', () => {
    const c = hooked('attachment');
    setHelm(c, 'disengage');
    const { gap } = c.helm!;
    run(c, .5);
    expect(c.helm!.gap).toBe(gap);
    expect(helmStatus(c, 'player')).toMatchObject({ trend: 'holding', canCut: true, problems: [{ kind: 'line' }] });
    expect(cutLine(c, 'player')).toEqual({ ok: true });
    // Our own cut calls her off, so no hook goes back over while we pull away.
    expect(who(c, 'nell')).toMatchObject({ transit: null, destination: postOf(who(c, 'nell')) });
    expect(c.boarding.hooks.player).toEqual({ active: null, queue: [], cooldown: BOARDING.cooldown, lost: 'cut' });
    step(c, .1);
    expect(c.helm!.gap).toBeGreaterThan(gap);
    expect(cutLine(c, 'player')).toEqual({ ok: false, reason: 'No line to cut' });
    sails(c, 'enemy', 3); steer(c, 'enemy', 'maintain'); run(c, BOARDING.cooldown + 8);
    expect(inBoardingRange(c)).toBe(true);
    expect(who(c, 'nell')).toMatchObject({ shipId: 'player', room: postOf(who(c, 'nell')), transit: null });
    // Closing on a line is allowed.
    const d = hooked('attachment'); setHelm(d, 'close'); run(d, .5);
    expect(d.helm!.trend).toBeLessThan(0);
  });
  it('leaves a boarder waiting at the rail when the enemy cuts the hook', () => {
    const c = hooked('attachment');
    expect(cutLine(c, 'enemy').ok).toBe(true);
    expect(who(c, 'nell').transit).toMatchObject({ phase: 'queued' });
    expect(c.boarding.hooks.player).toEqual({ active: null, queue: ['nell'], cooldown: BOARDING.cooldown, lost: 'cut' });
    until(c, () => who(c, 'nell').shipId === 'enemy', 20);
  });
  it('brings people home before a boarder who is only waiting for range', () => {
    const c = calm(fight()), nell = who(c, 'nell'), vesper = who(c, 'vesper');
    for (const p of c.enemy.crew) if (p.id !== 'enemy-0') p.health = 0;
    queueBoard(c, 'nell', planOf(c.enemy).sickBay);
    until(c, () => nell.shipId === 'enemy' && !nell.transit && !nell.travel);
    c.helm!.gap = 900; run(c, BOARDING.cooldown);
    expect(queueBoard(c, 'vesper', planOf(c.enemy).sickBay).ok).toBe(true);
    until(c, () => vesper.transit?.phase === 'staging' && !vesper.travel);
    queueRetreat(c, 'nell');
    run(c, 15);
    expect(c.boarding.hooks.player.queue).toEqual(['vesper', 'nell']);
    const raw = snapshotBattle(c)!, loaded = restoreBattle(raw);
    expect(loaded.status === 'ok' && JSON.parse(snapshotBattle(loaded.combat)!)).toEqual(JSON.parse(raw));
    c.helm!.gap = BOARD_RANGE - 10;
    until(c, () => nell.shipId === 'player', BOARDING.cross + .5);
    expect(vesper.shipId).toBe('player');
    // Her turn comes next.
    until(c, () => vesper.shipId === 'enemy', 10);
  });
  it('needs somebody at the wheel to cut, and spares our own people coming home', () => {
    const c = hooked('crossing'), nell = who(c, 'nell');
    who(c, 'kit').health = 0;
    expect(cutLine(c, 'player').ok).toBe(false);
    who(c, 'kit').health = 100;
    for (const p of c.enemy.crew) if (p.id !== 'enemy-0') p.health = 0;
    until(c, () => nell.shipId === 'enemy');
    queueRetreat(c, 'nell');
    until(c, () => nell.transit?.phase === 'crossing');
    expect(cutLine(c, 'player')).toEqual({ ok: false, reason: 'Nell is coming home on that line' });
    expect(helmStatus(c, 'player')!.canCut).toBe(false);
  });
  it('turns a boarder back to the rail she left when it is cut under her', () => {
    const c = hooked('crossing'), nell = who(c, 'nell');
    run(c, 1);
    const crossed = BOARDING.cross - nell.transit!.remaining;
    expect(steer(c, 'enemy', 'disengage').ok && cutLine(c, 'enemy').ok).toBe(true);
    expect(nell.transit).toMatchObject({ originShip: 'enemy', destinationShip: 'player', phase: 'crossing', turned: true, retreat: true });
    expect(nell.transit!.remaining).toBeCloseTo(crossed);
    expect(lines(c)).toEqual([]);
    const raw = snapshotBattle(c)!, loaded = restoreBattle(raw);
    expect(loaded.status === 'ok' && JSON.parse(snapshotBattle(loaded.combat)!)).toEqual(JSON.parse(raw));
    until(c, () => !nell.transit);
    expect(nell).toMatchObject({ shipId: 'player', room: planOf(c.player).rail });
    expect(c.boarding.hooks.player.active).toBe(null);
    expect(c.boarding.hooks.player.cooldown).toBeGreaterThan(0);
  });
  it('lets go when the gap outgrows the hook, and goes again once it is back in range', () => {
    const c = hooked('attachment'), nell = who(c, 'nell');
    c.helm!.gap = BOARD_RANGE + 50;
    run(c, 3);
    expect(nell).toMatchObject({ shipId: 'player', room: planOf(c.player).rail, travel: 0 });
    expect(['queued', 'staging']).toContain(nell.transit!.phase);
    c.helm!.gap = BOARD_RANGE;
    until(c, () => nell.shipId === 'enemy', 10);
    expect(cuesSince(c, 0).filter(q => q.kind === 'land').length).toBe(1);
  });
  it('turns back a crossing the ships have sailed away from', () => {
    const c = hooked('crossing');
    run(c, 1);
    c.helm!.gap = BOARD_RANGE + 1;
    step(c, .1);
    expect(who(c, 'nell').transit).toMatchObject({ turned: true, destinationShip: 'player' });
  });
  it('keeps a retreating pirate at the enemy rail until the ships are close enough', () => {
    const c = calm(fight()), nell = who(c, 'nell'), rail = planOf(c.enemy).rail;
    for (const p of c.enemy.crew) if (p.id !== 'enemy-0') p.health = 0;
    queueBoard(c, 'nell', planOf(c.enemy).sickBay);
    until(c, () => nell.shipId === 'enemy' && !nell.transit && !nell.travel);
    c.helm!.gap = 900;
    expect(queueRetreat(c, 'nell').ok).toBe(true);
    run(c, 15);
    expect(nell).toMatchObject({ shipId: 'enemy', room: rail, travel: 0, transit: { retreat: true } });
    c.helm!.gap = BOARD_RANGE;
    until(c, () => nell.transit?.phase === 'crossing');
    // The enemy cuts her line: back to their rail, and still on her way home.
    run(c, 1);
    steer(c, 'enemy', 'maintain'); expect(cutLine(c, 'enemy').ok).toBe(true);
    until(c, () => nell.shipId === 'enemy' && nell.transit?.phase !== 'crossing');
    expect(nell).toMatchObject({ room: rail, transit: { retreat: true } });
    until(c, () => nell.shipId === 'player');
    expect(c.boarding.hooks.player.queue).toEqual([]);
  });
});

describe('getting away', () => {
  const away = (c: Combat) => { sails(c, 'player', 3); sails(c, 'enemy', 0); setHelm(c, 'disengage'); };
  it('ends the battle with nobody lost while everyone is aboard', () => {
    const c = calm(fight()); away(c);
    expect(disengageWarning(c)).toBe(null);
    until(c, () => !!c.result);
    expect(c).toMatchObject({ result: 'escaped', paused: true, helm: { gap: ESCAPE_GAP, escaped: 'player', leftBehind: [] } });
    expect(c.boarding.finalized).toBe(false);
    expect(cuesSince(c, 0).map(q => q.kind)).toContain('escaped');
    expect(cuesSince(c, 0).map(q => q.kind)).not.toContain('victory');
    expect(snapshotBattle(c)).toBe(null);
    const frozen = state(c);
    c.paused = false; run(c, 1); c.paused = true;
    expect(state(c)).toBe(frozen);
    expect(setHelm(c, 'close').ok).toBe(false);
    expect(helmStatus(c, 'player')).toMatchObject({ operator: null, text: 'We got away. No plunder.' });
  });
  it('warns about anyone aboard the enemy, then names who was left', () => {
    const c = calm(fight());
    for (const p of c.enemy.crew) if (p.id !== 'enemy-0') p.health = 0;
    queueBoard(c, 'nell', planOf(c.enemy).sickBay);
    until(c, () => who(c, 'nell').shipId === 'enemy');
    away(c);
    expect(disengageWarning(c)).toMatchObject({ away: [{ id: 'nell', ship: 'enemy' }], text: 'Nell is aboard the enemy ship. If either ship gets away, they are left behind.' });
    until(c, () => !inBoardingRange(c));
    expect(disengageWarning(c)!.text).toContain('cannot cross');
    until(c, () => !!c.result);
    expect(c.helm!.leftBehind).toEqual([{ id: 'nell', name: 'Nell', faction: 'player', ship: 'enemy' }]);
    expect(who(c, 'nell').shipId).toBe('enemy');
    expect(c.events.at(-1)).toBe('We got away. No plunder. Left behind: Nell.');
  });
  it('needs the order and a hand on the wheel at the end', () => {
    const c = calm(fight()); away(c);
    c.helm!.gap = ESCAPE_GAP - 1; who(c, 'kit').health = 0;
    run(c, 5);
    expect(c.result).toBe(null);
    c.helm!.gap = ESCAPE_GAP;
    run(c, 1);
    expect(c.result).toBe(null);
    steer(c, 'enemy', 'disengage'); step(c, .1);
    expect(c).toMatchObject({ result: 'escaped', helm: { escaped: 'enemy' } });
  });
  it('goes to the faster ship when both are running, and to us on a tie', () => {
    const escaped = (ours: number, theirs: number) => {
      const c = calm(fight());
      sails(c, 'player', ours); sails(c, 'enemy', theirs);
      setHelm(c, 'disengage'); steer(c, 'enemy', 'disengage');
      until(c, () => !!c.result);
      return [c.helm!.escaped, c.events.at(-1)];
    };
    expect(escaped(0, 3)).toEqual(['enemy', 'The enemy got away. No plunder.']);
    expect(escaped(1, 3)[0]).toBe('enemy');
    expect(escaped(3, 1)[0]).toBe('player');
    expect(escaped(2, 2)).toEqual(['player', 'We got away. No plunder.']);
  });
  it('is no way out of sinking on the same tick', () => {
    const c = calm(fight()); away(c);
    c.helm!.gap = ESCAPE_GAP; c.player.hull = 0;
    step(c, .1);
    expect(c.result).toBe('lose');
  });
});

describe('the Black Fin at her own helm', () => {
  it('runs below 30% hull, calling her people home and cutting our lines', () => {
    const c = fight();
    c.player.power.cannons = 0; c.enemy.power = { cannons: 0, ward: 0, sails: 3, pumps: 0 }; c.enemy.hull = c.enemy.maxHull * .29;
    queueBoard(c, 'nell', planOf(c.enemy).helm!);
    until(c, () => !!c.result, 200);
    expect(c.helm!.escaped).toBe('enemy');
    expect(c.boarding.hooks.player.cooldown + c.elapsed).toBeGreaterThan(BOARDING.cooldown);
    expect(c.enemy.crew.every(p => p.shipId === 'enemy')).toBe(true);
    expect(c.events.at(-1)).toContain('The enemy got away. No plunder.');
  });
  it.each(HULL_IDS)('lets a recalled boarder leave her while she runs (%s)', hull => {
    const c = fight(hull), nell = who(c, 'nell');
    c.player.power.cannons = 0; c.enemy.power.cannons = 0; sails(c, 'player', 3);
    // Nell is kept on her feet: this is about the line, not the fight at the rail.
    const hold = (done: () => boolean, seconds: number) => until(c, () => { nell.health = 100; return done(); }, seconds);
    queueBoard(c, 'nell', planOf(c.enemy).rail);
    hold(() => nell.shipId === 'enemy', 20);
    c.enemy.hull = c.enemy.maxHull * .29; setHelm(c, 'close');
    hold(() => c.helm!.orders.enemy === 'disengage', 10);
    queueRetreat(c, 'nell');
    hold(() => nell.shipId === 'player', BOARDING.cross + 2);
    expect(c.events.join(' ')).not.toContain('Nell loses the line');
    // Anyone still coming over is cut off.
    until(c, () => c.boarding.hooks.player.cooldown === 0, 20);
    expect(inBoardingRange(c) && queueBoard(c, 'nell', planOf(c.enemy).rail).ok).toBe(true);
    until(c, () => /Nell loses the line|Nell's hook lets go/.test(c.events.join(' ')), 20);
    expect(nell.shipId).toBe('player');
  });
  it('comes back into boarding range when she has someone to send', () => {
    const c = fight();
    c.player.power.cannons = 0; sails(c, 'player', 0); c.helm!.gap = 1000; c.enemy.power.sails = 3;
    run(c, 3);
    expect(c.helm!.orders.enemy).toBe('close');
    until(c, () => c.enemy.crew.some(p => p.shipId === 'player'));
    expect(c.helm!.gap).toBeLessThanOrEqual(BOARD_RANGE);
  });
  it('puts someone else at the wheel when her helmsman falls', () => {
    const c = fight(), { helm } = planOf(c.enemy);
    c.player.power.cannons = 0;
    who(c, 'enemy-0').health = 0;
    step(c, .1);
    expect(kinds(c, 'enemy')).toContain('unstaffed');
    until(c, () => !!helmStatus(c, 'enemy')!.operator, 20);
    const relief = helmStatus(c, 'enemy')!.operator!;
    expect(relief.room).toBe(helm);
    run(c, 10);
    expect(helmStatus(c, 'enemy')!.operator).toBe(relief);
  });
  it('makes the same choices from the same seed', () => {
    const a = fight('frigate'), b = fight('frigate');
    run(a, 60); run(b, 60);
    expect(state(a)).toBe(state(b));
  });
});

describe('checkpoints and the voyage', () => {
  const saved = () => { const c = fight('galleon'); setHelm(c, 'close'); run(c, 6); return JSON.parse(snapshotBattle(c)!); };
  it.each<[string, (v: any) => void]>([
    ['no helm', v => { delete v.helm; }], ['a version too old', v => { v.version = 1; }],
    ['a gap beyond escape', v => { v.helm.gap = 4000; }], ['a gap inside the hull', v => { v.helm.gap = 0; }], ['an impossible speed', v => { v.helm.trend = 1e4; }],
    ['an unknown order', v => { v.helm.orders.player = 'ram'; }], ['a stranger at the wheel', v => { v.helm.wheel.player = 'enemy-0'; }],
    ['an order given to nobody', v => { v.helm.wheel.player = null; }], ['a battle already over', v => { v.helm.escaped = 'player'; }],
    ['somebody already lost', v => { v.helm.leftBehind = [{ id: 'nell' }]; }],
    ['a line across open water', v => { v.helm.gap = 900; hook(v, { phase: 'attachment' }); }],
    ['a crossing from the wrong ship', v => { hook(v, { phase: 'crossing', originShip: 'enemy', destinationShip: 'player', retreat: true }); }],
  ])('refuses %s', (_, spoil) => {
    const v = saved();
    expect(restoreBattle(JSON.stringify(v)).status).toBe('ok');
    spoil(v);
    expect(restoreBattle(JSON.stringify(v)).status).toBe('invalid');
  });
  const hook = (v: any, transit: object) => {
    v.player.crew[2].transit = { originShip: 'player', originRoom: 6, destinationShip: 'enemy', destinationRoom: 0, phase: 'crossing', remaining: 1, retreat: false, ...transit };
    const { id } = v.player.crew[2], waits = v.player.crew[2].transit.phase !== 'crossing';
    v.boarding.hooks.player = { active: null, queue: waits ? [id] : [], cooldown: 0, line: { by: id, age: 1, next: 0 } };
  };
  it('keeps its own key', () => { expect(BATTLE_KEY).toBe('skeleton-crew.fleet-battle'); });
  it('gives the voyage no helm, no gap and no way to escape', () => {
    const c = createCombat(makeShip(), false, seeded(9)); c.paused = false;
    expect(c.helm).toBeUndefined();
    expect(helmStatus(c, 'player')).toBe(null);
    expect([setHelm(c, 'disengage').ok, cutLine(c, 'player').ok, inBoardingRange(c)]).toEqual([false, false, true]);
    expect(systemOutput(c, c.player, 'sails').amount).toBe(.05);
    queueBoard(c, 'rook', 1);
    for (let i = 0; i < 3000 && !c.result; i++) step(c, .1);
    expect(c.result).not.toBe('escaped');
    expect(JSON.stringify(c)).not.toMatch(/helm|turned|gap/i);
    expect(createHelm().gap).toBe(START_GAP);
  });
});
