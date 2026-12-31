# Fleet voyage: what the numbers say

<<<<<<< HEAD
Measurements and tuning for [#81](https://github.com/ch-leon/skeleton-crew/issues/81). Scripted captains gave the orders. No person or phone was involved.
=======
A first measurement for [#81](https://github.com/BAKERSLCB/skeleton-crew/issues/81), made on `main` at b6b53f9 with the Black Fin's plan (#80). **No rule was changed.** Scripted captains gave the orders. No person or phone was involved.
>>>>>>> origin/main

```sh
npx vite-node scripts/fleet-balance.ts battles 11-18 answer,chain-run
npx vite-node scripts/fleet-balance.ts battles 11-18 round-run,chain-run,chain,chain-on,chain-all 540
npx vite-node scripts/fleet-balance.ts singles 11-13 answer,round-run,chain-run,chain,chain-all
npx vite-node scripts/fleet-balance.ts distances 11-14 hire,free
npx vite-node scripts/fleet-balance.ts cruises 11-14 hire,chain chain-run
npx vite-node scripts/fleet-balance.ts openings 11-16
```

The first word after the seeds picks captains of the table, or `all`. The last word of `distances` and `cruises` is who gives the orders in battle. The last word of `battles` is the distance they open at; without it they open as in the game.

## What was changed

| | Before | Now | Why |
| --- | --- | --- | --- |
| Chain shot, a clean hit against round shot's | Hull ½, canvas 2 | Hull 0.6, canvas 3 | It seldom brought her sails down, and then too late |
| A voyage battle she opens to board | 540 apart | 900 apart | Her hook flew at 2 seconds and a raider was aboard at 7 |

Recruitment, prices, her crews and how she fights are as they were. A voyage battle in which she stands off still opens at 540.

**Use seeds from 10 up.** The dice of a voyage battle are drawn from the seed hashed with its own first digit. Seeds 1 to 9 all give the same dice. The first tables here used seeds 1 to 8, so many of their "16 fights" were a few fights counted several times. A real voyage takes a random number of up to ten digits, so players are not affected. It was left alone because a voyage saved at sea is checked against that number.

The captains are in `src/fleet/captains.ts`. They give only orders a player has, once a second:

- none: gives no order in battle
- hold: holds range and tends the ship; never touches power, lines or guns
- answer: two points in the sails; holds range while she wants to board and closes on her otherwise; cuts her lines
- close: two points in the sails; always closes; cuts her lines; shoots a harpoon if there is one
- board: as close, and sends a third of the crew (two at least) over when in range: guns first, then the wheel; brings them home below 40 health
- swarm: as board, with everybody but the helmsman and the first gunner
- chain: as answer, with chain shot at her rigging until her canvas is gone once, then round shot at her guns
- chain-on: as chain, and back to chain whenever her canvas is above 40 again
- canvas: as chain, with round shot at the rigging: the control for chain
- chain-all: as answer, with chain shot at her rigging for the whole fight
- chain-run: as answer, with round shot at her guns; while she runs, chain shot at her rigging until less than half of it pulls
- round-run: as chain-run, with round shot at the rigging: the control for chain-run

## Chain shot

### Why it lost

Her last ship, seeds 11–13 on all four of ours, always firing at her sails:

| | Hull, a hit that lands | Canvas, a hit that lands | Her sails pull, on average |
| --- | ---: | ---: | ---: |
| Round shot | 8.4 | 17 | 89% |
| Chain shot before | 3.6 | 29 | 68% |
| Chain shot now | 4.7 | 47 | 37% |

- **Her ward takes the same number of points off either ball.** That cost chain far more. A hit that lands did 1.7 times to canvas, not 2, and less than half to the hull. The first few balls only wore the ward down.
- **Her crew sews faster than one gun tears.** They mend 3 a second, 48 between two shots of the one gun four people can work. On the three larger ships her canvas was gone after 280 to 450 seconds, if at all.
- **68% is not slow enough.** Running, she has three points in her sails. With two in ours she is held only below about two thirds.
- Meanwhile her hull outlasted ours. She was sunk by round shot or not at all.

### Before and after

Seeds 11–18, against her ship of the first and of the last leg, with the four people a voyage begins with and chain shot aboard. Won / lost / got away / no end, of 16. Both halves opened at 540 (`battles` with 540 at the end), so only the shot differs. The rows from before need the old numbers for chain in `src/ammo.ts`: hull .5, rigging 2.

| Captain | | Kestrel | Wayward | Tempest | Crownfall | Longest | Hull lost |
| --- | --- | --- | --- | --- | --- | --- | --- |
| round-run | either | 16/0/0/0 | 8/0/8/0 | 8/0/8/0 | 8/0/8/0 | 359.2 s | 54.2 |
| chain-run | before | 16/0/0/0 | 8/0/8/0 | 8/0/8/0 | 8/0/8/0 | 358.1 s | 58.2 |
| | now | 16/0/0/0 | 12/0/4/0 | 13/0/3/0 | 10/1/5/0 | 412.0 s | 59.5 |
| chain | before | 12/4/0/0 | 8/8/0/0 | 8/7/1/0 | 8/8/0/0 | 1091.6 s | 93.4 |
| | now | 16/0/0/0 | 9/0/7/0 | 11/0/5/0 | 8/8/0/0 | 450.1 s | 74.3 |
| chain-on | before | 12/4/0/0 | 8/8/0/0 | 8/7/1/0 | 8/8/0/0 | 1091.6 s | 94.2 |
| | now | 16/0/0/0 | 10/5/1/0 | 11/5/0/0 | 8/8/0/0 | 574.1 s | 88.1 |
| chain-all | before | 12/4/0/0 | 8/8/0/0 | 8/7/1/0 | 8/8/0/0 | 1091.6 s | 94.5 |
| | now | 16/0/0/0 | 8/8/0/0 | 8/8/0/0 | 8/8/0/0 | 589.8 s | 87.3 |

- **When she runs, chain catches her.** 51 of 64 won and 12 got away. With round shot at the same sails 40 were won and 24 got away.
- **As the only shot it still loses**: 24 of 64, all on the last leg. Where it wins it takes far longer than round shot.
- **From the start it is a gamble.** On the Crownfall, against her best gunners, all 8 last fights were lost. Round shot at her guns lost none of them.
- **Round shot stays the ordinary load.** It costs the least hull and the first leg needs nothing else.

Full crews in single fights at 1200, all 16 pairings, either opening, seeds 11–13, 96 fights (`singles`):

| | Round shot, her guns | Round shot when she runs | Chain when she runs | Chain, then round | Always chain |
| --- | ---: | ---: | ---: | ---: | ---: |
| Won before | 80 | 81 | 74 | 73 | 63 |
| Won now | 80 | 81 | 85 | 86 | 75 |

Hull 0.75 with canvas 3 or 4, and 0.6 with canvas 4, were tried as well. All of them caught about as many runners. But with 0.75 and 3, always firing chain won as many single fights (87) as using it with care (85 and 89). With 0.6 and 4, chain first became the best answer to everything there (92).

**Over whole voyages chain changed little.** Seeds 11–18: the captain who buys it first won 32 of 32 with it or with round shot alone. The one who pays nobody won 27 with it and 28 without. Firing nothing but chain won 20 and 18.

**The page.** The advice against a boarding ship named her sails first. That is the weakest answer: one gun cannot tear them before her hook flies. It now begins with our own sails and her lines. The advice against a runner names chain.

## Where a voyage battle opens

Whole voyages, seeds 1–8 and 11–18, the captain who answers her card. Voyages won of 16, then means over all fights. The last two columns are the fights she opened to board.

| Captain | Opens at | Kestrel | Wayward | Tempest | Crownfall | Hull lost | Opened to board | First hook | Soonest |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Hire first | 540, as before | 16 | 16 | 16 | 16 | 19.7 | 16 of 384 | 2.1 s | 2.1 s |
| | 900, every fight | 16 | 9 | 15 | 16 | 43.7 | 9 of 370 | 26.1 s | 26.1 s |
| | **900 if she boards, else 540** | 16 | 16 | 16 | 16 | 19.6 | 16 of 384 | 26.1 s | 26.1 s |
| Pays nobody | 540, as before | 16 | 15 | 16 | 8 | 26.9 | 32 of 384 | 2.1 s | 2.1 s |
| | 900, every fight | 16 | 3 | 15 | 4 | 52.1 | 21 of 368 | 22.9 s | 14.1 s |
| | **900 if she boards, else 540** | 16 | 15 | 16 | 8 | 27.0 | 32 of 384 | 22.9 s | 14.1 s |

- **No distance works for every fight.** On seeds 1–8 the Wayward won 4 or 5 of 8 voyages whether they opened at 800, 900 or 1000, and 8 or 6 at 540, hiring or not. This is what the earlier trial at 1200 ran into.
- **The raids are not the reason.** Most fights open with her standing off, and inside 800 she pulls away instead of dodging. From 540 she cannot get clear: on a Wayward that hires (seeds 11–14) she was in hook range 67% of the time with 27% of her guns manned. From 900 it was 3% and 58%, and we lost nearly eight times the hull a minute. In these two trials she also chose her plan again with our damage counted; the table above keeps the plan the game gives her.
- **So only a ship that means to board starts further off.** Twelve more seeds on the Wayward, 19–30, gave the same: 12 of 12 hiring and 10 of 12 paying nobody, before and after.
- **How long there is.** With sound sails, the captain who never touches power or helm has at least 12.1 s to her hook and five more to the first raider. Someone who sails towards her to board has 6. With no power in our sails it is about 8.
- **Torn sails shorten it.** Damage goes with the ship from one leg to the next. Over whole voyages, seeds 11–26 on all four ships, the captains who give no orders or only hold range met 191 raids, and 5 of them hooked on at 10.1 s, with a raider aboard at 15.1 s. All five were on the last two legs with our sails pulling at 50 to 65%. In raids set up with torn sails (seeds 11–18, legs 2 to 6, four people), a ship with one point in them has 12.1 s while they pull at 75%, 10.1 s at 65 to 25%, and 8.1 s when they are gone. With two points, as the captain who answers sets them, it is 12.1 s at 40%, 10.1 s at 25% and 8.1 s when they are gone.
- That idle captain, seeds 11–14, won 10 of 16 voyages hiring at 540 and 11 now; paying nobody, 4 and 5. The captain who boards won 32 of 32 hiring (seeds 11–18) and 14 of 16 paying nobody (11–14), before and after.
- A battle saved before this goes on from the distance it was saved at.

An earlier run let her board on a tie in speed. It changed nothing, but it used the seeds that share their dice.

## One battle, as it is now

Seeds 11–18, as above, with her raids opened at 900.

| Captain | Kestrel | Wayward | Tempest | Crownfall | Longest | Hull lost | Orders a minute |
| --- | --- | --- | --- | --- | --- | --- | --- |
| none | 8/8/0/0 | 0/8/8/0 | 0/8/8/0 | 0/8/8/0 | 368.9 s | 101.0 | 0.0 |
| hold | 12/1/3/0 | 0/8/8/0 | 0/8/8/0 | 0/8/8/0 | 415.9 s | 89.6 | 4.5 |
| answer | 16/0/0/0 | 8/0/8/0 | 8/0/8/0 | 8/1/7/0 | 359.7 s | 51.6 | 7.5 |
| close | 16/0/0/0 | 9/0/7/0 | 9/0/7/0 | 9/0/7/0 | 359.7 s | 55.0 | 7.8 |
| board | 16/0/0/0 | 8/0/8/0 | 8/0/8/0 | 12/0/4/0 | 443.5 s | 47.0 | 8.0 |
| swarm | 16/0/0/0 | 8/0/8/0 | 8/0/8/0 | 12/0/4/0 | 443.5 s | 47.0 | 8.0 |
| chain | 16/0/0/0 | 11/1/4/0 | 11/1/4/0 | 8/8/0/0 | 450.1 s | 74.8 | 10.8 |
| chain-on | 16/0/0/0 | 9/6/1/0 | 10/6/0/0 | 8/8/0/0 | 574.1 s | 88.5 | 15.2 |
| canvas | 16/0/0/0 | 8/2/6/0 | 8/2/6/0 | 8/4/4/0 | 333.2 s | 74.2 | 8.5 |
| chain-all | 16/0/0/0 | 8/8/0/0 | 8/8/0/0 | 8/8/0/0 | 589.8 s | 87.3 | 11.3 |
| chain-run | 16/0/0/0 | 11/0/5/0 | 11/0/5/0 | 11/1/4/0 | 413.6 s | 59.0 | 9.8 |
| round-run | 16/0/0/0 | 8/0/8/0 | 9/0/7/0 | 9/1/6/0 | 334.2 s | 52.7 | 8.2 |

- **Doing little usually fails**, except on the Kestrel.
- **Answering her card nearly always saves the ship**, but on the last leg the three larger ships let hers get away.
- **Boarding is good, not the answer to everything.** The first report said it won all 64. That was the shared dice. On these seeds it wins 44 of 64, at 540 as well, and costs the least hull of those who win.
- Every fight ended.

## Whole voyages

Seeds 11–14 on each ship, with the captain who answers her card. Each ship's cell is voyages won of 4. Then people aboard on the last leg sailed, and people lost.

| Captain | Kestrel | Wayward | Tempest | Crownfall | Won | Won before | Aboard | Lost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Hire first | 4 | 4 | 4 | 4 | 16 of 16 | 16 | 13.8 | 0.0 |
| Repair first | 4 | 4 | 4 | 4 | 16 of 16 | 16 | 13.8 | 0.0 |
| Pays nobody | 4 | 3 | 4 | 2 | 13 of 16 | 13 | 8.5 | 0.0 |
| Stays at four | 4 | 0 | 0 | 0 | 4 of 16 | 4 | 4.0 | 0.0 |
| Six at most, specialists | 4 | 3 | 1 | 1 | 9 of 16 | 9 | 6.0 | 0.0 |
| Hires, asks hers | 4 | 4 | 4 | 4 | 16 of 16 | 16 | 15.3 | 0.0 |
| Hires, pays for freedom | 4 | 4 | 4 | 4 | 16 of 16 | 16 | 15.0 | 0.0 |
| Harpoon first | 4 | 4 | 4 | 4 | 16 of 16 | 16 | 13.4 | 0.0 |
| Benches first | 4 | 4 | 4 | 4 | 16 of 16 | 16 | 13.0 | 0.0 |
| Chain shot first | 4 | 4 | 4 | 4 | 16 of 16 | 16 | 13.5 | 0.0 |
| Hires, works captives | 4 | 4 | 4 | 4 | 16 of 16 | 16 | 14.5 | 0.0 |
| Hires, holds kindly | 4 | 4 | 4 | 4 | 16 of 16 | 16 | 14.5 | 0.0 |
| Hires, holds one leg | 4 | 4 | 4 | 4 | 16 of 16 | 16 | 14.5 | 0.0 |
| Pays nobody, works captives | 3 | 3 | 4 | 3 | 13 of 16 | 13 | 11.4 | 0.0 |
| Pays nobody, holds kindly | 3 | 3 | 4 | 3 | 13 of 16 | 13 | 11.4 | 0.0 |
| Pays nobody, holds one leg | 3 | 2 | 4 | 3 | 12 of 16 | 13 | 11.7 | 0.0 |

- **A crew of free people is as good as any.** Asking, freeing or never holding anybody wins as often as keeping people.
- **Growing the crew matters more than what is bought.** Four people are enough on the Kestrel and nowhere else.
- A gun, a harpoon, benches or chain shot first all won, so these voyages cannot rank them.
- **The Crownfall is the hardest ship for a captain who pays nobody**: 8 of 16 over the longer run above.

## Proposed

| | What | Why |
| --- | --- | --- |
| Keep | Free recruitment, prices, her difficulty | Every hull can be won by hiring, and without paying anybody |
| Look at | How she judges our speed | She chooses her plan before our damage is put back on the ship, so she takes us for undamaged and boards less often than she would. Letting her see it won the Crownfall that pays nobody 16 of 16 voyages instead of 8, so it changes her difficulty and was left alone |
| Look at | Her standing off from beyond 800 | She is much stronger there. Until that is settled every voyage battle cannot open further away |
| Look at | Two points in the sails switching raids off | Few fights open with a raid at all: 48 of 768 above |

## Not shown

- Only a few seeds. Differences of one or two voyages mean nothing.
- Single fights use the opening crew on the last leg too, which no sensible captain would.
- The captains pick chain by a fixed rule. A person who watches her sails may do better or worse with it.
- Not measured yet from #81: walking times on the galleon, gun coverage, crews of 16 to 24, revolts, gold over time, and reconciling saves at every stop.
- Comfort, clarity and fun need people and a real phone (#65).
