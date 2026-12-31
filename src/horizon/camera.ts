import { H, W, type Bay, type Vessel } from '../explore/ships';

export type Side = 0 | 1;
export interface Point { x: number; y: number }
interface Frame extends Point { scale: number; rooms?: Side; deck?: number }

const rim = 235, deckPadding = 48;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const span = (ship: Vessel) => ship.cols * W;
const height = (ship: Vessel) => ship.rise + ship.decks * H;

// World x runs from stern to stern. World y = 0 is the shared waterline.
// A frame stores the world point under the middle of the canvas in CSS pixels.
export class Camera {
  w = 1;
  h = 1;
  private frame: Frame = { x: 0, y: 0, scale: 1 };
  private motion?: { from: Frame; to: Frame; start: number; across: boolean };
  constructor(public ships: [Vessel, Vessel], private gap: number, private minRoom = 58, private deckInset = 0) {}

  private get bow() { return span(this.ships[0]) + 2 * rim; }
  private get width() { return this.bow + this.gap + 2 * rim + span(this.ships[1]); }
  private get top() { return -Math.max(height(this.ships[0]), height(this.ships[1])); }
  private get target() { return this.motion?.to ?? this.frame; }
  get scale() { return this.frame.scale; }
  get moving() { return !!this.motion; }
  get framed() { return this.target.rooms !== undefined; }
  get whole() { return this.target.scale <= this.fit + .00001; }
  private sideAt(f: Frame): Side { return f.x <= this.bow + this.gap / 2 ? 0 : 1; }
  get side(): Side { return this.whole ? 0 : this.sideAt(this.target); }
  get row() {
    if (this.target.deck !== undefined) return this.target.deck;
    const last = this.ships[this.side].decks;
    return this.whole ? 0 : clamp(Math.floor(this.target.y / H) + last + 1, 0, last);
  }
  get fit() {
    return Math.min(Math.max(1, this.w - 16) / this.width, Math.max(1, this.h - 16) / (120 - this.top));
  }
  private deck(side: Side) {
    // On a wide hull leave some bays offscreen to keep a row at least 77 px high.
    const natural = Math.min(this.h / 305, Math.max(.35, this.w / (span(this.ships[side]) + 2 * deckPadding)));
    // Reserve room for alerts above adjacent decks. An alert coming and going
    // must never move the deck under the player's finger.
    if (!this.deckInset) return natural;
    return Math.min(natural, Math.max(.35, (this.h - this.deckInset) / (3 * H)));
  }
  get deckScale() { return this.deck(this.side); }
  private get close() { return Math.min(this.w / 510, this.h / 262); }
  get max() { return this.close * 1.55; }
  get canOrder() {
    return !this.moving && !this.whole && this.scale >= Math.max(this.minRoom / H, this.fit * 1.18);
  }

  private home(): Frame {
    return { x: this.width / 2, y: (this.top + 120) / 2, scale: this.fit };
  }
  private bounded(f: Frame): Frame {
    const scale = clamp(f.scale, this.fit, this.max);
    if (scale <= this.fit + .00001) return this.home();
    const end = Math.min(rim, this.w / (2 * scale));
    return { ...f, scale, x: clamp(f.x, end, this.width - end),
      y: clamp(f.y, this.top + Math.min(160, this.h / (2 * scale)), 0) };
  }
  resize(w: number, h: number) {
    if (w < 1 || h < 1 || (w === this.w && h === this.h)) return;
    const f = this.target;
    const sea = this.w === 1 || this.whole;
    const deck = f.scale === this.deckScale, close = f.scale === this.close, max = f.scale === this.max;
    const side = this.side;
    this.w = w;
    this.h = h;
    if (f.rooms !== undefined) return this.showRooms(f.rooms);
    if (f.deck !== undefined) return this.focus(side, f.deck, false);
    const scale = deck ? this.deck(side) : close ? this.close : max ? this.max : f.scale;
    this.go(sea ? this.home() : { ...f, scale }, false);
  }
  setGap(gap: number) {
    if (gap === this.gap) return;
    const old = this.gap, fit = this.fit;
    this.gap = gap;
    // Keep each ship fixed under the lens when following it. In open water,
    // preserve the fraction of the way across, including during a swipe.
    const update = (f: Frame) => {
      if (f.scale <= fit + .00001) return this.home();
      const fraction = clamp((f.x - this.bow) / old, 0, 1);
      return this.bounded({ ...f, x: f.x + fraction * (gap - old) });
    };
    this.frame = update(this.frame);
    if (this.motion) {
      this.motion.from = update(this.motion.from);
      this.motion.to = update(this.motion.to);
    }
  }

  private world(side: Side, p: Point): Point {
    return { x: side ? this.width - rim - p.x : rim + p.x, y: p.y - this.ships[side].decks * H };
  }
  screen(side: Side, point: Point): Point {
    const p = this.world(side, point);
    return { x: (p.x - this.frame.x) * this.scale + this.w / 2,
      y: (p.y - this.frame.y) * this.scale + this.h / 2 };
  }
  local(side: Side, p: Point): Point {
    const x = this.frame.x + (p.x - this.w / 2) / this.scale;
    return { x: side ? this.width - rim - x : x - rim,
      y: this.frame.y + (p.y - this.h / 2) / this.scale + this.ships[side].decks * H };
  }

  private go(f: Frame, ease: boolean) {
    const from = this.frame, to = this.bounded(f);
    const across = Math.abs(to.x - from.x) * Math.min(from.scale, to.scale) > this.w;
    if (ease) this.motion = { from, to, start: performance.now(), across };
    else { this.frame = to; this.stop(); }
  }
  stop() { this.motion = undefined; }
  tick(nowMs: number) {
    if (!this.motion) return;
    const { from, to, start, across } = this.motion;
    const t = clamp((nowMs - start) / (across ? 360 : 225), 0, 1);
    if (t === 1) { this.frame = to; this.stop(); return; }
    const k = across ? t * t * (3 - 2 * t) : 1 - (1 - t) ** 3;
    const a = from.scale * (1 - k), b = to.scale * k;
    const axis = (x: number, y: number) => (a * x + b * y) / (a + b);
    // Pull back on long crossings so the middle of a jump shows both ships.
    const distance = Math.abs(from.x - to.x) * (a + b);
    const zoom = across ? 1 + 4 * k * (1 - k) * Math.max(0, distance / (.8 * this.w) - 1) : 1;
    this.frame = { x: axis(from.x, to.x), y: axis(from.y, to.y),
      scale: Math.max(this.fit, (a + b) / zoom) };
  }

  sea(ease = true) { this.go(this.home(), ease); }
  /**
   * All targeting choices on one screen. Leave room above the rails for the order,
   * and either side for zoom. The smallest screen keeps a 44px row even if a
   * margin has to give. Snap before accepting taps rather than sliding the target.
   */
  showRooms(side: Side) {
    const ship = this.ships[side], rows = ship.decks + 1;
    const scale = Math.max((this.minRoom + .1) / H, Math.min((this.h - 50) / (rows * H), (this.w - 108) / span(ship)));
    const headroom = Math.min(44, Math.max(0, this.h - rows * H * scale - 2));
    const centre = this.world(side, { x: span(ship) / 2, y: (rows / 2 - 1) * H - headroom / (2 * scale) });
    this.go({ ...centre, scale, rooms: side }, false);
  }
  // Keep both rails in view even when the two decks sit at different heights.
  crossing(ease = true) {
    const [a, b] = this.ships.map(v => -v.decks * H - 133);
    this.go({ x: this.bow + this.gap / 2, y: (a + b) / 2,
      scale: Math.min(this.w / (this.gap + 1670), this.h / (Math.abs(a - b) + 410)) }, ease);
  }
  focus(side: Side, row: number, ease = true) {
    const ship = this.ships[side];
    const scale = this.deck(side);
    const centre = this.world(side, { x: span(ship) / 2, y: (clamp(row, 0, ship.decks) - .5) * H });
    // A short screen has room for the requested deck and the one just above it.
    // Line both up beneath the alerts without shrinking the crew any further.
    if (this.deckInset) {
      const clear = Math.min(this.deckInset, this.h - 2 * H * scale);
      const shift = row > 0 ? Math.max(this.deckInset / 2, clear + 1.5 * H * scale - this.h / 2) : this.deckInset / 2;
      centre.y -= shift / scale;
    }
    // Follow the same column down a long ship, keeping the outermost room
    // fully visible. Coming from Sea or crossing vessels starts amidships.
    if (!this.whole && side === this.side) {
      const travel = Math.max(0, span(ship) / 2 + deckPadding - this.w / (2 * scale));
      centre.x = clamp(this.target.x, centre.x - travel, centre.x + travel);
    }
    this.go({ ...centre, scale, deck: this.deckInset ? clamp(row, 0, ship.decks) : undefined }, ease);
  }
  near(side: Side, point: Point, ease = true) {
    this.go({ ...this.world(side, point), scale: this.close }, ease);
  }
  /** The whole deck around a point: close enough to order, wide enough to see where to send someone. */
  around(side: Side, point: Point, ease = true) {
    // Someone at the end of the ship stands to one side of the picture, so it shows rooms rather than open water.
    const scale = this.deck(side), half = this.w / 2 / scale, wide = span(this.ships[side]);
    const x = half * 2 > wide + 2 * rim ? wide / 2 : clamp(point.x, half - rim, wide + rim - half);
    this.go({ ...this.world(side, { x, y: point.y - this.deckInset / (2 * scale) }), scale }, ease);
  }
  room(side: Side, bay: Bay, ease = true) {
    this.near(side, { x: (bay.col + .5) * W, y: (bay.row - .5) * H }, ease);
  }
  step(direction: 1 | -1, ease = true) {
    if (direction === 1 && this.whole) return this.focus(0, 0, ease);
    const f = this.target;
    const stops = [this.fit, this.deckScale, this.close, this.max];
    const scale = direction === 1 ? stops.find(s => s > f.scale + .0001) ?? this.max :
      stops.reverse().find(s => s < f.scale - .0001) ?? this.fit;
    this.go({ x: f.x, y: f.y, scale }, ease);
  }
  pan(dx: number, dy: number) {
    const { x, y, scale } = this.frame;
    this.go({ x: x - dx / scale, y: y - dy / scale, scale }, false);
  }
  pinch(factor: number, before: Point, after: Point) {
    const scale = clamp(this.scale * factor, this.fit, this.max);
    const anchor = this.world(0, this.local(0, before));
    this.go({ x: anchor.x - (after.x - this.w / 2) / scale,
      y: anchor.y - (after.y - this.h / 2) / scale, scale }, false);
  }
}
