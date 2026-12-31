/**
 * When the battle has to be drawn (#35). A running battle is drawn every frame. A paused one is a still picture:
 * it is drawn after something changed it, or when the surface it is drawn on is no longer the one it was made for.
 */
export class Repaint {
  private due = true;
  private surface = '';
  /** An order, a selection, a panel or a lost canvas: anything the surface does not show. */
  request() { this.due = true; }
  needed(running: boolean, surface: string) { return running || this.due || surface !== this.surface; }
  drawn(surface: string) { this.due = false; this.surface = surface; }
}
