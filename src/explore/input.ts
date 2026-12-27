import type { Lens, Point } from './camera';

const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// A gesture stays a gesture until the last finger lifts. A second contact,
// a drag or a browser cancellation can never end in a movement order.
export function gestures(canvas: HTMLCanvasElement, lens: () => Lens, pick: (p: Point) => void, moved: () => void) {
  const fingers = new Map<number, Point>();
  let origin: Point | null = null;
  const local = (e: MouseEvent) => {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0 || fingers.size >= 2) return;
    canvas.setPointerCapture(e.pointerId);
    const pos = local(e);
    origin = fingers.size === 0 && !lens().moving ? pos : null;
    fingers.set(e.pointerId, pos);
  });
  canvas.addEventListener('pointermove', e => {
    const before = fingers.get(e.pointerId);
    if (!before) return;
    const pos = local(e);
    if (origin && distance(origin, pos) < 7) return;
    origin = null;
    const other = [...fingers.entries()].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      const d = distance(before, other);
      if (d >= 5) lens().pinch(distance(pos, other) / d, midpoint(before, other), midpoint(pos, other));
    } else lens().pan(pos.x - before.x, pos.y - before.y);
    fingers.set(e.pointerId, pos);
    moved();
  });
  function release(e: PointerEvent) {
    if (!fingers.delete(e.pointerId)) return;
    const start = origin;
    origin = null;
    if (start && !fingers.size && e.type === 'pointerup' && distance(start, local(e)) < 7) pick(start);
  }
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    canvas.addEventListener(event, release);
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const cam = lens();
    const p = local(e);
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? cam.h : 1;
    if (e.ctrlKey || e.metaKey || (!e.shiftKey && Math.abs(e.deltaX) < 1 && Math.abs(e.deltaY) >= 40))
      cam.pinch(Math.exp(-e.deltaY * unit * .006), p, p);
    else cam.pan(-(e.shiftKey ? e.deltaY : e.deltaX) * unit, -(e.shiftKey ? 0 : e.deltaY) * unit);
    moved();
  }, { passive: false });
  return () => { fingers.clear(); origin = null; };
}
