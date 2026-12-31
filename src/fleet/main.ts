import './style.css';
import './raid.css';
import { createAudio } from '../audio';
import { BATTLE_KEY, restoreBattle, snapshotBattle } from '../battle-save';
import { BERTHS, createCruise, type Cruise } from './cruise';
import { CRUISE_BATTLE_KEY, resumeBattle, settle, toBattle } from './cruise-battle';
import { CRUISE_KEY, restoreCruise, snapshotCruise } from './cruise-save';
import { Port } from './port';
import { icons } from './port-markup';
import { occupants } from '../boarding';
import { captiveEvents, eventText, isHeld } from '../captives';
import { allocate, postOf, step, SYSTEMS, type Combat, type Pirate, type System } from '../combat';
import { CueReader } from '../cues';
import { operator } from '../duty';
import { fleetIcon, levelIcon } from '../explore/icons';
import { H, LADDER_X as hatch, W, level, type Vessel } from '../explore/ships';
import { CARGO, carrier, deliveredBy, heist, RAID_KEY } from '../cargo-raid';
import { createHeist, createFleetCombat, makeFleetShip, OPENING_GAP, rivalHull } from '../fleet-battle';
import { aimGun, gunTarget } from '../gunnery';
import { Camera, type Point, type Side } from '../horizon/camera';
import { fleet } from '../horizon/fleet';
import { art } from '../horizon/icons';
import { gestures } from '../horizon/input';
import { bounds, sides } from '../horizon/scene';
import { disengageWarning, escapeText, HELM_ORDERS, helmStatus, inBoardingRange, setHelm, type HelmOrder } from '../helm';
import { hasSystem, kindAt, planOf, spaceName, type HullId } from '../plans';
import { LOADS, setAmmo } from '../ammo';
import { fireHarpoon, harpoonLines, harpoonStatus, releaseHarpoon, type HarpoonStatus } from '../harpoon';
import { oarReport } from '../oars';
import { boardingProblem } from '../parties';
import { sailTarget, sailTargets } from '../sails';
import { systemReadout } from '../readouts';
import { rivalIntent, rivalNews, type Opening } from '../rival';
import { playerThreats, type Threat } from '../threats';
import { live, warnings } from './alerts';
import { Keep } from './keep';
import { crewMarkup, duty, everyone, found, safe, type Search } from './crew-list';
import { Shows } from './effects';
import { applyOrder, previewOrder, type Order } from './orders';
import { labelOf, toggle as pickMany } from './roster';
import { crewAt } from './touch';
import { abroad, landing, mission, rangeText, reach, type OrderLine } from './mission';
import { chestIcon } from './raid-art';
import { ashoreRaiders, candidates, chestHere, chestWaiting, holdName, musterMarkup, raidReport, raidResult, suggestParty, type Report } from './raid-view';
import { gunWatch, stationWatch } from './watch';
import { shipmates } from './journal';
import { between, Cast, type Pose } from './people';
import { lookOf, portrait } from './figures';
import { Sea, SHIP, SINKING } from './scene';
import { soundFor } from '../sound';
import { aftermath, choose as answer, demandsMarkup, standingMarkup, warning, type Choice } from './demands';
import { defiance } from '../revolt';
import { ashore, cutLabel, cutWarning, names, orderCut } from './words';

const el = (id: string) => document.getElementById(id)!;
const button = (id: string) => el(id) as HTMLButtonElement;
const canvas = el('sea') as HTMLCanvasElement, dialog = document.querySelector('dialog')!, footer = document.querySelector('footer')!;
const landscape = matchMedia('(orientation: landscape)'), motion = matchMedia('(prefers-reduced-motion: reduce)');
const sea = new Sea(canvas), audio = createAudio({ storage: () => localStorage });
const TICK = .1;
const SYSTEM_NAME: Record<System, string> = { cannons: 'Guns', ward: 'Ward', sails: 'Sails', pumps: 'Pumps' };
type Mode = 'inspect' | 'aim' | 'board' | 'helm';
const HELM: Record<HelmOrder, [icon: string, text: string]> = { close: [art.near, 'Close in'], maintain: [art.hold, 'Hold range'], evade: [art.dodge, 'Evade'], disengage: [art.away, 'Pull away'] };
const TREND = { opening: 'Opening', closing: 'Closing', holding: 'Holding' } as const;

let c: Combat, vessels: [Vessel, Vessel], camera: Camera, cast: Cast, shows: Shows, heard: CueReader, battle = 0;
let before: Pose[] = [], lag = 0, wasGap = 0;
let picked: string[] = [], several = false, following = false, mode: Mode = 'inspect', gun: number | null = null;
let quiet = motion.matches, turns = 0, labels = true, dirty = true, last = 0, drawn = 0, message = '', expires = 0, deckSide: Side | undefined;
let targets: HTMLButtonElement[][], ended = -1e9, spoken = '', pressed: Element | null = null, search: Search = everyone(), asked = '', advised = '', news = '';
let displayed: Pose[] = [], touched: Pose[] = [];
let preview: HTMLButtonElement | undefined;
const cancel = gestures(canvas, () => camera, pick, detach, () => quiet || targeting(), p => {
  if (p) touched = displayed;
  preview?.classList.remove('preview');
  preview = undefined;
  if (p && targeting() && camera.canOrder) {
    const space = enemyRoom(p);
    if (space !== null) {
      preview = targets[1][space];
      preview.classList.add('preview');
    }
  }
});
const put = (node: Element, text: string) => { if (node.textContent !== text) node.textContent = text; };
const toggle = (node: Element, value: boolean) => { if (node.getAttribute('aria-pressed') !== String(value)) node.setAttribute('aria-pressed', String(value)); };
/** A new notice, or none, also takes back any question the last one asked. */
const info = (text = '', ms = 2600) => { message = text; expires = performance.now() + ms; dirty = true; asked = ''; };
/** Asks for a second tap. The question is over when its notice is. */
const ask = (key: string, text: string, ms: number) => { info(text, ms); asked = key; };
function caption(id: string, icon: string, text: string, detail = '') {
  const b = button(id);
  if (b.textContent !== text + detail) b.innerHTML = icon + '<span>' + text + (detail ? '<small>' + safe(detail) + '</small>' : '') + '</span>';
}

const mates = (ids = picked) => ids.map(id => c.player.crew.find(p => p.id === id)!).filter(Boolean);
/** Those who can take an order now. Somebody freed takes none. */
const able = () => mates().filter(p => p.health > 0 && p.transit?.phase !== 'crossing' && p.captivity?.state !== 'freed');
/** Everyone chosen is held aboard, so what they can be told is where to go, or that they are free (#78). */
const captive = () => picked.length > 0 && mates().every(isHeld);
/** Everything those held have said in this battle, in order. */
const spokenUp = () => captiveEvents(c.player.crew).flatMap(e => eventText(e) ?? []);

el('mark').innerHTML = art.turn; el('anchor').innerHTML = art.anchor; el('flag').innerHTML = art.flag;
// Wide screens swap the sea icon in place. Short headers have room for a smaller chest beside the name.
el('wide').innerHTML = art.sea + chestIcon + '<span>' + chestIcon + 'Sea<small id="range"></small></span>';
el('help').innerHTML = art.help; el('crew').innerHTML = art.crew + 'Crew';

function begin(next: Combat, note: string) {
  cancel();
  c = next; battle++; untouched = false;
  vessels = [planOf(c.player).vessel!, { ...planOf(c.enemy).vessel!, name: 'Black Fin', enemy: true }];
  camera = new Camera(vessels, c.helm!.gap, 44, 50); cast = new Cast({ player: vessels[0], enemy: vessels[1] });
  shows = new Shows(); shows.resume(c); heard = new CueReader();
  told = false; heardOut = spokenUp().length; before = cast.update(c, 0); lag = 0; wasGap = c.helm!.gap;
  turns = c.rival!.turns;
  picked = []; faced = ''; following = several = false; mode = 'inspect'; gun = null; deckSide = undefined; last = 0;
  const ship = vessels[0];
  document.title = ship.name + (heist(c) ? ' · The Heist' : ' vs Black Fin') + ' · Skeleton Crew';
  if (port.open) port.hide();
  put(el('name'), ship.name);
  el('fleet').innerHTML = fleetIcon(fleet.findIndex(v => v.id === ship.id) + 1) + '<span>' + ship.type + '</span>' + art.drop;
  el('fleet').setAttribute('aria-label', ship.type + ' · Change ship');
  canvas.setAttribute('aria-label', ship.name + ' and Black Fin');
  el('alerts').replaceChildren(); el('targets').replaceChildren();
  targets = vessels.map((v, side) => v.rooms.map(b => {
    const node = document.createElement('button');
    node.dataset.side = String(side); node.dataset.bay = String(b.id); node.hidden = true;
    el('targets').append(node);
    return node;
  }));
  info(note, 4200);
  resize();
}
/** Who the next single fight is against, and how she opens (#80). Left empty, it is the usual pairing and her own choice. */
let foe: HullId | null = null, opening: Opening | null = null;
/** Each mode has its own save. Switching between them is never a restart. */
type Game = 'cruise' | 'fight' | 'raid';
let cruise: Cruise | null = null, touring = false;
let offered: Game = document.body.dataset.mission === 'raid' ? 'raid' : 'cruise';
const playing = (): Game => touring ? 'cruise' : c && heist(c) ? 'raid' : 'fight';
const raid = new Keep(RAID_KEY);
const slot = (game: Game) => game === 'cruise' ? leg : game === 'raid' ? raid : fight;
const MODE_KEY = 'skeleton-crew.fleet-mode', fight = new Keep(BATTLE_KEY), tour = new Keep(CRUISE_KEY), leg = new Keep(CRUISE_BATTLE_KEY);
const port = new Port({
  modal, close: () => dialog.close(),
  save: next => {
    if (tour.write(snapshotCruise(next))) return true;
    if (dialog.open) dialog.close();
    // With nothing there to go back to, this tab's voyage is the only one.
    if (!reload()) { tour.claim(); return tour.write(snapshotCruise(next)); }
    if (port.open) tell(MOVED, false); else info(MOVED, 6000);
    return false;
  },
  sail: openLeg, say: tell,
});
const MOVED = 'This voyage has moved on in another tab.';
/** The fight this voyage waits for, from its opening. */
function openLeg() { leg.claim(); leg.write(null); begin(toBattle(cruise!)!, 'Paused · Look around, give orders, then press play'); store.save(); }
function tell(text: string, ok: boolean) { put(el('port-said'), text); el('port-said').hidden = !text; el('port-said').classList.toggle('bad', !ok); audio.play(ok ? 'coins' : 'tap'); clearTimeout(said); said = window.setTimeout(() => { el('port-said').hidden = true; }, 3200);
}
/** `untouched`: the ship behind the first menu, which nobody chose. She is not a battle to come back to until she sails. */
let said = 0, told = false, untouched = false, heardOut = 0;
const store = {
  save() {
    if (!c || port.open || untouched && !c.elapsed || slot(playing()).write(snapshotBattle(c)) || told) return;
    told = true; info('This battle has moved on in another tab. This tab no longer saves.', 6000);
  },
  mode(game: Game) { touring = game === 'cruise'; try { localStorage.setItem(MODE_KEY, game); } catch { /* As in Keep. */ } },
};
/** Fighting it again takes the ship and the opening from the battle itself: the menu may have been set for another since. */
function startRaid(hull: HullId) {
  store.mode('raid'); raid.claim();
  begin(createHeist(hull), 'Paused · Pick a crew, then press play'); store.save();
}
const again = () => heist(c) ? startRaid(c.player.hullClass!) : start(c.player.hullClass!, { enemy: c.enemy.hullClass, opening: c.rival?.opening });
function start(hull: HullId, against: { enemy?: HullId; opening?: Opening } = { enemy: foe ?? undefined, opening: opening ?? undefined }) { store.mode('fight'); fight.claim(); begin(createFleetCombat(makeFleetShip(hull), { chain: true, ...against, gap: OPENING_GAP }), 'Paused · Look around, give orders, then press play'); store.save(); }
function voyage(hull: HullId) {
  store.mode('cruise'); tour.claim(); leg.claim(); leg.write(null);
  cruise = createCruise(crypto.getRandomValues(new Uint32Array(1))[0], hull);
  tour.write(snapshotCruise(cruise)); harbour();
}
function harbour() {
  cancel(); audio.setLoop('fire', false);
  // Something always lies behind the harbour, so the page has a sea and a ship from the start.
  if (c) c.paused = true; else begin(createFleetCombat(makeFleetShip(cruise!.hull)), '');
  port.show(cruise!); document.title = `${el('port-name').textContent} · Skeleton Crew`;
}
/** Goes back to the voyage as it was last kept: in harbour, or in the middle of its fight. */
function reload(): boolean {
  const saved = restoreCruise(tour.read());
  if (saved.status !== 'ok') return false;
  cruise = saved.cruise; store.mode('cruise');
  if (cruise.phase !== 'sea') { harbour(); return true; }
  const next = resumeBattle(cruise, leg.read())!;
  begin(next, next.elapsed ? 'Your battle is where you left it · Press play' : 'Paused · Look around, give orders, then press play');
  leg.opened(snapshotBattle(c));
  // A result reached just before the page went away still counts.
  if (next.result) finished();
  return true;
}
/** A finished fight of a voyage is folded in at once, so closing the page on the result cannot lose it. */
function finished() {
  if (!touring || !cruise || cruise.phase !== 'sea') return store.save();
  if (settle(cruise, c).ok && tour.write(snapshotCruise(cruise))) leg.write(null);
}

function resize() {
  cancel();
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!(w && h && landscape.matches)) return;
  camera.resize(w, h); sea.resize(w, h);
  if (dialog.open) browseParty();
  dirty = true; last = 0;
}
function detach() { following = false; dirty = true; message = ''; asked = ''; }
const targeting = () => mode === 'aim' || mode === 'board';
function goto(side?: Side, row = 1) {
  cancel(); detach();
  if (side === undefined) camera.sea(!quiet && !targeting());
  else camera.focus(side, row, !quiet && !targeting());
}
function showTargets() {
  cancel(); detach();
  camera.showRooms(1);
}
const sideOf = (p: Pirate): Side => p.shipId === 'player' ? 0 : 1;

/** How the followed pirate was last seen, so the camera eases once when they step off or land. */
let trailed = '', faced = '';
const footing = (p: Pose) => p.action === 'cross' ? 'cross' : p.ship;
function follow() {
  const p = mates()[0], pose = p && cast.poses.find(q => q.id === p.id);
  if (!pose) return;
  following = true; trailed = footing(pose);
  if (pose.action === 'cross') camera.crossing(!quiet);
  else camera.near(sideOf(p), { x: pose.x, y: pose.y - 80 }, !quiet);
}
/** Brings someone into view without moving anything that is already in reach. */
function show(p: Pirate) {
  const pose = cast.poses.find(q => q.id === p.id), side = sideOf(p);
  if (!pose) return;
  if (pose.action === 'cross') return camera.crossing(!quiet);
  const at = camera.screen(side, { x: pose.x, y: pose.y - 60 });
  if (camera.canOrder && at.x > 30 && at.x < camera.w - 30 && at.y > 40 && at.y < camera.h - 20) return;
  camera.around(side, { x: pose.x, y: pose.y - 80 }, !quiet);
}
function select(ids: string[], move = true) {
  cancel(); detach(); asked = '';
  picked = ids; mode = 'inspect';
  const chosen = mates(), [first] = chosen;
  if (!first) return;
  if (move) show(first);
  const no = chosen.map(p => p.health > 0 && defiance(c, p)), group = chosen.length > 1;
  if (no.every(Boolean)) return info(group ? `${names(chosen)} take no orders` : `${first.name} takes no orders: ${no[0]}`);
  if (able().length) return info(group ? `Tap a room to send ${names(able())}` : `Tap a room name to move ${first.name} · Tap a pirate to switch`);
  const who = `${names(chosen)} ${group ? 'are' : 'is'}`;
  if (chosen.every(p => p.health <= 0)) return info(`${who} down and cannot take orders`);
  if (chosen.some(p => p.captivity?.state === 'freed')) return info(`${who} free and waiting for the next harbour`);
  info(`${names(chosen)} cannot take orders while crossing`);
}
/** Losing the wheel or the whole ship's company is worth a second tap. Everything else is only reported. */
const GRAVE = /^Leaves nobody (at the helm|to work the ship)/;
/** Gives one order to everyone chosen and says who goes, who stays and why. */
function command(order: Order, summary: string, ids = picked): boolean {
  const plan = previewOrder(c, ids, order), grave = plan.warnings.find(w => GRAVE.test(w)), key = JSON.stringify([ids, order]);
  if (grave && asked !== key && plan.people.some(p => p.ok)) { ask(key, `${grave} · Tap again to send`, 6000); return false; }
  const told = applyOrder(c, ids, order), going = told.filter(p => p.ok), stay = told.filter(p => !p.ok);
  const head = !going.length ? '' : going.length === 1 && told.length === 1 ? going[0].note : `${going.length === told.length ? going.length > 2 ? `All ${going.length}` : going.map(p => p.name).join(' and ') : `${going.length} of ${told.length}`} ${summary}`;
  const waiting = order.kind === 'board' && boardingProblem(c, 'player');
  const rest = plan.warnings.filter(w => !GRAVE.test(w) && w !== waiting);
  // The party's destination stays on the chart. Keep the short notice for anyone left behind.
  const sent = (order.kind === 'board' || order.kind === 'retreat' && mission(c, mates(ids))) && going.length === told.length ? '' : head;
  info([sent, ...stay.slice(0, 2).map(p => p.note), ...(stay.length > 2 ? [`${stay.length - 2} more stay`] : []), ...(going.length ? rest.slice(0, 1) : [])].filter(Boolean).join('\n'), 2600 + 1500 * stay.length);
  if (going.length && (order.kind === 'board' || order.kind === 'move')) acknowledge(order.kind === 'board' || order.ship === 'enemy' ? 1 : 0, order.space, order.kind);
  return order.kind !== 'board' || !!going.length;
}
/** The wheel takes orders from the captain while someone is there. A risky one asks first. */
function helmOrder(o: HelmOrder) {
  const warning = o === 'disengage' ? disengageWarning(c) : null, key = 'helm' + o + warning?.away.map(p => p.id).join();
  if (warning && asked !== key) return ask(key, `${warning.text}\nTap again to pull away`, 7000);
  const told = setHelm(c, o);
  info(told.ok ? helmStatus(c, 'player')!.text : told.reason, 3600);
}
/** Lays the chosen gun, or all of them, on one of her rooms. */
function aimAt(space: number) {
  if (gun === null) { c.target = space; for (const g of c.player.guns!) g.aim = null; } else aimGun(c, gun, space);
  const sail = sailTargets(c, 'enemy').find(s => s.space === space); mode = 'inspect';
  acknowledge(1, space, 'aim');
  info(`${gun === null ? 'All guns' : spaceName(c.player, gun)} → ${spaceName(c.enemy, space)}${sail ? ` · Her sails: ${sail.text}${c.player.ammo === 'round' ? '\nChain shot tears them faster' : ''}` : ''}`, sail ? 4200 : 2600);
}
/** A local receipt even with the sound muted or the battle paused. */
function acknowledge(side: Side, space: number, action: 'aim' | 'board' | 'move') {
  const b = targets[side][space];
  audio.play('tap');
  if (b.hidden) return;
  const color = action === 'aim' ? '#ffbd58' : '#79e4cf';
  b.animate([
    { boxShadow: `inset 0 0 0 4px ${color}`, background: color + '55' },
    { boxShadow: `inset 0 0 0 ${quiet ? 4 : 12}px ${color}00`, background: color + '00' },
  ], { duration: quiet ? 0 : 580, easing: 'ease-out' });
}
/** The canvas over a column belongs to the nearest rigging that works it. */
const riggingBy = (col: number) => vessels[1].rooms.filter(b => b.kind === 'rigging').reduce((a, b) => Math.abs(b.col - col) < Math.abs(a.col - col) ? b : a).id;
/** What a harpoon button says under its name: the one thing it waits for, or what a tap would do. */
function ironText(s: HarpoonStatus): string {
  if (s.line) return `Let go · ${Math.ceil(s.line.left)}s left`;
  if (s.state === 'flying') return 'In the air';
  const [first] = s.problems;
  if (!first) return 'Ready · Fire';
  return first.kind === 'loading' ? s.ready === null ? 'Not loaded' : `Loading ${Math.max(1, Math.ceil(s.ready))}s` : { captured: 'Captured', broken: 'Broken', unmanned: 'Nobody there', busy: 'Crew busy', range: `Reaches ${s.range / 10} m` }[first.kind];
}
function harpoon(space: number | undefined) {
  const s = space === undefined ? null : harpoonStatus(c, 'player', space);
  if (!s) return;
  const told = s.action === 'release' ? releaseHarpoon(c, 'player', s.space) : fireHarpoon(c, 'player', s.space);
  info(told.ok ? s.action === 'release' ? 'Line let go' : 'Harpoon away' : told.reason, 3200);
}
function gunOptions(details = false) {
  return c.player.guns!.map(g => {
    const worker = details && operator(c, 'player', g.space);
    const hand = details ? `<small>${worker ? safe(labelOf(c, worker)) : 'No gunner'}</small>` : '';
    return `<button data-gun="${g.space}" aria-pressed="${gun === g.space}"><span>${spaceName(c.player, g.space)}${hand}<small>→ ${spaceName(c.enemy, gunTarget(c, g))}</small></span></button>`;
  }).join('');
}
function irons() {
  return (c.player.harpoons ?? []).map(h => `<button data-iron="${h.space}">${art.hook}<span>${spaceName(c.player, h.space)}<small></small></span></button>`).join('');
}
function updateIrons(host: Element) {
  for (const b of host.querySelectorAll<HTMLElement>('[data-iron]')) {
    const s = harpoonStatus(c, 'player', Number(b.dataset.iron))!;
    put(b.querySelector('small')!, ironText(s)); b.classList.toggle('ready', s.action === 'fire');
  }
}
function choose(side: Side, space: number) {
  const question = asked;
  detach(); asked = question;
  const bay = vessels[side].rooms[space], ship = c[SHIP[side]], name = spaceName(ship, space);
  if (!camera.canOrder) return goto(side, bay.row);
  if (mode === 'aim' && side === 1) return aimAt(space);
  const chosen = able();
  if (mode === 'board' && side === 1) {
    if (command({ kind: 'board', space }, `will board · ${name}`)) {
      mode = 'inspect';
      if (chestHere(c, space)) {
        camera.sea(!quiet);
        if (c.paused) info((message || 'Party ready') + ' · Press play', 4200);
        else if (!message) info('Party bound for ' + name);
      }
    }
    return;
  }
  if (chosen.length && mode === 'inspect' && (side === 0 || chosen.some(p => sideOf(p) === 1))) { command({ kind: 'move', space, ship: SHIP[side] }, `→ ${name}`); return; }
  camera.room(side, bay, !quiet);
  info(describe(side, space), 4200);
}
function describe(side: Side, space: number): string {
  const ship = c[SHIP[side]], r = ship.rooms[space], crew = occupants(c, SHIP[side], space).filter(p => p.health > 0);
  const state = [r.health < 99.5 && kindAt(ship, space) !== 'rigging' && `${Math.round(r.health)}% sound`, r.fire > .01 && 'on fire', r.breach > .01 && 'leaking', r.water > .15 && 'flooded', c.boarding.capture[SHIP[side]][space].captured && 'captured'].filter(Boolean);
  const sail = sailTargets(c, SHIP[side]).find(t => t.space === space), iron = harpoonStatus(c, SHIP[side], space), bank = oarReport(c, SHIP[side])?.banks.find(b => b.bay === space && b.fitted);
  if (sail) state.unshift(sail.text); else if (iron && side === 0) state.push(ironText(iron).toLowerCase()); else if (bank?.thrust) state.push(bank.pulling ? 'rowing' : 'oars resting');
  return [spaceName(ship, space), ...state, crew.length ? crew.map(p => p.name).join(', ') : 'nobody here'].join(' · ');
}
/** Only the outside edges get extra room. Inside the ship the drawn deck lines are exact. */
function enemyRoom(p: Point) {
  const ship = vessels[1], { x, y } = camera.local(1, p);
  const pad = 7 / camera.scale;
  if (x < -pad || x > ship.cols * W + pad || y < -H - pad || y > ship.decks * H + pad) return null;
  const col = Math.min(ship.cols - 1, Math.max(0, Math.floor(x / W)));
  const row = Math.min(ship.decks, Math.max(0, Math.floor(y / H) + 1));
  const space = row * ship.cols + col, box = bounds(camera, 1, ship.rooms[space]);
  return box.width >= 44 && box.height >= 44 ? space : null;
}
function pick(p: Point) {
  if (c.result || camera.moving || repeatsMenuTap) return;
  if (targeting()) {
    const space = enemyRoom(p), at = camera.local(1, p);
    if (space !== null && camera.canOrder) return choose(1, space);
    // Her canvas is the one thing big enough to aim at from Sea.
    if (mode === 'aim' && camera.whole && at.y < -H && at.y >= -vessels[1].rise && at.x >= 0 && at.x <= vessels[1].cols * W) return aimAt(riggingBy(Math.floor(at.x / W)));
    if (!camera.canOrder || camera.side !== 1) {
      showTargets();
      return info('Black Fin in view · Tap a room to confirm', 1600);
    }
    return info('Missed · Tap a marked room', 1900);
  }
  for (const side of sides) {
    const ship = vessels[side], local = camera.local(side, p), col = Math.floor(local.x / W), row = Math.floor(local.y / H) + 1;
    if (local.x < -235 || local.x > ship.cols * W + 235 || local.y < -ship.rise || local.y > ship.decks * H + 120) continue;
    if (!camera.canOrder) {
      // Keep the tapped end of a long deck in view. Looking from Sea never sends anybody.
      cancel(); detach();
      return camera.around(side, { x: local.x, y: (Math.min(ship.decks, Math.max(0, row)) - .5) * H }, !quiet);
    }
    // A party chosen in Crew keeps the whole room for its shared order.
    if ((mode === 'helm' || mode === 'inspect' && picked.length <= 1) && !sea.onMoveLabel(p)) {
      const ids = crewAt(touched, SHIP[side], local, camera.scale);
      if (ids.length > 1) return nearby(ids);
      if (ids.length) { audio.play('tap'); return select(ids, false); }
    }
    if (row >= 0 && row <= ship.decks && col >= 0 && col < ship.cols) return choose(side, row * ship.cols + col);
    if (row < 0) return goto(side, 0);
  }
}

/** A short choice only when the thumb covers more than one pirate. The battle waits for the answer. */
function nearby(ids: string[]) {
  const people = c.player.crew.filter(p => ids.includes(p.id));
  modal('Choose a pirate', '<div id="nearby">' + people.map(p =>
    `<button data-near="${safe(p.id)}" aria-pressed="${picked.includes(p.id)}"><canvas width="84" height="84"></canvas><span><strong>${safe(labelOf(c, p))}</strong><small>${safe(duty(c, p.id))}</small></span></button>`
  ).join('') + '</div>');
  dialog.querySelectorAll('canvas').forEach((node, i) => portrait(node.getContext('2d')!, lookOf(people[i], c.player.crew.indexOf(people[i]))));
}

/** A rebuilt control keeps the keyboard. If it is gone or disabled, its neighbour takes over. */
function refocus(host: Element, was: Element | null) {
  if (!(was instanceof HTMLElement) || was.isConnected && was.getClientRects().length) return;
  const { power, mate, gun: g, helm: o, socket, shot, foe: f, opening: p } = was.dataset;
  const same = was.id ? '#' + was.id : power ? `[data-power="${power}"][data-change="${was.dataset.change}"]` : mate ? `[data-mate="${CSS.escape(mate)}"]` : g ? `[data-gun="${g}"]` : o ? `[data-helm="${o}"]` : socket ? `[data-socket="${socket}"][data-item="${was.dataset.item}"]` : shot ? `[data-shot="${shot}"]` : f !== undefined ? `[data-foe="${f}"]` : p !== undefined ? `[data-opening="${p}"]` : '';
  const find = (q: string) => q ? [...host.querySelectorAll<HTMLElement>(q)].find(b => b.getClientRects().length && !(b as HTMLButtonElement).disabled) : undefined;
  (find(same) ?? (power ? find(`[data-power="${power}"]`) : undefined) ?? find('#guns button,#helm button,#locate,#actions button') ?? find('button') ?? canvas).focus({ preventScroll: true });
}
function modal(title: string, body: string) {
  cancel();
  const was = dialog.open ? document.activeElement : null;
  dialog.innerHTML = '<header><h2 id="heading">' + title + '</h2><button id="done">Done</button></header>' + body;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  if (was) refocus(dialog, was);
}
/** Whether this is the very game on the screen, with no other tab ahead of it. */
const shown = (game: Game) => !!c && playing() === game && (touring ? tour.current && (port.open || !c.result && leg.current) : !(untouched && !c.elapsed) && !c.result && slot(game).current);
/** Only take over a stand-alone battle from its own slot. */
function savedFight(game: 'raid' | 'fight', raw: string | null) {
  const saved = restoreBattle(raw);
  if (saved.status !== 'ok' || saved.combat.result || saved.combat.battleId || heist(saved.combat) !== (game === 'raid')) return null;
  return saved.combat;
}
function going(game: Game): { hull: HullId; leg: number } | null {
  if (game === 'cruise') {
    // A voyage on this page counts even where nothing can be saved.
    const kept = touring && cruise && tour.current ? cruise : (saved => saved.status === 'ok' ? saved.cruise : null)(restoreCruise(tour.peek()));
    return kept && kept.phase !== 'over' ? kept : null;
  }
  const kept = shown(game) ? c : savedFight(game, slot(game).peek());
  return kept && !kept.result ? { hull: kept.player.hullClass!, leg: 0 } : null;
}
/** Carries on. What is on the screen already only needs the menu out of the way. */
function resume() {
  dialog.close();
  if (shown(offered)) return;
  if (offered !== 'cruise') resumeFight(offered); else if (touring && cruise && cruise.phase !== 'sea' && tour.current) harbour(); else reload();
}
const setOut = (hull: HullId) => { if (offered === 'cruise') voyage(hull); else if (offered === 'raid') startRaid(hull); else start(hull); };
/** One tap never ends a voyage or a fight that is still going. */
function askNew(hull: HullId) {
  const now = going(offered), name = (id: HullId) => fleet.find(v => v.id === id)!.name;
  if (!now) { dialog.close(); return setOut(hull); }
  if (offered === 'cruise') modal('Start a new voyage?', `<p>Your voyage aboard ${name(now.hull)} is at fight ${now.leg} of 6. A new one aboard ${name(hull)} ends it, with her crew and gold.</p><div id="tools"><button class="primary" id="stay">Keep this voyage</button><button data-ship="${hull}" data-sure="yes">New voyage</button></div>`);
  else if (offered === 'raid') modal('Start a new raid?', `<p>Your raid aboard ${name(now.hull)} is still going. A new raid replaces it.</p><div id="tools"><button class="primary" id="stay">Keep this raid</button><button data-ship="${hull}" data-sure="yes">New raid</button></div>`);
  else modal(`Start a new fight aboard ${name(hull)}?`, `<p>Your battle aboard ${name(now.hull)} is still going. A new fight ends it.</p><div id="tools"><button class="primary" id="stay">Keep fighting</button><button data-ship="${hull}" data-sure="yes">New fight</button></div>`);
}
/** `keep`: a choice inside it was made, so it stays where the finger is. */
function shipsMenu(keep = false) {
  const at = dialog.scrollTop;
  const now = going(offered)?.hull, ship = fleet.find(v => v.id === now);
  const tab = (id: Game, text: string) => `<button id="offer-${id}" aria-pressed="${offered === id}">${text}</button>`;
  const brief = offered === 'raid' ? `<div id="brief">${chestIcon}<span><strong>The Heist</strong> Steal the chest from Cargo. Bring it home before either ship sinks.</span></div>` : '';
  const description = offered === 'cruise' ? 'Start with four hands and hire more in each harbour. Damage, gold and crew carry on to the next fight.' : 'One fight with a full crew.';
  modal('Choose your ship', `<div id="tools" class="modes">${tab('cruise', 'Voyage · six fights')}${tab('fight', 'Single fight')}${tab('raid', chestIcon + 'Cargo raid')}${ship ? `<button id="resume" class="primary">Continue aboard ${ship.name}</button>` : ''}</div>` +
    brief + '<div id="choices">' + fleet.map((v, i) => `<button data-ship="${v.id}" aria-pressed="${v.id === now}">${fleetIcon(i + 1)}<strong>${v.type}</strong>${v.name}<small>${v.decks + 1} decks<span> · </span>${offered === 'cruise' ? `room for ${BERTHS[v.id as HullId]}` : `${v.crew} crew`}<span><br>${v.cols} across</span></small></button>`).join('') +
    `</div>${brief ? '' : `<p>${description}</p>`}${offered === 'fight' ? rivalMenu() : ''}${ship ? `<button id="anew" data-hull="${ship.id}">New ${offered === 'cruise' ? 'voyage' : offered} aboard ${ship.name}</button>` : ''}`);
  if (keep) dialog.scrollTop = at;
}
/** What a single fight can be set up with. In a voyage the seed decides both. */
function rivalMenu(): string {
  const row = (id: string, key: string, now: string | null, all: readonly (readonly [string, string])[]) => `<div id="${id}">${all.map(([value, text]) => `<button data-${key}="${value}" aria-pressed="${(now ?? '') === value}">${text}</button>`).join('')}</div>`;
  return '<h3>In a new fight the Black Fin sails</h3>' + row('foes', 'foe', foe, [['', 'Her usual ship'], ['brigantine', 'Brigantine'], ['frigate', 'Frigate']]) +
    '<h3>She opens by</h3>' + row('openings', 'opening', opening, [['', 'Her own choice'], ['guns', 'Standing off'], ['board', 'Closing to board']]);
}
function roster(keep = false) {
  const at = dialog.scrollTop, focus = document.activeElement?.id;
  modal(vessels[0].name + ' · Crew', standingMarkup(c) + crewMarkup(c, picked, several, search, touring ? cruise?.memory : undefined));
  const rows = found(c, search);
  dialog.querySelectorAll('canvas').forEach((node, i) => { const k = c.player.crew.findIndex(p => p.id === rows[i].id); portrait(node.getContext('2d')!, lookOf(c.player.crew[k], k)); });
  if (!keep) return;
  dialog.scrollTop = at;
  const again = focus && document.getElementById(focus);
  if (again) { again.focus(); if (again instanceof HTMLInputElement) again.setSelectionRange(again.value.length, again.value.length); }
}
/** Choosing pirates here changes no orders until the captain actually touches a room. */
function muster() {
  const people = candidates(c), chosen = suggestParty(c, people, picked);
  modal('Choose the raiding party', musterMarkup(c, people, chosen));
  dialog.querySelectorAll('canvas').forEach((node, i) => portrait(node.getContext('2d')!, lookOf(people[i], c.player.crew.indexOf(people[i]))));
  if (people.length) {
    checkParty(); browseParty();
    el('muster').onscroll = () => browseParty();
  }
}
/** Swipe, tab or page through a large crew. Page to the first portrait that didn't fit in full. */
function browseParty(direction = 0) {
  const list = dialog.querySelector<HTMLElement>('#muster');
  if (!list?.clientHeight) return;
  const more = list.scrollHeight > list.clientHeight + 1;
  el('pick-tip').hidden = more; el('browse').hidden = !more;
  if (!more) return;
  const frame = list.getBoundingClientRect(), rows = [...list.children].map(b => b.getBoundingClientRect());
  const first = rows.filter(r => r.top < frame.top - 1).length;
  const last = rows.filter(r => r.bottom <= frame.bottom + 1).length;
  if (direction) {
    if (direction < 0 && first) list.scrollTop += rows[first - 1].bottom - frame.bottom;
    if (direction > 0 && last < rows.length) list.scrollTop += rows[last].top - frame.top;
    return;
  }
  button('earlier').disabled = !first;
  button('later').disabled = last === rows.length;
  put(el('browse').querySelector('span')!, first < last ? `Crew ${first + 1}–${last} of ${rows.length}` : `${rows.length} crew`);
}
function checkParty() {
  const ids = [...dialog.querySelectorAll<HTMLElement>('[data-raider][aria-pressed="true"]')].map(b => b.dataset.raider!);
  button('raid-board').disabled = !ids.length;
  put(button('raid-board'), ids.length ? `Board with ${ids.length} ›` : 'Pick crew');
  return ids;
}
function partyAction(action?: string) {
  if (action === 'muster') return muster();
  if (action === 'recall') {
    const group = ashoreRaiders(c), by = carrier(c);
    if (c.raid?.chest.state !== 'carried' || !by || !group.includes(by)) return;
    // A captain can recall the thieves while aiming, steering or defending their own deck.
    const ids = group.map(p => p.id);
    if (mode === 'inspect' && mates().every(abroad)) select(ids, false);
    command({ kind: 'retreat' }, 'heading home', ids);
    if (targeting() && by.transit?.retreat && !message) info(labelOf(c, by) + ' is bringing the chest home');
    if (c.paused) store.save();
    return;
  }
  select(c.player.crew.filter(abroad).map(p => p.id), false); info();
}
/** What people who stand up to the captain want, and what can be said to it (#79). The clock waits while it is open. */
function demands() { const d = demandsMarkup(c); if (d) modal(d.title, d.body); else dialog.close(); }
function reply(b: HTMLButtonElement) {
  if (b.dataset.answer === 'wheel' && !b.dataset.sure) { b.dataset.sure = 'yes'; put(b, 'Tap again to give it'); return; }
  const told = answer(c, b.dataset.answer as Choice['id']);
  dialog.close(); heard.skip(c); heardOut = spokenUp().length; info(told.note, 5200);
  if (c.paused) store.save();
}
/** Above both ships, whichever is on the screen. */
function uneasy() {
  const w = warning(c), b = button('uneasy');
  b.hidden = !w;
  if (!w) return '';
  b.dataset.stand = w.who ?? 'all';
  put(b.querySelector('strong')!, w.title); put(b.querySelector('small')!, w.detail + (w.seconds === null ? '' : ` · ${Math.ceil(w.seconds)}s`));
  return w.spoken;
}
function powerMenu() {
  const free = 6 - SYSTEMS.reduce((n, s) => n + c.player.power[s], 0);
  modal(`Power · ${free} spare`, '<div id="powers">' + SYSTEMS.filter(s => hasSystem(c.player, s)).map(s => {
    const n = c.player.power[s], r = systemReadout(c, s);
    return `<div><span><strong>${SYSTEM_NAME[s]}</strong><small class="${r.cause ? 'bad' : ''}">${r.value} ${r.unit}${r.cause ? ' · ' + r.cause.word.toLowerCase() : ''}</small></span><b role="img" aria-label="${n} of 3">${[0, 1, 2].map(i => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</b>` +
      `<button data-power="${s}" data-change="-1" aria-label="Less ${SYSTEM_NAME[s]} power" ${n ? '' : 'disabled'}>−</button><button data-power="${s}" data-change="1" aria-label="More ${SYSTEM_NAME[s]} power" ${n < 3 && free ? '' : 'disabled'}>+</button></div>`;
  }).join('') + '</div><p>Six points run the ship. Take one away to use it somewhere else.</p>');
}
/** Go back to their post, or keep the space they stand in as the new one. */
function postMenu() {
  const chosen = mates(), home = chosen.filter(p => p.shipId === 'player' && !p.transit && p.health > 0), spots = [...new Set(home.map(p => p.destination))];
  const lines = chosen.map(p => `<li><strong>${p.name}</strong> ${spaceName(c.player, postOf(p))}</li>`).join('');
  modal('Posts', `<ul id="duties">${lines}</ul><div id="tools"><button id="recall" class="primary" ${home.length ? '' : 'disabled'}>Go to ${chosen.length > 1 ? 'their posts' : spaceName(c.player, postOf(chosen[0]))}</button>` +
    `<button id="keep" ${home.some(p => p.destination !== (postOf(p))) ? '' : 'disabled'}>${spots.length === 1 ? `Make ${spaceName(c.player, spots[0])} the post` : 'Keep where they are'}</button></div>` +
    '<p>A post is where someone goes when you call all hands back.</p>');
}
function guide() {
  modal('Captain’s guide',
    (c.raid ? `<p><strong>${heist(c) ? 'The Heist' : 'Optional raid'}.</strong> In Sea, pick a party and tap the chest in ${holdName(c)}. Each guard ties up one pirate. An extra hand can grab the chest in ${CARGO.seconds}s. Tap Come home after someone has it. If the carrier falls the chest goes back to the hold. ${heist(c) ? 'Get it home while both ships float to win.' : `Bring it back before either ship sinks, then win for ${CARGO.gold} more gold.`}</p>` : '') +
    '<p><strong>Look around.</strong> Tap a ship or a deck. Drag to pan, pinch to zoom. Sea shows both ships. Looking never gives an order.</p>' +
    '<p><strong>Crew.</strong> Tap a pirate to select or switch. If they overlap, pick a name. Tap a room name or open floor to send them. They handle fires first, then leaks, repairs and the station. Guns only load while someone works them.</p>' +
    '<p><strong>Aim.</strong> Tap a marked room to point every gun at it. To split fire, choose a gun first. Gold sights show your targets. Cancel keeps the last orders.</p>' +
    '<p><strong>Helm.</strong> Someone at the wheel can close in, hold range, evade or pull away. Sails do the pushing, so give them power. The number under Sea is the gap between the ships.</p>' +
    '<p><strong>Board.</strong> Pick a pirate, tap Board, then tap a room on the Black Fin. A green flag marks the destination. The party waits at the rail until the gap closes to 60 m. Tap the party in Sea to pick them again. Use Call off before they cross or Come home once they land.</p>' +
    '<p><strong>The Black Fin.</strong> In Sea, the card over her says what she is trying to do. Tap it for ways to stop her. Aim at her helm to leave nobody steering, or at her guns and rail to spoil the attack.</p>' +
    '<p><strong>Harpoon.</strong> Load it with one pirate, then fire it from Aim. It holds the ships together and winds them closer. The other ship can cut the line from her helm, and so can you.</p>' +
    '<p><strong>Sails and oars.</strong> Shoot the rigging and a ship slows and dodges less. Torn canvas can be patched but not made whole before harbour. Two pirates on the oars keep a ship moving without sails, and get tired.</p>' +
    `<div id="settings"><button id="labels"></button><button id="motion"></button><button id="mute"></button>${touring && cruise?.phase !== 'sea' ? '' : `<button id="reset">Restart ${heist(c) ? 'raid' : 'fight'}</button>`}</div>`);
  settings();
}
function settings() {
  put(el('labels'), labels ? 'Hide names' : 'Show names'); put(el('motion'), quiet ? 'Full motion' : 'Less motion'); put(el('mute'), audio.muted ? 'Sound on' : 'Sound off');
}

function updateTargets(aimed: Set<number>, landings: Set<number>) {
  const chosen = able();
  for (const side of sides) for (const b of vessels[side].rooms) {
    const node = targets[side][b.id], box = bounds(camera, side, b);
    node.hidden = !camera.canOrder || !!c.result || (targeting() && side === 0) || box.width < 44 || box.height < 44;
    if (node.hidden) continue;
    const verb = side && mode === 'aim' ? 'Target ' : side && mode === 'board' ? 'Board ' : mode === 'inspect' && chosen.some(p => sideOf(p) === side) ? `Send ${names(chosen.filter(p => sideOf(p) === side))} to ` : 'Inspect ';
    const mark = side && aimed.has(b.id) ? ', gun target' : '';
    const flag = side && landings.has(b.id) ? ', boarding destination' : '';
    const chest = side && chestHere(c, b.id);
    node.toggleAttribute('data-chest', !!chest);
    const label = verb + spaceName(c[SHIP[side]], b.id) + ', ' + vessels[side].name + ', section ' + (b.col + 1) + mark + flag + (chest ? ', pay chest' : '');
    if (node.getAttribute('aria-label') !== label) node.setAttribute('aria-label', label);
    node.style.cssText = `left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px`;
  }
}

const ALERT: Record<Threat['kind'], string> = { captured: 'Captured', capturing: 'Being captured', boarder: 'Boarder', crossing: 'Boarder crossing', hook: 'Enemy hook', aimed: 'Broadside' };
function alertTitle(t: Threat): string {
  const n = t.count ?? 1;
  if (t.harpoon) return t.harpoon.cut === null ? 'Harpooned · Cut the line' : 'Cutting the line';
  if (t.kind === 'hook') return t.mustering ? n > 1 ? `${n} raiders gathering` : 'Raider at the rail' : n > 1 ? `Enemy hook · ${n} raiders` : ALERT.hook;
  return n > 1 && (t.kind === 'crossing' || t.kind === 'boarder') ? `${n} boarders${t.kind === 'crossing' ? ' crossing' : ''}` : ALERT[t.kind];
}
/** On a very short screen the header has more room than the strip above the deck.
 * Preserve the same buttons and keep every room clear, even during a broadside. */
function placeAlerts(count: number, uneasy: boolean) {
  const host = el('alerts'), pressure = el('pressure'), warning = el('uneasy');
  const tight = (count > 0 || uneasy) && camera.framed && camera.h - (vessels[1].decks + 1) * H * camera.scale < 44;
  if (pressure.hidden === tight) {
    pressure.hidden = !tight;
    if (tight) pressure.append(host, warning);
    else { el('intent').before(host); el('order').before(warning); }
  }
  const concise = tight || !camera.whole && (camera.w < 740 || count > 2 || uneasy || camera.framed) || camera.w < 530;
  host.classList.toggle('concise', concise);
  return concise;
}
function alerts(threats: Threat[], order: OrderLine | null, recall: string) {
  const shown = warnings(threats), host = el('alerts'), unrest = uneasy();
  const short = placeAlerts(shown.length, !!unrest);
  while (host.children.length > shown.length) host.lastChild!.remove();
  host.classList.toggle('full', shown.length > 2);
  shown.forEach((t, i) => {
    let b = host.children[i] as HTMLButtonElement;
    if (!b) { b = document.createElement('button'); b.innerHTML = '<span><strong></strong><small></small></span>'; host.append(b); }
    b.dataset.alert = String(t.room); b.dataset.line = t.harpoon ? 'yes' : '';
    const name = spaceName(c.player, t.room), left = t.harpoon ? t.harpoon.cut ?? 0 : t.seconds, seconds = left > 0 && Number.isFinite(left) ? ` ${Math.ceil(left)}s` : '';
    const title = alertTitle(t), detail = name + (t.bracer ? ` · ${t.bracer} bracing` : '');
    const compact = t.harpoon ? t.harpoon.cut === null ? 'Cut line' : 'Cutting' :
      ({ hook: 'Hook', aimed: 'Shot', crossing: 'Raid', boarder: 'Raider', capturing: 'Losing', captured: 'Taken' })[t.kind];
    put(b.querySelector('strong')!, (short ? compact : title) + seconds);
    put(b.querySelector('small')!, short ? name : detail);
    b.setAttribute('aria-label', title + seconds + ' · ' + detail);
  });
  // Announce a new instruction or phase once. Reading out every metre or second drowns out danger.
  const phase = order && `${order.verb}, ${order.subject}, ${order.detail.replace(/^\d+ m · /, '').replace(/ · \d+s$/, '')}`.replace(/\d+ HP/g, hp => parseInt(hp) < 40 ? 'low health' : 'healthy');
  const say = [unrest, ...shown.map(t => `${alertTitle(t)}, ${spaceName(c.player, t.room)}`), recall, phase].filter(Boolean).join('. ');
  if (say !== spoken || news) { spoken = say; put(el('spoken'), [news, say].filter(Boolean).join('. ')); news = ''; }
}

/** What she is up to. The card belongs to Sea, where both ships are in view; a change of plan is said wherever the captain is looking. */
function intent(over: boolean) {
  const now = over ? null : rivalIntent(c), card = el('intent');
  card.hidden = !now || !camera.whole; el('field').classList.toggle('sea', !!now && camera.whole);
  if (!now) return;
  card.dataset.state = now.state; put(card.querySelector('strong')!, now.title); put(card.querySelector('small')!, now.detail);
  if (c.rival!.turns === turns) return;
  turns = c.rival!.turns;
  // Never over an answer the captain is still reading or a question they have been asked. Advice on her old plan is out of date.
  if (message && message !== advised) news = rivalNews(c); else info(rivalNews(c), 3600);
}
function orderLine(chosen: Pirate[]): Report | null {
  const room = camera.canOrder && camera.side === 1;
  // Keep the target prompt over the deck. Returning to Sea always exposes the recall, even mid-order.
  if (c.raid?.chest.state === 'carried' && (mode === 'helm' || camera.whole && !carrier(c)?.transit)) {
    return raidReport(c, null, camera.whole);
  }
  if (mode === 'aim') {
    const one = c.player.guns!.find(g => g.space === gun);
    const now = one ? ' · Now on ' + spaceName(c.enemy, gunTarget(c, one)) : '';
    return {
      verb: 'Aim', subject: gun === null ? 'All guns' : spaceName(c.player, gun),
      detail: room ? 'Tap an enemy room' + now : camera.whole ? 'Tap her ship to zoom or her sails to aim' : 'Tap Black Fin to aim',
    };
  }
  if (mode === 'board' && room && chestWaiting(c)) return {
    verb: 'Board', subject: names(chosen), prize: true, detail: 'Tap chest · ' + holdName(c),
  };
  if (mode === 'board') return {
    verb: 'Board', subject: names(chosen),
    detail: !room ? 'Tap Black Fin to choose a room' : !inBoardingRange(c) ? 'Tap a room · ' + rangeText(c) :
      boardingProblem(c, 'player') ?? 'Tap a room · In range',
  };
  if (mode === 'helm') return null;
  return raidReport(c, mission(c, chosen.some(abroad) ? chosen : c.player.crew, camera.whole), camera.whole);
}
function showOrder(line: Report | null) {
  const bar = el('order'), field = el('field');
  field.classList.toggle('framed', camera.framed);
  field.classList.toggle('aim', mode === 'aim');
  const party = button('party');
  const action = line?.action;
  party.hidden = !line || !camera.whole || mode !== 'inspect' && action !== 'recall' ||
    !action && (mates().some(abroad) || !c.player.crew.some(abroad));
  bar.classList.toggle('prize', !!line?.prize);
  bar.classList.toggle('hurt', !!line?.prize && c.raid?.chest.state === 'carried' && (carrier(c)?.health ?? 100) < 40);
  if (!party.hidden) {
    party.dataset.action = action ?? 'pick';
    const recall = action === 'recall', setup = action === 'muster';
    put(party, recall ? 'Come home ›' : setup ? 'Pick crew ›' : 'Pick ›');
    const label = recall ? 'Come home with the chest · Recall all landed pirates' : setup ? 'Pick crew for the cargo raid' : 'Select boarding party';
    party.setAttribute('aria-label', label + ' · ' + line!.subject);
  }
  bar.hidden = !line;
  if (!line) return;
  const badge = bar.querySelector('b')!;
  if (badge.textContent !== line.verb || !!line.prize !== badge.classList.contains('loot')) {
    badge.innerHTML = (line.prize ? chestIcon : mode === 'aim' ? art.locate : art.board) + safe(line.verb);
    badge.classList.toggle('loot', !!line.prize);
  }
  put(bar.querySelector('strong')!, line.subject);
  put(bar.querySelector('span')!, line.detail);
}
function controls(threats: Threat[], aimed: Set<number>, landings: Set<number>) {
  const over = !!c.result, chosen = mates();
  intent(over);
  for (const side of sides) {
    const b = button(side ? 'enemy' : 'home'), ship = c[SHIP[side]], text = String(Math.ceil(ship.hull / ship.maxHull * 100));
    toggle(b, !camera.whole && camera.side === side);
    const value = b.querySelector('.hp')!;
    if (value.textContent !== text || !b.getAttribute('aria-label')) {
      b.setAttribute('aria-label', (side ? 'Enemy' : 'Your ship') + ' · ' + vessels[side].name + ' · ' + text + '% hull');
      put(value, text); b.querySelector('i')!.style.width = text + '%';
    }
  }
  toggle(el('wide'), camera.whole);
  if (deckSide !== camera.side) {
    deckSide = camera.side;
    const ship = vessels[deckSide];
    el('decks').innerHTML = ship.rows.map((row, i) => `<button data-deck="${i}">${levelIcon(i, ship.rows.length)}${row}</button>`).join('');
  }
  for (const b of el('decks').children) toggle(b, !camera.whole && !camera.framed && Number((b as HTMLElement).dataset.deck) === camera.row);
  el('zoom').hidden = over || camera.framed && camera.w - vessels[1].cols * W * camera.scale < 104;
  button('plus').disabled = camera.scale >= camera.max - .0001; button('minus').disabled = camera.whole;
  if (el('pause').getAttribute('aria-pressed') !== String(c.paused)) {
    toggle(el('pause'), c.paused);
    el('pause').innerHTML = c.paused ? art.play : art.pause; el('pause').setAttribute('aria-label', c.paused ? 'Resume' : 'Pause');
  }
  const aiming = mode === 'aim', steering = mode === 'helm', helm = helmStatus(c, 'player')!;
  put(el('range'), `${Math.ceil(helm.gap / 10)} m · ${TREND[helm.trend]}`); el('range').dataset.trend = helm.trend;
  const special = aiming || steering;
  footer.classList.toggle('gunnery', aiming);
  footer.classList.toggle('picked', !!chosen.length && !special); footer.classList.toggle('aiming', special);
  el('selection').hidden = el('commands').hidden = !chosen.length || special;
  el('actions').hidden = !!chosen.length || special; el('helm').hidden = !steering; el('guns').hidden = !aiming;
  if (chosen.length) {
    const [p] = chosen;
    const hp = Math.round(p.health), bar = el('vitals');
    bar.hidden = chosen.length > 1;
    if (!bar.hidden && bar.getAttribute('aria-label') !== hp + '% health') {
      bar.setAttribute('aria-label', hp + '% health');
      bar.querySelector('i')!.style.width = hp + '%'; bar.classList.toggle('hurt', hp < 40);
    }
    put(el('chosen'), chosen.length > 1 ? `${chosen.length} crew` : labelOf(c, p) + (isHeld(p) ? ' · Held' : p.captivity?.state === 'freed' ? ' · Free' : ''));
    const crossing = p.transit?.phase === 'crossing';
    put(el('duty'), chosen.length > 1 ? chosen.map(q => q.name).join(', ') : p.transit && !crossing && !inBoardingRange(c) ? `Wait for ${reach} m` : duty(c, p.id));
    if (faced !== p.id) { faced = p.id; portrait(el('locate').querySelector('canvas')!.getContext('2d')!, lookOf(p, c.player.crew.indexOf(p))); }
    toggle(el('locate'), following); button('post').disabled = chosen.every(q => q.health <= 0);
    const away = able().some(q => q.shipId === 'enemy'), going = able().some(q => q.transit);
    caption('post', art.anchor, 'Post');
    const returning = chosen.every(q => q.transit?.destinationShip === 'player');
    caption('board', captive() || returning ? art.away : art.board, mode === 'board' ? 'Cancel' : captive() ? 'Set free' : returning ? 'Returning' : going ? 'Call off' : away ? 'Come home' : crossing ? 'Crossing' : 'Board');
    toggle(el('board'), mode === 'board'); button('board').disabled = (returning || !able().length && !captive()) && mode !== 'board';
  }
  if (!el('actions').hidden) {
    const walking = c.player.crew.filter(p => p.health > 0 && p.travel > 0).length;
    caption('posts', art.anchor, 'Posts', walking ? `${walking} moving` : '');
    caption('wheel', art.helm, 'Helm', stationWatch(c, planOf(c.player).helm!)!.text);
    el('wheel').classList.toggle('bad', !helm.operator);
    caption('power', art.power, 'Power'); caption('aim', art.locate, 'Aim', gunWatch(c));
  }
  if (aiming) {
    const guns = c.player.guns!, hooks = c.player.harpoons ?? [], { ammo } = c.player;
    const compact = guns.length > 1 && camera.w < 340 + 110 * guns.length;
    const key = [guns.map(g => gunTarget(c, g)), guns.map(g => g.space), gun, hooks.map(h => h.space), ammo, sailTarget(c) === null, compact].join();
    const at = el('guns').contains(document.activeElement) ? document.activeElement : null;
    if (el('guns').dataset.key !== key) {
      el('guns').dataset.key = key;
      el('guns').innerHTML = `<button id="cancel">Cancel</button><button data-gun="all" aria-pressed="${gun === null}">All guns</button>` +
        (compact ? `<button id="pick-gun" aria-haspopup="dialog" aria-pressed="${gun !== null}"><span>${gun === null ? 'One gun' : spaceName(c.player, gun)}<small>Choose ▾</small></span></button>` : gunOptions()) +
        `<button id="sails" ${sailTarget(c) === null ? 'disabled' : ''}>Her sails</button>` +
        (hooks.length > 1 ? `<button id="pick-iron" aria-haspopup="dialog">Harpoons ▾</button>` : irons()) +
        (ammo ? `<button id="load"><span>${LOADS[ammo].name}<small>${ammo === 'round' ? 'Use chain' : 'Use round'}</small></span></button>` : '');
      if (at) refocus(el('guns'), at);
    }
    updateIrons(el('guns'));
  }
  if (steering) {
    const ours = harpoonLines(c, 'player')[0], line = helm.canCut || helm.cutting !== null || !ours ? 'cut' : 'let-go', key = [helm.order, !!helm.operator, helm.canCut, line].join(), at = el('helm').contains(document.activeElement) ? document.activeElement : null;
    if (el('helm').dataset.key !== key) {
      el('helm').dataset.key = key;
      el('helm').innerHTML = '<button id="back">Back</button>' +
        HELM_ORDERS.map(o => `<button data-helm="${o}" aria-pressed="${!!helm.operator && helm.order === o}" ${helm.operator ? '' : 'disabled'}>${HELM[o][0]}<span>${HELM[o][1]}</span></button>`).join('') +
        `<button id="${line}" ${helm.canCut || line === 'let-go' ? '' : 'disabled'}>${art.hook}<span>${line === 'cut' ? cutLabel(helm) : 'Let go'}</span></button>`;
      // The row is made again when a hook lands or the order changes. A keyboard stays where it was.
      if (at) refocus(el('helm'), at);
    }
    if (line === 'cut') put(el('cut').querySelector('span')!, cutLabel(helm));
  }
  el('result').hidden = !over; el('onward').hidden = !touring; put(el('onward'), cruise?.phase === 'over' ? 'Captain’s log' : 'Into harbour'); el('again').hidden = el('swap').hidden = touring;
  if (over) {
    const success = c.result === 'win', result = heist(c) ? raidResult(c) : null, title = el('result').querySelector('h2')!;
    el('result').classList.toggle('heist', !!result);
    put(button('again'), result ? 'Raid again' : 'Play again');
    if (result && success) {
      if (title.textContent !== result.title) title.innerHTML = chestIcon + safe(result.title);
    } else put(title, result?.title ?? (success ? 'The Black Fin falls' : c.result === 'escaped' ? escapeText(c) : 'Ship lost'));
    const prize = success && c.raid?.kind === 'bonus' ? deliveredBy(c) : undefined;
    const bonus = prize ? `${'faction' in prize ? labelOf(c, prize) : prize.name} got the chest home · +${CARGO.gold} gold` : '';
    const fate = [ashore(c), aftermath(c)].filter(Boolean).join('\n');
    const line = result?.line ?? [bonus, fate || (touring && cruise && success ? shipmates(cruise) : '')].filter(Boolean).join('\n');
    put(el('ashore'), line); el('ashore').hidden = !line;
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('#pause,#crew,#decks button,#actions button')) b.disabled = over;
  const order = over ? null : orderLine(chosen);
  const by = !over && !camera.whole && c.raid?.chest.state === 'carried' ? carrier(c) : undefined;
  const wide = button('wide'), recall = by && !by.transit ? labelOf(c, by) + ' has the chest · Sea to recall' : '';
  wide.classList.toggle('loot', !!recall);
  if (!recall) wide.removeAttribute('aria-label');
  else if (wide.getAttribute('aria-label') !== recall) wide.setAttribute('aria-label', recall);
  alerts(over ? [] : threats, order, order?.prize ? '' : recall);
  showOrder(order);
  const tip = over ? '' : message || (steering ? helm.text : !order && c.paused && camera.whole && !threats.some(live) ? 'Paused' : '');
  el('notice').hidden = !tip; el('notice').classList.toggle('low', !camera.whole); put(el('notice'), tip);
  updateTargets(aimed, landings);
}

/** What a tap was meant for: this dialog, the harbour or the battle. */
const screenName = () => dialog.open ? el('heading').textContent!.split(' · ')[0] : port.open ? '#port' : '#sea';
let tapped = { x: 0, y: 0, at: -1e9, on: '', crew: false };
/**
 * The rest of a double tap is not for whatever has taken the button's place: a row that pays, New voyage or the deck
 * behind the crew list. Nor is it a second thought, where one is asked for. Nothing at that spot answers until the
 * thumb has rested, so a third tap waits too. Two thumbs on a wide button do not count as a second thought either.
 */
function slipped(press: MouseEvent, wait = 600, near = 24, again = false): boolean {
  return press.timeStamp - tapped.at < wait && Math.hypot(press.clientX - tapped.x, press.clientY - tapped.y) < near && (again || screenName() !== tapped.on);
}
// Compare the start of the second press with the previous click. Its release may
// come much later, over a room behind Crew or a new decision back in harbour.
let contact: PointerEvent | null = null, repeatsMenuTap = false, partyAtPress: string | undefined;
document.addEventListener('pointerdown', e => {
  contact = e;
  partyAtPress = (e.target as HTMLElement).closest('button')?.dataset.action;
  repeatsMenuTap = e.target === canvas && slipped(e, tapped.crew ? 600 : 400);
  if (repeatsMenuTap) tapped.at = e.timeStamp;
}, true);
document.addEventListener('pointercancel', () => { contact = null; }, true);
document.addEventListener('click', e => {
  const b = (e.target as Element).closest('button');
  if (b && e.detail) {
    const press = contact ?? e;
    contact = null;
    // A guard can fall between press and release. Picking a party must never turn into recalling it.
    if (b.id === 'party' && press !== e && b.dataset.action !== partyAtPress) return;
    // A tap on the deck can open the nearby list before its click arrives.
    if (press.target === canvas) return;
    // Pause lies beside Done on a small phone and is wanted in a hurry, so only a true double tap misses it.
    if (b.id === 'pause' ? slipped(press, 280, 9) : slipped(press, 600, b.dataset.sure ? Infinity : 24, !!(b.dataset.free || b.dataset.sure))) {
      tapped.at = e.timeStamp;
      return;
    }
    const crew = !!(b.dataset.mate || b.dataset.near || b.id === 'use' || b.id === 'raid-board');
    tapped = { x: e.clientX, y: e.clientY, at: e.timeStamp, on: screenName(), crew };
  }
  if (b && e.detail === 0 && !dialog.contains(b)) pressed = b;
  if (audio.status !== 'running') audio.unlock();
  if (!b || b.disabled) return;
  audio.play('tap');
  const { ship, deck, mate, side, bay, alert, power, change, stand } = b.dataset;
  dirty = true;
  if (port.press(b)) return;
  if (b.dataset.foe !== undefined) { foe = (b.dataset.foe || null) as HullId | null; shipsMenu(true); }
  else if (b.dataset.opening !== undefined) { opening = (b.dataset.opening || null) as Opening | null; shipsMenu(true); }
  else if (ship) { if (b.dataset.sure) { dialog.close(); setOut(ship as HullId); } else if (ship === going(offered)?.hull) resume(); else askNew(ship as HullId); }
  else if (b.dataset.raider) { toggle(b, b.getAttribute('aria-pressed') !== 'true'); checkParty(); }
  else if (b.dataset.near) { dialog.close(); select([b.dataset.near], false); }
  else if (mate) {
    if (several) { picked = pickMany(picked, mate); roster(true); }
    else { dialog.close(); select([mate]); }
  } else if (power) { allocate(c.player, power as System, Number(change)); powerMenu(); }
  else if (b.dataset.answer) reply(b);
  else if (stand) { if (stand === 'all') demands(); else { several = false; select([stand]); } }
  else if (alert !== undefined) { cancel(); detach(); camera.room(0, vessels[0].rooms[Number(alert)], !quiet); if (b.dataset.line) mode = 'helm'; }
  else if (b.dataset.helm) helmOrder(b.dataset.helm as HelmOrder);
  else if (b.dataset.iron) { if (dialog.open) dialog.close(); harpoon(Number(b.dataset.iron)); }
  else if (b.dataset.gun) { if (dialog.open) dialog.close(); gun = b.dataset.gun === 'all' ? null : Number(b.dataset.gun); info(); }
  else if (deck !== undefined) goto(camera.side, Number(deck));
  else if (side !== undefined && bay !== undefined) choose(Number(side) as Side, Number(bay));
  else switch (b.id) {
    // The clock stops here, so what was played so far is kept before anything can take its place.
    case 'fleet': case 'swap': store.save(); offered = playing(); shipsMenu(); break;
    case 'port-menu': case 'port-new': offered = 'cruise'; shipsMenu(); break;
    case 'offer-raid': case 'offer-cruise': case 'offer-fight': offered = b.id === 'offer-cruise' ? 'cruise' : b.id === 'offer-raid' ? 'raid' : 'fight'; shipsMenu(); break;
    case 'resume': resume(); break;
    case 'anew': askNew(b.dataset.hull as HullId); break;
    case 'onward': if (tour.current || !reload()) harbour(); break;
    case 'crew': search = everyone(); roster(); break;
    case 'party': partyAction(b.dataset.action); break;
    case 'earlier': case 'later': browseParty(b.id === 'earlier' ? -1 : 1); break;
    case 'raid-board': select(checkParty(), false); dialog.close(); mode = 'board'; showTargets(); break;
    case 'several': several = !several; roster(true); break;
    case 'shown': picked = pickMany(picked, found(c, search).filter(p => p.state !== 'down').map(p => p.id)); roster(true); break;
    case 'none': picked = []; roster(true); break;
    case 'use': several = false; dialog.close(); select(picked, false); break;
    case 'done': case 'stay': dialog.close(); break;
    case 'home': goto(0, camera.whole ? 1 : camera.row); break;
    case 'wide': goto(); break;
    case 'enemy': if (targeting()) showTargets(); else goto(1, camera.whole ? 1 : camera.row); break;
    case 'power': powerMenu(); break;
    case 'posts': {
      const away = c.player.crew.filter(p => p.health > 0 && p.shipId === 'player' && !p.transit && p.destination !== postOf(p));
      const told = applyOrder(c, away.map(p => p.id), { kind: 'recall' }), going = told.filter(p => p.ok);
      info([going.length ? `${going.length} returning to ${going.length > 1 ? 'their posts' : 'their post'}` : away.length ? '' : 'Everyone aboard is at their post', ...told.filter(p => !p.ok).slice(0, 2).map(p => p.note)].filter(Boolean).join('\n'), 3200); break;
    }
    case 'post': postMenu(); break;
    case 'keep': {
      dialog.close();
      const told = mates().filter(p => p.shipId === 'player' && !p.transit && p.destination !== postOf(p)).flatMap(p => applyOrder(c, [p.id], { kind: 'post', space: p.destination }));
      info(told.slice(0, 3).map(p => p.note).join('\n'), 3600); break;
    }
    case 'recall':
      // A risky recall asks here, where the button is.
      if (command({ kind: 'recall' }, 'to their posts')) dialog.close();
      else { put(b, 'Tap again to send'); put(dialog.querySelector('p')!, message.split(' · ')[0] + '.'); }
      break;
    case 'board': {
      const chosen = able(), going = chosen.filter(p => p.transit), away = chosen.filter(p => p.shipId === 'enemy');
      if (mode === 'board') { mode = 'inspect'; info('Nobody sent'); }
      else if (captive()) { command({ kind: 'free' }, 'are free'); if (c.paused) store.save(); }
      else if (going.length || away.length) command({ kind: 'retreat' }, going.length ? 'staying aboard' : 'heading home');
      else { mode = 'board'; showTargets(); }
      break;
    }
    case 'aim': mode = 'aim'; gun = null; showTargets(); el('guns').scrollLeft = 0; break;
    case 'pick-gun': modal('Choose one gun', `<div class="battery">${gunOptions(true)}</div>`); break;
    case 'pick-iron': modal('Choose a harpoon', `<div class="battery">${irons()}</div>`); updateIrons(dialog); break;
    case 'sails': { const at = sailTarget(c, gun === null ? c.target : c.player.guns!.find(g => g.space === gun)!.aim); if (at !== null) aimAt(at); break; }
    case 'intent': { const now = rivalIntent(c); if (now) info(now.advice + (now.empty.length ? `\nLookout: nobody at ${now.empty.join(' or ')}` : ''), 9000); advised = message; break; }
    case 'cancel': mode = 'inspect'; info('Target unchanged'); break;
    case 'back': mode = 'inspect'; info(); break;
    case 'wheel': mode = 'helm'; info(); break;
    case 'cut': {
      const warning = cutWarning(c), key = 'cut' + warning;
      if (warning && asked !== key) ask(key, `${warning}\nTap again to cut our line`, 7000); else info(orderCut(c), 3600);
      break;
    }
    case 'let-go': harpoon(harpoonLines(c, 'player')[0]?.space); break;
    case 'load': { const next = c.player.ammo === 'round' ? 'chain' : 'round'; setAmmo(c, 'player', next); info(next === 'chain' ? 'Chain shot next · Tears sails, does less to hull and rooms' : 'Round shot next · Breaks hull and rooms', 3600); break; }
    case 'pause': c.paused = !c.paused; last = 0; info(); if (c.paused) store.save(); break;
    case 'help': guide(); break;
    case 'locate': if (picked.length) { cancel(); mode = 'inspect'; follow(); } break;
    case 'clear': select([]); mode = 'inspect'; break;
    case 'plus': case 'minus': cancel(); detach(); camera.step(b.id === 'plus' ? 1 : -1, !quiet && !targeting()); break;
    case 'labels': labels = !labels; settings(); break;
    case 'motion': quiet = !quiet; settings(); break;
    case 'mute': audio.toggleMuted(); settings(); break;
    case 'reset': modal(heist(c) ? 'Restart this raid?' : 'Restart this fight?', `<p>${touring ? 'This fight goes back to its opening. The rest of the voyage stays as it is.' : 'Orders and damage will reset.'}</p><button class="primary" id="confirm">Restart ${heist(c) ? 'raid' : 'fight'}</button>`); break;
    case 'confirm': dialog.close(); if (!touring) again(); else if (!tour.current) { if (reload() && !port.open) info(MOVED, 6000); } else if (cruise?.phase === 'sea') openLeg(); break;
    case 'again': again(); break;
  }
});
dialog.addEventListener('input', e => {
  const t = e.target as HTMLInputElement | HTMLSelectElement;
  if (t.id === 'find') search.name = t.value;
  else if (t.id === 'where') search.deck = t.value === '' ? null : t.value === 'off' ? 'off' : Number(t.value);
  else if (t.id === 'doing') search.job = (t.value || null) as Search['job'];
  else return;
  roster(true);
});
/** Nor is a key held down a second press. */
dialog.addEventListener('keydown', e => { if (e.repeat && e.key === 'Enter' && (e.target as HTMLElement).dataset.sure) e.preventDefault(); });
document.addEventListener('keydown', e => {
  if (!landscape.matches || dialog.open || port.open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape') {
    if (footer.contains(document.activeElement)) pressed = document.activeElement;
    if (mode !== 'inspect') { mode = 'inspect'; dirty = true; } else if (picked.length) select([]); else goto(); }
  else if (e.key === 'Home') goto();
  else if (e.key === '+' || e.key === '=') button('plus').click();
  else if (e.key === '-') button('minus').click();
  else if (e.key === ' ' && e.target === canvas && !e.repeat) button('pause').click();
  else if (e.key.startsWith('Arrow') && e.target === canvas) {
    camera.pan((Number(e.key === 'ArrowLeft') - Number(e.key === 'ArrowRight')) * 88, (Number(e.key === 'ArrowUp') - Number(e.key === 'ArrowDown')) * 88);
    detach();
  } else return;
  e.preventDefault();
});

function trails() {
  return mates().filter(p => p.travel > 0 && p.route?.length).map(p => {
    const plan = planOf(c[p.shipId]), pose = cast.poses.find(q => q.id === p.id)!, points = [{ x: pose.x, y: pose.y }];
    for (const id of p.route!) {
      const { col, row } = plan.spaces[id], y = level(row), at = points.at(-1)!, lane = Math.floor(at.x / W) * W + hatch;
      if (at.y !== y) { if (at.x !== lane) points.push({ x: lane, y: at.y }); points.push({ x: lane, y }); }
      points.push({ x: col * W + hatch, y });
    }
    return { points, ship: p.shipId, color: lookOf(p, c.player.crew.indexOf(p)).color };
  });
}
function frame(now: number) {
  requestAnimationFrame(frame);
  const still = !landscape.matches || document.hidden || dialog.open || port.open;
  audio.setActive(landscape.matches && !document.hidden);
  // Behind the first menu the sea is drawn once, so it does not open on a black page.
  if (still && (drawn || !landscape.matches || port.open)) { last = 0; return; }
  const dt = last ? Math.min(.25, (now - last) / 1000) : 0; last = now;
  const running = !c.paused && !c.result, ending = c.result ? (now - ended) / 1000 : 0;
  if (c.result && !quiet && ending < SINKING + .2) dirty = true;
  if (running) {
    const wasChest = c.raid?.chest.state;
    lag += dt;
    while (lag >= TICK && !c.result) { lag -= TICK; before = cast.poses; wasGap = c.helm!.gap; step(c, TICK); cast.update(c, TICK); shows.update(c); }
    // Somebody held says it before they stop, and when they do.
    const lines = spokenUp(), cues = heard.read(c), news = cues.flatMap(q => q.text ?? []), fresh = news.length ? news : lines.slice(heardOut);
    heardOut = lines.length;
    if (fresh.length) info(fresh.join('\n'), 5200);
    for (const cue of cues) { if (cue.kind === 'revolt' && c.revolt?.stage === 'over') continue; const sfx = soundFor(cue); if (sfx) audio.play(sfx, `${battle}:${cue.seq}`); }
    if (c.raid && c.raid.chest.state !== wasChest) {
      if (c.raid.chest.state === 'carried' || c.raid.chest.state === 'home') audio.play('coins');
      else if (wasChest === 'carried') info('Carrier down · Chest back in ' + holdName(c), 4300);
    }
    if (c.result) { ended = now; finished(); select([]); goto(); if (document.activeElement !== document.body) pressed = button(touring ? 'onward' : 'again'); }
  } else if (dirty) before = cast.update(c, 0);
  audio.setLoop('fire', running && c.player.rooms.some(r => r.fire > .1));
  camera.setGap(running ? wasGap + (c.helm!.gap - wasGap) * lag / TICK : c.helm!.gap);
  if (camera.moving) { camera.tick(now); dirty = true; }
  if (message && now >= expires) { message = asked = ''; dirty = true; }
  if (!dirty && (!running || now - drawn < 1000 / 32)) return;
  const share = running ? lag / TICK : 1, old = new Map(before.map(p => [p.id, p])), threats = playerThreats(c), poses = cast.poses.map(p => between(old.get(p.id), p, share));
  // The camera uses the same moment as the picture. It holds still under a finger, so a tap lands where it was aimed.
  const led = following && running && !camera.moving && !cancel.held() ? poses.find(q => q.id === picked[0]) : undefined;
  if (led && footing(led) !== trailed) follow();
  else if (led && led.action !== 'cross') camera.near(led.ship === 'player' ? 0 : 1, { x: led.x, y: led.y - 80 }, false);
  displayed = poses;
  const aimed = new Set(c.player.guns!.filter(g => mode !== 'aim' || gun === null || gun === g.space).map(g => gunTarget(c, g)));
  const landings = new Set(c.player.crew.map(landing).filter(n => n !== null));
  sea.draw(camera, {
    c, vessels, poses, now: c.elapsed - (1 - share) * TICK,
    picked: new Set(picked), trails: trails(), moving: new Set(mode === 'inspect' ? able().map(p => p.shipId) : []),
    aiming: mode === 'aim', boarding: mode === 'board', labels, quiet, threats, shows, ending,
    aimed, landings,
  });
  controls(threats, aimed, landings);
  // A room hides while the camera moves to it, and comes back under the same keys.
  if (pressed && !dialog.open && !camera.moving) { if (pressed instanceof HTMLElement && (pressed.dataset.bay !== undefined || pressed.id === 'again' || pressed.id === 'onward')) { if (!pressed.getClientRects().length) canvas.focus({ preventScroll: true }); else pressed.focus({ preventScroll: true }); } else refocus(footer, pressed); pressed = null; }
  drawn = now; dirty = sea.unfinished;
}
dialog.addEventListener('close', () => { last = 0; dirty = true; if (port.open && !dialog.open) port.keep(); });
document.addEventListener('visibilitychange', () => {
  cancel(); last = 0;
  // Coming back from a call should not drop the captain into a running fight.
  if (document.hidden) { if (!c.result) c.paused = true; dirty = true; store.save(); }
});
addEventListener('pagehide', () => store.save());
landscape.addEventListener('change', resize);
motion.addEventListener('change', () => { quiet = motion.matches; dirty = true; });

el('port-log').innerHTML = icons.book; el('port-gold').insertAdjacentHTML('afterbegin', icons.coin); el('port-crew').children[0].innerHTML = art.crew;

function resumeFight(game: 'raid' | 'fight'): boolean {
  const keep = slot(game), saved = savedFight(game, keep.read());
  if (!saved) return false;
  if (game === 'fight') {
    const { player, enemy } = saved;
    foe = enemy.hullClass === rivalHull(player.hullClass!) ? null : enemy.hullClass!;
  }
  store.mode(game); begin(saved, game === 'raid' ? 'Raid resumed · Press play' : 'Your battle is where you left it · Press play'); keep.opened(snapshotBattle(c));
  return true;
}
const url = new URL(location.href), requested = fleet.find(v => v.id === url.searchParams.get('ship'));
// The address is only a way in. Left there, a bookmark would replace a battle in progress.
const rival = url.searchParams.get('rival'), plan = url.searchParams.get('plan'), wanted = () => { if (rival === 'brigantine' || rival === 'frigate') foe = rival; if (plan === 'guns' || plan === 'board') opening = plan; };
const wantsRaid = url.searchParams.get('mission') === 'raid';
for (const key of ['ship', 'rival', 'plan', 'mission']) url.searchParams.delete(key);
if (url.href !== location.href) history.replaceState(null, '', url);
let lastMode: string | null = null;
try { lastMode = localStorage.getItem(MODE_KEY); } catch { /* Play without. */ }
function startup() {
  if (requested) {
    offered = wantsRaid ? 'raid' : 'fight';
    const back = resumeFight(offered); wanted();
    if (!back || requested.id !== vessels[0].id) askNew(requested.id as HullId);
    return;
  }
  if (wantsRaid || lastMode === 'raid') {
    if (resumeFight('raid')) return;
    offered = 'raid';
  } else if (lastMode === 'cruise' && reload() || resumeFight('fight')) return;
  begin(createFleetCombat(makeFleetShip('brigantine')), ''); untouched = true; wanted(); shipsMenu();
}
startup();
new ResizeObserver(resize).observe(el('field'));
requestAnimationFrame(frame);
