import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCombat, makeShip, seeded, step } from './combat';
import { drawBattle } from './render';
import { Repaint } from './repaint';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

/** The battle canvas, counting every call the renderer makes on it. */
function counting() {
  const seen = { calls: 0 };
  const ctx = new Proxy({}, { get: (_, key) => (...args: unknown[]) => { seen.calls++; return key === 'measureText' ? { width: String(args[0]).length * 6 } : { addColorStop() {} }; }, set: () => true });
  return { seen, canvas: { getBoundingClientRect: () => ({ width: 667, height: 117 }), getContext: () => ctx } as unknown as HTMLCanvasElement };
}

describe('drawing a battle only when it changes (#35)', () => {
  it('draws a running battle every frame, a paused one once, and again only when asked or when its surface changes', () => {
    vi.stubGlobal('window', { devicePixelRatio: 2 });
    const c = createCombat(makeShip(), false, seeded(3)), repaint = new Repaint(), { seen, canvas } = counting();
    let surface = '667x117@2 false 0';
    /** How many of `frames` animation frames drew the battle, as the app decides it. */
    const play = (frames: number) => {
      let drawn = 0;
      for (let i = 0; i < frames; i++) {
        if (!c.paused) step(c, .1);
        if (repaint.needed(!c.paused, surface)) { drawBattle(canvas, c, null, false); repaint.drawn(surface); drawn++; }
      }
      return drawn;
    };
    c.paused = false; expect(play(20)).toBe(20);
    c.paused = true; repaint.request(); expect(play(1)).toBe(1);
    seen.calls = 0; expect(play(180)).toBe(0); expect(seen.calls).toBe(0);
    repaint.request(); expect(play(180)).toBe(1); expect(seen.calls).toBeGreaterThan(100);
    for (const next of ['844x160@2 false 0', '844x160@3 false 0', '844x160@3 true 0', '844x160@3 true 1']) { surface = next; expect(play(60)).toBe(1); }
    c.paused = false; expect(play(20)).toBe(20);
  });

  it('counts a painting that arrives late, because a plain drawing stood in for it until then', async () => {
    const made: { onload?: () => void }[] = [];
    vi.stubGlobal('Image', class { complete = false; naturalWidth = 0; src = ''; onload?: () => void; constructor() { made.push(this); } });
    vi.resetModules();
    const art = await import('./battle-art');
    expect(art.drawFlameArt({} as CanvasRenderingContext2D, 0, 0, 20, 0)).toBe(false);
    expect(art.artLoaded()).toBe(0); expect(made).toHaveLength(1);
    made[0].onload!(); expect(art.artLoaded()).toBe(1);
  });
});
