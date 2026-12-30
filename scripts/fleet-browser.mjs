// Plays fleet.html on a phone-sized screen. Run with an installed Playwright or PLAYWRIGHT_CORE. See docs/FLEET.md.
//   node scripts/fleet-browser.mjs [url] [--engines chromium,webkit]     CAPTURES=dir saves pictures
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const core = process.env.PLAYWRIGHT_CORE;
const playwright = core ? await import(core) : createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), flag = args.indexOf('--engines');
const engines = (flag >= 0 ? args.splice(flag, 2)[1] : 'webkit,chromium').split(',');
const url = new URL(args[0] || 'http://127.0.0.1:5173/skeleton-crew/fleet.html');
const ships = [['sloop', 3, 2, 4], ['brigantine', 4, 3, 6], ['frigate', 5, 4, 10], ['galleon', 7, 4, 14]];
const KEY = 'skeleton-crew.fleet-battle';

async function play(browser, name, [id, cols, rows, crew]) {
  const errors = [], context = await browser.newContext({ hasTouch: true, isMobile: name !== 'firefox', deviceScaleFactor: 2, reducedMotion: 'reduce',
    viewport: { width: 390, height: 844 }, storageState: { cookies: [], origins: [{ origin: url.origin, localStorage: [{ name: 'skeleton-crew.voyage', value: 'preserve' }] }] } });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
  page.setDefaultTimeout(9000);
  const settled = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
  const tap = async s => { await page.tap(s); await settled(); listed = true; };
  const size = async (width, height) => { await page.setViewportSize({ width, height }); await settled(); await settled(); };
  const text = s => page.textContent(s), pressed = s => page.getAttribute(s, 'aria-pressed');
  const selected = async s => assert.equal(await pressed(s), 'true', s);
  const snap = async n => { if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/${name}-${id}-${n}.png`, scale: 'css' }); };
  /** The battle as the page would save it. Pausing or hiding saves; here we ask through the same event. */
  const state = () => page.evaluate(key => { dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem(key)); }, KEY);
  const bay = (side, n) => `[data-side="${side}"][data-bay="${n}"]`;
  const centre = async s => { const b = await page.locator(s).boundingBox(); assert(b && b.width >= 44 && b.height >= 44, 'Unreachable ' + s); return [b.x + b.width / 2, b.y + b.height / 2]; };
  // The page takes a tap on the deck within 0.4 s of one that closed a list, at the same spot, for the rest of a double tap.
  let listed = false;
  const touch = async s => { if (listed) await page.waitForTimeout(420); listed = false; await page.touchscreen.tap(...await centre(s)); await settled(); };
  /** A slow drag pans. A quick one is a swipe to the other ship, and some engines send thirty moves in no time. */
  const drag = async (from, to, steps = 12) => { await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...to, { steps }); await page.waitForTimeout(430); await page.mouse.up(); await settled(); };
  const check = async () => {
    const issues = await page.evaluate(() => [...document.querySelectorAll('main button:not([data-bay])')].filter(b => {
      if (!b.getClientRects().length || b.closest('#guns')) return false;
      // On a phone innerWidth grows with whatever sticks out, so ask for the screen itself.
      const r = b.getBoundingClientRect();
      return r.width < 43.98 || r.height < 43.98 || r.left < -.1 || r.right > visualViewport.width + .1 || (b.closest('#helm') && b.scrollWidth > b.clientWidth) || r.top < -.1 || r.bottom > innerHeight + .1
        || !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }).map(b => b.id || b.textContent));
    assert.deepEqual(issues, [], JSON.stringify(page.viewportSize()) + ' ' + id);
  };

  url.searchParams.set('ship', id);
  await page.goto(url.href);
  await page.waitForSelector('#turn');
  assert(!await page.isVisible('#sea'), 'Portrait shows the battle');
  await size(844, 390);
  await selected('#wide'); await selected('#pause'); await check(); await snap('sea');

  // Every space on both ships can be reached, one deck at a time, and looking changes nothing.
  const before = JSON.stringify(await state());
  for (const [side, button] of [[0, '#home'], [1, '#enemy']]) {
    await tap(button); await selected(button);
    const plan = await page.evaluate(s => document.querySelectorAll(`[data-side="${s}"]`).length, side), decks = await page.locator('#decks button').count(), wide = plan / decks;
    for (let row = 0; row < decks; row++) {
      await tap(`[data-deck="${row}"]`); await selected(`[data-deck="${row}"]`);
      for (let col = 0; col < wide; col++) {
        const s = bay(side, row * wide + col);
        for (let i = 0; i < 6; i++) {
          const box = await page.locator(s).isVisible() && await page.locator(s).boundingBox();
          if (box && box.width >= 44 && box.height >= 44) break;
          const sea = await page.locator('#sea').boundingBox(), y = sea.y + sea.height / 2, forward = (side === 0) === (col > wide / 2);
          await drag([sea.x + sea.width / 2, y], [sea.x + sea.width / 2 + (forward ? -240 : 240), y], 30);
        }
        await centre(s);
      }
    }
  }
  if (id === 'galleon') assert.equal(await page.locator('[data-side="0"]').count(), 28);
  assert.equal(JSON.stringify(await state()), before, 'Looking around changed the battle');

  // The whole crew is listed. One of them can be found, followed and sent, then recalled.
  await tap('#wide'); await tap('#crew');
  assert.equal(await page.locator('[data-mate]').count(), crew);
  await tap('[data-mate="kit"]'); await check(); await snap('chosen'); await tap('#locate'); await selected('#locate');
  await tap(`[data-deck="${rows - 1}"]`);
  const visible = await page.evaluate(() => [...document.querySelectorAll('[data-side="0"]:not([hidden])')].map(b => Number(b.dataset.bay)));
  const goal = visible.filter(n => n >= cols * (rows - 1)).at(0);
  await touch(bay(0, goal)); assert.match(await text('#notice'), /helm · Tap again/); await touch(bay(0, goal));
  assert.match(await text('#duty'), /→ .+ \d+s/);
  assert.equal((await state()).player.crew.find(p => p.id === 'kit').destination, goal);
  await tap('#post'); await tap('#recall'); assert.equal((await state()).player.crew.find(p => p.id === 'kit').destination, 0);
  // A space can become someone's own post, and all hands go back to it.
  await touch(bay(0, goal)); await touch(bay(0, goal)); await tap('#post'); await tap('#keep');
  assert.equal((await state()).player.crew.find(p => p.id === 'kit').post, goal);
  await tap('#clear'); await tap('#posts'); assert.equal((await state()).player.crew.find(p => p.id === 'kit').destination, goal);

  // Several people take one order. Leaving the wheel needs a second tap, and only one person can hold it.
  await tap('#crew'); await tap('#several');
  if (crew > 6) { await page.fill('#find', 'nel'); assert.equal(await page.locator('[data-mate]').count(), 1); await page.fill('#find', ''); }
  await page.selectOption('#where', '0'); await settled(); await tap('#shown');
  const group = (await state()).player.crew.filter(p => p.room < cols).map(p => p.id);
  assert.equal(await page.locator('[data-mate][aria-pressed="true"]').count(), group.length);
  await snap('group'); await tap('#use'); await check();
  // A whole company's names fit the card, on the narrowest screens too.
  for (const [w, h] of [[568, 320], [667, 320], [844, 390]]) { await size(w, h); await check(); }
  await tap(`[data-deck="${rows - 1}"]`);
  const crewAt = async () => (await state()).player.crew.filter(p => group.includes(p.id)).map(p => p.destination);
  const spot = await page.evaluate(() => [...document.querySelectorAll('[data-side="0"]:not([hidden])')].map(b => Number(b.dataset.bay)).at(-1)), held = await crewAt();
  await touch(bay(0, spot));
  if (held.includes(0)) { assert.match(await text('#notice'), /helm · Tap again/); assert.deepEqual(await crewAt(), held); await touch(bay(0, spot)); }
  assert((await crewAt()).every(n => n === spot), 'Someone was left out'); await snap('sent');
  await tap('[data-deck="0"]');
  for (let i = 0; i < 4 && !await page.isVisible(bay(0, 0)); i++) { const sea = await page.locator('#sea').boundingBox(); await drag([sea.x + 200, sea.y + 90], [sea.x + 440, sea.y + 90], 30); }
  await touch(bay(0, 0)); assert.equal((await crewAt()).filter(n => n === 0).length, 1, 'Two at the wheel');
  // Calling back whoever took the wheel asks once more, on the button that was pressed.
  await tap('#post'); await tap('#recall');
  if (await page.isVisible('dialog')) { assert.match(await text('#recall'), /again/); await tap('#recall'); }
  assert(!await page.isVisible('dialog')); await tap('#clear');

  // A drag that starts and ends over rooms never aims. A tap does, once.
  await tap('#aim'); await selected('#enemy');
  const aimed = (await state()).target, rooms = await page.evaluate(() => [...document.querySelectorAll('[data-side="1"][aria-label^="Target"]:not([hidden])')].map(b => Number(b.dataset.bay)));
  const other = rooms.find(n => n !== aimed);
  const [x, y] = await centre(bay(1, other));
  await drag([x, y], [x + 60, y + 20]);
  assert.equal((await state()).target, aimed); assert(await page.isVisible('#guns'), 'Aim was dropped');
  // Turning the phone waits, then carries on in the same place.
  const paused = JSON.stringify(await state());
  await size(390, 844); assert(await page.isVisible('#turn')); await size(844, 390);
  assert(await page.isVisible('#guns')); assert.equal(JSON.stringify(await state()), paused);
  await touch(bay(1, other));
  assert.equal((await state()).target, other); assert(!await page.isVisible('#guns'));
  if (await page.evaluate(() => JSON.parse(localStorage.getItem('skeleton-crew.fleet-battle')).player.guns.length) > 1) {
    await tap('#aim'); await tap('#guns [data-gun]:not([data-gun="all"])'); await touch(bay(1, aimed));
    const s = await state();
    assert.equal(s.player.guns[0].aim, aimed); assert.equal(s.target, other);
    assert(s.player.guns.slice(1).every(g => g.aim === null), 'More than one gun moved');
  }

  // Power, within the six points.
  await tap('#power'); await tap('[data-change="-1"]:enabled');
  const more = page.locator('[data-change="1"]:enabled').last(), system = await more.getAttribute('data-power'), had = (await state()).player.power[system];
  await more.tap(); await settled(); assert.equal((await state()).player.power[system], had + 1); await tap('#done');
  assert.equal(Object.values((await state()).player.power).reduce((a, b) => a + b), 6);

  // The wheel: nobody steers until someone is there. The ships close on one shared gap, whatever the camera shows.
  await tap('#wheel');
  const manned = (await state()).player.crew.some(p => p.room === 0 && p.travel === 0);
  assert.equal(await page.isDisabled('[data-helm="close"]'), !manned, 'Only a manned wheel takes orders'); await tap('#back');
  await tap('#posts'); await tap('#crew'); await tap('[data-mate="kit"]'); await tap('#home'); await tap('[data-deck="0"]');
  for (let i = 0; i < 4 && !await page.isVisible(bay(0, 0)); i++) { const sea = await page.locator('#sea').boundingBox(); await drag([sea.x + 200, sea.y + 90], [sea.x + 440, sea.y + 90], 30); }
  await touch(bay(0, 0)); await tap('#clear'); await tap('#pause');
  await page.waitForFunction(() => { dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem('skeleton-crew.fleet-battle')).player.crew.find(p => p.id === 'kit').room === 0; }, null, { timeout: 15000 });
  await tap('#wheel'); await page.waitForSelector('[data-helm="close"]:enabled'); await tap('#pause'); await check(); await tap('[data-helm="evade"]'); await selected('[data-helm="evade"]');
  assert.equal((await state()).helm.orders.player, 'evade'); await snap('helm');
  await tap('[data-helm="maintain"]'); await tap('#back');

  // A finger held on a room while the camera follows someone still means that room.
  await tap('#crew'); await tap('[data-mate="kit"]'); await tap('[data-deck="0"]');
  const far = await page.evaluate(() => [...document.querySelectorAll('[data-side="0"]:not([hidden])')].map(b => Number(b.dataset.bay)).at(-1));
  await touch(bay(0, far)); if (/Tap again/.test(await text('#notice'))) await touch(bay(0, far));
  await tap('#locate'); await tap('#pause'); await page.waitForTimeout(500);
  const still = await page.evaluate(async () => {
    const sea = document.querySelector('#sea'), r = sea.getBoundingClientRect(), at = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    const under = () => Number([...document.querySelectorAll('[data-side="0"]:not([hidden])')].find(b => { const q = b.getBoundingClientRect(); return at.x > q.x && at.x < q.right && at.y > q.y && at.y < q.bottom; })?.dataset.bay ?? -1);
    const fire = type => sea.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, clientX: at.x, clientY: at.y }));
    sea.setPointerCapture = () => {};
    const down = under(); fire('pointerdown'); await new Promise(done => setTimeout(done, 200)); const up = under(); fire('pointerup'); return { down, up };
  });
  assert.equal(still.down, still.up, 'The deck moved under a finger');
  await tap('#pause'); await tap('#clear'); await tap('#posts');

  // Send a boarder and watch from Sea. The view stays where the captain left it.
  await tap('#crew'); await tap('[data-mate="nell"]'); await tap('#board'); await selected('#enemy');
  const goalRoom = await page.evaluate(() => Number(document.querySelector('[data-side="1"][aria-label^="Board"]:not([hidden])').dataset.bay));
  await touch(bay(1, goalRoom)); await tap('#clear'); await tap('#wide');
  await tap('#pause');
  const nell = async () => (await state()).player.crew.find(p => p.id === 'nell');
  const until = async (what, test, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { const p = await nell(); if (test(p)) return p; await page.waitForTimeout(150); } assert.fail('Never ' + what); };
  await until('crossed', p => p.transit?.phase === 'crossing'); await selected('#wide'); await snap('crossing');
  await until('landed', p => p.shipId === 'enemy' || p.health === 0); await selected('#wide');
  await tap('#pause');

  // Reload: the same battle comes back paused, and the voyage was never touched.
  const left = await state();
  await page.reload(); await page.waitForSelector('#fleet svg'); await settled();
  await selected('#pause');
  const back = await state(); assert.deepEqual(back, left);
  for (const [w, h] of [[480, 300], [568, 320], [667, 320], [740, 323], [844, 390], [932, 430], [1024, 768]]) {
    await size(w, h); await check(); await tap('#home'); await check(); await tap('#enemy'); await check();
    await tap('#crew'); await tap('[data-mate]'); await check(); await tap('#clear'); await tap('#aim'); await check(); await tap('#cancel'); await tap('#wheel'); await check(); await tap('#back'); await tap('#wide'); await check();
  }
  // Looking in a second tab does not take the battle from this one.
  const look = await context.newPage(); await look.setViewportSize({ width: 844, height: 390 }); await look.goto(url.origin + url.pathname); await look.waitForSelector('#fleet svg');
  await look.evaluate(() => dispatchEvent(new Event('pagehide'))); await look.close();
  await tap('#pause'); await page.waitForTimeout(500); await tap('#pause'); assert((await state()).elapsed > back.elapsed, 'A second tab stopped this one saving');
  // A keyboard that opens a room stays among the rooms.
  await tap('#home'); await page.locator('[data-side="0"]:not([hidden])').first().focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  assert(await page.evaluate(() => document.activeElement.id === 'sea' || document.activeElement.dataset.side === '0'), 'Focus left the ship'); await tap('#wide');
  // An old address or an old tab never replaces the battle in progress.
  const other2 = ships.find(ship => ship[0] !== id)[0], address = new URL(url); address.searchParams.set('ship', other2);
  const tab = await context.newPage(); await tab.setViewportSize({ width: 844, height: 390 }); tab.setDefaultTimeout(9000); await tab.goto(address.href); await tab.waitForSelector('#stay');
  assert.equal(await tab.evaluate(key => JSON.parse(localStorage.getItem(key)).player.hullClass, KEY), id);
  await tab.tap(`dialog [data-ship="${other2}"]`); await tab.waitForTimeout(150);
  await tab.evaluate(() => dispatchEvent(new Event('pagehide')));
  // WebKit tells the other tab about a write a moment later. What matters is what the old tab does once it knows.
  await page.waitForFunction(([key, hull]) => JSON.parse(localStorage.getItem(key))?.player.hullClass === hull, [KEY, other2], { polling: 50 });
  assert.equal((await state()).player.hullClass, other2, 'An old tab wrote over a newer battle'); await tab.close();
  await tap('#help'); await tap('#reset'); await tap('#confirm'); await selected('#wide');
  const fresh = await state(); assert.equal(fresh.elapsed, 0);
  // A loaded harpoon: change the shot, fire, hold the other ship and let her go.
  // Her own hook is not ready, or a raid on a slow machine would put Cut line where Let go is.
  fresh.player.harpoons[0].charge = 1; fresh.boarding.hooks.enemy.cooldown = 12;
  await page.evaluate(([key, save]) => { addEventListener('pagehide', e => e.stopImmediatePropagation(), { capture: true }); localStorage.setItem(key, save); }, [KEY, JSON.stringify(fresh)]);
  await page.reload(); await page.waitForSelector('#fleet svg'); await settled();
  await tap('#aim'); await tap('#load'); assert.equal((await state()).player.ammo, 'chain'); assert.match(await text('[data-iron]'), /Ready/);
  await tap('[data-iron]'); assert((await state()).player.harpoons[0].shot, 'The harpoon stayed aboard'); await tap('#cancel'); await tap('#pause');
  await page.waitForFunction(key => { dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem(key)).player.harpoons[0].line !== null; }, KEY); await tap('#pause');
  await tap('#wide'); await snap('harpoon'); await tap('#wheel'); await check(); await tap('#let-go'); assert.equal((await state()).player.harpoons[0].line, null); await tap('#back');
  // Held by an enemy harpoon with our own hook out. Cutting leaves our party alone, and nothing can call them off meanwhile.
  const load = async save => {
    await page.evaluate(([key, save]) => { addEventListener('pagehide', e => e.stopImmediatePropagation(), { capture: true }); localStorage.setItem(key, save); }, [KEY, JSON.stringify(save)]);
    await page.reload(); await page.waitForSelector('#fleet svg'); await settled();
  };
  const caught = structuredClone(fresh), hand = caught.player.crew.find(p => p.id === 'nell'), mate = caught.player.crew.find(p => p.id !== 'nell' && p.id !== 'kit'), rail = cols - 1;
  Object.assign(caught.enemy.harpoons[0], { charge: 0, line: 1 }); caught.helm.gap = 300; caught.helm.wheel.player = 'kit'; caught.helm.steering.player = true;
  for (const [p, room] of [[caught.player.crew.find(p => p.id === 'kit'), 0], [mate, 0], [hand, rail]]) Object.assign(p, { room, destination: room, travel: 0 });
  hand.transit = { originShip: 'player', originRoom: rail, destinationShip: 'enemy', destinationRoom: 0, phase: 'attachment', remaining: 1.5, retreat: false };
  Object.assign(caught.boarding.hooks.player, { queue: ['nell'], line: { by: 'nell', age: .5, next: 0 } });
  await load(caught); assert.equal((await state()).boarding.hooks.player.line.by, 'nell', 'The edited save was refused');
  await tap('#alerts [data-line="yes"]'); assert.equal(await text('#cut'), 'Cut theirs');
  for (const [w, h] of [[568, 320], [667, 320], [844, 390]]) { await size(w, h); await check(); }
  await tap('#cut'); assert.match(await text('#notice'), /Cutting their harpoon line/); assert.equal(await text('#cut'), 'Cutting 4s'); assert(await page.isDisabled('#cut'));
  const out = await state(); assert.equal(out.enemy.harpoons[0].cut, 0); assert.equal(out.player.crew.find(p => p.id === 'nell').transit.phase, 'attachment', 'Our own party was called off'); await snap('cutting');
  // The wheel changes hands in the pause. The new hand starts again at once, and keeps at it when the clock runs.
  await tap('#back'); await tap('#crew'); await tap('[data-mate="kit"]'); await tap('#home'); await tap(`[data-deck="${rows - 1}"]`);
  const below = await page.evaluate(n => [...document.querySelectorAll('[data-side="0"]:not([hidden])')].map(b => Number(b.dataset.bay)).find(b => b >= n), cols * (rows - 1));
  await touch(bay(0, below)); if (/Tap again/.test(await text('#notice'))) await touch(bay(0, below));
  await tap('#clear'); await tap('#wheel'); assert.equal(await text('#cut'), 'Cut theirs'); await tap('#cut'); await tap('#pause'); await page.waitForTimeout(700); await tap('#pause');
  const worked = await state(); assert.equal(worked.helm.wheel.player, mate.id); assert(worked.enemy.harpoons[0].cut > 0, 'The cut was thrown away');
  // With nothing of theirs left, the same button cuts our own line and says whose it is.
  caught.enemy.harpoons[0].line = null; await load(caught);
  await tap('#wheel'); assert.equal(await text('#cut'), 'Cut ours'); await tap('#cut'); assert.match(await text('#notice'), /This calls Nell back.*Tap again/s);
  assert((await state()).player.crew.find(p => p.id === 'nell').transit, 'One tap called off our own party');
  await tap('#cut'); assert.match(await text('#notice'), /Our line is cut · Nell turns back/);
  assert.equal((await state()).player.crew.find(p => p.id === 'nell').transit, null);
  // Those aboard the Black Fin did not go down with the ship that sank.
  delete hand.transit; Object.assign(hand, { shipId: 'enemy', room: rail, destination: rail, transit: null }); caught.boarding.hooks.player = structuredClone(fresh.boarding.hooks.player);
  Object.assign(caught.player, { hull: .5, ward: 0, power: { cannons: 0, ward: 0, sails: 0, pumps: 0 } }); for (const g of caught.enemy.guns) g.charge = .97; await load(caught);
  assert.equal((await state()).player.hull, .5, 'The edited save was refused');
  await tap('#pause'); await page.waitForSelector('#result:not([hidden])', { timeout: 40000 }); assert.equal(await text('#ashore'), 'Nell is lost aboard the Black Fin'); await snap('ashore');
  assert.equal(await page.evaluate(() => localStorage.getItem('skeleton-crew.voyage')), 'preserve');
  assert.deepEqual(errors, []);
  await context.close();
}

for (const name of engines) {
  const browser = await playwright[name].launch();
  try {
    await Promise.all(ships.map(ship => play(browser, name, ship)));
    console.log(name, 'passed on all four ships: every space, orders, aiming, power, boarding, harpoons, cutting lines, rotation, reload and seven screen sizes');
  } finally { await browser.close(); }
}
