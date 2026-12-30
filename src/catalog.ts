/**
 * The stories a voyage can meet (#48, #23). Data only: the rules are in `encounters.ts`, the placing in `story-deck.ts`.
 *
 * Every story lists two ordinary choices first, at least one of them free, then any special answers. A special
 * answer names what it `requires`: a trait, a piece of equipment, or a bond between two pirates aboard.
 *
 * To add a story: give it an id, the depths it fits and its choices. Indexes identify a choice in a saved voyage,
 * so append special answers after the ordinary ones and keep the order of existing entries.
 */
import type { Trait } from './combat';
import type { CharmId, WeaponId } from './equipment';

export type EncounterId = 'drowned-bell' | 'widows-passage' | 'lamplighter' | 'weeping-idol' | 'dead-mans-table' | 'drifting-tavern' | 'bone-shoal' | 'broken-mast';
export type Requirement =
  | { kind: 'trait'; trait: Exclude<Trait, 'None'> }
  | { kind: 'item'; item: WeaponId | CharmId }
  | { kind: 'bond' };
export interface Deal { gold: number; hull: number; morale: number }
export interface Choice extends Deal {
  /** In a special answer, `{who}` in the title and log becomes the pirate, pair or item used. */
  title: string; log: string;
  requires?: Requirement;
  /** Health each helping pirate pays. They must have more than this to offer their help. */
  toll?: number;
  /** What comes of it two stops on. It never costs gold or hull, so it can always be settled and never sinks a ship. */
  later?: Deal & { /** For the chart, before arriving. */ by: string; log: string; /** For the end of the voyage, if it did the crew good. */ gain?: string };
  /** How the voyage ends if this choice sinks the ship. Every choice that costs hull has one. */
  fatal?: string;
}
export interface Encounter {
  /** The place on the chart, in full and on a small marker. */
  place: string; short: string;
  /** Depths it may stand at: 1, 3, 4 or 5. A promise needs two stops to come true, and a repair needs a hurt ship. */
  depths: readonly number[];
  title: string; text: string; choices: Choice[];
}

export const encounters: Record<EncounterId, Encounter> = {
  'drowned-bell': { place: 'The Drowned Bell', short: 'Bell', depths: [1, 3, 4, 5], title: 'A debt to the deep', text: 'A bronze bell tolls beneath the waves. A soaked hand offers you a purse. “A little luck, captain. All it costs is a little courage.”', choices: [
    { title: 'Take the drowned gold', gold: 25, hull: 0, morale: -12, log: 'Took the drowned gold. The bell still rings in our dreams.' },
    { title: 'Give the dead their due', gold: -10, hull: 0, morale: 15, log: 'Paid our respects to the drowned. The crew stood a little taller.' },
    { title: 'Let {who} take the toll alone', gold: 15, hull: 0, morale: 0, toll: 25, requires: { kind: 'trait', trait: 'Witch-touched' }, log: '{who} answered the drowned bell and took its toll alone. The rest of us never heard it ring.' },
    { title: 'Have {who} shoot the bell loose', gold: 30, hull: -20, morale: 0, requires: { kind: 'trait', trait: 'Gunner' }, log: '{who} shot the drowned bell off its chain. We hauled up the bronze, and the wreck beneath clawed our keel.', fatal: 'The wreck beneath the drowned bell sank the Wayward' },
    { title: 'Send {who} down together', gold: 10, hull: 0, morale: 8, toll: 20, requires: { kind: 'bond' }, log: '{who} dived to the drowned bell on one line and came up together, half frozen, with silver in their fists.' },
  ] },
  'widows-passage': { place: 'Widow’s Passage', short: 'Widow', depths: [1, 3, 4, 5], title: 'The ferryman’s price', text: 'A boatman with no face blocks Widow’s Passage. “Pay for safe water,” he whispers, “or let your keel pay for you.”', choices: [
    { title: 'Pay the ferryman', gold: -20, hull: 20, morale: 8, log: 'Paid the faceless ferryman. He guided us through the teeth of the reef.' },
    { title: 'Run the haunted reef', gold: 20, hull: -18, morale: -10, log: 'Ran the haunted reef and plundered a wreck. The sea took its share.', fatal: 'The haunted reef claimed the Wayward' },
    { title: 'Let {who} tend the ferryman', gold: 0, hull: 10, morale: 5, toll: 30, requires: { kind: 'trait', trait: 'Mender' }, log: '{who} closed the ferryman’s old wounds and caught his chill doing it. He asked no coin for the safe water.' },
    { title: 'Mend the keel with the {who}', gold: 0, hull: 28, morale: -8, requires: { kind: 'item', item: 'shipwrights-knot' }, log: 'Hung the Wayward off the reef with the {who} and mended her keel all night. The crew has had warmer work.' },
  ] },
  lamplighter: { place: 'The Lamplighter', short: 'Lamplighter', depths: [1, 3], title: 'A light on loan', text: 'An old woman rows between floating lamps, lighting them for nobody. “Lend me coin for oil, captain. I pay back double, and then some.”', choices: [
    { title: 'Lend her the coin', gold: -15, hull: 0, morale: 0, later: { by: 'Lamplighter repays', gold: 40, hull: 0, morale: 0, log: 'A lamp drifted alongside with the lamplighter’s purse tied to it. She keeps her word.', gain: 'The lamplighter repaid her debt' }, log: 'Lent the lamplighter coin for oil. She bit every piece and smiled.' },
    { title: 'Row with her till dawn', gold: 0, hull: 0, morale: 10, log: 'Rowed with the lamplighter till dawn. The crew watched the lights and forgot the fog.' },
    { title: 'Have {who} light the lamps', gold: 30, hull: 0, morale: 0, toll: 20, requires: { kind: 'trait', trait: 'Witch-touched' }, log: '{who} lit every lamp to the horizon with bare hands. The lamplighter paid for each one.' },
  ] },
  'weeping-idol': { place: 'The Weeping Idol', short: 'Idol', depths: [1, 3, 4], title: 'Gold that weeps', text: 'A golden idol sits on a bare rock, weeping seawater. It is worth a small fortune. It is also looking at you.', choices: [
    { title: 'Bring it aboard', gold: 35, hull: 0, morale: 0, later: { by: 'Idol wakes', gold: 0, hull: 0, morale: -20, log: 'The weeping idol found its voice. Nobody slept, and by dawn it was gone.' }, log: 'Brought the weeping idol aboard. It is quiet, for now.' },
    { title: 'Row in and sink it', gold: 0, hull: -8, morale: 12, log: 'Rowed in close and sank the idol. The rock scraped us. The crew cheered all the same.', fatal: 'The idol’s rock opened the Wayward from below' },
    { title: 'Study it through the {who}', gold: 25, hull: 0, morale: -6, requires: { kind: 'item', item: 'witchglass' }, log: 'Saw through the {who} where the idol was hollow. We took what was inside and left it weeping.' },
    { title: 'Let {who} take a blade to it', gold: 20, hull: 0, morale: 0, toll: 20, requires: { kind: 'trait', trait: 'Cutthroat' }, log: '{who} cut the weeping idol up where it sat. We kept the gold and dropped the eyes over the side. They stung.' },
  ] },
  'dead-mans-table': { place: 'Dead Man’s Table', short: 'Dead Man', depths: [1, 3, 4], title: 'The dead captain deals', text: 'A dead captain sits at a card table on a sandbar. He keeps a chair free. “One hand, captain. I always pay my debts.”', choices: [
    { title: 'Lose with good grace', gold: -15, hull: 0, morale: 0, later: { by: 'Dead captain repays', gold: 0, hull: 35, morale: 0, log: 'The dead captain’s divers came up under our keel with hammers and tar. He pays his debts.', gain: 'The dead captain repaid his debt' }, log: 'Lost to the dead captain and thanked him for the game. He tipped his hat.' },
    { title: 'Cheat him and run', gold: 28, hull: -16, morale: 0, log: 'Cheated the dead captain at his own table. He put a ball through our stern.', fatal: 'The dead captain’s last shot sank the Wayward' },
    { title: 'Have {who} shoot out the lamp', gold: 14, hull: 0, morale: 6, toll: 20, requires: { kind: 'trait', trait: 'Gunner' }, log: '{who} shot out the lamp and won the scramble in the dark: a fistful of coins and a cracked rib.' },
  ] },
  'drifting-tavern': { place: 'The Drifting Tavern', short: 'Tavern', depths: [1, 3, 4, 5], title: 'Last orders', text: 'A tavern has slipped its pier and drifts past with every lamp lit. The casks are full. So is the till. Nobody is home.', choices: [
    { title: 'Open the casks', gold: 0, hull: -12, morale: 18, log: 'Opened the casks and sang all night. Nobody saw the tavern swing round and rake our side.', fatal: 'A drifting tavern stove in the Wayward' },
    { title: 'Empty the till', gold: 20, hull: 0, morale: -8, log: 'Emptied the till and left the casks. The crew looked back for a long time.' },
    { title: 'Send {who} in quietly', gold: 12, hull: 0, morale: 8, toll: 15, requires: { kind: 'bond' }, log: '{who} slipped in together and came back with coins, a cask and matching bruises. Somebody was home.' },
    { title: 'Have {who} clear the taproom', gold: 26, hull: 0, morale: 0, toll: 25, requires: { kind: 'trait', trait: 'Cutthroat' }, log: '{who} went into the drifting tavern alone. There was shouting, then there was none. The till came back, with a few new scars.' },
  ] },
  'bone-shoal': { place: 'Bone Shoal', short: 'Bone Shoal', depths: [3, 4, 5], title: 'Where the whales go', text: 'The ribs of a hundred whales stand out of the shallows like a ruined church. The bone is hard as oak. The wind in it sings.', choices: [
    { title: 'Patch the hull with bone', gold: 0, hull: 26, morale: -10, log: 'Patched the hull with whalebone. It hums at night.' },
    { title: 'Row in and sing along', gold: 0, hull: -10, morale: 14, log: 'Rowed in among the ribs and sang. Something very large sang back.', fatal: 'The great ribs of Bone Shoal holed the Wayward' },
    { title: 'Let {who} choose the bones', gold: 0, hull: 18, morale: 0, toll: 20, requires: { kind: 'trait', trait: 'Mender' }, log: '{who} stood waist deep all night, choosing sound bone. Our patches do not hum.' },
  ] },
  'broken-mast': { place: 'The Broken Mast', short: 'Broken Mast', depths: [3, 4, 5], title: 'Hands for hire', text: 'Three shipwrights cling to a broken mast with their tools and a sea chest. “We can mend her,” one calls, “or buy your longboat.”', choices: [
    { title: 'Hire the shipwrights', gold: -12, hull: 30, morale: 0, log: 'Hired the shipwrights off the broken mast. They hammered until dawn and asked for seconds.' },
    { title: 'Sell them the longboat', gold: 18, hull: -10, morale: 0, log: 'Sold the longboat to the shipwrights. It took a length of our rail with it.', fatal: 'The Wayward foundered as her longboat pulled away' },
    { title: 'Cut the mast up with {who}', gold: 10, hull: 14, morale: -8, requires: { kind: 'item', item: 'chainshot' }, log: 'Cut the broken mast up with {who}, right over their heads. They left the chest and the best of the timber.' },
  ] },
};
