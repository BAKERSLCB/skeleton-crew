// Plays a fleet voyage from its first harbour to both endings. Same options as fleet-browser.mjs. See docs/FLEET-CRUISE.md.
//   node scripts/cruise-browser.mjs [url] [--engines chromium,webkit]     CAPTURES=dir saves pictures
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const core = process.env.PLAYWRIGHT_CORE;
const playwright = core ? await import(core) : createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), flag = args.indexOf('--engines');
const engines = (flag >= 0 ? args.splice(flag, 2)[1] : 'webkit,chromium').split(',');
const url = new URL(args[0] || 'http://127.0.0.1:5173/skeleton-crew/fleet.html');
const CRUISE = 'skeleton-crew.fleet-cruise', LEG = 'skeleton-crew.fleet-cruise-battle', FIGHT = 'skeleton-crew.fleet-battle', VOYAGE = 'skeleton-crew.voyage';

async function play(browser, name, hull, ending) {
  const errors = [], context = await browser.newContext({ hasTouch: true, isMobile: true, deviceScaleFactor: 2, reducedMotion: 'reduce', viewport: { width: 844, height: 390 },
    storageState: { cookies: [], origins: [{ origin: url.origin, localStorage: [{ name: VOYAGE, value: 'preserve' }] }] } });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message)); page.setDefaultTimeout(12000);
  const settled = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
  const tap = async s => { await page.tap(s); await settled(); };
  const saved = key => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key), cruise = () => saved(CRUISE);
  const snap = async n => { if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/${name}-${hull}-${n}.png`, scale: 'css' }); };
  const size = async (width, height) => { await page.setViewportSize({ width, height }); await settled(); await settled(); };
  /** Every button outside a scrolling list is on the screen, big enough and not covered. */
  const check = async () => assert.deepEqual(await page.evaluate(() => {
    const host = document.querySelector('dialog[open]') ?? document.querySelector('#port:not([hidden])');
    return [...host.querySelectorAll('button')].filter(b => {
      const r = b.getBoundingClientRect();
      if (!r.width) return false;
      if (r.width < 43.98 || r.height < 43.98 || r.left < -.1 || r.right > innerWidth + .1) return true;
      return !b.closest('dialog,#port-offers') && (r.top < -.1 || r.bottom > innerHeight + .1 || !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)));
    }).map(b => b.id || b.textContent);
  }), [], JSON.stringify(page.viewportSize()));
  const reload = async () => { await page.reload(); await page.waitForSelector('#fleet svg', { state: 'attached' }); await settled(); };
  /** Leaves one ship a splinter from sinking and the other ready to fire, then lets the guns finish it. */
  const decide = async win => {
    await page.evaluate(([key, win]) => {
      dispatchEvent(new Event('pagehide'));
      const s = JSON.parse(localStorage.getItem(key)), [safe, doomed] = win ? [s.player, s.enemy] : [s.enemy, s.player];
      doomed.hull = .5; safe.hull = safe.maxHull; for (const g of safe.guns) g.charge = .97;
      localStorage.setItem(key, JSON.stringify(s)); Storage.prototype.setItem = () => {};
    }, [LEG, win]);
    await reload(); await tap('#pause');
    await page.waitForSelector('#result:not([hidden])', { timeout: 40000 });
  };

  await page.goto(url.href); await page.waitForSelector('#offer-cruise[aria-pressed="true"]'); await check(); await snap('menu');
  await tap(`[data-ship="${hull}"]`); assert(await page.isVisible('#port'));
  for (const [w, h] of [[568, 320], [667, 320], [740, 323], [932, 430], [1024, 768], [844, 390]]) {
    await size(w, h); await check();
    for (const s of ['#port-crew', '#port-fit', '#port-log', '#port-menu']) { await tap(s); await check(); await tap('#done'); }
  }
  await size(390, 844); assert(!await page.isVisible('#port')); await size(844, 390);
  await snap('harbour');

  // Somebody signs on once. Coming back to the page finds the same harbour, with them aboard and paid.
  const start = await cruise(); assert.equal(start.ship.crew.length, 4);
  const hand = page.locator('.offer:enabled:has(canvas):has(.coin):not(:has(.no))').first(), who = await hand.getAttribute('data-offer');
  await hand.tap(); await check(); await snap('offer');
  await page.locator('[data-take]').dblclick(); await settled();
  const hired = await cruise(); assert.equal(hired.ship.crew.length, 5); assert.equal(hired.settled[who], 'joined'); assert(hired.gold < start.gold);
  assert(await page.locator(`[data-offer="${who}"]`).isDisabled());
  await reload(); assert(await page.isVisible('#port')); assert.deepEqual(await cruise(), hired);

  // To sea, and back to the same fight after a reload.
  await tap('#port-sail'); assert(!await page.isVisible('#port')); assert.equal((await cruise()).phase, 'sea');
  await tap('#pause'); await page.waitForTimeout(700); await tap('#pause');
  await page.evaluate(() => dispatchEvent(new Event('pagehide'))); const fight = await saved(LEG); assert(fight.elapsed > 0); assert.equal(fight.player.crew.length, 5);
  await reload(); await page.evaluate(() => dispatchEvent(new Event('pagehide'))); assert.deepEqual(await saved(LEG), fight);
  // A fight on its own does not disturb it.
  await tap('#fleet'); await tap('#offer-fight'); await tap('[data-ship="sloop"]'); assert.equal((await cruise()).phase, 'sea'); assert.equal((await saved(FIGHT)).player.hullClass, 'sloop');
  await tap('#fleet'); await tap('#offer-cruise'); await tap('#resume'); await page.evaluate(() => dispatchEvent(new Event('pagehide'))); assert.deepEqual(await saved(LEG), fight);

  if (ending === 'lost') {
    await decide(false); assert.equal(await page.textContent('#onward'), 'Captain’s log'); await tap('#onward');
    assert.equal(await page.textContent('#port-name'), 'Lost at sea'); await snap('lost');
    await reload(); assert.equal(await page.textContent('#port-name'), 'Lost at sea');
  } else {
    // Closing the page on the result does not lose it, and it is only paid once.
    await decide(true); await snap('won'); await reload();
    assert(await page.isVisible('#port')); const after = await cruise(); assert.equal(after.leg, 2); assert(after.gold > hired.gold); await snap('second');
    await reload(); assert.deepEqual(await cruise(), after);
    // Somebody off the beaten ship: every choice is on one card. Held, they are on the crew list, and one tap lets them go for nothing (#78).
    const row = page.locator('[data-captive]:enabled').first(), whose = await row.getAttribute('data-captive');
    for (const [w, h] of [[667, 320], [844, 390]]) { await size(w, h); await row.tap(); await check(); await snap(`survivor-${w}`); await tap('#done'); }
    await row.tap(); await page.locator('[data-choice="hold"]').dblclick(); await settled();
    const kept = await cruise(), them = kept.ship.crew.at(-1); assert.equal(kept.settled[whose], 'held'); assert.deepEqual(them.story, [{ kind: 'taken', leg: 2 }]); assert.equal(kept.gold, after.gold);
    await reload(); assert.deepEqual(await cruise(), kept); await tap('#port-crew'); await check(); await snap('held');
    await page.locator(`[data-free="${them.id}"]`).dblclick(); await settled(); await tap('#done');
    const free = await cruise(); assert.equal(free.gold, after.gold); assert(!free.ship.crew.some(p => p.story?.at(-1).kind === 'taken')); assert.equal(free.ship.crew.length + free.ashore.length, kept.ship.crew.length);
    while ((await cruise()).phase !== 'over') { await tap('#port-sail'); await decide(true); await tap('#onward'); }
    assert.equal(await page.textContent('#port-name'), 'The Black Fin is beaten'); await snap('beaten');
  }
  await tap('#port-new'); await tap(`[data-ship="${hull}"]`); assert.equal((await cruise()).leg, 1); assert.equal(await page.textContent('#port-leg'), 'Fight 1 of 6');
  assert.equal(await page.evaluate(k => localStorage.getItem(k), VOYAGE), 'preserve');
  assert.deepEqual(errors, []);
  await context.close();
}

for (const name of engines) {
  const browser = await playwright[name].launch();
  try {
    await Promise.all([play(browser, name, 'brigantine', 'won'), play(browser, name, 'sloop', 'lost')]);
    console.log(name, 'sailed a voyage to both endings: harbours, hiring, reloads, the fight between them and a new start');
  } finally { await browser.close(); }
}
