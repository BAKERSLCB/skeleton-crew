// Local Vite evidence for #68. Only this test tab sees the temporary fixture
// bindings. The app and production builds have no debug surface or test states.
import assert from 'node:assert/strict';
const { chromium, webkit } = await import(process.env.PLAYWRIGHT_CORE || 'playwright');
const url = new URL(process.argv[2] || 'http://127.0.0.1:4953/skeleton-crew/views.html');
url.searchParams.set('deck', '1');

async function inspect(engine) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({ deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const errors = [];
    page.setDefaultTimeout(5000);
    page.on('pageerror', e => errors.push(String(e)));
    await page.route('**/src/views/main.ts*', async route => {
      const response = await route.fetch();
      const body = await response.text() + '\nwindow.study = {duel, lens, shortNames, refresh};';
      await route.fulfill({ response, body });
    });
    let prefix = '';
    const snap = async name => {
      if (process.env.CAPTURES) await page.screenshot({
        path: process.env.CAPTURES + '/' + prefix + '-' + name + '.png', scale: 'css',
      });
    };
    const sample = async () => page.evaluate(() => {
      const canvas = document.querySelector('#water canvas');
      return [...document.querySelectorAll('#rooms [data-room]')].filter(b => +b.dataset.room < 6).map(b => {
        const rect = b.getBoundingClientRect();
        const ratio = canvas.width / canvas.clientWidth;
        const image = canvas.getContext('2d').getImageData(b.offsetLeft * ratio, (b.offsetTop + 18) * ratio,
          b.offsetWidth * ratio, (b.offsetHeight - 25) * ratio);
        const pixels = new Uint32Array(image.data.buffer);
        return {
          width: rect.width, height: rect.height, id: +b.dataset.room,
          accessible: b.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)),
          colours: new Set(pixels).size,
        };
      });
    });
    for (const [width, height] of [[667, 320], [844, 390]]) {
      await page.setViewportSize({ width, height });
      for (const side of ['player', 'enemy']) {
        prefix = engine.name() + '-' + width + '-' + side;
        url.searchParams.set('crew', '4');
        await page.goto(url.href);
        await page.tap('#' + side);
        const rooms = await sample();
        assert.equal(rooms.length, 6, prefix);
        for (const r of rooms) assert(r.accessible && r.width >= 43.95 && r.height >= 43.95 && r.colours > 40,
          prefix + ' ' + JSON.stringify(r));
        await snap('fit');
        // Use the real deck camera and room renderer for each workbench view.
        for (const r of rooms) {
          await page.evaluate(({ id, side }) => {
            const { lens, refresh } = window.study;
            lens.jump(1 + Math.floor(id / 3), side === 'enemy' ? id % 3 : 2 - id % 3);
            refresh();
          }, { id: r.id, side });
          const close = (await sample()).find(row => row.id === r.id);
          assert(close?.accessible && close.width > r.width * 2 && close.colours > 80, prefix + ' ' + r.id);
          await snap('room-' + r.id);
        }
        if (side === 'player') {
          // Sample the brass beam and gauge above the left piston. Keep the
          // actor, waves, room status bar and all other animation out of frame.
          const pumpChanges = () => page.evaluate(() => {
            const { duel, lens, refresh } = window.study;
            const c = duel.combat;
            lens.jump(2, 2);
            const image = at => {
              c.elapsed = at;
              refresh();
              const b = document.querySelector('#room-3');
              const canvas = document.querySelector('#water canvas');
              const ratio = canvas.width / canvas.clientWidth;
              const pixels = canvas.getContext('2d').getImageData(
                (b.offsetLeft + b.offsetWidth * .26) * ratio, (b.offsetTop + b.offsetHeight * .26) * ratio,
                .19 * b.offsetWidth * ratio, .23 * b.offsetHeight * ratio,
              );
              return new Uint32Array(pixels.data.buffer);
            };
            const changed = (first, next) => first.some((pixel, i) => pixel !== next[i]);
            const power = c.player.power.pumps;
            const paused = changed(image(.4), image(.4));
            const working = changed(image(.4), image(1.2));
            c.player.power.pumps = 0;
            const idle = changed(image(.4), image(1.2));
            c.player.power.pumps = power;
            c.elapsed = 0;
            return { working, paused, idle };
          });
          assert.deepEqual(await pumpChanges(), { working: true, paused: false, idle: false });
          await page.tap('#help');
          await page.tap('#motion');
          await page.tap('#close');
          assert.deepEqual(await pumpChanges(), { working: false, paused: false, idle: false });
        }
        await page.tap('#' + side);
        // Only hide the six room names. Orders, warnings and crew marks stay on.
        await page.evaluate(() => {
          window.study.shortNames.fill('', 0, 6);
          window.study.refresh();
        });
        await snap('identify');
        await page.evaluate(side => {
          const { duel, refresh } = window.study;
          const ship = duel.combat[side];
          ship.ward = 0;
          ship.hitAgo = 0;
          ship.power.pumps = 0;
          ship.rooms[2].health = 41;
          ship.rooms[3].water = .46;
          ship.rooms[4].health = 34;
          ship.rooms[5].fire = .44;
          refresh();
        }, side);
        await snap('damage');
        assert.equal(await page.textContent('#time'), '0:00');
      }
      url.searchParams.set('crew', '24');
      await page.goto(url.href);
      await page.tap('#player');
      assert.equal((await sample()).filter(r => r.accessible).length, 6);
      prefix = engine.name() + '-' + width + '-player';
      await snap('crowded');
    }
    assert.deepEqual(errors, []);
    console.log(engine.name(), 'checked all six interiors on both ships at 667×320 and 844×390');
  } finally {
    await browser.close();
  }
}
for (const engine of [chromium, webkit]) await inspect(engine);
