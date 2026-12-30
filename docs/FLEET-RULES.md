# Fleet battle rules

The four approved hulls now run through the same combat engine as the voyage. `src/horizon/fleet.ts` stays the one place a layout is written down; [`src/plans.ts`](../src/plans.ts) reads it and tells the engine where a pirate can stand, how to walk there and what each space does.

| Hull | Columns × decks | Spaces | Crew |
| --- | --- | ---: | ---: |
| Kestrel · Sloop | 3 × 2 | 6 | 4 |
| Wayward · Brigantine | 4 × 3 | 12 | 6 |
| Tempest · Frigate | 5 × 4 | 20 | 10 |
| Crownfall · Galleon | 7 × 4 | 28 | 14 |

## Which rules a ship uses

A ship with a `hullClass` is a fleet hull. Without one it is the voyage ship, and every number, roll and sentence stays as it was: `npm run benchmark` prints the same results before and after this change.

A space has a condition when the ship holds a room for it (`ship.rooms[id]`). Every fleet space has one, the open deck included. The voyage ship's three deck positions do not.

## Spaces and routes

- A space id is `row × columns + column`. Row 0 is the open deck. Column 0 is the helm; the last column is the rail.
- Every column has a ladder. A step to any neighbour takes the same time, and a route is always a list of neighbours.
- Repeated spaces are separate rooms with their own names (Cannons 1, Cannons 2), damage, fire, water and capture.
- A hull has only what its plan shows. The Kestrel has no ward and no pumps; its crew bail by hand.

## Guns

- Each gun has its own load, target and crew. It loads only while somebody works it.
- One crewed gun loads at the full rate for its power. Each extra crewed gun adds half as much again to the ship's total, shared between them.
- The deck gun hits at 60% and loads in 75% of the time.
- A shot takes 0.7 seconds plus the gap ÷ 4500 to cross: 0.8 at the opening gap, 1.4 at the far edge. That is settled as it leaves the gun. Ward, dodge and bracing are decided when it lands.

## The helm and the gap

[`src/helm.ts`](../src/helm.ts) keeps one distance between the ships, rail to rail, in the units of `src/horizon/camera.ts`. It opens at 540, never drops below 80, and a ship gets away at 3000. Camera and screen never touch it.

| Order | What it does |
| --- | --- |
| Close | Pulls the gap in with all her thrust |
| Maintain | Cancels the other ship's push, up to her own thrust |
| Evade | Leaves the gap to the other ship and doubles her dodge, up to 30% |
| Disengage | Pushes the gap out with all her thrust |

- Thrust is 48 units a second × sails power ÷ 3 × the average condition of her sails and rigging. A captured or ruined station counts as none. No power or no canvas means no thrust, whoever is at the wheel. Oars ([#77](https://github.com/ch-leon/skeleton-crew/issues/77)) will add to the same sum.
- An order acts only while somebody is really working the helm. Otherwise the ship drifts: no thrust, no resistance and half her usual dodge.
- The order waits for the pirate it was given to. If anyone else takes the wheel it goes back to Maintain, at once, even while paused.
- A line can be thrown and used only within 600. It holds the ships together from the throw until it is gone: the gap can close but not open. A ship with someone at the wheel can cut it. Nobody cuts their own line while one of their own is coming home on it. [Boarding](#boarding) says what a lost line does to everyone.
- Reaching 3000 under a staffed Disengage ends the battle as `escaped`. If both are running, the one with more thrust got away. Nobody wins and nothing is paid. Anyone still on the wrong ship is listed in `helm.leftBehind` for [#78](https://github.com/ch-leon/skeleton-crew/issues/78). Sinking on the same tick counts first.
- The Black Fin follows the same rules. She holds her range, closes to 600 when she has a raider to send (1200 when she has not), and below 30% hull stops raiding, calls her people home and runs. She cuts every line that brings boarders over, but lets our people leave: while one of them is on the rope it holds her. If her helmsman falls, someone else takes the wheel.

## Crew

- One pirate does one job at a time: fire, then a breach, then bailing (no pumps aboard), then repairs below half condition, then the station, then lesser repairs, then resting.
- Breaches open only on the lowest deck.
- The hurt recover in the infirmary, or in the first bunk room on a hull without one.
- Nobody aboard a fleet hull mends a room without standing in it. The voyage raider still does.
- A raider sent to mend a station finishes it before anyone works it again. On a hull without pumps they also go and bail.
- Resting in the sick bay only heals once the room itself needs nothing.

## Boarding

Boarders walk to their own rail, cross, land on the other ship's rail and walk to their target. Recalled, they return the same way and go back to their post. [`src/parties.ts`](../src/parties.ts) holds the rules for a party ([#76](https://github.com/ch-leon/skeleton-crew/issues/76)); both ships follow them. A fitted harpoon is not needed.

**One line each.** Everyone ordered to board leaves their post and musters at the rail at once, each with their own target. The first to get there throws the hook, which takes 2 seconds to catch. After that the line stays for everybody with orders, those still walking up included.

- One person steps on every 0.9 seconds, three on the rope at most, 3 seconds to cross. People coming home go first and may use the same line.
- When the last one is off, the line comes in and the next hook takes 12 seconds to make ready. Coming home never waits for that: from the far rail a line is made fast at once.
- Calling one person back leaves the rest alone. If they were fixing the hook, the next at the rail takes it over with no time lost. With nobody there to take it, it is pulled back at no cost.
- No hook can be thrown from a rail that boarders have captured.

**A lost line.** It parts when a helm cuts it or the ships drift beyond 600.

| Where they are | What happens |
| --- | --- |
| On the rope, less than halfway | They turn back. A boarder goes to their post; someone coming home tries again |
| On the rope, halfway or further | They make it across |
| At the rail or walking to it | They wait for the next line. If their own ship cut it, the boarding is off and they go to their posts |

A cut costs the 12 seconds, and so does losing a line that had caught. A hook still in the air that falls short costs nothing. Someone who goes down on the rope is hauled to the nearer rail by the same halfway rule.

**Meeting them at the rail.** Each defender standing at the landing rail stops one boarder. That boarder stands and fights, and goes on to their target when nobody holds them. Told to stay at the rail instead, they hold it. Anyone beyond the number of defenders walks in. The way back over the rail is always open.

**The Black Fin's parties.** She sends whoever keeps her rail, and one more if she has a fit hand to spare (two more from a galleon). With her rail keeper down, another spare hand leads. None of them is ever her helmsman or her last gunner, and with nobody else to send she does not raid. They make for the gun nearest our rail and the helm. Once our line holds, she calls up to the same number of spare hands to her rail before anyone lands. A hook still in the air moves nobody, and those mustering for her own raid stay with it until we land.

**Warnings.** One warning covers a whole party from the moment it musters: how many, the rail and where they are going. Once aboard, they are counted by where they stand or where they are walking to. Nobody is counted twice.

**When the battle ends** with people on the other ship, `awayAtEnd` lists them for both sides. The winner's people are back aboard, the loser's are lost, and after an escape everyone is left behind. Someone on the rope belongs to the ship the halfway rule gives them.

## Orders to one person or a group

[`src/fleet/orders.ts`](../src/fleet/orders.ts) gives the orders and [`src/fleet/roster.ts`](../src/fleet/roster.ts) is the crew list to pick from ([#72](https://github.com/ch-leon/skeleton-crew/issues/72)).

- A group order is the same order given to each person in the order they were picked. It plays out exactly like giving them one by one.
- The orders are: go somewhere, go there and keep it as a post, back to posts, board, and come home. Each person gets a line saying what they do, or why not and what they go on doing instead. Nobody is swapped in.
- One person holds the wheel. The first who can go does; the rest stay and are told who has it. Two exceptions, where more may stand there but still only one steers: the helm's own poster may come back, by recall or from the enemy ship, and takes the wheel from whoever is covering; and anyone may join the fight while a boarder stands there. The answer and the preview say who is left over, and they stay until sent elsewhere.
- The answer to a boarding order says how many others are going the same way, not who goes first: that is whoever reaches the rail first.
- Elsewhere a crowd is allowed, with a warning: 2 can work at a gun or the rigging, 4 anywhere else. The rest help with fires and repairs, or wait.
- A boarding preview says why nobody can cross at this moment: range, a hook not ready, or a rail in enemy hands. Out of range the party still musters and waits.
- Back to posts breaks up no fight and no boarding party. A plain move does both. Come home also calls off a boarding that has not crossed yet, and leaves them where they are.
- A preview gives the same answers without changing anything, plus the spaces left empty and what that costs.
- Picking people, and dropping the selection, never starts or cancels a job.

## Checkpoints

`snapshotBattle` and `restoreBattle` ([`src/battle-save.ts`](../src/battle-save.ts)) keep a paused fleet battle under its own key and version, away from both voyage saves. Version 2 added the gap and both helms, version 3 the boarding lines and parties; older ones are refused. A restored battle plays on exactly as the original would. Anything that does not fit the hull is refused.

## Not decided here

Both sides sail with 180 hull and the opening loadouts in [`src/fleet-battle.ts`](../src/fleet-battle.ts) so that the rules can be tested. Balance between hull sizes belongs to [#81](https://github.com/ch-leon/skeleton-crew/issues/81).
