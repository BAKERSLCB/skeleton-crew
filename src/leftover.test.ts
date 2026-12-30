import { describe, expect, it, vi } from 'vitest';
import { ignoreLeftovers, LEFTOVER_MS } from './leftover';

describe('a tap left over from the last screen', () => {
  it('reaches nothing on the new one, and the next real tap does', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000), screen = new EventTarget(), taken: number[] = [];
    ignoreLeftovers(screen); screen.addEventListener('click', event => taken.push(event.timeStamp));
    const tap = (time: number) => { const event = new Event('click', { cancelable: true }); Object.defineProperty(event, 'timeStamp', { value: time }); screen.dispatchEvent(event); return event.defaultPrevented; };
    // A tap can even be older than the screen, when the phone was too busy to deliver it.
    expect([900, 1000, 1000 + LEFTOVER_MS - 1].map(tap)).toEqual([true, true, true]); expect(taken).toEqual([]);
    expect(tap(1000 + LEFTOVER_MS)).toBe(false); expect(tap(9000)).toBe(false); expect(taken).toEqual([1000 + LEFTOVER_MS, 9000]);
    now.mockRestore();
  });
});
