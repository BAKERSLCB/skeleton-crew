/** What the tuning of #81 is for, held by a few fixed fights. The tables behind it are in docs/FLEET-BALANCE.md. */
import { describe, expect, it } from 'vitest';
import type { HullId } from '../plans';
import { captain, play, type CaptainId } from './captains';
import { createCruise, setSail } from './cruise';
import { toBattle } from './cruise-battle';

/** The fight of one leg with the four people a voyage begins with, and chain shot aboard. Seeds under 10 share their dice in battle. */
const opening = (seed: number, hull: HullId, leg: number) => { const cruise = createCruise(seed, hull); cruise.leg = leg; cruise.loadout.ammunition = 'round'; setSail(cruise); return toBattle(cruise)!; };

describe('chain shot (#81)', () => {
  const last = (hull: HullId, id: CaptainId) => [11, 12, 13, 14, 15, 16].map(seed => play(opening(seed, hull, 6), captain(id)).record), won = (all: ReturnType<typeof last>) => all.filter(f => f.result === 'win').length;
  it('catches a ship that runs from round shot, and loses to her as the only shot', () => {
    const chain = last('frigate', 'chain-run'), round = last('frigate', 'round-run'), always = last('frigate', 'chain-all');
    expect(won(chain)).toBeGreaterThan(won(round)); expect(won(always)).toBeLessThan(won(chain));
  });
  it('sinks no ship sooner than round shot does', () => {
    for (const hull of ['sloop', 'frigate'] as const) { const [chain, round] = (['chain-all', 'answer'] as const).map(id => play(opening(12, hull, 1), captain(id)).record); expect(chain.seconds).toBeGreaterThan(round.seconds * 1.3); }
  });
});
