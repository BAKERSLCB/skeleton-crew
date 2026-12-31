// Optional authoring tool. The game and its normal build use the committed WebP files.
const sharp = require('sharp');
const fs = require('node:fs/promises');
const path = require('node:path');
const cuts = require('./cuts.json');

const source = path.join(__dirname, 'source');
const battle = path.join(source, 'black-fin.png');
const ferryman = path.join(source, 'widows-passage.png');
const output = path.resolve(process.argv[2] || path.join(__dirname, '../src/assets/hollow-sea'));

function crop(file, [left, top, width, height]) {
  return sharp(file).extract({ left, top, width, height });
}

async function save(image, name) {
  const indexed = await image.png({ palette: true, colours: 192, dither: 0, effort: 7 }).toBuffer();
  await sharp(indexed).webp({ lossless: true, effort: 6 }).toFile(path.join(output, name + '.webp'));
}

const parsePolygon = points => points.split(' ').map(point => point.split(',').map(Number));

// Test pixel centres with the even–odd rule. Polygon coordinates are local to their crop.
function contains(polygon, x, y) {
  let inside = false;
  for (let i = 0, previous = polygon.length - 1; i < polygon.length; previous = i++) {
    const [ax, ay] = polygon[i], [bx, by] = polygon[previous];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

async function isolate(file, cut) {
  const { data, info } = await crop(file, cut.region).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const outer = parsePolygon(cut.outline), holes = (cut.holes || []).map(parsePolygon);
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const offset = (y * info.width + x) * 4;
      if (!contains(outer, x + .5, y + .5) || holes.some(hole => contains(hole, x + .5, y + .5))) {
        data.fill(0, offset, offset + 4);
      }
    }
  }
  return encodeRgba(data, info);
}

function encodeRgba(data, { width, height }) {
  return sharp(data, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

async function recruitVariant(image, role, portrait) {
  const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const bottom = info.height * (portrait ? .60 : .42);
  for (let y = 0; y <= bottom; y++) {
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * 4;
      if (!data[i + 3]) continue;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const redKerchief = r > 42 && r > g * 1.65 && r > b * 1.7 && g < b * 1.5;
      const ochreKerchief = r > 69 && r > g * 1.18 && g > b * 1.65 && !(x > info.width * .50 && y > info.height * .32);
      if (role === 'gunner' && redKerchief) {
        data.set([Math.round(r * .36), Math.round(r * .88), Math.round(r * .89)], i);
      } else if (role === 'mender' && ochreKerchief) {
        data.set([Math.round(r * .70), Math.round(r * .49), Math.round(r * .84)], i);
      }
    }
  }
  return encodeRgba(data, info);
}

// Grist wears bone white, Hazel green, and Juno red with a warm lantern.
async function watchVariant(image, name, portrait) {
  const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const bottom = info.height * (portrait ? .60 : .42);
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * 4;
      if (!data[i + 3]) continue;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const set = (...colour) => data.set(colour.map(v => Math.min(255, Math.round(v))), i);
      if (name === 'grist' && y <= bottom && r > 42 && r > g * 1.65 && r > b * 1.7 && g < b * 1.5) set(r * 1.05, r * .98, r * .82);
      if (name === 'hazel' && y <= bottom && r > 69 && r > g * 1.18 && g > b * 1.65 && !(x > info.width * .50 && y > info.height * .32)) set(r * .52, r * .80, r * .36);
      if (name === 'juno' && r > g && b > r * 1.08) set(b * 1.25 + 10, g * .42, b * .40);
      else if (name === 'juno' && !portrait && g > r * 1.12 && g > b * 1.02) set(g * 1.15, g * .72, b * .40);
    }
  }
  return encodeRgba(data, info);
}

async function crew() {
  const bodies = [], faces = [], names = cuts.figures.map(figure => figure.name);
  for (const [i, figure] of cuts.figures.entries()) {
    const cutout = await isolate(battle, figure);
    const trimmed = await sharp(cutout).trim({ background: '#00000000', threshold: 1 }).png().toBuffer();
    const body = sharp(trimmed);
    bodies.push(await (figure.flip ? body.flop() : body).png().toBuffer());
    faces.push(await crop(battle, cuts.portraits[i]).resize(64, 64, { fit: 'cover' }).png().toBuffer());
  }
  for (const [role, model] of [['gunner', 0], ['mender', 1]]) {
    bodies.push(await recruitVariant(bodies[model], role, false));
    faces.push(await recruitVariant(faces[model], role, true));
    names.push('recruit-' + role);
  }
  // The Red Watch: the same three poses, turned the other way in their portraits, in colours nobody else aboard wears.
  for (const [model, name] of ['grist', 'hazel', 'juno'].entries()) {
    bodies.push(await watchVariant(bodies[model], name, false));
    faces.push(await sharp(await watchVariant(faces[model], name, true)).flop().png().toBuffer());
    names.push(name);
  }
  for (const [i, face] of faces.entries()) await save(sharp(face), 'portrait-' + names[i]);
  // Sheets of their own: a sheet shares one palette, so three more figures would shift the shades of the first six.
  await sheet(bodies.slice(0, 6), 'crew');
  await sheet(bodies.slice(6), 'red-watch');
}

async function sheet(bodies, name) {
  const cells = [];
  for (const [i, body] of bodies.entries()) {
    const { data, info } = await sharp(body).resize(46, 42, { fit: 'inside' }).png().toBuffer({ resolveWithObject: true });
    cells.push({ input: data, left: i * 48 + Math.floor((48 - info.width) / 2), top: 46 - info.height });
  }
  await save(sharp({ create: { width: 48 * bodies.length, height: 48, channels: 4, background: '#00000000' } }).composite(cells), name);
}

async function hulls() {
  for (const hull of cuts.hulls) {
    const masked = await isolate(battle, hull);
    const reduced = await sharp(masked).resize(hull.region[2] / 2, 189, { fit: 'fill' }).png().toBuffer();
    await save(sharp(reduced), hull.name);
    if (hull.name === 'black-fin') {
      const { data, info } = await sharp(reduced).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      for (let i = 0; i < data.length; i += 4) {
        const light = .29 * data[i] + .59 * data[i + 1] + .12 * data[i + 2];
        data[i] = Math.round(8 + .68 * light);
        data[i + 1] = Math.min(247, Math.round(18 + 1.18 * light));
        data[i + 2] = Math.min(240, Math.round(22 + 1.09 * light));
      }
      await save(sharp(await encodeRgba(data, info)), 'sovereign');
    }
  }
}

async function rooms() {
  // The reference shows Rook at his station. Reconstruct the empty room from the
  // visible cannon, bulkhead and lantern so the live gunner can leave it.
  const cannon = await crop(battle, [119, 234, 120, 77]).png().toBuffer();
  const boards = await crop(battle, [358, 347, 35, 77]).png().toBuffer();
  const lantern = await crop(battle, [1264, 346, 38, 77]).png().toBuffer();
  const emptyCannonRoom = await sharp({ create: { width: 214, height: 77, channels: 3, background: '#14272b' } }).composite([
    { input: cannon, left: 0, top: 0 }, { input: boards, left: 120, top: 0 },
    { input: await sharp(boards).flop().png().toBuffer(), left: 155, top: 0 }, { input: lantern, left: 176, top: 0 },
  ]).png().toBuffer();
  const panels = [emptyCannonRoom];
  for (const region of cuts.roomPanels) panels.push(await crop(battle, region).png().toBuffer());
  const cells = [];
  for (const [i, panel] of panels.entries()) {
    const { width } = await sharp(panel).metadata();
    const props = await sharp(panel).resize(144, 45, { fit: 'fill' }).png().toBuffer();
    const header = await sharp(panel).extract({ left: 0, top: 0, width, height: 1 })
      .resize(144, 11, { fit: 'fill' }).modulate({ brightness: .44 }).png().toBuffer();
    const left = (i % 3) * 144, top = Math.floor(i / 3) * 56;
    cells.push({ input: header, left, top }, { input: props, left, top: top + 11 });
  }
  await save(sharp({ create: { width: 432, height: 112, channels: 3, background: '#11252a' } }).composite(cells), 'rooms');
}

async function environment() {
  const water = await crop(battle, [891, 372, 82, 116]).resize(68, 72, { fit: 'fill' }).png().toBuffer();
  const reflected = await sharp(water).flop().png().toBuffer();
  await save(sharp({ create: { width: 136, height: 72, channels: 3, background: '#0c2932' } }).composite([
    { input: water, left: 0, top: 0 }, { input: reflected, left: 68, top: 0 },
  ]), 'hollow-sea');
  await save(sharp(await isolate(battle, cuts.reef)).resize(64, 75), 'reef');
  await save(sharp(await isolate(battle, cuts.moon)).resize(28, 23), 'moon');
  const fire = await isolate(ferryman, cuts.flame);
  const trimmed = await sharp(fire).trim({ background: '#00000000', threshold: 1 }).png().toBuffer();
  await save(sharp(trimmed).resize(23, 29, { fit: 'fill', kernel: 'nearest' }), 'flame');
  await save(sharp(ferryman).resize(384, 384, { kernel: 'nearest' }), 'ferryman');
}

async function main() {
  await fs.mkdir(output, { recursive: true });
  await crew();
  await hulls();
  await rooms();
  await environment();
}
main().catch(error => { console.error(error); process.exitCode = 1; });
