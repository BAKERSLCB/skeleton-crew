# Skeleton Crew · Landscape battle handoff

Continue [epic #59](https://github.com/ch-leon/skeleton-crew/issues/59) in `ch-leon/skeleton-crew`. The first job is to check [PR #88](https://github.com/ch-leon/skeleton-crew/pull/88) for [#85](https://github.com/ch-leon/skeleton-crew/issues/85). The next playable milestone is [#61](https://github.com/ch-leon/skeleton-crew/issues/61), connecting the continuous camera to real fleet combat.

## Resume on another machine

From a fresh clone with GitHub CLI access, run these commands at the repository root. All paths in this guide are relative to that root unless linked.

```sh
git fetch origin main docs/handoff
git status --short --branch
git worktree list
gh issue view 59
gh api repos/ch-leon/skeleton-crew/issues/59/sub_issues --jq '.[] | [.number,.state,.title] | @tsv'
gh pr list --state open
gh pr view 88 --json state,baseRefName,headRefName,headRefOid,reviewDecision,statusCheckRollup
gh pr diff 88 --name-only
```

- At handoff, `origin/main` was `5dcf112` after the #58 documentation merge. [#84](https://github.com/ch-leon/skeleton-crew/pull/84) at `e9241be` is the playable landscape reference. #69 and #70 were closed. Check live status before selecting work.
- #88 was open on `claude/issue-85-hull-plans` at `ea7ed8967cfa0fecb96024dc332a2dc7225f069e`. Both GitHub verification jobs passed on that revision. No submitted review was visible. This handoff inspected the source and checks but did not rerun the game suite or approve the PR.
- If open, inspect its current head in a separate checkout with `git fetch origin refs/pull/88/head` followed by `git worktree add --detach ../sc-review-88 FETCH_HEAD`. Compare the checked-out SHA with GitHub. Coordinate with the owner before changing that branch. If closed without merging, check for a replacement or a partial port before starting anything new.
- Once the fleet rules are in main, refresh with `git fetch origin main` and check whether #61 is already underway. If unclaimed, create an isolated worktree with `git worktree add -b feature/61-fleet-camera ../sc-fleet-camera origin/main`. Use a free branch and path if needed. Keep the handoff branch documentation-only. No merge or release is authorised by this document.

## What exists and what is missing

- [Landscape duel](HORIZON.md) in `horizon.html` provides the approved Ink appearance, four layouts, continuous ocean, camera and touch controls. Read `src/horizon/fleet.ts`, `src/horizon/camera.ts`, `src/horizon/input.ts`, `src/horizon/main.ts` and `src/horizon/scene.ts`. Its `src/horizon/duel.ts` is a simplified simulation. Boarding uses scripted raiders and an automatic close-up. Watching from Sea throughout is still a requirement.
- [Working deck](BLACK-FIN-VIEWS.md) in `views.html?deck=1` is the #82 comparison. Trace real orders through `src/views/battle.ts`, `src/commands.ts`, `src/movement.ts`, `src/boarding.ts` and `src/combat.ts`. Keep the [earlier explorer](SHIP-EXPLORER.md) and the [gun drill](INK-SHOT.md) available for comparison.
- [Fleet rules at the inspected PR head](https://github.com/ch-leon/skeleton-crew/blob/ea7ed8967cfa0fecb96024dc332a2dc7225f069e/docs/FLEET-RULES.md) describe the new engine path. On that revision, `src/plans.ts` supplies hull locations and connections. `src/fleet-battle.ts` provides `makeFleetShip` and `createFleetCombat`. See `src/gunnery.ts` for independent guns, `src/duty.ts` for jobs and `src/battle-save.ts` for separate checkpoints. Equal 180 hull is a test fixture. The PR contains no playable screen integration.

## First implementation after review

1. Trace a command from a tap to a ship and space ID, through the shared combat step and back to the drawing. Use one simulation clock and one source of crew position, occupancy, damage, projectile contact and transit. Keep the expanded fight opt-in. Preserve the public voyage and existing saves.
2. Build a playable regression case on Crownfall. Put two named pirates in different gun rooms. Damage one, send a repairer there and fire the other. Check the exact muzzle, target, health, occupancy and repair. Pan across the water to the Black Fin and back. Compare results and random draws against the same seeded orders with a stationary camera.
3. Follow one named boarder from a real post to the rail, across the gap, into the enemy hull and back. Show the vacancy at home. Watch a simultaneous broadside from Sea without automatic zoom. Repeat with optional close tracking and a cut line. Check different rail heights and a mirrored enemy.
4. Repeat on the other hulls. Check both ends of the galleon and the sloop’s missing systems. Preserve selections and manual pause across camera changes. A gesture over a destination must never issue an order.

## Product direction

| Ship | Spaces across | Decks including the open deck | Example crew |
| --- | ---: | ---: | ---: |
| Kestrel · Sloop | 3 | 2 | 4 |
| Wayward · Brigantine | 4 | 3 | 6 |
| Tempest · Frigate | 5 | 4 | 10 |
| Crownfall · Galleon | 7 | 4 | 14 |

The galleon is a favourite. Preserve its length, detail and four-masted silhouette. The sample crews are test fixtures. The expanded voyage starts with four. Ship acquisition, capacity and economy still need evidence.

- Landscape only. Portrait suspends play and shows a rotate prompt. Restore camera, pending orders, menus, selection and manual pause without advancing the fight.
- One ocean and one clock. At full zoom-out watch both ships, changing distance, fire, hooks, boarders, defenders and the return crossing simultaneously. Stay in Sea through the entire action. Offer close framing on request. Check for automatic camera changes in the current prototype.
- Pinch, drag, swipe, zoom buttons, deck jumps and one-tap home, Sea and enemy views. A distant tap focuses the view. A deliberate close tap can issue an order. Keep the controls light and the artwork visible.
- The open deck is playable. Require an eligible pirate physically at the wheel to steer. Keep sails, gun positions, harpoons, ladders and the boarding rail connected to actual people and equipment. Track each pirate exactly once on their way out and back. Preserve individual commands inside group orders.

## Remaining scope

Use the live issue dependencies and current code to pick the next unblocked increment. Keep independent writers in separate worktrees. Review changes together before combining them.

- #60, #66 and #68 cover the gun animation, four silhouettes, working equipment and room recognition. #62–#64 connect the artwork, named people and effects to real battle events. Retain the approved Ink references. Verify busy scenes on a phone in #65.
- #72–#76 cover group orders, staffed steering against an opponent, destructible sails, interchangeable deck fittings and contested rail boarding. Prototype controls demonstrate parts of these systems. Verify each issue's remaining acceptance checks separately. Continue into #77 for oars and #80 for enemy tactics.
- #71, #78, #79 and #81 cover recruitment, captivity and release, revolt and voyage balance. Test actual choices, roster growth and consequences through supported saves. The expanded voyage starts with four. Keep free recruitment viable.
- #86 and #87 are design questions only. Boats or sea creatures could transport named pirates. A defended port or castle could support theft with a live return or destruction of a marked target. Leave implementation for a separate decision.

## Checks still to run

Use Node 22.12+ or 24 and npm. On a checkout containing the fleet rules, run the following. The first test command targets the files added in #88.

```sh
npm ci
npx --no-install vitest run src/plans.test.ts src/fleet-battle.test.ts
npm test
npm run build
npm run benchmark
python3 -m http.server 4972 --bind 127.0.0.1 --directory work/ink-preview
```

Compare the benchmark against the same main revision and seeds. Verify separate checkpoint restoration with crew moving and shots in flight, invalid checkpoint rejection and unchanged legacy saves. Check the normal voyage output in `dist/` independently.

With Playwright, WebKit and Chromium available, run these in another terminal. The guides explain how to set `PLAYWRIGHT_CORE` to an external module if necessary.

```sh
node scripts/horizon-browser.mjs http://127.0.0.1:4972/horizon.html
node scripts/explore-browser.mjs http://127.0.0.1:4972/explore.html
node scripts/ink-gesture-browser.mjs http://127.0.0.1:4972/views.html
node scripts/deck-browser.mjs http://127.0.0.1:4972/views.html
```

These scripts cover the existing playtests. Add WebKit and Chromium coverage for the integrated page from #61. Check 568×320, 667×320 and 844×390, zoom buttons versus pinch, rotation while aiming, cancelled gestures, overlapping hazards, reduced motion, mute, retry and pause. Inspect very short screens for zoom controls obscuring a landed raider. Check physical iPhone Safari separately with browser bars open and closed, safe areas, frame pacing and a complete crossing. Record device observations separately from emulation.

## Continuing across sessions

Keep a portable checkpoint in the relevant PR or issue when authorised. Record the branch and SHA, tests and limitations, exact play steps, remaining risks and next action. Preserve partial issues until their acceptance checks pass. Use current GitHub state after interruptions. Keep secrets, private playtest links and machine-specific paths out of public records. Never overwrite another session’s uncommitted work.
