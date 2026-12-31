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
- The mounts of the open deck can be refitted; see [Deck mounts](#deck-mounts). Everything else is fixed.
- Every column has a ladder. A step to any neighbour takes the same time, and a route is always a list of neighbours.
- Repeated spaces are separate rooms with their own names (Cannons 1, Cannons 2), damage, fire, water and capture.
- A hull has only what its plan shows. The Kestrel has no ward and no pumps; its crew bail by hand.

## Guns

- Each gun has its own load, target and crew. It loads only while somebody works it.
- One crewed gun loads at the full rate for its power. Each extra crewed gun adds half as much again to the ship's total, shared between them.
- The deck gun hits at 60% and loads in 75% of the time.
- A shot takes 0.7 seconds plus the gap ÷ 4500 to cross: 0.8 at 540, 1.4 at the far edge. That is settled as it leaves the gun. Ward, dodge and bracing are decided when it lands.

- A ship that owns chain shot has `ammo` set to `round` or `chain` ([`src/ammo.ts`](../src/ammo.ts)), and `setAmmo` changes it for her next shots. Any gun can be aimed at a rigging bay like at any other room.

| A clean hit, against the same gun's round shot | Hull | Rigging bay | Other rooms |
| --- | ---: | ---: | ---: |
| Round shot | 1 | 1 | 1 |
| Chain shot | 0.6 | 3 | ½ |

A cannon's round shot takes 20 off a rigging bay, so it tears whole canvas in two hits and carries it away in five. Chain takes 60: one and two. The ward takes its share first, the same number of points off either ball, so chain loses more to it. With one gun against a working ward, chain does a little over half of round shot's damage to her hull and nearly three times to her canvas. Her crew sews 3 health a second in between. So chain is for keeping her from getting away, and round shot still sinks her ([measured](FLEET-BALANCE.md)).

## Sails and canvas

[`src/sails.ts`](../src/sails.ts) is the one account of either ship's sails ([#74](https://github.com/BAKERSLCB/skeleton-crew/issues/74)). The health of a rigging bay is the health of its canvas, so a hit there is counted once.

| Canvas | Health of the bay | |
| --- | --- | --- |
| Sound | 70 or more | Pulls by its health. Holes can be mended completely |
| Torn | 20 to 70 | Pulls by its health. Can be mended to 70 |
| Lost | under 20 | Pulls nothing. Can be mended to 70 |
| Patched | 70, after tearing | As good as it gets until harbour |

- Each bay counts by the masts it works: one bay works every mast on Kestrel, Wayward and Tempest. On Crownfall the stern bay works one mast and the forward bay three.
- The winch in the Sails room below scales the result. Wrecked, flooded or taken, it still leaves half: they haul by hand. Kestrel has no winch and loses nothing by it.
- That one number is the thrust and the dodge. No canvas means neither. Bays held by boarders pull nothing until they are won back.
- Someone has to walk to the bay and work there: 3 health a second, the same as any repair. Whoever is at the rigging mends before standing by. Both crews stop at the limit and go back to work. `Ship.patched` lists the bays that tore. Every battle opens in harbour trim, so nothing carries over yet.
- **Her sails** in the Aim row, or a tap on her canvas from Sea, aims at a rigging bay: the one that pulls most, then the next. It is an ordinary shot at that bay.
- The Black Fin's power is in [her plan](#the-black-fins-plan): two points in the sails when she fights, three when she runs.

## Oars

[`src/oars.ts`](../src/oars.ts) is the one account of either ship's rowing ([#77](https://github.com/BAKERSLCB/skeleton-crew/issues/77)). A bank is an Oars bay in the hold. Tempest has room for one and Crownfall for two. Kestrel and Wayward have none, and `oarSpace` says why.

- `Ship.oars` says which banks are fitted. Without it every bank on the plan is. With it, a bank it leaves out has no oars, as in a `Look`. A bank without oars is an Empty hold: people can stand there or walk through, and nothing else.
- Each bank seats two, the first two in the order every station uses: its own poster, then by id. Anyone else waits. Only people at a seat with nothing more urgent to do count, so a fight, a fire, a breach or a bank below half condition stops the oars. Nobody rows in the step in which they mend.
- What they make is added to the thrust of the sails. It takes no power and gives no dodge. Without somebody at the wheel it moves nothing.

| Fresh rowers, sound benches | Tempest | Crownfall |
| --- | ---: | ---: |
| One rower | 20% of full sail | 12½% |
| One full bank | 40% (19 units a second) | 25% |
| Two full banks | | 40% |

- The better bank counts in full and the second for six tenths of it. Damage and water take their share of a bank. A captured bank makes nothing.
- Rowing wears people out in 60 seconds and anything else rests them in 40. Worn out, they pull at 40%. Low spirits slow them as well. Being tired does no harm and slows no other work. `Pirate.fatigue` keeps it, and every battle opens with everyone rested.
- They tire only while the helm has a use for them: closing, pulling away, or holding range against a push. Under Evade, holding still or lying as close as possible, they rest at the oars.
- The Black Fin sends spare hands to her oars when all her canvas is gone and she is closing or pulling away. Nobody leaves the wheel, a gun, a harpoon, the rigging or the rail for it, and fires come first. They go back when she has canvas again or stops.

## Deck mounts

The mounts are the open-deck bays the plan shows with a deck gun or a harpoon ([#75](https://github.com/BAKERSLCB/skeleton-crew/issues/75)): one on Kestrel, two on Wayward, three on Tempest and four on Crownfall. The helm and the rigging are never mounts.

- `Ship.mounts` says what stands on each: `deckgun`, `harpoon` or `empty`. A bay it leaves out keeps the fitting on the plan. Anything else is refused.
- `planOf` returns the plan as fitted, so guns, names, stations, duties, repairs and checkpoints all follow it. Guns and harpoons are known by their bay.
- No fitting changes a walk. Boarders muster and land at the rail, the last bay, whatever is there.
- Nobody opens a battle posted to an empty mount except at the rail, whether the ship was refitted for this battle or came that way. Someone whose place has gone takes the first post nobody has; someone without a post takes what a ship built that way would give them. There are more mounts than hands on the larger hulls: a gun or harpoon without anyone at it does nothing.

## Harpoons

[`src/harpoon.ts`](../src/harpoon.ts) runs them, for either ship.

- A harpoon loads in 14 seconds while somebody works it. It takes no power. `fireHarpoon` is an order; it never shoots by itself.
- It reaches 1300. The iron flies as long as a ball would, can be dodged, does no damage and is not stopped by the ward.
- When it bites, neither ship can open the gap. Someone at the mount winds in at 20 units a second, and each further crewed harpoon adds half as much. The other ship's sails work against that. With nobody there the line holds but does not wind. When only that closes the gap under Maintain, the helm says so instead of calling the other ship faster.
- Nobody crosses on it. Boarding still takes the hook, within 600.
- A line ends in one of four ways: four unbroken seconds of cutting at the held ship's helm, the owner letting go (`releaseHarpoon`, which needs nobody there), the mount captured or below half condition, or 25 seconds. Then it loads again from nothing.
- The helmsman goes on steering while cutting. A fire, a fight or a change of hands at the wheel stops the cutting, and it has to be ordered again. The order counts for whoever has the wheel at that moment, even while paused. Several lines are cut one after another, the oldest first.
- When the Black Fin shoots hers is in [her plan](#the-black-fins-plan). While whoever keeps a harpoon is off raiding or down, someone who has no gun, harpoon or place in the plan stands in.

## The helm and the gap

[`src/helm.ts`](../src/helm.ts) keeps one distance between the ships, rail to rail, in the units of `src/horizon/camera.ts`. A single fight opens at 1200. A voyage battle opens at 900 when she means to board and at 540 when she stands off ([why](FLEET-BALANCE.md#where-a-voyage-battle-opens)). The gap never drops below 80, and a ship gets away at 3000. Camera and screen never touch it.

| Order | What it does |
| --- | --- |
| Close | Pulls the gap in with all her thrust |
| Maintain | Cancels the other ship's push, up to her own thrust |
| Evade | Leaves the gap to the other ship and doubles her dodge, up to 30% |
| Disengage | Pushes the gap out with all her thrust |

- Thrust is 48 units a second × sails power ÷ 3 × [the state of her sails](#sails-and-canvas). No power or no canvas means none from the sails, whoever is at the wheel. [Oars](#oars) add to the same sum.
- An order acts only while somebody is really working the helm. Otherwise the ship drifts: no thrust, no resistance and half her usual dodge.
- The order waits for the pirate it was given to. If anyone else takes the wheel it goes back to Maintain, at once, even while paused.
- A boarding line can be thrown and used only within 600. It holds the ships together from the throw until it is gone, and so does a harpoon line: the gap can close but not open. `holds` lists them all. A ship with someone at the wheel can cut a boarding line at once, and a [harpoon line](#harpoons) with a few seconds of work. `cutLine` cuts what the other ship put there. Her own line and party stay while a hook or harpoon of the other ship holds, and a second order while a harpoon line is being cut does nothing unless a hook has joined it. With nothing of the other ship's to cut, it cuts her own line. `helmStatus.cuts` says which it would be. Nobody cuts their own line while one of their own is coming home on it. [Boarding](#boarding) says what a lost line does to everyone.
- Reaching 3000 under a staffed Disengage ends the battle as `escaped`. If both are running, the one with more thrust got away. Nobody wins and nothing is paid. Anyone still on the wrong ship is listed in `helm.leftBehind`. Sinking on the same tick counts first.
- The Black Fin follows the same rules. What she orders is in [her plan](#the-black-fins-plan). She cuts lines only when she runs: a harpoon of ours, and every line that brings a boarder over. She lets our people leave, and their crossing holds her until they land. If her helmsman falls, someone else takes the wheel.

## The Black Fin's plan

[`src/rival.ts`](../src/rival.ts) is her captain ([#80](https://github.com/BAKERSLCB/skeleton-crew/issues/80)) and [`src/rival-crew.ts`](../src/rival-crew.ts) says where her people belong. She decides every 2 seconds, from the battle alone. The camera, the facing of a ship and the size of the screen never reach her.

| Plan | Helm | People | Guns aim at |
| --- | --- | --- | --- |
| Stand off | Pulls away inside 800 until 1100, comes back beyond 1800 until 1500, otherwise evades | Wheel and every gun | Any room, evenly |
| Board | Closes to 600, then on to 360, then holds | Wheel, her [party](#boarding) at the rail, one gun | Our sails, helm and rail |
| Run | Pulls away with three points in her sails | Wheel and one gun | Any room, evenly |

- **Choosing.** Below 30% hull she runs. Otherwise she boards a smaller company that she can catch, and stands off from anyone else.
- **Keeping to it.** A plan stands until it has made no progress for 24 seconds, and each change makes the next one 12 seconds slower. Closing or opening by 40 counts as progress. So does a raid under way, or a gun working out of hook range. A raid that cannot close becomes a stand-off. A stand-off pinned in hook range becomes a raid if she has the hands. If she cannot get clear when she runs, she turns and fights.
- **Power.** Six points: guns 2, ward 1, sails 2, pumps 1, whichever way she fights. The plans differ in where her people stand.
- **Boarding.** Her raiders gather at the rail while she closes. In hook range, with a sound rail, the whole party goes on one line under [our rules](#boarding). She sends more once some have fallen.
- **Harpoon.** Closing to board from beyond 600, she shoots her harpoon as soon as it is loaded. The raiders waiting at the rail load it and wind it in. The card then says **Winding you in**. She lets go of her own line when she stands off or runs. She cuts ours only when she runs, so a harpoon is a good answer to a ship that keeps her distance.
- **Oars.** With her canvas gone, hands the plan has no other use for row her in or away.
- **Repairs.** Whoever goes to a fire, a leak, a repair or a boarder leaves their station empty and nobody is moved up behind them. The nearest goes, and the helmsman last. At most one in three mend at once. The helm comes first, then what the plan needs: sails and winch to board or run, guns to stand off. A job is kept until it is done, and only something more urgent takes anyone off it.
- **Losing the means.** With nobody steering she stops where she is, and so she does with her canvas gone, unless she has oars. Torn canvas is mended to 70 at best, like ours.

### Where she differs from us, on purpose

- She knows at once which of our guns are manned, and raids those first. We have to look at her decks, or post a lookout to have the empty stations named.
- She steers and mends by rule, and thinks only every 2 seconds. We can pause at any moment.
- Her guns choose a room about 4 seconds before they fire, and we are told which. Ours give no warning.
- She keeps her helmsman and one gunner aboard whatever happens. With three in five of her company fit or fewer, she sends nobody else.
- She has no sick bay, so her hurt recover only slowly (0.15 health a second), as yours do away from yours.
- She sends two raiders at most, three from a galleon. We may send as many as we like.
- She has no chain shot. We can shoot her canvas away faster than she can ours.

### What was there before, and what was measured

Before this, the Black Fin held her range, came to 600 whenever she could spare a raider, and sent whoever kept the rail over alone. The voyage's opener of two defenders was tried on the fleet hulls as well, 20 fights to a pairing against a ship that gave no orders. It lost every one, and nobody was at her wheel for 39 to 74% of the fight: two people cannot steer, load, mend and raid, and soon one of them is down. So the voyage keeps its two and a fleet hull sails with the full company on its plan. A company of two will never raid.

The full company was better but had no intent. It beat a ship that gave no orders only from a Frigate, against a Kestrel (13 of 20) or a Wayward (3 of 20). One to three raiders landed in fights of three to seven minutes, and nothing showed what she wanted.

The plans were played again with parties, harpoons, oars and torn canvas in the game: 12 times in each of the 16 pairings of hulls and openings, with a scripted captain who tends fires, leaks and boarders, keeps the wheel manned and fires round shot.

| Against her | Lost, of 192 | Which |
| --- | ---: | --- |
| Close in and shoot her guns | 18 | 16 were a Kestrel, which should not lie alongside a bigger company. Everyone else won nearly always |
| Hold range, cut her lines and shoot her guns | 15 | 13 were a Kestrel against her Frigate |
| Evade and shoot her guns | 4 | She got away 98 times |
| Hold range, cut her lines and shoot only her canvas | 34 | 27 were a Kestrel, 7 a Wayward |

Giving no orders at all lost or let her get away in most fights. Of the voyages in [Fleet cruise](FLEET-CRUISE.md), a captain who answers her plan wins about as many as before she had one. One who never touches the wheel or the sails now loses most of them.

Three points in her guns were tried first. Then a Wayward lost to her Frigate whatever it did, unless it closed at once.

## Crew

- One pirate does one job at a time: fire, then a breach, then bailing (no pumps aboard), then repairs below half condition and torn canvas, then the station, then lesser repairs, then resting. Torn canvas is finished at 70, everything else at 100.
- Breaches open only on the lowest deck.
- The hurt recover in the infirmary, or in the first bunk room on a hull without one.
- Nobody aboard a fleet hull mends a room without standing in it. The voyage raider still does.
- A raider sent to mend a station finishes it before anyone works it again. On a hull without pumps they also go and bail.
- Resting in the sick bay only heals once the room itself needs nothing.

## Boarding

Boarders walk to their own rail, cross, land on the other ship's rail and walk to their target. Recalled, they return the same way and go back to their post. [`src/parties.ts`](../src/parties.ts) holds the rules for a party ([#76](https://github.com/BAKERSLCB/skeleton-crew/issues/76)); both ships follow them. A fitted harpoon is not needed.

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
| At the rail or walking to it | They wait for the next line. If their own ship cut it, which she does only when nothing of the other ship's holds her, the boarding is off and they go to their posts |

A cut costs the 12 seconds, and so does losing a line that had caught. A hook still in the air that falls short costs nothing. Someone who goes down on the rope is hauled to the nearer rail by the same halfway rule.

**Meeting them at the rail.** Each defender standing at the landing rail stops one boarder. That boarder stands and fights, and goes on to their target when nobody holds them. Told to stay at the rail instead, they hold it. Anyone beyond the number of defenders walks in. The way back over the rail is always open.

**The Black Fin's parties.** When she means to [board](#the-black-fins-plan) she sends whoever keeps her rail, and one more if she has a fit hand to spare (two more from a galleon). With her rail keeper down, another spare hand leads. None of them is ever her helmsman or her last gunner, and with nobody else to send she does not raid. They make for the nearest gun with somebody at it, and for the helm. Once our line holds, she calls up to the same number of spare hands to her rail before anyone lands. A hook still in the air moves nobody, and those mustering for her own raid stay with it until we land.

**Warnings.** One warning covers a whole party from the moment it musters: how many, the rail and where they are going. Once aboard, they are counted by where they stand or where they are walking to. Nobody is counted twice.

**When the battle ends** with people on the other ship, `awayAtEnd` lists them for both sides. The winner's people are back aboard, the loser's are lost, and after an escape everyone is left behind. Someone on the rope belongs to the ship the halfway rule gives them.

### Cargo raid

In [The Heist](CARGO-RAID.md) a visible line or a landing calls a guard to the marked hold and a pirate to the rail. More boarders landing can draw more hands off their stations. Once a thief has the chest the Black Fin tries to cut off the return. She keeps someone for the wheel and one gun.

Only a stationary, conscious pirate in the marked hold can work on the prize. Each guard ties up one pirate. A free hand needs one continuous second. Moving the opener away or losing the advantage interrupts the pickup. If the carrier goes down, the chest returns to the hold. A rescue at the end of a normal battle comes too late.

Check the carrier after movement, combat and damage on each tick. Both hulls must still be afloat when the carrier steps aboard. That wins a dedicated raid. During a fleet voyage the same trip earns a bonus if the captain then wins by the usual rules. Single fights and the original voyage keep their own objectives.

## Orders to one person or a group

[`src/fleet/orders.ts`](../src/fleet/orders.ts) gives the orders and [`src/fleet/roster.ts`](../src/fleet/roster.ts) is the crew list to pick from ([#72](https://github.com/BAKERSLCB/skeleton-crew/issues/72)).

- A group order is the same order given to each person in the order they were picked. It plays out exactly like giving them one by one.
- The orders are: go somewhere, go there and keep it as a post, back to posts, board, and come home. Each person gets a line saying what they do, or why not and what they go on doing instead. Nobody is swapped in.
- One person holds the wheel. The first who can go does; the rest stay and are told who has it. Two exceptions, where more may stand there but still only one steers: the helm's own poster may come back, by recall or from the enemy ship, and takes the wheel from whoever is covering; and anyone may join the fight while a boarder stands there. The answer and the preview say who is left over, and they stay until sent elsewhere.
- The answer to a boarding order says how many others are going the same way, not who goes first: that is whoever reaches the rail first.
- Elsewhere a crowd is allowed, with a warning: 2 can work at a gun, a harpoon, the rigging or the oars, 4 anywhere else and at the rail. The rest help with fires and repairs, or wait.
- A boarding preview says why nobody can cross at this moment: range, a hook not ready, or a rail in enemy hands. Out of range the party still musters and waits.
- Back to posts breaks up no fight and no boarding party. A plain move does both. Come home also calls off a boarding that has not crossed yet, and leaves them where they are.
- A preview gives the same answers without changing anything, plus the spaces left empty and what that costs. It also warns when rowers would have nobody to steer, or when a ship without sails would lose her last rowers.
- Picking people, and dropping the selection, never starts or cancels a job.

## People who stand up to the captain

[`src/revolt.ts`](../src/revolt.ts) has the rules and [`src/fleet/demands.ts`](../src/fleet/demands.ts) the words and the answers ([#79](https://github.com/BAKERSLCB/skeleton-crew/issues/79)). It happens only in a [fleet cruise](FLEET-CRUISE.md#when-people-stand-up-to-the-captain), at most once a battle. A ship that holds nobody and treats her crew well never sees it.

**Who.** One person refuses alone first, 15 seconds after saying so. If unrest is 30 or more then, others held here with a grievance of 25 stand up with them, and so do crew who side with them. When unrest is 60 or more nobody has to refuse first. Crew who have had enough speak up by themselves after 25 to 55 seconds. Somebody held never stands up alone.

**What they want** follows from what was done: rest if they were worked while worn out, hurt or in danger, to be free if not, and to go home once somebody has been held for more than one leg.

| Step | What happens | Until the next |
| --- | --- | --- |
| They say what they want | They still work, but board nobody | 20 s |
| They stop work together | They go below. No order reaches them | 20 s |
| They take the oars, then the pumps | They walk there and capture it like boarders do | 20 s from when they have it |
| They go for the wheel, or for the boat at the rail if they want to go home | The same | 10 s from when they have it |

A ship without benches starts at the pumps, and one with neither at the hold. One person alone takes nothing. One stays at each place taken while two are left to go on. It also ends when too few of them are left, because they are hurt or because one of them was set free. Nobody holds that against us unless we came to blows with them. Once the wheel is lost, the line at the top says what the captain still has to do: fight a boarder for the helm, call our people home or make more sail.

**What the captain can do**

| Answer | When | What comes of it |
| --- | --- | --- |
| Set them free | Always, for nothing | It is over |
| Promise rest | They want rest and have taken nothing yet | It is over. Whoever is held works no more in this battle and is still held. Crew rest 40 s |
| Give them the boat | They want to go home | It is over. They are free and leave |
| Hold the place | Once they have stopped | The nearest crew who can be spared go there. If as many stand there as come, they hold back 20 s, and the second time they give it up |
| Give them the wheel | Two or more have stopped | It is over. The same as losing it, but nobody is hurt |

- Shipmates come to blows only where both have stopped in a place at stake. Nobody is taken below 30 health by a shipmate. Whoever gets there steps back, gives up any orders to board and goes to the sick bay.
- With the wheel lost, everybody held is free at once. While any of our boarders are over there, whoever took it comes within boarding range and waits. Once they are home, or none of them is on their feet, the new helm cuts our lines and leaves the fight. The captain cannot steer, and can do everything else.
- Whoever has stopped refuses every order, alone or in a group, and says why. The others in the group still go.
- Nothing here uses the battle's dice. Who and when come from their stories and the battle's id.

`Combat.revolt` holds the state and is replaced, never changed in place, because a preview shares it. `Combat.minds` is what the crew brought.

| Call | What it gives |
| --- | --- |
| `choices(c)`, `choose(c, id)` | Every answer with what it brings and why it would not do, and giving one |
| `warning(c)` | The one line for the top of the screen |
| `demandsMarkup(c)`, `standingMarkup(c)` | The dialog and the line above the crew list |
| `aftermath(c)`, `endingOf(c)` | What came of it |
| `agrees(c)` | Whether the revolt and everybody's story say the same. A checkpoint in which they do not is refused |
| `defiance(c, p)`, `downTools(c, p)`, `stewardOf(c)` | Why somebody takes no orders, whether they have stopped, who has the wheel |

## Checkpoints

`snapshotBattle` and `restoreBattle` ([`src/battle-save.ts`](../src/battle-save.ts)) keep a paused fleet battle under its own key and version, away from both voyage saves. Version 2 added the gap and both helms. Version 3 adds the boarding lines and parties, deck mounts, harpoons with their lines and shots, patched canvas, the ammunition, the fitted oars and how tired everyone is. Version 4 adds [whoever is held aboard](FLEET-CRUISE.md#people-held-aboard), with their story, how long they have worked and why they stopped. Version 5 adds [a revolt](#people-who-stand-up-to-the-captain) and what the crew brought to it. Battles of versions 2 to 4 are brought up to date as they load; in one of version 2 the harpoons start unloaded and whoever had the hook gets the line. Version 1 is refused. The Black Fin's plan is optional in all of them: a battle saved without one loads as it is, and she makes a plan from where things stand. A restored battle plays on exactly as the original would. Anything that does not fit the hull is refused, and so is a harpoon line further off than an iron shot at 1300 can bite with both ships running flat out (about 1434). A battle in a [fleet cruise](FLEET-CRUISE.md) also carries its id and what each pirate has been through; one without them still loads.

## Not decided here

Both sides sail with 180 hull and the opening loadouts in [`src/fleet-battle.ts`](../src/fleet-battle.ts) so that the rules can be tested. Balance between hull sizes belongs to [#81](https://github.com/BAKERSLCB/skeleton-crew/issues/81).
