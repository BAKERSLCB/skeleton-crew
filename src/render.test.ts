import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cancelBoard, moveCrewById, queueBoard } from './boarding';
import { createCombat, makeShip, seeded, step, type Combat, type Pirate } from './combat';
import { drawBattle, layoutRooms, roomTab } from './render';
import { drawCrew, roomIndex, type Actor } from './render-crew';
import { makeExpandedShip } from './roster';
import { HELM, RIGGING, RAIL } from './locations';
import { layout, Lens } from './views/lens';
import { anchorBay } from './views/ink';

type Sprite = { id: string; x: number; feetY: number; height: number; faceLeft: boolean };
const sprites = vi.hoisted(() => [] as Sprite[]);
const flames = vi.hoisted(() => vi.fn<(ctx: CanvasRenderingContext2D, x: number, floor: number, height: number, phase: number) => boolean>(() => true));
vi.mock('./battle-art', () => ({
  drawSeaArt: () => true,
  drawShipArt: () => true,
  drawFlameArt: flames,
  drawPirateArt: (_: unknown, pirate: Pirate, x: number, feetY: number, height: number, faceLeft: boolean) => {
    sprites.push({ id: pirate.id, x, feetY, height, faceLeft });
    return true;
  },
}));

beforeEach(() => { vi.stubGlobal('window', { devicePixelRatio: 2 }); });
afterEach(() => { vi.unstubAllGlobals(); });

function frame(c: Combat, selected: string | number | null = null, w = 667, h = 145, time = c.elapsed) {
  const labels: string[] = [];
  const noop = () => {};
  const ctx = new Proxy({
    fillText: (label: string) => labels.push(label),
    measureText: (label: string) => ({ width: label.length * 6 }),
    createLinearGradient: () => ({ addColorStop: noop }),
  }, { get: (target, key) => Reflect.get(target, key) ?? noop });
  const canvas = { getBoundingClientRect: () => ({ width: w, height: h }), getContext: () => ctx };
  sprites.length = 0;
  const boxes = drawBattle(canvas as unknown as HTMLCanvasElement, c, selected, false, time);
  return { sprites: [...sprites], labels, boxes };
}

function battle() {
  const c = createCombat(makeShip(), false, () => .99);
  c.boarding.aiEnabled = false;
  c.paused = false;
  return c;
}

function advance(c: Combat, ticks: number) {
  for (let i = 0; i < ticks; i++) step(c, .1);
}

describe('battlefield crew', () => {
  it('preserves the room warning while a raider crosses and after landing', () => {
    const c = battle();
    const raider = c.enemy.crew[0];
    raider.room = raider.destination = 4;
    queueBoard(c, raider.id, 0);
    advance(c, 25);
    expect(frame(c).labels.some(s => s.includes('BOARDER'))).toBe(true);
    advance(c, 30);
    expect(frame(c).labels).toContain('⚠ BOARDER');
  });

  it('offers a paused walker for inspection in the displayed room and clears the empty origin', () => {
    const c = battle();
    moveCrewById(c, 'rook', 'player', 5);
    advance(c, 23);
    c.paused = true;
    const { boxes, sprites } = frame(c);
    const rook = sprites.find(p => p.id === 'rook')!;
    expect(c.player.crew[0].room).toBe(1);
    expect(rook.x).toBeGreaterThan(boxes[2].x);
    expect(boxes[2].crewTargets?.map(hit => hit.id)).toEqual(['rook']);
    expect(boxes[0].crewTargets).toEqual([]);
    expect(boxes[2].crewTargets[0].x).toBe(rook.x);
  });

  it.each(['reorder', 'cancel'] as const)('holds a walker on a paused %s and walks continuously from there on resume', order => {
    const c = battle();
    moveCrewById(c, 'rook', 'player', 5);
    advance(c, 23);
    c.paused = true;
    const before = frame(c).sprites.find(p => p.id === 'rook')!;
    if (order === 'cancel') cancelBoard(c, 'rook');
    else moveCrewById(c, 'rook', 'player', 1);
    const held = frame(c).sprites.find(p => p.id === 'rook')!;
    expect([held.x, held.feetY]).toEqual([before.x, before.feetY]);
    const resized = frame(c, null, 844, 160);
    const widePirate = resized.sprites.find(p => p.id === 'rook')!;
    expect(widePirate.x).toBeGreaterThan(resized.boxes[2].x);
    expect(widePirate.x).toBeLessThan(resized.boxes[2].x + resized.boxes[2].w);
    c.paused = false;
    advance(c, 1);
    const firstStep = frame(c).sprites.find(p => p.id === 'rook')!;
    expect(firstStep.x).toBeLessThan(before.x);
    expect(firstStep.x).toBeGreaterThan(before.x - 24);
    advance(c, 34);
    const arrived = frame(c);
    // Both leave Rook in Ward-witch, the last room reached (#46).
    const room = 1;
    expect(c.player.crew[0].room).toBe(room);
    expect(arrived.boxes[room].crewTargets.map(p => p.id)).toContain('rook');
  });

  it('excludes unconscious crew, pending boarders and hostile pirates from friendly-room inspection', () => {
    const c = battle();
    c.player.crew[0].health = 0;
    queueBoard(c, 'vesper', 0);
    c.enemy.crew[0].shipId = 'player';
    c.enemy.crew[0].room = 0;
    const { boxes } = frame(c);
    expect(boxes.flatMap(b => b.crewTargets?.map(p => p.id) ?? [])).toEqual(['nell']);
  });

  it('walks through an intermediate room using simulated travel, then holds the exact pose on pause', () => {
    const c = battle();
    moveCrewById(c, 'rook', 'player', 2);
    advance(c, 12);
    const halfway = frame(c);
    const rook = halfway.sprites.filter(p => p.id === 'rook');
    expect(rook).toHaveLength(1);
    expect(c.player.crew[0].room).toBe(1);
    expect(rook[0].x).toBeGreaterThan(halfway.boxes[1].x);
    expect(rook[0].x).toBeLessThan(halfway.boxes[2].x);
    c.paused = true;
    advance(c, 30);
    expect(frame(c, null, 667, 145, 42).sprites).toEqual(halfway.sprites);
  });

  it.each(['player', 'enemy'] as const)('draws a %s boarder once between the ships, facing their destination', faction => {
    const c = battle();
    const p = c[faction].crew[0];
    p.room = p.destination = 4;
    queueBoard(c, p.id, 4);
    advance(c, 36);
    expect(p.transit?.phase).toBe('crossing');
    const { sprites, boxes } = frame(c);
    const boarder = sprites.filter(actor => actor.id === p.id);
    expect(boarder).toHaveLength(1);
    expect(boarder[0].x).toBeGreaterThan(boxes[2].x + boxes[2].w);
    expect(boarder[0].x).toBeLessThan(boxes[6].x);
    expect(boarder[0].faceLeft).toBe(faction === 'enemy');
  });

  it('shows the selected recruit and a hostile defender at distinct positions in a crowded room', () => {
    const c = battle();
    const recruit: Pirate = { ...c.player.crew[1], id: 'recruit:mender', name: 'Moss' };
    c.player.crew.push(recruit);
    for (const p of [...c.player.crew, ...c.enemy.crew]) {
      p.shipId = 'enemy';
      p.room = p.destination = 0;
    }
    const { sprites, labels } = frame(c, recruit.id);
    const selected = sprites.find(p => p.id === recruit.id);
    const defender = sprites.find(p => p.id.startsWith('enemy-'));
    expect(selected).toBeDefined();
    expect(defender).toBeDefined();
    expect(Math.abs(selected!.x - defender!.x)).toBeGreaterThan(12);
    expect(labels).toContain('+' + (6 - sprites.length));
  });
});

it.each([[667, 145], [844, 160]])('keeps twelve CSS-pixel room buttons in the %i-wide arena', (w, h) => {
  const { boxes } = frame(battle(), null, w, h);
  expect(boxes.map(b => [b.enemy, b.index])).toEqual(
    [false, true].flatMap(enemy => Array.from({ length: 6 }, (_, i) => [enemy, i])),
  );
  expect(boxes[0].x).toBeCloseTo(w * .025 + 10);
  expect(boxes[0].y).toBe(h - 120);
  expect(boxes[0].h).toBe(44);
  expect(boxes[6].w).toBeCloseTo((w * .425 - 28) / 3);
});

it.each([360, 390, 550, 650])('keeps crew and room controls inside a tall %i-wide desktop pane', width => {
  const { boxes, sprites } = frame(battle(), null, width, 490);
  for (const box of boxes) {
    expect(box.w).toBeGreaterThanOrEqual(44);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.w).toBeLessThanOrEqual(width);
  }
  expect(boxes[2].x + boxes[2].w).toBeLessThan(boxes[6].x);
  const rook = sprites.find(p => p.id === 'rook')!;
  expect(rook.x + rook.height / 2).toBeLessThanOrEqual(boxes[1].x);
});

it('keeps flames on their burning deck and freezes their flicker on tactical pause', () => {
  const c = battle();
  c.paused = true;
  c.player.rooms[0].fire = .40;
  flames.mockClear();
  const [room] = frame(c, null, 667, 145, 1).boxes;
  const flamePositions = () => flames.mock.calls.map(([, x, floor, height, phase]) => [x, floor, height, phase]);
  const paused = flamePositions();
  expect(paused.length).toBeGreaterThan(0);
  expect(paused.every(([x, floor]) => x > room.x && x < room.x + room.w && floor > room.y && floor < room.y + room.h)).toBe(true);
  flames.mockClear();
  frame(c, null, 667, 145, 10);
  expect(flamePositions()).toEqual(paused);
  flames.mockClear();
  c.player.rooms[0].fire = 0;
  frame(c);
  expect(flames).not.toHaveBeenCalled();
});

describe('walking room by room (#46)', () => {
  /** Rook walks Cannons to Quarters with five crew aboard; one frame per tick. */
  function walkers(reducedMotion: boolean, selected: string | null = 'rook') {
    const c = battle(); c.player.crew.push({ ...c.player.crew[0], id: 'r1', name: 'Moss' }, { ...c.player.crew[1], id: 'r2', name: 'Tarn' });
    moveCrewById(c, 'rook', 'player', 5);
    const draw = () => {
      const texts: string[] = [], points: { x: number; y: number }[] = [], noop = () => {}, at = (x: number, y: number) => points.push({ x, y });
      const ctx = new Proxy({ fillText: (t: string) => texts.push(t), moveTo: at, lineTo: at, measureText: (t: string) => ({ width: t.length * 6 }), createLinearGradient: () => ({ addColorStop: noop }) }, { get: (o, k) => Reflect.get(o, k) ?? noop });
      sprites.length = 0;
      const boxes = drawBattle({ getBoundingClientRect: () => ({ width: 844, height: 160 }), getContext: () => ctx } as unknown as HTMLCanvasElement, c, selected, false, c.elapsed, { reducedMotion });
      return { boxes, texts, points, rook: sprites.find(p => p.id === 'rook')! };
    };
    return { c, draw };
  }
  it('slides without a jump, one step at a time', () => {
    const { c, draw } = walkers(false); let last = draw().rook; const { boxes } = draw();
    for (let i = 0; i < 36; i++) {
      advance(c, 1); const { rook } = draw();
      expect(Math.abs(rook.x - last.x) + Math.abs(rook.feetY - last.feetY)).toBeLessThan(boxes[0].w / 4); expect(rook).not.toEqual(last); last = rook;
    }
    expect(c.player.crew[0].room).toBe(5); expect(last.x).toBeGreaterThan(boxes[5].x); expect(last.feetY).toBeGreaterThan(boxes[5].y);
  });
  it('with reduced motion, stands in each room in turn and nowhere between', () => {
    const { c, draw } = walkers(true), places = new Set<string>();
    for (let i = 0; i < 37; i++) {
      const { rook, boxes } = draw(), b = boxes[c.player.crew[0].room];
      expect(rook.x).toBeGreaterThan(b.x); expect(rook.x).toBeLessThan(b.x + b.w); expect(rook.feetY).toBeLessThanOrEqual(b.y + b.h); expect(b.crewTargets.map(t => t.id)).toContain('rook');
      places.add(`${rook.x},${Math.round(b.y)}`); advance(c, 1);
    }
    expect(places.size).toBe(4);
  });
  it.each([false, true])('shows the selected pirate’s way and arrival time with five crew (reduced motion: %s)', reduced => {
    const { c, draw } = walkers(reduced), first = draw();
    expect(first.texts).toContain('3.6s'); expect(first.texts).toEqual(expect.arrayContaining(['Ward-witch', 'Sails', 'Quarters']));
    const floor = (room: number) => first.points.some(p => { const b = first.boxes[room]; return p.x > b.x + 4 && p.x < b.x + b.w - 4 && Math.abs(p.y - (b.y + b.h - 8)) < .01; });
    expect([1, 2, 5].map(floor)).toEqual([true, true, true]); expect([3, 4].map(floor)).toEqual([false, false]);
    advance(c, 24); expect(draw().texts).toContain('1.2s'); advance(c, 12); expect(draw().texts.some(t => /^\d\.\ds$/.test(t))).toBe(false);
  });
  it('shows no route for anyone who is not selected', () => { expect(walkers(false, 'nell').draw().texts).not.toContain('3.6s'); });
});

describe('incoming broadside marker (#43)', () => {
  /** Records text with its position, and every path point, so motion shows up as a difference. */
  function record(c: Combat, w: number, h: number, reducedMotion = false) {
    const texts: { label: string; x: number; y: number; w: number; max: number }[] = [], points: number[] = [], noop = () => {};
    const ctx = new Proxy({
      fillText: (label: string, x: number, y: number, max = Infinity) => texts.push({ label, x, y, w: label.length * 6, max }),
      moveTo: (x: number, y: number) => points.push(x, y), lineTo: (x: number, y: number) => points.push(x, y),
      measureText: (label: string) => ({ width: label.length * 6 }), createLinearGradient: () => ({ addColorStop: noop }),
    }, { get: (target, key) => Reflect.get(target, key) ?? noop });
    const canvas = { getBoundingClientRect: () => ({ width: w, height: h }), getContext: () => ctx };
    drawBattle(canvas as unknown as HTMLCanvasElement, c, null, false, c.elapsed, { reducedMotion });
    return { texts, labels: texts.map(t => t.label), points, boxes: layoutRooms(w, h) };
  }
  function marked(room: number) {
    const c = createCombat(makeShip(), true, seeded(1)); c.boarding.aiEnabled = false;
    c.enemy.charge = .84; c.incoming = room; return c;
  }

  // The phone battlefields are 844x190 (844x390 viewport), 667x175 (667x375) and 667x137 (667x320), measured in
  // the browser. The smaller two here are the least the layout has ever had to fit.
  const FIELDS = [[844, 190], [667, 175], [667, 137], [844, 160], [667, 117]] as const;
  it.each(FIELDS)('fits the tab outside every room of the %ix%i battlefield', (w, h) => {
    const boxes = layoutRooms(w, h).slice(0, 6);
    for (const b of boxes) {
      const tab = roomTab(b, 80);
      expect(tab.y).toBeGreaterThanOrEqual(0); expect(tab.y + tab.h).toBeLessThanOrEqual(h);
      for (const other of boxes) expect(tab.y + tab.h <= other.y || tab.y >= other.y + other.h).toBe(true);
    }
  });
  it('keeps every room and tab on the shallowest battlefield, where a home indicator leaves 107px', () => {
    const boxes = layoutRooms(667, 107).slice(0, 6);
    for (const b of boxes) {
      const tab = roomTab(b, 80);
      expect(b.h).toBe(44); expect(b.y).toBeGreaterThanOrEqual(0); expect(b.y + b.h).toBeLessThanOrEqual(107);
      expect(tab.y).toBeGreaterThanOrEqual(0); expect(tab.y + tab.h).toBeLessThanOrEqual(107);
      if (b.index < 3) expect(tab.y + tab.h).toBeLessThanOrEqual(b.y); // the enemy's charge never covers a name
      else expect(tab.y).toBeGreaterThan(b.y + b.h - 10); // over the floor, clear of the name and a boarding badge's words
    }
    expect(layoutRooms(667, 117).some(b => b.tabTop !== undefined)).toBe(false);
  });
  it.each(FIELDS)('gives a boarded room that is also aimed at one tab, outside the room, at %ix%i', (w, h) => {
    const c = marked(2), raider = c.enemy.crew[0];
    raider.shipId = 'player'; raider.room = raider.destination = 2;
    c.player.rooms[2].fire = .5; c.boarding.capture.player[2].progress = 1;
    const { labels, texts, boxes } = record(c, w, h);
    expect(labels).toEqual(expect.arrayContaining(['Sails', 'CAPTURING 2s · AIMED 3s', '84%']));
    expect(labels.filter(l => /CAPTUR|AIMED/i.test(l))).toHaveLength(1);
    const tab = texts.find(t => t.label.startsWith('CAPTURING'))!;
    expect(tab.y).toBeLessThan(boxes[2].y); expect(tab.w).toBeLessThanOrEqual(tab.max); // Beside free rooms it is never squeezed.
  });
  it.each(FIELDS)('keeps every boarding label off the rooms, and off the other tabs, at %ix%i', (w, h) => {
    for (let room = 0; room < 6; room++) for (let target = 0; target < 6; target++) {
      const c = marked(target), [raider, second] = c.enemy.crew;
      Object.assign(raider, { shipId: 'player', room, destination: room });
      Object.assign(second, { shipId: 'player', room: (room + 2) % 6, destination: (room + 2) % 6 });
      const { texts, boxes } = record(c, w, h), tabs = texts.filter(t => /BOARDER|AIMED|BRACED/.test(t.label));
      expect(tabs).toHaveLength(new Set([room, (room + 2) % 6, target]).size);
      const spans = tabs.map(t => ({ y: t.y, left: t.x, right: t.x + Math.min(t.w, t.max) }));
      for (const [i, a] of spans.entries()) {
        for (const b of boxes) expect(a.y > b.y && a.y < b.y + b.h).toBe(false);
        expect(a.left).toBeGreaterThanOrEqual(0); expect(a.right).toBeLessThan(boxes[6].x); expect(a.y).toBeLessThan(h);
        for (const b of spans.slice(i + 1)) expect(a.y !== b.y || a.right <= b.left || b.right <= a.left).toBe(true);
      }
    }
  });
  it('says in words whether the shot is aimed, braced or held', () => {
    expect(record(marked(5), 667, 117).labels).toContain('AIMED 3s');
    expect(record(marked(3), 667, 117).labels).toContain('BRACED 3s');
    const held = marked(5); held.boarding.capture.enemy[0].captured = true;
    expect(record(held, 667, 117).labels).toEqual(expect.arrayContaining(['AIM HELD', 'HELD']));
    const over = marked(5); over.result = 'win';
    expect(record(over, 667, 117).labels.some(l => /AIM/.test(l))).toBe(false);
  });
  it('moves on the combat clock, and is still for reduced motion', () => {
    const c = marked(5); c.player.crew = []; c.enemy.crew = [];
    c.elapsed = 1; const a = record(c, 844, 160).points, still = record(c, 844, 160, true).points;
    c.elapsed = 1.3; expect(record(c, 844, 160).points).not.toEqual(a);
    expect(record(c, 844, 160, true).points).toEqual(still);
  });
});

describe('Ink open deck crew (#69)', () => {
  // The cutaway keeps both interior sets first, then the two open decks.
  function draw(c: Combat, selected?: Pirate, scale = .5, reduced = false) {
    const lens = new Lens();
    lens.resize(2 * 1820 * scale, 714 * scale, false);
    const boxes = layout('sea', lens.w, lens.h, lens, 0, true);
    boxes.forEach(anchorBay);
    const actors: Actor[] = [], lines: [number, number][] = [];
    const ctx = new Proxy({ lineTo: (x: number, y: number) => lines.push([x, y]) },
      { get: (o, k) => Reflect.get(o, k) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
    const before = JSON.stringify(c);
    const hidden = drawCrew(ctx, c, boxes, selected, c.elapsed, undefined, reduced, {
      place: a => actors.push(a), draw() {},
    });
    expect(JSON.stringify(c)).toBe(before);
    expect(new Set(actors.map(a => a.pirate.id)).size).toBe(actors.length);
    expect(actors.every(a => Number.isFinite(a.x) && Number.isFinite(a.y))).toBe(true);
    return { boxes, actors, lines, hidden };
  }

  it('draws an expanded battle without changing its outcome or random draws', () => {
    function play(render: boolean) {
      const rolls: number[] = [], next = seeded(61);
      const c = createCombat(makeExpandedShip(), false, () => {
        const roll = next(); rolls.push(roll); return roll;
      });
      const nell = c.player.crew[1];
      moveCrewById(c, nell.id, 'player', HELM);
      c.paused = false;
      for (let i = 0; i < 6000 && !c.result; i++) {
        if (i === 42) moveCrewById(c, nell.id, 'player', RAIL);
        if (render && (i < 90 || i % 31 === 0)) draw(c, nell, i % 2 ? .5 : 1, i % 3 === 0);
        advance(c, 1);
      }
      expect(c.result).not.toBeNull();
      expect(rolls.length).toBeGreaterThan(10);
      return { state: JSON.stringify(c), rolls };
    }
    expect(play(true)).toEqual(play(false));
  });

  it('puts the worker beside each fitting on both ships', () => {
    const c = createCombat(makeExpandedShip(6));
    c.enemy.crew[0].room = c.enemy.crew[0].destination = RIGGING;
    c.enemy.crew[1].room = c.enemy.crew[1].destination = RAIL;
    const { boxes, actors } = draw(c);
    for (const ship of ['player', 'enemy'] as const) for (const [id, x] of [[HELM, 157], [RIGGING, 300], [RAIL, 145]]) {
      const box = boxes[roomIndex(ship, id)];
      expect(box).toMatchObject({ index: id, enemy: ship === 'enemy' });
      const actor = actors.find(a => a.pirate.shipId === ship && a.pirate.room === id)!;
      expect(actor.x).toBeCloseTo(box.x + (ship === 'player' ? x : 450 - x) / 2);
      expect(actor.y).toBeCloseTo(box.feetY!);
      if (ship === 'player') expect(box.crewTargets.map(p => p.id)).toEqual([actor.pirate.id]);
    }
  });

  it.each(['player', 'enemy'] as const)('keeps the %s climb and preview on the hatch through zoom and redirection', ship => {
    const c = createCombat(makeExpandedShip());
    c.boarding.aiEnabled = false; c.paused = false;
    const p = c[ship].crew[0];
    p.room = p.destination = 2;
    moveCrewById(c, p.id, ship, HELM);
    let samples = 0;
    for (let tick = 0; tick <= 6; tick++) {
      const scale = tick < 4 ? .5 : 1;
      const { actors, boxes, lines } = draw(c, p, scale);
      const actor = actors.find(a => a.pirate === p)!;
      const upper = boxes[roomIndex(ship, HELM)], lower = boxes[roomIndex(ship, 2)];
      const hatch = lower.x + scale * (ship === 'player' ? 72 : 378);
      expect(lines.some(([x, y]) => Math.abs(x - hatch) < .01 && Math.abs(y - (upper.feetY! - 3)) < .01)).toBe(true);
      if (actor.y < lower.feetY! && actor.y > upper.feetY!) {
        expect(actor.x).toBeCloseTo(hatch);
        samples++;
      }
      if (tick === 6) {
        c.paused = true;
        moveCrewById(c, p.id, ship, 1);
        const held = draw(c, p, scale).actors.find(a => a.pirate === p)!;
        expect(held.x).toBeCloseTo(actor.x, 9);
        expect(held.y).toBeCloseTo(actor.y, 9);
      } else advance(c, 1);
    }
    expect(samples).toBeGreaterThan(2);
    c.paused = false; advance(c, 12);
    const { boxes, actors } = draw(c, p);
    expect(actors.find(a => a.pirate === p)!.y).toBeCloseTo(boxes[roomIndex(ship, 1)].feetY!);
  });

  it('returns the posted pirate to the wheel without a jump past the relief pirate', () => {
    const c = createCombat(makeExpandedShip());
    c.boarding.aiEnabled = false; c.paused = false;
    const rook = c.player.crew[0], kit = c.player.crew[3];
    rook.room = rook.destination = HELM;
    kit.room = kit.destination = 2;
    moveCrewById(c, kit.id, 'player', HELM);
    let last = draw(c, kit).actors.find(a => a.pirate === kit)!;
    for (let tick = 0; tick < 12; tick++) {
      advance(c, 1);
      const next = draw(c, kit).actors.find(a => a.pirate === kit)!;
      expect(Math.abs(next.x - last.x)).toBeLessThan(32);
      last = next;
    }
    expect(last.x).toBeCloseTo(draw(c).boxes[12].x + 157 / 2);
  });

  it('draws a recalled climber returning on the simulation clock, even without intervening frames', () => {
    function recall(render: boolean) {
      const c = createCombat(makeExpandedShip()), kit = c.player.crew[3];
      c.paused = false; c.boarding.aiEnabled = false;
      moveCrewById(c, kit.id, 'player', 2);
      const pose = () => draw(c, kit).actors.find(a => a.pirate === kit)!;
      advance(c, 8);
      const outward = render ? pose() : null;
      c.paused = true;
      moveCrewById(c, kit.id, 'player', HELM);
      if (outward) expect(pose()).toMatchObject({ x: outward.x, y: outward.y, action: 'walk' });
      c.paused = false;
      advance(c, 4);
      const midway = pose();
      expect(midway.action).toBe('walk');
      advance(c, 4);
      const arrived = pose();
      expect(arrived.action).toBe('idle');
      expect(arrived.y).toBeCloseTo(draw(c).boxes[12].feetY!);
      expect(midway.y).toBeGreaterThan(arrived.y);
      return [midway.x, midway.y, arrived.x, arrived.y];
    }
    expect(recall(true)).toEqual(recall(false));
  });

  it.each([[HELM, 2, 42], [RIGGING, 1, 26], [RIGGING, 1, 30]])(
    'holds position when turning from station %i back to room %i on tick %i', (target, origin, ticks) => {
    const c = createCombat(makeExpandedShip()), nell = c.player.crew[1];
    c.paused = false;
    moveCrewById(c, nell.id, 'player', target);
    const pose = () => draw(c, nell, 1).actors.find(a => a.pirate === nell)!;
    for (let i = 0; i < ticks; i++) { pose(); advance(c, 1); }
    const outward = pose();
    c.paused = true;
    expect(nell.room).toBe(origin);
    moveCrewById(c, nell.id, 'player', origin);
    const returning = pose();
    expect(returning.x).toBeCloseTo(outward.x, 9);
    expect(returning.y).toBeCloseTo(outward.y, 9);
  });

  it('keeps all positions finite when a worker turns back into a crowd', () => {
    const c = createCombat(makeExpandedShip(24));
    c.boarding.aiEnabled = false; c.paused = false;
    for (const p of c.player.crew) p.room = p.destination = HELM;
    const kit = c.player.crew[3];
    moveCrewById(c, kit.id, 'player', 2);
    advance(c, 6); draw(c, kit);
    moveCrewById(c, kit.id, 'player', HELM);
    draw(c, kit);
  });

  it('keeps the selected pirate and the worker visible among 24 people, also in reduced motion', () => {
    const c = createCombat(makeExpandedShip(24));
    for (const p of c.player.crew) p.room = p.destination = HELM;
    const selected = c.player.crew.at(-1)!;
    for (const reduced of [false, true]) {
      const { boxes, actors, hidden } = draw(c, selected, .5, reduced);
      const helm = roomIndex('player', HELM);
      expect(hidden[helm]).toBe(21);
      const shown = boxes[helm].crewTargets;
      expect(shown.map(a => a.id)).toEqual(expect.arrayContaining(['kit', selected.id]));
      expect(new Set(shown.map(a => a.x)).size).toBe(3);
      expect(actors.find(a => a.pirate.id === 'kit')!.x).toBeCloseTo(boxes[helm].x + 157 / 2);
    }
  });
});
