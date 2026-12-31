import './style.css';
import { Company, portrait, type Mate } from '../explore/crew';
import { fleetIcon, levelIcon } from '../explore/icons';
import { H, W, type Bay, type Vessel } from '../explore/ships';
import { Camera, type Point, type Side } from './camera';
import { Duel, HOOK_RANGE, MIN_GAP } from './duel';
import { fleet, opponent } from './fleet';
import { art } from './icons';
import { gestures } from './input';
import { bounds, sides, Water } from './scene';

const el = (id: string) => document.getElementById(id)!;
const button = (id: string) => el(id) as HTMLButtonElement;
const canvas = el('sea') as HTMLCanvasElement;
const dialog = document.querySelector('dialog')!;
const footer = document.querySelector('footer')!;
const landscape = matchMedia('(orientation: landscape)');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const water = new Water(canvas);

const runs = new Map<Vessel, { duel: Duel; hands: Company[]; paused: boolean }>();
let duel: Duel, hands: Company[], camera: Camera;
let selected: Mate | null = null, following = false, aiming = false;
let quiet = motion.matches, labels = true, paused = false;
let dirty = true, last = 0, drawn = 0, message = '', expires = 0;
let deckSide: Side | undefined;
let targets: HTMLButtonElement[][];
const cancel = gestures(canvas, () => camera, pick, detach, () => quiet);
const put = (node: Element, text: string) => {
  if (node.textContent !== text) node.textContent = text;
};
const toggle = (node: Element, value: boolean) => {
  if (node.getAttribute('aria-pressed') !== String(value)) node.setAttribute('aria-pressed', String(value));
};
const info = (text = '', ms = 2200) => {
  message = text; expires = performance.now() + ms; dirty = true;
};
function caption(id: string, icon: string, text: string) {
  const b = button(id);
  if (b.textContent !== text) b.innerHTML = icon + '<span>' + text + '</span>';
}

el('mark').innerHTML = art.turn;
el('anchor').innerHTML = art.anchor;
el('flag').innerHTML = art.flag;
el('wide').innerHTML = art.sea + 'Sea';
el('help').innerHTML = art.help;
el('crew').innerHTML = art.crew + 'Crew';

function start(ship: Vessel, restart = false) {
  cancel();
  if (duel && !restart && ship === duel.ships[0]) return;
  if (duel) runs.get(duel.ships[0])!.paused = paused;
  const pair: [Vessel, Vessel] = [ship, opponent(ship)];
  if (restart || !runs.has(ship)) runs.set(ship, { duel: new Duel(pair), hands: pair.map(v => new Company(v)), paused: false });
  ({ duel, hands, paused } = runs.get(ship)!);
  camera = new Camera(duel.ships, duel.gap);
  selected = null;
  following = aiming = false;
  deckSide = undefined;
  last = 0;
  const url = new URL(location.href);
  url.searchParams.set('ship', ship.id);
  history.replaceState(null, '', url);
  document.title = ship.name + ' vs Black Fin · Skeleton Crew';
  put(el('name'), ship.name);
  el('home').removeAttribute('aria-label');
  el('fleet').innerHTML = fleetIcon(fleet.indexOf(ship) + 1) + '<span>' + ship.type + '</span>' + art.drop;
  el('fleet').setAttribute('aria-label', ship.type + ' · Change ship');
  canvas.setAttribute('aria-label', ship.name + ' and Black Fin');
  el('targets').replaceChildren();
  targets = duel.ships.map((v, side) => v.rooms.map(b => {
    const node = document.createElement('button');
    node.dataset.side = String(side); node.dataset.bay = String(b.id);
    node.hidden = true;
    el('targets').append(node);
    return node;
  }));
  info(paused ? 'Paused' : duel.active ? 'Battle resumed' : 'Tap a ship to explore · Fire or Hook to fight', 3400);
  resize();
}

function resize() {
  cancel();
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!(w && h && landscape.matches)) return;
  camera.resize(w, h);
  water.resize(w, h);
  dirty = true; last = 0;
}
function status(m: Mate) {
  return (m.moving ? '→ ' : '') + duel.ships[0].rooms[m.destination].name;
}
function detach() { following = false; dirty = true; message = ''; }
function goto(side?: Side, row = 1) {
  cancel(); detach();
  if (side === undefined) camera.sea(!quiet);
  else camera.focus(side, row, !quiet);
}
function select(m: Mate | null) {
  cancel(); detach();
  selected = m;
  aiming = false;
  if (m) {
    following = true;
    portrait(el('locate').querySelector('canvas')!.getContext('2d')!, m);
    camera.near(0, { x: m.x, y: m.y - 80 }, !quiet);
    info('Tap a destination · Tap ' + m.name + ' to follow');
  }
}
function choose(side: Side, bay: Bay) {
  detach();
  if (!camera.canOrder) return goto(side, bay.row);
  if (aiming && side === 1) {
    duel.target = bay.id;
    aiming = false;
    info('Target set · ' + bay.name + ' · Tap Fire');
  } else if (selected && side === 0) {
    hands[0].send(selected.id, bay.id);
    info(selected.name + ' → ' + bay.name);
  } else camera.room(side, bay, !quiet);
}
function pick(p: Point) {
  if (duel.result || camera.moving) return;
  for (const side of sides) {
    const ship = duel.ships[side], local = camera.local(side, p);
    const col = Math.floor(local.x / W), row = Math.floor(local.y / H) + 1;
    if (local.x < -235 || local.x > ship.cols * W + 235 ||
      local.y < -ship.rise || local.y > ship.decks * H + 120) continue;
    if (!camera.canOrder) return goto(side, Math.min(ship.decks, Math.max(0, row)));
    if (side === 0 && !selected && !aiming) {
      const distance = (m: Mate) => Math.hypot((local.x - m.x) / Math.max(51, 22 / camera.scale),
        (local.y - m.y + 75) / Math.max(80, 22 / camera.scale));
      const mate = hands[0].members.reduce((a,b) => distance(a) < distance(b) ? a : b);
      if (distance(mate) <= 1) return select(mate);
    }
    if (row >= 0 && row <= ship.decks && col >= 0 && col < ship.cols)
      return choose(side, ship.rooms[row * ship.cols + col]);
    if (row < 0) return goto(side, 0);
  }
}

function modal(title: string, body: string) {
  cancel();
  dialog.innerHTML = '<header><h2 id="heading">' + title +
    '</h2><button id="done">Done</button></header>' + body;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
function shipsMenu() {
  modal('Choose your ship', '<div id="choices">' + fleet.map((v,i) =>
    '<button data-ship="' + v.id + '" aria-pressed="' + (v === duel.ships[0]) + '">' +
    fleetIcon(i + 1) + '<strong>' + v.type + '</strong>' + v.name + '<small>' +
    (v.decks + 1) + ' decks · ' + v.crew + ' crew<br>' + v.cols + ' across</small></button>').join('') +
    '</div><p>Each fight waits while you try another ship. Reloading clears the fleet.</p>');
}
function roster() {
  modal(duel.ships[0].name + ' · Crew', '<div id="roster">' + hands[0].members.map(m =>
    '<button data-mate="' + m.id + '" aria-pressed="' + (m === selected) +
    '"><canvas width="84" height="84"></canvas><span><strong>' + m.name + '</strong><small>' +
    status(m) + '</small></span></button>').join('') + '</div>');
  dialog.querySelectorAll('canvas').forEach((c,i) => portrait(c.getContext('2d')!, hands[0].members[i]));
}
function helm() {
  const occupied = hands[0].staffed().has(0);
  const rope = duel.hooked || duel.line !== null;
  modal('Helm · ' + (occupied ? 'Staffed' : 'Unmanned'),
    '<p>' + (!occupied ? 'Use Crew to send someone to the wheel on the top deck.' :
      rope ? 'Pull away to cut the line. A boarding party still crossing will turn back.' :
      'Close in to hook the enemy. Pull away until the Black Fin is out of reach to escape.') +
    '</p><div id="orders">' + (['close','hold','open'] as const).map((mode,i) =>
      '<button data-mode="' + mode + '" aria-pressed="' + (duel.mode === mode) + '">' +
      [art.hook, art.anchor, art.helm][i] + ['Close in', 'Hold range', 'Pull away'][i] + '</button>').join('') +
    '</div><p>' + (duel.gap <= HOOK_RANGE ? 'Within harpoon range' : 'Outside harpoon range') + '</p>');
}
function guide() {
  modal('Captain’s guide',
    '<p><strong>Explore.</strong> Switch hulls at the top left. Tap either ship, pinch to zoom and drag to look around. Swipe between ships from Sea or a deck.</p>' +
    '<p><strong>Give orders.</strong> Choose Crew, a pirate, a deck and a destination. Tap their portrait to follow. The wheel, guns and harpoon need a pirate in position.</p>' +
    '<p><strong>Fight.</strong> Fire or Hook starts the duel. Aim at a gun to delay return fire or hit Cargo or Armoury for extra damage. Staff more guns to reload faster.</p>' +
    '<p><strong>Board or flee.</strong> Use Helm to close in. Hook and reel in the Black Fin, then Board to send raiders over. Pull away to cut the line and escape.</p>' +
    '<div id="settings"><button id="labels"></button><button id="motion"></button><button id="reset">Restart fight</button></div>');
  settings();
}
function settings() {
  put(el('labels'), labels ? 'Hide names' : 'Show names');
  put(el('motion'), quiet ? 'Full motion' : 'Less motion');
}

function updateTargets() {
  for (const side of sides) for (const b of duel.ships[side].rooms) {
    const node = targets[side][b.id];
    const box = bounds(camera, side, b);
    node.hidden = !camera.canOrder || !!duel.result || box.width < 44 || box.height < 44;
    if (node.hidden) continue;
    const action = side === 0 && selected ? 'Send ' + selected.name + ' to ' : side && aiming ? 'Target ' : 'Inspect ';
    node.setAttribute('aria-label', action + b.name + ', ' + duel.ships[side].name + ', section ' + (b.col + 1));
    const { left, top, width, height } = box;
    node.style.cssText = 'left:' + left + 'px;top:' + top + 'px;width:' + width + 'px;height:' + height + 'px';
  }
}

function controls() {
  for (const side of sides) {
    const b = button(side ? 'enemy' : 'home'), hp = duel.hp[side];
    toggle(b, !camera.whole && camera.side === side);
    const text = String(hp);
    const value = b.querySelector('.hp')!;
    if (value.textContent !== text || !b.getAttribute('aria-label')) {
      b.setAttribute('aria-label', (side ? 'Enemy' : 'Your ship') + ' · ' + duel.ships[side].name + ' · ' + text + '% hull');
      put(value, text);
      b.querySelector('i')!.style.width = text + '%';
    }
  }
  toggle(el('wide'), camera.whole);
  if (deckSide !== camera.side) {
    deckSide = camera.side;
    const ship = duel.ships[deckSide];
    el('decks').innerHTML = ship.rows.map((row,i) => '<button data-deck="' + i + '">' +
      levelIcon(i, ship.rows.length) + row + '</button>').join('');
  }
  for (const b of el('decks').children) {
    toggle(b, !camera.whole && Number((b as HTMLElement).dataset.deck) === camera.row);
  }
  el('zoom').hidden = !!duel.result;
  button('plus').disabled = camera.scale >= camera.max - .0001;
  button('minus').disabled = camera.whole;
  if (el('pause').getAttribute('aria-pressed') !== String(paused)) {
    toggle(el('pause'), paused);
    el('pause').innerHTML = paused ? art.play : art.pause;
    el('pause').setAttribute('aria-label', paused ? 'Resume' : 'Pause');
  }
  footer.classList.toggle('picked', !!selected);
  el('selection').hidden = !selected;
  el('actions').hidden = !!selected;
  if (selected) {
    put(el('chosen'), selected.name);
    put(el('duty'), status(selected));
    toggle(el('locate'), following);
  }
  caption('steer', art.helm, {close:'Closing', open:'Fleeing', hold:'Helm'}[duel.mode]);
  const busy = duel.hooked && duel.gap > MIN_GAP;
  caption('line', duel.hooked ? art.board : art.hook, duel.boarded ? 'Aboard' :
    duel.boardProgress !== null ? 'Raiding' : busy ? 'Reeling' : duel.hooked ? 'Board' : 'Hook');
  button('line').disabled = duel.line !== null || duel.boardProgress !== null || duel.boarded;
  caption('aim', art.locate, aiming ? 'Cancel' : 'Aim');
  toggle(el('aim'), aiming);
  caption('fire', art.fire, duel.cooldown > 0 ? Math.ceil(duel.cooldown) + 's' : 'Fire');
  button('fire').disabled = aiming || duel.cooldown > 0;
  el('result').hidden = !duel.result;
  if (duel.result) put(el('result').querySelector('h2')!, { won:'The Black Fin falls', lost:'Ship lost', escaped:'You slipped away' }[duel.result]);
  for (const b of document.querySelectorAll<HTMLButtonElement>('#pause,#crew,#decks button,#actions #steer,#actions #aim')) b.disabled = !!duel.result;
  if (duel.result) button('line').disabled = button('fire').disabled = true;
  const tip = duel.result ? '' : message || (aiming ? 'Tap an enemy room to target' :
    paused ? 'Paused' : duel.mode === 'open' ? 'Pulling away · Hold range to stay' :
    busy ? 'Reeling in the Black Fin' : duel.hooked && !duel.boarded && duel.boardProgress === null ?
    'Alongside · Board now' : '');
  el('notice').hidden = !tip;
  put(el('notice'), tip);
  if (dirty || following || (!camera.whole && (duel.mode !== 'hold' || busy))) updateTargets();
}

function ordnance(action: 'fire' | 'hook' | 'board') {
  const staffed = hands[0].staffed();
  const error = action === 'fire' ? duel.fire(duel.target, staffed) : duel[action](staffed);
  if (error) return info(error);
  if (action === 'board') {
    cancel();
    detach();
    camera.crossing(!quiet);
  } else goto();
  if (paused) info('Paused · Resume to see the order');
}

document.addEventListener('click', e => {
  const b = (e.target as Element).closest('button');
  if (!b || b.disabled) return;
  const { ship, deck, mate, mode, side, bay } = b.dataset;
  dirty = true;
  if (ship) {
    dialog.close();
    start(fleet.find(v => v.id === ship)!);
  } else if (mate) {
    dialog.close();
    select(hands[0].members.find(m => m.id === mate)!);
  } else if (mode) {
    const error = duel.steer(mode as Duel['mode'], hands[0].staffed());
    dialog.close();
    if (error) info(error);
    else { goto(); info(mode === 'hold' ? 'Holding range' : mode === 'close' ? 'Closing in' : 'Pulling away'); }
  } else if (deck !== undefined) goto(camera.side, Number(deck));
  else if (side !== undefined && bay !== undefined) choose(Number(side) as Side, duel.ships[Number(side)].rooms[Number(bay)]);
  else switch (b.id) {
    case 'fleet': case 'swap': shipsMenu(); break;
    case 'crew': roster(); break;
    case 'done': dialog.close(); break;
    case 'home': goto(0, camera.whole ? 1 : camera.row); break;
    case 'wide': goto(); break;
    case 'enemy': goto(1, camera.whole ? 1 : camera.row); break;
    case 'steer': helm(); break;
    case 'fire': ordnance('fire'); break;
    case 'line': ordnance(duel.hooked ? 'board' : 'hook'); break;
    case 'aim':
      aiming = !aiming;
      if (aiming) goto(1, duel.ships[1].rooms[duel.target].row);
      else info('Target unchanged');
      break;
    case 'pause': paused = !paused; last = 0; info(); break;
    case 'help': guide(); break;
    case 'locate': select(selected); break;
    case 'clear': select(null); break;
    case 'plus': case 'minus': cancel(); detach(); camera.step(b.id === 'plus' ? 1 : -1, !quiet); break;
    case 'labels': labels = !labels; settings(); break;
    case 'motion': quiet = !quiet; settings(); break;
    case 'reset':
      modal('Restart this fight?', '<p>Orders and damage on this ship will reset.</p><button class="primary" id="confirm">Restart fight</button>');
      break;
    case 'confirm': case 'again': dialog.close(); start(duel.ships[0], true); break;
  }
});
document.addEventListener('keydown', e => {
  if (!landscape.matches || dialog.open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape') {
    if (selected) select(null);
    else if (aiming) button('aim').click();
    else goto();
  } else if (e.key === 'Home') goto();
  else if (e.key === '+' || e.key === '=') button('plus').click();
  else if (e.key === '-') button('minus').click();
  else if (e.key === ' ' && e.target === canvas && !e.repeat) button('pause').click();
  else if (e.key.startsWith('Arrow') && e.target === canvas) {
    camera.pan((Number(e.key === 'ArrowLeft') - Number(e.key === 'ArrowRight')) * 88,
      (Number(e.key === 'ArrowUp') - Number(e.key === 'ArrowDown')) * 88);
    detach();
  } else return;
  e.preventDefault();
});

function frame(now: number) {
  requestAnimationFrame(frame);
  if (!landscape.matches || document.hidden || dialog.open) { last = 0; return; }
  const running = !paused && !duel.result;
  const dt = last ? Math.min(.1, (now - last) / 1000) : 0;
  last = now;
  if (running) {
    for (const party of hands) party.tick(dt);
    duel.tick(dt, hands[0].staffed());
    if (duel.result) { select(null); goto(); }
    camera.setGap(duel.gap);
  }
  if (camera.moving) {
    camera.tick(now);
    dirty = true;
  } else if (following && selected && running) {
    camera.near(0, { x: selected.x, y: selected.y - 80 }, false);
  }
  if (message && now >= expires) { message = ''; dirty = true; }
  if (!dirty && (!running || now - drawn < 1000 / 32)) return;
  water.draw(camera, duel, hands, selected, aiming, labels, quiet);
  controls();
  drawn = now;
  dirty = false;
}
dialog.addEventListener('close', () => { last = 0; dirty = true; });
document.addEventListener('visibilitychange', () => { cancel(); last = 0; });
landscape.addEventListener('change', resize);
motion.addEventListener('change', () => { quiet = motion.matches; dirty = true; });
const requested = new URL(location.href).searchParams.get('ship');
start(fleet.find(v => v.id === requested) ?? fleet[2]);
new ResizeObserver(resize).observe(el('field'));
requestAnimationFrame(frame);
