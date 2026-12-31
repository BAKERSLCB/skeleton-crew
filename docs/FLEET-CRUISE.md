# Fleet cruise

Six linked battles on one of the four fleet hulls, with a harbour before each ([#71](https://github.com/BAKERSLCB/skeleton-crew/issues/71)). It is separate from the public voyage: `src/run.ts`, its saves and its rules are unchanged. The rules live in `src/fleet/cruise*.ts`. The page is the harbour in [Fleet battle](FLEET.md), in `port.ts`, `port-markup.ts` and `mooring.ts`.

| Module | What it holds |
| --- | --- |
| [`cruise.ts`](../src/fleet/cruise.ts) | The state and every action in harbour |
| [`cruise-chart.ts`](../src/fleet/cruise-chart.ts) | Waters, harbours, people and the Black Fin on each leg, all from the seed |
| [`cruise-fittings.ts`](../src/fleet/cruise-fittings.ts) | Sockets, spares and ammunition |
| [`cruise-battle.ts`](../src/fleet/cruise-battle.ts) | Making the next battle and folding the result back in |
| [`cruise-captives.ts`](../src/fleet/cruise-captives.ts) | Where people who are held come from, and how they go free |
| [`captives.ts`](../src/captives.ts) | What somebody held does in a battle, what they have against us, and unrest |
| [`cruise-view.ts`](../src/fleet/cruise-view.ts) | A harbour in words, for a page |
| [`cruise-save.ts`](../src/fleet/cruise-save.ts) | The save |
| [`cruise-sim.ts`](../src/fleet/cruise-sim.ts) | Simple captains for the report and tests |

## The course

- Every cruise starts with Kit, Rook, Nell and Vesper and 25 gold, on a hull the captain picks and keeps. Berths: Kestrel 8, Wayward 12, Tempest 18, Crownfall 24.
- A leg is a harbour, then a battle. The first harbour comes before the first battle.
- The seed decides the waters, the harbours, who is there and the Black Fin's size. She starts with two or three hands and grows. The last leg is her flagship. On every hull but the Kestrel the flagship has her best gun crews, which load faster and hit harder.
- The Kestrel has one gun and no ward, so she meets each size a leg later.
- The Black Fin fights every leg to [a plan](FLEET-RULES.md#the-black-fins-plan) of her own choosing ([#80](https://github.com/BAKERSLCB/skeleton-crew/issues/80)). When she means to board she starts 900 off, half as far again as her hook reaches, so there is time to read her card and answer it before her first hook: at least 12 seconds with sound sails, about 10 with torn ones, and 8 with no canvas or no power in them. Sailing to meet her leaves about 6 ([measured](FLEET-BALANCE.md#where-a-voyage-battle-opens)). When she stands off the battle opens at 540. With two hands she cannot raid. The plan and the distance are part of the battle's checkpoint, so a fight saved before this goes on from where it was. One saved before she had a plan still loads, and she makes one then.
- How a captain gets a larger hull is not decided, so there is no way to.

## Harbours

Each has two or three stops. There are always people, and always something for the ship. A wreck comes at least every second leg. There is a yard at the first harbour and at every one from the fourth.

| Stop | What it offers |
| --- | --- |
| Tavern | Two or three people. An untrained hand costs about 18 gold, a gunner, mender or ward hand about 30, less if hurt. At the first harbour somebody always costs less than the opening gold. |
| Wreck | One survivor, free but hurt, or 15 to 30 gold of salvage. Not both. |
| Yard | 30 hull for 15 gold, a room for 3 gold a quarter, deck gun 60, harpoon 45, rowing benches 40, chain shot 30, [for a ship that runs](FLEET-RULES.md#guns) |
| Quiet cove | Once, for nothing: 20 hull, 25 condition in every room, 30 health and 10 morale for everyone |

- Every offer has an id and is settled once, ever. A second tap, a reload or a later harbour cannot charge again or bring a second copy of anyone. Each lot of timber has its own id.
- A settled offer keeps its row, and a second lot of timber goes to the end of the list, so buying one thing never moves another. The row for mending every room stays too. The keyboard stays on the row it paid for. The page also ignores further taps on the same spot when the first one opened or closed something, until the thumb has rested for 0.6 seconds. Pause is let through sooner. A room that a night in a cove made whole does leave the list.
- Mounts and benches are called by what is really on them, as in the battle.
- A wreck's cargo needs no berth. The view says separately whether the survivor and the salvage can be had.
- Somebody turned down is gone. Nobody met on a cruise shares a name with anyone else on it.
- A newcomer gets a post: the wheel or main battery if nobody has it, then a ward nobody keeps for somebody witch-touched, a gun nobody works, the pumps for a mender, or the next watch. A gun does nothing without somebody at it and the pumps work alone, so guns come before pumps ([measured](FLEET-BALANCE.md#where-a-newcomer-is-posted)). They take single and group orders like anyone else.
- Fittings are bought into the spares and then placed. Only mounts on the plan take a deck gun or harpoon. Benches go only in a bay built for them: the Tempest has one, the Crownfall two, the Kestrel and the Wayward none, and a yard will not sell them any. The rail starts bare.

## After a battle

- On fights 3 and 5, the Black Fin also carries a [pay chest](CARGO-RAID.md). Bring it back before either ship sinks and win the fight to collect 20 extra gold. The receipt is kept with that leg’s spoils. A rescue from the wreck cannot deliver it. Older battle saves without a chest finish normally.
- A win pays gold and one prize: 45 gold; 45 and chain shot; 50 and a deck gun; 60 and healing for everyone; 70 and up to 60 hull; 120 and her flag. Chain shot already aboard is sold for 30.
- Getting away pays nothing, and so does letting her get away. Anyone on the wrong ship is left behind. On the last leg it ends the cruise with the flagship afloat.
- Sinking ends the cruise. So does having nobody left.
- When the guns stop, each person on their feet can save one who is down, and a mender two. Those saved wake with 20 health. The rest die. This is a proposal: nothing in the game killed anyone before.
- Hull, room condition, health, morale, posts, power, bonds and memories carry over. Fires, holes and water do not, but what they broke stays broken.
- Hurt people stay hurt, so nobody remembers being patched up unless the surgeon's chest did it.
- The log keeps 80 lines. How each battle ended and who was lost are never dropped from it.
- If the helm or main battery loses its owner, someone else takes the post.

## A pirate’s log

Open **Crew** in harbour and tap a portrait. Each pirate keeps a short account of the voyage with the places they visited, who they fought beside, and when they fell or came home. The profile also shows their trade, post, health, morale and loyalty. **‹ Crew** returns to that pirate in the list. **Done** returns to the harbour.

An ordinary win stays in the log while a more personal memory stays on the card. Open **Crew** in the next fight to see that memory beside the pirate’s current duty. Reading a card uses the existing save and costs nothing. See the [playtest notes](FLEET-PLAYTEST.md) for the first comparison.

## People held aboard

People can be held against their will ([#78](https://github.com/BAKERSLCB/skeleton-crew/issues/78)). It is never needed, and nothing in the game rewards it. The page says plainly what is done to them. Letting somebody go is always possible, at once and for nothing.

**Where it can happen**

| Where | Who | Choices |
| --- | --- | --- |
| A dealer, at one or two harbours from the second to the fifth, from the seed | Two people | Pay and set free, walk away, pay and hold |
| The harbour after a win | Her own hands from the battle just fought | Put ashore, ask to join, hold |

- A dealer asks more than the same person would cost to hire. Paying for somebody to go free needs no berth.
- Everyone on their feet gets off the beaten ship, as hurt as the fight left them. Whoever is down needs one of our hands to pull them out, after our own are seen to, and wakes with 20 health. The rest drown, and the log names them. Nobody comes off her after the last battle or when she gets away.
- Somebody asked to join answers from the seed, about three in ten with a yes. A yes costs a berth and 18 gold like any hand. A no means they go ashore free.
- Whoever has had no word when we sail goes ashore free.
- Each person has one id and is settled once, like any offer. Names, health, memories and bonds stay with that id whatever they are called. People off the same ship know each other.

**Aboard**

- Somebody held takes a berth and is on the crew list with a tag. They start in the hold and stand no watch.
- They row, mend, bail and fight fires at 60% of a free hand's pace, with nobody's craft. They load a gun only while one of the crew is in the room. They never get the wheel, the armoury, a harpoon, the ward or a boarding line. They carry no arms, nobody strikes them, and they hold no room.
- They refuse. How long they work depends on what was done to them and on the battle, never on its dice: about two minutes at most, less in fire or water, hurt, tired or grieving. Nobody with a grievance of 75 starts at all. They say so 15 seconds before and give the reason. Then they stop for the rest of that battle, and what they gave stops with them.
- An order to somebody held is answered like any other, with what is forbidden and what they will not do. In a group everyone answers for themselves.

**Going free**

- In harbour: *Set free* on the crew list. They say what they want there and then. Somebody who has not been to sea with us always goes: holding them for a minute is no way to get a yes for nothing.
- At sea: the same button in place of *Board*. They stop work, go below, and decide at the next harbour.
- Whoever was at sea with us may stay. The chance starts at one in two and falls with everything on their list, to none. It is never certain, pays nothing, and they say why in their own words. When the cruise ends, everyone still held goes free.
- Their story stays with them, or with their name in `ashore` or `lost`.

**The crew.** Everybody aboard minds. A mender, a ward hand, anybody who was held themselves and anybody who sailed with the person minds most. Each leg with somebody held costs a free hand 3 morale for each of them, or 6, and leaves a memory. Paying a dealer to let somebody go, or freeing somebody we held, is remembered once a harbour. Putting survivors ashore is only what is done, and earns nothing.

**Unrest** is a number from 0 to 100 with every cause named, on the crew list and above *Set sail*. It adds up what the people held have against us, who has stopped work and who in the crew minds. It is 0 while nobody is held. What it can lead to is [below](#when-people-stand-up-to-the-captain).

**For a revolt.** `captives.ts` keeps one list per person, `captivity.story`, and works everything else out from it.

| Call | What it gives |
| --- | --- |
| `captiveEvents(crew, leg?)` | Every deed so far in order, with who, the leg, the second and the reason |
| `grievancesOf(story)`, `grievance(story)` | What somebody has against us, with words and weights, and the sum |
| `unrest(crew, memory)` | The number, its level and its causes, free crew included |
| `minding(p, crew, memory)` | Whether a free hand minds deeply, and why |
| `refuseWork(c, p, why)` | Stops one person for the battle. Call it for each when several stop together |
| `willingFor(c, p)`, `warningOf(p)` | Seconds until they stop, and what they have said |
| `freeAtSea(c, id)`, `setFree(cruise, id)` | Letting somebody go |

`Captivity` is replaced, never changed in place, because an order preview shares it. A new deed goes in `DEEDS` and in `stateOf`, which both saves check a story against.

## When people stand up to the captain

People who are held and kept at work can stand up together in a battle, and so can crew who have been treated badly for a long time ([#79](https://github.com/BAKERSLCB/skeleton-crew/issues/79)). [Fleet battle rules](FLEET-RULES.md#people-who-stand-up-to-the-captain) has the steps and the answers. This is what the cruise brings to it and keeps from it.

**What the crew bring.** `mindsOf` tells each battle who of the free crew minds people being held, who would stand with them, and who has had enough on their own account. The last needs a mutinous mood and a wrong that is newer than the last time they had it out with the captain. While nobody is held and nobody is that far gone the list is empty and nothing can start.

**What stays**

| How it ended | People held | What is remembered |
| --- | --- | --- |
| `peaceful` | Free, or still held after a promise of rest | They were heard |
| `contested` | Still held, with one more thing against us | They were turned back, but not somebody who had been set free by then |
| `faded`: too few of them were left, because of her guns or because one was set free | Still held, except for whoever was set free. One more thing against us only if they had come to blows with us | They stood together, if they had stopped work. Those we had beaten back were turned back |
| `boat` | Gone, with any crew who went along | The rest saw people take the boat to get away |
| `wheel` | Free | The rest saw the wheel change hands |
| `ashore`: the guns stopped while they were taking the ship | Whoever was in it is free | They stood together |
| `open`: the guns stopped before they had an answer | Still held | They stood together, if they had stopped work |

- Everybody who stopped work together keeps a bond. Two who came to blows keep a grudge.
- Whoever left in the boat is under `ashore`, or under `lost` as gone if they were crew. They do not come back.
- Giving the boat is remembered well by the others only if nobody we freed is still aboard. Holding somebody is never a way to earn that.
- The log gets one line that is never dropped, and `revolts` one entry: the leg, what they wanted, how it ended, the answer and who was in it. `settle` writes it with the battle's result, so once.
- A new battle can see a new one only for a new reason.

## Save

The cruise is kept under `skeleton-crew.fleet-cruise`, version 3. Version 1, from before anybody could be held, and version 2, from before anybody stood up to the captain, still load. Its battle has its own checkpoint in the format of `battle-save.ts`, under `skeleton-crew.fleet-cruise-battle`, which is not the single fleet battle's key. While at sea the cruise records the id of the battle it waits for. A battle carries that id and what each pirate has been through, so a result counts once and a reload mid-battle ends the same way. A missing or foreign checkpoint starts the same battle from its opening.

Two cruises can have the same seed and hull. `createCruise(seed, hull, start)` takes a number that tells them apart, and it is part of every battle id. A page should pass a new `start` or a new seed for each cruise, and clear the battle key when one starts. A checkpoint is also refused if that ship sailed with a different hull.

A save has to add up. Everyone who joined must be aboard, lost or ashore, every fitting must have been bought or won, and every battle so far must have a result. Each offer has one spelling and must have been made: lots of timber count up from 1, at most six at a yard. Fees and prices are taken off what each harbour had to spend, so nothing can be bought on credit or before the money came in. What a repair cost is not kept, so it counts for the least it can.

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

- Three seeds is a check that a cruise can be finished, not a win rate. Seeds 1 to 9 also roll the same dice in battle. [Fleet voyage: what the numbers say](FLEET-BALANCE.md) has later runs over more seeds.
- The simple captain never boards, never fires a harpoon and never leaves a fight. So the table says little about deaths, escapes or hiring to replace the lost. The tests cover those rules.
- It matters that she is answered. Over seeds 1 to 6, a Wayward that hired but left her sails at one point and her helm on Hold range lost every cruise. She was outsailed on most legs, and an escape pays nothing. With one more point in the sails and the right helm order she won all six, as she had won four of six before there were plans. A Tempest or Crownfall that hired won all six either way.
- Hiring first and repairing first came out almost the same, because money for both was usually there.
- The Kestrel can still be won with four.
- The money table was made before the plans. They do not touch it, because the stand-in fights those battles.
- Prices, prizes and the Black Fin's growth are first guesses for [#81](https://github.com/BAKERSLCB/skeleton-crew/issues/81).
