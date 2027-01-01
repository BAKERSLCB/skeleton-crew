# Skeleton Crew · where things stand

Written on 31 December 2026, so that anybody can carry on from here. It follows the [first handoff](SKELETON-CREW-HANDOFF.md) of 30 December, which is still right about the direction of the game. The live state of an issue or pull request beats anything below.

## What there is

- **The public voyage** (`index.html`): six jumps east to the Pale Sovereign, on the Wayward. This is what GitHub Pages publishes, from `main`.
- **The fleet battle and voyage** (`fleet.html`, epic [#59](https://github.com/BAKERSLCB/skeleton-crew/issues/59)): four ships on one landscape battlefield, with harbours, fittings, captives, revolts and an enemy with a plan. The opt-in [fleet dev preview](https://bakerslcb.github.io/skeleton-crew/fleet.html) is included in the Pages build separately from the original voyage. The older Ink studies remain local.

For the next round, see the [touch and boarding playtest](FLEET-PLAYTEST.md) for [#115](https://github.com/BAKERSLCB/skeleton-crew/issues/115). Run the checks and use the results to decide what to change next. A session on an iPhone can add evidence at any time.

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
| The Black Fin's plan | #80 | Built | Whether she should give up boarding with nobody to send (#81) |
| Balance over whole voyages | #81 | Measured, first tuning built | Larger crews, revolts and gold over time |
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
| Salvage ship | #27 | Built | A person playing it |
| Stealing the bell | #28 | Built. It breaks the Sovereign's curse once | A person playing it |
| The Sovereign's second phase | #29 | Built | A person playing it |
| Ward specialist (Salt Witch) | #30 | Included in the phone-preview integration | A real iPhone and comparative player feedback |
| Playtest, guide and release | #37, #38 | Updated field guide included | Five new captains with iPhones; release check |
| Resuming a battle where it stopped | #49 | Not started | The owner's agreement |

## Where the plans and guides are

| Read | For |
| --- | --- |
| [SPEC.md](SPEC.md), [VALIDATION.md](VALIDATION.md) | The rules of the public voyage, and what was checked |
| [FLEET.md](FLEET.md), [FLEET-RULES.md](FLEET-RULES.md), [FLEET-CRUISE.md](FLEET-CRUISE.md) | How the fleet battle plays, its rules, and the voyage around it |
| [FLEET-DESIGN.md](FLEET-DESIGN.md), [FLEET-ROOMS.md](FLEET-ROOMS.md), [INK-SHIP-DESIGN.md](INK-SHIP-DESIGN.md), [INK-ROOMS.md](INK-ROOMS.md) | The approved artwork and how it is drawn |
| [BENCHMARK.md](BENCHMARK.md), [BROWSER-TESTS.md](BROWSER-TESTS.md) | Balance of the public voyage, and the browser checks |
| [FLEET-BALANCE.md](FLEET-BALANCE.md) | Balance of the fleet voyage |
| [round-2-plan.md](round-2-plan.md), [mobile-ux-review.md](mobile-ux-review.md) | Earlier plans |
| [SKELETON-CREW-HANDOFF.md](SKELETON-CREW-HANDOFF.md) | The first handoff, as it was on 30 December |

The owner's [release roadmap](roadmap.md) was written before this round. Much of its Rounds 3 and 4 is built by now, so compare it with the tables above.

## Last pull requests

Main includes #113. The phone-preview integration combines the Salt Witch (#30), fleet voyage experiments (#81), and field guide (#38) with the existing main. See the integration pull request for current verification.

## What to do next

1. **Close #25** (Chainshot), which is finished. The other finished issues are closed.
2. **Go on balancing the fleet voyage (#81).** Chain shot and the distance at the start of a raid are done. Read [FLEET-BALANCE.md](FLEET-BALANCE.md) for what comes next: she treats a damaged ship as sound when she chooses her plan, and a Crownfall that pays nobody wins only half her voyages.
3. **Play the expanded fleet preview and the original voyage on a phone.** The Salt Witch (#30), salvage ship (#27), bell (#28) and Sovereign’s second phase (#29) need player feedback.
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

## After the move to BAKERSLCB

The repository moved on 31 December 2026, with its issues, pull requests and branches. Old links to it redirect.

- **The game's address changed** to https://bakerslcb.github.io/skeleton-crew/. Keep the name `skeleton-crew`, because `vite.config.ts` builds for that path. Saved voyages stayed in the browser under the old address.
- **Deploy to GitHub Pages** runs automatically from main and includes both entry points. Under Settings, Pages, the source is GitHub Actions.
- **Copy the `work/` folder by hand** if it matters. Git ignores it, so it exists only on the computer it was made on.
- **On each clone:** `git remote set-url origin https://github.com/BAKERSLCB/skeleton-crew.git`
