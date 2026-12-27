import { column, deck } from '../locations';
import { Camera as Pan } from '../decks/camera';
import { H, W } from '../decks/broadside';
import type { Box } from '../render';
import type { Camera } from './battle';

export const deckNames = ['Top deck', 'Gun deck', 'Hold'];
// The simulation numbers from the bow. The player ship faces right,
// the opponent left. The six IDs remain unchanged under every transform.
export function place(enemy: boolean, index: number) {
  return { col: enemy ? column(index) : 2 - column(index), row: deck(index) };
}
export class Lens extends Pan {
  portrait = false;
  get fit() {
    return Math.max(47 / H, this.portrait ? super.fit : Math.min((this.w - 168) / 1820, this.h / 714));
  }
  get floor() {
    return Math.min((this.w - (this.portrait ? 0 : 150)) / 478, this.h / 245);
  }
  get homeY() {
    // Do not lose the top 44px target to a fractional clip on short screens.
    return Math.min(this.portrait ? super.homeY : 120, this.h / (2 * this.fit) - H);
  }
  get max() {
    return Math.max(this.floor * 1.5, this.fit * 2.4);
  }
  resize(w: number, h: number, bottomControls: boolean) {
    const height = bottomControls ? h - 56 : h;
    if (this.w === w && height === this.h && this.portrait === bottomControls) return;
    this.portrait = bottomControls;
    this.reset(w, Math.max(height, 1));
  }
  jump(deck: number, column?: number) {
    // Jump to the chosen deck on the same part of the hull.
    const x = column === undefined ? this.x : (column + 0.5) * W;
    this.scale = this.floor;
    this.x = x;
    this.y = (deck - 0.5) * H;
    this.limit();
  }
  fitShip() {
    this.x = 675;
    this.y = this.homeY;
    this.scale = this.fit;
  }
}
// Both ships have an anchor for the other end of projectiles and boarding
// ropes. Only the two-ship sea view exposes both sets of commands.
export function stackShips(w: number, h: number, expanded: boolean) {
  // Three 44px targets with a 3px gutter need 141px per ship.
  return (w < h || w < 450) && (!expanded || h >= 282);
}
export function layout(camera: Camera, w: number, h: number, lens: Lens, now: number, expanded = false): Box[] {
  const twin = camera === 'sea',
    stack = twin && stackShips(w, h, expanded);
  const cw = twin && !stack ? w / 2 : w,
    ch = stack ? h / 2 : h;
  const { left, top, scale } = lens.frame(now);
  const dx = twin ? Math.max(expanded ? 47 / W : 0, Math.min(cw / 1820, ch / 714)) : scale;
  const dy = twin ? Math.max(47 / H, dx) : scale;
  function sideBoxes(enemy: boolean, start: number, length: number): Box[] {
    const shift = enemy ? 1 : 0;
    const side = enemy ? 'enemy' : 'player';
    const x = twin
      ? cw / 2 - 675 * dx + (stack ? 0 : shift * cw)
      : side === camera
        ? left
        : enemy
          ? w + 100
          : -W * 3 * dx - 100;
    const y = twin ? ch / 2 - (expanded ? 110 : 120) * dy + (stack ? shift * ch : 0) : top;
    return Array.from({ length }, (_, offset) => {
      const index = start + offset;
      const { col, row } = place(enemy, index);
      return {
        index,
        enemy,
        x: x + col * W * dx,
        y: y + row * H * dy,
        w: W * dx - 3,
        h: H * dy - 3,
        crewTargets: [],
      };
    });
  }
  // Preserve shot, capture and room indices in the first twelve slots.
  const boxes = [...sideBoxes(false, 0, 6), ...sideBoxes(true, 0, 6)];
  if (expanded) boxes.push(...sideBoxes(false, 6, 3), ...sideBoxes(true, 6, 3));
  return boxes;
}
// Exclude the deck and zoom rails before deciding whether a room still
// provides a full touch target. A sliver behind a control gets no tab stop.
export function touchArea(b: Box, w: number, h: number, left = 0, right = w) {
  const x = Math.max(left, b.x), y = Math.max(0, b.y);
  const width = Math.min(right, b.x + b.w) - x;
  const height = Math.min(h, b.y + b.h) - y;
  return width >= 43.99 && height >= 43.99 ? { x, y, width, height } : null;
}
