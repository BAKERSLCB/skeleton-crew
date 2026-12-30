import { expect, it } from 'vitest';
import { Keep } from './keep';

const shelf = () => { const kept = new Map<string, string>(); return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } } as unknown as Storage; };
it('leaves a save alone once another tab has moved it on, until the captain claims it', () => {
  const shared = shelf(), old = new Keep('k', () => shared), fresh = new Keep('k', () => shared);
  expect(old.read()).toBeNull(); expect(old.write('one')).toBe(true);
  expect(fresh.read()).toBe('one'); expect(fresh.write('two')).toBe(true);
  expect(old.current).toBe(false); expect(old.write('stale')).toBe(false); expect(old.write(null)).toBe(false);
  expect(shared.getItem('k')).toBe('two');
  expect(old.peek()).toBe('two'); expect(old.current).toBe(false);
  old.claim(); expect(old.write(null)).toBe(true); expect(shared.getItem('k')).toBeNull();
});
it('does not take a save over just by looking at it', () => {
  const shared = shelf(), playing = new Keep('k', () => shared), looking = new Keep('k', () => shared);
  playing.read(); playing.write('{"a":1,"b":2}');
  looking.read(); looking.opened('{"b":2,"a":1}');
  expect(looking.write('{"b":2,"a":1}')).toBe(true); expect(playing.write('{"a":2}')).toBe(true);
  expect(looking.write('{"b":3}')).toBe(false); expect(shared.getItem('k')).toBe('{"a":2}');
});
it('plays on when storage is blocked', () => {
  const blocked = new Keep('k', () => { throw new Error('blocked'); });
  expect(blocked.read()).toBeNull(); expect(blocked.peek()).toBeNull(); expect(blocked.write('x')).toBe(true);
});
