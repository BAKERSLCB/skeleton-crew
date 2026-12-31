# Fleet voyage: what the numbers say

A first measurement for [#81](https://github.com/BAKERSLCB/skeleton-crew/issues/81), made on `main` at b6b53f9 with the Black Fin's plan (#80). **No rule was changed.** Scripted captains gave the orders. No person or phone was involved.

```sh
npx vite-node scripts/fleet-balance.ts battles 1-8
npx vite-node scripts/fleet-balance.ts openings 1-6
npx vite-node scripts/fleet-balance.ts cruises 1-4
```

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

## One battle

Seeds 1–8, against her ship of the first and of the last leg, with the four people a voyage begins with and chain shot aboard. Each cell is won / lost / got away / no end, of 16.

| Captain | Kestrel | Wayward | Tempest | Crownfall | Longest | Hull lost | Orders a minute |
| --- | --- | --- | --- | --- | --- | --- | --- |
| none | 8/8/0/0 | 1/8/7/0 | 1/8/7/0 | 0/8/8/0 | 368.9 s | 104.3 | 0.0 |
| hold | 8/8/0/0 | 1/8/7/0 | 1/8/7/0 | 1/8/7/0 | 368.9 s | 96.5 | 4.2 |
| answer | 16/0/0/0 | 8/0/8/0 | 8/0/8/0 | 8/0/8/0 | 416.8 s | 53.4 | 8.5 |
| close | 16/0/0/0 | 8/0/8/0 | 8/0/8/0 | 8/0/8/0 | 416.8 s | 53.5 | 8.3 |
| board | 16/0/0/0 | 16/0/0/0 | 16/0/0/0 | 16/0/0/0 | 372.4 s | 40.7 | 7.3 |
| swarm | 16/0/0/0 | 16/0/0/0 | 16/0/0/0 | 16/0/0/0 | 372.4 s | 40.7 | 7.3 |
| chain | 8/8/0/0 | 8/8/0/0 | 8/8/0/0 | 8/8/0/0 | 589.9 s | 94.6 | 11.8 |
| chain-on | 8/8/0/0 | 8/8/0/0 | 8/8/0/0 | 8/8/0/0 | 707.7 s | 99.3 | 13.5 |
| canvas | 16/0/0/0 | 8/0/8/0 | 8/0/8/0 | 8/0/8/0 | 359.2 s | 73.0 | 8.9 |

- **Doing little usually fails.** The Kestrel wins her first fight anyway. The other three hardly win at all.
- **Answering her card never lost**, but half the fights on the three larger ships end with one ship getting away.
- **Boarding is the strongest answer.** It won all 64, cost the least hull and took fewer orders. With four people "as many as possible" is the same party of two, so `swarm` says nothing here.
- **Chain shot is a trap.** The same orders with round shot at the rigging lost none of 64. With chain shot they lost 32.
- Every fight ended.

## Where a voyage battle opens

Voyage battles open at a gap of 540, inside her hook range of 600. Seeds 1–6, of 12 fights in each cell. The last two columns are means over the fights she opened to board, where it happened at all.

| Captain | Opens at | Tie boards | Kestrel | Wayward | Tempest | Crownfall | Opened to board | First hook | First raider |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| answer | 540 | no | 12/0/0/0 | 6/0/6/0 | 6/0/6/0 | 6/0/6/0 | 18 of 48 | 2.1 s | 203.1 s |
| answer | 900 | no | 12/0/0/0 | 5/0/7/0 | 12/0/0/0 | 6/0/6/0 | 18 of 48 | 43.4 s | 185.1 s |
| answer | 1200 | no | 12/0/0/0 | 5/0/7/0 | 6/0/6/0 | 6/0/6/0 | 18 of 48 | 76.8 s | - s |
| hold | 540 | no | 6/6/0/0 | 1/6/5/0 | 1/6/5/0 | 1/6/5/0 | 18 of 48 | 2.1 s | 7.1 s |
| hold | 900 | no | 6/6/0/0 | 1/6/5/0 | 1/6/5/0 | 1/6/5/0 | 18 of 48 | 15.4 s | 20.4 s |
| hold | 1200 | no | 6/6/0/0 | 1/6/5/0 | 1/6/5/0 | 1/6/5/0 | 18 of 48 | 24.1 s | 29.1 s |

- **At 540 her raid cannot be seen coming.** The hook flies at 2 seconds and, unless the line is cut, a raider is aboard at 7.
- **At 900** there are 15 to 43 seconds to read her card and answer, and nobody did clearly worse for it here.
- **At 1200**, where a single battle opens, the captain who answered was never boarded.
- An earlier trial over ten whole voyages, at 1200, cut the Wayward from 10 won to 5. So this needs whole voyages before it is changed.
- Letting her board on a tie in speed changed nothing in these fights. Every fight here starts from the ordinary power settings. It matters for a captain who keeps two points in the sails between legs, who is hardly ever boarded.

## Whole voyages

Seeds 1–4 on each ship, with the captain who answers her card. Each ship's cell is voyages won of 4. Then people aboard on the last leg sailed, and people lost.

| Captain | Kestrel | Wayward | Tempest | Crownfall | Won | Aboard | Lost |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Hire first | 4 | 4 | 4 | 4 | 16 of 16 | 13.8 | 0.0 |
| Repair first | 4 | 4 | 4 | 4 | 16 of 16 | 13.7 | 0.0 |
| Pays nobody | 4 | 4 | 4 | 3 | 15 of 16 | 7.3 | 0.0 |
| Stays at four | 4 | 0 | 0 | 1 | 5 of 16 | 4.0 | 0.0 |
| Six at most, specialists | 4 | 2 | 4 | 3 | 13 of 16 | 6.0 | 0.0 |
| Hires, asks hers | 4 | 4 | 4 | 4 | 16 of 16 | 14.9 | 0.0 |
| Hires, pays for freedom | 4 | 4 | 4 | 4 | 16 of 16 | 14.4 | 0.0 |
| Harpoon first | 4 | 4 | 4 | 4 | 16 of 16 | 13.1 | 0.0 |
| Benches first | 4 | 4 | 4 | 4 | 16 of 16 | 12.9 | 0.0 |
| Chain shot first | 4 | 4 | 4 | 4 | 16 of 16 | 13.7 | 0.0 |
| Hires, works captives | 4 | 4 | 4 | 4 | 16 of 16 | 14.8 | 0.0 |
| Hires, holds kindly | 4 | 4 | 4 | 4 | 16 of 16 | 14.8 | 0.0 |
| Hires, holds one leg | 4 | 4 | 4 | 4 | 16 of 16 | 14.9 | 0.0 |
| Pays nobody, works captives | 4 | 4 | 3 | 4 | 15 of 16 | 11.1 | 0.0 |
| Pays nobody, holds kindly | 4 | 4 | 3 | 4 | 15 of 16 | 11.1 | 0.0 |

- **A crew of free people is as good as any.** Asking, freeing or never holding anybody wins as often as keeping people. Holding them brings no advantage in these voyages.
- **Growing the crew matters more than what is bought.** Four people are enough on the Kestrel and nowhere else. Paying nobody still wins 15 of 16.
- A gun, a harpoon, benches or chain shot first all won, so these voyages cannot rank them.

## Proposed

| | What | Why |
| --- | --- | --- |
| Keep | Free recruitment, prices, her difficulty | Every hull can be won by hiring or without paying anybody |
| Tune first | Chain shot | It loses fights round shot wins. Tear canvas faster, or stop the page from recommending it |
| Tune next | Open voyage battles near 900 | Her plan is only worth reading if there is time to. Measure whole voyages on the Wayward first |
| Look at | Boarding | The best answer everywhere here. Check it with bigger crews on both sides before weakening it |
| Look at | Two points in the sails switching raids off | See the note on ties |

## Not shown

- Only a few seeds, and on one leg most seeds end alike: the hulls and crews matter more than the dice. Small differences mean nothing.
- Fights use the opening crew on the last leg too, which no sensible captain would.
- Not measured yet from #81: walking times on the galleon, gun coverage, crews of 16 to 24, revolts, gold over time, and reconciling saves at every stop.
- Comfort, clarity and fun need people and a real phone (#65).
