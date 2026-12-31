// Play with a thumb on the painted figures, including when a station is occupied.
// The room buttons are keyboard alternatives. Use their geometry, never their click handlers.
import assert from 'node:assert/strict';

export async function touchOrders(browser, engine, url) {
  const context = await browser.newContext({ hasTouch: true, isMobile: engine !== 'firefox', deviceScaleFactor: 2,
    reducedMotion: 'reduce', viewport: { width: 844, height: 390 } });
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(10000);
  page.on('pageerror', e => errors.push(e.message));
  const key = 'skeleton-crew.fleet-battle';
  const state = () => page.evaluate(k => { dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem(k)); }, key);
  const settled = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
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
  const start = async (ship = 'brigantine', plan = 'board') => {
    const addr = new URL(url);
    addr.search = new URLSearchParams({ ship, plan, rival: 'frigate' });
    await page.goto(addr.href); await page.waitForSelector('#intent:not([hidden])'); await settled();
  };
  try {
    await start();
    const opening = await state();
    await tap('#home');
    // In the old battle the second tap sent Rook to Ward. Boots and hats count too.
    await touch(0, 6, .34, .53); assert.equal(await text('#chosen'), 'Rook');
    await touch(0, 5, .68, .53); assert.equal(await text('#chosen'), 'Vesper');
    await touch(0, 6, .34, .85); assert.equal(await text('#chosen'), 'Rook');
    await touch(0, 5, .68, .28); assert.equal(await text('#chosen'), 'Vesper');
    assert.deepEqual(await state(), opening, 'Switching changed the battle');
    await snap('switch');
    await touch(0, 6, .87, .13);
    assert.equal((await crew('vesper')).destination, 6, 'Missed the label of an occupied room');
    assert.equal((await crew('rook')).destination, 6);
    await snap('destination');
    await tap('#pause');
    await page.waitForFunction(k => {
      dispatchEvent(new Event('pagehide'));
      const v = JSON.parse(localStorage.getItem(k)).player.crew.find(p => p.id === 'vesper');
      return v.room === 6 && v.travel === 0;
    }, key);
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
    assert.deepEqual(errors, []);
  } catch (e) {
    await snap('failure');
    throw e;
  } finally { await context.close(); }
}
