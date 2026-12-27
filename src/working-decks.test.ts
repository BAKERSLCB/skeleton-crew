import { describe, expect, it } from 'vitest';
import { bracingPirate, createCombat, efficiency, impact, incomingBroadside, makeShip, moveCrew, postOf, stationWorker, step, systemOutput, type Combat } from './combat';
import { cancelBoard, commandRoom, moveCrewById, occupants, queueBoard } from './boarding';
import { routeRoomOrder } from './contracts';
import { enemyJobs } from './enemy-crew';
import { pirateStatus, roomInfo, roomLabel } from './commands';
import { sickBayAdvice } from './readouts';
import { Duel } from './views/battle';
import { arrivalSeconds, planRoute, roomDistance, STEP_SECONDS, walk, walkTo } from './movement';

const [CANNONS, WARD, SAILS, PUMPS, CARGO, QUARTERS, HELM, RIGGING, RAIL] = [0, 1, 2, 3, 4, 5, 6, 7, 8];

describe('open deck routes (#69)', () => {
  it('keeps station IDs on the same hatch, independent of which way the ship faces', () => {
    const { rooms } = makeShip();
    for (const [top, below] of [[HELM, SAILS], [RIGGING, WARD], [RAIL, CANNONS]]) {
      expect(planRoute(rooms, top, below)).toEqual([below]);
      expect(planRoute(rooms, below, top)).toEqual([top]);
    }
    expect(planRoute(rooms, PUMPS, HELM)).toEqual([CARGO, QUARTERS, SAILS, HELM]);
    expect(planRoute(rooms, HELM, PUMPS)).toEqual([RIGGING, RAIL, CANNONS, PUMPS]);
  });

  it('keeps every route adjacent, shortest and deterministic, with no route to invalid IDs', () => {
    const { rooms } = makeShip();
    const grid = [[HELM, RIGGING, RAIL], [SAILS, WARD, CANNONS], [QUARTERS, CARGO, PUMPS]];
    const ids = grid.flat();
    const point = (id: number) => [Math.floor(ids.indexOf(id) / 3), ids.indexOf(id) % 3];
    const distance = (a: number, b: number) => Math.abs(point(a)[0] - point(b)[0]) + Math.abs(point(a)[1] - point(b)[1]);
    for (const from of ids) for (const to of ids) {
      const route = planRoute(rooms, from, to);
      expect(route).toHaveLength(distance(from, to));
      expect(roomDistance(from, to)).toBe(distance(from, to));
      expect(route.at(-1) ?? from).toBe(to);
      expect(route.every((id, i) => distance(route[i - 1] ?? from, id) === 1)).toBe(true);
      expect(planRoute(rooms, from, to)).toEqual(route);
    }
    for (const id of [-1, 1.5, 9, NaN, Infinity]) {
      expect(planRoute(rooms, HELM, id)).toEqual([]);
      expect(planRoute(rooms, id, RAIL)).toEqual([]);
    }
  });

  it('walks round a fire on the way up and slows only while leaving flooded rooms', () => {
    const { rooms, crew: [, nell] } = makeShip();
    rooms[CARGO].fire = 1;
    rooms[CANNONS].water = .6;
    walkTo(rooms, nell, HELM);
    expect(nell.route).toEqual([CANNONS, WARD, SAILS, HELM]);
    expect(arrivalSeconds(rooms, nell)).toBeCloseTo(STEP_SECONDS * (3 + 1 / .67));
    for (let i = 0; i < 60 && nell.travel; i++) walk(rooms, nell, .1);
    expect(nell.room).toBe(HELM);
    walkTo(rooms, nell, RAIL);
    expect(arrivalSeconds(rooms, nell)).toBeCloseTo(2 * STEP_SECONDS);
    for (let i = 0; i < 24; i++) walk(rooms, nell, .1);
    expect(nell).toMatchObject({ room: RAIL, travel: 0 });
  });
});

function quiet() {
  const player = makeShip();
  player.expanded = true;
  const c = createCombat(player);
  c.boarding.aiEnabled = false;
  c.player.power.cannons = c.enemy.power.cannons = 0;
  return c;
}
function ticks(c: Combat, count: number) {
  c.paused = false;
  for (let i = 0; i < count; i++) step(c, .1);
  c.paused = true;
}

describe('station occupancy (#69)', () => {
  it('lets everyone walk through, but assigns one worker by post then stable ID after arrival', () => {
    const c = quiet(), [rook, nell] = c.player.crew;
    rook.post = RIGGING;
    expect(moveCrewById(c, rook.id, 'player', RIGGING).ok).toBe(true);
    moveCrew(c.player, 1, RIGGING);
    c.player.power.cannons = 1;
    expect(systemOutput(c, c.player, 'cannons').specialist).toBeNull();
    ticks(c, 23);
    expect(stationWorker(c, 'player', RIGGING)).toBeNull();
    ticks(c, 13);
    expect(occupants(c, 'player', RIGGING)).toEqual([rook, nell]);
    expect(stationWorker(c, 'player', RIGGING)).toBe(rook);
    delete rook.post;
    expect(stationWorker(c, 'player', RIGGING)).toBe(nell);
    c.player.crew.reverse();
    expect(stationWorker(c, 'player', RIGGING)).toBe(nell);
    expect(queueBoard(c, nell.id, WARD).ok).toBe(true);
    expect(stationWorker(c, 'player', RIGGING)).toBe(rook);
    cancelBoard(c, nell.id);
    expect(moveCrewById(c, nell.id, 'player', HELM).ok).toBe(true);
    expect(stationWorker(c, 'player', RIGGING)).toBe(rook);
    rook.health = 0;
    expect(stationWorker(c, 'player', RIGGING)).toBeNull();
  });

  it('sends the enemy through a hatch to deal with a fire and back to their deck post', () => {
    const c = quiet();
    const defender = c.enemy.crew.find(p => postOf(p) === HELM);
    expect(defender?.room).toBe(HELM);
    c.enemy.rooms[SAILS].fire = .5;
    c.boarding.aiEnabled = true;
    ticks(c, 20);
    expect(defender).toMatchObject({ route: [SAILS], job: { kind: 'fire', room: SAILS } });
    expect(stationWorker(c, 'enemy', HELM)).toBeNull();
    ticks(c, 60);
    expect(stationWorker(c, 'enemy', HELM)).toBe(defender);
    expect(c.events.join(' ')).toContain('leaves Helm');
    expect(c.enemy.rooms[SAILS].fire).toBe(0);
  });

  it('fights over a deck station without capturing it', () => {
    const c = quiet(), [rook] = c.player.crew;
    rook.shipId = 'enemy';
    expect(commandRoom(c, rook.id, 'move', 'enemy', RAIL).ok).toBe(true);
    ticks(c, 12);
    expect(rook.room).toBe(RAIL);
    expect([...enemyJobs(c).values()]).toContainEqual({ kind: 'repel', room: RAIL });
    c.enemy.rooms[CANNONS].water = 1;
    ticks(c, 31);
    expect(c.boarding.capture.enemy).toHaveLength(6);
    expect(c.boarding.capture.enemy.some(p => p.captured)).toBe(false);
    expect(stationWorker(c, 'enemy', RAIL)).toBeNull();
    const defender = c.enemy.crew.find(p => p.room === HELM)!;
    moveCrewById(c, defender.id, 'enemy', RAIL);
    ticks(c, 23);
    const health = rook.health;
    ticks(c, 1);
    expect(stationWorker(c, 'enemy', RAIL)).toBeNull();
    expect(rook.health).toBeLessThan(health);
    expect(defender.health).toBeLessThan(100);
    rook.health = 0; ticks(c, 1);
    expect(stationWorker(c, 'enemy', RAIL)).toBe(defender);
    expect(c.enemy.rooms).toHaveLength(6);
  });

  it('keeps the helmsman separate from a burning, breached and flooded Sails room', () => {
    const { combat: c } = new Duel(false, true), kit = c.player.crew[3];
    const control = new Duel(false, true).combat;
    control.player.crew.pop();
    for (const battle of [c, control]) {
      battle.player.power.pumps = 0;
      Object.assign(battle.player.rooms[SAILS], { fire: .4, breach: .2, health: 50, water: .9 });
      ticks(battle, 10);
    }
    // The rising water dampens the fire on both ships. Kit does no work below.
    expect(c.player.rooms[SAILS]).toEqual(control.player.rooms[SAILS]);
    expect(c.player.rooms[SAILS].health).toBeLessThan(50);
    expect(kit).toMatchObject({ health: 100, morale: 75 });
    expect(stationWorker(c, 'player', HELM)).toBe(kit);
  });

  it('lets a hurt defender already on deck wait safely while their room burns', () => {
    const c = quiet(), keel = c.enemy.crew[1];
    keel.health = 20; keel.room = keel.destination = RIGGING;
    c.enemy.rooms[CANNONS].fire = .8;
    expect(enemyJobs(c).get(keel)).toEqual({ kind: 'rest', room: RIGGING });
    c.enemy.rooms[CANNONS].fire = 0;
    expect(enemyJobs(c).get(keel)).toEqual({ kind: 'post', room: CANNONS });
  });

  it('keeps the deck out of interior efficiency and broadside calculations', () => {
    const { combat: c } = new Duel(false, true);
    expect(bracingPirate(c, HELM)).toBeNull();
    expect(efficiency(c.player, HELM)).toBe(0);
    c.incoming = HELM;
    expect(incomingBroadside(c)).toBeNull();
  });

  it('checks deck requests at every command boundary and never treats the deck as a cannon target', () => {
    const c = quiet();
    expect(routeRoomOrder(c, 'move', 'rook', 'player', RAIL, {}).ok).toBe(true);
    const pending = structuredClone(c.player.crew[0]);
    for (const id of [-1, RAIL + 1, 8.5, NaN, Infinity]) {
      expect(moveCrewById(c, 'rook', 'player', id).ok).toBe(false);
      expect(routeRoomOrder(c, 'move', 'rook', 'player', id, {}).ok).toBe(false);
      moveCrew(c.player, 0, id);
      expect(c.player.crew[0]).toEqual(pending);
    }
    expect(routeRoomOrder(c, 'aim', null, 'enemy', HELM, {}).ok).toBe(false);
    expect(commandRoom(c, null, 'aim', 'enemy', RIGGING).ok).toBe(false);
    expect(queueBoard(c, 'rook', RAIL).ok).toBe(false);
    expect(c.target).toBe(CANNONS);
    let draws = 0;
    c.rng = () => { draws++; return .99; };
    impact(c, c.enemy, HELM, 100, false);
    expect(draws).toBe(0);
    expect(c.effects).toEqual([]);
  });
});

describe('captain orders on the open deck (#69)', () => {
  it('keeps both original openings and their post IDs intact', () => {
    for (const full of [false, true]) {
      const d = new Duel(full);
      expect(d.combat.player.crew).toHaveLength(full ? 5 : 3);
      expect(d.combat.enemy.crew).toHaveLength(2);
      expect(d.combat.player.rooms).toHaveLength(6);
      d.crew('rook');
      expect(d.room('player', HELM)?.kind).toBe('rejected');
      expect(d.room('player', QUARTERS)?.kind).toBe('ordered');
      expect(d.post().ok).toBe(true);
      expect(createCombat(d.combat.player).player.crew[0].room).toBe(QUARTERS);
    }
    expect(new Duel(false, true, 6).combat.player.crew).toHaveLength(6);
  });

  it('orders Nell up from the hold, changes her destination mid-climb, then recalls her to a new post', () => {
    const d = new Duel(false, true), c = d.combat;
    c.boarding.aiEnabled = false;
    expect(d.expanded).toBe(true);
    expect(d.crew('nell').ok).toBe(true);
    const nell = d.selected!;
    expect(roomLabel(c, d.ui, 'player', RIGGING)).toMatch(/Move Nell to Rigging/);
    expect(d.room('player', RIGGING)?.kind).toBe('ordered');
    expect(d.post().message).toContain('Rigging');
    expect(d.room('player', HELM)?.kind).toBe('ordered');
    expect(pirateStatus(c, nell, 'move')).toMatch(/Helm via Cargo hold, Quarters and Sails · 4.8s/);
    ticks(c, 42);
    expect(nell).toMatchObject({ room: SAILS, route: [HELM] });
    expect(occupants(c, 'player', SAILS)).toContain(nell);
    expect(occupants(c, 'player', HELM)).not.toContain(nell);
    const snapshot = JSON.stringify(c);
    d.look('enemy');
    expect(d.room('player', RAIL)).toBeUndefined();
    d.look('sea'); d.tick(); d.look('player');
    expect(JSON.stringify(c)).toBe(snapshot);
    d.room('player', RAIL);
    expect(nell.route).toEqual([HELM, RIGGING, RAIL]);
    expect(nell.travel).toBeCloseTo(3);
    expect(d.recall().ok).toBe(true);
    expect(nell.route).toEqual([HELM, RIGGING]);
    expect(nell.travel).toBeCloseTo(1.8);
    ticks(c, 17);
    expect(stationWorker(c, 'player', RIGGING)).toBeNull();
    ticks(c, 1);
    expect(stationWorker(c, 'player', RIGGING)).toBe(nell);
    expect(nell.route).toBeUndefined();
    expect(createCombat(c.player).player.crew[1].room).toBe(RIGGING);
  });

  it('names the post holder and refuses a duplicate or unavailable post without replacing the old one', () => {
    const d = new Duel(false, true);
    d.crew('rook');
    expect(d.room('player', HELM)?.ok).toBe(true);
    const clash = d.post();
    expect(clash.ok).toBe(false);
    expect(clash.message).toMatch(/Kit.*Helm|Helm.*Kit/);
    expect(postOf(d.selected!)).toBe(CANNONS);
    d.combat.player.crew[3].health = 0;
    expect(d.post().message).toMatch(/cover/i);
    ticks(d.combat, 36);
    expect(stationWorker(d.combat, 'player', HELM)).toBe(d.selected);
    expect(d.room('player', 9)?.kind).toBe('rejected');
    expect(d.selected!.destination).toBe(HELM);
    d.selected!.destination = 9;
    expect(d.post().ok).toBe(false);
    expect(postOf(d.selected!)).toBe(CANNONS);
  });

  it('inspects both ships and explains unavailable targets without changing the active order', () => {
    const d = new Duel(false, true), c = d.combat;
    d.look('sea');
    expect(d.room('player', RAIL)?.message).toContain('Rail');
    expect(d.inspected).toEqual({ ship: 'player', room: RAIL });
    expect(d.room('enemy', HELM)?.message).toMatch(/Helm.*Wake/);
    expect(d.inspected).toEqual({ ship: 'enemy', room: HELM });
    expect(d.room('player', HELM)?.kind).toBe('selected');
    const kit = d.selected!;
    kit.health = 20; c.player.rooms[QUARTERS].fire = .5;
    expect(sickBayAdvice(c, kit)?.text).toContain('Helm');
    d.aim();
    expect(d.room('enemy', RIGGING)?.message).toMatch(/interior/i);
    expect(d.ui.mode).toBe('aim');
    expect(c.target).toBe(CANNONS);
    expect(roomLabel(c, d.ui, 'enemy', HELM)).not.toContain('Aim cannons at');
    d.crew('kit'); d.board();
    expect(d.room('enemy', RAIL)?.message).toMatch(/interior/i);
    expect(d.ui.mode).toBe('board');
    expect(kit.transit).toBeNull();
    d.toggle();
    expect(d.room('enemy', HELM)?.kind).toBe('paused');
    expect(c.paused).toBe(true);
    expect(kit.transit).toBeNull();
  });

  it('walks the same route aboard the mirrored Black Fin and leaves from the last actual location', () => {
    const d = new Duel(false, true), c = d.combat;
    c.boarding.aiEnabled = false;
    d.crew('nell'); d.board(); d.room('enemy', PUMPS);
    ticks(c, 63);
    const nell = d.selected!;
    expect(nell).toMatchObject({ shipId: 'enemy', room: PUMPS, transit: null });
    expect(d.room('enemy', HELM)?.kind).toBe('ordered');
    expect(nell.route).toEqual([CARGO, QUARTERS, SAILS, HELM]);
    ticks(c, 48);
    expect(stationWorker(c, 'enemy', HELM)).toBeNull();
    expect(roomInfo(c, 'enemy', HELM)).toContain('Nell');
    expect(d.retreat().ok).toBe(true);
    ticks(c, 1);
    expect(nell).toMatchObject({ room: HELM, route: [RIGGING, WARD, CARGO] });
    expect(d.cancel().ok).toBe(true);
    expect(nell.travel).toBeCloseTo(.1);
    ticks(c, 1);
    expect(nell).toMatchObject({ room: HELM, destination: HELM, travel: 0, transit: null });
  });
});

describe('turning back on an open deck step (#69)', () => {
  it('keeps the helm open during a paused recall until Kit has retraced the climb', () => {
    const d = new Duel(false, true), c = d.combat, kit = c.player.crew[3];
    d.crew('kit'); d.room('player', SAILS);
    ticks(c, 8);
    expect(d.recall().ok).toBe(true);
    expect(kit.destination).toBe(HELM);
    expect(stationWorker(c, 'player', HELM)).toBeNull();
    expect(arrivalSeconds(c.player.rooms, kit)).toBeCloseTo(.8);
    d.look('enemy'); d.tick(); d.look('player');
    expect(kit.travel).toBeCloseTo(.8);
    ticks(c, 7);
    expect(stationWorker(c, 'player', HELM)).toBeNull();
    ticks(c, 1);
    expect(stationWorker(c, 'player', HELM)).toBe(kit);
    expect(kit.travel).toBe(0);
    expect(kit.route).toBeUndefined();
  });

  it('includes the turn in a redirect and never grants station work on the way past', () => {
    const c = new Duel(false, true).combat, kit = c.player.crew[3];
    moveCrewById(c, kit.id, 'player', SAILS); ticks(c, 8);
    moveCrewById(c, kit.id, 'player', RIGGING);
    expect(arrivalSeconds(c.player.rooms, kit)).toBeCloseTo(2);
    ticks(c, 8);
    expect(kit.room).toBe(HELM);
    expect(kit.travel).toBeCloseTo(1.2);
    expect(stationWorker(c, 'player', HELM)).toBeNull();
    ticks(c, 12);
    expect(stationWorker(c, 'player', RIGGING)).toBe(kit);
  });

  it('can turn back again mid-return and continue down the same hatch without gaining time', () => {
    const c = new Duel(false, true).combat, kit = c.player.crew[3];
    moveCrewById(c, kit.id, 'player', SAILS); ticks(c, 8);
    moveCrewById(c, kit.id, 'player', HELM); ticks(c, 3);
    moveCrewById(c, kit.id, 'player', HELM);
    expect(kit.travel).toBeCloseTo(.5);
    moveCrewById(c, kit.id, 'player', SAILS);
    expect(kit.travel).toBeCloseTo(.7);
    ticks(c, 7);
    expect(kit).toMatchObject({ room: SAILS, travel: 0 });
  });

  it('keeps a cancelled boarding order from instantly staffing the station for a returning walker', () => {
    const c = new Duel(false, true).combat, kit = c.player.crew[3];
    moveCrewById(c, kit.id, 'player', RIGGING); ticks(c, 6);
    expect(queueBoard(c, kit.id, CANNONS).ok).toBe(true);
    expect(cancelBoard(c, kit.id).ok).toBe(true);
    expect(stationWorker(c, 'player', HELM)).toBeNull();
    expect(kit.travel).toBeCloseTo(.6);
    ticks(c, 6);
    expect(stationWorker(c, 'player', HELM)).toBe(kit);
  });
});
