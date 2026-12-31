// Run against Vite or a built, static explore.html. See docs/SHIP-EXPLORER.md.
import assert from 'node:assert/strict';
const { webkit, chromium } = await import(process.env.PLAYWRIGHT_CORE || 'playwright');
const base = new URL(process.argv[2] || 'http://127.0.0.1:5173/skeleton-crew/explore.html');
const fleet = [['sloop', 'Kestrel', 2, 4], ['brigantine', 'Wayward', 3, 6], ['frigate', 'Tempest', 4, 10]];
const sizes = [[844,390], [667,320], [568,320], [390,844], [320,455], [430,932], [1024,768]];
for (const engine of [webkit,chromium]) {
  const browser = await engine.launch();
  const errors = [];
  try {
    const page = await browser.newPage({
      hasTouch:true, isMobile:true, deviceScaleFactor:2,
      viewport:{width:844,height:390}, reducedMotion:'reduce',
      storageState: { cookies: [], origins: [{ origin:base.origin,
        localStorage: [{name:'skeleton-crew.voyage',value:'before'}] }] },
    });
    page.setDefaultTimeout(6000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
    const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))));
    const pause = async () => {
      if (await page.getAttribute('#pause','aria-pressed') === 'false') await page.tap('#pause');
      await settle();
    };
    const snap = async name => {
      if (process.env.CAPTURES) await page.screenshot({path: process.env.CAPTURES + '/' + engine.name() + '-' + name + '.png',scale:'css'});
    };
    const check = async label => {
      const problems = await page.evaluate(() => {
        const bad = [...document.querySelectorAll('main button:not([data-bay])')].filter(b => {
          if (!b.getClientRects().length) return false;
          const r = b.getBoundingClientRect();
          return r.width < 43.98 || r.height < 43.98 || r.x < -.4 || r.y < -.4 || r.right > innerWidth + .4 ||
            r.bottom > innerHeight + .4 || !b.contains(document.elementFromPoint(r.x + r.width / 2,r.y + r.height / 2));
        }).map(b => b.id || b.textContent);
        if (document.documentElement.scrollWidth > innerWidth) bad.push('overflow');
        return bad;
      });
      assert.deepEqual(problems, [], label + ' inaccessible ' + problems.join(', '));
    };
    const select = async id => { await page.tap('[data-ship="' + id + '"]'); await settle(); };
    const deck = async row => {
      const selector = '[data-deck="' + row + '"]';
      await page.tap(selector);
      await settle();
      assert.equal(await page.getAttribute(selector,'aria-pressed'),'true', JSON.stringify(page.viewportSize()) + ' on ' + page.url() + ' deck ' + row);
    };
    const tapBay = async id => {
      const box = await page.locator('[data-bay="' + id + '"]').boundingBox();
      assert(box && box.width >= 44 && box.height >= 44, 'no reachable bay ' + id);
      await page.touchscreen.tap(box.x + box.width * .5,box.y + box.height * .49);
      await settle();
    };
    await page.goto(base.href);
    await page.waitForSelector('#ships button');
    await pause();
    for (const [width,height] of sizes) {
      await page.setViewportSize({width,height});
      await settle();
      for (const [id,name,count,crew] of fleet) {
        await select(id);
        assert.equal(await page.textContent('h1'),name);
        assert.equal(await page.locator('[data-deck]').count(),count);
        assert.equal(await page.getAttribute('#fit','aria-pressed'),'true');
        await check(id + ' ' + width);
        if (width === 390 || width === 844) await snap(id + '-' + width);
        await page.tap('#crew');
        assert.equal(await page.locator('[data-mate]').count(),crew);
        await page.tap('#done');
        for (let i=0; i<count; i++) {
          await deck(i);
          const visible = await page.locator('[data-bay]:not([hidden])').evaluateAll(list => list.map(el => Number(el.dataset.bay)));
          assert(visible.some(n => Math.floor(n/count) === i), 'no visible targets on ' + i);
        }
        await page.tap('#fit');
        await settle();
      }
    }
    await page.setViewportSize({width:844,height:390});
    await settle();
    await page.emulateMedia({reducedMotion:'no-preference'});
    for (const [id, name, count] of fleet) {
      const url = new URL(base);
      url.searchParams.set('ship',id);
      await page.goto(url.href);
      await page.waitForSelector('#ships button');
      await pause();
      assert.equal(await page.textContent('h1'), name);
      const scene = await page.locator('#sea').boundingBox();
      // A tap near the centre of the hull must zoom without issuing an order.
      await page.touchscreen.tap(scene.x + scene.width * .47, scene.y + scene.height * .68);
      await page.waitForTimeout(310);
      assert.equal(await page.getAttribute('#fit','aria-pressed'),'false');
      assert.equal(await page.isVisible('#selection'),false);
      await page.tap('#crew');
      await page.tap('[data-mate="kit"]');
      await page.waitForTimeout(310);
      await check(name + ' selected');
      assert.equal(await page.textContent('#chosen'),'Kit');
      await snap(id + '-helm');
      await deck(count-1);
      await page.waitForTimeout(310);
      await tapBay((count-1)*count);
      const job = count === 4 ? 'Brig' : 'Quarters';
      await page.waitForFunction(s => document.getElementById('duty').textContent === '→ ' + s,job);
      await snap(id + '-route');
      await page.tap('#locate');
      await page.tap('#pause');
      await page.waitForFunction(s => document.getElementById('duty').textContent === s,job,{timeout:10000});
      await pause();
      await snap(id + '-arrival');
      await page.tap('#clear');
      await page.tap('#fit');
      await page.waitForTimeout(310);
      await page.tap('#plus');
      await page.waitForTimeout(310);
      assert.equal(await page.getAttribute('#fit','aria-pressed'),'false');
      await page.tap('#minus');
      await page.waitForTimeout(310);
      assert.equal(await page.getAttribute('#fit','aria-pressed'),'true');
    }
    await select('sloop');
    await select('frigate');
    await page.tap('#crew');
    assert.match(await page.textContent('[data-mate="kit"]'),/Brig/);
    await page.tap('[data-mate="kit"]');
    await page.waitForTimeout(300);
    // Pinch, release one finger, and drag. Neither release may become an order.
    await page.evaluate(() => {
      const c = document.getElementById('sea');
      const b = c.getBoundingClientRect();
      const pointer = (type, pointerId, x, y) => c.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId,clientX:b.left+x,clientY:b.top+y,pointerType:'touch'}));
      // Synthetic pointers have no browser capture entry. The test stubs only capture.
      c.setPointerCapture = () => {};
      try {
        pointer('pointerdown',10,290,120); pointer('pointerdown',11,490,120);
        pointer('pointermove',11,640,120); pointer('pointerup',11,640,120);
        pointer('pointermove',10,140,200); pointer('pointerup',10,140,200);
        pointer('pointerdown',12,400,90); pointer('pointercancel',12,400,90);
      } finally { delete c.setPointerCapture; }
    });
    await settle();
    assert.equal(await page.textContent('#duty'),'Brig');
    assert.equal(await page.isDisabled('#plus'),true);
    await page.tap('#help');
    await page.tap('#labels');
    await page.tap('#motion');
    await page.tap('#done');
    assert.equal(await page.evaluate(() => localStorage.getItem('skeleton-crew.voyage')),'before');
    assert.deepEqual(errors,[]);
    console.log(engine.name(), 'passed all three ships, '+sizes.length+' viewports, deck jumps, orders, follow, pause and gestures');
  } finally { await browser.close(); }
}
