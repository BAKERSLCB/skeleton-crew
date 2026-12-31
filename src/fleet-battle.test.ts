import { describe, expect, it } from 'vitest';
import { queueBoard, queueRetreat, moveCrewById } from './boarding';
import { BATTLE_KEY, restoreBattle, snapshotBattle } from './battle-save';
import { playerThreats, threatBadge, threatText } from './threats';
import { allocate, healingRate, incomingBroadside, seeded, stationWorker, step, systemOutput, type Combat } from './combat';
import { createCommandUI, makePost } from './commands';
import { cuesSince } from './cues';
import { operator, taskOf } from './duty';
import { createFleetCombat, makeFleetShip, rivalHull } from './fleet-battle';
import { aimGun, incomingShots, readGun } from './gunnery';
import { steer } from './helm';
import { Camera } from './horizon/camera';
import { fleet } from './horizon/fleet';
import { HULL_IDS, HULL_PLANS, planOf, spaceName, type HullId } from './plans';
import type { Opening } from './rival';
import { EXPANDED_SAVE_KEY, SAVE_KEY } from './save';

const fight = (hull: HullId, enemy?: HullId, count?: number, opening?: Opening) => { const c = createFleetCombat(makeFleetShip(hull, count), { enemy, opening }); c.paused = false; return c; };
const run = (c: Combat, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) step(c, .1); };
const calm = (c: Combat) => { c.boarding.aiEnabled = false; c.enemy.power.cannons = 0; steer(c, 'enemy', 'maintain'); return c; };
const who = (c: Combat, id: string) => [...c.player.crew, ...c.enemy.crew].find(p => p.id === id)!;
const state = (c: Combat) => JSON.stringify({ ...c, rng: c.rng.state!() });

/** One repeatable encounter that fits every hull: man the wheel, walk the longest route, fire, then board from the rail. */
function encounter(hull: HullId, between: () => void = () => {}, reached = new Set<string>()) {
  const c = fight(hull, undefined, undefined, 'board'), plan = planOf(c.player), far = plan.rows.at(-1)![0];
  for (let tick = 0; tick < 900 && !c.result; tick++) {
    if (tick === 5) moveCrewById(c, 'kit', 'player', plan.rail);
    if (tick === 200) moveCrewById(c, 'kit', 'player', far);
    if (tick === 400) moveCrewById(c, 'kit', 'player', plan.helm!);
    if (tick === 60) { c.target = planOf(c.enemy).helm!; aimGun(c, c.player.guns!.at(-1)!.space, planOf(c.enemy).rail); }
    if (tick === 100) queueBoard(c, 'nell', planOf(c.enemy).stations.cannons.at(-1)!);
    if (tick === 600) queueRetreat(c, 'nell');
    between();
    step(c, .1);
    const kit = who(c, 'kit'), nell = who(c, 'nell');
    if (kit.room === plan.rail) reached.add('rail');
    if (kit.room === far) reached.add('far end');
    if (nell.shipId === 'enemy') reached.add('aboard');
  }
  return c;
}

describe.each(HULL_IDS)('%s through the shared rules (#85)', hull => {
  it('opens with everyone at a legal post and nothing the hull lacks', () => {
    const c = createFleetCombat(makeFleetShip(hull)), plan = planOf(c.player);
    expect(c.player.crew.length).toBe(plan.vessel!.crew);
    expect(stationWorker(c, 'player', plan.helm!)?.id).toBe('kit');
    expect(stationWorker(c, 'player', plan.rail)?.id).toBe('nell');
    expect(stationWorker(c, 'player', plan.stations.cannons.find(id => plan.spaces[id].kind === 'cannons')!)?.id).toBe('rook');
    expect(Object.values(c.player.power).reduce((a, b) => a + b)).toBe(6);
    for (const system of ['cannons', 'ward', 'sails', 'pumps'] as const) if (!plan.stations[system].length) {
      expect(c.player.power[system]).toBe(0);
      expect(allocate(c.player, system, 1)).toBe(false);
      expect(systemOutput(c, c.player, system)).toMatchObject({ amount: 0, problems: [{ kind: 'absent' }] });
    }
  });
  it('gives the same outcome whether or not the captain looks around', () => {
    const camera = new Camera([fleet.find(v => v.id === hull)!, fleet.find(v => v.id === rivalHull(hull))!], 540);
    camera.resize(844, 284);
    let n = 0;
    const reached = new Set<string>(), still = encounter(hull, undefined, reached), moving = encounter(hull, () => { n++; if (n % 7 === 0) camera.focus(n % 2 ? 1 : 0, n % 3, false); else camera.pan(n % 40 - 20, 3); camera.step(n % 2 ? 1 : -1, false); });
    expect(state(moving)).toBe(state(still));
    const cues = cuesSince(still, 0).map(q => q.kind);
    expect(still.enemy.hull).toBeLessThan(still.enemy.maxHull);
    expect(reached).toEqual(new Set(['rail', 'far end', 'aboard']));
    expect(cues).toContain('cannon');
  });
  it('sends a boarder over the rail, down through the enemy decks and home again', () => {
    const c = calm(fight(hull)), rival = planOf(c.enemy), goal = rival.sickBay;
    c.player.power.cannons = 0;
    for (const p of c.enemy.crew) if (p.id !== 'enemy-0') p.health = 0;
    expect(queueBoard(c, 'rook', goal).ok).toBe(true);
    const seen: string[] = [];
    for (let i = 0; i < 400; i++) {
      step(c, .1);
      const p = who(c, 'rook'), at = `${p.shipId}:${p.transit?.phase === 'crossing' ? 'sea' : p.room}`;
      if (seen.at(-1) !== at) seen.push(at);
      if (p.shipId === 'enemy' && p.room === goal && !p.transit) queueRetreat(c, 'rook');
    }
    const rail = planOf(c.player).rail, away = seen.findIndex(s => s.startsWith('enemy'));
    expect(seen[away - 2]).toBe(`player:${rail}`);
    expect(seen[away - 1]).toBe('player:sea');
    expect(seen[away]).toBe(`enemy:${rival.rail}`);
    expect(seen).toContain(`enemy:${goal}`);
    expect(seen.lastIndexOf(`enemy:${rival.rail}`)).toBeGreaterThan(seen.indexOf(`enemy:${goal}`));
    expect(who(c, 'rook')).toMatchObject({ shipId: 'player', room: who(c, 'rook').post, transit: null });
  });
  it('lets the Black Fin sail any plan with the same stations', () => {
    for (const enemy of HULL_IDS) {
      const c = fight(hull, enemy);
      expect(planOf(c.enemy).id).toBe(enemy);
      expect(c.enemy.crew.every(p => planOf(c.enemy).spaces[p.post!] !== undefined)).toBe(true);
      run(c, 20);
      expect([...c.player.rooms, ...c.enemy.rooms].every(r => Number.isFinite(r.health + r.fire + r.water))).toBe(true);
    }
  });
  it('restores a battle with people on their way, then plays on identically', () => {
    for (const seconds of [1.3, 11.7, 14.2, 23.9]) {
      const c = fight(hull);
      moveCrewById(c, 'kit', 'player', planOf(c.player).rows.at(-1)!.at(-1)!);
      queueBoard(c, 'nell', planOf(c.enemy).stations.cannons.at(-1)!);
      aimGun(c, c.player.guns!.at(-1)!.space, planOf(c.enemy).helm);
      run(c, seconds);
      if (c.result) continue;
      const raw = snapshotBattle(c)!, loaded = restoreBattle(raw);
      if (loaded.status !== 'ok') throw new Error(loaded.status === 'invalid' ? loaded.reason : loaded.status);
      expect(loaded.combat.paused).toBe(true);
      expect(JSON.parse(snapshotBattle(loaded.combat)!)).toEqual(JSON.parse(raw));
      expect(cuesSince(loaded.combat, 0)).toEqual([]);
      loaded.combat.paused = false; c.effects = [];
      run(c, 30); run(loaded.combat, 30);
      expect(JSON.parse(state(loaded.combat))).toEqual(JSON.parse(state(c)));
    }
  });
});

describe('repeated stations on Crownfall', () => {
  const [first, second] = [9, 11];
  it('loads each gun only while someone works it', () => {
    const c = calm(fight('galleon'));
    for (const p of c.player.crew) if (p.id !== 'rook' && p.id !== 'recruit-bo') p.health = 0;
    moveCrewById(c, 'recruit-bo', 'player', second);
    run(c, 6);
    const [a, b] = [first, second].map(space => c.player.guns!.find(g => g.space === space)!);
    expect(operator(c, 'player', first)?.id).toBe('rook');
    expect(a.charge).toBeGreaterThan(b.charge);
    moveCrewById(c, 'rook', 'player', 16);
    const held = a.charge;
    run(c, 3);
    expect(a.charge).toBe(held);
    expect(b.charge).toBeGreaterThan(0);
  });
  it('aims, hits, captures and mends one without touching the other', () => {
    const c = calm(fight('galleon', 'galleon'));
    c.enemy.power.sails = 0; c.enemy.ward = 0; c.enemy.power.ward = 0;
    aimGun(c, first, second); aimGun(c, second, first);
    expect(c.player.guns!.filter(g => g.aim !== null).map(g => [g.space, g.aim])).toEqual([[first, second], [second, first]]);
    c.player.rooms[first].health = 40;
    c.boarding.capture.player[second].captured = true;
    expect(readGun(c, 'player', c.player.guns!.find(g => g.space === second)!).problems[0].kind).toBe('captured');
    expect(c.player.rooms[second].health).toBe(100);
    // Rook mends his own gun first, and nobody else's.
    expect(taskOf(c, who(c, 'rook'))).toBe('repair');
    c.player.rooms[12].health = 70;
    moveCrewById(c, 'recruit-lark', 'player', 0);
    run(c, 4);
    expect(c.player.rooms[first].health).toBeGreaterThan(50);
    expect(who(c, 'rook').room).toBe(first);
  });
  it('reports each gun that has picked a room, soonest first', () => {
    const c = fight('galleon', 'galleon');
    for (let i = 0; i < 600 && incomingShots(c).length < 2; i++) step(c, .1);
    const shots = incomingShots(c);
    expect(shots.length).toBeGreaterThan(1);
    expect(incomingBroadside(c)).toEqual(shots[0]);
    const aimed = playerThreats(c).filter(t => t.kind === 'aimed');
    expect(aimed.length).toBe(shots.length);
    for (const t of aimed) expect(threatText(t)).toContain(spaceName(c.player, t.room));
    expect([...shots].sort((a, b) => a.seconds - b.seconds)).toEqual(shots);
  });
});

describe('review regressions', () => {
  it('two aimed guns each damage only the room they were given', () => {
    const c = calm(fight('galleon', 'galleon'));
    c.enemy.power.sails = c.enemy.power.ward = c.enemy.ward = 0;
    for (const p of c.enemy.crew) p.health = 0;
    for (const p of c.player.crew) if (p.id !== 'rook' && p.id !== 'recruit-bo') p.health = 0;
    moveCrewById(c, 'recruit-bo', 'player', 11);
    aimGun(c, 9, 11); aimGun(c, 11, 9);
    for (let i = 0; i < 900 && new Set(cuesSince(c, 0).filter(q => q.kind === 'impact').map(q => q.room)).size < 2; i++) step(c, .1);
    expect(c.enemy.rooms[9].health).toBeLessThan(100);
    expect(c.enemy.rooms[11].health).toBeLessThan(100);
    expect(c.enemy.rooms[12].health).toBe(100);
  });
  it('a raider mends the rail, goes back to keeping it and the raids resume', () => {
    const c = fight('brigantine', undefined, undefined, 'board');
    c.player.power.cannons = c.enemy.power.cannons = 0;
    c.enemy.rooms[planOf(c.enemy).rail].health = 30;
    let raided = false;
    for (let i = 0; i < 1200 && !raided; i++) { step(c, .1); raided = c.enemy.crew.some(p => p.transit?.phase === 'crossing'); }
    expect(c.enemy.rooms[planOf(c.enemy).rail].health).toBeGreaterThanOrEqual(90);
    expect(raided).toBe(true);
  });
  it('an enemy without pumps sends someone to bail', () => {
    const c = calm(fight('brigantine', 'sloop'));
    c.player.power.cannons = 0; c.boarding.aiEnabled = true; c.boarding.hooks.enemy.cooldown = 1e6;
    c.enemy.rooms[3].water = .8;
    run(c, 60);
    expect(c.enemy.rooms[3].water).toBeLessThan(.06);
    expect(c.enemy.crew.every(p => p.room === p.post)).toBe(true);
  });
  it('mending in the sick bay comes before resting there', () => {
    const c = calm(fight('frigate')), p = who(c, 'kit'), { sickBay } = planOf(c.player);
    c.player.power.cannons = 0;
    p.room = p.destination = sickBay; p.health = 40; c.player.rooms[sickBay].health = 40;
    run(c, 5);
    expect(c.player.rooms[sickBay].health).toBeGreaterThan(50);
    expect(p.health).toBeLessThan(43);
  });
  it('warns where a boarder lands, then where they are heading', () => {
    const c = fight('galleon', undefined, undefined, 'board');
    c.enemy.power.cannons = c.player.power.cannons = 0;
    const said = new Set<string>(), rail = planOf(c.player).rail;
    for (let i = 0; i < 120; i++) { step(c, .1); for (const t of playerThreats(c)) if (t.kind !== 'aimed') said.add(threatText(t).replace(/[\d.]+s/g, 'Ns')); }
    const text = [...said].join('\n');
    expect(cuesSince(c, 0).filter(q => q.kind === 'hook').every(q => q.room === rail)).toBe(true);
    expect(text).toContain('Enemy party of 2 is mustering to board at your Harpoon · first lands in about Ns, heading for Deck gun 2 and Helm.');
    expect(text).toContain('Enemy hook on your Harpoon · 2 boarders, first lands in Ns, heading for');
    expect(text).toContain('⚠ 1 boarder crossing to your Harpoon, 1 more to follow · lands in Ns');
    expect(text).toMatch(/is aboard and reaches your Deck gun \d in Ns/);
    expect(text).not.toContain('passing');
  });
  it('names the one ward that is lost when there are two', () => {
    const c = calm(fight('galleon')), raider = c.enemy.crew.find(p => p.id === 'enemy-1')!;
    c.player.crew.forEach(p => { if (p.room === 13) moveCrewById(c, p.id, 'player', 0); });
    raider.shipId = 'player'; raider.room = raider.destination = 13; raider.travel = 0;
    run(c, 6);
    const lost = playerThreats(c).find(t => t.kind === 'captured')!;
    expect(threatText(lost)).toContain('Ward 1 captured: this ward stops recharging');
    expect(threatBadge(lost)).toBe('CAPTURED · WARD 1 OFF');
  });
  it('keeps a chosen post through a checkpoint, even one that matches the voyage', () => {
    const c = fight('galleon'), ui = createCommandUI();
    moveCrewById(c, 'kit', 'player', 1); who(c, 'kit').post = 1;
    moveCrewById(c, 'rook', 'player', 0); ui.selectedId = 'rook';
    makePost(c, ui);
    expect(who(c, 'rook').post).toBe(0);
    expect(restoreBattle(snapshotBattle(c)).status).toBe('ok');
  });
  it('restores after any number of orders given while paused', () => {
    const c = fight('galleon'); c.paused = true;
    for (let i = 0; i < 6; i++) for (const p of c.player.crew) queueBoard(c, p.id, 9);
    expect(restoreBattle(snapshotBattle(c)).status).toBe('ok');
  });
});

describe('what each hull changes', () => {
  it('bails by hand where there are no pumps', () => {
    const c = calm(fight('sloop')), p = who(c, 'rook');
    c.player.rooms[p.room].water = .5;
    expect(taskOf(c, p)).toBe('bail');
    run(c, 5);
    expect(c.player.rooms[p.room].water).toBeLessThan(.4);
  });
  it('heals in the infirmary, not in every bunk room', () => {
    const c = calm(fight('frigate')), p = who(c, 'kit'), { sickBay } = planOf(c.player);
    expect(HULL_PLANS.frigate.spaces[sickBay].kind).toBe('infirmary');
    p.health = 50; p.room = p.destination = 10;
    expect(healingRate(c, p)).toBe(0);
    p.room = p.destination = sickBay;
    expect(healingRate(c, p)).toBeGreaterThan(0);
  });
  it('lands every shot a set time after it leaves its own muzzle', () => {
    const c = calm(fight('brigantine'));
    while (!c.shots!.length) step(c, .1);
    const [{ gun, room }] = c.shots!, fired = cuesSince(c, 0).find(q => q.kind === 'cannon')!;
    expect(fired).toMatchObject({ ship: 'player', gun, room });
    while (c.shots!.length) step(c, .1);
    expect(c.elapsed - fired.at).toBeCloseTo(.9, 5);
    expect(cuesSince(c, 0).filter(q => q.kind === 'cannon').length).toBe(1);
  });
  it('runs with 24 aboard', () => {
    for (const hull of HULL_IDS) { const c = fight(hull, undefined, 24); expect(new Set(c.player.crew.map(p => p.id)).size).toBe(24); run(c, 30); }
  });
});

describe('battle checkpoints', () => {
  const saved = () => { const c = fight('galleon'); run(c, 12); return JSON.parse(snapshotBattle(c)!); };
  it.each<[string, (v: any) => void]>([
    ['another version', v => { v.version = 9; }], ['an unknown hull', v => { v.player.hullClass = 'raft'; }],
    ['a space the hull lacks', v => { v.player.crew[0].room = 28; }], ['a post off the plan', v => { v.player.crew[0].post = 40; }],
    ['a jump in a route', v => { Object.assign(v.player.crew[0], { room: 0, destination: 27, travel: 3, route: [27] }); }],
    ['a stowaway', v => { v.player.crew.push(v.player.crew[0]); }], ['a missing gun', v => { v.player.guns.pop(); }],
    ['impossible power', v => { v.player.power.cannons = 7; }], ['a hook nobody holds', v => { v.boarding.hooks.player.queue = ['kit']; }],
    ['a leap in one tick', v => { Object.assign(v.player.crew[4], { room: 0, destination: 27, travel: .1, transit: null, route: [1, 2, 3, 4, 5, 6, 13, 20, 27] }); delete v.player.crew[4].backtrack; }],
    ['a crossing by the unconscious', v => { Object.assign(v.player.crew[4], { health: 0, transit: { originShip: 'player', originRoom: 6, destinationShip: 'enemy', destinationRoom: 0, phase: 'crossing', remaining: 1, retreat: false } }); v.boarding.hooks.player.active = v.player.crew[4].id; }],
    ['a shot at nothing', v => { v.shots = [{ side: 'enemy', gun: 0, room: 99, damage: 8, roomMultiplier: 2, left: .5, flight: .9 }]; }],
    ['a sunken ship', v => { v.enemy.hull = 0; }], ['a bad number', v => { v.elapsed = null; }],
  ])('refuses %s', (_, spoil) => {
    const v = saved();
    expect(restoreBattle(JSON.stringify(v)).status).toBe('ok');
    spoil(v);
    expect(restoreBattle(JSON.stringify(v)).status).toBe('invalid');
  });
  it('refuses nonsense and keeps clear of the voyage saves', () => {
    expect(restoreBattle(null).status).toBe('empty');
    expect(restoreBattle('{').status).toBe('invalid');
    expect(restoreBattle('x'.repeat(300_000)).status).toBe('invalid');
    expect([SAVE_KEY, EXPANDED_SAVE_KEY]).not.toContain(BATTLE_KEY);
  });
  it('carries on the random sequence', () => {
    const a = seeded(7); a(); a();
    const b = seeded(a.state!());
    expect([b(), b(), b()]).toEqual([a(), a(), a()]);
  });
});
