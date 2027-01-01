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

/** Every button outside a scrolling list is on the screen, big enough and not covered. */
const onScreen = async page => assert.deepEqual(await page.evaluate(() => {
  const host = document.querySelector('dialog[open]') ?? document.querySelector('#port:not([hidden])');
  const hit = b => { const r = b.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return b.contains(top) ? '' : top?.id || top?.tagName || 'nothing'; };
  return [...host.querySelectorAll('button,#port-hull')].filter(b => {
    const r = b.getBoundingClientRect();
    if (!r.width) return false;
    if (b.id !== 'port-hull' && (r.width < 43.98 || r.height < 43.98) || r.left < -.1 || r.right > innerWidth + .1) return true;
    return !b.closest('dialog,#port-offers') && (r.top < -.1 || r.bottom > innerHeight + .1 || hit(b));
  }).map(b => { const r = b.getBoundingClientRect(); return `${b.id || b.textContent} ${[r.x, r.y, r.width, r.height].map(Math.round)} under ${hit(b) || 'nothing'}`; });
}), [], JSON.stringify(page.viewportSize()));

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
  const check = () => onScreen(page);
  const reload = async () => { await page.reload(); await page.waitForSelector('#fleet svg', { state: 'attached' }); await settled(); };
  /** Leaves one ship a splinter from sinking and the other ready to fire, then lets the guns finish it. */
  const decide = async win => {
    // About one ready broadside in six misses, and a crew may take minutes over the next. So they are readied again.
    for (let i = 0; i < 6; i++) {
      if (i && await page.isVisible('#result')) return;
      await page.evaluate(([key, win]) => {
        dispatchEvent(new Event('pagehide'));
        const s = JSON.parse(localStorage.getItem(key)), [safe, doomed] = win ? [s.player, s.enemy] : [s.enemy, s.player];
        doomed.hull = .5; safe.hull = safe.maxHull; for (const g of safe.guns) g.charge = .97;
        localStorage.setItem(key, JSON.stringify(s)); Storage.prototype.setItem = () => {};
      }, [LEG, win]);
      await reload(); await tap('#pause');
      if (await page.waitForSelector('#result:not([hidden])', { timeout: i < 5 ? 8000 : 40000 }).then(() => true, e => { if (i === 5) throw e; })) return;
    }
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

/** Ways a hurried thumb, a keyboard or a second tab once lost a voyage or its gold. Each runs on its own and all are reported. */
const slips = {
  'A crew memory names a shipmate after later victories, including on the way back to sea': async t => {
    await t.later({});
    const saved = await t.saved(CRUISE);
    for (const [id, mate] of [['nell', 'rook'], ['rook', 'nell']]) {
      saved.memory.find(p => p.id === id).memories = [{ kind: 'side-by-side', with: mate, arrival: 2 }, { kind: 'victory', arrival: 4 }];
    }
    await t.put(CRUISE, saved); await t.reload();
    for (const [w, h] of [[568, 320], [844, 390]]) {
      await t.size(w, h); await t.tap('#port-crew'); await t.check();
      const card = '[data-profile="nell"]';
      assert.match(await t.text(card), /Fought beside Rook/);
      if (w === 844) {
        await t.page.focus(card); await t.page.keyboard.press('Enter'); await t.settled();
      } else await t.tap(card);
      await t.check();
      assert.match(await t.text('#journal'), /Mender.*Won a battle.*Fought beside Rook/);
      if (w === 844) {
        assert(await t.page.locator('#company').evaluate(b => document.activeElement === b));
        await t.page.keyboard.press('Enter'); await t.settled();
      } else await t.tap('#company');
      assert(await t.page.locator(card).evaluate(b => document.activeElement === b));
      await t.tap('#done');
      assert.deepEqual(await t.saved(CRUISE), saved, 'Reading the log changed the voyage');
      await t.reload();
    }
    await t.tap('#port-sail'); await t.tap('#crew');
    assert.match(await t.text('[data-mate="nell"]'), /Fought beside Rook/);
  },
  'Restart fight in a voyage plays this leg again and touches nothing else': async t => {
    await t.open(); await t.tap('#offer-fight'); await t.tap('[data-ship="galleon"]'); await t.run(500); await t.tap('#pause');
    const single = await t.saved(FIGHT); assert(single.elapsed > 0);
    await t.sail(); const before = await t.saved(CRUISE); await t.run(900); await t.tap('#help'); await t.tap('#reset'); assert.match(await t.text('dialog'), /voyage/i); await t.check();
    await t.tap('#done'); assert(!await t.page.isVisible('dialog')); await t.tap('#help'); await t.tap('#reset'); await t.page.waitForTimeout(650); await t.tap('#confirm');
    const fight = await t.saved(LEG); assert.equal(fight.elapsed, 0); assert.equal(fight.battleId, before.battle.id); assert.equal(fight.player.crew.length, 4);
    assert.deepEqual(await t.saved(CRUISE), before); assert.deepEqual(await t.saved(FIGHT), single);
    await t.reload(); assert.equal(await t.text('#name'), 'Wayward'); assert.equal(await t.page.evaluate(() => localStorage.getItem('skeleton-crew.fleet-mode')), 'cruise');
  },
  'Continue in the ship menu keeps what was just played': async t => {
    await t.open(); await t.tap('#offer-fight'); await t.tap('[data-ship="sloop"]'); await t.run(900);
    await t.tap('#fleet'); const single = (await t.saved(FIGHT)).elapsed; assert(single > .5, `Only ${single} s kept`); await t.tap('#offer-cruise'); await t.tap('[data-ship="brigantine"]');
    await t.tap('#port-sail'); await t.run(900); await t.tap('#fleet'); const leg = (await t.saved(LEG)).elapsed; assert(leg > .5, `Only ${leg} s kept`);
    await t.tap('#resume'); await t.leave(); assert((await t.saved(LEG)).elapsed >= leg, 'The leg went back');
    await t.tap('#fleet'); await t.tap('#offer-fight'); await t.tap('#resume'); await t.leave(); assert.equal((await t.saved(FIGHT)).elapsed, single);
    await t.tap('#fleet'); await t.tap('#offer-cruise'); await t.tap('#resume'); await t.leave(); assert((await t.saved(LEG)).elapsed >= leg);
  },
  'The ship menu asks before it ends a voyage or a fight': async t => {
    await t.later({ gold: 61 }); const before = await t.saved(CRUISE);
    for (const [w, h] of [[568, 320], [667, 320]]) {
      await t.size(w, h); await t.tap('#port-menu'); await t.check(); await t.twice('[data-ship="brigantine"]'); assert.deepEqual(await t.saved(CRUISE), before, 'One tap ended the voyage'); assert(!await t.page.isVisible('dialog'));
      for (const ship of ['sloop', 'frigate', 'galleon']) {
        await t.tap('#port-menu'); await t.twice(`[data-ship="${ship}"]`); assert.deepEqual(await t.saved(CRUISE), before, 'A double tap ended the voyage');
        if (!await t.page.isVisible('dialog')) { await t.tap('#port-menu'); await t.tap(`[data-ship="${ship}"]`); }
        await t.check(); assert.match(await t.text('dialog'), /fight 5 of 6/); await t.page.waitForTimeout(650); await t.tap('#stay'); assert(await t.page.isVisible('#port'));
      }
    }
    await t.tap('#port-menu'); await t.tap('#anew'); await t.page.waitForTimeout(650); await t.tap('#stay'); assert.deepEqual(await t.saved(CRUISE), before);
    await t.tap('#port-menu'); await t.tap('#offer-fight'); await t.tap('[data-ship="frigate"]'); await t.run(500); await t.tap('#fleet'); await t.tap('[data-ship="sloop"]'); await t.check(); await t.page.waitForTimeout(650); await t.tap('#stay');
    assert.equal((await t.saved(FIGHT)).player.hullClass, 'frigate'); await t.tap('#fleet'); await t.tap('[data-ship="sloop"]'); await t.page.waitForTimeout(650); await t.tap('dialog [data-sure]'); assert.equal((await t.saved(FIGHT)).player.hullClass, 'sloop');
    await t.tap('#fleet'); await t.tap('#offer-cruise'); await t.tap('#anew'); await t.page.waitForTimeout(650); await t.tap('dialog [data-sure]'); assert.equal((await t.saved(CRUISE)).leg, 1); assert.equal((await t.saved(CRUISE)).hull, 'brigantine');
  },
  'A double tap in harbour pays once': async t => {
    for (const [w, h] of [[667, 320], [568, 320]]) for (const nth of [0, 1, 3]) {
      await t.later({ gold: 60, hull: 'frigate', worn: [0, 3, 5, 6, 9, 12] }); await t.size(w, h);
      const row = t.page.locator('[data-offer^="5:room"]').nth(nth), id = await row.getAttribute('data-offer'), before = await t.saved(CRUISE);
      await t.twice(`[data-offer="${id}"]`); const after = await t.saved(CRUISE);
      assert.deepEqual(Object.keys(after.settled).filter(k => !(k in before.settled)), [id], 'It paid for something else'); assert(after.gold < before.gold);
      assert.equal(await t.page.locator('[data-offer^="5:room"]').nth(nth).getAttribute('data-offer'), id, 'The row moved');
    }
    // The second tap on a dialog that has closed is not for the row that lay behind it.
    for (const [w, h] of [[667, 320], [844, 390]]) {
      await t.later({ gold: 200, worn: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] }); await t.size(w, h); const before = await t.saved(CRUISE);
      await t.tap('#port-log'); await t.page.evaluate(() => { document.querySelector('#port-offers').scrollTop = 600; }); await t.page.waitForTimeout(650); await t.twice('#done'); assert.deepEqual(await t.saved(CRUISE), before, `Done at ${w} also bought something`);
    }
    for (const [w, h] of [[667, 320], [568, 320], [844, 390]]) {
      await t.later({ gold: 100 }); await t.size(w, h); await t.tap('#port-sail'); await t.decide(LEG, true, true); const before = await t.saved(CRUISE); assert.equal(before.leg, 6);
      await t.twice('#onward'); assert.deepEqual(await t.saved(CRUISE), before, `Into harbour at ${w} also bought something`);
    }
  },
  'Holding the second press on Into harbour leaves survivors for the captain': async t => {
    await t.later({ gold: 100 }); await t.size(568, 320); await t.tap('#port-sail'); await t.decide(LEG, true, true);
    const before = await t.saved(CRUISE);
    assert.equal(before.leg, 6);
    assert(before.survivors.length > 1);
    await t.holdSecond('#onward');
    assert(await t.page.isVisible('#port-ashore'));
    assert.deepEqual(await t.saved(CRUISE), before, 'Into harbour also sent the survivors ashore');
    await t.page.waitForTimeout(650);
    await t.tap('#port-ashore');
    assert.deepEqual((await t.saved(CRUISE)).survivors, [], 'A deliberate decision was ignored');
  },
  'A slow double tap or a third tap ends and pays for nothing': async t => {
    const times = async (s, waits) => { const b = await t.page.locator(s).boundingBox(), x = b.x + b.width * .3, y = b.y + b.height / 2; await t.page.touchscreen.tap(x, y); for (const ms of waits) { await t.page.waitForTimeout(ms); await t.page.touchscreen.tap(x, y); } await t.settled(); };
    for (const waits of [[430], [160, 190], [160, 190, 300]]) for (const [w, h] of [[568, 320], [667, 320]]) {
      await t.open(); await t.page.evaluate(() => localStorage.clear()); await t.reload(); await t.size(w, h); if (!await t.page.isVisible('dialog')) await t.tap('#fleet'); await t.tap('#offer-fight'); await t.tap('[data-ship="frigate"]'); await t.run(400);
      await t.tap('#fleet'); await t.page.waitForTimeout(650); await times('[data-ship="brigantine"]', waits); assert.equal((await t.saved(FIGHT)).player.hullClass, 'frigate', `${waits} ms at ${w} ended the fight`);
      await t.later({ gold: 200, worn: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] }); await t.size(w, h); const before = await t.saved(CRUISE);
      await t.tap('#port-log'); await t.page.evaluate(() => { document.querySelector('#port-offers').scrollTop = 600; }); await t.page.waitForTimeout(650); await times('#done', waits); assert.deepEqual(await t.saved(CRUISE), before, `${waits} ms at ${w} paid for a room`);
    }
  },
  'A double tap in the crew list sends nobody away': async t => {
    for (const [w, h] of [[568, 320], [667, 320]]) {
      await t.open(); await t.page.evaluate(() => localStorage.clear()); await t.reload(); await t.size(w, h); await t.tap('#offer-fight'); await t.tap('[data-ship="brigantine"]'); await t.tap('#home'); await t.tap('#home'); await t.leave();
      const posts = async () => (await t.saved(FIGHT)).player.crew.map(p => p.destination), before = await posts(), ids = (await t.saved(FIGHT)).player.crew.map(p => p.id);
      for (const id of ids) { await t.tap('#crew'); await t.page.waitForTimeout(650); await t.twice(`[data-mate="${id}"]`); await t.leave(); assert.deepEqual(await posts(), before, `Two taps on ${id} at ${w} gave an order`); if (await t.page.isVisible('dialog')) await t.tap('#done'); await t.page.waitForTimeout(650); await t.tap('#clear'); }
    }
  },
  'Holding the second press as Crew closes never sends Vesper across the deck': async t => {
    await t.size(568, 320); await t.open(); await t.tap('#offer-fight'); await t.tap('[data-ship="brigantine"]');
    await t.tap('#home'); await t.leave();
    const posts = async () => (await t.saved(FIGHT)).player.crew.map(p => p.destination), before = await posts();
    await t.tap('#crew');
    await t.holdSecond('[data-mate="vesper"]'); await t.leave();
    assert.equal(await t.text('#chosen'), 'Vesper');
    assert.deepEqual(await posts(), before);
  },
  'Pause answers right after Done': async t => {
    for (const [w, h] of [[568, 320], [667, 320]]) {
      await t.open(); await t.page.evaluate(() => localStorage.clear()); await t.reload(); await t.size(w, h); await t.tap('#offer-fight'); await t.tap('[data-ship="brigantine"]'); await t.page.waitForTimeout(650); await t.tap('#pause');
      await t.tap('#power'); await t.page.waitForTimeout(650); await t.tap('#done'); await t.page.waitForTimeout(150); await t.tap('#pause'); const at = (await t.saved(FIGHT)).elapsed; await t.page.waitForTimeout(500); await t.leave(); assert.equal((await t.saved(FIGHT)).elapsed, at, `Pause was not heard at ${w}`);
    }
  },
  'Without storage the ship menu still asks': async t => {
    await t.later({ gold: 61 }); await t.tap('#port-sail'); await t.decide(LEG, true); await t.page.evaluate(() => { for (const f of ['getItem', 'setItem', 'removeItem']) Storage.prototype[f] = () => { throw new Error('blocked'); }; });
    await t.tap('#fleet'); assert(await t.page.isVisible('#resume')); await t.tap('[data-ship="sloop"]'); assert.match(await t.text('dialog'), /ends it/); await t.page.waitForTimeout(650); await t.tap('#stay');
    await t.tap('#fleet'); await t.tap('#resume'); assert(await t.page.isVisible('#port')); assert.equal(await t.text('#port-leg'), 'Fight 6 of 6');
  },
  'A voyage whose save is gone still comes home at the first tap': async t => {
    await t.later({ gold: 100 }); await t.tap('#port-sail'); await t.decide(LEG, true); await t.page.evaluate(() => localStorage.clear()); await t.tap('#onward'); assert(await t.page.isVisible('#port')); assert.equal(await t.text('#port-leg'), 'Fight 6 of 6');
  },
  'Fitting by keyboard keeps its place': async t => {
    await t.later({ gold: 200, hull: 'galleon' }); const row = await t.page.locator('.offer', { hasText: 'Harpoon' }).first().getAttribute('data-offer'), enter = async s => { await t.page.focus(s); await t.page.keyboard.press('Enter'); await t.settled(); };
    await enter(`[data-offer="${row}"]`); await enter('[data-take]'); const chip = '[data-item="harpoon"][aria-pressed="false"]:not([disabled])', bay = await t.page.locator(chip).first().getAttribute('data-socket'); await enter(chip);
    assert.equal(await t.page.evaluate(() => `${document.activeElement.dataset.socket} ${document.activeElement.dataset.item}`), `${bay} harpoon`); await enter('#done'); assert.equal(await t.page.evaluate(() => document.activeElement.dataset.offer ?? document.activeElement.outerHTML.slice(0, 200)), row);
  },
  'A keyboard stays where it was after paying, and never sets sail': async t => {
    await t.later({ gold: 70, hull: 'galleon', health: 1, worn: [2, 4] });
    const enter = async s => { await t.page.focus(s); await t.page.keyboard.press('Enter'); await t.page.waitForTimeout(60); await t.page.keyboard.press('Enter'); await t.page.waitForTimeout(60); return t.page.evaluate(() => { const a = document.activeElement; return a.dataset.offer ?? a.id; }); };
    assert.equal(await enter('[data-offer="5:hull:1"]'), '5:hull:1'); assert.equal((await t.saved(CRUISE)).phase, 'harbour'); assert.equal((await t.saved(CRUISE)).ship.hull, 31);
    assert.equal(await enter('#port-mend'), 'port-mend'); assert.equal((await t.saved(CRUISE)).phase, 'harbour');
    const who = await t.page.locator('.offer:has(canvas):has(.coin):not(:has(.no))').first().getAttribute('data-offer');
    await t.page.focus(`[data-offer="${who}"]`); await t.page.keyboard.press('Enter'); await t.page.focus('[data-take]'); await t.page.keyboard.press('Enter'); await t.page.waitForTimeout(60);
    assert.equal((await t.saved(CRUISE)).settled[who], 'joined'); assert.equal(await t.page.evaluate(() => document.activeElement.dataset.offer), who);
  },
  'Mending says what it cost': async t => {
    await t.later({ gold: 60, worn: [2, 4, 5] }); await t.tap('#port-mend'); const left = (await t.saved(CRUISE)).gold; assert(left < 60);
    assert.equal(await t.text('#port-said'), `3 rooms mended for ${60 - left} gold`);
    await t.later({ gold: 10, worn: [2, 4, 5] }); await t.tap('#port-mend'); assert.equal(await t.text('#port-said'), '1 of 3 rooms mended for 9 gold');
  },
  'Nothing behind the harbour can be reached': async t => {
    await t.later({}); const inside = () => t.page.evaluate(() => !!document.activeElement.closest('#port'));
    assert.equal(await t.page.evaluate(() => document.activeElement.id), 'port-name');
    for (let i = 0; i < 40; i++) { await t.page.keyboard.press('Tab'); const at = await t.page.evaluate(() => document.activeElement.closest('header,#field,footer')?.id ?? null); assert.equal(at, null, 'Focus went behind the harbour'); }
    const buttons = await t.page.evaluate(() => [...document.querySelectorAll('main > :not(#port)')].every(n => n.inert)); assert(buttons);
    await t.tap('#port-sail'); assert(!await t.page.evaluate(() => document.querySelector('main > [inert]')), 'The battle cannot be reached'); await t.page.focus('#sea');
    await t.decide(LEG, true); await t.settled(); assert.equal(await t.page.evaluate(() => document.activeElement.id), 'onward');
    await t.page.keyboard.press('Enter'); await t.settled(); assert(await inside());
  },
  'A first visitor who leaves is asked again': async t => {
    await t.open(); await t.reload(); assert(await t.page.isVisible('#choices'), 'No menu the second time'); assert.equal(await t.saved(FIGHT), null);
    // Closing the menu and playing is a choice too.
    await t.tap('#done'); await t.run(400); await t.tap('#pause'); await t.reload(); assert(!await t.page.isVisible('dialog')); assert((await t.saved(FIGHT)).elapsed > 0);
  },
  'A second tab says when the voyage has moved on': async t => {
    await t.later({}); await t.tap('#port-fit'); const other = await t.context.newPage(); await other.setViewportSize({ width: 844, height: 390 }); await other.goto(url.href); await other.tap('#port-sail'); await other.waitForFunction(k => JSON.parse(localStorage.getItem(k)).phase === 'sea', CRUISE);
    await t.page.waitForFunction(k => JSON.parse(localStorage.getItem(k)).phase === 'sea', CRUISE); await other.close();
    await t.tap('[data-item="none"][aria-pressed="false"]'); assert(!await t.page.isVisible('#port')); assert(!await t.page.isVisible('dialog'), 'Fittings lie over the battle'); assert.match(await t.text('#notice'), /another tab/);
    await t.later({}); const third = await t.context.newPage(); await third.goto(url.href); await third.evaluate(([k, v]) => localStorage.setItem(k, v), [CRUISE, JSON.stringify({ ...await t.saved(CRUISE), gold: 7 })]);
    await t.page.waitForFunction(k => JSON.parse(localStorage.getItem(k)).gold === 7, CRUISE); await third.close(); await t.tap('#port-fit'); await t.tap('[data-item="none"][aria-pressed="false"]');
    assert(await t.page.isVisible('#port')); assert(!await t.page.isVisible('dialog')); assert.match(await t.text('#port-said'), /another tab/); assert.match(await t.text('#port-gold'), /7/);
  },
  'A hurt ship still learns who is next': async t => {
    for (const [w, h] of [[568, 320], [667, 320]]) {
      await t.later({ health: 1, hull: 'galleon' }); await t.size(w, h); const said = await t.text('#port-next'); assert.match(said, /Black Fin \w+, \d+ hands/); assert.match(said, /1 of 180/); await t.check();
      await t.tap('#port-next'); await t.check(); assert.match(await t.text('dialog'), /hands.*1 of 180/s); await t.tap('#done');
    }
  },
  'Fire is not heard in harbour': async t => {
    await t.page.addInitScript(() => { window.loops = 0; const { start, stop } = AudioBufferSourceNode.prototype; AudioBufferSourceNode.prototype.start = function (...a) { if (this.loop) window.loops++; return start.apply(this, a); }; AudioBufferSourceNode.prototype.stop = function (...a) { if (this.loop) window.loops--; return stop.apply(this, a); }; });
    await t.later({}); await t.tap('#port-menu'); await t.tap('#offer-fight'); await t.tap('[data-ship="brigantine"]'); await t.leave();
    const s = await t.saved(FIGHT); s.player.rooms.forEach(r => { r.fire = 1; }); await t.put(FIGHT, s); await t.reload(); await t.tap('#pause'); await t.page.waitForFunction(() => window.loops === 1);
    await t.tap('#fleet'); await t.tap('#offer-cruise'); await t.tap('#resume'); assert(await t.page.isVisible('#port')); await t.page.waitForTimeout(300); assert.equal(await t.page.evaluate(() => window.loops), 0);
  },
  'What a night in a cove does can be read': async t => {
    for (const [w, h] of [[568, 320], [667, 320]]) {
      await t.later({ seed: 2, worn: [1, 2] }); await t.size(w, h); const row = '[data-offer="5:cove"]'; await t.page.locator(row).scrollIntoViewIfNeeded();
      assert.equal(await t.page.locator(row + ' small').evaluate(n => n.scrollWidth > n.clientWidth + 1), false, 'The text is cut');
    }
  },
  'That survivors go free when we sail can be read': async t => {
    for (const [w, h] of [[568, 320], [667, 320]]) {
      await t.later({}); await t.put(CRUISE, { ...await t.saved(CRUISE), survivors: [0, 1].map(i => ({ id: `fin-4-${i}`, health: 70, water: false })) }); await t.reload(); await t.size(w, h);
      const told = t.page.locator('#port-ashore small'); await told.scrollIntoViewIfNeeded(); assert.match(await told.textContent(), /when we sail/); assert.equal(await told.evaluate(n => n.scrollWidth > n.clientWidth + 1), false, `The text is cut at ${w}`);
    }
  },
  // Two people held aboard have both stopped. They say what they want over the enemy ship too, one answer ends it, and it is told once (#79).
  'People who stand up to the captain are heard and answered once': async t => {
    const rise = async (w, h) => {
      await t.later({ hull: 'frigate' }); await t.put(CRUISE, { ...await t.saved(CRUISE), survivors: [0, 1].map(i => ({ id: `fin-4-${i}`, health: 70, water: false })) }); await t.reload(); await t.size(w, h);
      for (const i of [0, 1]) { await t.tap(`[data-captive="5:fin:${i}"]`); await t.page.waitForTimeout(650); await t.tap('[data-choice="hold"]'); await t.page.waitForTimeout(650); }
      await t.tap('#port-sail'); await t.leave(); const s = await t.saved(LEG), held = s.player.crew.filter(p => p.captivity); assert.equal(held.length, 2);
      for (const p of held) { p.captivity.story.push({ kind: 'refused', leg: 5, at: 0, why: 'held' }); p.captivity.refusing = 'held'; }
      await t.put(LEG, s); await t.reload(); await t.tap('#enemy'); await t.run(700); await t.tap('#pause'); return held.map(p => p.name);
    };
    for (const [w, h] of [[568, 320], [667, 320], [844, 390]]) {
      const [a, b] = await rise(w, h); assert.match(await t.text('#uneasy'), /want to be free.*They stop work next · \d+s/); assert.match(await t.text('#spoken'), new RegExp(`${a} and ${b}|${b} and ${a}`));
      const box = await t.page.locator('#uneasy').boundingBox(); assert(box.height >= 44 && box.x >= 0 && box.x + box.width <= w);
      await t.tap('#crew'); await t.check(); assert.match(await t.text('#standing'), /want to be free/); await t.page.waitForTimeout(650); await t.tap('#standing button'); await t.check(); assert.match(await t.text('#grievances'), new RegExp(a)); if (process.env.CAPTURES) await t.page.screenshot({ path: `${process.env.CAPTURES}/demands-${w}.png` });
      assert.equal(await t.page.locator('#answers button').first().getAttribute('data-answer'), 'freed'); await t.page.waitForTimeout(650); await t.tap('[data-answer="freed"]'); assert(!await t.page.isVisible('dialog')); assert(!await t.page.isVisible('#uneasy'));
    }
    // What was said is kept, and the end of the fight and the log tell it once.
    await t.reload(); assert(!await t.page.isVisible('#uneasy')); await t.decide(LEG, true); assert.match(await t.text('#ashore'), /You listened to/); if (process.env.CAPTURES) await t.page.screenshot({ path: `${process.env.CAPTURES}/demands-end.png` });
    const after = await t.saved(CRUISE); assert.equal(after.revolts.length, 1); assert.equal(after.log.filter(l => /You listened to/.test(l.text)).length, 1); await t.reload(); assert.deepEqual(await t.saved(CRUISE), after);
    // Unanswered, they stop and then take the pumps by walking there. The wheel is given only on a second tap, and neither half of a double tap nor a key held down is one.
    await rise(667, 320); await t.leave(); const s = await t.saved(LEG); s.revolt.clock = .2; await t.put(LEG, s); await t.reload(); await t.run(700); await t.tap('#pause'); assert.match(await t.text('#uneasy'), /have stopped work.*Next: the/);
    await t.tap('#uneasy'); await t.check(); const wheel = '[data-answer="wheel"]', asked = async how => { await t.settled(); assert(await t.page.isVisible('dialog'), `${how} gave the wheel away`); assert.equal(await t.text(wheel), 'Tap again to give it'); };
    await t.page.waitForTimeout(650); await t.twice(wheel); await asked('A double tap'); await t.tap('#done'); await t.page.waitForTimeout(650); await t.tap('#uneasy'); await t.page.waitForTimeout(650); { const b = await t.page.locator(wheel).boundingBox(); for (const x of [.2, .7]) await t.page.touchscreen.tap(b.x + b.width * x, b.y + b.height / 2); } await asked('Two thumbs'); await t.tap('#done'); await t.page.waitForTimeout(650); await t.tap('#uneasy');
    await t.page.focus(wheel); for (let i = 0; i < 4; i++) await t.page.keyboard.down('Enter'); await t.page.keyboard.up('Enter'); await asked('A key held down'); await t.page.waitForTimeout(650);
    await t.tap(wheel); assert.match(await t.text('#uneasy'), /has the wheel/);
    await t.tap('#wheel'); const order = t.page.locator('[data-helm="close"]'); if (await order.isEnabled()) { await order.tap(); await t.settled(); assert.match(await t.text('#notice'), /takes no orders/); }
  },
};
async function slip(browser, name, title, run) {
  const errors = [], context = await browser.newContext({ hasTouch: true, isMobile: true, reducedMotion: 'reduce', viewport: { width: 844, height: 390 } }), page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message)); page.setDefaultTimeout(6000);
  const settled = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
  const t = {
    page, context, settled,
    tap: async s => { await page.tap(s); await settled(); },
    text: s => page.textContent(s),
    saved: key => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key),
    /** Changes a save under the page, which then opens it. */
    put: async (key, value) => { if (page.url() === 'about:blank') await t.open(); await page.evaluate(([k, v]) => { Storage.prototype.setItem.call(localStorage, k, v); addEventListener('pagehide', e => e.stopImmediatePropagation(), { capture: true }); if (v === 'null') localStorage.removeItem(k); }, [key, JSON.stringify(value)]); },
    leave: () => page.evaluate(() => { dispatchEvent(new Event('pagehide')); }),
    open: async () => { await page.goto(url.href); await page.waitForSelector('#fleet svg', { state: 'attached' }); await settled(); },
    reload: async () => { await page.reload(); await page.waitForSelector('#fleet svg', { state: 'attached' }); await settled(); },
    size: async (width, height) => { await page.setViewportSize({ width, height }); await settled(); await settled(); },
    run: async ms => { await page.tap('#pause'); await page.waitForTimeout(ms); },
    sail: async () => { await t.tap('#fleet'); await t.tap('#offer-cruise'); await t.tap('[data-ship="brigantine"]'); await t.tap('#port-sail'); },
    /** Two quick touches on the same spot, as a hurried thumb makes. */
    twice: async s => { await page.locator(s).scrollIntoViewIfNeeded(); const b = await page.locator(s).boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await page.touchscreen.tap(x, y); await page.waitForTimeout(180); await page.touchscreen.tap(x, y); await settled(); },
    /** The second press begins immediately, but ends after the double-tap window. */
    holdSecond: async s => {
      const button = page.locator(s);
      await button.scrollIntoViewIfNeeded();
      const r = await button.boundingBox();
      await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await page.mouse.down(); await page.mouse.up();
      await page.mouse.down(); await page.waitForTimeout(650); await page.mouse.up(); await settled();
    },
    decide: async (key, win, worn) => {
      for (let i = 0; i < 4; i++) {
        if (i && await page.isVisible('#result')) return;
        await t.leave(); const s = await t.saved(key), [safe, doomed] = win ? [s.player, s.enemy] : [s.enemy, s.player]; doomed.hull = .5; safe.hull = safe.maxHull; for (const g of safe.guns) g.charge = .97;
        if (worn) s.player.rooms.forEach((r, i) => { if (!s.player.guns.some(g => g.space === i)) r.health = 40; });
        await t.put(key, s); await t.reload(); await page.focus('#pause'); await page.keyboard.press('Enter');
        if (await page.waitForSelector('#result:not([hidden])', { timeout: i < 3 ? 8000 : 20000 }).then(() => true, e => { if (i === 3) throw e; })) return;
      }
    },
    /** The harbour before the fifth fight, by way of a save the page accepts. Seed 6 has a tavern, a wreck and a yard there, seed 2 a cove. */
    later: async ({ hull = 'brigantine', gold = 60, health, worn = [], seed = 6 }) => {
      await page.goto('about:blank'); await t.open();
      const fresh = await page.evaluate(async ([k, hull]) => {
        localStorage.clear(); document.querySelector('#offer-cruise')?.click(); document.querySelector('#fleet').click(); document.querySelector('#offer-cruise').click(); document.querySelector(`[data-ship="${hull}"]`).click(); document.querySelector('[data-sure]')?.click(); return JSON.parse(localStorage.getItem(k));
      }, [CRUISE, hull]);
      const save = { ...fresh, seed, start: 0, leg: 5, gold, settled: Object.fromEntries([1, 2, 3, 4].map(n => [`${seed}.0:${n}:battle`, 'won'])), loadout: { ...fresh.loadout, ammunition: 'round' }, spares: { ...fresh.spares, deckgun: 1 },
        ship: { ...fresh.ship, ...(health ? { hull: health } : {}), rooms: fresh.ship.rooms.map((h, i) => worn.includes(i) ? 40 : h) } };
      await t.put(CRUISE, save); await t.reload(); assert.equal(await page.textContent('#port-leg'), 'Fight 5 of 6');
    },
    check: () => onScreen(page),
  };
  try { await run(t); assert.deepEqual(errors, []); return null; }
  catch (e) { if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/${name}-${title.replace(/\W+/g, '-')}.png` }).catch(() => {}); return `${title}\n   ${String(e.message ?? e).split('\n').slice(0, 12).join('\n   ')}`; }
  finally { await context.close(); }
}

for (const name of engines) {
  const browser = await playwright[name].launch();
  try {
    const only = process.env.ONLY, wrong = [], left = Object.entries(slips).filter(([title]) => !only || title.includes(only));
    await Promise.all([0, 1].map(async () => { for (let next; (next = left.shift());) { const told = await slip(browser, name, ...next); if (told) wrong.push(told); } }));
    assert.equal(wrong.length, 0, `${name}, ${wrong.length} slips:\n${wrong.join('\n')}`);
    console.log(name, 'kept every voyage and purse through', Object.keys(slips).filter(title => !only || title.includes(only)).length, 'slips of a thumb, a keyboard or a second tab'); if (only) continue;
    await Promise.all([play(browser, name, 'brigantine', 'won'), play(browser, name, 'sloop', 'lost')]);
    console.log(name, 'sailed a voyage to both endings: harbours, hiring, reloads, the fight between them and a new start');
  } finally { await browser.close(); }
}
