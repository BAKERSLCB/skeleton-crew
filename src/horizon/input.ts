import type { Camera, Point, Side } from './camera';

const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

interface Stroke {
  start: Point; time: number; dragged: boolean;
  whole: boolean; side: Side; row: number; canSwipe: boolean;
}

export function gestures(canvas: HTMLCanvasElement, lens: () => Camera, pick: (p: Point) => void,
  moved: () => void, quiet: () => boolean, press?: (p: Point | null) => void) {
  const fingers = new Map<number, Point>();
  let stroke: Stroke | undefined;
  const local = (e: MouseEvent) => {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0 || fingers.size >= 2) return;
    canvas.setPointerCapture(e.pointerId);
    const cam = lens(), start = local(e);
    // Once another finger joins, this contact can neither tap nor swipe,
    // even if one finger continues dragging after the other lifts.
    stroke = fingers.size || cam.moving ? undefined : {
      start, time: e.timeStamp, dragged: false, whole: cam.whole, side: cam.side,
      row: cam.row, canSwipe: cam.scale <= cam.deckScale * 1.08,
    };
    fingers.set(e.pointerId, start);
    press?.(stroke?.start ?? null);
  });
  function move(e: PointerEvent) {
    const before = fingers.get(e.pointerId);
    if (!before) return;
    const pos = local(e);
    if (pos.x === before.x && pos.y === before.y) return;
    if (stroke) {
      if (!stroke.dragged && distance(stroke.start, pos) < (e.pointerType === 'touch' ? 10 : 7)) return;
      if (!stroke.dragged) press?.(null);
      stroke.dragged = true;
    }
    const other = [...fingers.entries()].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      const d = distance(before, other);
      if (d >= 5) lens().pinch(distance(pos, other) / d, midpoint(before, other), midpoint(pos, other));
    } else lens().pan(pos.x - before.x, pos.y - before.y);
    fingers.set(e.pointerId, pos);
    moved();
  }
  canvas.addEventListener('pointermove', move);

  function release(e: PointerEvent) {
    if (e.type === 'pointerup') move(e);
    if (!fingers.delete(e.pointerId)) return;
    const path = stroke;
    stroke = undefined;
    press?.(null);
    if (!path || e.type !== 'pointerup' || lens().moving) return;
    if (!path.dragged) return pick(path.start);

    const end = local(e), dx = end.x - path.start.x, dy = end.y - path.start.y;
    const ms = e.timeStamp - path.time;
    const target = dx < 0 ? 1 : 0;
    const cam = lens();
    // Only a deliberate, fast horizontal stroke towards the other vessel.
    // Slower drags and every close-up remain free pans.
    if (path.canSwipe && (path.whole || target !== path.side) && ms <= 400 &&
      Math.abs(dx) >= Math.max(96, .18 * cam.w, .48 * ms, 2 * Math.abs(dy))) {
      cam.focus(target, path.row, !quiet());
      moved();
    }
  }
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    canvas.addEventListener(event, release);

  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    stroke = undefined;
    press?.(null);
    const cam = lens(), p = local(e);
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? cam.h : 1;
    if (e.ctrlKey || e.metaKey || (!e.shiftKey && Math.abs(e.deltaX) < 1 && Math.abs(e.deltaY) >= 40))
      cam.pinch(Math.exp(-e.deltaY * unit * .006), p, p);
    else cam.pan(-(e.shiftKey ? e.deltaY : e.deltaX) * unit, -(e.shiftKey ? 0 : e.deltaY) * unit);
    moved();
  }, { passive: false });

  return Object.assign(() => { fingers.clear(); stroke = undefined; press?.(null); }, { held: () => fingers.size > 0 });
}
