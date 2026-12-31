# Skeleton Crew · where things stand

Written on 31 December 2026, so that anybody can carry on from here. It follows the [first handoff](https://github.com/ch-leon/skeleton-crew/blob/docs/handoff/docs/SKELETON-CREW-HANDOFF.md) of 30 December, which is still right about the direction of the game. The live state of an issue or pull request beats anything below.

## What there is

- **The public voyage** (`index.html`): six jumps east to the Pale Sovereign, on the Wayward. This is what GitHub Pages publishes, from `main`.
- **The fleet battle and voyage** (`fleet.html`, epic [#59](https://github.com/ch-leon/skeleton-crew/issues/59)): four ships on one landscape battlefield, with harbours, fittings, captives, revolts and an enemy with a plan. It is not published. Build it with `npm run build` and serve `work/ink-preview`.

Start with [SPEC.md](SPEC.md) for the voyage, and [FLEET.md](FLEET.md), [FLEET-RULES.md](FLEET-RULES.md) and [FLEET-CRUISE.md](FLEET-CRUISE.md) for the fleet. [BROWSER-TESTS.md](BROWSER-TESTS.md) and [BENCHMARK.md](BENCHMARK.md) explain the checks.

## Last pull requests

#104 and #105 are merged. Merge the other two if they are still open. All four were tried together and do not conflict.

1. [#104](https://github.com/ch-leon/skeleton-crew/pull/104) Fire shot, a shorter first fight, and Chainshot as a choice (#16, #25)
2. [#105](https://github.com/ch-leon/skeleton-crew/pull/105) A second crew after the first victory (#34). It contains #104
3. [#107](https://github.com/ch-leon/skeleton-crew/pull/107) Repairs to the Black Fin's card, warnings and restart (#80)
4. [#106](https://github.com/ch-leon/skeleton-crew/pull/106) First measurements of the fleet voyage (#81). No rule changes

## What to do next

1. **Close finished issues.** Evidence is in the comments: #13, #14, #15, #17, #19, #20, #21, #22, #23, #24, #26, #33, #36, #85.
2. **Balance the fleet voyage (#81).** `docs/FLEET-BALANCE.md` comes with #106. Begin with chain shot, which loses fights that round shot wins. Then open voyage battles further apart, so that a raid can be seen coming, and check the Wayward still wins.
3. **The next round of the public voyage**, in this order: a salvage ship as another kind of enemy (#27), stealing the bell (#28), the Sovereign's second phase (#29), a ward specialist (#30). None is started.
4. **Then** the guide and release check (#38). Ask the owner before starting #49, resuming a battle where it stopped.

## Needs a person

- **A real iPhone** (#18, #35, #37, #60, #65): touch, speed, heat, sound and the browser bars. WebKit on GitHub is not iPhone Safari.
- **A first-time player** for the first two fights (#16), and someone to say what the second crew trades (#34).
- **Somebody to read the captivity and revolt texts** (#78, #79) with care. Nobody has played them yet.
- **Decisions:** boats and port raids (#86, #87) are questions only. The repository has no licence.

## Known gaps

- There is no picture of the boat, and people in a revolt are marked only in words.
- She can wait in her boarding plan with nobody to send. Giving up at once made her harder, so it belongs to #81.
- Zooming in with the keyboard while her card has the focus loses the focus.

## Rules worth keeping

- The ordinary voyage must play exactly as recorded when only fleet code changes. `src/voyage-print.test.ts` checks that.
- Old saves load, or are refused with a clear message. Nothing is paid, bought or recorded twice.
- Landscape only, 667×320 must fit, and buttons are at least 44 px.
- Keep the Ink artwork, the four ship sizes and one continuous sea.
- A crew of free people must stay as good a choice as any.

## Moving the repository

- **Transfer it** in the repository's settings, rather than copying it. That keeps issues, pull requests and branches, and old links redirect. Only the current owner can do this, and the new owner has to accept.
- **The game's address changes** with the account: `https://<new account>.github.io/skeleton-crew/`. Keep the name `skeleton-crew`, because `vite.config.ts` builds for that path. Saved voyages stay in the browser under the old address.
- **Check Pages afterwards:** Settings, Pages, Source: GitHub Actions. Then run *Deploy to GitHub Pages* once from the Actions tab.
- **Copy the `work/` folder by hand** if it matters. Git ignores it, so it exists only on the computer it was made on.
- **On each clone:** `git remote set-url origin https://github.com/<new account>/skeleton-crew.git`
