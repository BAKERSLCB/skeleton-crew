import { H, W, type Bay, type Vessel } from './ships';

export interface Point { x: number; y: number }
export interface Frame extends Point { scale: number }
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const centre = (bay: Bay) => ({ x: (bay.col + .5) * W, y: (bay.row - .5) * H });

// x and y are always a world point at the centre of the viewport. A single
// projection drives both the picture and picking, including during transitions.
export class Lens {
  w = 1;
  h = 1;
  frame: Frame = { x: 0, y: 0, scale: 1 };
  private motion?: { from: Frame; to: Frame; start: number };
  constructor(public ship: Vessel) {}
  get span() { return this.ship.cols * W; }
  get top() { return -this.ship.rise; }
  get keel() { return this.ship.decks * H + 120; }
  get fit() {
    return Math.min((this.w - 10) / (this.span + 470), (this.h - 16) / (this.keel - this.top));
  }
  // Wide decks fit across a landscape screen. On narrow screens the row
  // stays pannable so that pirates can still be selected with a fingertip.
  get deckScale() {
    return Math.max(this.fit * 1.22, Math.min(this.h / 325,
      Math.max(this.w / (this.span + 128), Math.min(this.w / 790, .5))));
  }
  get close() { return Math.max(this.deckScale * 1.24, Math.min(this.w / 502, this.h / 256)); }
  get max() { return Math.max(this.close * 1.55, this.fit * 3.8); }
  get target() { return this.motion?.to ?? this.frame; }
  get moving() { return !!this.motion; }
  get whole() { return this.target.scale <= this.fit + .00001; }
  get canOrder() {
    return !this.moving && this.frame.scale >= Math.max(47 / H, Math.min(this.deckScale * .91, this.fit * 1.26));
  }
  get home(): Frame {
    return { x: this.span / 2, y: (this.top + this.keel) / 2, scale: this.fit };
  }
  resize(w: number, h: number) {
    if (w < 1 || h < 1 || (this.w === w && this.h === h)) return;
    const wasHome = this.w === 1 || this.whole;
    const before = this.target;
    const oldDeck = this.deckScale;
    const oldClose = this.close;
    this.w = w;
    this.h = h;
    let scale = before.scale;
    if (Math.abs(scale - oldDeck) < .001) scale = this.deckScale;
    if (Math.abs(scale - oldClose) < .001) scale = this.close;
    this.go(wasHome ? this.home : { ...before, scale }, false);
  }
  private bounded(f: Frame) {
    const scale = clamp(f.scale, this.fit, this.max);
    if (scale <= this.fit + .00001) return this.home;
    // On tall phones the whole ship can fit vertically even after zooming.
    // Leave room for sea below the keel so that Hold can still be centred.
    const dx = this.w / (2 * scale), dy = this.h / (2 * scale);
    return {
      scale,
      x: clamp(f.x, Math.min(W / 2, -235 + dx), Math.max(this.span - W / 2, this.span + 235 - dx)),
      y: clamp(f.y, Math.min(-H / 2, this.top - 26 + dy),
        Math.max((this.ship.decks - .5) * H, this.keel + 35 - dy)),
    };
  }
  go(f: Frame, ease = true) {
    const to = this.bounded(f);
    this.motion = ease ? { from: this.frame, to, start: performance.now() } : undefined;
    if (!ease) this.frame = to;
  }
  stop() { this.motion = undefined; }
  tick(now: number) {
    if (!this.motion) return;
    const { from, to, start } = this.motion;
    const t = clamp((now - start) / 225, 0, 1);
    const k = 1 - (1 - t) ** 3;
    const scale = from.scale + (to.scale - from.scale) * k;
    // Interpolating the projected centre keeps the tapped detail on a
    // straight path into the middle, even across large jumps in scale.
    const axis = (a: number, b: number) => (a * from.scale * (1 - k) + b * to.scale * k) / scale;
    this.frame = { x: axis(from.x, to.x), y: axis(from.y, to.y), scale };
    if (t === 1) { this.frame = to; this.stop(); }
  }
  deck(row: number, ease = true) {
    this.go({ x: this.target.x, y: (row - .5) * H, scale: this.deckScale }, ease);
  }
  focus(bay: Bay, ease = true) {
    this.go({ ...centre(bay), scale: this.close }, ease);
  }
  screen({ x, y }: Point): Point {
    const f = this.frame;
    return { x: (x - f.x) * f.scale + this.w / 2, y: (y - f.y) * f.scale + this.h / 2 };
  }
  world({ x, y }: Point): Point {
    const f = this.frame;
    return { x: (x - this.w / 2) / f.scale + f.x, y: (y - this.h / 2) / f.scale + f.y };
  }
  roomAt(p: Point): Bay | undefined {
    const col = Math.floor(p.x / W), row = Math.floor(p.y / H) + 1;
    if (col < 0 || col >= this.ship.cols || row < 0 || row > this.ship.decks) return;
    return this.ship.rooms[row * this.ship.cols + col];
  }
  pan(dx: number, dy: number) {
    const { x, y, scale } = this.frame;
    this.go({ x: x - dx / scale, y: y - dy / scale, scale }, false);
  }
  pinch(factor: number, before: Point, after: Point) {
    const anchor = this.world(before);
    const scale = clamp(this.frame.scale * factor, this.fit, this.max);
    this.go({ x: anchor.x - (after.x - this.w / 2) / scale,
      y: anchor.y - (after.y - this.h / 2) / scale, scale }, false);
  }
  step(direction: 1 | -1, ease = true) {
    const { x, y, scale } = this.target;
    if (direction === 1 && this.whole) {
      this.deck(Math.floor(this.ship.decks / 2), ease);
      return;
    }
    const stops = [this.fit, this.deckScale, this.close, this.max];
    const next = direction === 1 ? stops.find(s => s > scale + .0001) ?? this.max :
      stops.reverse().find(s => s < scale - .0001) ?? this.fit;
    this.go({ x, y, scale: next }, ease);
  }
}
