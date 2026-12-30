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
- A shot takes 0.9 seconds to cross. Ward, dodge and bracing are decided when it lands.

## Crew

- One pirate does one job at a time: fire, then a breach, then bailing (no pumps aboard), then repairs below half condition, then the station, then lesser repairs, then resting.
- Breaches open only on the lowest deck.
- The hurt recover in the infirmary, or in the first bunk room on a hull without one.
- Nobody aboard a fleet hull mends a room without standing in it. The voyage raider still does.
- A raider sent to mend a station finishes it before anyone works it again. On a hull without pumps they also go and bail.
- Resting in the sick bay only heals once the room itself needs nothing.

## Boarding

Boarders walk to their own rail, cross, land on the other ship's rail and walk to their target. Recalled, they return the same way and go back to their post. Warnings name the rail where a boarder lands and the space they are making for.

## Orders to one person or a group

[`src/fleet/orders.ts`](../src/fleet/orders.ts) gives the orders and [`src/fleet/roster.ts`](../src/fleet/roster.ts) is the crew list to pick from ([#72](https://github.com/ch-leon/skeleton-crew/issues/72)).

- A group order is the same order given to each person in the order they were picked. It plays out exactly like giving them one by one.
- The orders are: go somewhere, go there and keep it as a post, back to posts, board, and come home. Each person gets a line saying what they do, or why not and what they go on doing instead. Nobody is swapped in.
- One person holds the wheel. The first who can go does; the rest stay and are told who has it. Two exceptions, where more may stand there but still only one steers: the helm's own poster may come back, by recall or from the enemy ship, and takes the wheel from whoever is covering; and anyone may join the fight while a boarder stands there. The answer and the preview say who is left over, and they stay until sent elsewhere.
- Elsewhere a crowd is allowed, with a warning: 2 can work at a gun or the rigging, 4 anywhere else. The rest help with fires and repairs, or wait.
- Back to posts breaks up no fight and no boarding party. A plain move does both. Come home also calls off a boarding that has not crossed yet, and leaves them where they are.
- A preview gives the same answers without changing anything, plus the spaces left empty and what that costs.
- Picking people, and dropping the selection, never starts or cancels a job.

## Checkpoints

`snapshotBattle` and `restoreBattle` ([`src/battle-save.ts`](../src/battle-save.ts)) keep a paused fleet battle under its own key and version, away from both voyage saves. A restored battle plays on exactly as the original would. Anything that does not fit the hull is refused.

## Not decided here

Both sides sail with 180 hull and the opening loadouts in [`src/fleet-battle.ts`](../src/fleet-battle.ts) so that the rules can be tested. Balance between hull sizes belongs to [#81](https://github.com/ch-leon/skeleton-crew/issues/81).
