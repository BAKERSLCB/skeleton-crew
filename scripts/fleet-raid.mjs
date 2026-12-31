// From the ship menu to a win, using real touch coordinates. Nothing is injected into a battle or its saves.
// node scripts/fleet-browser.mjs [fleet.html URL] --raid [--engines chromium,webkit]     CAPTURES=dir saves pictures
import assert from 'node:assert/strict';
const RAID = 'skeleton-crew.fleet-raid', SINGLE = 'skeleton-crew.fleet-battle', VOYAGE = 'skeleton-crew.fleet-cruise';

export async function playRaid(browser, engine, url, width, height, hull) {
  const context = await browser.newContext({ hasTouch: true, isMobile: engine !== 'firefox', deviceScaleFactor: 2,
    viewport: { width, height }, reducedMotion: width < 500 ? 'reduce' : 'no-preference' });
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(10000); page.on('pageerror', e => errors.push(e.message));
  const tag = `${engine}-raid-${width}`, clock = page.clock;
  const snap = async label => {
    if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/${tag}-${label}.png`, scale: 'css' });
  };
  // Run every simulation tick, omitting the intervening paints. Frame gaps stay under the game's .25s clamp.
  const advance = async ms => { while (ms > 0) { await clock.fastForward(Math.min(200, ms)); ms -= 200; } };
  const box = async selector => {
    const r = await page.locator(selector).boundingBox();
    assert(r && r.width >= 43.99 && r.height >= 43.99, selector + ' is missing or too small');
    return r;
  };
  const tap = async (selector, x = .5, y = .5, delay = 100) => {
    const r = await box(selector), px = r.x + r.width * x, py = r.y + r.height * y;
    const hit = await page.evaluate(([sel, x, y]) => {
      const b = document.querySelector(sel), below = document.elementFromPoint(x, y);
      return b?.hasAttribute('data-bay') ? below?.id === 'sea' : b?.contains(below);
    }, [selector, px, py]);
    assert(hit, selector + ' was covered');
    await page.touchscreen.tap(px, py); await advance(delay);
  };
  const text = s => page.textContent(s), saved = key => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
  const state = async () => { await page.evaluate(() => dispatchEvent(new Event('pagehide'))); return saved(RAID); };
  const visible = async s => assert(await page.isVisible(s), s + ' should be visible');
  const report = async label => {
    const failures = await page.evaluate(() => {
      const bar = document.querySelector('#order'), bounds = bar.getBoundingClientRect();
      const items = [...bar.querySelectorAll('b,strong,span'), document.querySelector('#notice')];
      const errors = items.filter(s => !s.hidden && s.scrollWidth > s.clientWidth + 1).map(s => s.textContent);
      const notice = document.querySelector('#notice');
      if (!notice.hidden && notice.getBoundingClientRect().height > 65) errors.push('notice covers the battle');
      if (!bar.hidden) for (const el of document.querySelectorAll('#alerts button,#intent,#uneasy,#pause,#zoom button')) {
        const b = el.getBoundingClientRect();
        if (b.width && bounds.left < b.right && bounds.right > b.left && bounds.top < b.bottom && bounds.bottom > b.top) errors.push('order covers ' + el.textContent);
      }
      if (!bar.hidden) for (const room of document.querySelectorAll('#field.framed [data-side="1"]:not([hidden])')) {
        const b = room.getBoundingClientRect();
        if (bounds.left < b.right && bounds.right > b.left && bounds.bottom > b.top + .5) errors.push('order covers ' + room.getAttribute('aria-label'));
      }
      return errors;
    });
    assert.deepEqual(failures, [], label);
    await snap(label);
  };
  const reload = async () => {
    const was = await state(); assert(was);
    await page.reload(); await advance(700);
    assert.equal(await page.getAttribute('#pause', 'aria-pressed'), 'true');
    const now = await state();
    assert.equal(now.elapsed, was.elapsed); assert.deepEqual(now.raid, was.raid);
    assert.deepEqual(now.player.crew.map(p => p.transit), was.player.crew.map(p => p.transit));
  };
  const party = async () => {
    await tap('#party'); await visible('#raid-board');
    const selected = () => page.locator('[data-raider][aria-pressed=true]').evaluateAll(es => es.map(e => e.dataset.raider));
    assert.deepEqual(await selected(), ['nell', 'vesper']);
    const cutOff = await page.locator('#muster').evaluate(list => {
      const frame = list.getBoundingClientRect();
      return [...list.querySelectorAll('[aria-pressed=true]')].some(b => {
        const r = b.getBoundingClientRect();
        return r.top < frame.top - 1 || r.bottom > frame.bottom + 1;
      });
    });
    assert(!cutOff, 'A suggested pirate was hidden at ' + width);
    await snap('party');
    if (hull === 'galleon') {
      // All 14 hands must be within reach, with Board and Done out of the way.
      const seen = new Set();
      const through = async step => {
        for (let pageNo = 0; pageNo < 8; pageNo++) {
          const visible = await page.locator('#muster').evaluate(list => {
            const viewport = list.getBoundingClientRect();
            return [...list.children].filter(b => {
              const r = b.getBoundingClientRect();
              return r.top >= viewport.top - 1 && r.bottom <= viewport.bottom + 1;
            }).map(b => b.dataset.raider);
          });
          for (const id of visible) seen.add(id);
          if (await page.isDisabled(step)) return;
          await tap(step);
        }
        assert.fail('The crew list did not reach the end');
      };
      await through('#later'); assert.equal(seen.size, 14);
      const last = '#muster button:last-child';
      await tap(last); assert.equal((await selected()).length, 3);
      await tap(last); await through('#earlier');
      assert.deepEqual(await selected(), ['nell', 'vesper']);
    }
    await tap('[data-raider=vesper]'); assert.deepEqual(await selected(), ['nell']);
    await tap('[data-raider=vesper]'); assert.deepEqual(await selected(), ['nell', 'vesper']);
  };
  const commit = async () => {
    await tap('#raid-board', .5, .5, 750);
    const target = '#targets [data-chest]';
    assert.equal(await page.locator(target).count(), 1);
    assert.match(await page.getAttribute(target, 'aria-label'), /^Board Cargo 1.*pay chest/);
    const rooms = await page.locator('[data-side="1"]:visible').count();
    assert.equal(rooms, 20);
    await report('target');
    if (width === 480) {
      // Enough width for a longer caption, but still only 300px for the header, four decks and orders.
      await page.setViewportSize({ width: 600, height }); await advance(500);
      await report('short');
      await page.setViewportSize({ width, height }); await advance(500);
    }
    await tap(target, .1, .82, 750);
    const c = await state();
    assert.equal(c.elapsed, 0);
    assert.deepEqual(c.player.crew.filter(p => p.transit?.destinationRoom === 17).map(p => p.id), ['nell', 'vesper']);
    await report('queued');
  };
  const waitFor = async (selector, value, ms) => {
    for (let left = ms; left > 0; left -= 400) {
      if (await page.getAttribute(selector, 'data-action') === value && await page.isVisible(selector)) return;
      await advance(400);
    }
    assert.fail('Missing ' + value + ', saw ' + await text('#order'));
  };
  try {
    const start = new Date('2026-10-10T20:00:00Z');
    await clock.install({ time: start }); await clock.pauseAt(new Date(+start + 1000));
    await page.goto(url.href); await advance(700);
    await tap('#offer-raid'); await visible('#brief');
    assert.match(await text('#brief'), /before either ship sinks/);
    await snap('menu');
    for (const ship of await page.locator('#choices button').all()) {
      const r = await ship.boundingBox();
      assert(r.y + r.height <= height - 8, 'ship card cut off at ' + width);
    }
    await tap(`[data-ship="${hull}"]`, .5, .43, 700); await report('start');
    if (width < 500) {
      await tap('#help'); await page.locator('#labels').scrollIntoViewIfNeeded(); await tap('#labels'); await tap('#done');
      await advance(600);
    }
    await party(); await commit();
    await tap('#pause'); await advance(15100);
    await tap('#clear'); await report('crossing');
    assert((await state()).player.crew.some(p => p.transit?.phase === 'crossing'));
    if (width < 500) {
      await reload(); await visible('#party'); await tap('#pause');
    }
    await advance(4400); await report('rail');
    if (width < 500) {
      // The captain is busy defending the wheel when Nell picks up the chest.
      await tap('#wheel', .5, .5, 400);
      await visible('#back');
    }
    if (width === 568) {
      // A long press to pick the party spans the last part of opening the chest.
      // The button becomes Come home under the finger. Releasing must not issue that new order.
      await advance(6500);
      assert.equal((await state()).raid.chest.state, 'opening');
      const r = await box('#party');
      await page.mouse.move(r.x + r.width - 20, r.y + r.height / 2);
      await page.mouse.down(); await advance(1000); await page.mouse.up(); await advance(100);
      await visible('#party[data-action=recall]');
      assert.equal((await state()).player.crew.find(p => p.id === 'nell').transit, null);
    }
    await waitFor('#party', 'recall', 13000);
    const theft = await state(), name = theft.player.crew.find(p => p.id === theft.raid.chest.by).name;
    assert.equal(theft.raid.chest.state, 'carried');
    assert.match(await text('#order'), new RegExp(name + ' has the chest.*HP'));
    await report('stolen');
    assert(!(await page.isVisible('#result')));
    await advance(1100);
    await tap('#party'); await advance(400); await report('return');
    if (width < 500) {
      await visible('#back');
      assert.deepEqual((await state()).helm.orders.player, theft.helm.orders.player);
    }
    assert((await state()).player.crew.find(p => p.id === theft.raid.chest.by).transit.retreat);
    for (let i = 0; i < 24; i++) {
      const person = (await state()).player.crew.find(p => p.id === theft.raid.chest.by);
      if (person.transit.phase === 'crossing') break;
      await advance(400);
    }
    const back = await state(), raider = back.player.crew.find(p => p.id === theft.raid.chest.by);
    assert.equal(raider.transit.phase, 'crossing'); assert(raider.health > 0);
    await report('rope');
    if (width < 500) {
      await reload(); assert((await text('#order')).includes(name)); await tap('#pause');
    }
    await advance(4900);
    await visible('#result'); assert.equal(await text('#result h2'), 'Chest secured');
    assert.match(await text('#ashore'), new RegExp(name + ' got home.*10 of 10 enemies still up'));
    assert.equal(await saved(RAID), null);
    await snap('home');
    console.log(tag, (await text('#ashore')).replace('\n', ', '));
    await tap('#again', .5, .5, 700);
    assert.equal((await state()).raid.chest.state, 'hold');
    assert.equal((await state()).elapsed, 0);
    if (width < 500) {
      // A single hand can make it as far as the hold. The guard pins her, and help is still available.
      await tap('#party'); await tap('[data-raider=vesper]'); await tap('#raid-board', .5, .5, 700);
      await tap('#targets [data-chest]', .78, .7, 700); await tap('#pause'); await advance(24600);
      await report('blocked'); assert.match(await text('#order'), /1 vs 1 · Blocked/);
      assert.equal((await state()).raid.chest.state, 'hold');
      assert.match(await text('#order'), /Hook ready/);
      await waitFor('#party', 'muster', 8000);
      await tap('#party'); assert.equal(await page.locator('[data-raider=nell]').count(), 0);
      await visible('[data-raider=vesper]'); await tap('#done'); await tap('#pause');
      const one = await state();
      await tap('#fleet'); await tap('#offer-fight'); await tap('[data-ship=sloop]');
      assert.equal((await saved(SINGLE)).player.hullClass, 'sloop');
      await tap('#fleet'); await tap('#offer-cruise'); await tap('[data-ship=frigate]'); await visible('#port');
      const cruise = await saved(VOYAGE); assert.equal(cruise.hull, 'frigate');
      await tap('#port-menu'); await tap('#offer-raid');
      await tap('[data-ship=sloop]'); await visible('#stay'); await tap('#stay');
      await tap('#port-menu'); await tap('#offer-raid'); await tap('#resume');
      assert.equal((await state()).elapsed, one.elapsed);
      assert.equal((await saved(SINGLE)).player.hullClass, 'sloop'); assert.deepEqual(await saved(VOYAGE), cruise);
      assert.match(await text('#order'), /Blocked/);
      // Pick up the same attempt and send the suggested relief party through the same hold.
      await tap('#party');
      assert.equal(await text('#raid-board'), 'Board with 2 ›');
      await tap('#raid-board', .5, .5, 700); await tap('#targets [data-chest]', .82, .27, 700);
      // Keep aiming during the relief party's attempt. The chest on Sea must leave all 20 targets clear.
      await tap('#clear'); await tap('#aim', .5, .5, 700);
      const previous = (await state()).target;
      await tap('#pause');
      for (let i = 0; i < 70 && !await page.isVisible('#wide .treasure:visible'); i++) await advance(400);
      await visible('#wide .treasure:visible');
      assert.match(await page.getAttribute('#wide', 'aria-label'), /Vesper has the chest/);
      assert.match(await text('#spoken'), /Vesper has the chest · Sea to recall/);
      assert.equal(await page.locator('[data-side="1"]:visible').count(), 20);
      assert.match(await text('#order'), /Tap an enemy room/);
      await report('relief-aim');
      await tap('#wide', .5, .5, 500);
      await visible('#party[data-action=recall]');
      assert.match(await text('#order'), /Vesper has the chest/);
      await report('relief');
      await tap('#party'); await visible('#cancel');
      assert.equal((await state()).target, previous);
      assert.match(await text('#notice'), /Vesper is bringing the chest home/);
      await tap('#enemy', .5, .5, 600);
      const next = previous === 4 ? 2 : 4;
      await tap(`[data-side="1"][data-bay="${next}"]`, .6, .65, 500);
      assert.equal((await state()).target, next);
      await advance(13000);
      await visible('#result'); assert.match(await text('#ashore'), /Vesper got home/);
      console.log(tag, 'solo guard, reinforcement to victory and three independent saves passed');
    }
    assert.deepEqual(errors, []);
  } catch (e) {
    await snap('failure').catch(() => {}); console.error(tag, errors); throw e;
  } finally { await context.close(); }
}
