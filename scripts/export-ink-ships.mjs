// Export the actual Canvas paths through a local Vite server. No game files
// are rewritten, and no generated PNGs are needed by the runtime.
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_CORE || 'playwright');
const output = process.env.CAPTURES || 'work/ink-ships';
const base = new URL(process.argv[2] || 'http://127.0.0.1:5173/skeleton-crew/views.html');
assert(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname));
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(base.href);
  const manifest = { width: 1820, height: 1520, origin: [235,937], files: {} };
  for (const foe of [false, true]) {
    const side = foe ? 'black-fin' : 'wayward';
    const files = await page.evaluate(async ({ foe, width, height, origin }) => {
      const { hull, spars, planking, cabins, W, H, LADDER_X, FEET_Y, crewAndSea } = await import('./src/decks/broadside.ts');
      const { hatches, deckCannon, rowing } = await import('./src/decks/weather-deck.ts');
      const { fixture } = await import('./src/decks/props.ts');
      const { Duel } = await import('./src/views/battle.ts');
      const { gun } = await import('./src/study/woodcut.ts');
      const { drawBattle } = await import('./src/render.ts');
      const { inkScene } = await import('./src/views/ink.ts');
      const { layout, Lens } = await import('./src/views/lens.ts');
      const result = {};
      const duel = new Duel(false, true);
      duel.look(foe ? 'enemy' : 'player');
      function layer(name, draw) {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const c = canvas.getContext('2d');
        c.lineJoin = 'round';
        c.translate(origin[0] + (foe ? 3 * W : 0), origin[1]);
        c.scale(foe ? -1 : 1, 1);
        draw(c);
        result[name] = canvas.toDataURL();
      }
      for (const state of ['sound','torn','lost','patched']) layer('sails-' + state, c => spars(c, foe, state));
      layer('hull', c => planking(c, foe));
      layer('rooms', c => cabins(c, foe));
      layer('access', c => hatches(c, W, H, LADDER_X, FEET_Y));
      layer('cannon', deckCannon);
      layer('harpoon', c => { c.translate(1147, -12); fixture(c, 2, 0); });
      for (const stroke of [-1,0,1]) layer('oars-' + (1 + stroke), c => rowing(c, stroke));
      layer('cutaway', c => {
        hull(c, foe, true);
        crewAndSea(c, foe, 0, 0, true, { hideCrew: true, combat: duel.combat, gun: ctx => gun(ctx, 0) });
      });
      layer('silhouette', c => {
        hull(c, foe, true);
        c.globalCompositeOperation = 'source-in';
        c.fillStyle = '#101927';
        c.fillRect(-origin[0], -origin[1], width, height);
      });
      // The presentation plate uses live crew art and the same physical
      // anchor transform as the phone camera. It has no inspectable buttons.
      const canvas = document.createElement('canvas');
      canvas.style.cssText = 'position:absolute;inset:0;width:'+width+'px;height:'+height+'px';
      document.body.append(canvas);
      const lens = new Lens();
      lens.resize(width, height, false);
      lens.scale = 1;
      lens.y = height / 2 - origin[1];
      const field = inkScene()(duel, true);
      const boxes = drawBattle(canvas, duel.combat, null, false, 0, {
        ...field, layout: (w,h) => layout(duel.camera,w,h,lens,0,true), cutawayLabels: [],
        reducedMotion: true,
      });
      if (boxes.length !== 18) throw Error('Unexpected deck layout');
      result.occupied = canvas.toDataURL();
      canvas.remove();
      return result;
    }, { foe, ...manifest });
    for (const [name, uri] of Object.entries(files)) {
      const file = side + '-' + name + '.png';
      const png = Buffer.from(uri.split(',')[1], 'base64');
      assert.equal(png.readUInt32BE(16), manifest.width);
      assert.equal(png.readUInt32BE(20), manifest.height);
      manifest.files[file] = createHash('sha256').update(png).digest('hex');
      await writeFile(output + '/' + file, png);
    }
    assert.equal(new Set(Object.values(files)).size, Object.keys(files).length, side + ' has duplicate exports');
  }
  await writeFile(output + '/manifest.json', JSON.stringify(manifest, null, 2) + '\n');
  console.log(Object.keys(manifest.files).length, 'layers and plates exported to', output);
} finally {
  await browser.close();
}
