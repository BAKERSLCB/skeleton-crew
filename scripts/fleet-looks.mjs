// Export the four hulls of the fleet in every canvas state, on both sides,
// through a local Vite server. Nothing is written into the game.
//   npm run dev -- --port 5173
//   node scripts/fleet-looks.mjs [http://127.0.0.1:5173/skeleton-crew/horizon.html]
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_CORE || 'playwright').then(m => m.default ?? m);
const output = process.env.CAPTURES || 'work/fleet-looks';
const base = new URL(process.argv[2] || 'http://127.0.0.1:5173/skeleton-crew/horizon.html');
assert(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname));
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  await page.goto(base.href);
  const manifest = { origins: {}, anchors: {}, files: {} };
  for (const hull of ['sloop', 'brigantine', 'frigate', 'galleon']) {
    const { origin, anchors, files } = await page.evaluate(async hull => {
      const { fleet } = await import('./src/horizon/fleet.ts');
      const { drawHull, drawFlags } = await import('./src/explore/hull.ts');
      const { drawBays, drawTools } = await import('./src/explore/bays.ts');
      const { drawOars } = await import('./src/explore/oars.ts');
      const { launchLook, mountBays, riggingBays } = await import('./src/explore/look.ts');
      const { bayAnchors, boardingRail, hullBounds, ladders } = await import('./src/explore/anchors.ts');
      const ship = fleet.find(v => v.id === hull);
      const { left, right, top, bottom } = hullBounds(ship);
      // Room under the swell for the oars and their water.
      const DIP = 20, files = {}, still = new Set();
      function plate(name, enemy, look, stroke = 'still', marks = false) {
        const v = { ...ship, enemy };
        const canvas = document.createElement('canvas');
        canvas.width = right - left;
        canvas.height = bottom - top + DIP;
        const c = canvas.getContext('2d');
        c.lineJoin = c.lineCap = 'round';
        c.translate(enemy ? right : -left, -top);
        c.scale(enemy ? -1 : 1, 1);
        drawHull(c, v, look);
        drawBays(c, v, { look });
        drawTools(c, v, 0, still, look);
        drawFlags(c, v, 0);
        drawOars(c, v, look, stroke);
        if (marks) mark(c, v, look);
        files[(enemy ? 'black-fin-' : 'player-') + name] = canvas.toDataURL();
      }
      function mark(c, v, look) {
        const dot = ({ x, y }, colour) => {
          c.beginPath(); c.arc(x, y, 13, 0, 7);
          c.fillStyle = colour; c.fill();
          c.lineWidth = 5; c.strokeStyle = '#0a1123'; c.stroke();
        };
        for (const l of ladders(v)) for (const y of l.rungs) dot({ x: l.x, y }, '#42c7bb');
        for (const b of v.rooms) {
          const { work, muzzle, harpoon, wheel, rigging, oars } = bayAnchors(v, b, look);
          dot(work, '#fff0bf');
          for (const p of [muzzle, harpoon?.tip, harpoon?.line, ...oars?.map(o => o.blade) ?? []]) if (p) dot(p, '#ff4328');
          for (const p of [wheel, rigging?.belay, ...rigging?.canvas ?? [], ...oars?.map(o => o.grip) ?? []]) if (p) dot(p, '#e65fd0');
          for (const o of oars ?? []) for (const p of [o.port, o.stand]) dot(p, '#fff0bf');
        }
        const { rail, feet } = boardingRail(v);
        dot(rail, '#ff4328'); dot(feet, '#fff0bf');
      }
      for (const enemy of [false, true])
        for (const canvas of ['sound', 'torn', 'lost', 'patched']) plate(canvas, enemy, launchLook(ship, canvas));
      const launch = launchLook(ship);
      const refit = fitting => ({ ...launch, mounts: Object.fromEntries(mountBays(ship).map(b => [b.id, fitting])) });
      plate('mounts-empty', false, { ...refit('empty'), oars: {} });
      plate('mounts-harpoon', false, refit('harpoon'), 0);
      plate('mounts-deckgun', false, refit('deckgun'), .5);
      const stations = riggingBays(ship);
      if (stations.length > 1) for (const b of stations) plate('station-' + b.id + '-lost', false, { ...launch, canvas: { [b.id]: 'lost' } });
      plate('anchors', false, launch, 'still', true);
      return { origin: [-left, -top], files, anchors: {
        ladders: ladders(ship), boarding: boardingRail(ship), bays: ship.rooms.map(b => ({ id: b.id, kind: b.kind, ...bayAnchors(ship, b, launch) })),
      } };
    }, hull);
    manifest.origins[hull] = origin;
    manifest.anchors[hull] = anchors;
    for (const [name, uri] of Object.entries(files)) {
      const png = Buffer.from(uri.split(',')[1], 'base64'), file = hull + '-' + name + '.png';
      manifest.files[file] = createHash('sha256').update(png).digest('hex');
      await writeFile(output + '/' + file, png);
    }
    const states = Object.entries(files).filter(([name]) => /^(player|black-fin)-(sound|torn|lost|patched)$/.test(name)).map(([, uri]) => uri);
    assert.equal(new Set(states).size, 8, hull + ' has canvas states that look the same');
  }
  await writeFile(output + '/manifest.json', JSON.stringify(manifest, null, 2) + '\n');
  console.log(Object.keys(manifest.files).length, 'plates exported to', output);
} finally {
  await browser.close();
}
