# The Heist

[Cargo raid #122](https://github.com/BAKERSLCB/skeleton-crew/issues/122) · Fleet playtest · 31 December 2026

**Rob the Black Fin and get back alive before either ship sinks.** The Black Fin can lose her payroll with the entire enemy crew still standing. Sinking her fails the raid.

## Play

1. Open [Cargo raid](http://localhost:5173/skeleton-crew/fleet.html?mission=raid) with `npm run dev`, or choose **Cargo raid** in Fleet. Try the brigantine Wayward first.
2. In **Sea**, tap **Pick crew**. The suggestions leave Kit at the wheel and Rook at Cannons. Tap portraits to change who goes. Swipe or use the arrows to reach everyone on a crowded ship. The clock waits while the list is open.
3. Tap **Board with 2**, then tap anywhere in the gold frame around **Cargo 1**. The other hold has no chest. Press play. The ships start 120 m apart, already closing. The pirates can cross at 60 m.
4. Follow the party on the order strip. One guard can tie up one pirate. A free hand needs one uninterrupted second at the chest. A lone pirate might need help. The hook has to cool down before anyone else can board.
5. Wait for a name and **has the chest**. Tap **Come home** in Sea to recall the pirates who have landed. If you’re aiming or boarding, look for the gold chest on **Sea**. You can finish the pending order after recalling the party. The chest follows the carrier back to the rail and across the rope. You can also recall one person through their own orders.

If the carrier falls, the prize returns to the hold. The crew can try again. Pulling away abandons the raid. A broken line follows the usual halfway rule. The carrier has to reach their own ship alive, even if the rope parts an instant before they land. Any hull sinking on the delivery tick takes precedence.

Voyage, Single fight and Cargo raid have separate saves. A raid resumes paused. On a six-fight **Fleet voyage**, the chest is optional in fights 3 and 5. Bring it back, then win the battle to add 20 gold. An escape pays nothing. The original voyage and its bell keep their own rules.

## Why would anyone stay at their post?

We tried sending every defender to Cargo as soon as the hook held. On Wayward’s opening, **both thieves were down at 27.6 seconds**. All ten enemies survived. For 11.7 seconds the Black Fin had nobody at the wheel or working a gun. Even five pirates from the brigantine failed to take the chest. A full galleon could brute-force its way through. That made the size of your roster decide too much.

The playable version responds to what the Black Fin can see. A boarding order in a paused menu tells her nothing. When the line holds, she sends spare hands to guard Cargo and meet the landing. A bigger party landing or a thief moving the prize calls more of her crew off stations. She keeps a hand for the wheel and a gun. Defenders travel through the ship, so they can arrive late. Her own boarding party can keep fighting on your ship.

We tried other orders for the same opening with Nell and Vesper.

| Black Fin’s orders in the experiment | What happened |
| --- | --- |
| Meet the landing with all ten | Both thieves fell at the rail by 23.5 s. Neither reached the hold. |
| Reserve the helmsman and a gunner, send the other eight to Cargo | They stopped the pair at 28.4 s. Nobody went to attack Wayward. |
| Keep the normal guard until the chest moves, then send everyone aboard after Nell | Two had already boarded Wayward. The other eight gave chase at 28 s. Nell beat them home with 71 HP. |
| Send all ten to Cargo when both raiders are actually after the helm | The pair captured the helm at 25.4 s without taking a hit. The playable defence held the wheel and both raiders were down by 44.3 s. Neither attempt secured the chest. |

A captain who only cares about protecting Cargo could justify a heavy guard. We chose a captain who also wants to board Wayward and has to guess where the raiders are going. That leaves a short opening for a small crew.

One Wayward run unfolded like this.

| Battle time | What happened |
| --- | --- |
| 16 s | Gull went to the rail and Shoal went to Cargo 1. |
| 17.7 s | Nell landed. Vesper followed and met a defender at the rail. |
| 23.7 s | Nell reached Cargo 1. Shoal kept her busy. Brine and Rust attacked Wayward’s cannons and helm. |
| 26.9 s | With Vesper in the room, Nell finished opening the chest. |
| 27 s | The captain recalled both. A third pirate joined the defence and Wraith covered the rail. |
| 36.1 s | Nell reached Wayward with 64 health displayed. Both hulls were at 180. All ten enemies were conscious, including two aboard Wayward. Vesper was on her way back. |

## What if we beat all ten?

We sent **all 14 pirates from Crownfall**. In this experiment the Black Fin orders all ten to guard Cargo to the last pirate, even when only her helmsman and gunner are left. We played the same fight twice. Fox took the chest at 43.3 seconds in both runs.

| When Crownfall recalled the party | Who got the chest home | Our crew still up | Enemy crew still up |
| --- | --- | ---: | ---: |
| One second after pickup | Fox at 55.2 s | 7 | 7 |
| Two seconds after the last defender fell | Moss at 82.6 s | 3 | 0 |

In the long fight Fox went down at 48 seconds. Ivy took the chest, then dropped it too. Moss picked it up at 58.9 seconds. The last defender fell at **69.7 seconds**. The fight was over and the mission was still live. Moss had to make it back across the rope. Calling early saved 27.4 seconds and left four more of our crew standing.

Defeating every enemy pirate alone does not win a fleet battle. In a single fight the captain still has to sink the ship. A dedicated raid rewards the extraction, so the captain can order the return while the enemy still has people, guns and a ship.

We also tried it with the **playable defence** and touch orders. Crownfall sent all 14 to the helm. At 87.1 s the Black Fin had nobody left and the chest was still in Cargo 1. We sent the 13 survivors down to it. Nell got home at 105.2 s in Chromium and 105.1 s in WebKit, where we reloaded after the last defender fell. Sending the same 14 straight to Cargo got Vesper home in 46.5 s with eight opponents still up.

The helm run caught the old advice to sink her. The card now gives the hold’s name, then asks for the chest back. The defeated crew can no longer announce a new broadside. While paused, the return order shows that the carrier still has to reach the rail. On a voyage the card offers the optional chest until delivery, then calls for the guns.

## What the replays changed

These are scripted runs on a fixed opening. The captain orders the party out before play and checks once per second for the pickup. The wait column adds seconds to that response. An attempt stops when the party falls, drops the chest, wins or reaches 120 s. A dropped chest does not end a live game.

| Wayward party | Wait | Most defending before / after pickup | Outcome |
| --- | ---: | ---: | --- |
| Nobody | — | 0 / — | At 120 s the enemy had 133 hull left and Kit, Rook and Nell were down. |
| Nell | — | 2 / — | Stopped in Cargo. Down at 42.1 s. |
| Nell and Vesper | 0 | 2 / 3 | Home at 36.1 s with 64 HP. |
| Nell and Vesper | 4 | 2 / 3 | Home at 40.1 s with 29 HP. |
| Nell and Vesper | 8 | 2 / 3 | Home at 44.1 s with 2 HP. |
| Nell and Vesper | 14 | 2 / 3 | Nell fell at 36.4 s. The chest was back in Cargo. |
| Three | 0 | 3 / 4 | Vesper home at 37.9 s with 85 HP. |
| Five | 0 | 5 / 6 | Vesper home at 38.9 s with 94 HP. |

**Keep the one-second pickup and the growing response for now.** In the first version, Nell alone and Nell with Vesper both made the trip in 34.1 seconds. A guard makes the escort matter. A larger party gave the carrier more protection but took longer to get out and left fewer hands at home. Kestrel, Tempest and Crownfall also won with two pirates, in 25.6, 31.6 and 36.1 seconds respectively.

In a separate check we tried every pair of Wayward’s six pirates. Here we measured the delay directly from pickup. Calling exactly one second later got all 15 pairs home against the playable defence. Waiting 12 seconds got 10 pairs home. With all ten enemies sent to Cargo, none of the 15 pairs managed to open the chest. These are outcomes for a fixed opening. They do not predict a player’s success rate.

**A blocked opening is recoverable.** With Nell pinned, the captain sent Vesper and Ada when the hook was ready. Nell went down, but Vesper got the chest home at 57 seconds with 79 HP. Sending just Vesper left the chest in the hold after 100 seconds. The phone test now takes the rescue through to victory after switching saves.

On three complete Wayward voyages (seeds 11–13, hire first), a pair earned the third fight’s 70 gold including the chest. Two pirates also earned 90 in the fifth fight against a frigate. Against either galleon in those saves, two never reached the hold within 85 seconds. Five got the chest home in 32.5 and 35.5 seconds and both fights paid 90. The picker now suggests more hands against a voyage galleon. The player can still choose any party.

A second pass used touch controls from the seed 11 harbour saves. After delivery and a reload, both purses stayed put until victory. The third fight took the purse from 50 to 120, the fifth from 149 to 239. The log named Nell and Vesper respectively. A separate [revolt test](../src/fleet/cruise-revolt.test.ts) covers the carrier leaving in the boat after delivery. The gold stays on board.

## Repeat the checks

```sh
npm test -- src/fleet/cargo-raid.test.ts src/fleet/raid-defence.test.ts
npx vite-node scripts/raid-report.ts
npm run build:ink
python3 -m http.server 4972 --bind 127.0.0.1 --directory work/ink-preview
```

With the server running, use a second terminal.

```sh
CAPTURES=work/raid node scripts/fleet-browser.mjs http://127.0.0.1:4972/fleet.html --raid --engines chromium,webkit
```

- [The report](../scripts/raid-report.ts) measures landing, pickup, staffing, ship damage and delivery. Voyage captains close during the attempt and return to the usual response after delivery or 75 seconds. Each settled voyage is read back.
- [The comparison](../src/fleet/raid-defence.test.ts) changes only enemy job assignment for the Cargo, rail and pursuit experiments. It also sends the pair after the helm under both defences and plays the full galleon fight with both recall orders.
- [The phone test](../scripts/fleet-raid.mjs) uses touch coordinates on the painted ship. It checks the edge of Cargo 1 with labels hidden, an empty selection, pauses, two reloads, replay, a blocked solo pirate, three independent saves and a crowded galleon. On the short screen the captain recalls Nell while steering. Later, with Aim open, the captain recalls Vesper, picks a new target and finishes the rescue. Nell gets home at 37.2–37.4 s across these runs. The runs use headless Chromium and WebKit with phone viewports. Physical devices remain a separate check under [#65](https://github.com/BAKERSLCB/skeleton-crew/issues/65).

The helm trial exposed a missing cue. Kit’s fight at the wheel hid both the pickup and the return order. Sea now offers Come home even while Helm, Aim or Board is active. Zoomed in, a gold chest marks Sea. The marker left every header button in place and every enemy room clear in Chromium and WebKit across 15 sizes from 480×300 to 1280×720. Next, watch how quickly a player notices it under pressure.

Keep [Prison Break](https://github.com/BAKERSLCB/skeleton-crew/issues/123), [Sabotage](https://github.com/BAKERSLCB/skeleton-crew/issues/124), [Stolen Secrets](https://github.com/BAKERSLCB/skeleton-crew/issues/125) and [Dead or Alive](https://github.com/BAKERSLCB/skeleton-crew/issues/126) independent until their playtests settle the details.
