// Plays fleet.html on a phone-sized screen. Run with an installed Playwright or PLAYWRIGHT_CORE. See docs/FLEET.md.
//   node scripts/fleet-browser.mjs [url] [--engines chromium,webkit] [--edges | --raid]     CAPTURES=dir saves pictures
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { touchOrders } from './fleet-touch.mjs';
import { playRaid } from './fleet-raid.mjs';
const core = process.env.PLAYWRIGHT_CORE;
const playwright = core ? await import(core) : createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), flag = args.indexOf('--engines');
const engines = (flag >= 0 ? args.splice(flag, 2)[1] : 'webkit,chromium').split(',');
const edges = args.includes('--edges');
if (edges) args.splice(args.indexOf('--edges'), 1);
const raids = args.includes('--raid');
if (raids) args.splice(args.indexOf('--raid'), 1);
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
  const tap = async s => { await page.tap(s); await settled(); afterButton = s.includes('data-mate') || s === '#use' ? 620 : 420; };
  const size = async (width, height) => { await page.setViewportSize({ width, height }); await settled(); await settled(); };
  const text = s => page.textContent(s), pressed = s => page.getAttribute(s, 'aria-pressed');
  const selected = async s => assert.equal(await pressed(s), 'true', s);
  const snap = async n => { if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/${name}-${id}-${n}.png`, scale: 'css' }); };
  /** The battle as the page would save it. Pausing or hiding saves; here we ask through the same event. */
  const state = () => page.evaluate(key => { dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem(key)); }, KEY);
  const bay = (side, n) => `[data-side="${side}"][data-bay="${n}"]`;
  const centre = async s => { const b = await page.locator(s).boundingBox(); assert(b && b.width >= 44 && b.height >= 44, 'Unreachable ' + s); return [b.x + b.width / 2, b.y + b.height / 2]; };
  // Let the guard against a second tap through a closing menu expire before ordering at the same spot.
  let afterButton = 0;
  const touch = async (s, label = false) => {
    if (afterButton) await page.waitForTimeout(afterButton);
    afterButton = 0;
    const point = await centre(s);
    if (label) {
      // In an occupied room the centre can be someone's body. Tap the printed destination.
      const b = await page.locator(s).boundingBox();
      const left = /to (?:Sails|Ward|Pumps|Quarters)/.test(await page.getAttribute(s, 'aria-label'));
      point[0] = b.x + (left ? 21 : b.width - 21); point[1] = b.y + 13;
    }
    await page.touchscreen.tap(...point); await settled();
  };
  /** A slow drag pans. A quick one is a swipe to the other ship, and some engines send thirty moves in no time. */
  const drag = async (from, to, steps = 12) => { await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...to, { steps }); await page.waitForTimeout(430); await page.mouse.up(); await settled(); };
  const check = async () => {
    const issues = await page.evaluate(() => [...document.querySelectorAll('main button:not([data-bay])')].flatMap(b => {
      if (!b.getClientRects().length) return [];
      // On a phone innerWidth grows with whatever sticks out, so ask for the screen itself.
      const r = b.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      if (r.width >= 43.98 && r.height >= 43.98 && r.left >= -.1 && r.right <= visualViewport.width + .1 &&
        r.top >= -.1 && r.bottom <= innerHeight + .1 && (!b.closest('#helm') || b.scrollWidth <= b.clientWidth) && b.contains(hit)) return [];
      return [{ button: b.id || b.textContent, box: r.toJSON(), viewport: [visualViewport.width, innerHeight],
        widths: [b.clientWidth, b.scrollWidth], hit: hit?.closest('button')?.id || hit?.id || hit?.nodeName || 'outside' }];
    }));
    if (issues.length) await snap('blocked-control');
    assert.deepEqual(issues, [], JSON.stringify(page.viewportSize()) + ' ' + id);
  };

  // Only this fight opens straight on a ship. The next engine needs the original ship menu for the raid.
  const fight = new URL(url);
  fight.searchParams.set('ship', id); fight.searchParams.set('plan', 'board');
  await page.goto(fight.href);
  await page.waitForSelector('#turn');
  assert(!await page.isVisible('#sea'), 'Portrait shows the battle');
  await size(844, 390);
  await selected('#wide'); await selected('#pause'); await check(); await snap('sea');
  assert.match(await text('#intent'), /Closing to board|Wants to board/);

  // Every space on both ships can be reached, one deck at a time, and looking changes nothing.
  const before = JSON.stringify(await state());
  if (id === 'galleon') {
    await tap('#home');
    for (const [n, who] of [[9, 'Rook'], [10, 'Dax'], [11, 'Gale']]) {
      const r = await page.locator(bay(0, n)).boundingBox();
      await page.touchscreen.tap(r.x + .35 * r.width, r.y + .54 * r.height); await settled();
      assert.equal(await text('#chosen'), who);
    }
    await snap('switch'); await tap('#clear');
    assert.equal(JSON.stringify(await state()), before, 'Switching on Crownfall moved a pirate');
  }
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
  await touch(bay(0, goal), true); assert.match(await text('#notice'), /helm · Tap again/); await touch(bay(0, goal), true);
  assert.match(await text('#duty'), /→ .+ \d+s/);
  assert.equal((await state()).player.crew.find(p => p.id === 'kit').destination, goal);
  await tap('#post'); await tap('#recall'); assert.equal((await state()).player.crew.find(p => p.id === 'kit').destination, 0);
  // A space can become someone's own post, and all hands go back to it.
  await touch(bay(0, goal), true); await touch(bay(0, goal), true); await tap('#post'); await tap('#keep');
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
    await tap('#aim'); if (await page.isVisible('#pick-gun')) await tap('#pick-gun');
    await tap('[data-gun]:not([data-gun="all"]):visible'); await touch(bay(1, aimed));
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
  /** Sends Kit to the wheel, sets the clock going and waits until they are there. */
  const takeWheel = async () => {
    await tap('#posts'); await tap('#crew'); await tap('[data-mate="kit"]'); await tap('#home'); await tap('[data-deck="0"]');
    for (let i = 0; i < 4 && !await page.isVisible(bay(0, 0)); i++) { const sea = await page.locator('#sea').boundingBox(); await drag([sea.x + 200, sea.y + 90], [sea.x + 440, sea.y + 90], 30); }
    await touch(bay(0, 0), true);
    assert.equal((await state()).player.crew.find(p => p.id === 'kit').destination, 0, 'Kit did not take the helm order');
    await tap('#clear'); await tap('#pause');
    await page.waitForFunction(() => { dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem('skeleton-crew.fleet-battle')).player.crew.find(p => p.id === 'kit').room === 0; }, null, { timeout: 15000 });
  };
  await takeWheel();
  await tap('#wheel'); await page.waitForSelector('[data-helm="close"]:enabled'); await tap('#pause'); await check(); await tap('[data-helm="evade"]'); await selected('[data-helm="evade"]');
  assert.equal((await state()).helm.orders.player, 'evade'); await snap('helm');
  await tap('[data-helm="maintain"]'); await tap('#back');

  // A finger held on a room while the camera follows someone still means that room.
  await tap('#crew'); await tap('[data-mate="kit"]'); await tap('[data-deck="0"]');
  const far = await page.evaluate(() => [...document.querySelectorAll('[data-side="0"]:not([hidden])')].map(b => Number(b.dataset.bay)).at(-1));
  await touch(bay(0, far), true); if (/Tap again/.test(await text('#notice'))) await touch(bay(0, far), true);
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

  // Close with her, then send a boarder and watch from Sea. The view stays where the captain left it.
  await takeWheel(); await tap('#wide');
  await tap('#wheel'); await page.waitForSelector('[data-helm="close"]:enabled'); await tap('[data-helm="close"]'); await tap('#back');
  await page.waitForFunction(() => { dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem('skeleton-crew.fleet-battle')).helm.gap < 800; }, null, { timeout: 60000 });
  await tap('#pause');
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
    await tap('#crew'); await tap('[data-mate]'); await check(); await tap('#clear'); await tap('#aim'); await check();
    if (w === 480) {
      // The warnings move up beside the guide here. Actually open it and come back to the same order.
      const aiming = await state();
      await tap('#help'); assert.equal(await text('#heading'), 'Captain’s guide');
      await page.waitForTimeout(620); // Done can occupy the same spot as Help.
      await tap('#done'); assert(await page.isVisible('#cancel'));
      assert.deepEqual(await state(), aiming, 'The guide changed a paused order');
    }
    await tap('#cancel'); await tap('#wheel'); await check(); await tap('#back'); await tap('#wide'); await check();
  }
  // Looking in a second tab does not take the battle from this one.
  const look = await context.newPage(); await look.setViewportSize({ width: 844, height: 390 }); await look.goto(url.origin + url.pathname); await look.waitForSelector('#fleet svg');
  await look.evaluate(() => dispatchEvent(new Event('pagehide'))); await look.close();
  await tap('#pause'); await page.waitForTimeout(500); await tap('#pause'); assert((await state()).elapsed > back.elapsed, 'A second tab stopped this one saving');
  // A keyboard that opens a room stays among the rooms.
  await tap('#home'); await page.locator('[data-side="0"]:not([hidden])').first().focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  assert(await page.evaluate(() => document.activeElement.id === 'sea' || document.activeElement.dataset.side === '0'), 'Focus left the ship'); await tap('#wide');
  // An old address or an old tab never replaces the battle in progress.
  const other2 = ships.find(ship => ship[0] !== id)[0], address = new URL(fight); address.searchParams.set('ship', other2);
  const tab = await context.newPage(); await tab.setViewportSize({ width: 844, height: 390 }); tab.setDefaultTimeout(9000); await tab.goto(address.href); await tab.waitForSelector('#stay');
  assert.equal(await tab.evaluate(key => JSON.parse(localStorage.getItem(key)).player.hullClass, KEY), id);
  await tab.tap(`dialog [data-ship="${other2}"]`); await tab.waitForTimeout(150);
  await tab.evaluate(() => dispatchEvent(new Event('pagehide')));
  // WebKit tells the other tab about a write a moment later. What matters is what the old tab does once it knows.
  await page.waitForFunction(([key, hull]) => JSON.parse(localStorage.getItem(key))?.player.hullClass === hull, [KEY, other2], { polling: 50 });
  assert.equal((await state()).player.hullClass, other2, 'An old tab wrote over a newer battle'); await tab.close();
  await tap('#help'); await tap('#reset'); await tap('#confirm'); await selected('#wide');
  const fresh = await state(); assert.equal(fresh.elapsed, 0);
  if (id === 'brigantine') {
    // Once the footer lets go of the pair, Sea still needs to name them and say when they can cross.
    await tap('#crew'); await tap('#several'); await tap('[data-mate="nell"]'); await tap('[data-mate="vesper"]');
    await tap('#use'); await tap('#board'); await touch(bay(1, 0));
    await tap('#clear'); await tap('#wide'); await size(480, 300);
    assert.match(await text('#order'), /Queued.*Nell \+ Vesper → Helm.*Cross at 60 m/);
    assert(await page.evaluate(() => [...document.querySelectorAll('#order strong,#order span')].every(s => s.scrollWidth <= s.clientWidth)),
      'The names or crossing range are cut off');
    await check(); await snap('party');
    await tap('#party'); assert.equal(await text('#chosen'), '2 crew');
    await tap('#board'); assert(!(await state()).player.crew.some(p => p.transit), 'One stayed behind on the line');
    await size(844, 390);
  }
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
  await touch(bay(0, below), true); if (/Tap again/.test(await text('#notice'))) await touch(bay(0, below), true);
  await tap('#clear'); await tap('#wheel'); assert.equal(await text('#cut'), 'Cut theirs'); await tap('#cut'); await tap('#pause');
  // Stop the clock from inside the page as soon as the work has moved: she lets the line go after two seconds, and on a slow machine a tap from outside can be later than that.
  await page.evaluate(key => new Promise(done => { const look = () => { dispatchEvent(new Event('pagehide')); if (JSON.parse(localStorage.getItem(key)).enemy.harpoons[0].cut === 0) return requestAnimationFrame(look); document.querySelector('#pause').click(); done(true); }; look(); }), KEY);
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

/** Both of her plans from Sea (#80): read the plan, see it coming, spoil it, and never have the view or the battle move by looking. */
async function tactics(browser, name, [ship, rival, plan], [width, height]) {
  const errors = [], context = await browser.newContext({ hasTouch: true, isMobile: name !== 'firefox', deviceScaleFactor: 2, viewport: { width, height } });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message)); page.setDefaultTimeout(9000);
  const settled = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
  const tap = async s => { await page.tap(s); await settled(); }, text = s => page.textContent(s), pressed = s => page.getAttribute(s, 'aria-pressed');
  const state = () => page.evaluate(key => { dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem(key)); }, KEY);
  const snap = async n => { if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/${name}-${width}x${height}-${rival}-${plan}-${n}.png`, scale: 'css' }); };
  const until = async (what, test, ms = 60000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await test()) return; await page.waitForTimeout(120); } assert.fail(`Never ${what}: ${await text('#intent')} · ${await text('#alerts')}`); };
  const address = new URL(url); for (const [key, value] of [['ship', ship], ['rival', rival], ['plan', plan]]) address.searchParams.set(key, value);
  await page.goto(address.href); await page.waitForSelector('#intent:not([hidden])');
  const first = await state();
  assert.equal(first.enemy.hullClass, rival); assert.equal(first.rival.tactic, plan);
  const rigging = rival === 'brigantine' ? 1 : 2;
  // The card can be read, is big enough to touch, and nothing lies over or under it.
  const clear = (on = page) => on.evaluate(() => {
    const box = b => b.getBoundingClientRect(), card = document.querySelector('#intent'), r = box(card), words = [...card.querySelectorAll('strong,small')];
    const over = [...document.querySelectorAll('#alerts button,#notice:not([hidden]),#zoom')].map(box).filter(q => q.left < r.right - .5 && q.right > r.left + .5 && q.top < r.bottom - .5 && q.bottom > r.top + .5).length;
    const note = document.querySelector('#notice:not([hidden])'), zoom = box(document.querySelector('#zoom')); if (note) { const q = box(note); if (q.right > zoom.left + .5 && q.bottom > zoom.top + .5) return 'The notice covers the zoom buttons'; }
    return { big: r.width >= 44 && r.height >= 43.98, over, inside: r.right <= innerWidth && r.left >= 0, cut: words.some(n => n.scrollWidth > n.parentElement.clientWidth + 1), hit: card.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) };
  });
  const readable = async (when, on = page) => assert.deepEqual(await clear(on), { big: true, over: 0, inside: true, cut: false, hit: true }, `${when} ${width}x${height}`);
  await readable('Opening'); assert.match(await text('#intent'), plan === 'board' ? /Closing to board.*Hook range in \d+s/ : /Standing off to fire/);
  await tap('#intent'); assert.match(await text('#notice'), plan === 'board' ? /put power in your sails and hold range.*Shooting her sails slows her/ : /Evade or brace/); await readable('Advice'); await snap('advice');
  assert.equal(JSON.stringify(await state()), JSON.stringify(first), 'Reading her plan changed the battle');
  // Her sails: from the bar on her deck, then by the canvas itself from Sea. Both are the same rigging bay, under the usual rules for canvas (#74).
  await tap('#aim'); await tap('#sails'); const canvas = (await state()).target;
  assert.match(await text('#notice'), /Her sails: whole, \d masts/); assert.equal(canvas, rigging); assert(!await page.isVisible('#intent'), 'The card lies over her rooms'); await page.waitForTimeout(400);
  await tap('#aim'); if (await page.isVisible('#pick-gun')) await tap('#pick-gun');
  await page.locator('[data-gun]:visible').last().tap(); await settled(); await tap('#sails'); const one = await state(); assert.equal(one.player.guns.at(-1).aim, canvas, 'One gun was not laid on her sails'); assert.equal(one.target, canvas);
  await tap('#wide'); await page.waitForTimeout(500); await tap('#aim'); await tap('#wide'); await page.waitForTimeout(500);
  const sea = await page.locator('#sea').boundingBox(); await page.touchscreen.tap(sea.x + sea.width * .82, sea.y + sea.height * .42); await settled();
  assert.equal((await state()).target, rigging, 'A tap on her canvas did not aim at it'); assert.equal(await pressed('#wide'), 'true');
  // Under way. The plan shows before the blow, and the view never moves by itself.
  await tap('#pause');
  if (plan === 'board') {
    const gap = (await state()).helm.gap; await until('closed', async () => (await state()).helm.gap < gap - 60); assert.match(await text('#range'), /Closing/);
    await until('gathered at her rail', async () => (await state()).enemy.crew.filter(p => p.room === (rival === 'brigantine' ? 3 : 4) && !p.travel).length > 1, 30000); await snap('muster');
    assert.doesNotMatch(await text('#alerts'), /hook/i);
    await until('hooked on', async () => /Enemy hook|Boarder crossing/.test(await text('#alerts')), 70000); assert.match(await text('#intent'), /Boarding you/); await readable('Hooked');
    // Send somebody to meet them and follow them there, then come back to Sea with the raid still in hand.
    await tap('#pause'); await snap('hook'); await tap('#crew'); await tap('[data-mate="vesper"]'); const before = JSON.stringify(await state());
    await tap('#locate'); await page.waitForTimeout(300); await tap('#wide'); await page.waitForTimeout(500); assert.equal(JSON.stringify(await state()), before, 'Following somebody gave an order'); assert.match(await text('#alerts'), /hook|crossing/i); await tap('#clear'); await tap('#pause');
    await until('landed', async () => (await state()).enemy.crew.some(p => p.shipId === 'player'), 20000);
  } else {
    await until('called a shot', async () => /Broadside/.test(await text('#alerts'))); assert.match(await text('#intent'), /Broadside in \d+s/); await readable('Aimed'); await snap('aimed');
    await until('fired', async () => (await state()).shots.some(s => s.side === 'enemy')); assert((await state()).helm.gap > 600);
  }
  assert.equal(await pressed('#wide'), 'true');
  // Her sails go. The card says so, and the ships stop closing.
  await tap('#pause'); await tap('#wide');
  await page.evaluate(key => { dispatchEvent(new Event('pagehide')); const v = JSON.parse(localStorage.getItem(key)); v.helm.gap = 1100; for (const p of [...v.player.crew, ...v.enemy.crew]) p.transit = null; for (const h of Object.values(v.boarding.hooks)) { Object.assign(h, { active: null, queue: [] }); delete h.line; delete h.lost; } for (const h of [...v.player.harpoons, ...v.enemy.harpoons]) Object.assign(h, { charge: 0, shot: null, line: null, cut: null });
    v.enemy.crew = v.enemy.crew.filter(p => p.shipId === 'enemy'); v.player.crew = v.player.crew.filter(p => p.shipId === 'player'); v.rival.tactic = 'board'; for (const id of v.enemy.hullClass === 'brigantine' ? [1, 4] : [2, 9]) v.enemy.rooms[id].health = 0; window.name = JSON.stringify(v); }, KEY);
  // An older save has no plan in it. It still opens, paused, and she makes one.
  for (const planned of [true, false]) {
    const tab = await context.newPage(); tab.on('pageerror', e => errors.push(e.message)); await tab.setViewportSize({ width, height });
    await tab.addInitScript(([key, raw, planned]) => { const v = JSON.parse(raw); if (!planned) delete v.rival; localStorage.setItem(key, JSON.stringify(v)); }, [KEY, await page.evaluate(() => window.name), planned]);
    await tab.goto(url.origin + url.pathname); await tab.waitForSelector('#intent:not([hidden])');
    if (planned) { assert.match(await tab.textContent('#intent'), /Wants to board.*Her sails are down/); if (process.env.CAPTURES) await tab.screenshot({ path: `${process.env.CAPTURES}/${name}-${width}x${height}-${rival}-${plan}-torn.png`, scale: 'css' }); }
    assert.equal(await tab.getAttribute('#pause', 'aria-pressed'), 'true');
    // Only playing on writes it back.
    const was = JSON.parse(await page.evaluate(() => window.name)).elapsed; await tab.tap('#pause'); await tab.waitForTimeout(600); await tab.tap('#pause');
    const kept = await tab.evaluate(key => { dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem(key)); }, KEY);
    assert.equal(kept.version, 5); assert(Math.abs(kept.helm.gap - 1100) < 60); assert(kept.elapsed > was && kept.rival.tactic); await tab.close();
  }
  // Held by her harpoon with a party on the way: the card, two warnings, the longest notice and the helm all have room (#74 to #77).
  {
    const tab = await context.newPage(); tab.on('pageerror', e => errors.push(e.message)); tab.setDefaultTimeout(9000); await tab.setViewportSize({ width, height });
    await tab.addInitScript(([key, raw, rail]) => {
      const v = JSON.parse(raw), [a, b] = v.enemy.crew.filter(p => p.health > 0).slice(2, 4); for (const r of v.enemy.rooms) r.health = 100; for (const g of v.enemy.guns) Object.assign(g, { charge: 0, aim: null }); v.shots = [];
      Object.assign(v.enemy.harpoons[0], { line: 2 }); v.helm.gap = 420; v.boarding.hooks.enemy = { active: null, cooldown: 0, queue: [b.id], line: { by: a.id, age: 4, next: .5 } };
      for (const [p, phase, remaining] of [[a, 'crossing', 1.2], [b, 'staging', 0]]) { delete p.route; delete p.backtrack; delete p.job; Object.assign(p, { room: rail, destination: rail, travel: 0, transit: { originShip: 'enemy', originRoom: rail, destinationShip: 'player', destinationRoom: 0, phase, remaining, retreat: false } }); }
      localStorage.setItem(key, JSON.stringify(v));
    }, [KEY, await page.evaluate(() => window.name), rival === 'brigantine' ? 3 : 4]);
    await tab.goto(url.origin + url.pathname); await tab.waitForSelector('#intent:not([hidden])'); await tab.waitForTimeout(300);
    assert.match(await tab.textContent('#intent'), /Boarding you/); assert.equal(await tab.locator('#alerts button').count(), 2); assert.match(await tab.textContent('#alerts'), /2 boarders crossing.*Harpooned · Cut the line/);
    await tab.tap('#intent'); await tab.waitForTimeout(150); await readable('Held', tab); if (process.env.CAPTURES) await tab.screenshot({ path: `${process.env.CAPTURES}/${name}-${width}x${height}-${rival}-${plan}-held.png`, scale: 'css' });
    await tab.tap('#wheel'); await tab.waitForTimeout(150); await readable('Held, at the helm', tab); assert.equal(await tab.textContent('#cut'), 'Cut theirs');
    await tab.close();
  }
  // All of it at once, in the widest font a phone may have: three warnings, none cut or covered, and the third is still one tap from the cut.
  {
    const tab = await context.newPage(); tab.on('pageerror', e => errors.push(e.message)); tab.setDefaultTimeout(9000); await tab.setViewportSize({ width, height });
    await tab.addInitScript(([key, raw, rail]) => {
      const v = JSON.parse(raw), up = v.enemy.crew.filter(p => p.health > 0), [a, b] = up.slice(2, 4); for (const r of v.enemy.rooms) r.health = 100; for (const g of v.enemy.guns) Object.assign(g, { charge: 0, aim: null });
      v.shots = [{ side: 'enemy', gun: v.enemy.guns[0].space, room: v.player.guns[0].space, damage: 10, roomMultiplier: 1, left: 1, flight: 1 }];
      Object.assign(v.enemy.harpoons[0], { line: 2 }); v.helm.gap = 420; v.boarding.hooks.enemy = { active: null, cooldown: 0, queue: [a.id, b.id], line: { by: a.id, age: .5, next: 0 } };
      for (const [p, phase, remaining] of [[a, 'attachment', 1.5], [b, 'staging', 0]]) { delete p.route; delete p.backtrack; delete p.job; Object.assign(p, { room: rail, destination: rail, travel: 0, transit: { originShip: 'enemy', originRoom: rail, destinationShip: 'player', destinationRoom: 0, phase, remaining, retreat: false } }); }
      localStorage.setItem(key, JSON.stringify(v));
    }, [KEY, await page.evaluate(() => window.name), rival === 'brigantine' ? 3 : 4]);
    await tab.goto(url.origin + url.pathname); await tab.addStyleTag({ content: '* { font-family:"DejaVu Sans",Verdana,system-ui !important }' }); await tab.waitForSelector('#intent:not([hidden])'); await tab.waitForTimeout(300);
    assert.match(await tab.textContent('#alerts'), /Enemy hook · 2 raiders.*Broadside.*Harpooned · Cut the line/);
    const faults = await tab.evaluate(() => { const all = [...document.querySelectorAll('#alerts button')], boxes = [...all, document.querySelector('#intent')].map(b => b.getBoundingClientRect());
      return [...all.filter((b, i) => { const r = boxes[i]; return r.height < 43.98 || !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) || b.firstChild.scrollWidth > b.firstChild.clientWidth + 1; }).map(b => b.textContent),
        ...boxes.flatMap((r, i) => boxes.slice(i + 1).filter(q => q.left < r.right - .5 && q.right > r.left + .5 && q.top < r.bottom - .5 && q.bottom > r.top + .5).map(() => 'overlap ' + i))]; });
    // Every long line the card can hold fits in that font too.
    const cut = await tab.evaluate(() => { const card = document.querySelector('#intent'), [title, detail] = card.querySelectorAll('strong,small'), was = [title.textContent, detail.textContent];
      const fits = (node, text) => { node.textContent = text; return node.scrollWidth <= node.parentElement.clientWidth + 1 && node.parentElement.scrollWidth <= node.parentElement.clientWidth + 1; };
      const bad = ['Standing off to fire', 'Nobody left to fight', 'Opening the range', 'Coming into range', 'Closing to board', 'Wants more room', 'Holding your ship'].filter(t => !fits(title, t)); title.textContent = was[0];
      bad.push(...['You hold her off', 'Fighting your crew', 'No hands to send', 'Making a hook ready', 'Nobody at her rail', 'Held by her harpoon', 'Her sails are down', 'Hook range in 100s', 'Broadside in 12s'].filter(t => !fits(detail, t))); detail.textContent = was[1]; return bad; });
    assert.deepEqual(cut, [], `Card ${width}x${height}`);
    if (process.env.CAPTURES) await tab.screenshot({ path: `${process.env.CAPTURES}/${name}-${width}x${height}-${rival}-${plan}-three.png`, scale: 'css' });
    assert.equal(await tab.locator('#alerts button').count(), 3); assert.deepEqual(faults, [], `Three warnings ${width}x${height}`);
    // Even three live warnings leave every marked destination available, including the top corners.
    await tab.tap('#aim');
    await tab.waitForSelector('[aria-label^="Target "]');
    if (width === 844) {
      await tab.setViewportSize({ width: 480, height: 300 });
      // Wait for the short layout. The previous target rectangles can outlive the resize by a frame.
      await tab.waitForSelector('#pressure #alerts.full');
    }
    await tab.waitForTimeout(200);
    const blocked = await tab.evaluate(() => {
      const buttons = [...document.querySelectorAll('#alerts button')];
      const rooms = [...document.querySelectorAll('[data-side="1"]')];
      const boxes = [...buttons, document.querySelector('#order')].map(b => b.getBoundingClientRect());
      const overlap = (a, b) => a.left < b.right - .5 && a.right > b.left + .5 && a.top < b.bottom - .5 && a.bottom > b.top + .5;
      return [
        ...buttons.filter((b, i) => {
          const r = boxes[i];
          return r.height < 43.98 || r.width < 43.98 || b.firstChild.scrollWidth > b.firstChild.clientWidth + 1 ||
            !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }).map(b => b.textContent),
        ...rooms.filter(b => b.hidden || boxes.some(r => overlap(r, b.getBoundingClientRect()))).map(b => b.dataset.bay),
      ];
    });
    if (process.env.CAPTURES) await tab.screenshot({ path: `${process.env.CAPTURES}/${name}-busy-aim-${width}.png`, scale: 'css' });
    assert.deepEqual(blocked, [], 'Aiming covered a warning or an enemy room');
    if (width === 844) {
      // At 480×300, two boarders and a harpoon on Crownfall used to make the entire battlefield wider.
      // Try those longer labels on the same live controls without depending on when the two boarders land.
      const clipped = await tab.evaluate(() => {
        const words = [...document.querySelectorAll('#alerts strong,#alerts small')], before = words.map(n => n.textContent);
        const labels = ['Raider 7s', 'Helm', 'Raider 2s', 'Deck gun 2', 'Cut line', 'Harpoon'];
        words.forEach((node, i) => { node.textContent = labels[i]; });
        const bad = [...document.querySelectorAll('#pressure button:not([hidden]),#options button')].filter(b => {
          const r = b.getBoundingClientRect();
          return r.right > visualViewport.width + .1 || r.width < 43.98 || r.height < 43.98 ||
            [...b.querySelectorAll('span,small')].some(n => n.scrollWidth > n.clientWidth + 1);
        }).map(b => b.id || b.textContent);
        words.forEach((node, i) => { node.textContent = before[i]; });
        return bad;
      });
      assert.deepEqual(clipped, [], 'Two raiders and a harpoon pushed a control off screen');
    }
    await tab.tap('#cancel'); await tab.tap('#wide'); await tab.waitForTimeout(500);
    await tab.tap('#alerts [data-line="yes"]'); await tab.waitForTimeout(150); assert.equal(await tab.textContent('#cut'), 'Cut theirs'); await tab.close();
  }
  // Advice on a plan she has given up goes at once, and what she does now takes its place.
  {
    const tab = await context.newPage(); tab.on('pageerror', e => errors.push(e.message)); await tab.setViewportSize({ width, height });
    await tab.addInitScript(([key, raw]) => { const v = JSON.parse(raw); v.rival.tactic = 'board'; v.rival.mark = { at: 0, gap: v.helm.gap }; v.rival.since = v.rival.turns = 0; v.elapsed += 100; v.shots = []; localStorage.setItem(key, JSON.stringify(v)); }, [KEY, await page.evaluate(() => window.name)]);
    await tab.goto(url.origin + url.pathname); await tab.waitForSelector('#intent:not([hidden])'); await tab.waitForTimeout(300);
    // Play and ask in one go: she changes her plan at her next decision, however slow the machine.
    await tab.evaluate(() => { document.querySelector('#pause').click(); document.querySelector('#intent').click(); }); await tab.waitForFunction(() => /She wants to hook on and board/.test(document.querySelector('#notice').textContent));
    await tab.waitForFunction(() => /Black Fin stands off to fire/.test(document.querySelector('#notice').textContent), null, { timeout: 30000 }); await tab.close();
  }
  // The menu sets up a fight of a chosen kind, and starting it again gives the same one.
  await page.reload(); await page.waitForSelector('#fleet svg', { state: 'attached' }); await tap('#fleet');
  const other = rival === 'brigantine' ? 'frigate' : 'brigantine', turned = plan === 'board' ? 'guns' : 'board';
  await tap(`[data-foe="${other}"]`); await tap(`[data-opening="${turned}"]`); assert.equal(await pressed(`[data-opening="${turned}"]`), 'true'); await snap('menu'); await tap('#anew'); if (await page.isVisible('[data-sure]')) { await page.waitForTimeout(650); await tap('[data-sure]'); }
  const made = await state(); assert.deepEqual([made.enemy.hullClass, made.rival.tactic, made.elapsed], [other, turned, 0]);
  await tap('#help'); await tap('#reset'); await tap('#confirm'); assert.deepEqual(await state(), made);
  // Looking through the menu for another fight does not change the one being played.
  await tap('#fleet'); await tap(`[data-foe="${rival}"]`); await tap(`[data-opening="${plan}"]`); await tap('#done'); await tap('#help'); await tap('#reset'); await tap('#confirm'); assert.deepEqual(await state(), made, 'Restart gave another fight');
  assert.deepEqual(errors, []); await context.close();
}
const openings = [['brigantine', 'frigate', 'board'], ['galleon', 'brigantine', 'guns'], ['sloop', 'brigantine', 'guns'], ['frigate', 'brigantine', 'board']], phones = [[844, 390], [667, 375], [667, 320], [568, 320]];

for (const name of engines) {
  const browser = await playwright[name].launch();
  try {
    if (edges) {
      for (const [width, height] of [[844, 390], [480, 300]]) {
        await touchOrders(browser, name, url, { width, height });
        console.log(name, width, height, 'passed 26 crew taps and 20 rooms each for Aim and Board');
      }
      continue;
    }
    await playRaid(browser, name, url, 480, 300, 'brigantine');
    if (raids) {
      await playRaid(browser, name, url, 568, 320, 'galleon');
      continue;
    }
    await touchOrders(browser, name, url);
    console.log(name, 'passed direct selection, occupied rooms, split fire and a boarding trip home under fire without opening Crew');
    await Promise.all(ships.map(ship => play(browser, name, ship)));
    console.log(name, 'passed on all four ships: every space, orders, aiming, power, boarding, harpoons, cutting lines, rotation, reload and seven screen sizes');
    await Promise.all(openings.map((opening, i) => tactics(browser, name, opening, phones[i])));
    console.log(name, 'passed both of her plans on four phone sizes: the card, her sails, the approach, the hook, the broadside, older saves and a chosen opening');
  } finally { await browser.close(); }
}
