# The Black Fin battle in Ink

[Issue 61](https://github.com/BAKERSLCB/skeleton-crew/issues/61) is an opt-in phone playtest. Run `npm run dev` and open [the four-person working deck](http://localhost:5173/skeleton-crew/views.html?deck=1) or [the original three-person comparison](http://localhost:5173/skeleton-crew/views.html?deck=0). The [normal voyage](http://localhost:5173/skeleton-crew/) keeps its own front door and save. The duel never starts a voyage or opens a storage adapter. Orders, posts, mute and motion choices stay in this page. Restart resets the combat and preserves sound and motion choices until reload.

## Explore either ship

The Wayward opens in a continuous side cutaway. **Top deck**, **Gun deck** and **Hold** jump straight into the same drawing. Tap **Gun deck** from the opening view to watch Rook at Cannons. Pinch around a detail, drag along or across decks, or use the zoom buttons and the frame button to fit the ship. Try **View enemy** and **Your ship**. **Sea** shows the two hulls side by side or stacks them on a narrow screen.

**Top deck** only moves the camera. Jumping decks, looking around and switching ships preserve the clock state, the selected pirate and a pending Aim or Board. In the [#67 comparison](https://github.com/BAKERSLCB/skeleton-crew/pull/67), the top deck is a viewpoint and orders use the six rooms below. The [#69 playtest](https://github.com/BAKERSLCB/skeleton-crew/issues/69) adds three destinations per ship. **Help** links to the [4.8-second cannon replay](INK-SHOT.md). See the [ship layout](INK-SHIP-DESIGN.md) for the room and ladder plan.

## Give orders

- Start on the Wayward. The hull buttons and **Sea** switch views at any time. The gold **Aim** button always shows the repeating target. Under each hull, **Shot** estimates time to fire at the current rate.
- While running, the first room tap pauses. To inspect a room on the Black Fin, tap it while paused with no active command. Choose **Aim** and a room to change fire. Tapping **Cancel** before choosing a room keeps the previous target.
- Pick a pirate and tap a room on their ship. **Set post** remembers the destination. **Help → All hands to posts** sends eligible pirates back. Wounded crew heal in safe Wayward Quarters. A free pirate standing in an aimed room braces it.
- For a raid, pick a pirate, tap **Board** and choose a Black Fin room. The pirate walks to Cargo and uses the hook. **Cancel order** is available until the crossing starts. Select the pirate after landing to move them or **Retreat**. Closing the selected pirate with × leaves orders in place.
- **Power** opens the six-point budget. Free a point with − before assigning it with +. **Help** includes the guide, crew details, sound, motion and a confirmed restart.

## Walk the open deck

Open the [working deck](http://localhost:5173/skeleton-crew/views.html?deck=1). Kit starts at the Wayward’s wheel alongside the original crew of Rook, Nell and Vesper. Wake takes the Black Fin’s wheel and can leave it to fight or help with damage. The room numbers stay the same when the camera moves or the ship faces the opposite way.

| Station and ID | Hatch leads to | Wayward | Black Fin |
| --- | --- | --- | --- |
| Helm (6) | Sails (2) | Left | Right |
| Rigging (7) | Ward (1) | Centre | Centre |
| Rail (8), with the harpoon mount | Cannons (0) | Right | Left |

One pirate can work each station. More can stand nearby or walk past. A pirate starts work on arrival and stops when moving, boarding, fighting or down. The pirate assigned to the post takes priority, then the first eligible pirate by ID. **Set post** reserves a station for one pirate. Give Kit a different post before reserving the Helm for Nell. Nell can cover the wheel while Kit is away.

The six interior rooms remain the only targets for **Aim** and **Board**. Deck stations use no power, cannot flood and cannot be captured. Pirates on opposite sides can still fight there. The canvas above changes with the condition of the Sails room. Steering manoeuvres, separately targetable sails, firing the harpoon and launching raids from the rail come later.

### Try a mid-climb order

1. While paused, select **Nell**, tap **Rigging** and choose **Set post**. Tap **Helm** to give her a temporary destination. Follow the dotted route from Pumps through Cargo, Quarters and Sails to the wheel. Each step takes 1.2 seconds at full speed, for 4.8 seconds in this opening. The route favours the safest of equally short paths. Low morale and water slow the walk.
2. Start and pause as Nell climbs from Sails, around 0:04. Switch to **Sea** and back. The clock, path and remaining time should hold. Tap **Rail**. Nell keeps the part of the climb she has completed because the new route uses the same hatch. Turning back on a deck step takes time. Recall Kit 0.8 seconds after leaving Helm and the wheel stays unattended for the 0.8 seconds it takes to return.
3. Choose **Help → All hands to posts**, then resume. Nell finishes the climb, passes Kit at Helm and works Rigging. Select Nell to check her post or choose **Help** to see the crew list.
4. Restart and send Nell to **Board** the Black Fin’s **Pumps**. After landing, select her and tap the enemy **Helm**. Follow the mirrored route. **Retreat** sends her down to the enemy Cargo hold for the return crossing. Cancel before crossing to leave her at the last location she reached.

To check a crowded deck, open [six hands](http://localhost:5173/skeleton-crew/views.html?deck=1&crew=6) or [24 hands](http://localhost:5173/skeleton-crew/views.html?deck=1&crew=24). **Crew** opens the full roster. Select an individual there and watch for their mark and the extra crew count at a busy station. These are test rosters. **Help → New battle** starts another opening.

### Larger crews across a voyage

The phone battle is repeatable and never writes a save. A separate programmatic voyage exercises hiring, post assignments, injuries, relationships and port purchases between battles. Run `npm test -- src/roster.test.ts` to follow seed 7 through two wins, two hires and a reordered crew. The 24-person ceiling is a stress test value. Berths, recruiting frequency and final capacity remain open in #71. The roster issues individual orders, with group selection tracked in #72.

Use `createExpandedRun(seed)` and `new VoyageStore(getStorage, EXPANDED_SAVE_KEY)` together for the expanded voyage. An expanded checkpoint has an explicit marker and a separate storage key. Existing checkpoints keep their own crew, five-person capacity and original storage key. Loading a three-person save never awards a fourth pirate. Each store rejects the other format before it writes. The public voyage continues to use `createRun` and the default store.

## Reproduce the #67 comparison

Use [the original three](http://localhost:5173/skeleton-crew/views.html?deck=0) for the timings below. This comparison uses battle seed 61, roundshot, no charms, standard posts and production power. A **Play again** starts the same opener. The QA link [with two additional port recruits](http://localhost:5173/skeleton-crew/views.html?deck=0&crew=5) exercises the five-card layout.

| Try this | What to watch |
| --- | --- |
| Press Start and view the enemy. | At 0:15 a boarder is in Cannons and a shot threatens Cargo. Your ship takes you back in one tap. Send Nell to Cargo to see her brace. |
| Aim at Ward from the opening pause and watch the Black Fin. | Around 0:32 Keel leaves Cannons to put out the Ward fire. Send the wounded Rook to your Quarters. The badge and crew card show healing. |
| Leave the opening alone, then replay with Nell at Cannons and one point moved from Pumps to Cannons. | The first finish is about 3:42. The second is about 2:20. These are simulation times for this seed. |

The camera in `src/views/lens.ts` projects room identities into drawing and touch coordinates. On the Wayward, Sails, Ward and Cannons sit above Quarters, Cargo and Pumps, from left to right. The Black Fin mirrors the arrangement. Both ships keep the original simulation IDs and movement paths. Only visible room areas of at least 44 × 44 CSS pixels get tap targets. A ship off screen still has anchors for projectiles and boarding ropes.

Rook’s loading follows cannon charge. Recoil starts on the combat event, so changing the camera cannot trigger a shot. A single replay in the drill takes 4.8 seconds regardless of battle speed.

The presentation runs the same 0.1-second simulation and command handlers. It leaves voyage tutorials out and offers a manual guide. The optional portrait layout is for evaluation. Direct live retargeting remains a separate experiment. It would need a decision on preventing accidental changes during inspection. The prototype’s reflection, hull patching, room bonuses and shorter pacing are outside this comparison. Effects keep the existing instant combat resolution and short visual flight.

## Checks

Run `npm test` and `npm run build`. To serve the isolated phone build locally, run `npm run preview -- --base=./ --outDir work/ink-preview`. Open `/views.html?deck=1`, `/views.html?deck=0` or `/shot.html` on the printed origin. The playtest uses relative URLs. The regular voyage build stays in `dist/`. If a review host supplies a companion `designs.html`, add `data-ship-designs` to the opening `<html>` tag on the hosted battle page to link it from Help.

For repeatable touch checks, use an installed Playwright with Chromium and WebKit. Start the server and run the browser script from a second shell.

```sh
npm run dev -- --port 4761
node scripts/views-browser.mjs
node scripts/deck-browser.mjs http://127.0.0.1:4761/skeleton-crew/views.html
node scripts/ink-gesture-browser.mjs http://127.0.0.1:4761/skeleton-crew/views.html
node scripts/shot-browser.mjs http://127.0.0.1:4761/skeleton-crew/shot.html
```

The deck check opens both modes and exercises rosters of 4, 6, 16 and 24 pirates. Pass a built preview URL as the first argument to test static output. Set `PLAYWRIGHT_CORE` to an absolute `playwright-core/index.mjs` if Playwright lives elsewhere. Set `CAPTURES` to a directory for phone captures. The browser checks drive animation frames through Playwright to advance combat without modifying game state. The command tests compare full combat state, events and random draws with and without camera changes. Browser emulation leaves physical iPhone, Safari toolbar and safe-area verification for the device playtest.
