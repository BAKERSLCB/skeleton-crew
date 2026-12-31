# Skeleton Crew · where things stand

Written on 31 December 2026, so that anybody can carry on from here. It follows the [first handoff](SKELETON-CREW-HANDOFF.md) of 30 December, which is still right about the direction of the game. The live state of an issue or pull request beats anything below.

## What there is

- **The public voyage** (`index.html`): six jumps east to the Pale Sovereign, on the Wayward. This is what GitHub Pages publishes, from `main`.
- **The fleet battle and voyage** (`fleet.html`, epic [#59](https://github.com/ch-leon/skeleton-crew/issues/59)): four ships on one landscape battlefield, with harbours, fittings, captives, revolts and an enemy with a plan. It is not published. Build it with `npm run build` and serve `work/ink-preview`.

## What was worked on, and how far it is

This round ran from #88 to #108. "Built" means merged, with unit tests and with browser checks in Chromium and WebKit. The last comment on each issue has the evidence.

### The fleet (epic #59)

| Part | Issues | How far | Still missing |
| --- | --- | --- | --- |
| Four ships on the real combat engine | #85, #61, #62 | Built | Memory and first-frame times, a real iPhone |
| Ships, rooms and named crew drawn from the battle | #63, #64, #66, #68 | Built | A new player naming the rooms, a real iPhone |
| Orders for one person or a group, and steering | #72, #73 | Built | A session with players |
| Sails, harpoons, deck guns, boarding parties, oars | #74, #75, #76, #77 | Built | Balance (#81) |
| Hiring, captives and revolt | #71, #78, #79 | Built | Nobody has played it. No picture of the boat |
| The Black Fin's plan | #80 | Built, repairs in #107 | Whether she should give up boarding with nobody to send (#81) |
| Balance over whole voyages | #81 | First measurements in #106 | The changes themselves, and larger crews |
| Trying it on an iPhone | #60, #65 | Not started | A person with an iPhone |
| Boats and port raids | #86, #87 | Ideas only | A decision |

### The public voyage

| Part | Issues | How far | Still missing |
| --- | --- | --- | --- |
| First fights, stations and warnings | #13, #14, #16, #17 | Built | A first-time player (#16) |
| Small phones, honest prices and fog | #18, #19, #20 | Built | A real iPhone (#18) |
| Saving, Continue and New voyage | #21, #22 | Built | |
| Stories, rewards, Chainshot, late gold | #23, #24, #25, #26 | Built | |
| Look, sound, endings, second crew | #31, #32, #33, #34, #35 | Built | Sound and battery on an iPhone, a licence for the art, players' views |
| Benchmark and browser checks | #15, #36 | Built | |
| Salvage ship, bell, second phase, ward specialist | #27, #28, #29, #30 | Not started | |
| Playtest, guide and release | #37, #38 | Not started | Five new captains with iPhones |
| Resuming a battle where it stopped | #49 | Not started | The owner's agreement |

## Where the plans and guides are

| Read | For |
| --- | --- |
| [SPEC.md](SPEC.md), [VALIDATION.md](VALIDATION.md) | The rules of the public voyage, and what was checked |
| [FLEET.md](FLEET.md), [FLEET-RULES.md](FLEET-RULES.md), [FLEET-CRUISE.md](FLEET-CRUISE.md) | How the fleet battle plays, its rules, and the voyage around it |
| [FLEET-DESIGN.md](FLEET-DESIGN.md), [FLEET-ROOMS.md](FLEET-ROOMS.md), [INK-SHIP-DESIGN.md](INK-SHIP-DESIGN.md), [INK-ROOMS.md](INK-ROOMS.md) | The approved artwork and how it is drawn |
| [BENCHMARK.md](BENCHMARK.md), [BROWSER-TESTS.md](BROWSER-TESTS.md) | Balance of the public voyage, and the browser checks |
| `FLEET-BALANCE.md` | Balance of the fleet voyage. Comes with #106 |
| [round-2-plan.md](round-2-plan.md), [mobile-ux-review.md](mobile-ux-review.md) | Earlier plans |
| [SKELETON-CREW-HANDOFF.md](SKELETON-CREW-HANDOFF.md) | The first handoff, as it was on 30 December |

The [release roadmap](https://github.com/ch-leon/skeleton-crew/pull/39) is still an open pull request of the owner's. It was written before this round, so compare it with the tables above.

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
