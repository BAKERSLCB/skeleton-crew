# Fleet playtest · Giving orders under fire

The Cargo experiment here was the starting point for [The Heist](CARGO-RAID.md). Its timed pickup was an observation. The new test plays the mission and records the actual carrier.

31 December 2026 · [#115](https://github.com/BAKERSLCB/skeleton-crew/issues/115) · Baseline `04e10db`

**Keep direct selection, the full view of the target ship and the visible boarding order. Try crew stories before adding a new map.** The developer runs the replays, checks the resulting orders and decides what to keep after each change. Reopen a decision whenever a new replay or a player finds a counterexample.

## A fight without Crew

Open `fleet.html?ship=brigantine&plan=board&rival=frigate` with a fresh save. Use touch in landscape. The check in [fleet-touch.mjs](../scripts/fleet-touch.mjs) compares the actual battle save with the orders on screen. It uses the drawn figures and room coordinates. It never writes a battle state.

| Attempt | What happened | Decision |
| --- | --- | --- |
| Select Rook, then Vesper on Wayward | The original build sent Rook from Cannons to Ward. In Chromium and WebKit at 844×390, tapping hats, bodies and boots switched the name and ring. The saved battle stayed identical. | Switch on a pirate. Send by room name or clear floor. A group still uses the whole room. |
| Send Vesper to Rook, then separate them | A tap between the two offered both portraits. The opening tap originally also picked someone on release. After the fix only the next tap chose Rook. Moving him left Vesper in place. | Keep the small chooser for ambiguous taps only. Clearing a pick leaves a walk intact. |
| Repeat on Crownfall with 14 crew | At 568×320, 667×320 and 844×390 in both engines, paused and live switches between Rook, Dax and Gale kept their orders. Only Gale moved when sent to Cannons 1. | Keep the camera steady. Move the hint above the deck so the next pirate stays visible. |
| Aim at the bottom edge of Brig, then change only the deck gun to Oars | All 20 frigate rooms were reachable immediately, down to 480×300. A miss and Cancel kept the old targets. After the notice faded both sights remained and only the selected gun had an override. | Keep the gold sight, full room outlines and the per-gun list. A miss stays in Aim. |
| Send Nell to Cannons 1 at 120 m | The original staffing warning hid the reason for waiting. The new order kept her name, room, current gap and 60 m crossing range visible. Cancel sent nobody. Call off cleared a queued trip. Sending Kit still required confirmation. | Keep the mint flag and live order separate from staffing warnings. |
| Send Nell and Vesper, clear the selection and return to Sea | At 480×300 the order cut off after “Cros…”. A second line kept the complete range visible and left room for both names. Pick and Call off stopped both pirates. | Keep the compact order on small screens. Keep the larger party count for three or more. |

Two timing checks matter. Pressing Vesper as she left Ward and releasing over the empty floor must select Vesper without sending Rook there. A second press as her Crew card closed once sent her to Armoury behind it. A controlled repeat began 170 ms after the first tap and ended 684 ms after it. The deck now checks when the press began. A slow release cannot turn that second tap into an order.

The same problem showed up at the end of a fight. At 568×320, the button for sending everyone ashore appeared under **Into harbour**. A second press started 81 ms after the first click and ended more than a second later. It sent the survivors away. Buttons now check first contact too. The [harbour replay](../scripts/cruise-browser.mjs) checks the entire save after the second press, then sends the survivors ashore with a deliberate tap.

The `--edges` replay uses 13 contact points per pirate, including taps 18 CSS pixels off centre. Rook and Vesper switched without changing the saved battle on all 104 touches across Chromium and WebKit at 844×390 and 480×300. The same runs aimed at one corner of each frigate room and boarded at the opposite corner, 4 pixels inside the borders on the larger screen and 2 on the smaller. The 80 gun targets and 80 landing orders all matched the intended rooms. This measures which taps the game accepts. It cannot measure how accurately a person will aim.

For the combined replay, put Bo on Deck gun, aim at Helm, split Deck gun to Deck gun 1, close in and send Nell to Cannons 1. Clear selection, watch from Sea, pick her again after landing and bring her home. Use reduced motion, sound off and ordinary room names hidden. Neither Crew nor a save edit is needed.

On a 667×320 WebKit run, Nell was securing the hook at 12.8 s. At 16 s she was crossing while the enemy hook and a broadside aimed at Helm both counted down. At 18.3 s she was aboard. The recall reached home by 22.9 s. Both gun orders survived. Playing on ended in a win. These times describe one fight. The regression checks the events in order so a different frame rate is fine.

Early pictures showed warnings over the top deck. A separate stress case with a shot, raiders and a line to cut still hid rooms at 480×300. Short screens now use space in the header. Keep separate warnings and a way to pick the party from Sea. Skip permanent nameplates for everyone at that scale.

Watch Harpoon when Nell gets home. In the recording, “Rust BOARDS” rose into “CLASH” as the first blow landed. The latest callout now sits closest to the fight. Earlier ones keep a line of clearance as they rise. The [spacing check](../src/fleet/effects.test.ts) repeats the landing, clash and hit at both text sizes with motion on and off.

## Which experiment earned a place?

In the first 48 scripted voyages, buying hands first and buying guns first each won 15 of 16 voyages and staffed 95% of mounted guns on average. A crew capped at six specialists won 13 of 16 and staffed 80%. This is a small set of seeds. A new port or longer route would add choices before we know how much those choices matter.

On Wayward, compare two captains who both hire first. Count one card for each pirate on each return to harbour before shopping. A pirate who sails every leg contributes five observations. The four defensive runs repeat part of the comparison above.

| Captain, seeds 11–14 | Cards | Ended in a generic victory | Victory hid a personal event | Ended in an unnamed pairing | Cards that now name a fighting partner |
| --- | ---: | ---: | ---: | ---: | ---: |
| Answer her plan | 192 | 192 | 47 | 0 | 0 |
| Board | 192 | 58 | 16 | 107 | 114 |

On seed 12, Nell boarded with Wolf in Drowned Orchard. A victory at Widow’s Reach replaced that story on her card. The new card at Mourning Quay names Wolf. Her log still shows both places, and the next battle’s Crew list keeps the connection. Opening, leaving and reopening a profile preserved the save and returned focus to the pirate.

### Would that change an order?

Replay that same seed at the third harbour. Use Hire first and the boarding captain for the first two legs. Sail immediately on leg three. Order Nell and one companion to Deck gun 1. Use the Close captain for the rest of the fight and recall both the first time either is aboard with less than 40 health. Change only the party. The numbers below are from the simulation.

| Boarding party | Recall ordered | Mean guns working out of two | Fight length | Hull left out of 180 |
| --- | ---: | ---: | ---: | ---: |
| Nell and Wolf, her old partner | 15 s | 1.90 | 269.0 s | 179.8 |
| Nell and Moss, the deck gunner | 11 s | 1.83 | 228.7 s | 180.0 |
| Nell and Jago, from Galley | 14 s | 1.91 | 284.0 s | 179.8 |
| Everyone stays aboard | — | 1.91 | 254.3 s | 178.9 |

All four choices won. Repeating the Wolf run gave the same result. A single fight cannot establish that a partnership is stronger. Keep the log as information. Leave combat and loyalty rules alone.

### Repeat on a damaged ship

On leg five of seeds 11–14, the ship arrived with 114 to 161 hull and everyone at full health. Sail before repairs. Try Nell with her last partner, the deck gunner or the person from Galley. When two choices name the same pirate, play that pairing once. Run a control with everyone at home for each seed.

| Choice | Fights won | Mean guns working in each fight, out of three | Lowest crew health observed at a decision in each fight |
| --- | ---: | ---: | ---: |
| Board | 10 of 10 | 2.73–2.85 | 30.5–38.5 |
| Stay home | 4 of 4 | 2.90–2.92 | 99.3–100 |

No one fell and neither ship escaped. On seed 12 taking Moss left **12.3 less hull** than staying home. Taking Oona on seed 13 saved **5.5 hull**. No consistent hull advantage paid for the risk. This comparison covers one ship, one target and an early recall. It says nothing about whether a human captain would choose the party differently.

### What if Nell had to bring back a prize?

For [#87](https://github.com/BAKERSLCB/skeleton-crew/issues/87), use the existing Black Fin as a stand-in for a defended shore. The script counts a second standing in Cargo as picking up a prize. Count a return only when Nell gets back alive while the battle is still going. There is no new item, reward or victory rule in the game.

Take the third and fifth harbour saves on seeds 11–14. Sail before spending. Give the enemy the boarding opening at 120 m, close in and send Nell with either the deck gunner or the person from Galley. Recall them at the next decision after pickup or if either falls below 40 health. Cove starts at 20 health on leg three of seed 14, so that pairing stays home. Play the same 15 parties under each tactic for a minute. A fall counts even if the pirate gets back up.

| Orders at home | Prize returned | Someone fell | Prize returned with no falls |
| --- | ---: | ---: | ---: |
| Cut every enemy line | 0 | 0 | 0 |
| Let the first wave land and cut later lines | 12 | 12 | 3 |
| Leave the line alone | 12 | 12 | 3 |
| Leave it alone and move two defenders to the rail | 12 | 15 | 0 |

On the third leg of seed 12, Nell came back at 31.1 s with either escort when the captain left the lines alone. With Jago away, Moss fell at home. Taking Moss instead kept everybody standing through the minute. Cutting early kept raiders out but pinned Nell at the enemy rail. Cutting later took up to 22 orders without improving the number of clean returns.

**Next decision.** Keep the choice of escort. Try one optional prize before adding a coastline. Show who is holding each rail and test whether a timely recall saves anyone. These branches of eight saves give a starting point for the next replay. They cannot predict a player's chances.

## Repeat the checks

Run the [browser checks](FLEET.md#verify) with Chromium and WebKit. Set `CAPTURES` to a directory to inspect the pictures. In the voyage suite, `ONLY="A crew memory"` isolates the touch and keyboard profile check. These commands reproduce the spending comparison, the card counts and the party replays.

```sh
node scripts/fleet-browser.mjs http://127.0.0.1:4972/fleet.html --edges
npx vite-node scripts/fleet-balance.ts routes 11-14 hire,small,guns answer
npx vite-node scripts/fleet-playtest.ts
```

Browser observations come from headless engines with phone-sized viewports and touch input. The three-warning case and the profile regression use controlled saves. [#65](https://github.com/BAKERSLCB/skeleton-crew/issues/65) remains available for physical iPhone behaviour and first-time player feedback. Neither is a prerequisite for the next developer replay.
