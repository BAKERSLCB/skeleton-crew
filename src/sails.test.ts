import { describe, expect, it } from 'vitest';
import { stationsOf } from './rival-crew';
import { LOADS, setAmmo } from './ammo';
import { restoreBattle, snapshotBattle } from './battle-save';
import { moveCrewById, type ShipId } from './boarding';
import { CANVAS } from './canvas';
import { impact, step, systemOutput, type Combat } from './combat';
import { cuesSince } from './cues';
import { taskOf } from './duty';
import { enemyJobs } from './enemy-crew';
import { createFleetCombat, makeBlackFin, makeFleetShip, type FleetOptions } from './fleet-battle';
import { aimGun } from './gunnery';
import { FULL_SPEED, helmStatus, setHelm, START_GAP, steer, thrustOf } from './helm';
import { HULL_IDS, planOf, type HullId } from './plans';
import { systemReadout } from './readouts';
import { canvasState, mastsOf, sailCondition, sailReport, sailTargets } from './sails';

const SIDES = ['player', 'enemy'] as const;
const fight = (hull: HullId = 'brigantine', options: FleetOptions = {}) => { const c = createFleetCombat(makeFleetShip(hull), options); c.paused = false; return c; };
/** Nobody shoots and the enemy keeps to the orders given here. */
const calm = (c: Combat) => { c.boarding.aiEnabled = false; c.enemy.power.cannons = c.player.power.cannons = 0; steer(c, 'enemy', 'maintain'); return c; };
const run = (c: Combat, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) step(c, .1); };
const until = (c: Combat, done: () => boolean, seconds = 120) => { for (let i = 0; i < seconds * 10 && !done(); i++) step(c, .1); expect(done()).toBe(true); };
const who = (c: Combat, id: string) => [...c.player.crew, ...c.enemy.crew].find(p => p.id === id)!;
const rigging = (c: Combat, side: ShipId) => sailTargets(c, side).map(s => s.space);
const winch = (c: Combat, side: ShipId) => sailReport(c, side)!.winch?.space;
const set = (c: Combat, side: ShipId, health: number) => { for (const id of rigging(c, side)) c[side].rooms[id].health = health; };
/** Everyone but the helmsman stands down, so nothing is mended behind the test's back. */
const alone = (c: Combat) => { for (const p of [...c.player.crew, ...c.enemy.crew]) if (p.id !== 'kit' && p.id !== 'enemy-0') p.health = 0; return c; };

describe.each(HULL_IDS)('canvas on the %s (#74)', hull => {
  it('counts each rigging bay by the masts it works, on either ship', () => {
    const c = calm(fight(hull, { enemy: hull }));
    for (const side of SIDES) {
      expect(sailCondition(c, side)).toBe(1);
      const all = sailTargets(c, side);
      expect(all.reduce((sum, s) => sum + s.share, 0)).toBeCloseTo(1);
      for (const s of all) {
        expect([s.masts, s.state, s.condition]).toEqual([mastsOf(hull).get(s.space), 'sound', 1]);
        c[side].rooms[s.space].health = 0;
        expect(canvasState(c, side, s.space)).toBe('lost');
        expect(sailCondition(c, side)).toBeCloseTo(1 - s.share);
        c[side].rooms[s.space].health = 100;
      }
    }
  });
  it('turns each state of the canvas into its own speed and dodge from one opening', () => {
    const sail = (health: number, side: ShipId) => {
      const c = alone(calm(fight(hull, { enemy: hull })));
      for (const s of SIDES) c[s].power = { cannons: 0, ward: 0, sails: s === side ? 3 : 0, pumps: 0 };
      set(c, side, health); steer(c, side, 'disengage'); run(c, 10);
      return [c.helm!.gap - START_GAP, systemOutput(c, c[side], 'sails').amount];
    };
    for (const side of SIDES) {
      const [whole, patched, torn, tatters, gone] = [100, CANVAS.patch, 45, CANVAS.lost, CANVAS.lost - 1].map(health => sail(health, side));
      expect(whole).toEqual([expect.closeTo(FULL_SPEED * 10), expect.closeTo(.15)]);
      expect(patched).toEqual([expect.closeTo(FULL_SPEED * 7), expect.closeTo(.105)]);
      expect(torn).toEqual([expect.closeTo(FULL_SPEED * 4.5), expect.closeTo(.0675)]);
      expect(tatters[0]).toBeCloseTo(FULL_SPEED * 2);
      expect(gone).toEqual([0, 0]);
    }
  });
  it('leaves about half the pull when only the winch is wrecked, flooded or taken', () => {
    const c = calm(fight(hull)), id = winch(c, 'player');
    if (id === undefined) { expect(hull).toBe('sloop'); return; }
    c.player.rooms[id].health = 0;
    expect(sailCondition(c, 'player')).toBe(CANVAS.byHand);
    expect(systemReadout(c, 'sails').cause!.word).toBe('DAMAGED');
    c.player.rooms[id].health = 100; c.player.rooms[id].water = 1;
    expect(sailCondition(c, 'player')).toBeGreaterThan(CANVAS.byHand);
    expect(systemReadout(c, 'sails').cause!.word).toBe('FLOODED');
    c.player.rooms[id].water = 0; c.boarding.capture.player[id].captured = true;
    expect(sailCondition(c, 'player')).toBe(CANVAS.byHand);
    expect(systemReadout(c, 'sails').cause!.word).toBe('CAPTURED');
    expect(sailReport(c, 'player')!.text).toBe('Our sails pull at 50%. The winch below is held by boarders: 50% of the pull is lost.');
    expect(thrustOf(c, 'player')).toBeGreaterThan(0);
  });
});

describe('a hit on the canvas', () => {
  /** One gun, one ball, no ward and nobody dodging. */
  const shoot = (ammo: 'round' | 'chain', room: (c: Combat) => number) => {
    const c = calm(fight('sloop', { enemy: 'brigantine', chain: true })), at = room(c);
    c.enemy.power.sails = c.enemy.power.ward = c.enemy.ward = 0; alone(c); who(c, 'rook').health = 100;
    c.player.power.cannons = 2; expect(setAmmo(c, 'player', ammo).ok).toBe(true); aimGun(c, 4, at);
    until(c, () => cuesSince(c, 0).some(q => q.kind === 'impact')); 
    c.enemy.rooms[at].fire = 0;
    return { c, at, hull: c.enemy.maxHull - c.enemy.hull, room: 100 - c.enemy.rooms[at].health, others: c.enemy.rooms.filter((r, i) => i !== at && r.health < 100).length };
  };
  it('is counted once: one room, one health number', () => {
    const { c, at, hull, room, others } = shoot('round', c => rigging(c, 'enemy')[0]), [target] = sailTargets(c, 'enemy');
    expect([hull, room, others]).toEqual([10, 20, 0]);
    expect(target).toMatchObject({ space: at, condition: .8, state: 'sound' });
    expect(sailCondition(c, 'enemy')).toBeCloseTo(.8);
  });
  it('tears at once under chain shot, which does less to everything else', () => {
    const mast = (c: Combat) => rigging(c, 'enemy')[0], ward = (c: Combat) => planOf(c.enemy).stations.ward[0];
    const round = [shoot('round', mast), shoot('round', ward)], chain = [shoot('chain', mast), shoot('chain', ward)];
    expect(chain.map((shot, i) => [shot.hull / round[i].hull, shot.room / round[i].room])).toEqual([[LOADS.chain.hull, LOADS.chain.rigging], [LOADS.chain.hull, LOADS.chain.rooms]]);
    expect(sailTargets(chain[0].c, 'enemy')[0].state).toBe('torn');
    expect(chain[0].c.events.join(' ')).toContain('Enemy canvas is torn.');
  });
  it('loads chain only on a ship that owns it, and keeps a flying ball as it was', () => {
    const plain = fight('sloop');
    expect(setAmmo(plain, 'player', 'chain')).toEqual({ ok: false, reason: 'No chain shot aboard' });
    expect(setAmmo(plain, 'player', 'round').ok).toBe(true);
    expect('ammo' in plain.player).toBe(false);
    const c = fight('sloop', { chain: true }); c.boarding.aiEnabled = false; c.enemy.power.cannons = 0;
    c.target = rigging(c, 'enemy')[0]; setAmmo(c, 'player', 'chain');
    until(c, () => c.shots!.length > 0);
    const [shot] = c.shots!, before = { ...shot };
    setAmmo(c, 'player', 'round');
    expect(shot).toEqual({ ...before, chain: true });
    const loaded = restoreBattle(snapshotBattle(c));
    expect(loaded.status === 'ok' && [loaded.combat.shots, loaded.combat.player.ammo]).toEqual([c.shots, 'round']);
  });
  it('can be caught by the ward or dodged like any other', () => {
    const c = fight('brigantine'); c.enemy.ward = 12; c.enemy.power.sails = 0;
    impact(c, c.enemy, rigging(c, 'enemy')[0], 10, false, 2, true);
    expect(sailCondition(c, 'enemy')).toBe(1);
  });
});

describe('mending canvas', () => {
  it('sews torn canvas back to the limit, then stops and says so', () => {
    const c = calm(fight('frigate')), [bay] = rigging(c, 'player'), nell = who(c, 'nell');
    alone(c); nell.health = 100; c.player.rooms[bay].health = 0;
    expect(helmStatus(c, 'player')!.problems.map(p => p.kind)).toEqual(['sails-wrecked']);
    moveCrewById(c, 'nell', 'player', bay);
    const walk = nell.travel;
    run(c, walk - .2);
    expect(c.player.rooms[bay].health).toBe(0);
    let last = 0, seconds = 0;
    until(c, () => {
      const { health } = c.player.rooms[bay];
      expect(health - last).toBeLessThan(1);
      if (health > 0 && health < CANVAS.patch) { seconds += .1; expect([taskOf(c, nell), canvasState(c, 'player', bay) === 'patched', sailTargets(c, 'player')[0].mender]).toEqual(['repair', false, 'Nell']); }
      last = health;
      return health >= CANVAS.patch;
    });
    expect(seconds).toBeGreaterThan(10);
    run(c, 20);
    expect(c.player.rooms[bay].health).toBe(CANVAS.patch);
    expect([taskOf(c, nell), canvasState(c, 'player', bay), c.player.patched]).toEqual(['work', 'patched', [bay]]);
    expect(systemReadout(c, 'sails').cause).toEqual({ kind: 'patched', word: 'PATCHED' });
    expect(sailReport(c, 'player')!.text).toBe('Our sails pull at 70%. Rigging: patched to 70%, all it can take before harbour, 3 masts.');
    // Struck again, it is mended to the same limit. A new battle opens in harbour trim.
    c.player.rooms[bay].health = 60; run(c, 10);
    expect(c.player.rooms[bay].health).toBe(CANVAS.patch);
    expect(createFleetCombat(c.player).player).not.toHaveProperty('patched');
  });
  it('mends canvas that never tore all the way', () => {
    const c = calm(fight('frigate')), [bay] = rigging(c, 'player');
    c.player.rooms[bay].health = 75; moveCrewById(c, 'nell', 'player', bay); run(c, 25);
    expect([c.player.rooms[bay].health, canvasState(c, 'player', bay)]).toEqual([100, 'sound']);
  });
  it('keeps what was done when the work is broken off', () => {
    const c = alone(calm(fight('sloop'))), [bay] = rigging(c, 'player'), nell = who(c, 'nell');
    nell.health = 100; c.player.rooms[bay].health = 0; moveCrewById(c, 'nell', 'player', bay);
    until(c, () => c.player.rooms[bay].health > 30);
    moveCrewById(c, 'nell', 'player', planOf(c.player).rail); step(c, .1);
    const { health } = c.player.rooms[bay];
    run(c, 5);
    expect(c.player.rooms[bay].health).toBe(health);
    expect(canvasState(c, 'player', bay)).toBe('torn');
    moveCrewById(c, 'nell', 'player', bay); run(c, 30);
    expect([c.player.rooms[bay].health, taskOf(c, nell)]).toEqual([CANVAS.patch, 'work']);
  });
  it.each(HULL_IDS)('sends a raider to the rigging and back when it is done (%s)', hull => {
    const c = calm(fight('sloop', { enemy: hull, opening: 'guns', gap: 1300 })), [bay] = rigging(c, 'enemy');
    c.boarding.aiEnabled = true; c.boarding.hooks.enemy.cooldown = 1e6;
    c.enemy.rooms[bay].health = 5; run(c, 2.1);
    const [mender] = [...enemyJobs(c)].find(([, job]) => job.kind === 'repair' && job.room === bay)!;
    until(c, () => c.enemy.rooms[bay].health >= CANVAS.patch, 60);
    run(c, 15);
    expect(c.enemy.rooms[bay].health).toBe(CANVAS.patch);
    // Back where her plan wants them (#80), which on the Tempest is a gun.
    expect(mender.room).toBe(stationsOf(c).get(mender));
    expect([...enemyJobs(c).values()].every(job => job.kind === 'post')).toBe(true);
  });
});

describe('a chase', () => {
  it('ends when the canvas goes: the Black Fin has sails worth shooting', () => {
    for (const hull of HULL_IDS) expect(makeBlackFin(hull).power.sails).toBeGreaterThanOrEqual(2);
    const chase = (shoot: boolean) => {
      // Without oars she has nothing else to run with (#77).
      const c = fight('brigantine', { enemyOars: {} }); c.player.power.cannons = c.enemy.power.cannons = 0; c.enemy.hull = c.enemy.maxHull * .29;
      setHelm(c, 'maintain');
      for (let i = 0; i < 300 && !c.result; i++) { if (shoot) set(c, 'enemy', 0); step(c, .1); }
      return c.helm!.gap;
    };
    expect(chase(false)).toBeGreaterThan(START_GAP + 300);
    expect(chase(true)).toBeLessThanOrEqual(START_GAP);
  });
  it('tells the captain about either ship in the same words', () => {
    const c = alone(calm(fight('galleon', { enemy: 'galleon' }))), [, bow] = rigging(c, 'enemy');
    c.enemy.rooms[bow].health = 0; c.player.rooms[bow].health = 45;
    expect(sailReport(c, 'enemy')!.text).toBe('Enemy sails pull at 25%. Rigging 2: canvas gone, 3 masts.');
    expect(sailReport(c, 'player')!.text).toBe('Our sails pull at 59%. Rigging 2: torn, 45% left, 3 masts.');
    set(c, 'player', 0); for (const id of rigging(c, 'enemy')) { c.enemy.rooms[id].health = 100; c.boarding.capture.enemy[id].captured = true; }
    expect(sailReport(c, 'player')!.text).toMatch(/^Our sails are gone: no thrust and no dodging\./);
    expect(sailReport(c, 'enemy')!.text).toMatch(/^Enemy sails are in our hands: no thrust and no dodging\./);
  });
});

describe('checkpoints', () => {
  it('play on the same with canvas half mended', () => {
    const c = fight('frigate'), [bay] = rigging(c, 'player');
    c.player.rooms[bay].health = 10; c.enemy.rooms[rigging(c, 'enemy')[0]].health = 10; moveCrewById(c, 'nell', 'player', bay);
    until(c, () => c.player.rooms[bay].health >= CANVAS.patch);
    const raw = snapshotBattle(c)!, loaded = restoreBattle(raw);
    if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
    expect(JSON.parse(snapshotBattle(loaded.combat)!)).toEqual(JSON.parse(raw));
    expect(loaded.combat.player.patched).toEqual([bay]);
    loaded.combat.paused = false; run(c, 30); run(loaded.combat, 30);
    expect(JSON.parse(snapshotBattle(loaded.combat)!)).toEqual(JSON.parse(snapshotBattle(c)!));
  });
  it.each<[string, (v: any) => void]>([
    ['patches on a gun', v => { v.player.patched = [2]; }], ['patches as good as new', v => { v.player.patched = [1]; }],
    ['the same patch twice', v => { v.player.rooms[1].health = 50; v.player.patched = [1, 1]; }], ['an empty list of patches', v => { v.player.patched = []; }],
    ['grapeshot', v => { v.player.ammo = 'grape'; }],
  ])('refuse %s', (_, spoil) => {
    const c = calm(fight('galleon')); run(c, 3);
    const v = JSON.parse(snapshotBattle(c)!);
    expect(restoreBattle(JSON.stringify(v)).status).toBe('ok');
    spoil(v);
    expect(restoreBattle(JSON.stringify(v)).status).toBe('invalid');
  });
});
