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
- A hook can be thrown and a pirate can cross only within 600. Beyond that a hook lets go and its owner waits at the rail, someone on the rope turns back, and someone retreating waits at the enemy rail. A boarder waiting for range gives up the hook to anyone who wants to come home.
- A hook that is biting or a pirate on the rope holds the ships together: the gap can close but not open. A ship with someone at the wheel can cut it. That costs the boarders their 12 second hook cooldown. A ship that cuts her own biting hook has called that boarder off, and they go back to their post; if the other ship cuts it, they wait at the rail to throw again. Nobody cuts a line that is bringing their own crew home.
- Reaching 3000 under a staffed Disengage ends the battle as `escaped`. If both are running, the one with more thrust got away. Nobody wins and nothing is paid. Anyone still on the wrong ship is listed in `helm.leftBehind` for [#78](https://github.com/ch-leon/skeleton-crew/issues/78). Sinking on the same tick counts first.
- The Black Fin follows the same rules. She holds her range, closes to 600 when she has a raider to send (1200 when she has not), and below 30% hull stops raiding, calls her people home and runs. She cuts every line that brings a boarder over, but lets our people leave: their crossing holds her until they land. If her helmsman falls, someone else takes the wheel.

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

`snapshotBattle` and `restoreBattle` ([`src/battle-save.ts`](../src/battle-save.ts)) keep a paused fleet battle under its own key and version, away from both voyage saves. Version 2 adds the gap and both helms; version 1 is refused. A restored battle plays on exactly as the original would. Anything that does not fit the hull is refused. A battle in a [fleet cruise](FLEET-CRUISE.md) also carries its id and what each pirate has been through; one without them still loads.

## Not decided here

Both sides sail with 180 hull and the opening loadouts in [`src/fleet-battle.ts`](../src/fleet-battle.ts) so that the rules can be tested. Balance between hull sizes belongs to [#81](https://github.com/ch-leon/skeleton-crew/issues/81).
