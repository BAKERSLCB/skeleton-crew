// npm run dev -- --port 4955, then node scripts/deck-browser.mjs [views.html URL].
// PLAYWRIGHT_CORE can point at a local playwright-core/index.mjs. Set CAPTURES for screenshots.
import assert from 'node:assert/strict';
const { chromium, webkit } = await import(process.env.PLAYWRIGHT_CORE || 'playwright');
const base = new URL(process.argv[2] || 'http://127.0.0.1:4955/skeleton-crew/views.html');
const room = (id, side = 'player') => `#rooms [data-ship="${side}"][data-room="${id}"]`;
const deck = ['Helm', 'Rigging', 'Rail'];

async function run(engine) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2,
      storageState: {
        cookies: [],
        origins: [{ origin: base.origin, localStorage: [{ name: 'skeleton-crew.voyage', value: 'original' }] }],
      },
    });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
    // Advance the normal frame loop without touching the combat state. A 200ms
    // frame fits under the simulation cap and consumes two ticks.
    await page.addInitScript(() => {
      let clock = 0, frames = [];
      window.requestAnimationFrame = f => frames.push(f);
      Object.defineProperty(performance, 'now', { value: () => clock });
      window.advanceClock = ms => {
        while (ms > 0) {
          clock += Math.min(ms, 200);
          ms -= 200;
          const callbacks = frames;
          frames = [];
          for (const f of callbacks) f(clock);
        }
      };
    });
    const advance = ms => page.evaluate(t => window.advanceClock(t), ms);
    const tap = selector => page.tap(selector);
    const text = selector => page.textContent(selector);
    const label = selector => page.getAttribute(selector, 'aria-label');
    const snap = async name => {
      if (process.env.CAPTURES) await page.screenshot({
        path: `${process.env.CAPTURES}/${engine.name()}-deck-${name}.png`, scale: 'css',
      });
    };
    const start = async (count = 4) => {
      const url = new URL(base);
      url.searchParams.set('deck', count < 4 ? '0' : '1');
      url.searchParams.delete('crew');
      if (count > 4) url.searchParams.set('crew', String(count));
      await page.goto(url.href);
      await page.waitForSelector(room(0));
      assert.equal(await text('#time'), '0:00');
      assert.equal(await page.locator('#crew .mate').count(), Math.min(4, count));
      assert.equal(await page.isVisible('#all-crew'), count > 4);
    };
    const at = async (width, height) => {
      await page.setViewportSize({ width, height });
      // Let the camera's resize observer finish before sending the next tap.
      await page.evaluate(() => new Promise(resolve => {
        const observer = new ResizeObserver(() => { observer.disconnect(); resolve(); });
        observer.observe(document.querySelector('main'));
      }));
    };
    const checkTargets = async () => {
      const bad = await page.evaluate(() => [...document.querySelectorAll('main button')]
        .filter(b => b.getClientRects().length)
        .filter(b => {
          const r = b.getBoundingClientRect();
          return r.width < 43.95 || r.height < 43.95 || r.left < -.5 || r.top < -.5 ||
            r.right > innerWidth + .5 || r.bottom > innerHeight + .5 ||
            !b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
        }).map(b => b.id || b.textContent));
      assert.deepEqual(bad, [], JSON.stringify(page.viewportSize()) + ' inaccessible controls ' + bad.join(', '));
    };
    const jump = async n => {
      await tap(`[data-deck="${n}"]`);
      await advance(200);
      assert.equal(await page.getAttribute(`[data-deck="${n}"]`, 'aria-pressed'), 'true');
    };

    await start();
    assert.equal(await text('#kit-duty'), 'Helm');
    await snap('opening');
    for (const [width, height] of [[844,390], [667,320], [390,844], [320,455], [375,500], [568,320]]) {
      await at(width, height);
      for (const side of ['player', 'enemy']) {
        await tap('#' + side);
        assert.equal(await page.locator('#rooms button').count(), 9, side + ' ' + width + '×' + height);
        await checkTargets();
        for (const [i, name] of deck.entries()) assert((await label(room(i + 6, side))).includes(name));
        await jump(0);
        await checkTargets();
        assert(await page.isVisible(room(7, side)));
        await tap(room(7, side));
        const message = await text('#message');
        assert.match(message, /Rigging/, `${side} ${width}×${height} ${message}`);
        await tap('#fit');
        await advance(200);
      }
      await tap('#sea');
      assert.equal(await page.locator('#rooms button').count(), 18, 'Sea ' + width + '×' + height);
      await checkTargets();
    }

    // A tap on the occupied helm selects Kit. Looking at the enemy, switching
    // decks and zooming should leave that order and the repeat target intact.
    await at(844, 390);
    await tap('#player');
    await tap(room(6));
    assert.match(await text('#chosen'), /Kit/);
    await tap(room(2));
    assert.equal(await text('#where'), '→ Sails');
    await tap('#enemy');
    await tap('#sea');
    await tap('#player');
    await jump(0);
    await snap('helm');
    await jump(1);
    await jump(2);
    await tap('#fit');
    await advance(200);
    assert.equal(await text('#where'), '→ Sails');
    assert.equal(await text('#target'), 'Cannons');
    assert.equal(await text('#time'), '0:00');
    await tap('#pause');
    await advance(1400);
    await tap(room(6)); // pause only
    assert.match(await label('#pause'), /Paused/);
    assert.equal(await text('#kit-duty'), 'Sails');
    await tap(room(6));
    assert.equal(await text('#where'), '→ Helm');
    await tap('#pause');
    await advance(1400);
    await tap('#pause');
    assert.equal(await text('#kit-duty'), 'Helm');
    await tap('#clear');
    await tap('#nell');
    await tap(room(6));
    await tap('#post');
    assert.match(await text('#message'), /Kit.*Helm|Helm.*Kit/);
    assert.match(await label('#nell'), /Post Pumps/);
    await tap(room(7));
    await tap('#post');
    await tap(room(8));
    await tap('#help');
    await tap('#recall');
    assert.match(await label('#nell'), /→ Rigging · Post Rigging/);
    await tap('#pause');
    await advance(4000);
    await tap('#pause');
    assert.equal(await text('#nell-duty'), 'Rigging');
    assert(await page.isVisible('#crew'));
    await tap('#enemy');
    await tap(room(6, 'enemy'));
    assert.match(await text('#message'), /Helm.*Wake/);
    await tap('#aim');
    await tap(room(8, 'enemy'));
    assert.match(await text('#message'), /interior/i);
    assert.equal(await text('#target'), 'Cannons');
    await tap(room(1, 'enemy'));
    assert.equal(await text('#target'), 'Ward');
    // The clock and warnings must keep running with the other ship's deck in view.
    await tap('#pause');
    await jump(0);
    await advance(8600);
    assert.equal(await text('#time'), '0:15');
    assert.match(await text('#boarding'), /Boarder/);
    assert.match(await text('#shot'), /Shot|Braced/);
    assert.equal(await text('#target'), 'Ward');
    await snap('warnings');

    for (const [count, last, width, height] of [[6, 'Bo', 667, 320], [16, 'Moss', 390, 844], [24, 'Zeke', 320, 455]]) {
      await at(width, height);
      await start(count);
      await checkTargets();
      await tap('#all-crew');
      const mates = page.locator('#roster [data-crew]');
      assert.equal(await mates.count(), count);
      const ids = await mates.evaluateAll(list => list.map(b => b.dataset.crew));
      assert.equal(new Set(ids).size, count);
      const marks = await mates.evaluateAll(list => list.map(b => {
        const mark = b.querySelector('.mark');
        return mark.getAttribute('class') + ' ' + mark.textContent;
      }));
      assert.equal(new Set(marks).size, count);
      const mate = mates.last();
      assert.match(await mate.innerText(), new RegExp(last));
      await mate.scrollIntoViewIfNeeded();
      await snap('crew-' + count);
      await mate.tap();
      assert.match(await text('#chosen'), new RegExp(last));
      await tap(room(2));
      assert.equal(await text('#where'), '→ Sails');
      await tap('#post');
      await tap('#clear');
      await tap('#all-crew');
      assert.match(await mate.innerText(), /Post Sails/);
      await tap('#close');
      await tap('#pause');
      await advance(5200);
      await tap('#all-crew');
      assert.match(await mate.innerText(), /Wayward · Sails · Post Sails/);
      assert.match(await label('#pause'), /Paused/);
      await tap('#close');
      await tap('#help');
      await tap('#restart');
      await tap('#retry');
      assert.equal(await text('#time'), '0:00');
      await tap('#all-crew');
      assert.equal(await mates.count(), count);
      assert.doesNotMatch(await mate.innerText(), /Post Sails/);
    }
    // Calling a worker back mid-hatch cannot instantly restart the wheel.
    await at(844, 390);
    await start();
    const helm = () => page.getAttribute(room(6), 'aria-description');
    assert.match(await helm(), /Kit on duty/);
    await tap('#kit');
    await tap(room(2));
    await tap('#pause');
    await advance(800);
    await tap('#help');
    await tap('#recall');
    assert.match(await helm(), /unattended/);
    await snap('ladder');
    await tap('#pause');
    await advance(600);
    assert.match(await helm(), /unattended/);
    await advance(200);
    assert.match(await helm(), /Kit on duty/);
    await start(3);
    assert.deepEqual(await page.evaluate(() => ({ ...localStorage })), { 'skeleton-crew.voyage': 'original' });
    assert.equal(await page.locator('#rooms button').count(), 6);
    assert.deepEqual(errors, []);
    console.log(engine.name(), 'passed deck movement, touch targets, camera changes and 4/6/16/24 crew');
  } finally {
    await browser.close();
  }
}
for (const engine of [chromium, webkit]) await run(engine);
