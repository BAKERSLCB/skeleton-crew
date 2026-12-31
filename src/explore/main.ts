import './style.css';
import { Lens, type Point } from './camera';
import { Company, portrait, type Mate } from './crew';
import { fleetIcon, levelIcon, symbols } from './icons';
import { gestures } from './input';
import { Scene } from './scene';
import { H, W, ships, type Bay, type Vessel } from './ships';

const el = (id: string) => document.getElementById(id)!;
const button = (id: string) => el(id) as HTMLButtonElement;
const put = (id: string, value: string) => {
  if (el(id).textContent !== value) el(id).textContent = value;
};
const toggle = (b: Element, on: boolean) => {
  if (b.getAttribute('aria-pressed') !== String(on)) b.setAttribute('aria-pressed', String(on));
};
const canvas = el('sea') as HTMLCanvasElement;
const dialog = document.querySelector('dialog')!;
const scene = new Scene(canvas);
const media = matchMedia('(prefers-reduced-motion: reduce)');
let quiet = media.matches, paused = false, labels = true;
let selected: Mate | null = null;
let follow = false, last = 0, dirty = true;
let camera: Lens;
let ship: Vessel;
const fleet = new Map(ships.map(v => [v.id, { party: new Company(v), time: 0 }]));
let active: { party: Company; time: number };
const fromURL = () => ships.find(s => s.id === new URLSearchParams(location.search).get('ship')) ?? ships[1];

el('insignia').innerHTML = symbols.anchor;
el('help').innerHTML = symbols.help;
el('ships').innerHTML = ships.map((s, i) =>
  `<button data-ship="${s.id}">${fleetIcon(i + 1)}${s.type}</button>`).join('');
const cancel = gestures(canvas, () => camera, pick, disengage);
function disengage() { follow = false; dirty = true; }
function change(v: Vessel) {
  cancel();
  selected = null;
  follow = false;
  ship = v;
  active = fleet.get(v.id)!;
  camera = new Lens(v);
  document.title = v.name + ' · Skeleton Crew';
  document.querySelector('h1')!.textContent = v.name;
  put('specs', `${v.decks + 1} decks · ${v.crew} crew`);
  canvas.setAttribute('aria-label', `${v.name}, ${v.type}. Tap a room to explore.`);
  for (const b of el('ships').querySelectorAll('button')) toggle(b, b.dataset.ship === v.id);
  el('decks').innerHTML = `<button id="fit" aria-label="Whole ship">${symbols.fit}Ship</button>` +
    v.rows.map((name, row) => `<button data-deck="${row}">${levelIcon(row, v.decks + 1)}${name}</button>`).join('');
  el('crew').innerHTML = symbols.crew + 'Crew';
  el('crew').setAttribute('aria-label', 'Crew, ' + ship.crew + ' pirates');
  el('targets').innerHTML = v.rooms.map(b => `<button data-bay="${b.id}" hidden></button>`).join('');
  resize();
  last = 0;
}
function resize() {
  cancel();
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  camera.resize(w, h);
  scene.resize(w, h);
  dirty = true;
  paint();
}
function status(m: Mate) {
  return (m.moving ? '→ ' : '') + ship.rooms[m.destination].name;
}
function paint() {
  scene.paint(camera, active.party, active.time, selected, quiet, labels);
  const f = camera.target;
  const room = camera.roomAt(f);
  const row = Math.floor(f.y / H) + 1;
  toggle(el('fit'), camera.whole);
  for (const b of el('decks').querySelectorAll<HTMLButtonElement>('[data-deck]'))
    toggle(b, !camera.whole && Number(b.dataset.deck) === row);
  button('plus').disabled = f.scale >= camera.max - .0001;
  button('minus').disabled = camera.whole;
  el('selection').hidden = !selected;
  el('context').hidden = !!selected;
  if (selected) {
    put('chosen', selected.name);
    put('duty', status(selected));
    el('locate').setAttribute('aria-label', 'Follow ' + selected.name + ' · ' + status(selected));
    toggle(el('locate'), follow);
  } else {
    const close = room && f.scale > camera.deckScale * 1.06;
    put('caption', camera.whole ? 'Whole ship' : close ? room.name : ship.rows[row] ?? 'Sails');
    put('hint', camera.whole || !camera.canOrder ? 'Tap a room to zoom' :
      close ? 'Tap a pirate to select' : 'Tap a room or pirate');
  }
  const pausedButton = el('pause');
  if (pausedButton.getAttribute('aria-pressed') !== String(paused)) {
    toggle(pausedButton, paused);
    pausedButton.innerHTML = paused ? symbols.play : symbols.pause;
    pausedButton.setAttribute('aria-label', paused ? 'Resume crew' : 'Pause crew');
  }
  if (dirty || camera.moving || follow) updateTargets();
  dirty = false;
}

// Pointer picking uses the exact moving world. The parallel keyboard and
// screen-reader controls expose the visible portion of each reachable bay.
function updateTargets() {
  const { scale } = camera.frame;
  for (const bay of ship.rooms) {
    const b = el('targets').children[bay.id] as HTMLButtonElement;
    const p = camera.screen({ x: bay.col * W, y: (bay.row - 1) * H });
    const x = Math.max(0, p.x), y = Math.max(0, p.y);
    const width = Math.min(camera.w, p.x + W * scale) - x;
    const height = Math.min(camera.h, p.y + H * scale) - y;
    b.hidden = width < 44 || height < 44 || camera.moving;
    if (b.hidden) continue;
    const verb = selected && camera.canOrder ? 'Send ' + selected.name + ' to ' : 'Inspect ';
    b.setAttribute('aria-label', verb + bay.name + ', ' + ship.rows[bay.row] + ', section ' + (bay.col + 1));
    b.style.cssText = `left:${x}px;top:${y}px;width:${width}px;height:${height}px`;
  }
}
function locate(m: Mate) {
  cancel();
  selected = m;
  follow = true;
  const c = el('locate').querySelector('canvas')!.getContext('2d')!;
  c.canvas.style.color = m.color;
  portrait(c, m);
  camera.go({ x: m.x, y: m.y - 80, scale: Math.max(camera.deckScale, Math.min(camera.close, camera.w / 720)) }, !quiet);
  dirty = true;
}
function visit(bay: Bay) {
  disengage();
  if (selected && camera.canOrder) {
    active.party.send(selected.id, bay.id);
  } else {
    camera.focus(bay, !quiet);
  }
}
function pick(screen: Point) {
  const world = camera.world(screen);
  const bay = camera.roomAt(world);
  if (!bay) {
    if (camera.whole && world.y < -H && world.x > -80 && world.x < camera.span + 80)
      camera.deck(0, !quiet);
    else if (selected) clearSelection();
    return;
  }
  if (!selected && camera.canOrder) {
    const hit = active.party.members.map(m => {
      const p = camera.screen({ x: m.x, y: m.y - 73 });
      const dx = (p.x - screen.x) / Math.max(22, 46 * camera.frame.scale);
      const dy = (p.y - screen.y) / Math.max(22, 78 * camera.frame.scale);
      return { m, distance: Math.hypot(dx, dy) };
    }).sort((a,b) => a.distance - b.distance)[0];
    if (hit?.distance <= 1.1) { locate(hit.m); return; }
  }
  visit(bay);
}
function clearSelection() {
  selected = null;
  disengage();
}
function jump(row: number) {
  cancel();
  disengage();
  camera.deck(row, !quiet);
}
function overview() {
  cancel();
  disengage();
  camera.go(camera.home, !quiet);
}
function zoom(direction: 1 | -1) {
  cancel();
  disengage();
  camera.step(direction, !quiet);
}
function pause() { paused = !paused; last = 0; dirty = true; }
function modal(title: string, html: string) {
  cancel();
  dialog.innerHTML = `<header><h2 id="heading">${title}</h2><button id="done">Done</button></header>` + html;
  dialog.showModal();
  dialog.scrollTop = 0;
}
function crew() {
  modal(ship.name + ' · Crew', '<div id="roster">' + active.party.members.map(m =>
    `<button data-mate="${m.id}" aria-pressed="${m === selected}" style="color:${m.color}"><canvas width="84" height="84"></canvas><span><strong>${m.name}</strong><small>${status(m)}</small></span></button>`).join('') + '</div>');
  dialog.querySelectorAll('canvas').forEach((c,i) => portrait(c.getContext('2d')!, active.party.members[i]));
}
function guide() {
  modal('Explore the fleet', `<article id="guide">
    <p><strong>Look around.</strong> Tap a ship to switch. Tap a room to zoom in, pinch or use + and −, then drag to look around. Ship fits the full rig and hull.</p>
    <p><strong>Give an order.</strong> Select someone from Crew, choose a deck, then tap a room. Tap their name to follow or × to let go. Pause to plan a route.</p>
    <p><strong>Watch the crew.</strong> Some hands walk rounds until you assign them. Orders stay on each ship until you reload. The battle and voyage saves are separate.</p>
    <nav><button id="labels"></button><button id="motion"></button><a href="./views.html?deck=1">Play battle</a></nav>
  </article>`);
  settings();
}
function settings() {
  put('labels', labels ? 'Hide room names' : 'Show room names');
  put('motion', quiet ? 'Full motion' : 'Less motion');
}
document.addEventListener('click', e => {
  const b = (e.target as Element).closest('button');
  if (!b || b.disabled) return;
  const { ship: id, deck, bay, mate } = b.dataset;
  if (id) {
    const v = ships.find(s => s.id === id)!;
    if (v === ship) overview();
    else {
      const url = new URL(location.href);
      url.searchParams.set('ship', id);
      history.replaceState(null, '', url);
      change(v);
    }
  } else if (deck !== undefined) jump(Number(deck));
  else if (bay !== undefined) visit(ship.rooms[Number(bay)]);
  else if (mate) {
    dialog.close();
    locate(active.party.members.find(m => m.id === mate)!);
  } else switch (b.id) {
    case 'pause': pause(); break;
    case 'crew': crew(); break;
    case 'help': guide(); break;
    case 'locate': if (selected) locate(selected); break;
    case 'fit': overview(); break;
    case 'clear': clearSelection(); break;
    case 'plus': zoom(1); break;
    case 'minus': zoom(-1); break;
    case 'done': dialog.close(); break;
    case 'motion': quiet = !quiet; settings(); break;
    case 'labels': labels = !labels; settings(); break;
  }
  dirty = true;
});
document.addEventListener('keydown', e => {
  if (dialog.open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape') selected ? clearSelection() : overview();
  else if (e.key === 'Home') overview();
  else if (e.key === '+' || e.key === '=') zoom(1);
  else if (e.key === '-') zoom(-1);
  else if (e.key === ' ' && e.target === canvas && !e.repeat) pause();
  else if (e.key.startsWith('Arrow') && e.target === canvas) {
    const x = Number(e.key === 'ArrowLeft') - Number(e.key === 'ArrowRight');
    const y = Number(e.key === 'ArrowUp') - Number(e.key === 'ArrowDown');
    camera.pan(x * 72, y * 72);
    disengage();
  } else return;
  e.preventDefault();
});
function frame(now: number) {
  const running = !paused && !dialog.open && !document.hidden;
  const elapsed = last ? Math.min((now - last) / 1000, .1) : 0;
  last = now;
  if (running) {
    active.party.tick(elapsed);
    active.time += elapsed;
  }
  if (camera.moving) {
    camera.tick(now);
    dirty = true;
  } else if (follow && selected && !dialog.open) {
    camera.go({ x: selected.x, y: selected.y - 80, scale: camera.frame.scale }, false);
  }
  if (running || dirty) paint();
  requestAnimationFrame(frame);
}
dialog.addEventListener('close', () => { last = 0; dirty = true; });
document.addEventListener('visibilitychange', () => { cancel(); last = 0; });
media.addEventListener('change', () => { quiet = media.matches; dirty = true; });
change(fromURL());
new ResizeObserver(resize).observe(el('scene'));
requestAnimationFrame(frame);
