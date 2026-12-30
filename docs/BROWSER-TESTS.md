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
| `victory` | 667×320, 844×390, 1440×900 | 22: `sea-1-0` drowned gold, `sea-2-0`, `sea-3-0` port, `sea-4-0`, `sea-5-0` drowned gold, Sovereign | Aim, power, boarding, retreat and All hands. Two recruits bought, with a reload between them. A reload mid-battle returns to the same opening. Three wins with a crew of five. Restart leaves nothing behind. |
| `fog-defeat` | 667×320, 1440×900 | 2: `sea-1-2` haunted reef, `sea-2-2` in the fog, `sea-3-0` pay the ferryman, `sea-4-1` in the fog | The chart marks safe, dangerous, fatal and unreachable stops. The first contact costs 30 hull and the ship slips one depth clear. The warning outlives a reload. A normal passage is then safe. The second contact ends the voyage before its battle. Restart. |
| `sunk` | 844×390 | 22: `sea-1-1` pay the dead, `sea-2-1` with guns, ward and sails unpowered | Losing a battle on its own ticks. The title offers no finished voyage. |
| `tips` | 667×320, 667×375, 844×390 | 22: `sea-1-1` drowned gold, `sea-2-1` | The opening tip, the boarding tip and the fire shot tip can be read and dismissed. None lies over the crew, the power, Crew orders, All hands or Resume. Each gives way to an order's answer. The fire tip leaves the tab of the room it names in view, comes back after a reload while it is unanswered, and the pirate it names, sent then, smothers the shot. |
| `chainshot` | 667×320, 844×390 | 22: `sea-1-0` drowned gold, `sea-2-0`, `sea-3-0` port, `sea-4-0`, `sea-5-0` drowned gold, Sovereign | Chainshot bought with the voyage's own gold after reading the whole comparison without scrolling. The next Black Fin's first fire shot has the command line as soon as it is marked. A double tap on Buy pays once and switches nothing. The loaded weapon outlives a reload in port and at the boss's opening. It jams the enemy Cannons, and cannot be switched once the fight runs. |
| `interrupted` | 667×320, 844×390 | 22: `sea-1-1` drowned gold, `sea-2-1` | Pause, a turn to portrait mid-battle and another over a dialog, on the ordinary browser clock. |
| `still` | 667×320, 844×390 | 22: `sea-1-1` drowned gold, `sea-2-1` | A settled paused battle makes no canvas call and changes nothing on the page. A late painting, selection, order, dialog, resize, turn, pixel ratio, motion setting, return from the background or restored canvas each redraws it, then it settles again. One frame loop throughout, and no clock jump after a pause. |
| `warned-once` | 667×320 | 22, with an uneasy crew: `sea-1-1` pay the dead | The mutiny warning stays silent after a reload and sounds on the next arrival. |
| `insets` | 667×320, then 740×360, 812×330, 844×340, 667×375, 844×390 | 22: `sea-1-0` drowned gold, `sea-2-0`, `sea-3-0` port, `sea-4-0` | With a notch and a home indicator nothing scrolls and no button lies under either. With a crew of five and Rook aboard the enemy, no name or place on a crew card is cut short. Chromium only: WebKit cannot pretend to have insets. |
| `keyboard` | 1440×900 | 22: `sea-1-1` pay the dead, `sea-2-1` | No mouse at all. Dialogs trap focus and return it. Escape cannot skip the captain's decision. |

Purses, hulls and warnings are asserted at each step. When a rule changes, expect a route to need another look: run with `VERBOSE=1` and `CAPTURES`, then update the route here and in the script.

## What the test controls

Two scripts run in the page before the game loads. Neither exists in the game, and there is no test switch in the production build.

- **Seed.** A new voyage draws one 32-bit number from `crypto.getRandomValues`. The test supplies that number and leaves every other call alone.
- **Clock.** `requestAnimationFrame` callbacks still run and draw, but their timestamp stands still. The test then plays queued frames 200 ms apart, two ordinary combat ticks each and within the game's own frame limit. A three-minute battle takes a few seconds and plays the same on any machine. `interrupted`, `still` and `warned-once` do not use this. The last two count canvas calls, page changes, animation frames and warning sounds instead.

The test reads the saved voyage to check it. It never writes to the save, the purse or the battle, with one exception: `warned-once` lowers the crew's morale and loyalty in the save, because no short route makes them uneasy.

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

To see it catch a hidden control, add `#pause.resume{display:none}` to `src/polish.css`, build and run: every scenario stops at `#pause`. For a hidden warning, add `.status-strip small{display:none}`: every scenario stops at `.status-strip` and lists the fog line as hidden. For a control or text that is there but cannot be seen, try `#pause{opacity:0}`. For a broken asset, rename `ferryman-*.webp` in `dist/assets/`: `fog-defeat` reports the 404. Undo the change and build again afterwards.
