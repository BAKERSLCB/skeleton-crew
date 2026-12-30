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
- The Black Fin follows the same rules. What she orders is in [her plan](#the-black-fins-plan). She cuts lines only when she runs, and then every line that brings a boarder over, but she lets our people leave: their crossing holds her until they land. If her helmsman falls, someone else takes the wheel.

## The Black Fin's plan

[`src/rival.ts`](../src/rival.ts) is her captain ([#80](https://github.com/ch-leon/skeleton-crew/issues/80)) and [`src/rival-crew.ts`](../src/rival-crew.ts) says where her people belong. She decides every 2 seconds, from the battle alone. The camera, the facing of a ship and the size of the screen never reach her.

| Plan | Helm | People | Guns aim at |
| --- | --- | --- | --- |
| Stand off | Pulls away inside 800 until 1100, comes back beyond 1800 until 1500, otherwise evades | Wheel and every gun | Any room, evenly |
| Board | Closes to 600, then on to 360, then holds | Wheel, one in three at the rail (3 at most), one gun | Our sails, helm and rail |
| Run | Pulls away with three points in her sails | Wheel and one gun | Any room, evenly |

- **Choosing.** Below 30% hull she runs. Otherwise she boards a smaller company that she can catch, and stands off from anyone else.
- **Keeping to it.** A plan stands until it has made no progress for 24 seconds, and each change makes the next one 12 seconds slower. Closing or opening by 40 counts as progress. So does a raid under way, or a gun working out of hook range. A raid that cannot close becomes a stand-off. A stand-off pinned in hook range becomes a raid if she has the hands. If she cannot get clear when she runs, she turns and fights.
- **Power.** Six points: guns 2, ward 1, sails 2, pumps 1, whichever way she fights. The plans differ in where her people stand.
- **Boarding.** Only from hook range, with a sound rail and a fit pirate standing at it. One goes at a time. The hook's 2 seconds, the crossing's 3 and the 12 second cooldown are ours too.
- **Repairs.** Whoever goes to a fire, a leak, a repair or a boarder leaves their station empty and nobody is moved up behind them. The nearest goes, and the helmsman last. At most one in three mend at once. The helm comes first, then what the plan needs: sails to board or run, guns to stand off. A job is kept until it is done, and only something more urgent takes anyone off it.
- **Losing the means.** With her sails down or nobody steering she stops where she is. Nothing moves her but a hand at the wheel and mended rigging.

### Where she differs from us, on purpose

- She knows at once which of our guns are manned, and raids those first. We have to look at her decks, or post a lookout to have the empty stations named.
- She steers and mends by rule, and thinks only every 2 seconds. We can pause at any moment.
- Her guns choose a room about 4 seconds before they fire, and we are told which. Ours give no warning.
- She always keeps somebody aboard. With three in five of her company fit or fewer, she sends nobody else.
- She has no sick bay, so her hurt do not recover.
- She sends one raider at a time. We may send as many as we like, though they still queue for the hook.

### What was there before, and what was measured

Before this, the Black Fin held her range, came to 600 whenever she could spare a raider, and sent whoever kept the rail over alone. The voyage's opener of two defenders was tried on the fleet hulls as well, 20 fights to a pairing against a ship that gave no orders. It lost every one, and nobody was at her wheel for 39 to 74% of the fight: two people cannot steer, load, mend and raid, and soon one of them is down. So the voyage keeps its two and a fleet hull sails with the full company on its plan. A company of two will never raid.

The full company was better but had no intent. It beat a ship that gave no orders only from a Frigate, against a Kestrel (13 of 20) or a Wayward (3 of 20). One to three raiders landed in fights of three to seven minutes, and nothing showed what she wanted.

The new plans were played 12 times in each of the 16 pairings, with a scripted captain who tends fires, leaks and boarders:

| Against her | Result over the 16 |
| --- | --- |
| Close in and shoot her guns | Never lost. Won most fights in every hull but the Kestrel, from which she got away. |
| Evade and shoot her guns | Lost 9 of 192, all to her Frigate. She usually got away in the end. |
| Hold range and shoot her guns | Won or drew off, but a Kestrel or Wayward loses about four in ten to her Frigate |
| Shoot only her sails, all fight | Slows her, and leaves her guns whole: a Kestrel or Wayward nearly always loses to her Frigate |

Three points in her guns were tried first. Then a Wayward lost to her Frigate whatever it did, unless it closed at once.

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

`snapshotBattle` and `restoreBattle` ([`src/battle-save.ts`](../src/battle-save.ts)) keep a paused fleet battle under its own key and version, away from both voyage saves. Version 2 adds the gap and both helms; version 1 is refused. The Black Fin's plan is an optional part of version 2: a battle saved without one loads as it is, and she makes a plan from where things stand. A restored battle plays on exactly as the original would. Anything that does not fit the hull is refused.

## Not decided here

Both sides sail with 180 hull and the opening loadouts in [`src/fleet-battle.ts`](../src/fleet-battle.ts) so that the rules can be tested. Balance between hull sizes belongs to [#81](https://github.com/ch-leon/skeleton-crew/issues/81).
