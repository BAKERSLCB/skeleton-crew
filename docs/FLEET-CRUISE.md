# Fleet cruise

Six linked battles on one of the four fleet hulls, with a harbour before each ([#71](https://github.com/ch-leon/skeleton-crew/issues/71)). It is separate from the public voyage: `src/run.ts`, its saves and its rules are unchanged. The rules live in `src/fleet/cruise*.ts`. The page is the harbour in [Fleet battle](FLEET.md), in `port.ts`, `port-markup.ts` and `mooring.ts`.

| Module | What it holds |
| --- | --- |
| [`cruise.ts`](../src/fleet/cruise.ts) | The state and every action in harbour |
| [`cruise-chart.ts`](../src/fleet/cruise-chart.ts) | Waters, harbours, people and the Black Fin on each leg, all from the seed |
| [`cruise-fittings.ts`](../src/fleet/cruise-fittings.ts) | Sockets, spares and ammunition |
| [`cruise-battle.ts`](../src/fleet/cruise-battle.ts) | Making the next battle and folding the result back in |
| [`cruise-view.ts`](../src/fleet/cruise-view.ts) | A harbour in words, for a page |
| [`cruise-save.ts`](../src/fleet/cruise-save.ts) | The save |
| [`cruise-sim.ts`](../src/fleet/cruise-sim.ts) | Simple captains for the report and tests |

## The course

- Every cruise starts with Kit, Rook, Nell and Vesper and 25 gold, on a hull the captain picks and keeps. Berths: Kestrel 8, Wayward 12, Tempest 18, Crownfall 24.
- A leg is a harbour, then a battle. The first harbour comes before the first battle.
- The seed decides the waters, the harbours, who is there and the Black Fin's size. She starts with two or three hands and grows. The last leg is her flagship. On every hull but the Kestrel the flagship has her best gun crews, which load faster and hit harder.
- The Kestrel has one gun and no ward, so she meets each size a leg later.
- The Black Fin fights every leg to [a plan](FLEET-RULES.md#the-black-fins-plan) of her own choosing ([#80](https://github.com/ch-leon/skeleton-crew/issues/80)), from the usual opening distance. With two hands she cannot raid. The plan is part of the battle's checkpoint. One saved before she had a plan still loads, and she makes one then.
- How a captain gets a larger hull is not decided, so there is no way to.

## Harbours

Each has two or three stops. There are always people, and always something for the ship. A wreck comes at least every second leg. There is a yard at the first harbour and at every one from the fourth.

| Stop | What it offers |
| --- | --- |
| Tavern | Two or three people. An untrained hand costs about 18 gold, a gunner, mender or ward hand about 30, less if hurt. At the first harbour somebody always costs less than the opening gold. |
| Wreck | One survivor, free but hurt, or 15 to 30 gold of salvage. Not both. |
| Yard | 30 hull for 15 gold, a room for 3 gold a quarter, deck gun 60, harpoon 45, rowing benches 40, chain shot 30 |
| Quiet cove | Once, for nothing: 20 hull, 25 condition in every room, 30 health and 10 morale for everyone |

- Every offer has an id and is settled once, ever. A second tap, a reload or a later harbour cannot charge again or bring a second copy of anyone. Each lot of timber has its own id.
- A settled offer keeps its row, and a second lot of timber goes to the end of the list, so buying one thing never moves another. The row for mending every room stays too. The keyboard stays on the row it paid for. The page also ignores further taps on the same spot when the first one opened or closed something, until the thumb has rested for 0.6 seconds. Pause is let through sooner. A room that a night in a cove made whole does leave the list.
- Mounts and benches are called by what is really on them, as in the battle.
- A wreck's cargo needs no berth. The view says separately whether the survivor and the salvage can be had.
- Somebody turned down is gone. Nobody met on a cruise shares a name with anyone else on it.
- A newcomer gets a post: the wheel or main battery if nobody has it, then a free station that suits them, a gun nobody works, or the next watch. They take single and group orders like anyone else.
- Fittings are bought into the spares and then placed. Only mounts on the plan take a deck gun or harpoon. Benches go only in a bay built for them: the Tempest has one, the Crownfall two, the Kestrel and the Wayward none, and a yard will not sell them any. The rail starts bare.

## After a battle

- A win pays gold and one prize: 45 gold; 45 and chain shot; 50 and a deck gun; 60 and healing for everyone; 70 and up to 60 hull; 120 and her flag. Chain shot already aboard is sold for 30.
- Getting away pays nothing, and so does letting her get away. Anyone on the wrong ship is left behind. On the last leg it ends the cruise with the flagship afloat.
- Sinking ends the cruise. So does having nobody left.
- When the guns stop, each person on their feet can save one who is down, and a mender two. Those saved wake with 20 health. The rest die. This is a proposal: nothing in the game killed anyone before.
- Hull, room condition, health, morale, posts, power, bonds and memories carry over. Fires, holes and water do not, but what they broke stays broken.
- Hurt people stay hurt, so nobody remembers being patched up unless the surgeon's chest did it.
- The log keeps 80 lines. How each battle ended and who was lost are never dropped from it.
- If the helm or main battery loses its owner, someone else takes the post.

## Save

The cruise is kept under `skeleton-crew.fleet-cruise`, version 1. Its battle has its own checkpoint in the format of `battle-save.ts`, under `skeleton-crew.fleet-cruise-battle`, which is not the single fleet battle's key. While at sea the cruise records the id of the battle it waits for. A battle carries that id and what each pirate has been through, so a result counts once and a reload mid-battle ends the same way. A missing or foreign checkpoint starts the same battle from its opening.

Two cruises can have the same seed and hull. `createCruise(seed, hull, start)` takes a number that tells them apart, and it is part of every battle id. A page should pass a new `start` or a new seed for each cruise, and clear the battle key when one starts. A checkpoint is also refused if that ship sailed with a different hull.

A save has to add up. Everyone who joined must be aboard or lost, every fitting must have been bought or won, and every battle so far must have a result. Each offer has one spelling and must have been made: lots of timber count up from 1, at most six at a yard. Fees and prices are taken off what each harbour had to spend, so nothing can be bought on credit or before the money came in. What a repair cost is not kept, so it counts for the least it can.

## What the numbers say

`npx vite-node scripts/cruise-report.ts` takes about a minute. The captains only differ in what they buy first. All of them take free survivors, except the last.

People aboard as they sail, mean of seeds 1 to 200. Battles are replaced by a stand-in that always wins:

| Hull | Captain | Leg 1 | 2 | 3 | 4 | 5 | 6 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Kestrel | Hires first | 5.7 | 7.6 | 8.0 | 8.0 | 8.0 | 8.0 |
| Wayward | Hires first | 5.7 | 7.8 | 10.1 | 11.8 | 12.0 | 12.0 |
| Wayward | Guns first | 5.7 | 7.8 | 9.6 | 10.8 | 11.7 | 12.0 |
| Crownfall | Hires first | 5.7 | 7.8 | 10.1 | 12.7 | 15.1 | 17.7 |
| Any | Pays nobody | 4.7 | 5.3 | 6.0 | 6.6 | 7.2 to 7.3 | 7.7 to 8.0 |

Cruises won out of 3, seeds 1 to 3, every battle fought on the real engine against her plans. The captain moves a point from the ward to the sails, closes on a ship that stands off or runs, holds range against one that wants to board, and cuts her lines:

| Captain | Kestrel | Wayward | Tempest | Crownfall |
| --- | ---: | ---: | ---: | ---: |
| Hires first, repairs first or guns first | 3 | 3 | 3 | 3 |
| Pays nobody | 3 | 3 | 3 | 2 |
| Stays at four | 3 | 0 | 0 | 1 |

- The first hire was affordable at the first harbour on all 200 seeds. A trained one was on 107 of them.
- That hire competes with a second hand or, a leg later, with timber, chain shot or saving for a deck gun.
- A free crew can finish on any hull, but on the smaller two it is a coin toss. Before she had plans, over seeds 1 to 20, a captain who paid nobody won 10 cruises on the Kestrel, with losses from the third leg on, and 11 on the Wayward, where every loss was to the flagship. Paying hands fill the Kestrel by leg 3 and the Wayward by leg 4 or 5, and put about 12 aboard the larger two by leg 4.

### Limits

- Three seeds is a check that a cruise can be finished, not a win rate.
- The simple captain never boards, never fires a harpoon and never leaves a fight. So the table says little about deaths, escapes or hiring to replace the lost. The tests cover those rules.
- It matters that she is answered. Over seeds 1 to 6, a Wayward that hired but left her sails at one point and her helm on Hold range lost every cruise. She was outsailed on most legs, and an escape pays nothing. With one more point in the sails and the right helm order she won all six, as she had won four of six before there were plans. A Tempest or Crownfall that hired won all six either way.
- Hiring first and repairing first came out almost the same, because money for both was usually there.
- The Kestrel can still be won with four.
- The money table was made before the plans. They do not touch it, because the stand-in fights those battles.
- Prices, prizes and the Black Fin's growth are first guesses for [#81](https://github.com/ch-leon/skeleton-crew/issues/81).
