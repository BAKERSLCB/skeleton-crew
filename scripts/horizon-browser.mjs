// Run with an installed Playwright or PLAYWRIGHT_CORE. BROWSERS=chromium plays in one engine only. See docs/HORIZON.md.
import assert from 'node:assert/strict';
const playwright = await import(process.env.PLAYWRIGHT_CORE || 'playwright');
const engines = (process.env.BROWSERS || 'webkit,chromium').split(',').map(name => playwright[name]);
const url = new URL(process.argv[2] || 'http://127.0.0.1:5173/skeleton-crew/horizon.html');
const ships = [['sloop',3,2,4],['brigantine',4,3,6],['frigate',5,4,10],['galleon',7,4,14]];
for (const engine of engines) {
  const browser = await engine.launch();
  try {
    const errors = [];
    const page = await browser.newPage({ hasTouch:true, isMobile:true, deviceScaleFactor:2, reducedMotion:'reduce',
      viewport:{width:390,height:844}, storageState: { cookies:[], origins:[{ origin:url.origin,
        localStorage:[{ name:'skeleton-crew.voyage',value:'preserve' }] }] } });
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
    page.setDefaultTimeout(7500);
    const settled = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))));
    const tap = async s => { await page.tap(s); await settled(); };
    const size = async (width,height) => { await page.setViewportSize({ width,height }); await settled(); };
    const text = s => page.textContent(s);
    const selected = async s => assert.equal(await page.getAttribute(s,'aria-pressed'),'true',s);
    const snap = async name => {
      if (process.env.CAPTURES) await page.screenshot({path:process.env.CAPTURES + '/' + engine.name() + '-' + name + '.png',scale:'css'});
    };
    const fleet = async id => { await tap('#fleet'); await tap('[data-ship="' + id + '"]'); };
    const bay = async (side,id) => {
      const s = '[data-side="' + side + '"][data-bay="' + id + '"]';
      const box = await page.locator(s).boundingBox();
      assert(box && box.width >= 44 && box.height >= 44, 'Unreachable ' + s);
      await page.touchscreen.tap(box.x + box.width / 2,box.y + box.height / 2);
      await settled();
    };
    const check = async () => {
      const issues = await page.evaluate(() => {
        const bad = [];
        for (const b of document.querySelectorAll('main button:not([data-bay])')) {
          if (!b.getClientRects().length) continue;
          const r = b.getBoundingClientRect();
          if (r.width < 43.98 || r.height < 43.98 || r.left < -.1 || r.right > innerWidth + .1 ||
              r.top < -.1 || r.bottom > innerHeight + .1 ||
              !b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))) bad.push(b.id || b.textContent);
        }
        return bad;
      });
      assert.deepEqual(issues,[],JSON.stringify(page.viewportSize()) + ' at ' + page.url() + ' ' + issues);
    };
    await page.goto(url.href);
    await page.waitForSelector('#turn');
    assert(!await page.isVisible('#sea'));
    await size(844,390);
    await page.waitForSelector('#fleet svg');
    await tap('#fleet'); await size(390,844); assert(await page.isVisible('#turn'));
    assert(!await page.isVisible('dialog')); await size(844,390); await tap('#done');
    for (const [id,cols,rows,crew] of ships) {
      await fleet(id);
      await tap('#pause'); await selected('#wide'); await check(); await snap(id);
      assert.equal(await page.locator('[data-side="0"]').count(),cols * rows);
      await tap('#crew');
      assert.equal(await page.locator('[data-mate]').count(),crew);
      await tap('[data-mate="kit"]'); await check();
      for (let i=0;i<rows;i++) {
        const s = '[data-deck="' + i + '"]';
        await tap(s); await selected(s);
      }
      await bay(0,cols*(rows-1));
      assert.match(await text('#duty'),/→ (Quarters|Brig)/);
      await tap('#enemy'); await selected('#enemy');
      await tap('#wide'); await selected('#wide');
      await tap('#locate'); await selected('#locate');
      await tap('#clear');
      await tap('#steer'); await tap('[data-mode="close"]');
      assert.match(await text('#notice'),/Helm/);
      await tap('#wide'); await tap('#plus'); await selected('#home'); await tap('#minus'); await selected('#wide');
      await tap('#aim'); await selected('#enemy'); await selected('#aim');
      const gun = page.locator('[data-side="1"][aria-label^="Target Deck gun"]:not([hidden])').first();
      await bay(1,Number(await gun.getAttribute('data-bay')));
      assert.match(await text('#notice'),/Target set/);
      await tap('#fire'); await selected('#wide');
      assert(await page.isDisabled('#fire'));
      await tap('#pause');
      await page.waitForFunction(()=> document.querySelector('#enemy .hp').textContent === '88');
      await tap('#pause');
      await size(390,844); await size(844,390); await selected('#pause');
      await tap('#help'); await tap('#reset'); await tap('#confirm'); await selected('#wide');
      assert.equal(await text('#enemy .hp'),'100');
    }
    for (const [w,h] of [[400,268],[480,300],[568,320],[667,328],[740,323],[844,390],[932,430],[1024,768]]) {
      await size(w,h); await check(); await tap('#home'); await check();
      await tap('#enemy'); await check(); await tap('#wide');
    }
    await size(844,390);
    await page.emulateMedia({reducedMotion:'no-preference'});
    const rect = await page.locator('#sea').boundingBox();
    const swipe = async (a,b) => {
      await page.mouse.move(a,rect.y+112); await page.mouse.down();
      await page.mouse.move(b,rect.y+110,{steps:3}); await page.mouse.up();
      await page.waitForTimeout(500);
    };
    await swipe(640,210); await selected('#enemy'); await swipe(205,690); await selected('#home');
    await tap('#wide'); await page.waitForTimeout(500);
    await tap('#line');
    await page.waitForFunction(()=>document.querySelector('#line').textContent === 'Board');
    await tap('#line'); await page.waitForTimeout(770); await snap('crossing');
    await page.waitForFunction(()=>document.querySelector('#line').textContent === 'Aboard');
    await tap('#pause'); await snap('raid');
    await fleet('sloop'); await fleet('galleon');
    assert.equal(await text('#line'),'Aboard');
    await selected('#pause');
    await tap('#pause');
    await tap('#steer'); await tap('[data-mode="open"]');
    await page.waitForFunction(()=>document.querySelector('#steer').textContent === 'Fleeing');
    assert.equal(await page.evaluate(()=>localStorage.getItem('skeleton-crew.voyage')),'preserve');
    assert.deepEqual(errors,[]);
    console.log(engine.name(),'passed all four ships, rotation, eight landscape sizes, deck jumps, orders, aiming, swipes, harpoon and boarding');
  } finally { await browser.close(); }
}
