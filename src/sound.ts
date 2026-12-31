import type { Sfx } from './audio';
import type { Cue } from './cues';

/** Sound for one combat cue; each cue is read once, and its key guards against a second play. */
export function soundFor(cue: Cue): Sfx | null {
  switch (cue.kind) {
    case 'cannon': return 'cannon';
    case 'impact': return 'hull';
    case 'ward-hit': case 'ward-raised': return 'ward';
    case 'ward-break': case 'ward-felled': return 'ward-break';
    case 'curse': case 'ward-chant': return 'mutiny';
    case 'curse-broken': return 'heal';
    case 'ignite': return 'fire';
    case 'extinguish': case 'sealed': case 'smothered': return cue.ship === 'player' ? 'heal' : null;
    case 'hook': case 'harpoon': return 'hook';
    case 'harpoon-hit': return 'hull';
    case 'line-parted': case 'jam': return 'clash';
    case 'clash': return 'clash';
    case 'revolt': return 'mutiny';
    case 'bell': return cue.who ? 'coins' : null;
    default: return null;
  }
}
