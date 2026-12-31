# Playing the built voyage in a browser

`npm run test:browser` serves `dist/` at `/skeleton-crew/`, opens it in Chromium and WebKit, and plays it through the real interface. It fails on a control a captain cannot reach, a wrong balance or warning, any 4xx response, any request outside the Pages path, and any page or console error.

A balance, clock or warning counts only if a captain can read it: on the screen, not hidden or transparent, not covered and not cut short. The same goes for a control, which must also be 44 px each way on a phone. What lies over text that ignores taps, such as the paused banner, is not checked. The last screen of each scenario is watched for another half second, so a late error or missing asset still fails it.

```sh
npm ci
npx playwright install chromium webkit   # once; the version is pinned in package.json
npm run build
npm run test:browser
npm run test:browser -- fog-defeat       # only the scenarios whose name contains this
```

An engine that is not installed is skipped, unless you ask for it by name.

| Variable | Use |
| --- | --- |
| `BROWSERS` | Engines to play in, such as `chromium` or `chromium,webkit`. A missing one is then an error. |
| `WORKERS` | Scenarios at once, 3 by default. Each has its own browser context and storage. |
| `CAPTURES` | Directory for a screenshot of every screen. |
| `VERBOSE=1` | Prints the passages and orders each scenario gave. |
| `DIST`, `PORT` | Another build to serve, or a fixed port. |
| `PLAYWRIGHT_CORE` | An external Playwright entry module. |

## Scenarios

The seed fixes the chart and every battle's dice. The passages and orders matter as much, so they are listed here and in the script.

| Name | Screens | Seed and route | What it proves |
| --- | --- | --- | --- |
| `victory` | 667×320, 844×390, 1440×900 | 22: `sea-1-0` drowned gold, `sea-2-0` keeping the drowned hands, `sea-3-0` port, `sea-4-0`, `sea-5-0` haunted reef, the last shipwright, Sovereign | Aim, power, boarding, retreat and All hands. Two recruits bought, with a reload between them. A reload mid-battle returns to the same opening. The last shipwright is declined, then does one job for two quick taps, and is gone after a reload. Three wins with a crew of five. An order for the pumps, tapped as the salvage rig goes down, does not sail on. The spoils cannot be skipped, outlive a reload and are given once for two clicks; the Crew dialog and the port name them. The ending names the guns, remembers the boarder and lists the shipwright's work. Restart leaves nothing behind. The first victory brings the second crew once: it survives a reload and a cleared list of past voyages, the title gives the day she sank, backing out of the choice sails nothing, and the Old Watch still sails. Every ending shows gold, hull and standing above the buttons before any scrolling. |
| `second-crew` | 667×320, 844×390 | 22 with the Red Watch: `sea-1-1` empty the till, `sea-2-1` keeping the drowned hands, `sea-3-0` port, `sea-4-0`, `sea-5-0` haunted reef, Sovereign | A victory among the past voyages, from before there was a logbook, brings the second crew when the title opens. Both crews can be read and chosen without scrolling, the Old Watch picked first. The Red Watch stand at their posts with their own marks, and the field guide, the boarding tip, the crew list and the ending name them and nobody else. Juno boards the enemy Cannons. The crew survives reloads on the chart, in port with a recruit and in the middle of a battle. That victory has no date on the title. What a crew gives up is not in the colour of a gain. A second victory brings nothing, two taps low on Back leave the ending in place, and the next voyage offers the Old Watch first again. |
| `fog-defeat` | 667×320, 1440×900 | 2: `sea-1-2` lose to the dead captain, `sea-2-2` in the fog, keeping the cutlasses, `sea-3-0` row with the lamplighter, `sea-4-1` in the fog | The chart marks safe, dangerous, fatal and unreachable stops, and the wreck on each treacherous passage, paid once for its hull. The dead captain's promise is shown before `sea-3-0` and settled there once, across a reload. The first contact costs 30 hull and the ship slips one depth clear. The warning outlives a reload. A normal passage is then safe. The second contact ends the voyage before its battle, and the ending names both places, counts the treacherous passages and lists the wrecks and the kept promise. Restart. |
| `sunk` | 667×320, 844×390 | 22: `sea-1-1` empty the till, `sea-2-1` with guns, ward and sails unpowered | Losing a battle on its own ticks. An order for the guns, tapped as the ship goes down, starts no new voyage. The title offers no finished voyage, and a reload records it no second time. A full list of past voyages fits, shows a stored name as text, and clears without touching the voyage under way. |
| `tips` | 667×320, 667×375, 844×390 | 22: `sea-1-1` open the casks, `sea-2-1` | The opening tip, the boarding tip and the fire shot tip can be read and dismissed. None lies over the crew, the power, Crew orders, All hands or Resume. Each gives way to an order's answer. A press that lands just as a tip stops the fight, on a room, a pirate, a system, any button or key, changes nothing and leaves the tip in view. The fire tip leaves the tab of the room it names in view, comes back after a reload while it is unanswered, and the pirate it names, sent then, smothers the shot. |
| `salvage` | 667×320, 844×390 | 22: `sea-1-0` drowned gold, `sea-2-0` keeping the drowned hands, `sea-3-0` port, `sea-4-0` | The salvage rig's habit stands on the chart before Sail, in her opening and in the field guide. The hook on Cargo hold is named with its time and what it costs. With Nell in the rig's own Cargo hold the warning says yours cannot be stripped. A reload mid-battle returns to the same opening. Left alone, her boarder strips the hold; Nell, sent there, stops him. Sunk without the bell she pays 35 gold and nothing else, and the chart then offers nothing for her. The Black Fin at `sea-2-0` shows no such habit. |
| `bell` | 667×320, 844×390 | 22: `sea-1-0` drowned gold, `sea-2-0` keeping the drowned hands, `sea-3-0` port, `sea-4-0`, `sea-5-0` Widow's Passage, Sovereign | The salvage rig's bell stands on the chart before Sail with what it asks and what it is good for, and the Black Fin has none. Nell takes it from her Cargo hold; a reload hangs it back and starts the attempt again. The second time she is ordered home with it, lands, and it is not in the save until the rig sinks. After the win, and after each of two reloads, there is one bell, one line in the log and one in Nell's record. The chart and the Crew dialog name it and say what it is for. The Sovereign's curse then brings up Ring bell. A reload after ringing brings back her fight, the same curse and the whole bell. Rung again, it breaks the curse; the voyage is won, and the log and the ending say who recovered the bell and what it saved. It is among the past voyages once, also after a reload, with nothing to continue. |
| `ward` | 667×320, 844×390 | 10, with a save written by the script: `sea-4-1` | The Salt Witch, her habit and her 35 gold stand on the chart from the first day and before Sail, with no word of a bell. Her first great ward stops the fight once with a tip. A reload while it is open brings back the opening, then the same tip. One shot at her Ward-witch stops the first ward. The second is left to rise, and Nell brings it down by holding the room. She is sunk, pays once and leaves no bell. |
| `curse` | 667×320, 844×390 | 22, with a save written by the script: Sovereign | At half hull her curse stops the fight once with a tip that names the room, the cost and the answers. A reload in the middle of it brings back the opening, then the same room at the same second, with the tip unanswered. The countdown stands still in pause, in portrait and in a hidden tab. There is no bell button without a bell. Two pirates walk there and hold it off; the voyage is won, paid once and logged. |
| `curse-boarded` | 667×320, 844×390 | 22, with the same save | Nell breaks the curse in her Ward-witch, without a bell. The ending and the log say so. |
| `curse-bell` | 667×320, 844×390 | 22, with the same save and a bell | Two quick taps on Ring bell spend one bell and break the curse, and give no other order. Two on All hands, beside it, do not ring it, and neither button moves when the other goes. The log names who recovered it and what it saved. Rung while the tip is open, it closes the tip for good; for this the script puts the save from before it back. |
| `chainshot` | 667×320, 844×390 | 22: `sea-1-0` drowned gold, `sea-2-0` keeping the cutlasses, `sea-3-0` port, `sea-4-0`, `sea-5-0` Widow's Passage, the last shipwright, Sovereign | Chainshot bought with the voyage's own gold after reading the whole comparison without scrolling. With Nell sent to Cargo hold at `sea-4-0`, the salvage rig's first fire shot has the command line as soon as it is marked. A double tap on Buy pays once and switches nothing. The loaded weapon outlives a reload in port, where the cutlasses are named beside it, and at the boss's opening. It jams the enemy Cannons, and cannot be switched once the fight runs. The ending lists the cutlasses, Chainshot and the shipwright's work. |
| `interrupted` | 667×320, 844×390 | 22: `sea-1-1` open the casks, `sea-2-1` | Pause, a turn to portrait mid-battle and another over the field guide, which opens at its beginning, on the ordinary browser clock. |
| `still` | 667×320, 844×390 | 22: `sea-1-1` open the casks, `sea-2-1` | A settled paused battle makes no canvas call and changes nothing on the page. A late painting, selection, order, dialog, resize, turn, pixel ratio, motion setting, return from the background or restored canvas each redraws it, then it settles again. One frame loop throughout, and no clock jump after a pause. |
| `warned-once` | 667×320 | 22, with an uneasy crew: `sea-1-1` open the casks | The mutiny warning stays silent after a reload and sounds on the next arrival. |
| `double-tap` | 667×320, 844×390 | 22: `sea-1-0` drowned gold, `sea-2-0` keeping the drowned hands, with a mutiny behind them | Two quick taps on Keep take the spoils and leave the mutiny unanswered, though its bribe opens under the finger. The same tap a moment later pays once. Two quick taps on Sail stop at Lantern Cay instead of leaving it, and two on Leave port stop at the chart. |
| `widow-taps` | 812×335 with a notch | 22, with a save written by the script: `sea-5-0` | Two quick taps on Sail open the Widow's Passage without choosing the answer under the finger. Two on that answer choose it and stay on the chart. |
| `promised` | 667×320, 667×375, 844×390; 812×335, 812×375 and 844×390 with a notch | 7, 2 and 4, with a save written by the script: a crew near revolt, and an idol about to wake with the last shipwright or a wreck in rough water, or the salvage rig and her bell behind a wreck | The three fullest panels a chart can show are read to the last word above the home indicator, Sail is in reach and the page does not scroll. |
| `insets` | 667×320, then 740×360, 812×330, 844×340, 667×375, 844×390 | 22: `sea-1-0` drowned gold, `sea-2-0`, `sea-3-0` port, `sea-4-0` | With a notch and a home indicator nothing scrolls and no button lies under either. With a crew of five and Rook aboard the enemy, no name or place on a crew card is cut short. |
| `keyboard` | 1440×900 | 22: `sea-1-1` empty the till, `sea-2-1` | No mouse at all. Dialogs trap focus and return it. Escape cannot skip the captain's decision. |

A size with a notch is played in Chromium only, because WebKit cannot pretend to have insets; its name ends in `-notch`.

Purses, hulls and warnings are asserted at each step. When a rule changes, expect a route to need another look: run with `VERBOSE=1` and `CAPTURES`, then update the route here and in the script.

## What the test controls

Two scripts run in the page before the game loads. Neither exists in the game, and there is no test switch in the production build.

- **Seed.** A new voyage draws one 32-bit number from `crypto.getRandomValues`. The test supplies that number and leaves every other call alone.
- **Clock.** `requestAnimationFrame` callbacks still run and draw, but their timestamp stands still. The test then plays queued frames 200 ms apart, two ordinary combat ticks each and within the game's own frame limit. A three-minute battle takes a few seconds and plays the same on any machine. `interrupted`, `still` and `warned-once` do not use this. The last two count canvas calls, page changes, animation frames and warning sounds instead.

The test reads the saved voyage to check it. It never writes to the save, the purse or the battle, with a few exceptions. No short route makes the crew uneasy, so `warned-once` lowers their morale and loyalty in the save, `double-tap` also puts a mutiny in it, and `promised` also moves the ship and adds a promise. `widow-taps` only moves the ship. `ward` moves it to the stop before the Salt Witch and marks the earlier tips as seen. `curse` and `curse-boarded` move it to the last approach and mark the earlier tips as seen; `curse-bell` adds a bell as well. `sunk` and `second-crew` fill the list of past voyages, which has a key of its own.

## When it fails

`work/browser-failures/<engine>-<scenario>-<size>/` holds:

- `failure.json`: engine, seeds, viewport, every passage and order so far, and the error.
- `screen.png`: the screen at that moment.
- `trace.zip`: open it with `npx playwright show-trace <file>`.

GitHub Actions attaches the same folder to the run as `browser-failures-<engine>`.

## In GitHub Actions

`.github/workflows/browser.yml` builds, plays the voyage and then runs `scripts/horizon-browser.mjs`, `scripts/fleet-browser.mjs` and `scripts/cruise-browser.mjs` against the landscape duel, the fleet battle and the fleet voyage in `work/ink-preview`. Pull requests call it with Chromium and WebKit. The Pages deployment calls it with Chromium and publishes only if it passes.

WebKit is not blocking yet, because the voyage script has only been proven in Chromium. Once it has passed there a few times, delete `continue-on-error` from the workflow.

This does not replace a phone. Playwright's WebKit is not iPhone Safari, and an ordinary real-time playthrough still belongs in the device pass.

## Checking the check

To see it catch a hidden control, add `#pause.resume{display:none}` to `src/polish.css`, build and run: every scenario stops at `#pause`. For a hidden warning, add `.status-strip small{display:none}`: every scenario stops at `.status-strip` and lists the fog line as hidden. For a control or text that is there but cannot be seen, try `#pause{opacity:0}`. For a broken asset, rename `ferryman-*.webp` in `dist/assets/`: `victory` reports the 404. Undo the change and build again afterwards.
