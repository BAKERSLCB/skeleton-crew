// Contact sheets for every room and state on the four hulls. Start the dev
// server first. See docs/FLEET-ROOMS.md.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_CORE || 'playwright');
const output = process.env.CAPTURES || 'work/fleet-rooms';
const base = new URL(process.argv[2] || 'http://127.0.0.1:5173/skeleton-crew/horizon.html');
assert(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname));
await mkdir(output, { recursive: true });
const browser = await chromium.launch();

async function sheets() {
  const { drawBays } = await import('./src/explore/bays.ts');
  const { drawHull } = await import('./src/explore/hull.ts');
  const { drawBehind, drawFront } = await import('./src/explore/bay-live.ts');
  const { bayState } = await import('./src/explore/bay-state.ts');
  const { landmark, plateAt } = await import('./src/explore/landmarks.ts');
  const { fleet, opponent } = await import('./src/horizon/fleet.ts');
  const { hand } = await import('./src/decks/props.ts');
  const { W, H, labels } = await import('./src/explore/ships.ts');
  const [kestrel, wayward, tempest, crownfall] = fleet;
  const time = 1.3, feet = 193.12;
  const stand = { sails: -367, ward: -305, pumps: -295, quarters: -339, cargo: 173 };
  const context = (w, h) => {
    const c = document.createElement('canvas').getContext('2d');
    c.canvas.width = w; c.canvas.height = h;
    c.lineJoin = c.lineCap = 'round';
    return c;
  };
  const baked = new Map();
  const hull = (ship, landmarks) => {
    const key = ship.name + ship.id + landmarks;
    if (!baked.has(key)) {
      const c = context(ship.cols * W + 470, ship.rise + ship.decks * H + 120);
      c.translate(235, ship.rise);
      drawHull(c, ship);
      drawBays(c, ship, { live: true, landmarks });
      baked.set(key, c.canvas);
    }
    return baked.get(key);
  };
  const crew = (c, ship, bay, kind = 5, offset = 0) => {
    const at = stand[bay.kind] ?? 158;
    hand(c, bay.col * W + Math.abs(at) + offset, (bay.row - 1) * H + feet, .89 * Math.sign(at), time, kind, !!ship.enemy);
  };
  // The same three calls the battle makes, for one bay or for all of them.
  const scene = (c, ship, rooms, stateOf, { landmarks = true, t = time, quiet = false } = {}) => {
    c.drawImage(hull(ship, landmarks), -235, -ship.rise);
    const states = rooms.map(b => bayState(stateOf(b)));
    rooms.forEach((b, i) => drawBehind(c, ship, b, states[i], t, quiet, { landmarks }));
    rooms.forEach((b, i) => { if (states[i].staffed) crew(c, ship, b, [5, 4, 2, 6, 3, 0][b.id % 6]); });
    rooms.forEach((b, i) => drawFront(c, ship, b, states[i], t, quiet));
  };
  const out = {};
  const text = (c, s, x, y, color = '#fff0bf', size = 15) => {
    c.fillStyle = color; c.font = '650 ' + size + 'px system-ui'; c.textBaseline = 'middle'; c.fillText(s, x, y);
  };
  function grid(name, columns, rows, scale = .6) {
    const cw = Math.round(W * scale) + 8, left = 104;
    // Leave room above the open deck for flags.
    const lift = row => row.cells.some(cell => cell && !cell.bay.row) ? 88 : 12;
    const height = row => Math.round((H + lift(row) + 2) * scale) + 8;
    const c = context(left + cw * columns.length, rows.reduce((sum, row) => sum + height(row), 26));
    let top = 26;
    c.fillStyle = '#061628'; c.fillRect(0, 0, c.canvas.width, c.canvas.height);
    columns.forEach((s, i) => text(c, s, left + i * cw + 6, 14));
    rows.forEach(row => {
      const ch = height(row);
      text(c, row.name, 8, top + ch / 2, '#9ae3cd', 14);
      row.cells.forEach((cell, i) => {
        if (!cell) return;
        const { ship, bay, state, ...more } = cell;
        c.save();
        c.translate(left + i * cw, top);
        c.beginPath(); c.rect(0, 0, cw - 8, ch - 8); c.clip();
        c.fillStyle = '#16405a'; c.fillRect(0, 0, cw, ch);
        c.scale(scale, scale);
        if (ship.enemy) { c.translate(W, 0); c.scale(-1, 1); }
        c.translate(-bay.col * W, (1 - bay.row) * H + lift(row));
        scene(c, ship, [bay], () => state, more);
        c.restore();
      });
      top += ch;
    });
    out[name] = c.canvas.toDataURL();
  }
  const kinds = Object.keys(labels);
  const find = kind => [crownfall, tempest, wayward, kestrel].flatMap(ship =>
    ship.rooms.filter(b => b.kind === kind).map(bay => ({ ship, bay })))[0];
  const states = {
    Intact: {}, Occupied: { staffed: true }, Worn: { health: 65, staffed: true }, Broken: { health: 35 },
    Wrecked: { health: 10 }, Burning: { fire: .7, health: 80, staffed: true },
    Flooded: { water: .45, breach: .7, staffed: true }, Captured: { captured: true },
  };
  for (const [name, part] of [['rooms-a', kinds.slice(0, 8)], ['rooms-b', kinds.slice(8)]])
    grid(name, Object.keys(states), part.map(kind => ({ name: labels[kind],
      cells: Object.values(states).map(state => ({ ...find(kind), state, landmarks: false })) })));

  const repeated = kinds.filter(k => crownfall.rooms.filter(b => b.kind === k).length > 1);
  grid('repeats-crownfall', ['I', 'II', 'III'], repeated.map(kind => ({ name: labels[kind],
    cells: crownfall.rooms.filter(b => b.kind === kind).map(bay => ({ ship: crownfall, bay, state: {} })) })));
  for (const kind of repeated) crownfall.rooms.filter(b => b.kind === kind).forEach((b, i) => {
    if (landmark(crownfall, b).ordinal !== i + 1) throw Error('Landmarks out of order');
  });
  // The same rooms in trouble. Every number and keepsake has to survive it.
  const trials = { Broken: { health: 35 }, Wrecked: { health: 10 }, Leaking: { breach: 1 }, Captured: { captured: true } };
  for (const [name, pair] of [['repeats-damaged', ['Broken', 'Wrecked']], ['repeats-trouble', ['Leaking', 'Captured']]])
    grid(name, pair.flatMap(p => ['I', 'II', 'III'].map(n => p + ' ' + n)), repeated.map(kind => ({ name: labels[kind],
      cells: pair.flatMap(p => [0, 1, 2].map(n => {
        const bay = crownfall.rooms.filter(b => b.kind === kind)[n];
        return bay && { ship: crownfall, bay, state: trials[p] };
      })) })));
  const face = (ship, bay, state) => {
    const c = context(W, H);
    c.translate(-bay.col * W, (1 - bay.row) * H);
    scene(c, ship, [bay], () => state);
    return c.getImageData(plateAt(bay.kind) - 18, 3, 36, 28).data;
  };
  // Damaged rooms are painted on a coarser canvas, so soft edges may shift a little.
  const spoilt = (a, b) => {
    let n = 0;
    for (let i = 0; i < a.length; i += 4) if (Math.max(...[0, 1, 2].map(k => Math.abs(a[i + k] - b[i + k]))) > 100) n++;
    return n / (a.length / 4);
  };
  for (const ship of [...fleet, opponent(crownfall)]) for (const bay of ship.rooms) {
    if (!bay.row || !landmark(ship, bay).plate) continue;
    const clean = face(ship, bay, {});
    for (const [name, state] of Object.entries({ ...trials, Burning: { fire: 1 }, Everything: { health: 10, breach: 1, fire: 1, captured: true } }))
      if (spoilt(face(ship, bay, state), clean) > .02) throw Error(ship.name + ' ' + bay.kind + ' ' + bay.id + ' lost its plate: ' + name);
  }

  const of = (ship, kind, n = 0) => ({ ship, bay: ship.rooms.filter(b => b.kind === kind)[n] });
  const foe = opponent(crownfall), brig = opponent(tempest);
  const row = (name, room, list) => ({ name, cells: list.map(state => ({ ...room, state })) });
  const guns = [{ charge: 0, recoil: .03 }, { charge: 0, recoil: .3 }, { charge: .3 }, { charge: .8 }, { charge: 1 }, { charge: .3, powered: false }];
  grid('machines', ['1', '2', '3', '4', '5', '6'], [
    row('Gun', of(tempest, 'cannons'), guns.map(s => ({ ...s, staffed: true }))),
    row('Deck gun', of(tempest, 'deckgun'), guns.map(s => ({ ...s, staffed: true }))),
    row('Ward', of(tempest, 'ward'), [1, .6, .3, .08, 0, 0].map((ward, i) => ({ ward, staffed: i !== 5, health: i === 5 ? 30 : 100 }))),
    row('Pumps', of(tempest, 'pumps'), [{}, { water: .15 }, { water: .4 }, { powered: false }, { water: .4, powered: false }, { water: .8, health: 40 }]),
    row('Leaks', of(crownfall, 'pumps'), [{ breach: .1 }, { breach: .4 }, { breach: 1 }, { breach: 1, water: .2 }, { breach: 1, water: .5 }, { breach: 1, health: 10 }]),
    row('Sails', of(tempest, 'sails'), [{ staffed: true }, { powered: false }, { health: 60, mending: true, staffed: true }, { health: 30, mending: true, staffed: true }, { captured: true }, { health: 10 }]),
    { name: 'Sick bay', cells: [
      { ...of(kestrel, 'quarters'), state: { healing: true } }, { ...of(wayward, 'quarters'), state: {} },
      { ...of(tempest, 'infirmary'), state: { healing: true } }, { ...of(tempest, 'infirmary'), state: { fire: .3 } },
      { ...of(tempest, 'quarters'), state: { healing: true } }, { ...of(foe, 'infirmary'), state: { healing: true } } ] },
    { name: 'Enemy', cells: [
      { ...of(brig, 'quarters'), state: { healing: true } }, { ...of(brig, 'ward'), state: { ward: .5 } },
      { ...of(foe, 'cannons', 1), state: { staffed: true } }, { ...of(foe, 'cannons'), state: { captured: true } },
      { ...of(foe, 'cargo', 1), state: { breach: 1, water: .2 } }, { ...of(foe, 'pumps'), state: { fire: 1 } } ] },
  ]);

  // A busy fight at the size a phone shows it, with every label off.
  const trouble = {
    2: { charge: 0, recoil: .1, staffed: true }, 3: { health: 40 }, 8: { health: 65, staffed: true },
    9: { staffed: true }, 11: { charge: .3, staffed: true }, 12: { fire: .7, health: 60 }, 13: { ward: .25, staffed: true },
    14: { captured: true }, 15: { healing: true, staffed: true }, 16: { health: 10 }, 18: { ward: 0 }, 20: { health: 30, mending: true, staffed: true },
    22: { staffed: true }, 23: { water: .3, breach: .8 }, 24: { water: .55, staffed: true }, 25: { water: .1 }, 27: { powered: false, water: .4 },
  };
  for (const [w, h] of [[844, 390], [667, 320]]) for (const zoom of ['ship', 'deck']) {
    const c = context(w * 2, h * 2);
    c.fillStyle = '#16405a'; c.fillRect(0, 0, w * 2, h * 2);
    const scale = zoom === 'ship' ? w / (7 * W + 60) : h / (H * 2.5);
    c.scale(2 * scale, 2 * scale);
    c.translate(zoom === 'ship' ? 30 : -W * 1.05, zoom === 'ship' ? h / scale - 3 * H - 60 : -H * .55);
    scene(c, crownfall, crownfall.rooms, b => trouble[b.id] ?? {});
    out['crownfall-' + zoom + '-' + w] = c.canvas.toDataURL();
  }
  return out;
}

try {
  const page = await browser.newPage();
  await page.goto(base.href);
  const [first, again] = [await page.evaluate(sheets), await page.evaluate(sheets)];
  const manifest = {};
  for (const [name, uri] of Object.entries(first)) {
    assert.equal(uri, again[name], name + ' changed between two runs');
    const png = Buffer.from(uri.split(',')[1], 'base64');
    manifest[name + '.png'] = createHash('sha256').update(png).digest('hex');
    await writeFile(output + '/' + name + '.png', png);
  }
  await writeFile(output + '/manifest.json', JSON.stringify(manifest, null, 2) + '\n');
  console.log(Object.keys(manifest).length, 'sheets exported to', output);
} finally {
  await browser.close();
}
