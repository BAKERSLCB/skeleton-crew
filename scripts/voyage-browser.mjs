// Plays the built voyage in a real browser. npm run build, then npm run test:browser.
// Options, seeds and the clock are described in docs/BROWSER-TESTS.md.
import assert from 'node:assert/strict';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters as plain } from 'node:util';

const root = fileURLToPath(new URL('..', import.meta.url));
// require also finds a global Playwright through NODE_PATH; import does not.
const playwright = process.env.PLAYWRIGHT_CORE ? await import(process.env.PLAYWRIGHT_CORE) : createRequire(import.meta.url)('playwright');
const BASE = '/skeleton-crew/', SAVE_KEY = 'skeleton-crew.voyage', PAST_KEY = 'skeleton-crew.past-voyages', LOG_KEY = 'skeleton-crew.logbook';
const dist = resolve(root, process.env.DIST || 'dist'), failures = resolve(root, 'work/browser-failures'), captures = process.env.CAPTURES;
const phone = (width, height) => ({ width, height, touch: true }), desktop = (width, height) => ({ width, height, touch: false });
const LIMIT = 300_000, SETTLE = 500;
/** A chart, a story, a mutiny, the port, the end screen and a tip that stops a fight ignore presses for this long after they open (src/leftover.ts, 700 ms). */
const LEFTOVER = 750;
const COMPACT = phone(667, 320), SMALL = phone(667, 375), REGULAR = phone(844, 390), DESKTOP = desktop(1440, 900);
/** With a notch at each side and a home indicator. Only Chromium can pretend to have them. */
/** What the salvage rig's bell is good for (`BELL.use` in src/bell.ts), and her line on the chart, as patterns. */
const BELL_USE = 'It breaks the Sovereign’s curse, once\\.', HER_BELL = `Optional: her bell, if its carrier gets home before she sinks\\. ${BELL_USE}$`;
const notched = (size, side = 47) => ({ ...size, insets: { left: side, right: side, top: 0, bottom: 21 } });

// ---- static server: dist/ at the Pages path, nothing anywhere else -------------------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
async function serve() {
  const server = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const file = resolve(dist, path === BASE ? 'index.html' : path.slice(BASE.length));
    const found = path.startsWith(BASE) && file.startsWith(dist + sep) && await stat(file).then(s => s.isFile(), () => false);
    if (!found) { response.writeHead(404).end('Not found'); return; }
    response.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    createReadStream(file).pipe(response);
  });
  await new Promise((ready, fail) => server.once('error', fail).listen(Number(process.env.PORT) || 0, '127.0.0.1', ready));
  return { url: `http://127.0.0.1:${server.address().port}${BASE}`, close: () => new Promise(done => { server.closeAllConnections(); server.close(done); }) };
}

// ---- in-page fixtures ----------------------------------------------------------------
/** The voyage draws its seed from crypto. Hand it ours, one per new voyage; the count outlives a reload. */
function fixSeeds(seeds) {
  const real = crypto.getRandomValues.bind(crypto);
  crypto.getRandomValues = array => {
    if (!(array instanceof Uint32Array) || array.length !== 1) return real(array);
    const used = Number(sessionStorage.getItem('seeds-used'));
    sessionStorage.setItem('seeds-used', String(used + 1));
    array[0] = seeds[Math.min(used, seeds.length - 1)]; return array;
  };
}
/**
 * Holds the animation clock. Frames still run, so orders draw at once, but their time stands still until
 * `voyageAdvance` plays the queued frames 200 ms apart: two ordinary combat ticks each, however slow the machine.
 */
function holdClock() {
  const paint = window.requestAnimationFrame.bind(window);
  let frames = new Map(), id = 0, now = 1000, painted = 0;
  window.requestAnimationFrame = callback => { frames.set(++id, callback); return id; };
  window.cancelAnimationFrame = key => { frames.delete(key); };
  const play = ms => { now += ms; const due = frames; frames = new Map(); for (const callback of due.values()) callback(now); };
  const idle = () => { if (++painted % 4 === 0) play(0); paint(idle); };
  paint(idle);
  const shown = selector => { const e = document.querySelector(selector); return !!e && e.getClientRects().length > 0; };
  /**
   * Plays up to `seconds`; stops when the battle ends, a tip pauses it, or crew card `crew` reads `where`. A finger
   * already on its way to `late` lands the moment the battle ends. A tap sent from outside can come a second later.
   */
  window.voyageAdvance = (seconds, crew, where, late) => {
    for (let i = 0; i < seconds * 5; i++) {
      play(200);
      if (!shown('#battle-canvas')) {
        if (late) { const [clientX, clientY] = late; document.elementFromPoint(clientX, clientY)?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX, clientY, detail: 1 })); }
        return 'over';
      }
      if (shown('#coach')) return 'tip';
      if (document.querySelector('#pause').textContent !== 'Pause Ⅱ') return 'paused';
      if (crew && document.querySelector(`[data-crew="${crew}"] .crew-location`).textContent === where) return 'there';
    }
    return 'running';
  };
}

/** What a captain can see and reach. Playwright alone calls a transparent, covered or off-screen element visible. */
function eyes() {
  const faint = e => { let opacity = 1; for (let n = e; n; n = n.parentElement) opacity *= Number(getComputedStyle(n).opacity); return opacity < .2; };
  const inside = r => r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
  /** Why a captain could not press this, or ''. */
  window.voyageReach = (e, touch) => {
    const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    if (faint(e)) return 'transparent';
    if (!inside(r)) return `outside the screen (${[r.left, r.top, r.right, r.bottom].map(Math.round)})`;
    if (!hit || !e.contains(hit)) return `covered by ${hit ? hit.id || hit.className || hit.tagName : 'nothing'}`;
    return touch && Math.min(r.width, r.height) < 43.9 ? `too small (${r.width.toFixed(1)} × ${r.height.toFixed(1)})` : '';
  };
  /** Why a captain could not read this piece of text, or ''. Every line must show from end to end. */
  const unread = node => {
    const e = node.parentElement, style = getComputedStyle(e), range = document.createRange();
    range.selectNodeContents(node);
    const lines = [...range.getClientRects()].filter(r => r.width > 0 && r.height > 0);
    if (!lines.length || style.visibility !== 'visible') return 'hidden';
    if (faint(e) || /^rgba\(.*, 0\)$/.test(style.color)) return 'transparent';
    if (!lines.every(inside)) return 'outside the screen';
    if (style.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth) return 'cut short';
    if (style.pointerEvents === 'none') return ''; // The page cannot be asked what lies over these.
    const shows = (x, y) => e.contains(document.elementFromPoint(x, y));
    return lines.every(r => { const edge = Math.min(3, r.width / 4); return [r.left + edge, (r.left + r.right) / 2, r.right - edge].every(x => shows(x, (r.top + r.bottom) / 2)); }) ? '' : 'covered or cut off';
  };
  /** The text a captain can read here, and what is written but cannot be read. */
  window.voyageRead = e => {
    const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), unseen = [];
    let seen = '';
    while (walk.nextNode()) {
      const text = walk.currentNode.data, problem = text.trim() && unread(walk.currentNode);
      if (problem) unseen.push(`${problem}: ${text.trim()}`); else seen += text;
    }
    return { seen, unseen };
  };
}

/**
 * Counts what the page does: calls on the battle canvas, changes to the document, animation frames asked for
 * against frames painted, and the low growl that only a mutiny warning makes.
 */
function tally() {
  const count = window.voyageTally = { draws: 0, panels: 0, asked: 0, painted: 0, growls: 0 };
  // The pixel ratio stands behind a getter from the start. In WebKit the page did not notice one that was put in place later.
  const real = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
  Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => window.voyageRatio ?? (real?.get ? real.get.call(window) : real?.value) });
  const canvas = CanvasRenderingContext2D.prototype;
  for (const [name, { value }] of Object.entries(Object.getOwnPropertyDescriptors(canvas))) {
    if (typeof value === 'function' && name !== 'constructor') canvas[name] = function (...args) { if (this.canvas.id === 'battle-canvas') count.draws++; return value.apply(this, args); };
  }
  const paint = window.requestAnimationFrame.bind(window), painted = () => { count.painted++; paint(painted); };
  paint(painted);
  window.requestAnimationFrame = callback => { count.asked++; return paint(callback); };
  new MutationObserver(changes => { count.panels += changes.length; }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  const type = Object.getOwnPropertyDescriptor(OscillatorNode.prototype, 'type');
  Object.defineProperty(OscillatorNode.prototype, 'type', { ...type, set(value) { if (value === 'sawtooth') count.growls++; type.set.call(this, value); } });
}

// ---- driving the interface ------------------------------------------------------------
class Voyage {
  constructor(page, size) { this.page = page; this.size = size; this.log = []; this.gold = 25; this.shots = 0; }
  note(text) { this.log.push(text); }
  $(selector) { return this.page.locator(selector); }
  /** Only what is on the screen counts as said. */
  async says(selector, expected, scrolls = false) {
    const target = this.$(selector);
    await target.waitFor({ state: 'visible' });
    if (scrolls) await target.scrollIntoViewIfNeeded();
    let { seen, unseen } = await target.evaluate(e => window.voyageRead(e));
    // In the viewport can still be under the end screen's replay bar: scroll on, as a reader would.
    if (scrolls && unseen.length) ({ seen, unseen } = await target.evaluate(e => { e.scrollIntoView({ block: 'center' }); return window.voyageRead(e); }));
    const right = typeof expected === 'string' ? seen === expected : expected.test(seen);
    assert(right, `${selector} should read ${expected} but shows "${seen}"${unseen.length ? ` (${unseen.join('; ')})` : ''}`);
  }
  async snap(name) { if (captures) await this.page.screenshot({ path: `${captures}/${this.page.captureName}-${String(++this.shots).padStart(2, '0')}-${name}.png`, scale: 'css' }); }
  /** What a captain can press: shown, inside the screen without scrolling the page, uncovered and not tiny. */
  async reachable(selector, scrolls = false) {
    const target = this.$(selector);
    await target.waitFor({ state: 'visible' });
    if (scrolls) await target.scrollIntoViewIfNeeded();
    const problem = await target.evaluate((e, touch) => window.voyageReach(e, touch), this.size.touch);
    assert.equal(problem, '', `${selector} is ${problem}`);
    return target;
  }
  /** Every enabled battle control at once: no tip or dialog may be in the way. */
  async allReachable() {
    const buttons = this.$('#app header button, .battle-screen button:not(:disabled)').filter({ visible: true });
    assert(await buttons.count() > 25, 'battle controls are missing');
    for (const button of await buttons.all()) {
      const problem = await button.evaluate((e, touch) => window.voyageReach(e, touch), this.size.touch);
      assert.equal(problem, '', `${await button.getAttribute('aria-label') ?? await button.textContent()} is ${problem}`);
    }
  }
  async press(selector, { scrolls = false } = {}) {
    const target = await this.reachable(selector, scrolls);
    await (this.size.touch ? target.tap() : target.click());
  }
  save() { return this.page.evaluate(key => JSON.parse(localStorage.getItem(key)), SAVE_KEY); }
  async purse(change = 0) { this.gold += change; await this.says('#gold', String(this.gold)); }

  async open(url) { await this.page.goto(url); await this.reachable('#new-voyage'); await this.snap('title'); }
  async newVoyage(seed) {
    await this.press('#new-voyage');
    await this.fresh(seed);
  }
  /** What a screen that has just opened ignores is over. */
  async seen() { await this.page.waitForTimeout(LEFTOVER); }
  /** A voyage at its very start, with nothing left over from the last one. */
  async fresh(seed) {
    this.gold = 25; this.note(`seed ${seed}`);
    await this.says('.status-strip', /WAYWARD 180\/180 hull · 3 crew · 75 morale.*Front -2/);
    await this.purse();
    const save = await this.save();
    assert.deepEqual([save.seed, save.arrival, save.screen, save.fogContacts, save.journal.length], [seed, 0, 'map', 0, 0]);
    assert.deepEqual([save.equipment.weapon, save.equipment.charms.length], ['roundshot', 0]); await this.seen();
  }
  /** `found`: gold in the wreckage on the way, plus any a promise pays there. */
  async sail(node, expected = /No hull damage/, found = 0) {
    this.note(`sail ${node}`);
    await this.press(`[data-node="${node}"]`, { scrolls: true });
    await this.says('[data-detail]', expected);
    // The enemy's emblem belongs beside its name, in the marker and in the preview.
    const strays = await this.page.evaluate(() => [...document.querySelectorAll('.chart-r2 .emblem')].filter(e => {
      const a = e.getBoundingClientRect(), b = e.closest('.sea-node, [data-detail]').getBoundingClientRect(), text = e.parentElement.getBoundingClientRect();
      return a.width < 10 || a.left < b.left || a.right > b.right || a.top < b.top || a.bottom > b.bottom || Math.abs(a.left - text.left) > 1;
    }).length);
    assert.equal(strays, 0, 'an enemy emblem is away from its name');
    const wrapped = await this.page.evaluate(() => [...document.querySelectorAll('.sea-node small')].filter(e => e.getBoundingClientRect().height > 20).map(e => e.textContent));
    assert.deepEqual(wrapped, [], 'a marker label takes two lines');
    await this.snap(`chart-${node}`);
    await this.press('[data-sail]'); this.gold += found;
  }
  async answer(choice, gold) {
    this.note(`answer ${choice}`);
    await this.reachable(`[data-choice="${choice}"]`, true); await this.snap('encounter'); await this.seen();
    await this.press(`[data-choice="${choice}"]`, { scrolls: true });
    await this.charted(gold);
  }
  /** Back on the chart, with this much more gold. A mutiny here means the fixture's route needs another look. */
  async charted(gold) {
    await this.$('.chart-r2').waitFor();
    assert.equal(await this.$('.mutiny-modal').count(), 0, 'a mutiny interrupted this route');
    await this.purse(gold); await this.seen();
  }
  async reload() {
    this.note('reload');
    await this.page.reload();
    await this.press('#continue'); await this.seen();
  }

  // ---- battle
  room(side, index) { return `.room-hit[data-enemy="${side === 'enemy'}"][data-room="${index}"]`; }
  /** The opening every battle, first time or restored, must show. */
  async opening() {
    await this.reachable('#pause');
    await this.says('#pause', /^Resume/); await this.says('#battle-time', '00:00');
    await this.says('#pause-banner', /PAUSED/);
    await this.purse();
  }
  async aim(index) {
    this.note(`aim ${index}`);
    await this.press('[data-select-system="cannons"]');
    await this.says('#command-hint', /Aim|Cannons/);
    await this.press(this.room('enemy', index));
    await this.says('#hint-primary', /^Target: enemy /);
  }
  async power(system, delta) {
    this.note(`power ${system} ${delta > 0 ? '+' : '-'}`);
    const pips = this.$(`#pips-${system} .filled`), before = await pips.count();
    await this.press(`[data-power="${system}"][data-delta="${delta}"]`);
    assert.equal(await pips.count(), before + delta, `${system} power`);
  }
  async resume() { await this.press('#pause'); await this.says('#pause', /^Pause/); assert(!await this.$('#pause-banner').isVisible()); }
  async pause() { await this.press('#pause'); await this.says('#pause', /^Resume/); }
  /** Plays on under way until the battle ends or a pirate's card reads `where`, answering the tips for boarders, fire shot and the curse. */
  async play(crew, where, late) {
    for (let seconds = 0; seconds < 900; seconds += 15) {
      const state = await this.page.evaluate(([c, w, l]) => window.voyageAdvance(15, c, w, l), [crew, where, late]);
      if (state === 'over' || state === 'there') { this.note(`${state} by ${seconds + 15}s`); return state; }
      if (state === 'running') continue;
      assert.equal(state, 'tip', 'the battle paused without a reason');
      const about = /hook|board|fire shot|curse/i; this.note('tip');
      if (this.size.touch) await this.tip(about, 'tip'); else { await this.says('#coach', about); await this.reachable('#coach-ok'); await this.snap('tip'); }
      await this.seen(); await this.press('#coach-ok'); assert(!await this.$('#coach').isVisible());
      await this.resume();
    }
    throw new Error('the battle did not finish in 15 minutes of game time');
  }
  /** Wins, with an order for the pumps given just as she sinks: it must not sail on. */
  async win(gold) {
    const plus = this.size.touch && await this.$('[data-power="pumps"][data-delta="1"]').boundingBox(), late = plus && [plus.x + plus.width / 2, plus.y + 6], { arrival } = await this.save();
    assert.equal(await this.play(undefined, undefined, late), 'over');
    if (late) {
      const save = await this.save();
      assert.deepEqual([save.screen, save.arrival], ['map', arrival], 'a late order in battle sailed on');
      assert.equal(await this.under(late), 'primary', 'Sail does not lie under the late order: this route needs another look');
    }
    await this.charted(gold);
  }
  /** The first Black Fin's spoils: they cannot be skipped, one tap on a card takes nothing, and a reload asks again. */
  async keep(id, gold = 35) {
    const other = id === 'cutlasses' ? 'drowned-hands' : 'cutlasses';
    this.note(`keep ${id}`);
    assert.equal(await this.play(), 'over'); this.gold += gold;
    for (let i = 0; i < 2; i++) {
      await this.says('.spoils .choices', /For boarding.*hit 50% harder aboard an enemy ship.*For damage at home.*Fires and leaks in your empty rooms/);
      for (const spoil of [id, other]) await this.reachable(`[data-spoil="${spoil}"]`);
      assert(await this.$('#take-spoils').isDisabled()); await this.key('Escape'); assert(await this.$('.spoils').isVisible(), 'Escape skipped the spoils');
      const save = await this.save(); assert.equal(save.spoils.taken, null); assert(save.spoils.pending); assert.equal(save.gold, this.gold);
      if (!i) { await this.press(`[data-spoil="${other}"]`); await this.snap('spoils'); await this.reload(); }
    }
    await this.press(`[data-spoil="${id}"]`); await this.says('#take-spoils', /^Keep .* →$/);
    // Two clicks in one go: the second finds the offer closed.
    await this.reachable('#take-spoils'); await this.$('#take-spoils').evaluate(b => { b.click(); b.click(); });
    await this.charted(0); assert.equal(await this.$('#modal').count(), 0);
    const save = await this.save(); assert.deepEqual(save.spoils, { pending: null, taken: id });
    assert.equal(save.journal.filter(line => /^(Kept|Took on)/.test(line)).length, 1); await this.snap('kept');
  }
  async raid(crew, index) {
    this.note(`${crew} boards ${index}`);
    await this.press('#boarding-orders'); await this.press(`#boarding-root [data-crew="${crew}"]`, { scrolls: true });
    await this.snap('crew-orders');
    await this.press('[data-action="board"]', { scrolls: true });
    await this.press(this.room('enemy', index)); await this.resume();
    assert.equal(await this.play(crew, `Enemy ${ROOMS[index]}`), 'there');
    await this.says(`[data-crew="${crew}"] .crew-location`, `Enemy ${ROOMS[index]}`);
    await this.pause(); await this.allReachable(); await this.snap('aboard');
  }
  /** Plays the Sovereign's fight from its opening to her curse, whose tip stops it, and reads which room she marked. */
  async toHalf() {
    await this.opening(); await this.aim(0); await this.power('sails', -1); await this.power('cannons', 1); await this.resume();
    assert.equal(await this.page.evaluate(() => window.voyageAdvance(300)), 'tip'); this.note('curse');
    await this.tip(/^She curses your .*In 25s it costs 20 hull and wrecks half the room\..*Stand 2 crew there, or hold her Ward-witch for 3s/, 'curse-tip'); await this.seen();
    const title = await this.$('#coach-title').textContent(), room = ROOMS.findIndex(name => title.includes(name)); assert(room >= 0 && room < 4);
    assert.match(await this.$(this.room('player', room)).getAttribute('aria-label'), / · cursed$/); assert.match(await this.$(this.room('enemy', 1)).getAttribute('aria-label'), / · hold it to break the curse$/); return room;
  }
  /** What the finished voyage's log says. */
  async held(line) { assert.match(await this.$('.end-screen').textContent(), line); }
  async retreat(crew) {
    this.note(`${crew} retreats`);
    await this.press('#boarding-orders'); await this.press(`#boarding-root [data-crew="${crew}"]`, { scrolls: true });
    await this.press('[data-action="retreat"]', { scrolls: true });
    await this.resume();
    assert.equal(await this.play(crew, 'Cargo hold'), 'there');
    await this.press('#all-hands'); await this.says('#hint-primary', /^All hands: /);
    await this.resume();
  }
  /** The whole tip can be read and dismissed, and no part of it lies over the crew, the power or another control. */
  async tip(expected, name) {
    await this.says('#coach', expected);
    const { unseen, over } = await this.$('#coach').evaluate(e => {
      const tip = e.getBoundingClientRect();
      const over = [...document.querySelectorAll('#app header button, .battle-screen button, .power-budget')].filter(b => !e.contains(b) && b.getClientRects().length).filter(b => {
        const r = b.getBoundingClientRect();
        return Math.min(r.right, tip.right) - Math.max(r.left, tip.left) > 1 && Math.min(r.bottom, tip.bottom) - Math.max(r.top, tip.top) > 1.5;
      });
      return { unseen: window.voyageRead(e.querySelector('.coach-text')).unseen, over: over.map(b => b.getAttribute('aria-label') ?? b.textContent) };
    });
    await this.snap(name);
    assert.deepEqual(unseen, [], 'part of the tip cannot be read'); assert.deepEqual(over, [], 'the tip lies over controls');
    await this.allReachable();
  }
  /** Plays until a tip stops the fight. Every tap and key already on its way then is lost: the tip stays in view and nothing changes. */
  async unanswered(seconds) {
    assert.deepEqual(await this.page.evaluate(seconds => {
      const state = window.voyageAdvance(seconds), screen = document.querySelector('.battle-screen'), before = screen.innerHTML, changed = [];
      const still = what => { if (screen.innerHTML !== before || !document.querySelector('#coach').getClientRects().length || document.querySelector('#modal')) changed.push(what); };
      document.activeElement?.blur();
      for (const [code, key] of [['Space', ' '], ['Digit3', '3'], ['Escape', 'Escape']]) { document.body.dispatchEvent(new KeyboardEvent('keydown', { code, key, bubbles: true, cancelable: true })); still(code); }
      for (const aimed of ['.room-hit[data-enemy="false"][data-room="4"]', '.room-hit[data-enemy="true"][data-room="0"]', '#battlefield', '[data-crew="vesper"]', '[data-select-system="ward"]', '[data-power="sails"][data-delta="-1"]', '#all-hands', '#boarding-orders', '#pause', '#coach-ok']) { document.querySelector(aimed).click(); still(aimed); }
      return [state, changed];
    }, seconds), ['tip', []]);
  }
  /** The fire tip leaves the tabs under the lower rooms in view, whichever room and pirate it has to name. */
  async clearOfTabs() {
    const low = await this.page.evaluate(rooms => {
      const tip = document.querySelector('#coach'), words = [...tip.querySelectorAll('.coach-text > *')], own = words.map(e => e.textContent), sea = document.querySelector('#battle-canvas').getBoundingClientRect();
      const named = rooms.find(room => own[0].includes(room)), room = document.querySelector('.room-hit[data-enemy="false"][data-room="3"]').getBoundingClientRect();
      // `roomTab` in src/render.ts: 12px high, just below the room or at the foot of the picture.
      const foot = Math.min(room.bottom + 13, sea.bottom), over = rooms.filter(other => { words.forEach((e, i) => { e.textContent = own[i].replace(named, other).replace('Nell', 'Vesper'); }); return tip.getBoundingClientRect().top < foot - 1; });
      words.forEach((e, i) => { e.textContent = own[i]; }); return over;
    }, ROOMS);
    assert.deepEqual(low, [], 'the tip lies over the tab of the room it names');
  }
  /** The tip has given its place to the command line, which must be readable. */
  async noTip(hint, name) { assert(!await this.$('#coach').isVisible(), 'the tip is still showing'); await this.says('#hint-primary', hint); await this.allReachable(); await this.snap(name); }
  // ---- port
  /** In port, with the moment past in which it takes no press. */
  async docked() { await this.$('.port-leave').waitFor(); await this.seen(); }
  async leavePort() { await this.press('.port-leave'); await this.charted(0); }
  async buy(item, price) {
    this.note(`buy ${item}`);
    await this.press(`[data-item="${item}"]`, { scrolls: true });
    await this.snap('port');
    await this.press('.port-buy', { scrolls: true });
    await this.says('.port-message', /^Purchased /);
    await this.purse(-price);
  }
  /** The last shipwright: declined, opened again, then one job, with two taps before the page can answer the first. */
  async refit(id, hull) {
    this.note(`shipwright ${id}`);
    await this.press('[data-shipwright]'); await this.says('.story', new RegExp(`You have ${this.gold} gold`));
    await this.reachable('[data-refit="mend"]'); await this.reachable('[data-refit="planks"]'); await this.snap('shipwright');
    const before = await this.save(); await this.press('#close'); await this.purse(); assert.deepEqual(await this.save(), before);
    await this.press('[data-shipwright]'); await this.reachable(`[data-refit="${id}"]`);
    await this.page.evaluate(job => { const b = document.querySelector(`[data-refit="${job}"]`); b.click(); b.click(); }, id);
    await this.charted(-30); await this.says('.status-strip', hull);
    for (let i = 0; i < 2; i++) {
      assert.equal(await this.$('[data-shipwright]').count(), 0, 'the one job was offered again'); await this.reachable('[data-sail]');
      if (!i) await this.reload();
    }
    await this.purse(); await this.says('.status-strip', hull);
    const after = await this.save(); assert.deepEqual([after.arrival, after.fogFront, after.refit], [before.arrival, before.fogFront, id]);
  }
  async middle(selector) { const b = await (await this.reachable(selector)).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; }
  /** Two quick taps near the right edge. */
  async twice(selector, down) {
    await this.reachable(selector); const b = await this.$(selector).boundingBox(), at = [b.x + b.width - 40, b.y + b.height * down];
    await this.page.touchscreen.tap(...at); await this.page.touchscreen.tap(...at); return at;
  }
  /** The enabled button at this point, by its answer, its ID or its class. */
  under([x, y]) { return this.page.evaluate(([x, y]) => { const b = document.elementFromPoint(x, y)?.closest('button:not(:disabled)'); return b ? b.dataset.mutiny ?? (b.id || b.className) : ''; }, [x, y]); }
  past() { return this.page.evaluate(key => JSON.parse(localStorage.getItem(key))?.voyages ?? [], PAST_KEY); }
  /** The ending, why it came to that and who to remember, with the way to sail again already in reach. */
  async ended(ending, title, reason, gold, why, memory) {
    await this.$('.end-screen').waitFor(); this.note(`ended ${ending}`);
    await this.reachable('#restart'); await this.reachable('#end-title');
    await this.says('.end-screen .eyebrow', ending); await this.says('.end-screen h1', title); await this.says('.intro-copy', reason); await this.says('.end-why', why);
    await this.purse(gold); await this.snap('end');
    // Gold, hull and who still stands, labels and all, before any scrolling.
    await this.says('.end-stats', /^\d+ GOLD[\d.]+ HULL\d\/\d STANDING$/);
    assert.deepEqual(await this.page.evaluate(() => [scrollY, document.querySelector('.end-stats').getBoundingClientRect().bottom <= document.querySelector('.end-actions').getBoundingClientRect().top]), [0, true], 'the figures start behind the buttons');
    if (memory) await this.says('.end-highlight', memory, true);
    await this.says('.end-route', / *\S/, true); await this.snap('end-tale'); await this.reachable('#restart');
    assert.equal(await this.save(), null, 'a finished voyage must not be offered again');
    const [last] = await this.past(); assert.deepEqual([last.reason, last.gold], [await this.$('.intro-copy').textContent(), this.gold]);
  }
  // ---- keyboard only
  focused(selector) { return this.page.evaluate(s => !!document.activeElement?.matches(s), selector); }
  async key(key) { await this.page.keyboard.press(key); }
  async tabTo(selector) {
    for (let i = 0; i < 80; i++) { if (await this.focused(selector)) return; await this.key('Tab'); }
    throw new Error(`Tab never reaches ${selector}`);
  }
  async enter(selector) { this.note(`key ${selector}`); await this.tabTo(selector); await this.key('Enter'); }
  /** Tab and Shift+Tab must go round inside the open dialog. */
  async trapped() {
    const inside = () => this.focused('#modal button');
    assert(await inside() || await this.focused('#modal.field-guide .modal'), 'the dialog did not take focus');
    for (const key of ['Shift+Tab', 'Shift+Tab', 'Tab', 'Tab', 'Tab', 'Tab']) { await this.key(key); assert(await inside(), `${key} left the dialog`); }
  }
  /** Both crews side by side, all of it readable and in reach, then one of them. The Old Watch is picked until the captain picks another. */
  async muster(crew, seed) {
    this.note(`sail with the ${crew} watch`); await this.$('.crew-choice').waitFor(); await this.seen();
    await this.says('[data-start-crew="old-watch"]', /^The Old Watch.*Rook.*Gunner.*Nell.*Mender.*Vesper.*Witch-touched.*ward recharges 50% faster.*Nobody is a born boarder/s);
    await this.says('[data-start-crew="red-watch"]', /^The Red Watch.*Grist.*Gunner.*Hazel.*Mender.*Juno.*Cutthroat.*twice as hard aboard an enemy ship.*Nobody can hurry the ward/s);
    for (const button of ['[data-start-crew="old-watch"]', '[data-start-crew="red-watch"]', '#sail-with', '#crew-back']) await this.reachable(button);
    assert(await this.page.evaluate(() => { const m = document.querySelector('.modal'); return m.scrollHeight <= m.clientHeight + 1; }), 'the choice of crew scrolls');
    // What a crew gives up must not look like a gain: ordinary text, and only the signs in colour.
    assert.deepEqual(await this.$('.crew-choice .choice small > span').evaluateAll(all => [...new Set(all.map(e => getComputedStyle(e).color))]), ['rgb(229, 230, 210)'], 'the colour of what a crew is good at and gives up');
    assert.equal(await this.$('[aria-pressed="true"][data-start-crew]').getAttribute('data-start-crew'), 'old-watch'); await this.says('#sail-with', 'Sail with the Old Watch →');
    if (crew === 'red') { await this.press('[data-start-crew="red-watch"]'); await this.says('#sail-with', 'Sail with the Red Watch →'); }
    await this.snap(`crews-${crew}`);
    // Two clicks in one go sail one voyage.
    await this.$('#sail-with').evaluate(b => { b.click(); b.click(); }); await this.fresh(seed);
    assert.deepEqual((await this.save()).ship.crew.map(p => p.name), crew === 'red' ? RED : ['Rook', 'Nell', 'Vesper']);
  }
  logbook() { return this.page.evaluate(key => localStorage.getItem(key), LOG_KEY); }
  async restart(seed) { await this.seen(); await this.press('#restart', { scrolls: true }); await this.fresh(seed); }
}
const RED = ['Grist', 'Hazel', 'Juno'];
const ROOMS = ['Cannons', 'Ward-witch', 'Sails', 'Bilge pumps', 'Cargo hold', 'Quarters'];

// ---- scenarios -------------------------------------------------------------------------
/** Seed 22: gold from the bell, a raid, two recruits at Lantern Cay, the last shipwright, three wins and the curse broken. */
async function victory(v, url) {
  await v.open(url); await v.newVoyage(22);
  await v.sail('sea-1-0'); await v.answer(0, 25);
  await v.sail('sea-2-0'); await v.opening(); if (v.size.touch) await v.allReachable(); await v.snap('battle');
  await v.aim(0); await v.power('sails', -1); await v.power('cannons', 1);
  await v.raid('rook', 4); await v.retreat('rook');
  await v.keep('drowned-hands');
  await v.press('[data-crew-roster]'); await v.says('.crew-spoils', /^The drowned hands\. Fires and leaks/, true); await v.snap('crew'); await v.press('#close', { scrolls: true });
  await v.sail('sea-3-0'); await v.docked(); await v.says('.port-balances', /The drowned hands$/);
  await v.press('[data-item="shipwrights-knot"]', { scrolls: true }); await v.says('.port-effect', /^You get both: /); await v.reachable('.port-buy'); await v.snap('knot');
  await v.buy('recruit-gunner', 40);
  await v.reload(); await v.docked();
  await v.purse(); await v.says('[data-item="recruit-gunner"]', /Sold out/, true);
  await v.buy('recruit-mender', 40); await v.leavePort();
  await v.sail('sea-4-0', /^The Black Fin salvage rig · battle/); await v.opening(); await v.says('#hint-primary', /^Sink the Black Fin salvage rig:/); await v.says('.enemy-status .status-label', /^ ?BLACK FIN( · SALVAGE RIG)?$/); assert.equal(await v.$('.crew-card').count(), 5);
  await v.snap('battle-five'); await v.aim(0); await v.resume();
  await v.page.evaluate(() => window.voyageAdvance(20));
  const before = await v.save();
  await v.reload(); await v.opening();
  await v.says('#hint-primary', /^Restored from the battle/); assert.deepEqual(await v.save(), before);
  await v.aim(0); await v.resume(); await v.win(35);
  await v.sail('sea-5-0', /Widow’s Passage.*Offers: −20 gold · up to \+20 hull · \+8 morale or \+20 gold · −18 hull · −10 morale$/); await v.answer(1, 20);
  await v.refit('planks', /\/200 hull/);
  await v.sail('pale-sovereign'); await v.opening(); await v.snap('boss'); await v.aim(0); await v.resume();
  assert.equal(await v.play(), 'over');
  await v.ended('The curse breaks', /last word/, /Pale Sovereign is gone/, 65, /^The guns alone sank the Pale Sovereign in \d+:\d\d/, /^Rook boarded the Black Fin/);
  await v.page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await v.says('.end-gains', /^The drowned hands · .* · Planking doubled by the last shipwright$/, true);
  assert.equal((await v.past()).length, 1);
  // The first victory brings the second crew, once, and a reload brings nothing more. A cleared list does not take it away.
  await v.page.evaluate(() => scrollTo(0, 0)); await v.says('#end-unlock', /^The Red Watch has heard/); const kept = await v.logbook(); assert(kept);
  await v.page.reload(); await v.says('#victory-mark', await v.page.evaluate(log => ` The Pale Sovereign, sunk · ${new Date(JSON.parse(log).victory.won).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`, kept)); assert.equal(await v.logbook(), kept);
  await v.press('#past-voyages'); await v.press('#clear-history'); await v.press('#confirm-proceed'); await v.says('#start-warning', 'Past voyages cleared.');
  await v.says('#victory-mark', /The Pale Sovereign, sunk/); assert.equal(await v.logbook(), kept); await v.snap('title-mark');
  await v.press('#new-voyage'); await v.seen(); await v.press('#crew-back'); assert.equal(await v.save(), null, 'backing out sailed a voyage');
  await v.seen(); await v.press('#new-voyage'); await v.muster('old', 7);
}
/** Seed 22: what the salvage rig is after stands on the chart, in her opening and in every warning. Her boarders strip an empty Cargo hold until Nell fights them there. */
async function salvage(v, url) {
  const habit = /[Hh]er boarders strip your Cargo hold/, after = async seconds => { await v.resume(); assert.equal(await v.page.evaluate(s => window.voyageAdvance(s), seconds), 'running'); await v.pause(); };
  await v.open(url); await v.newVoyage(22);
  await v.sail('sea-1-0'); await v.answer(0, 25);
  await v.sail('sea-2-0', /^The Black Fin · battle.*\+35 gold if you sink her$/); await v.opening(); await v.press('#coach-ok'); await v.says('#hint-primary', /^Sink the Black Fin: cannons/); await v.resume(); await v.keep('drowned-hands');
  await v.sail('sea-3-0'); await v.docked(); await v.leavePort();
  await v.sail('sea-4-0', new RegExp(`^The Black Fin salvage rig · battle.*Her boarders strip your Cargo hold · \\+35 gold if you sink her ${HER_BELL}`));
  await v.opening(); await v.says('#hint-primary', habit); await v.allReachable(); await v.snap('rig-opening');
  await v.press('#help'); await v.says('.help-grid > div:nth-child(4)', /salvage rig’s boarders make for Cargo hold and strip it: 4 hull every 8s/, true); await v.press('#close', { scrolls: true });
  await after(3); await v.says('#hint-primary', /^⚠ Enemy hook on your Cargo hold · lands in \d\.\ds to strip it: −4 hull every 8s\. Send crew there\.$/); await v.allReachable(); await v.snap('rig-hook');
  await after(1.5); await v.says('#hint-primary', /^⚠ Brine crossing to your Cargo hold · lands in \d\.\ds to strip it: −4 hull every 8s\. Send crew there\.$/); await v.allReachable(); await v.snap('rig-crossing');
  // The same ship and the same opening after a reload in the middle.
  const before = await v.save(); await v.reload(); await v.opening(); assert.deepEqual(await v.save(), before); await v.says('.enemy-status .status-label', /^ ?BLACK FIN( · SALVAGE RIG)?$/);
  // With Nell in hers the warning says the hold is safe, from the rope to the capture. Then the same opening once more, unanswered.
  const cut = 'but cannot strip it while your crew are in hers\\.$'; await v.raid('nell', 4); await v.says('#hint-primary', new RegExp(`^⚠ Brine crossing to your Cargo hold · lands in \\d\\.\\ds, ${cut}`)); await v.snap('rig-cut-off');
  await after(1.5); await v.says('#hint-primary', new RegExp(`^⚠ Brine takes your Cargo hold in \\d\\.\\ds, ${cut}`)); await v.allReachable(); await v.snap('rig-cut-off-capturing');
  await v.reload(); await v.opening(); assert.deepEqual(await v.save(), before);
  await after(12); await v.says('#hint-primary', /^⚠ Brine is stripping your Cargo hold: −4 hull in \ds\. Send crew there to stop it\.$/); await v.allReachable(); await v.snap('rig-stripping');
  await v.press('[data-crew="nell"]'); await v.press(v.room('player', 4)); await after(4);
  await v.says('#hint-primary', /^⚠ Your crew have stopped the stripping in Cargo hold\. Keep them there until Brine is beaten\.$/); await v.allReachable(); await v.snap('rig-stopped');
  await v.resume(); await v.win(35);
  const { journal } = await v.save(); assert.match(journal.at(-1), /^Sank The Black Fin salvage rig\. Plundered 35 gold\./);
  await v.press('[data-node="sea-4-0"]', { scrolls: true }); await v.says('[data-detail]', /^The Black Fin salvage rig · battle(?!.*(gold|strip))/); await v.snap('rig-sunk');
}
/** Seed 10: the Salt Witch holds the last battle before the Sovereign (#30). The chart says so from the first day; her great ward is stopped by a shot, left to rise, brought down by Nell, and she is sunk. */
async function ward(v, url) {
  const her = /^The Salt Witch · battle(?!.*bell).*⚠ Her Ward-witch raises a great ward · \+35 gold if you sink her$/, after = async seconds => { await v.resume(); assert.equal(await v.page.evaluate(s => window.voyageAdvance(s), seconds), 'running'); await v.pause(); };
  const hint = text => v.says('#hint-primary', text), label = text => v.$(v.room('enemy', 1)).getAttribute('aria-label').then(own => assert.match(own, text)), lines = [/^⚠ Great ward in 15s: your shots will do a quarter\. Hit her Ward-witch, or hold it for 3s\.$/, /^Great ward in \d+s\. Your next shot, in \d+s, will stop it\.$/];
  await v.open(url); await v.newVoyage(10);
  await v.press('[data-node="sea-4-1"]', { scrolls: true }); await v.says('[data-detail]', her); await v.says('[data-node="sea-4-1"]', /Salt Witch/); await v.snap('witch-far-off');
  await v.page.evaluate(key => {
    const save = JSON.parse(localStorage.getItem(key)), way = ['sea-1-0', 'sea-2-0', 'sea-3-0'];
    Object.assign(save, { arrival: way.length, currentNode: way.at(-1), clearedNodeIds: ['anchorage', ...way], fogFront: 1, tutorial: { aim: true, hook: true, fire: true } }); localStorage.setItem(key, JSON.stringify(save));
  }, SAVE_KEY);
  await v.reload(); await v.sail('sea-4-1', her); await v.opening(); await hint(/^Sink the Salt Witch: .*her Ward-witch raises a great ward/); await v.allReachable(); await v.snap('witch-opening');
  await v.press('#help'); await v.says('.help-grid > div:last-child', /The great ward.*announced 15s ahead and stands for 30s/, true); await v.press('#close', { scrolls: true });
  const before = await v.save(), tip = () => v.tip(/^She is raising a great ward! *It rises in 15s and stands for 30s\. Your shots then do a quarter\. *Try: tap ✹ Cannons, then her Ward-witch\. Or board it and hold it for 3s\./, 'witch-tip');
  await v.resume(); await v.unanswered(60); await tip(); await v.reload(); assert.deepEqual(await v.save(), before); await v.opening(); await v.resume(); assert.equal(await v.page.evaluate(() => window.voyageAdvance(60)), 'tip'); await tip();
  await v.seen(); await v.press('#coach-ok'); assert.equal((await v.save()).tutorial.ward, true); await hint(lines[0]); await label(/raises a great ward in 15s, hit or hold it to stop that/); await v.allReachable(); await v.snap('witch-rising');
  // A boarder of hers may have the one line by now: the label says where the guns are laid.
  const lay = async room => { v.note(`lay ${room}`); await v.press('[data-select-system="cannons"]'); await v.press(v.room('enemy', room)); };
  await lay(1); await v.snap('witch-aimed'); await after(5); await hint(lines[1]); await v.allReachable(); await v.snap('witch-shot-due');
  await after(6); assert.doesNotMatch(await v.$('#command-hint').textContent(), /great ward/i); await v.snap('witch-stopped'); await lay(0);
  // The next one is left alone. A reload is not needed to see it stand: the tip comes once.
  await after(44); await hint(/^Her great ward stands for \d+s: your shots do a quarter\. Hit her Ward-witch, or hold it for 3s, to bring it down\.$/); await label(/keeps the great ward up for \d+s/); await v.allReachable(); await v.snap('witch-up');
  await v.raid('nell', 1); await v.says('#command-hint', /Nell is bringing down her great ward in her Ward-witch: \ds\./); await v.snap('witch-breaking');
  await after(3.2); assert.doesNotMatch(await v.$('#command-hint').textContent(), /great ward/i); await v.snap('witch-broken');
  await v.retreat('nell'); await v.win(35); const { journal, bell } = await v.save(); assert.equal(bell, undefined); assert.match(journal.at(-1), /^Sank The Salt Witch\. Plundered 35 gold\. .*great ward/); await v.snap('witch-sunk');
}
/** Seed 22: the prize in the salvage rig's hold (#28). Nell takes her bell, a reload hangs it back, and on the second try she brings it home. It is there once after the win and after every reload. */
async function bell(v, url) {
  const use = BELL_USE, card = text => v.says('[data-crew="nell"] .crew-location', text), hint = text => v.says('#hint-primary', text), hold = async text => assert.match(await v.$(v.room('enemy', 4)).getAttribute('aria-label'), text);
  await v.open(url); await v.newVoyage(22);
  await v.sail('sea-1-0'); await v.answer(0, 25);
  await v.sail('sea-2-0', /^(?!.*bell).*\+35 gold if you sink her$/); await v.opening(); await v.resume(); await v.keep('drowned-hands');
  await v.sail('sea-3-0'); await v.docked(); await v.leavePort();
  await v.sail('sea-4-0', new RegExp(`\\+35 gold if you sink her ${HER_BELL}`));
  await v.opening(); await hold(/her bell is here$/); await v.allReachable(); await v.snap('bell-opening');
  await v.press('#help'); await v.says('.help-grid > div:nth-child(4)', new RegExp(`In hers hangs a bell: hold it alone for 3s.*${use}`), true); await v.press('#close', { scrolls: true });
  await v.press(v.room('enemy', 4)); await hint(/Her bell hangs here: a pirate of yours alone here for 3s has it, and must then get home\./); await v.snap('bell-asked');
  const before = await v.save(); assert.equal(before.bell, undefined);
  const take = async () => {
    await v.raid('nell', 4); await v.resume(); await v.page.evaluate(() => window.voyageAdvance(1.4)); await v.pause(); await card('Enemy Cargo hold'); await v.snap('bell-taking');
    await v.resume(); assert.equal(await v.play('nell', 'Has the bell'), 'there'); await v.pause();
    await hint('Nell has her bell. Crew orders → Retreat: it is yours only if Nell gets home before she sinks.'); await hold(/Nell has her bell$/); await v.allReachable(); await v.snap('bell-taken');
  };
  await take();
  // Not home yet, so a reload hangs it back in her hold.
  await v.reload(); await v.opening(); assert.deepEqual(await v.save(), before); await hold(/her bell is here$/); await take();
  await v.press('#boarding-orders'); await v.press('#boarding-root [data-crew="nell"]', { scrolls: true }); await v.says('[data-action="retreat"]', 'Retreat to home Cargo with the bell', true); await v.snap('bell-orders');
  await v.press('[data-action="retreat"]', { scrolls: true }); await card('Bell → home'); await hint(/^Nell is on the way home with her bell/); await v.snap('bell-ordered');
  await v.resume(); await v.page.evaluate(() => window.voyageAdvance(1.6)); await v.pause(); await v.snap('bell-crossing');
  await v.resume(); assert.equal(await v.play('nell', 'Cargo hold'), 'there'); await v.pause(); await v.allReachable(); await v.snap('bell-home');
  await v.press(v.room('enemy', 4)); await v.press('[data-crew="nell"]'); await v.press('[data-crew="nell"]'); assert.doesNotMatch(await v.$(v.room('enemy', 4)).getAttribute('aria-label'), /bell/);
  assert.equal((await v.save()).bell, undefined, 'the bell was settled before she sank');
  await v.resume(); await v.win(35);
  const won = { by: 'nell', name: 'Nell', from: 'sea-4-0' };
  for (let i = 0; i < 3; i++) {
    const save = await v.save(); assert.deepEqual(save.bell, won); assert.equal(save.gold, v.gold);
    assert.equal(save.journal.filter(line => line.includes('Nell had brought her bell home.')).length, 1);
    assert.equal(save.memory.crew.flatMap(r => r.memories).filter(m => m.kind === 'bell').length, 1);
    if (!i) await v.snap('bell-won');
    await v.says('[data-node="sea-4-0"] small', '● YOU · BELL', true); await v.press('[data-node="sea-4-0"]', { scrolls: true }); await v.says('[data-detail]', new RegExp(`Nell brought her bell home\\. ${use}$`)); if (!i) await v.snap('bell-chart');
    await v.press('[data-crew-roster]'); await v.says('.crew-spoils >> nth=1', new RegExp(`The salvage rig’s bell\\. Nell brought it home\\. ${use}$`), true); if (!i) await v.snap('bell-crew');
    await v.says('.crew-entry:nth-child(2) .memories', /carried the salvage rig’s bell home/, true); await v.press('#close', { scrolls: true });
    if (i < 2) await v.reload();
  }
  await v.sail('sea-5-0', /Widow’s Passage/); await v.answer(1, 20); await v.reload(); assert.deepEqual((await v.save()).bell, won);
  await v.sail('pale-sovereign'); const room = await v.toHalf(); await v.press('#coach-ok'); await v.says('#hint-primary', /, or ring the bell\.$/); await v.allReachable(); await v.snap('bell-curse');
  const ring = async () => { await v.press('#ring-bell'); await hint(`The bell Nell recovered breaks the curse on your ${ROOMS[room]}. It is spent.`); assert(!await v.$('#ring-bell').isVisible()); assert.deepEqual((await v.save()).bell, won, 'the bell was settled before she sank'); };
  // Rung, then reloaded before she sinks: the fight opens again with the bell whole, and she marks the same room.
  await ring(); await v.snap('bell-rung'); await v.reload(); await v.opening(); assert.deepEqual((await v.save()).bell, won);
  await v.aim(0); await v.power('sails', -1); await v.power('cannons', 1); await v.resume();
  for (let i = 0; i < 60 && !await v.$('#ring-bell').isVisible(); i++) assert.equal(await v.page.evaluate(() => window.voyageAdvance(5)), 'running');
  await v.pause(); assert.match(await v.$(v.room('player', room)).getAttribute('aria-label'), / · cursed$/, 'a reload moved the curse'); await ring(); await v.resume(); assert.equal(await v.play(), 'over');
  await v.ended('The curse breaks', /last word/, /Pale Sovereign is gone/, 65, /^The guns alone sank the Pale Sovereign/, 'The bell Nell recovered broke the curse of the Pale Sovereign and saved 20 hull.');
  await v.says('.end-gains', /The salvage rig’s bell/, true); const told = await v.$('.end-screen .log li').allTextContents(); assert.equal(told.filter(line => /her bell home|The bell Nell recovered/.test(line)).length, 2, 'the theft and the ringing, once each');
  assert.match(told.join('\n'), /Nell had brought her bell home\.[^]*\nThe bell Nell recovered broke her curse on our .* and saved 20 hull\./); await v.snap('bell-ending');
  for (let i = 0; i < 2; i++) { assert.equal(await v.save(), null); assert.deepEqual((await v.past()).map(p => p.highlight), ['The bell Nell recovered broke the curse of the Pale Sovereign and saved 20 hull.']); if (!i) { await v.page.reload(); await v.reachable('#new-voyage'); assert.equal(await v.$('#continue').count(), 0); } }
}
/** Seed 22 with the Red Watch, for a captain who won before there was a logbook: the boarding tip, a raid, a recruit, reloads and a second victory. */
async function secondCrew(v, url) {
  const names = async () => (await v.save()).ship.crew.map(p => p.name), stranger = /Rook|Nell|Vesper/;
  await v.open(url); assert.equal(await v.$('#victory-mark').count(), 0);
  await v.page.evaluate(key => localStorage.setItem(key, JSON.stringify({ version: 1, voyages: [{ id: '5:1700000000000', begun: 1700000000000, ending: 'victory', place: 'The Pale Sovereign', depth: 6, reason: 'The Pale Sovereign is gone', why: '', highlight: null, route: ['Bell'], gains: [], gold: 90, hull: 60, maxHull: 180, standing: 3, crew: 3 }] })), PAST_KEY);
  await v.page.reload(); await v.says('#victory-mark', / The Pale Sovereign, sunk$/); const kept = await v.logbook(); assert(kept);
  await v.press('#new-voyage'); await v.muster('red', 22);
  await v.press('#help'); await v.says('.help-traits', /^Grist reloads faster at Cannons, Hazel repairs faster, Juno waits in the Cargo hold and hits twice as hard aboard an enemy ship\./, true); await v.press('#close', { scrolls: true });
  await v.sail('sea-1-1'); await v.answer(1, 20);
  await v.sail('sea-2-1'); await v.opening(); await v.snap('red-battle'); await v.press('#coach-ok');
  assert.deepEqual(await v.$('.crew-card').evaluateAll(all => all.map(e => `${e.querySelector('.crew-name').textContent} ${e.querySelector('.crew-location').textContent} ${e.dataset.mark}`)), ['Grist Cannons square', 'Hazel Bilge pumps star', 'Juno Cargo hold triangle']);
  await v.aim(1); await v.resume(); assert.equal(await v.page.evaluate(() => window.voyageAdvance(120)), 'tip'); await v.snap('red-tip');
  const tip = await v.$('#coach').textContent(); assert.match(tip, /Boarders!.*(Grist|Hazel|Juno)/); assert.doesNotMatch(tip, stranger); await v.seen(); await v.press('#coach-ok');
  await v.raid('juno', 0); await v.resume(); await v.keep('drowned-hands');
  assert.deepEqual(await names(), RED);
  await v.press('[data-crew-roster]'); assert.deepEqual(await v.$('.crew-entry-name').allTextContents(), RED); await v.press('#close', { scrolls: true });
  await v.sail('sea-3-0'); await v.docked(); await v.buy('recruit-mender', 40); await v.reload(); await v.docked(); await v.leavePort();
  const four = await names(); assert.deepEqual(four.slice(0, 3), RED); assert.equal(new Set(four).size, 4);
  await v.sail('sea-4-0', /^The Black Fin salvage rig · battle/); await v.opening(); assert.equal(await v.$('.crew-card').count(), 4); assert.equal(new Set(await v.$('.crew-card').evaluateAll(all => all.map(e => e.dataset.mark))).size, 4);
  await v.aim(0); await v.resume(); await v.page.evaluate(() => window.voyageAdvance(20));
  await v.reload(); await v.opening(); assert.deepEqual(await names(), four); await v.snap('red-restored'); await v.aim(0); await v.power('sails', -1); await v.power('cannons', 1); await v.resume(); await v.win(35);
  await v.sail('sea-5-0', /Widow’s Passage/); await v.answer(1, 20);
  await v.sail('pale-sovereign'); await v.opening(); await v.aim(0); await v.power('pumps', -1); await v.power('ward', 1); await v.resume();
  assert.equal(await v.play(), 'over');
  await v.ended('The curse breaks', /last word/, /Pale Sovereign is gone/, 65, /Sovereign/, /\S/);
  assert.doesNotMatch(await v.$('.end-screen').textContent(), stranger);
  // This is not the first victory, so it brings nothing. The Old Watch is offered first again.
  assert.equal(await v.$('#end-unlock').count(), 0); assert.equal(await v.logbook(), kept);
  await v.seen(); await v.press('#restart'); await v.seen();
  // A double tap low on Back leaves the ending where it was: Title screen can lie right under it.
  const back = await v.$('#crew-back').boundingBox(), low = [back.x + back.width / 2, back.y + back.height - 6];
  const hit = await v.page.evaluate(([clientX, clientY]) => [1, 2].map(() => { const e = document.elementFromPoint(clientX, clientY); e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX, clientY })); return e.closest('button')?.id; }), low);
  assert.equal(hit[0], 'crew-back'); if (v.size === COMPACT) assert.equal(hit[1], 'end-title', 'nothing lies under Back: this check needs another look');
  assert.equal(await v.$('#modal').count(), 0); assert(await v.$('.end-screen').isVisible(), 'a double tap on Back left the ending');
  await v.seen(); await v.press('#restart'); await v.muster('old', 9);
}
/** Seed 22: the cutlasses, then Chainshot bought with the voyage's own gold, tapped twice, switched in port and at the boss, reloaded each time (#25). */
async function chainshot(v, url) {
  const loaded = async (where, name, other) => { await v.says(`${where} [aria-pressed="true"]`, new RegExp(`^✓ ${name}$`), true); await v.reachable(`${where} [data-load="${other}"]`); };
  await v.open(url); await v.newVoyage(22);
  await v.sail('sea-1-0'); await v.answer(0, 25);
  await v.sail('sea-2-0'); await v.opening();
  await v.press('#boarding-orders'); assert.equal(await v.$('[data-load]').count(), 0, 'a choice with one weapon'); await v.press('#close');
  await v.aim(0); await v.resume(); await v.keep('cutlasses');
  await v.sail('sea-3-0'); await v.docked();
  // With both charms and the reward the line over the shop is at its longest. It must not push what is read out of view.
  const fits = async () => assert(await v.$('.port-description').evaluate(e => e.scrollHeight <= e.clientHeight + 1), 'what Chainshot is for does not fit');
  const given = await v.save(), hold = save => v.page.evaluate(([key, s]) => localStorage.setItem(key, JSON.stringify(s)), [SAVE_KEY, save]);
  await hold({ ...given, equipment: { ...given.equipment, charms: ['shipwrights-knot', 'witchglass'] } }); await v.reload(); await v.docked();
  await v.press('[data-item="chainshot"]', { scrolls: true }); await v.says('.port-balances', /Charms 2\/2.*Black Fin cutlasses$/); await v.snap('chainshot-charms'); await fits();
  await hold(given); await v.reload(); await v.docked();
  await v.press('[data-item="chainshot"]', { scrolls: true }); await v.says('.port-description', /stops a system for 3s.*saves hull at the Pale Sovereign’s Cannons.*a quarter longer.*Otherwise Roundshot is usually better.*7 hull every 14s, not 10 every 16s/);
  await fits(); await v.snap('chainshot-offer');
  // The second tap of a double tap lands where Buy was: it must neither pay again nor switch the weapon.
  await v.reachable('.port-buy', { scrolls: true }); await v.$('.port-buy').evaluate(b => { const r = b.getBoundingClientRect(), tap = () => document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2).closest('button')?.click(); tap(); tap(); });
  await v.purse(-45); await loaded('.port-load', 'Chainshot', 'roundshot'); await v.snap('chainshot-owned');
  await v.press('[data-load="roundshot"]', { scrolls: true }); await v.says('.port-balances', /Roundshot.*Black Fin cutlasses$/); await v.reload(); await v.purse(); await v.docked();
  await v.press('[data-item="chainshot"]', { scrolls: true }); await loaded('.port-load', 'Roundshot', 'chainshot');
  await v.leavePort();
  await v.sail('sea-4-0', /battle/); await v.opening(); await v.aim(0); await v.press('[data-crew="nell"]'); await v.press(v.room('player', 4)); await v.resume();
  // No tip in this fight: the one line has to name the fire shot as it is marked, though a hook lands on the hold Nell keeps just then (#16, #27).
  const marked = v.$('.room-hit[data-enemy="false"][aria-label*="fire shot aimed here"]');
  for (let i = 0; i < 60 && !await marked.count(); i++) assert.equal(await v.page.evaluate(() => window.voyageAdvance(1)), 'running');
  await v.says('#hint-primary', /^⚠ Fire shot at your .* Send crew there to smother it\.$/); await v.snap('fire-second-fight');
  await v.win(35);
  await v.sail('sea-5-0', /Widow’s Passage/); await v.answer(1, 20); await v.refit('mend', /\/180 hull/);
  await v.sail('pale-sovereign'); await v.opening();
  await v.press('#boarding-orders'); await loaded('.boarding-guns', 'Roundshot', 'chainshot'); await v.press('[data-load="chainshot"]', { scrolls: true }); await loaded('.boarding-guns', 'Chainshot', 'roundshot'); await v.snap('boss-loadout'); await v.press('#close', { scrolls: true });
  const { equipment, spoils, refit } = await v.save(); assert.deepEqual([equipment, spoils.taken, refit], [{ weapon: 'chainshot', charms: [] }, 'cutlasses', 'mend']);
  await v.reload(); await v.opening(); await v.press('#boarding-orders'); await loaded('.boarding-guns', 'Chainshot', 'roundshot'); await v.press('#close', { scrolls: true });
  await v.aim(0); await v.resume();
  // The first shots break the ward; the first one past it jams the guns.
  let info = ''; for (let i = 0; i < 40 && !/jammed by chainshot/.test(info); i++) { assert.equal(await v.page.evaluate(() => window.voyageAdvance(2)), 'running'); await v.pause(); await v.press(v.room('enemy', 0)); info = await v.$('#hint-primary').textContent(); if (!/jammed/.test(info)) await v.resume(); }
  assert.match(info, /jammed by chainshot/); await v.snap('jammed');
  await v.press('#boarding-orders'); assert.equal(await v.$('[data-load]').count(), 0, 'switched in the middle of a fight'); await v.press('#close');
  await v.resume(); assert.equal(await v.play(), 'over'); await v.ended('The curse breaks', /last word/, /Pale Sovereign is gone/, 65, /^The guns alone sank the Pale Sovereign in \d+:\d\d/);
  await v.says('.end-gains', /^Black Fin cutlasses · Chainshot · Hull mended by the last shipwright$/, true);
}
/** Seed 2: two treacherous passages and their wreckage, a promise kept, one fog contact and the escape from it, then a warned and fatal second. */
async function fogDefeat(v, url) {
  const marked = (node, label) => v.says(`[data-node="${node}"] small`, label, true);
  await v.open(url); await v.newVoyage(2);
  await marked('sea-1-2', '−10 HULL ◈+15');
  await v.sail('sea-1-2', /Dead Man’s Table.*Wreck in rough water: \+15 gold, −10 hull.*Treacherous passage · Fog \+2 → front 0, separation 1Offers: −15 gold · two stops on: up to \+35 hull or \+28 gold · −16 hull$/, 15); await v.answer(0, -15);
  await v.says('.status-strip', /WAYWARD 170\/180/);
  await marked('sea-2-2', '⚠ −40 HULL ◈+15');
  await v.sail('sea-2-2', /Treacherous.*−30 hull, then you slip clear → front 1, separation 1\+35 gold if you sink her$/, 15); await v.opening(); await v.says('#player-hull', /^130\/180$/);
  await v.aim(0); await v.power('sails', -1); await v.power('cannons', 1);
  await v.resume(); await v.keep('cutlasses');
  await v.says('.status-strip', /Front 1 · Separation 1 · Next contact is fatal/);
  await v.reload();
  await v.purse(); await v.says('.status-strip', /Separation 1 · Next contact is fatal/); await v.snap('caught');
  await marked('sea-3-0', 'SAFE'); await marked('sea-3-1', '✖ FATAL'); await marked('sea-2-1', 'NO ROUTE'); await marked('sea-4-1', 'FARTHER ON');
  const hurt = (await v.save()).ship.hull;
  await v.sail('sea-3-0', /^The Lamplighter.*Dead captain repays: \+.* hull.*Normal passage · Fog \+1 → front 2, separation 1 · No hull damageOffers: /);
  await v.$('#modal').waitFor(); const paid = await v.save(); assert.equal(paid.ship.hull, Math.min(180, hurt + 35)); assert.equal(paid.owed, undefined);
  await v.reload(); await v.answer(1, 0); assert.equal((await v.save()).ship.hull, paid.ship.hull, 'the promise was paid twice');
  await v.says('.status-strip', /Front 2 · Separation 1/);
  await v.sail('sea-4-1', /Treacherous.*front 4, separation 0 · −30 hull · FATAL: second contact$/);
  await v.ended('Overtaken by the fog', /keeps.*her secrets/, /Overtaken by the ghost armada/, 0, /^The fog caught her at the Black Fin and again at the Black Fin salvage rig\. 3 treacherous passages/);
  await v.page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); // The buttons stay over the last line until then.
  await v.says('.end-gains', /30 gold from 2 wrecks · The dead captain repaid his debt/, true);
  await v.restart(8);
}
/** Seed 22: guns, ward and sails left without power until the Black Fin sinks the Wayward. */
async function sunk(v, url) {
  await v.open(url); await v.newVoyage(22);
  await v.sail('sea-1-1'); await v.answer(1, 20);
  await v.sail('sea-2-1'); await v.opening();
  for (const system of ['cannons', 'cannons', 'ward', 'ward', 'sails']) await v.power(system, -1);
  await v.says('.power-budget', /^POWER\s*5\s*spare$/); const cannons = await v.middle('[data-select-system="cannons"]'); await v.resume();
  // With an order for the guns, given just as she sinks.
  assert.equal(await v.play(undefined, undefined, cannons), 'over'); assert.equal(await v.save(), null, 'a late order in battle sailed another voyage');
  await v.$('.end-screen').waitFor(); assert.equal(await v.under(cannons), 'restart', 'nothing lies under the late order: this route needs another look');
  await v.ended('Sunk in battle', /keeps.*her secrets/, /The Wayward sank to The Black Fin/, 0, /^She went in with 180 of 180 hull and held out for \d+:\d\d\./);
  // Neither a reload nor the title offers it again, and it stays recorded once.
  const [ended] = await v.past(); await v.page.reload();
  await v.reachable('#new-voyage'); assert.equal(await v.$('#continue').count(), 0); assert.deepEqual(await v.past(), [ended]);
  await v.newVoyage(9); await v.sail('sea-1-0'); await v.reload(); await v.$('#modal').waitFor(); await v.page.reload();
  // The list fills with four more, one of them with a name that is not markup. Clearing it leaves the voyage under way alone.
  await v.page.evaluate(([key, first]) => {
    const more = [1, 2, 3, 4].map(n => ({ ...first, id: `${n}:${n}`, begun: n, ending: ['victory', 'choice', 'fog', 'caught'][n - 1], place: '<b>Reef</b>' }));
    localStorage.setItem(key, JSON.stringify({ version: 1, voyages: [first, ...more] }));
  }, [PAST_KEY, ended]);
  await v.page.reload(); const save = await v.save();
  for (const button of ['#continue', '#new-voyage', '#abandon', '#start-mute', '#past-voyages']) await v.reachable(button);
  await v.snap('title-past'); await v.press('#past-voyages');
  assert.equal(await v.$('.past-voyages > li').count(), 5); assert.equal(await v.$('.past-voyages b').count(), 0);
  await v.says('.past-voyages > li:first-child h3', /^Sunk in battle The Black Fin · depth 2/); await v.reachable('#close'); await v.snap('past');
  await v.press('#clear-history'); await v.press('#confirm-keep'); assert.equal((await v.past()).length, 5);
  await v.press('#past-voyages'); await v.press('#clear-history'); await v.snap('clear-past'); await v.press('#confirm-proceed');
  await v.says('#start-warning', 'Past voyages cleared.'); assert.equal(await v.$('#past-voyages').count(), 0);
  assert.deepEqual([await v.past(), await v.save()], [[], save]); await v.press('#continue'); await v.$('#modal').waitFor();
}
/** Seed 22: the opening tip and the boarding tip on a phone, through every order that could meet them. */
async function tips(v, url) {
  const opening = /^Sink the Black Fin\..*To aim: tap ✹ Cannons, then an enemy room\. Then Resume ▶\.Got itSkip tips$/;
  await v.open(url); await v.newVoyage(22);
  await v.sail('sea-1-1'); await v.answer(0, 0);
  await v.sail('sea-2-1'); await v.opening(); await v.tip(opening, 'tip-opening');
  // Each order takes the command line for its answer; the tip returns once that is done with.
  await v.press('[data-crew="nell"]'); await v.noTip(/Nell/, 'tip-crew');
  await v.press('[data-crew="nell"]'); await v.tip(opening, 'tip-crew-done');
  await v.press('[data-select-system="cannons"]'); await v.noTip(/Aim|Cannons/, 'tip-aiming');
  await v.press(v.room('enemy', 1)); await v.noTip(/^Target: enemy Ward-witch/, 'tip-aimed');
  await v.power('sails', -1); await v.tip(opening, 'tip-power');
  await v.press('#boarding-orders'); await v.press('#close'); await v.tip(opening, 'tip-orders-closed');
  // With a pirate away from their post, All hands shares the row too.
  await v.press('[data-crew="nell"]'); await v.press(v.room('player', 5)); await v.noTip(/Nell/, 'tip-moved');
  if (await v.$('[data-crew="nell"]').getAttribute('aria-pressed') === 'true') await v.press('[data-crew="nell"]');
  await v.power('sails', 1); await v.reachable('#all-hands'); await v.tip(opening, 'tip-all-hands');
  // Resume is an answer too. A pirate selected beforehand must not hide the boarding tip that pauses the battle.
  await v.press('[data-crew="rook"]'); await v.press('[data-select-system="cannons"]'); await v.resume(); assert(!await v.$('#coach').isVisible());
  // It stops the fight by itself. A press already on its way, to pause or to give an order, must not take it away unread.
  await v.unanswered(120); assert.equal((await v.save()).tutorial.hook, false);
  const boarders = /^Boarders! A hook is on your .*Crew in the room fight back\..*Got it$/;
  await v.tip(boarders, 'tip-boarders'); await v.seen();
  await v.press('[data-crew="vesper"]'); await v.noTip(/hook/i, 'tip-boarders-crew');
  await v.press('[data-crew="vesper"]'); await v.tip(boarders, 'tip-boarders-again');
  await v.press('#coach-ok'); assert(!await v.$('#coach').isVisible()); await v.allReachable();
  const { tutorial } = await v.save(); assert.deepEqual([tutorial.aim, tutorial.hook, tutorial.fire], [true, true, undefined]);
  await v.resume();
  // The first fire shot pauses once too, with time to do what its tip says (#16).
  await v.unanswered(60);
  const fire = /^Fire shot! It is aimed at your .*Try: select Nell, then tap your .*Got it$/;
  await v.tip(fire, 'tip-fire'); await v.clearOfTabs();
  // Not answered yet, so a reload here starts the battle over and must bring the same tip back.
  assert.equal((await v.save()).tutorial.fire, undefined);
  await v.reload(); await v.opening(); await v.resume(); assert.equal(await v.page.evaluate(() => window.voyageAdvance(60)), 'tip'); await v.tip(fire, 'tip-fire-again'); await v.seen();
  const example = await v.$('#coach-example').textContent(), aimed = ROOMS.findIndex(name => example.includes(`tap your ${name}`));
  await v.press('[data-crew="nell"]'); await v.noTip(/^⚠ Fire shot at your/, 'tip-fire-crew');
  await v.press(v.room('player', aimed)); await v.noTip(/Nell/, 'tip-fire-answered'); await v.allReachable();
  await v.resume(); assert.equal((await v.save()).tutorial.fire, true); assert.equal(await v.page.evaluate(() => window.voyageAdvance(6)), 'running'); await v.pause(); await v.says('#command-hint', /Nell will smother it/); await v.snap('fire-guarded');
  await v.resume(); assert.equal(await v.page.evaluate(() => window.voyageAdvance(2.6)), 'running'); await v.snap('fire-smothered');
}
/** Seed 22 on the ordinary browser clock: pause, a turn to portrait mid-battle and one with a dialog open. */
async function interrupted(v, url) {
  const { page } = v, turn = (width, height) => page.setViewportSize({ width, height });
  const clock = () => v.$('#battle-time').textContent(); // Read under the portrait notice too, where nobody can see it.
  const still = async () => { const time = await clock(); await page.waitForTimeout(1200); assert.equal(await clock(), time, 'time passed while paused'); };
  const moves = async () => { const time = await clock(); await page.waitForFunction(t => document.querySelector('#battle-time').textContent > t, time); await v.says('#battle-time', /^\d\d:\d\d$/); };
  await v.open(url); await v.newVoyage(22);
  await v.sail('sea-1-1'); await v.answer(0, 0);
  await v.sail('sea-2-1'); await v.opening(); await still(); await v.press('#coach-skip');
  await v.resume(); await moves(); await moves();
  v.note('portrait');
  await turn(390, 844);
  await v.$('.rotate-overlay').waitFor(); await v.says('.rotate-overlay', /Turn the tide.*VOYAGE IS PAUSED/); await v.snap('portrait');
  assert(await page.evaluate(() => document.querySelector('#app').inert));
  await v.key('Space'); await still();
  await turn(v.size.width, v.size.height);
  await v.$('.rotate-overlay').waitFor({ state: 'hidden' }); await v.says('#pause', /^Resume/); await still();
  await v.allReachable(); await v.resume(); await moves();
  // A tap on the running battlefield only pauses.
  const target = await v.save();
  await v.press(v.room('enemy', 5)); await v.says('#pause', /^Resume/); await still(); assert.deepEqual(await v.save(), target);
  v.note('portrait over a dialog');
  await v.press('#help'); await v.says('.help-grid > div:first-child b', '01 / Goal'); assert(await v.focused('#modal .modal'), 'field guide should focus its introduction'); await turn(390, 844); await v.$('.rotate-overlay').waitFor();
  await turn(v.size.width, v.size.height); await v.$('.rotate-overlay').waitFor({ state: 'hidden' });
  await v.says('.help-grid > div:first-child b', '01 / Goal');
  await v.snap('help'); await v.press('#close', { scrolls: true }); await v.resume(); await moves();
}
/** Seed 22 without a mouse: dialogs hold focus, give it back and refuse Escape only when an answer is due. */
async function keyboard(v, url) {
  await v.open(url);
  assert(await v.focused('#new-voyage')); await v.key('Enter'); await v.fresh(22);
  await v.enter('#help'); await v.trapped(); await v.key('Escape');
  assert.equal(await v.$('#modal').count(), 0); assert(await v.focused('#help'), 'focus did not return to Help');
  await v.enter('[data-node="sea-1-1"]'); await v.enter('[data-sail]');
  await v.trapped(); await v.key('Escape'); assert(await v.$('#modal').isVisible(), 'Escape skipped the captain’s decision'); await v.seen();
  await v.enter('[data-choice="1"]'); await v.charted(20);
  await v.enter('[data-node="sea-2-1"]'); await v.enter('[data-sail]'); await v.opening();
  await v.enter('[data-select-system="cannons"]'); await v.enter(v.room('enemy', 1)); await v.says('#hint-primary', /^Target: enemy Ward-witch/);
  await v.enter('#boarding-orders'); await v.trapped(); await v.key('Escape'); assert(await v.focused('#boarding-orders'));
  await v.enter('#pause'); await v.says('#pause', /^Pause/);
  assert.equal(await v.page.evaluate(() => window.voyageAdvance(1)), 'running');
  await v.key('1'); await v.says('#pause', /^Resume/); assert.equal(await v.$('[data-crew="rook"]').getAttribute('aria-pressed'), 'true');
  await v.key('Escape'); assert.equal(await v.$('[data-crew="rook"]').getAttribute('aria-pressed'), 'false');
  await v.enter('#help'); await v.enter('#to-title');
  // Escape and the focused button both keep the saved voyage.
  await v.enter('#new-voyage'); await v.trapped(); await v.key('Escape'); assert(await v.focused('#new-voyage'));
  await v.enter('#continue'); await v.opening();
}
/** Seed 22 on the ordinary browser clock: a settled paused battle draws nothing, and everything that changes it draws it once more. */
async function still(v, url) {
  const { page } = v, wait = ms => page.waitForTimeout(ms), counted = () => page.evaluate(() => ({ ...window.voyageTally }));
  const clear = () => page.evaluate(() => { Object.assign(window.voyageTally, { draws: 0, panels: 0, asked: 0, painted: 0 }); });
  const quiet = async (after, ms = 400) => {
    await wait(200); await clear(); await wait(ms);
    const { draws, panels, asked, painted } = await counted();
    assert.deepEqual([draws, panels], [0, 0], `after ${after} a paused battle kept working: ${draws} canvas calls, ${panels} changes`);
    assert(painted > 5 && asked <= painted + 2, `after ${after} ${asked} frames were asked for in ${painted}: a second loop is running`);
  };
  const redraws = async (what, change) => {
    v.note(what); await clear(); await change(); await wait(150);
    assert((await counted()).draws > 0, `${what} did not redraw the paused battle`); await quiet(what);
  };
  const turn = (width, height) => page.setViewportSize({ width, height });
  let arrive; const late = new Promise(done => { arrive = done; });
  await page.route(/\/crew-[^/]*\.webp$/, async route => { await late; await route.continue(); });
  await v.open(url); await v.newVoyage(22);
  await v.sail('sea-1-1'); await v.answer(0, 0);
  await v.sail('sea-2-1'); await v.opening(); await v.press('#coach-skip');
  await quiet('opening');
  await redraws('a late painting', async () => arrive());
  const time = await v.$('#battle-time').textContent();
  await quiet('three idle seconds', 3000); assert.equal(await v.$('#battle-time').textContent(), time);
  await redraws('selecting Nell', () => v.press('[data-crew="nell"]'));
  await redraws('her order', () => v.press(v.room('player', 5)));
  await redraws('aiming', () => v.aim(1));
  await redraws('less power', () => v.power('sails', -1));
  await redraws('a system', () => v.press('[data-select-system="ward"]'));
  await redraws('a dialog', () => v.press('#boarding-orders'));
  await redraws('choosing Rook in it', () => v.press('#boarding-root [data-crew="rook"]', { scrolls: true }));
  await redraws('closing it', () => v.press('#close', { scrolls: true }));
  await redraws('a smaller window', () => turn(v.size.width - 60, v.size.height));
  await redraws('portrait and back', async () => { await turn(390, 844); await v.$('.rotate-overlay').waitFor(); await turn(v.size.width, v.size.height); await v.$('.rotate-overlay').waitFor({ state: 'hidden' }); });
  const rooms = () => page.evaluate(() => { const c = document.querySelector('#battle-canvas'), r = c.getBoundingClientRect(); return { ratio: c.width / r.width, hits: [...document.querySelectorAll('.room-hit')].map(e => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(Math.round); }) }; });
  const sharp = await rooms(); assert.equal(Math.round(sharp.ratio * 10), 20); assert.equal(sharp.hits.length, 12);
  await redraws('another pixel ratio', () => page.evaluate(() => { window.voyageRatio = 1; }));
  const plain = await rooms(); assert.equal(Math.round(plain.ratio * 10), 10); assert.deepEqual(plain.hits, sharp.hits);
  await redraws('reduced motion', () => page.emulateMedia({ reducedMotion: 'reduce' }));
  await redraws('ordinary motion', () => page.emulateMedia({ reducedMotion: 'no-preference' }));
  await redraws('a return from the background', () => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); }));
  await redraws('a restored canvas', () => page.evaluate(() => { document.querySelector('#battle-canvas').dispatchEvent(new Event('contextrestored')); }));
  await v.allReachable(); await v.snap('still');
  // Under way every frame draws again; a long pause adds nothing to the clock.
  await v.resume(); await page.waitForFunction(() => document.querySelector('#battle-time').textContent > '00:01');
  await clear(); await wait(500); const busy = await counted(); assert(busy.draws > busy.painted * 20 && busy.asked <= busy.painted + 2, 'a running battle must draw every frame, from one loop');
  await v.pause(); const paused = await v.$('#battle-time').textContent(); await quiet('pausing', 3000);
  await v.resume(); await wait(300); const [then, now] = [paused, await v.$('#battle-time').textContent()].map(t => Number(t.slice(3)));
  assert(now - then <= 2, `the clock jumped from ${then}s to ${now}s`);
  await v.press('#help'); await v.press('#to-title', { scrolls: true }); await v.press('#continue'); await v.opening(); await quiet('starting again');
}
/** Seed 22 with a mutiny behind the spoils: the second half of a double tap must not answer it, leave Lantern Cay or choose the way on. */
async function doubleTap(v, url) {
  const { page } = v;
  await v.open(url); await v.newVoyage(22);
  await v.sail('sea-1-0'); await v.answer(0, 25); await v.sail('sea-2-0'); await v.opening();
  await v.aim(0); await v.power('sails', -1); await v.power('cannons', 1); await v.resume();
  assert.equal(await v.play(), 'over'); await v.reachable('[data-spoil]:first-child');
  // The whole crew rises on the same arrival. A hard voyage can bring that about, but no short route does.
  await page.evaluate(key => {
    const save = JSON.parse(localStorage.getItem(key)), ids = save.ship.crew.map(p => p.id);
    for (const p of save.ship.crew) p.morale = 20; for (const r of save.memory.crew) r.loyalty = 20;
    Object.assign(save.mutiny, { lastArrival: save.arrival, pending: { id: `${save.seed}:${save.arrival}:mutiny`, arrival: save.arrival, kind: 'showdown', ringleader: ids[0], mutineers: ids } });
    localStorage.setItem(key, JSON.stringify(save));
  }, SAVE_KEY);
  await v.reload(); const before = await v.save();
  await v.press('[data-spoil="drowned-hands"]'); const keep = await v.middle('#take-spoils'); v.note('keep, twice');
  await page.touchscreen.tap(...keep); await page.touchscreen.tap(...keep);
  const after = await v.save(); assert.equal(after.spoils.taken, 'drowned-hands');
  assert.deepEqual([after.gold, after.mutiny], [before.gold, before.mutiny], 'the second tap answered the mutiny');
  await v.reachable('.mutiny-modal [data-mutiny="bribe"]'); await v.snap('mutiny');
  assert.equal(await v.under(keep), 'bribe', 'no bribe lies under the second tap: this route needs another look');
  // Once the captain has seen it, the same tap counts, once.
  await v.seen(); await page.touchscreen.tap(...keep); await page.touchscreen.tap(...keep);
  await v.$('.mutiny-modal').waitFor({ state: 'detached' }); const paid = await v.save();
  assert.deepEqual([paid.gold, paid.mutiny.pending], [before.gold - 45, null]);
  // Sail and Leave port share the lower right corner.
  await v.press('#close'); await v.seen(); await v.press('[data-node="sea-3-0"]', { scrolls: true }); v.note('sail, twice'); const sail = await v.twice('[data-sail]', .8);
  await v.$('.port-leave').waitFor(); assert.equal(await v.under(sail), 'port-leave', 'Leave port does not lie under Sail: this route needs another look');
  assert.deepEqual([(await v.save()).screen, (await v.save()).arrival], ['port', 3], 'the second tap left the port'); await v.docked(); v.note('leave, twice');
  const leave = await v.twice('.port-leave', .2); await v.$('.chart-r2').waitFor(); assert.equal(await v.under(leave), 'primary', 'Sail does not lie under Leave port: this route needs another look');
  assert.deepEqual([(await v.save()).screen, (await v.save()).arrival], ['map', 3], 'the second tap sailed on'); await v.seen(); await v.press('[data-sail]'); assert.equal((await v.save()).arrival, 4);
}
/** Seed 22 in a low window with a notch, one stop from the Widow's Passage: her third answer and Sail lie on each other. */
async function widowTaps(v, url) {
  await v.open(url); await v.newVoyage(22);
  await v.page.evaluate(key => {
    const save = JSON.parse(localStorage.getItem(key)), way = ['sea-1-0', 'sea-2-0', 'sea-3-0', 'sea-4-0'];
    Object.assign(save, { arrival: way.length, currentNode: way.at(-1), clearedNodeIds: ['anchorage', ...way], fogFront: 2 }); localStorage.setItem(key, JSON.stringify(save));
  }, SAVE_KEY);
  await v.reload(); await v.press('[data-node="sea-5-0"]', { scrolls: true }); await v.says('[data-detail]', /^Widow’s Passage/);
  v.note('sail, twice'); const sail = await v.twice('[data-sail]', .15), save = await v.save();
  assert.deepEqual([save.screen, save.arrival, save.ship.crew.find(p => p.id === 'nell').health], ['encounter', 5, 100], 'the second tap answered the ferryman');
  assert.equal(await v.under(sail), 'choice special', 'no answer lies under Sail: this route needs another look');
  await v.seen(); v.note('answer, twice'); const answer = await v.twice('.choice.special', .95), after = await v.save();
  assert.deepEqual([after.screen, after.arrival, after.ship.crew.find(p => p.id === 'nell').health], ['map', 5, 70], 'the second tap sailed on');
  assert.equal(await v.under(answer), 'primary', 'Sail does not lie under her answer: this route needs another look');
}
/**
 * Seed 22 from the last approach: the Pale Sovereign is brought to half hull and speaks her curse (#29). `kept` is anything else
 * the voyage holds by then. Leaves her fight stopped by the curse's tip and returns the room she marked.
 */
async function toCurse(v, url, kept = {}) {
  await v.open(url); await v.newVoyage(22);
  await v.page.evaluate(([key, kept]) => {
    const save = JSON.parse(localStorage.getItem(key)), way = ['sea-1-0', 'sea-2-0', 'sea-3-0', 'sea-4-0', 'sea-5-0'];
    Object.assign(save, { arrival: way.length, currentNode: way.at(-1), clearedNodeIds: ['anchorage', ...way], fogFront: 3, tutorial: { aim: true, hook: true, fire: true } }, kept); localStorage.setItem(key, JSON.stringify(save));
  }, [SAVE_KEY, kept]);
  await v.reload(); await v.sail('pale-sovereign'); return v.toHalf();
}
/** Two of the crew hold off the curse, after a reload in the middle of it, a turn to portrait and a hidden tab. */
async function curse(v, url) {
  const room = await toCurse(v, url), others = ['nell', 'vesper', 'rook'].filter(id => ({ rook: 0, nell: 3, vesper: 1 })[id] !== room).slice(0, 2), before = await v.save();
  assert.equal(before.tutorial.curse, undefined); const time = await v.$('#battle-time').textContent();
  await v.reload(); assert.equal(await v.toHalf(), room, 'a reload moved the curse'); assert.equal(await v.$('#battle-time').textContent(), time); assert.deepEqual(await v.save(), before);
  await v.press('#coach-ok'); assert.equal((await v.save()).tutorial.curse, true);
  const line = left => new RegExp(`^⚠ Curse on your ${ROOMS[room]} in ${left}s: −20 hull\\. Stand 2 crew there, or hold her Ward-witch for 3s\\.$`);
  await v.says('#hint-primary', line(25)); await v.allReachable(); await v.snap('curse'); assert(!await v.$('#ring-bell').isVisible(), 'a bell nobody has');
  await v.resume(); assert.equal(await v.page.evaluate(() => window.voyageAdvance(5)), 'running'); await v.pause(); await v.says('#hint-primary', line(20));
  for (const away of [async () => { await v.page.setViewportSize({ width: v.size.height, height: v.size.width }); await v.$('.rotate-overlay').waitFor(); return async () => { await v.page.setViewportSize({ width: v.size.width, height: v.size.height }); await v.$('.rotate-overlay').waitFor({ state: 'hidden' }); }; },
    async () => { const hide = hidden => v.page.evaluate(hidden => { Object.defineProperty(document, 'hidden', { configurable: true, value: hidden }); Object.defineProperty(document, 'visibilityState', { configurable: true, value: hidden ? 'hidden' : 'visible' }); document.dispatchEvent(new Event('visibilitychange')); }, hidden); await hide(true); return () => hide(false); }]) {
    await v.resume(); const back = await away(); await v.page.evaluate(() => window.voyageAdvance(30)); await back(); await v.says('#pause', /^Resume/); await v.says('#hint-primary', line(20));
  }
  for (const id of others) { await v.press(`[data-crew="${id}"]`); await v.says('#hint-primary', /tap one of your rooms/); await v.press(v.room('player', room)); }
  await v.press(`[data-crew="${others[1]}"]`); await v.resume(); assert.equal(await v.page.evaluate(() => window.voyageAdvance(6)), 'running'); await v.pause();
  await v.says('#command-hint', new RegExp(`Curse on your ${ROOMS[room]} in \\d+s\\. .* and .* will hold it off: keep them there\\.`)); await v.allReachable(); await v.snap('curse-guarded');
  await v.resume(); assert.equal(await v.page.evaluate(() => window.voyageAdvance(14.4)), 'running'); await v.snap('curse-broken'); assert.doesNotMatch(await v.$('#command-hint').textContent(), /urse/);
  await v.pause(); await v.press('#all-hands'); await v.resume(); assert.equal(await v.play(), 'over');
  await v.ended('The curse breaks', /last word/, /Pale Sovereign is gone/, 65, /^The guns alone sank the Pale Sovereign/); await v.held(/stood in .* and held off her curse\./);
}
/** One of the crew breaks it in her Ward-witch, with no bell aboard. */
async function curseBoarded(v, url) {
  await toCurse(v, url); await v.press('#coach-ok');
  await v.raid('nell', 1); await v.says('#command-hint', /Nell is breaking the curse in her Ward-witch: \ds\./); await v.snap('curse-breaking');
  await v.resume(); assert.equal(await v.page.evaluate(() => window.voyageAdvance(3.4)), 'running'); await v.pause(); assert.doesNotMatch(await v.$('#command-hint').textContent(), /urse/); await v.snap('curse-broken-aboard');
  await v.retreat('nell'); assert.equal(await v.play(), 'over');
  await v.ended('The curse breaks', /last word/, /Pale Sovereign is gone/, 65, /^Guns and boarders sank the Pale Sovereign/, /^Nell boarded the Pale Sovereign and broke her curse\.$/); await v.held(/Nell broke her curse in her own Ward-witch\./);
}
/** A recovered bell breaks it with one button, once. A double tap there, or on All hands beside it, gives no second order. */
async function curseBell(v, url) {
  const room = await toCurse(v, url, { bell: { by: 'nell', name: 'Nell', from: 'sea-4-0' } }), before = await v.save();
  // Rung while the tip is still open, it answers the tip as well: that does not come back with a curse already broken.
  v.note('ring in the tip'); await v.press('#ring-bell'); assert.equal((await v.save()).tutorial.curse, true);
  for (let i = 0; i < 2; i++) { await v.press('[data-crew="vesper"]'); assert(!await v.$('#coach').isVisible(), 'the tip outlived the curse'); }
  // The same fight again, with the tip unanswered and the bell unspent.
  await v.page.evaluate(([key, save]) => localStorage.setItem(key, JSON.stringify(save)), [SAVE_KEY, before]); await v.reload(); assert.equal(await v.toHalf(), room); await v.press('#coach-ok');
  await v.says('#hint-primary', /, or ring the bell\.$/); await v.allReachable(); await v.snap('curse-bell'); const place = await v.middle('#ring-bell');
  const away = async () => { await v.press('[data-crew="vesper"]'); await v.press(v.room('player', 5)); await v.resume(); assert.equal(await v.page.evaluate(() => window.voyageAdvance(3)), 'running'); await v.pause(); await v.reachable('#all-hands'); assert.deepEqual(await v.middle('#ring-bell'), place, 'Ring bell moved'); };
  const posts = () => v.$('.crew-location').allTextContents();
  await away(); await v.allReachable(); await v.snap('curse-bell-and-all-hands');
  v.note('all hands, twice'); let at = await v.twice('#all-hands', .5); assert.equal(await v.under(at), ''); await v.says('#hint-primary', 'All hands: Vesper to their post on Resume.'); assert.deepEqual(await v.middle('#ring-bell'), place, 'Ring bell moved'); await v.snap('curse-bell-after-all-hands');
  await away(); const stood = await posts(), muster = await v.middle('#all-hands');
  v.note('ring, twice'); at = await v.twice('#ring-bell', .5); assert.equal(await v.under(at), ''); await v.says('#hint-primary', `The bell Nell recovered breaks the curse on your ${ROOMS[room]}. It is spent.`);
  assert(!await v.$('#ring-bell').isVisible()); assert.deepEqual([await posts(), await v.middle('#all-hands')], [stood, muster], 'the second tap gave an order'); await v.snap('curse-bell-rung');
  await v.press('#all-hands'); await v.resume(); assert.equal(await v.play(), 'over');
  await v.ended('The curse breaks', /last word/, /Pale Sovereign is gone/, 65, /^The guns alone sank the Pale Sovereign/); await v.held(/The bell Nell recovered broke her curse on our .* and saved 20 hull\./);
}
/** Seeds 7 and 2, a crew near revolt and an idol about to wake: the fullest panels a chart can show, and nothing is cut off. */
async function promised(v, url) {
  const cursed = async (seed, way, fogFront) => {
    await v.newVoyage(seed);
    await v.page.evaluate(([key, way, fogFront]) => {
      const save = JSON.parse(localStorage.getItem(key)), idol = save.chart.nodes.find(n => way.includes(n.id) && n.encounterId === 'weeping-idol')?.id;
      for (const p of save.ship.crew) p.morale = 50; for (const r of save.memory.crew) r.loyalty = 20;
      Object.assign(save, { arrival: way.length, currentNode: way.at(-1), clearedNodeIds: ['anchorage', ...way], fogFront, ...(idol ? { owed: [{ node: idol, choice: 0 }] } : {}) });
      localStorage.setItem(key, JSON.stringify(save));
    }, [SAVE_KEY, way, fogFront]);
    await v.reload(); await v.says('.mutiny-risk', /^⚠ Mutiny risk: .*near revolt$/);
  };
  const fits = async () => {
    assert(await v.page.evaluate(() => document.documentElement.scrollHeight <= innerHeight), 'the chart scrolls');
    const low = await v.$('[data-detail]').evaluate(e => { const text = document.createRange(); text.selectNodeContents(e); return innerHeight - Math.max(...[...text.getClientRects()].map(r => r.bottom)); });
    assert(low > (v.size.insets?.bottom ?? 0) - 1, `the last line ends ${low.toFixed(1)}px above the edge`); await v.reachable('[data-sail]'); await v.snap('promised');
  };
  const idol = 'Idol wakes: −20 morale · all crew below 35: slower work · −loyalty';
  await v.open(url); await cursed(7, ['sea-1-0', 'sea-2-1', 'sea-3-1', 'sea-4-1', 'sea-5-1'], 3);
  await v.says('[data-detail]', new RegExp(`^The Pale Sovereign.*${idol}Normal passage · Fog \\+1 → front 4, separation 2 · No hull damage$`)); await v.reachable('[data-shipwright]'); await fits();
  await v.page.evaluate(() => localStorage.clear()); await v.page.reload();
  await cursed(2, ['sea-1-0', 'sea-2-0', 'sea-3-1', 'sea-4-2'], 3); await v.press('[data-node="sea-5-2"]', { scrolls: true });
  await v.says('[data-detail]', new RegExp(`^The Broken Mast.*Wreck in rough water: \\+15 gold, −10 hull *${idol}⚠ Treacherous.*−30 hull, then you slip clear → front 4, separation 1Offers: .* or .*$`)); await fits();
  // The salvage rig says one line more (#28), and no promise can come true at her depth.
  await v.page.evaluate(() => localStorage.clear()); await v.page.reload();
  await cursed(4, ['sea-1-0', 'sea-2-0', 'sea-3-0'], 2); await v.press('[data-node="sea-4-1"]', { scrolls: true });
  await v.says('[data-detail]', new RegExp(`^The Black Fin salvage rig.*Wreck in rough water: \\+15 gold, −10 hull⚠ Treacherous.*−30 hull, then you slip clear → front 3, separation 1⚠ Her boarders strip your Cargo hold · \\+35 gold if you sink her ${HER_BELL}`)); await fits();
}
/** Seed 22 with an uneasy crew: the mutiny warning sounds once for each arrival, however often the page is reloaded. */
async function warnedOnce(v, url) {
  const growls = () => v.page.evaluate(() => window.voyageTally.growls);
  await v.open(url); await v.newVoyage(22);
  await v.page.evaluate(key => {
    const save = JSON.parse(localStorage.getItem(key)); for (const p of save.ship.crew) p.morale = 30; for (const r of save.memory.crew) r.loyalty = 45;
    localStorage.setItem(key, JSON.stringify(save));
  }, SAVE_KEY);
  for (let i = 0; i < 2; i++) { await v.reload(); await v.says('.mutiny-risk', /^! Crew uneasy/); await v.page.waitForTimeout(200); assert.equal(await growls(), 0, 'the warning sounded again after a reload'); }
  await v.sail('sea-1-1'); await v.reload(); await v.$('#modal').waitFor(); await v.page.waitForTimeout(200); assert.equal(await growls(), 0);
  await v.answer(0, 0); await v.says('.mutiny-risk', /^! Crew uneasy/); await v.page.waitForTimeout(200); assert(await growls() > 0, 'a new arrival must warn');
  await v.reload(); await v.page.waitForTimeout(200); assert.equal(await growls(), 0);
}
/** Seed 22 with a home indicator and a notch: nothing scrolls, and no button lies under either. */
async function insets(v, url) {
  const { page } = v, edge = v.size.insets;
  const everySize = async (name, check) => {
    for (const [width, height] of [[667, 320], [740, 360], [812, 330], [844, 340], [667, 375], [844, 390]]) {
      await page.setViewportSize({ width, height }); await page.waitForTimeout(150);
      const outside = await page.evaluate(({ left, right, bottom }) => [
        ...document.documentElement.scrollHeight > innerHeight ? [`the page is ${document.documentElement.scrollHeight}px tall`] : [],
        ...[...document.querySelectorAll('header button, .battle-screen button')].filter(b => b.getClientRects().length).filter(b => {
          const r = b.getBoundingClientRect(); return r.left < left - 1 || r.right > innerWidth - right + 1 || r.bottom > innerHeight - bottom + 1;
        }).map(b => b.id || b.ariaLabel || b.className)], edge);
      assert.deepEqual(outside, [], `at ${width}×${height}`);
      await v.allReachable(); await check?.(`at ${width}×${height}`); await v.snap(`${name}-${width}x${height}`);
    }
    await page.setViewportSize({ width: v.size.width, height: v.size.height });
  };
  await v.open(url); await v.newVoyage(22);
  await v.sail('sea-1-0'); await v.answer(0, 25);
  await v.sail('sea-2-0'); await v.opening(); await v.press('#coach-skip'); await everySize('insets');
  await v.aim(0); await v.power('sails', -1); await v.power('cannons', 1); await v.resume(); await v.keep('cutlasses');
  await v.sail('sea-3-0'); await v.docked(); await v.buy('recruit-gunner', 40); await v.buy('recruit-mender', 40); await v.leavePort();
  await v.sail('sea-4-0', /^The Black Fin salvage rig · battle/); await v.opening(); assert.equal(await v.$('.crew-card').count(), 5);
  await v.raid('rook', 3);
  await everySize('insets-five', async at => {
    await v.says('[data-crew="rook"] .crew-location', 'Enemy Bilge pumps');
    // Every other place a card can name, on every card. The battle is paused, so nothing writes over them.
    const cut = await page.evaluate(places => [...document.querySelectorAll('.crew-location')].flatMap(e => {
      const own = e.textContent, long = places.filter(place => { e.textContent = place; return e.scrollWidth > e.clientWidth; });
      e.textContent = own; if (e.scrollHeight > e.clientHeight + 1) long.push(`the lower edge of ${own}`); return long;
    }), [...ROOMS.flatMap(room => [`Enemy ${room}`, `→ ${room}`]), 'Retreat queued', 'Retreating', '✚ Healing']);
    assert.deepEqual(cut, [], `cut short ${at}`);
    const names = await page.evaluate(() => [...document.querySelectorAll('.crew-card')].filter(card => {
      const own = card.className, name = card.querySelector('.crew-name'); card.classList.add('selected');
      const long = name.scrollWidth > name.clientWidth; card.className = own; return long;
    }).map(card => card.dataset.crew));
    assert.deepEqual(names, [], `the name of a selected pirate is cut short ${at}`);
  });
}
const scenarios = [
  { name: 'victory', size: REGULAR, seeds: [22, 7], run: victory },
  { name: 'victory', size: COMPACT, seeds: [22, 7], run: victory },
  { name: 'victory', size: DESKTOP, seeds: [22, 7], run: victory },
  { name: 'second-crew', size: REGULAR, seeds: [22, 9], run: secondCrew },
  { name: 'second-crew', size: COMPACT, seeds: [22, 9], run: secondCrew },
  { name: 'salvage', size: COMPACT, seeds: [22], run: salvage },
  { name: 'salvage', size: REGULAR, seeds: [22], run: salvage },
  { name: 'ward', size: COMPACT, seeds: [10], run: ward },
  { name: 'ward', size: REGULAR, seeds: [10], run: ward },
  { name: 'bell', size: COMPACT, seeds: [22], run: bell },
  { name: 'bell', size: REGULAR, seeds: [22], run: bell },
  { name: 'curse', size: COMPACT, seeds: [22], run: curse },
  { name: 'curse', size: REGULAR, seeds: [22], run: curse },
  { name: 'curse-boarded', size: COMPACT, seeds: [22], run: curseBoarded },
  { name: 'curse-boarded', size: REGULAR, seeds: [22], run: curseBoarded },
  { name: 'curse-bell', size: COMPACT, seeds: [22], run: curseBell },
  { name: 'curse-bell', size: REGULAR, seeds: [22], run: curseBell },
  { name: 'chainshot', size: COMPACT, seeds: [22], run: chainshot },
  { name: 'chainshot', size: REGULAR, seeds: [22], run: chainshot },
  { name: 'fog-defeat', size: COMPACT, seeds: [2, 8], run: fogDefeat },
  { name: 'fog-defeat', size: DESKTOP, seeds: [2, 8], run: fogDefeat },
  { name: 'sunk', size: REGULAR, seeds: [22, 9], run: sunk },
  { name: 'sunk', size: COMPACT, seeds: [22, 9], run: sunk },
  { name: 'tips', size: REGULAR, seeds: [22], run: tips },
  { name: 'tips', size: SMALL, seeds: [22], run: tips },
  { name: 'tips', size: COMPACT, seeds: [22], run: tips },
  { name: 'interrupted', size: REGULAR, seeds: [22], run: interrupted, realTime: true },
  { name: 'interrupted', size: COMPACT, seeds: [22], run: interrupted, realTime: true },
  { name: 'still', size: REGULAR, seeds: [22], run: still, realTime: true },
  { name: 'still', size: COMPACT, seeds: [22], run: still, realTime: true },
  { name: 'warned-once', size: COMPACT, seeds: [22], run: warnedOnce, realTime: true },
  { name: 'promised', size: COMPACT, seeds: [7, 2, 4], run: promised },
  { name: 'promised', size: SMALL, seeds: [7, 2, 4], run: promised },
  { name: 'promised', size: REGULAR, seeds: [7, 2, 4], run: promised },
  { name: 'promised', size: notched(REGULAR), seeds: [7, 2, 4], run: promised },
  { name: 'promised', size: notched(phone(812, 375), 44), seeds: [7, 2, 4], run: promised },
  { name: 'promised', size: notched(phone(812, 335), 44), seeds: [7, 2, 4], run: promised },
  { name: 'double-tap', size: COMPACT, seeds: [22], run: doubleTap },
  { name: 'double-tap', size: REGULAR, seeds: [22], run: doubleTap },
  { name: 'widow-taps', size: notched(phone(812, 335), 44), seeds: [22], run: widowTaps },
  { name: 'insets', size: notched(COMPACT), seeds: [22], run: insets },
  { name: 'keyboard', size: DESKTOP, seeds: [22], run: keyboard },
];

// ---- runner ------------------------------------------------------------------------------
const named = ({ name, size }) => `${name}-${size.width}x${size.height}${size.insets ? '-notch' : ''}`;
async function pretend(page, insets) {
  const session = await page.context().newCDPSession(page).catch(() => null);
  await session?.send('Emulation.setSafeAreaInsetsOverride', { insets: { ...insets, leftMax: insets.left, rightMax: insets.right, topMax: insets.top, bottomMax: insets.bottom } });
  return !!session;
}
async function play(engine, browser, scenario, url) {
  const { size, seeds, realTime } = scenario, name = named(scenario), started = Date.now();
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, ...(size.touch ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) });
  await context.tracing.start({ screenshots: true, snapshots: true });
  await context.addInitScript(fixSeeds, seeds);
  await context.addInitScript(eyes);
  if (realTime) await context.addInitScript(tally); else await context.addInitScript(holdClock);
  const page = await context.newPage(), problems = [];
  if (size.insets && !await pretend(page, size.insets)) { console.log(`- ${engine} ${name} skipped: this engine has no insets`); await context.close(); return true; }
  page.captureName = `${engine}-${name}`;
  page.setDefaultTimeout(15_000);
  // The first problem ends the scenario on the spot, so the screenshot and trace show where it happened.
  let fail, timer;
  const stopped = new Promise((_, reject) => { fail = reject; timer = setTimeout(() => reject(new Error(`still playing after ${LIMIT / 1000}s`)), LIMIT); });
  const report = problem => { problems.push(problem); fail(new Error(problem)); };
  page.on('pageerror', e => report(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') report(`console: ${m.text()} ${m.location().url}`); });
  page.on('response', r => { if (r.status() >= 400) report(`${r.status()} ${r.url()}`); });
  page.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().startsWith(url)) report(`outside ${BASE}: ${r.url()}`); });
  const voyage = new Voyage(page, size);
  let error = null;
  // The last screen gets a moment too: an error or a missing asset can arrive after the last check.
  const whole = async () => { await scenario.run(voyage, url); await page.waitForTimeout(SETTLE); if (problems.length) throw new Error(problems[0]); };
  try { await Promise.race([whole(), stopped]); } catch (e) { error = e; }
  clearTimeout(timer);
  if (error) {
    const folder = `${failures}/${engine}-${name}`;
    await mkdir(folder, { recursive: true });
    await page.screenshot({ path: `${folder}/screen.png` }).catch(() => {});
    await context.tracing.stop({ path: `${folder}/trace.zip` }).catch(() => {});
    await writeFile(`${folder}/failure.json`, JSON.stringify({ engine, scenario: scenario.name, seeds, viewport: size, steps: voyage.log, problems, error: plain(String(error.stack || error)) }, null, 2));
    console.error(`✗ ${engine} ${name} · seed ${seeds[0]} · after ${voyage.log.at(-1) ?? 'opening'}\n  ${plain(String(error.message)).split('\n').slice(0, 4).join('\n  ')}\n  ${folder}`);
  } else console.log(`✓ ${engine} ${name} · seed ${seeds[0]} · ${((Date.now() - started) / 1000).toFixed(1)}s${process.env.VERBOSE ? `\n  ${voyage.log.join(' · ')}` : ''}`);
  await context.close();
  return !error;
}

if (!existsSync(`${dist}/index.html`)) { console.error(`Nothing to play in ${dist}. Run npm run build first.`); process.exit(1); }
await rm(failures, { recursive: true, force: true });
if (captures) await mkdir(captures, { recursive: true });
const asked = process.env.BROWSERS?.split(','), only = process.argv[2];
const chosen = scenarios.filter(s => !only || named(s).includes(only));
if (!chosen.length) { console.error(`No scenario matches ${only}.`); process.exit(1); }
const server = await serve();
let ran = 0, failed = 0;
try {
  for (const engine of asked ?? ['chromium', 'webkit']) {
    let browser;
    try { browser = await playwright[engine].launch(); } catch (e) {
      if (asked || !/Executable doesn't exist/.test(e.message)) throw e;
      console.log(`- ${engine} is not installed, skipped`); continue;
    }
    try {
      const queue = [...chosen];
      await Promise.all(Array.from({ length: Number(process.env.WORKERS) || 3 }, async () => {
        for (let next = queue.shift(); next; next = queue.shift()) { ran++; if (!await play(engine, browser, next, server.url)) failed++; }
      }));
    } finally { await browser.close(); }
  }
} finally { await server.close(); }
if (!ran) { console.error('No browser to play in. Run npx playwright install chromium.'); process.exit(1); }
console.log(`${ran - failed} of ${ran} voyages passed`);
process.exitCode = failed ? 1 : 0;
