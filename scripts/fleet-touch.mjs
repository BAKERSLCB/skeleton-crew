// Play with a thumb on the painted figures, including when a station is occupied.
// The room buttons are keyboard alternatives. Use their geometry, never their click handlers.
import assert from 'node:assert/strict';

export async function touchOrders(browser, engine, url, edgeViewport) {
  const context = await browser.newContext({ hasTouch: true, isMobile: engine !== 'firefox', deviceScaleFactor: 2,
    reducedMotion: 'reduce', viewport: edgeViewport ?? { width: 844, height: 390 } });
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(10000);
  page.on('pageerror', e => errors.push(e.message));
  const key = 'skeleton-crew.fleet-battle';
  const state = () => page.evaluate(k => { dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem(k)); }, key);
  const settled = () => edgeViewport ? page.clock.runFor(64) :
    page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
  const tap = async s => { await page.tap(s); await settled(); };
  const snap = async tag => {
    if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/${engine}-touch-${tag}.png`, scale: 'css' });
  };
  const text = s => page.textContent(s);
  const bay = (side, n) => `[data-side="${side}"][data-bay="${n}"]`;
  const point = async (side, n, x, y) => {
    const r = await page.locator(bay(side, n)).boundingBox();
    assert(r && r.width >= 44 && r.height >= 44, 'Room ' + n + ' out of reach');
    return [r.x + r.width * x, r.y + r.height * y];
  };
  const touch = async (...args) => { await page.touchscreen.tap(...await point(...args)); await settled(); };
  const crew = async id => (await state()).player.crew.find(p => p.id === id);
  const targets = async verb => {
    assert.equal(await page.locator(`[data-side="1"][aria-label^="${verb}"]:visible`).count(), 20, 'A deck was left out');
    const covered = await page.evaluate(() => {
      const order = document.querySelector('#order').getBoundingClientRect();
      return [...document.querySelectorAll('[data-side="1"]')].filter(b => {
        const r = b.getBoundingClientRect();
        return r.width < 44 || r.height < 44 || r.top < order.bottom - .5 ||
          document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2).id !== 'sea';
      }).map(b => b.dataset.bay);
    });
    assert.deepEqual(covered, [], 'A room was too small or obstructed');
  };
  const start = async (ship = 'brigantine', plan = 'board') => {
    const addr = new URL(url);
    addr.search = new URLSearchParams({ ship, plan, rival: 'frigate' });
    await page.goto(addr.href);
    if (edgeViewport) await page.clock.runFor(600);
    await page.waitForSelector('#intent:not([hidden])'); await settled();
  };
  try {
    // The longer sweep has its own context. Separate the immediate response from
    // what remains after it fades, even when the browser is under load.
    if (edgeViewport) {
      const startTime = new Date('2026-01-01T12:00:00Z');
      await page.clock.install({ time: startTime });
      await page.clock.pauseAt(new Date(+startTime + 20000));
    }
    await start();
    const opening = await state();
    await tap('#home');
    if (edgeViewport) {
      const offsets = [[0, 0], [13, 0], [-13, 0], [0, 13], [0, -13], [18, 0], [-18, 0],
        [0, 18], [0, -18], [-13, 13], [13, -13], [13, 13], [-13, -13]];
      for (const [dx, dy] of offsets) for (const [room, across, name] of [[6, .34, 'Rook'], [5, .68, 'Vesper']]) {
        const [x, y] = await point(0, room, across, .53);
        await page.touchscreen.tap(x + dx, y + dy); await settled();
        assert.equal(await text('#chosen'), name, `${name} at ${dx}, ${dy}`);
        assert.deepEqual(await state(), opening, 'Switching gave an order');
      }
      await tap('#clear');
      // Opposite corners for the two actions. Alternate directions along each deck.
      const margin = edgeViewport.width === 480 ? 2 : 4;
      for (const board of [false, true]) {
        if (board) {
          await tap('#home'); await tap('[data-deck="0"]'); await touch(0, 3, .35, .54);
          assert.equal(await text('#chosen'), 'Nell');
        }
        for (let n = 0; n < 20; n++) {
          await tap(board ? '#board' : '#aim');
          const box = await page.locator(bay(1, n)).boundingBox();
          assert(box && box.width >= 44 && box.height >= 44, 'Unreachable room ' + n);
          const right = (Math.floor(n / 5) % 2 === 0) !== board, bottom = (n % 2 === 0) !== board;
          await page.touchscreen.tap(box.x + (right ? box.width - margin : margin), box.y + (bottom ? box.height - margin : margin));
          await settled();
          if (board) {
            assert.equal((await crew('nell')).transit?.destinationRoom, n);
            assert.equal((await state()).target, 19, 'Boarding changed a gun target');
          } else {
            assert.equal((await state()).target, n);
            assert.match(await text('#notice'), /All guns/);
          }
          await page.clock.fastForward(5500); await settled();
          assert(!await page.isVisible('#notice'));
          assert.match(await page.getAttribute(bay(1, n), 'aria-label'), board ? /boarding destination/ : /gun target/);
          if (board) {
            assert.match(await text('#order'), /Nell.*120 m.*60 m/);
            await tap('#board'); assert.equal((await crew('nell')).transit, null);
          }
        }
      }
      assert.deepEqual(errors, []);
      return;
    }
    // In the old battle the second tap sent Rook to Ward. Boots and hats count too.
    await touch(0, 6, .34, .53); assert.equal(await text('#chosen'), 'Rook');
    await touch(0, 5, .68, .53); assert.equal(await text('#chosen'), 'Vesper');
    await touch(0, 6, .34, .85); assert.equal(await text('#chosen'), 'Rook');
    await touch(0, 5, .68, .28); assert.equal(await text('#chosen'), 'Vesper');
    assert.deepEqual(await state(), opening, 'Switching changed the battle');
    const hint = await page.locator('#notice').boundingBox();
    const rail = await page.locator(bay(0, 0)).boundingBox();
    assert(hint && hint.y + hint.height <= rail.y, 'Selection advice hides the next pirate');
    await snap('switch');
    await touch(0, 6, .87, .13);
    assert.equal((await crew('vesper')).destination, 6, 'Missed the label of an occupied room');
    assert.equal((await crew('rook')).destination, 6);
    await snap('destination');
    // Keep the pointer down while Vesper walks out from under it. Starting the
    // clock with Space lets us hit the same frame even on a busy test machine.
    await touch(0, 6, .34, .53);
    assert.equal(await text('#chosen'), 'Rook');
    await page.mouse.move(...await point(0, 5, .68, .53)); await page.mouse.down();
    await page.focus('#sea'); await page.keyboard.press('Space');
    await page.waitForFunction(k => {
      dispatchEvent(new Event('pagehide'));
      const v = JSON.parse(localStorage.getItem(k)).player.crew.find(p => p.id === 'vesper');
      return v.room === 6 && v.travel === 0;
    }, key);
    await page.mouse.up(); await settled();
    assert.equal(await text('#chosen'), 'Vesper', 'Selection followed the release instead of first contact');
    assert.equal((await crew('rook')).destination, 6);
    await tap('#pause');
    // Rook at 158 and Vesper at 236 on the 450-unit floor. A tap between them must not move either.
    const together = await state();
    await touch(0, 6, 197 / 450, .56);
    assert(await page.isVisible('#nearby'), 'Opening the picker also chose someone');
    assert.equal(await page.locator('[data-near]').count(), 2);
    await snap('nearby');
    await tap('[data-near="rook"]'); assert.equal(await text('#chosen'), 'Rook');
    assert.deepEqual(await state(), together, 'Picking from the crowd issued a move');
    await touch(0, 4, .5, .53);
    assert.equal((await crew('rook')).destination, 4);
    assert.equal((await crew('vesper')).destination, 6);
    await tap('#clear');
    assert.equal((await crew('rook')).destination, 4, 'Deselecting cancelled a walk');
    await tap('#posts'); await tap('#wide');
    // The very next touch after Aim can be on any of four decks, even with motion enabled.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await tap('#aim'); await targets('Target'); await snap('aim');
    await touch(1, 15, .06, .9);
    const guns = await state();
    assert.equal(guns.target, 15);
    assert(guns.player.guns.every(g => g.aim === null));
    assert.match(await text('#notice'), /All guns → Brig/);
    await tap('#aim');
    const room = await page.locator(bay(1, 14)).boundingBox();
    await page.touchscreen.tap(6, room.y + 10); await settled();
    assert.match(await text('#notice'), /Missed/);
    assert.deepEqual(await state(), guns);
    await tap('#cancel'); assert.deepEqual(await state(), guns);
    await tap('#aim');
    for (const [width, height] of [[667, 320], [568, 320], [480, 300]]) {
      await page.setViewportSize({ width, height }); await settled(); await settled(); await targets('Target');
    }
    await tap('#pick-gun'); await snap('guns');
    await tap('.battery [data-gun]');
    assert.match(await text('#order'), /Deck gun.*Now on Brig/);
    await page.waitForTimeout(420); // the deck is where the gun menu was
    await touch(1, 16, .96, .53);
    const split = await state();
    assert.deepEqual(split.player.guns.map(g => g.aim), [16, null]);
    assert.equal(split.target, 15);
    await page.waitForSelector('#notice', { state: 'hidden' });
    assert.equal(await page.locator('[aria-label*="gun target"]:visible').count(), 2);
    await snap('split');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 844, height: 390 }); await settled();
    await tap('#home'); await tap('[data-deck="0"]');
    await touch(0, 3, .35, .54); assert.equal(await text('#chosen'), 'Nell');
    await tap('#board'); await targets('Board');
    await snap('board');
    await tap('[data-deck="2"]'); await tap('#board');
    assert.deepEqual(await state(), split, 'Cancelling sent a party');
    await tap('#board'); await targets('Board');
    await touch(1, 7, .5, .54);
    assert.equal((await crew('nell')).transit.destinationRoom, 7);
    assert.match(await text('#order'), /Queued.*Nell → Cannons 1.*Cross at 60 m/);
    assert.equal(await text('#board'), 'Call off');
    await page.waitForSelector('#notice', { state: 'hidden' });
    assert.match(await text('#order'), /Nell → Cannons 1/);
    assert.match(await page.getAttribute(bay(1, 7), 'aria-label'), /boarding destination/);
    await snap('queued');
    await tap('#board'); assert.equal((await crew('nell')).transit, null);
    assert(!await page.isVisible('#order'), 'Called-off order still showing');
    await tap('#home'); await tap('[data-deck="0"]');
    await touch(0, 0, .35, .54);
    assert.equal(await text('#chosen'), 'Kit');
    await tap('#board'); await touch(1, 7, .5, .5);
    assert.match(await text('#notice'), /helm · Tap again/);
    assert.equal((await crew('kit')).transit, null);
    await tap('#board'); assert.equal((await crew('kit')).transit, null);
    await tap('#clear'); await tap('#posts'); await tap('#wide');

    // Give the orders together. No crew list, sound, room labels or fixture edits.
    await tap('#help'); await tap('#labels');
    if ((await text('#mute')) === 'Sound off') await tap('#mute');
    await tap('#done'); await tap('#home');
    assert.match(await text('#wheel'), /Kit/);
    await touch(0, 9, .34, .53); assert.equal(await text('#chosen'), 'Bo');
    await touch(0, 2, .55, .6);
    assert.equal((await state()).player.crew.find(p => p.name === 'Bo').destination, 2);
    await tap('#clear'); assert.match(await text('#posts'), /moving/);
    await tap('#aim'); await touch(1, 0, .5, .55);
    assert.match(await text('#aim'), /Helm/);
    await tap('#aim'); await tap('[data-gun="2"]:visible'); await touch(1, 1, .5, .55);
    assert.match(await text('#aim'), /2 rooms/);
    await tap('#wheel'); await tap('[data-helm="close"]'); await tap('#back');
    await tap('#home'); await tap('[data-deck="0"]'); await touch(0, 3, .35, .54);
    assert.equal(await text('#chosen'), 'Nell');
    await tap('#board'); await touch(1, 7, .5, .55); await tap('#clear'); await tap('#wide');
    await page.setViewportSize({ width: 667, height: 320 }); await settled();
    assert.match(await text('#order'), /Queued.*Nell → Cannons 1/);
    assert(await page.isVisible('#party'));
    await tap('#pause');
    await page.waitForFunction(() => /Crossing/.test(document.querySelector('#order').textContent)
      && document.querySelectorAll('#alerts button').length >= 2, null, { timeout: 60000 });
    await snap('under-fire');
    await page.waitForFunction(() => /Aboard/.test(document.querySelector('#order').textContent), null, { timeout: 15000 });
    await tap('#pause');
    const aboard = await state();
    assert.equal(aboard.player.crew.find(p => p.id === 'nell').shipId, 'enemy');
    await tap('#party');
    assert.equal(await text('#chosen'), 'Nell');
    assert.equal(await text('#board'), 'Come home');
    assert.equal(await page.getAttribute('#wide', 'aria-pressed'), 'true');
    assert.deepEqual(await state(), aboard, 'Picking the party gave an order');
    await tap('#board');
    assert.match(await text('#order'), /Return.*Nell/);
    assert.equal((await crew('nell')).transit.destinationShip, 'player');
    await tap('#pause');
    await page.waitForSelector('#order', { state: 'hidden', timeout: 20000 });
    await tap('#pause'); await snap('returned');
    const end = await state();
    assert.equal(end.player.crew.find(p => p.id === 'nell').shipId, 'player');
    assert.equal(end.player.crew.find(p => p.id === 'nell').transit, null);
    assert.deepEqual(end.player.guns.map(g => g.aim), [1, null]);
    assert.equal(end.target, 0);
    assert.equal(await page.getAttribute('#vitals', 'aria-label'), Math.round((await crew('nell')).health) + '% health');
    assert.deepEqual(errors, []);
  } catch (e) {
    await snap('failure');
    throw e;
  } finally { await context.close(); }
}
