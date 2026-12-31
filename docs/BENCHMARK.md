# Combat balance benchmark

A repeatable full-voyage benchmark for judging balance changes (issue #15). It is a
developer command, separate from the fast unit suite.

```sh
npm run benchmark                                  # seeds 1–100, every policy, run twice
npm run benchmark -- --seeds 1-20 --policy original-stations,threat-response
npm run benchmark -- --repeat 1 --json > out.json  # machine-readable
npm run benchmark -- --items                       # adds the ISOLATED ITEM comparison
npm run benchmark -- --no-targets                  # leaves out the TARGETING COMPARISON
npm run benchmark -- --no-sickbay                  # leaves out the SICK BAY COMPARISON
npm run benchmark -- --crews                       # only the CREW COMPARISON; --kept nothing or cutlasses for half of it
npm run benchmark -- --salvage                     # only the SALVAGE RIG COMPARISON: the depth-4 fight, before and after
npm run benchmark -- --enemies                     # only the ENEMY COMPARISON: all four enemies, and each answer to the Salt Witch's great ward
npm run benchmark -- --curse                       # only the CURSE COMPARISON: voyages with each answer to the Sovereign's curse, and without it
npm run benchmark -- --no-pacing                   # leaves out the PACING COMPARISON
npm run benchmark -- --weapons                     # adds the WEAPON COMPARISON
```

`npm test` only runs a two-seed slice (`src/benchmark.test.ts`) to keep the runner
and policies deterministic.

## Setup (identical for every voyage)

- `createRun(seed)` for seeds **1–100**, plus one separate `seeded(seed)` stream shared by
  all of that voyage's battles (`createCombat(run.player, boss, rng, voyageModifiers(run))`).
- Route: the **first-listed passage** from every node (`passages(chart, node)[0]`, always a
  normal +1 jump). Encounters: the **first affordable choice**. Port: leave with **no purchases**.
- Battles: the initial Cannons target is kept, the enemy boarding AI is on, policy orders go
  through the normal command API (`routeRoomOrder`, power through `allocate`) on the opening
  pause, then the battle resumes and steps by **0.1 s up to 1,200 active seconds**. Fights that
  reach the limit count as **timeouts**, separately from wins and losses.
- Battles settle through `completeVisit`, including the boarding rescue and rewards.
- No forced victories, edited edges or artificial wallets in full runs. The only fixture is
  the `--items` comparison, labelled **ISOLATED ITEM TEST** everywhere it is printed: the item
  is bought at the anchorage with a fixture wallet (then the wallet is restored) and the voyage
  is played with the original-stations policy.
- The whole benchmark runs twice (`--repeat 2` by default) and the command fails if the two
  outputs differ.

## Policies

| ID | Orders on each opening pause |
| --- | --- |
| `no-orders` | None. |
| `rook-only` | Rook → Cannons. |
| `original-stations` | Rook → Cannons, Nell → Bilge pumps, Vesper → Ward-witch. |
| `rook-nell` | Rook and Nell together in Cannons (Vesper is not ordered). |
| `rook-nell-power` | As `rook-nell`, then power 3 Cannons / 3 Ward (Sails and Pumps freed first). |
| `threat-response` | Rook → Cannons. Before every step it reacts to **visible** threats only: an enemy hook attached or crossing towards a room, a boarder in a room, or visible fire, breach or deep water. The nearest free pirate (stable-ID tie-break, Rook only leaves Cannons for a Cannons threat) pauses, is ordered there and the battle resumes. Pirates return to their post when the threat clears. |
| `brace-broadside` | As `original-stations`. When the enemy marks a room nobody covers, the pirate whose post does not charge a system (Nell) runs there and braces, puts out any fire or breach in that room, then returns to the pumps. Rook and Vesper never leave their posts. |
| `tips-only` | As `original-stations`. The voyage's first hook and its first fire shot get the pirate their tip names, who then stays in that room for that fight. The game shows each tip once per voyage, so nothing later is ever answered (#16). |

## Output format

```
FULL VOYAGES
policy                                             voyages  win lose  t/o
...
policy / stage                                                 fights  win lose  t/o   secs  hull-  capt  hazard  calm  incap
```

Stages: **opening** (the first battle, depth 2), **second** (the depth-4 salvage rig, reached only
when the first-listed route passes it) and **boss**. Per stage:

- `fights` reached, `win`, `lose`, `t/o` (timeouts at 1,200 s)
- `secs` mean active seconds, `hull-` mean hull lost in the fight
- `capt` player rooms captured by boarders (total transitions to captured)
- `hazard` mean active second of the first hazard (fire, breach, capture progress or a boarder aboard); `calm` fights with no hazard
- `incap` player crew incapacitations (total)
- `fires` mean number of times a player room caught fire or was breached (including spread; new in #43)

`--json` emits the same summaries (`summaries[]`, `stages.opening|second|boss`, `targeting[]`, `sickBay[]`, `pacing[]`, `isolatedItems[]`, `weapons[]`) plus the seed
range, step, limit, repeat count and the `identical` repeat check.

## Baseline at 03c14f9 (Round 2, before Round 3 changes)

Recorded from a worktree at `03c14f9` with these benchmark files copied in. The historical
voyage wins (0 / 93 / 100 for no orders, Rook only, original stations) reproduce exactly.

```
Skeleton Crew combat benchmark · seeds 1-100 · dt 0.1s · limit 1200s/fight · AI on · first-listed route · first affordable choice · no purchases
FULL VOYAGES
policy                                             voyages  win lose  t/o
No orders                                              100    0  100    0
Rook only (Cannons)                                    100   93    7    0
Original stations                                      100  100    0    0
Rook + Nell at Cannons                                 100   90   10    0
Rook + Nell at Cannons + power 3 Cannons / 3 Ward      100  100    0    0
Rook at Cannons + defend visible threats               100  100    0    0

policy / stage                                                 fights  win lose  t/o   secs  hull-  capt  hazard  calm  incap
No orders · opening                                               100  100    0    0  221.8    0.0     0     7.1     0      0
No orders · second                                                 37    0   37    0  490.6  180.0    37     7.1     0      0
No orders · boss                                                   63    0   63    0  344.5  180.0    63     7.1     0      0
Rook only (Cannons) · opening                                     100  100    0    0  221.8    0.0     0     7.1     0      0
Rook only (Cannons) · second                                       37   37    0    0  222.6   32.8     0     7.1     0      0
Rook only (Cannons) · boss                                        100   93    7    0  302.0  125.0     0     7.1     0      0
Original stations · opening                                       100  100    0    0  221.8    0.0     0     7.1     0      0
Original stations · second                                         37   37    0    0  222.2    0.0     0     7.1     0      0
Original stations · boss                                          100  100    0    0  302.8   63.6     0     7.1     0      0
Rook + Nell at Cannons · opening                                  100  100    0    0  219.7    0.0     0     7.1     0      0
Rook + Nell at Cannons · second                                    37   37    0    0  220.4   29.7     0     7.1     0      0
Rook + Nell at Cannons · boss                                     100   90   10    0  299.9  120.4     0     7.1     0      0
Rook + Nell at Cannons + power 3 Cannons / 3 Ward · opening       100  100    0    0  139.6    0.0     0     7.1     0      0
Rook + Nell at Cannons + power 3 Cannons / 3 Ward · second         37   37    0    0  140.0    0.0     0     7.1     0      0
Rook + Nell at Cannons + power 3 Cannons / 3 Ward · boss          100  100    0    0  183.5   36.0     0     7.1     0      0
Rook at Cannons + defend visible threats · opening                100  100    0    0  221.8    0.0     0     7.1     0      0
Rook at Cannons + defend visible threats · second                  37   37    0    0  222.4   21.1     0     7.1     0      0
Rook at Cannons + defend visible threats · boss                   100  100    0    0  301.6   89.3     0     7.1     0      0

Repeat check: identical across 2 run(s)
```

ISOLATED ITEM TEST at 03c14f9 (fixture wallet, not a full run; original stations, seeds 1–100):

| Item | Voyage wins | Boss secs | Boss hull lost |
| --- | --- | --- | --- |
| none | 100 | 302.8 | 63.6 |
| recruit-gunner | 100 | 303.4 | 57.5 |
| recruit-mender | 100 | 303.4 | 57.5 |
| chainshot | 100 | 463.5 | 114.4 |
| shipwrights-knot | 100 | 303.0 | 63.2 |
| witchglass | 100 | 303.6 | 56.4 |

### Reading the baseline

- Every voyage-ending loss without orders comes from the **second** fight: the Round 2 rescue left
  the crew in Cargo hold, so the empty Cannons were captured shortly after Resume (37 + 63 captures).
- Three power each to Cannons and Ward is a **dominant allocation**: 100 wins and about 37% shorter fights.
- **Chainshot is a weak purchase** under the default target: boss fights take about 50% longer and
  cost nearly twice the hull. Recruits start in Quarters and barely change the result unless ordered.
- The opening fight never costs hull with default power: the enemy's 8-damage broadside is fully
  absorbed by a 12-point ward that recharges between shots.

## After Round 3 (#13 station restore)

See the section appended below when this branch's benchmark is recorded.

## Aimed broadsides and bracing (#43)

Recorded on `feat/issue-43-broadside-warning`, seeds 1–100, run twice with identical output. All
seven policies still win all 100 voyages, and the opening and second fights are unchanged (no hull
lost), so only the boss rows are listed.

```
policy / stage                                                 fights  win lose  t/o   secs  hull-  capt  hazard  calm  incap  fires
No orders · boss                                                  100  100    0    0  303.6   62.6     0     7.1     0      0   11.5
Rook only (Cannons) · boss                                        100  100    0    0  303.6   62.6     0     7.1     0      0   11.5
Original stations · boss                                          100  100    0    0  303.6   62.6     0     7.1     0      0   11.5
Rook + Nell at Cannons · boss                                     100  100    0    0  297.5   70.0     0     7.1     0      0   12.7
Rook + Nell at Cannons + power 3 Cannons / 3 Ward · boss          100  100    0    0  183.3    0.0     0     7.1     0      0    0.0
Rook at Cannons + defend visible threats · boss                   100  100    0    0  302.3   52.1     0     7.1     0      0    4.5
Original stations + brace the marked room · boss                  100  100    0    0  302.5   44.4     0     7.1     0      0    3.4
```

Boss fights before (main at 5b54796) and after. The "before" fire counts were measured on main with
the same counting rule:

| Policy | Hull lost before | after | Fires/breaches before | after |
| --- | --- | --- | --- | --- |
| Original stations | 62.8 | 62.6 | 12.9 | 11.5 |
| Rook + Nell at Cannons | 71.8 | 70.0 | not measured | 12.7 |
| Rook at Cannons + defend visible threats | 52.8 | 52.1 | 5.5 | 4.5 |
| Original stations + brace the marked room | n/a | **44.4** | n/a | **3.4** |

- **Why existing rows moved:** the target is now drawn 4 s before the shot, so later rolls come out
  in a different order. Pirates standing at their stations also brace those rooms without an order.
- **Bracing against fixed stations, seed by seed:** less hull lost on 87 of 100 seeds (equal on 8),
  and fewer fires and breaches on 91 (equal on 9).
- **What the gain is made of:** with the brace odds switched off, the same policy still loses 44.4
  hull but suffers 6.6 fires and breaches. The hull saving therefore comes from the *warning*: Nell is
  already in the room and puts the fire out at once. Halving the odds is what cuts 6.6 to 3.4.
- Most boss hull loss is the shot itself, which bracing does not reduce. Only ward and dodge do.
- Three power each to Cannons and Ward still loses no hull at all, so the warning does not matter to
  that allocation. Tuning the pressure belongs to #16.

## Walking room by room (#46)

Recorded on `feat/issue-46-room-walking`, seeds 1–100, run twice with identical output, against main at
832e26c. Every policy still wins all 100 voyages, with no captures, no incapacitations and no timeouts.
The opening and second fights still cost no hull; the five policies that keep only Rook at Cannons finish
them 0.3 s sooner (221.8 → 221.5 s).

Boss fights:

| Policy | Seconds before | after | Hull lost before | after | Fires/breaches before | after |
| --- | --- | --- | --- | --- | --- | --- |
| No orders, Rook only, Original stations (identical) | 303.6 | 300.4 | 62.6 | 61.8 | 11.5 | 11.5 |
| Rook + Nell at Cannons | 297.5 | 297.5 | 70.0 | 70.0 | 12.7 | 12.7 |
| Rook + Nell at Cannons + power 3 / 3 | 183.3 | 183.3 | 0.0 | 0.0 | 0.0 | 0.0 |
| Rook at Cannons + defend visible threats | 302.3 | 302.0 | 52.1 | 53.8 | 4.5 | 4.5 |
| Original stations + brace the marked room | 302.5 | 302.3 | 44.4 | 44.9 | 3.4 | 3.3 |

- **What moved the fixed-station rows:** the enemy raider. Badly hurt, they fall back from Cannons to Cargo
  hold to escape. They used to stay in Cannons for that whole 2.4 s. Now they are in Ward-witch for the
  second half, so Rook is back on the guns 1.2 s sooner (18.8 s of fighting per boss fight, was 20.0) and
  Vesper loses 1.2 s of ward work. With Rook and Nell both at Cannons no raider gets home, and boss hull
  loss is unchanged on every seed.
- **Size against the noise:** seed by seed, the mean change in boss hull loss is −0.8 ± 0.9 for fixed
  stations, +1.7 ± 0.6 for `threat-response` and +0.5 ± 0.5 for `brace-broadside` (± is one standard error).
  Only `threat-response` is clearly different: about 1.7 hull out of 180.
- **What the benchmark does not show:** these policies never board or deliberately pick a way round a fire,
  which is where a captain will notice the change most. `src/movement.test.ts` covers those rules.

## Targeting comparison (#47)

No voyage policy ever moves the cannons off the enemy Cannons, so the tables above cannot show whether aim
matters. This separate section does. It is printed after the voyages, is covered by the same repeat check,
and changes none of the policy rows.

- Single fights, not voyages: a fresh ship, original stations, enemy boarding on, no boarding by the player.
- The cannons stay on one enemy room for the whole fight. Each of the six rooms meets the same seeds, against
  the raider (two enemy pirates) and the boss (three).
- `target%` and `guns%` are the mean condition of the room aimed at and of the enemy Cannons. `open%` is the
  share of the fight with no enemy pirate standing in the enemy Cannons, and `longest` its longest spell in
  seconds. `vs Cannons` is the seed-by-seed difference in `open%` from aiming at Cannons, ± one standard
  error. `fire s` is room-seconds of fire with nobody there to fight it.

## Enemy crew leave their posts (#47)

Recorded on `feat/issue-47-enemy-repairs`, seeds 1–100, run twice with identical output, against main at f385d60.

**Voyages: no change at all.** All 21 policy rows are identical to the baseline, digit for digit, and all seven
policies still win 100 of 100. Every one of them aims at the enemy Cannons, where Keel stands: Keel puts out
those fires and mends that room without leaving, exactly as before.

**Aim somewhere else and it matters now.**

```
fight / enemy room aimed at        fights  win   secs  hull-  shots/m  target%  guns%  open%   vs Cannons  longest  fire s
Raider · Cannons                      100  100  221.5    0.0     2.98     95.5   95.5    0.0            -      0.0     0.0
Raider · Ward-witch                   100  100  208.7    0.2     2.87     72.6  100.0   38.1  +38.1 ± 0.4     32.1     7.0
Raider · Sails                        100  100  221.5    0.5     2.98     72.7  100.0   41.8  +41.8 ± 0.6     34.6    11.6
Raider · Bilge pumps                  100  100  221.5    0.5     2.98     70.9  100.0   46.3  +46.3 ± 0.5     34.0     7.3
Raider · Cargo hold                   100  100  221.5    0.5     2.98     40.5  100.0   28.4  +28.4 ± 0.8      9.4    14.5
Raider · Quarters                     100  100  221.5    0.5     2.98     37.6  100.0   38.0  +38.0 ± 1.0     15.7    20.2
Boss · Cannons                        100  100  302.9   61.8     3.37     95.0   95.0    0.0            -      0.0     0.0
Boss · Ward-witch                     100  100  300.3   70.2     3.54     95.1  100.0    0.0   +0.0 ± 0.0      0.0     0.0
Boss · Sails                          100  100  300.3   70.6     3.56     73.2  100.0    0.0   +0.0 ± 0.0      0.0    10.9
Boss · Bilge pumps                    100  100  302.4   74.5     3.56     71.2  100.0   45.1  +45.1 ± 0.6     34.2    10.7
Boss · Cargo hold                     100  100  302.2   74.2     3.56     33.9  100.0    0.0   +0.0 ± 0.0      0.0    13.1
Boss · Quarters                       100  100  301.9   74.2     3.55     31.2  100.0    0.0   +0.0 ± 0.0      0.0    20.6
```

The same comparison on main before the change. The enemy Cannons were never left in any fight:

| Aimed at | Raider: secs before → after | Room condition | Unattended fire, s | Cannons open | Boss: secs | Room condition | Unattended fire, s | Cannons open |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Cannons | 221.5 → 221.5 | 95.5 → 95.5 | 0 → 0 | 0 → 0% | 302.9 → 302.9 | 95.0 → 95.0 | 0 → 0 | 0 → 0% |
| Ward-witch | 197.8 → 208.7 | 35.7 → 72.6 | 211.3 → 7.0 | 0 → **38.1%** | 300.3 → 300.3 | 95.1 → 95.1 | 0 → 0 | 0 → 0% |
| Sails | 212.4 → 221.5 | 34.2 → 72.7 | 265.5 → 11.6 | 0 → **41.8%** | 277.9 → 300.3 | 27.8 → 73.2 | 320.0 → 10.9 | 0 → 0% |
| Bilge pumps | 209.6 → 221.5 | 34.5 → 70.9 | 101.8 → 7.3 | 0 → **46.3%** | 278.5 → 302.4 | 28.3 → 71.2 | 118.4 → 10.7 | 0 → **45.1%** |
| Cargo hold | 211.0 → 221.5 | 36.9 → 40.5 | 142.4 → 14.5 | 0 → **28.4%** | 281.2 → 302.2 | 29.6 → 33.9 | 185.7 → 13.1 | 0 → 0% |
| Quarters | 210.6 → 221.5 | 34.4 → 37.6 | 178.4 → 20.2 | 0 → **38.0%** | 281.8 → 301.9 | 28.0 → 31.2 | 230.8 → 20.6 | 0 → 0% |

- **What aim buys.** Against the raider, hitting any room but Cannons leaves the enemy guns unguarded for 28–46%
  of the fight, with a mean longest spell of 9–35 s; hitting Cannons never does. Against the boss only Bilge pumps does
  it, because Wraith or Brine is nearer to the other rooms.
- **What it costs.** Fires in empty rooms used to burn for minutes and take hull with them. They are now put out,
  so aiming away from Cannons no longer shortens a fight: 9–12 s longer than before against the raider and
  20–24 s against the boss (not Ward-witch, which was already guarded there), where it also costs up to 8 more
  hull. Every target now takes about as long as Cannons, except the raider's Ward-witch, still 13 s quicker.
- **A crew that never boards still wins** all 1,200 of these fights, and every voyage.
- **Enemy shots do not change with the target.** Nobody boards here, and enemy guns need no gunner. Fewer shots
  come only from a raid that captures the Cannons.
- **What an opening is worth.** Boarders outrank every other job, so the defender comes straight back. A lone
  raider needs 3 s: from one room away the defender usually arrives in time, from two rooms away usually not
  (14 of 20 timings with Keel in Sails and nobody else aboard, against 0 of 20 with Keel at the guns). Simple
  automatic raid policies tried while tuning did not capture the guns reliably, so this still takes a captain's timing.
- **Why the raider waits.** Sending whoever was free while the usual raider was busy put a second, fresh boarder
  on the player's ship. Crews that never board then failed to win up to 43 of 100 boss fights, so the raid waits instead.
- Weights are in `DUTY_WEIGHTS` and thresholds in `UPKEEP` (`src/enemy-crew.ts`) for #25 and #27 to tune.

## Sick bay comparison (#50)

No voyage policy ever sends anyone to Quarters, so the tables above cannot show whether healing there is worth
anything, or whether hiding there wins. This separate section does. It is printed last, is covered by the same
repeat check, and changes none of the policy rows. It has its own policies, plus `original-stations` as the control:

| ID | Orders |
| --- | --- |
| `all-quarters` | Everyone → Quarters on the opening pause, and they stay there. |
| `all-quarters-power` | The same, with power 3 Cannons / 3 Ward: the strongest allocation, so the best case for hiding. |
| `rest-hurt` | As `original-stations`. A pirate below 30 health, the level at which the game suggests it, goes to Quarters, and returns to their post at 100. |

Each plays the full voyages of the main table, then single fights with a fresh ship against the raider and the
boss, because a policy that loses its opening never meets the boss in a voyage.

## Quarters heals the crew (#50)

Recorded on `feat/issue-50-quarters-sickbay`, seeds 1–100, run twice with identical output, against main at 1d234a4.

**Existing policies: no change at all.** Every voyage row (7 policies, 21 stage rows) and all 12 targeting rows are
identical to the baseline, digit for digit. None of them rests a hurt pirate in Quarters, and enemy crews do not
heal in theirs, so ordinary fights are exactly as long as before.

```
SICK BAY COMPARISON (its own policies, not part of the tables above)
full voyages                                                   voyages  win lose  t/o
Original stations                                                  100  100    0    0
Everyone in Quarters                                               100    0  100    0
Everyone in Quarters + power 3 Cannons / 3 Ward                    100    0  100    0
Original stations + rest the badly hurt                            100  100    0    0

single fights with a fresh ship                                 fights  win lose  t/o   secs  hull-  capt  incap  lowest  healed
Original stations · raider                                         100  100    0    0  221.5    0.0     0      0    12.5     0.0
Original stations · boss                                           100  100    0    0  302.9   61.8     0      0    12.5     0.0
Everyone in Quarters · raider                                      100    0  100    0  495.7  180.0   100      0    99.9     3.2
Everyone in Quarters · boss                                        100    0  100    0  344.5  180.0   100      0    99.9     2.2
Everyone in Quarters + power 3 Cannons / 3 Ward · raider           100    0  100    0  669.6  180.0   100      0    99.8     4.0
Everyone in Quarters + power 3 Cannons / 3 Ward · boss             100    0  100    0  364.3  180.0   100      0    99.9     2.4
Original stations + rest the badly hurt · raider                   100  100    0    0  266.6    0.0   100      0    24.0    75.6
Original stations + rest the badly hurt · boss                     100  100    0    0  337.9   73.1   100      0    24.0    75.6
lowest: mean of the lowest health any pirate reached in the fight. healed: mean health Quarters gave back per fight.
```

- **Hiding loses.** Everyone in Quarters loses all 100 voyages in the opening fight, and all 200 single fights. The
  first raider walks into the empty Cannons and captures them. The best power only delays it, by 174 s against the
  raider and 20 s against the boss.
- **Resting the badly hurt wins, but is not free.** Rook leaves the Cannons at 24 health instead of finishing the
  raider at 12.5. The guns are captured once per fight while they heal (about 76 health): 45 s longer against the
  raider, and 35 s longer with 11 more hull lost against the boss. A healthy crew is better off standing its ground.
- **It pays when a pirate starts hurt**, for instance after a special answer in an encounter. With Rook at 70
  health, the same 100 seeds give 0 wins for the original stations against either enemy, because Rook falls and the
  guns are lost for good. Resting the badly hurt wins all 100 against both. This was a one-off measurement, not part
  of the printed output; `src/sick-bay.test.ts` keeps a two-seed version.
- **Enemy crews do not heal, on purpose.** Their raiders already limp home below 25 health. Healing there would send
  them back fresh and lengthen fights, with no decision in it for the captain. The game says so when you inspect the
  enemy Quarters and in the guide.
- **Fixed-seed fingerprints** (`src/readouts.test.ts`): one of eight changed, seed 6. It is the only script that
  leaves a hurt pirate in Quarters: Rook heals, then beats Keel instead of falling aboard the enemy.
- The rate is `SICK_BAY` in `src/combat.ts`. The benchmark now takes about six minutes, twice as long as before;
  `--no-sickbay` skips the new part.

## Pacing comparison (#16)

Seconds and hull cannot tell a tense minute from an idle one, so this separate section counts what a fight asks for.
Single fights with a fresh ship, the voyage policies, the same seeds. It changes none of the voyage rows.

A **call** is something on the screen that an order can still change for the better: a boarder bound for a room nobody
defends, a marked shot the ward will not stop in a room nobody stands in, or a fire or leak nobody is seeing to. A
hook on a room with crew in it, or a broadside the ward will swallow, is a warning and not a call. `untouched` is fights without hull
loss, `first` the mean second of the first call, `longest` the mean longest wait between calls, `open%` the share of the
fight with a call unanswered.

## Fire shot and a shorter Black Fin (#16)

These tables hold for the game with the stories, spoils and last shipwright too. The voyages on seeds 1–100 were run again there; every
other table of this benchmark was compared on seeds 1–4 and is identical.

Seeds 1–100, against 72c60bb (**before**). Every earlier figure in this file for the opening, the second fight or a raider was
measured with her old 130 hull and without fire shot; read those as history. The Pale Sovereign's rules did not change: every
boss single fight is identical, digit for digit, and so is its fixed-seed fingerprint.

The opening before: 221.5 s, no hull lost by any policy, and **no call at all** from start to finish. Now:

| Opening, orders | Seconds before → now | Hull lost | First call | Longest wait before → now |
| --- | --- | --- | --- | --- |
| Ignore it (original stations) | 221.5 → 144.7 | 0 → 21.9 | none → 30.1 s | 221.5 → 36.7 s |
| Race (3 Cannons / 3 Ward) | 139.6 → 88.0 | 0 → 12.4 | none → 30.9 s | 139.6 → 31.6 s |
| Contain (defend visible threats) | 221.5 → 144.7 | 0 → 14.1 | none → 30.1 s | 221.5 → 31.1 s |
| Answer (stand in the marked room) | 221.5 → 144.7 | 0 → **0** | none → 30.1 s | 221.5 → 40.2 s |
| Only what the tips say | new policy, 144.8 | 13.0 | 30.1 s | 39.9 s |

Every policy wins all 100 voyages, before and now. Hull lost per fight in those voyages:

| Orders | Opening before → now | Second before → now | Boss before → now |
| --- | --- | --- | --- |
| Original stations | 0 → 21.9 | 0 → 23.1 | 61.8 → 63.3 |
| Rook + Nell at Cannons | 0 → 22.2 | 0 → 23.1 | 70.0 → 74.3 |
| Rook + Nell at Cannons + power 3 / 3 | 0 → 12.4 | 0 → 12.4 | 0 → 0 |
| Rook at Cannons + defend visible threats | 0 → 14.1 | 0 → 13.6 | 53.8 → 56.1 |
| Original stations + brace the marked room | 0 → 0 | 0 → 0 | 44.9 → 45.3 |
| Original stations + only what the tips say | n/a → 13.0 | n/a → 23.2 | n/a → 64.6 |

- **The order pays, and there is more than one.** Standing in the marked room costs nothing. Putting the fire out afterwards
  costs a third less hull than ignoring it. Racing with three power in Cannons and Ward takes fewer fire shots by ending sooner.
- **A tip helps once.** The game shows each tip once per voyage. A captain who does what the tips say and nothing else loses 13.0
  hull in the opening, and in the second fight as much as one who ignores fire shot. It has to be learned, not only obeyed.
- **No fixed setup clears everything untouched any more.** 3 / 3 loses 12.4 hull to every Black Fin. It still beats the Pale
  Sovereign without a scratch: that is a boss question, left alone here.
- **Boss rows moved in voyages only** because all of a voyage's battles share one stream of dice, and the fight before is shorter.
- **How much harder a voyage is** is measured on the whole game further down, under *Whole voyages with their gains* and *Other
  routes*. On the benchmark's own route nobody who sails with a sound ship loses, and a captain who only keeps the stations ends
  with 107 hull, not 116. A captain who chases gold and never repairs is in more danger than before.
- **The 180–300 s expectation** is gone for the first fight, 90–150 s now, because nothing in the old one filled the time. 3 / 3 is
  just under it at 88 s. The boss keeps 180–300 s.
- **No 2× speed.** It was to be tried only if waiting was still the main problem. The longest wait in the opening fell from the
  whole fight to 30–40 s, and a captain who speeds through that is late for an 8 s warning.
- Without crew in it a fire shot costs 5 hull at once and the rest by burning. The numbers are `FIRE_SHOT` in `src/fire-shot.ts`
  and `ENEMY_HULL` in `src/combat.ts`.

The targeting comparison's raider rows, now that she sinks sooner (boss rows unchanged):

```
fight / enemy room aimed at        fights  win   secs  hull-  shots/m  target%  guns%  open%   vs Cannons  longest  fire s
Raider · Cannons                      100  100  144.7   21.9     2.90     96.4   96.4    0.0            -      0.0     0.0
Raider · Ward-witch                   100  100  144.7   22.0     2.90     74.8  100.0   32.6  +32.6 ± 0.5     29.8     4.4
Raider · Sails                        100  100  144.7   22.0     2.90     75.7  100.0   34.7  +34.7 ± 0.8     31.2     6.8
Raider · Bilge pumps                  100  100  144.7   22.2     2.90     74.2  100.0   39.0  +39.0 ± 0.7     28.2     4.9
Raider · Cargo hold                   100  100  144.7   22.4     2.90     60.3  100.0   24.6  +24.6 ± 0.8      9.0     8.4
Raider · Quarters                     100  100  144.7   22.2     2.90     56.1  100.0   34.3  +34.3 ± 1.1     15.1    12.4
```

Resting the badly hurt against the raider: 190.1 s and 32.3 hull (was 266.6 s and none). Hiding in Quarters still loses every fight.

## Weapon comparison (#25)

`--weapons`. Both weapons on the same 100 seeds, for each enemy room aimed at, with the original stations and with the defensive
setup (Rook and Nell at Cannons, power 3 / 3). Single fights with a fresh ship and nobody boarding. `down%` is the share of the fight in
which the system aimed at did nothing at all; `safer` counts the seeds on which that weapon lost less hull than the other.
(The raider has no power in her Sails, so there is nothing to stop.)

Before (72c60bb: Chainshot 6 damage and no jam), aimed at Cannons:

| Fight | Roundshot | Chainshot | Chainshot safer |
| --- | --- | --- | --- |
| Raider · original stations | 221.5 s, 0 hull | 340.8 s, 0 hull | 0 of 100 |
| Raider · 3 / 3 | 139.6 s, 0 hull | 197.0 s, 0 hull | 0 of 100 |
| Boss · original stations | 302.9 s, 61.8 hull | 461.9 s, 114.9 hull | 1 of 100 |
| Boss · 3 / 3 | 183.4 s, 0 hull | 266.9 s, 0 hull | 0 of 100 |

Now (7 damage, and a hit past the ward stops the system for 3 s):

```
WEAPON COMPARISON (single fights, not voyages: fresh ship, cannons on one enemy room all fight, no player boarding)
Raider · Original stations                                        fights   win    secs   hull-   shots   down%   safer
  Cannons · Roundshot                                                100   100   144.7    21.9     7.0     0.0      89
  Cannons · Chainshot                                                100   100   184.4    26.1     7.0    22.8      11
  Ward-witch · Roundshot                                             100   100   144.7    22.0     7.0     0.0      96
  Ward-witch · Chainshot                                             100   100   173.3    31.3     9.0    22.6       4
  Sails · Roundshot                                                  100   100   144.7    22.0     7.0     0.0      97
  Sails · Chainshot                                                  100   100   184.4    32.8     9.0     0.0       3
  Bilge pumps · Roundshot                                            100   100   144.7    22.2     7.0     0.0      97
  Bilge pumps · Chainshot                                            100   100   184.4    32.5     9.0    22.8       2
  Cargo hold · Roundshot                                             100   100   144.7    22.4     7.0     0.0      98
  Cargo hold · Chainshot                                             100   100   184.4    32.5     9.0     0.0       2
  Quarters · Roundshot                                               100   100   144.7    22.2     7.0     0.0      97
  Quarters · Chainshot                                               100   100   184.4    32.5     9.0     0.0       2
Raider · Rook + Nell at Cannons + power 3 Cannons / 3 Ward        fights   win    secs   hull-   shots   down%   safer
  Cannons · Roundshot                                                100   100    88.0    12.4     4.0     0.0       0
  Cannons · Chainshot                                                100   100   114.5     8.1     3.0    34.1     100
  Ward-witch · Roundshot                                             100   100    88.0    12.6     4.0     0.0      97
  Ward-witch · Chainshot                                             100   100   107.0    14.5     5.0    33.7       2
  Sails · Roundshot                                                  100   100    88.0    12.6     4.0     0.0      99
  Sails · Chainshot                                                  100   100   113.5    19.6     5.9     0.0       1
  Bilge pumps · Roundshot                                            100   100    88.0    12.6     4.0     0.0     100
  Bilge pumps · Chainshot                                            100   100   114.1    20.1     6.0    34.1       0
  Cargo hold · Roundshot                                             100   100    88.0    12.6     4.0     0.0     100
  Cargo hold · Chainshot                                             100   100   109.5    16.3     5.3     0.0       0
  Quarters · Roundshot                                               100   100    88.0    12.6     4.0     0.0     100
  Quarters · Chainshot                                               100   100   109.2    16.1     5.3     0.0       0
Boss · Original stations                                          fights   win    secs   hull-   shots   down%   safer
  Cannons · Roundshot                                                100   100   302.9    61.8    17.0     0.0      10
  Cannons · Chainshot                                                100   100   381.6    25.2    16.5    23.5      90
  Ward-witch · Roundshot                                             100   100   300.3    70.2    17.7     0.0      89
  Ward-witch · Chainshot                                             100   100   382.5   100.4    22.8    23.3      11
  Sails · Roundshot                                                  100   100   300.3    70.6    17.8     0.0      89
  Sails · Chainshot                                                  100   100   379.0    98.8    22.4    23.6      11
  Bilge pumps · Roundshot                                            100   100   302.4    74.5    17.9     0.0      84
  Bilge pumps · Chainshot                                            100   100   381.0    99.2    22.6    23.5      16
  Cargo hold · Roundshot                                             100   100   302.2    74.2    17.9     0.0      85
  Cargo hold · Chainshot                                             100   100   381.0    99.2    22.6     0.0      15
  Quarters · Roundshot                                               100   100   301.9    74.2    17.9     0.0      84
  Quarters · Chainshot                                               100   100   381.0    99.2    22.6     0.0      16
Boss · Rook + Nell at Cannons + power 3 Cannons / 3 Ward          fights   win    secs   hull-   shots   down%   safer
  Cannons · Roundshot                                                100   100   183.4     0.0     9.4     0.0       0
  Cannons · Chainshot                                                100   100   225.7     0.0     6.2    35.1       0
  Ward-witch · Roundshot                                             100   100   183.4    11.4    10.8     0.0      83
  Ward-witch · Chainshot                                             100   100   222.4    18.8    12.9    35.1      17
  Sails · Roundshot                                                  100   100   182.3    11.1    10.7     0.0      78
  Sails · Chainshot                                                  100   100   220.9    18.0    12.8    35.7      21
  Bilge pumps · Roundshot                                            100   100   183.5    11.3    10.8     0.0      83
  Bilge pumps · Chainshot                                            100   100   225.4    18.3    13.2    35.2      17
  Cargo hold · Roundshot                                             100   100   183.5    11.3    10.8     0.0      83
  Cargo hold · Chainshot                                             100   100   225.7    18.5    13.2     0.0      17
  Quarters · Roundshot                                               100   100   183.5    11.3    10.8     0.0      83
  Quarters · Chainshot                                               100   100   225.7    18.3    13.2     0.0      17
shots: broadsides and fire shots the enemy fired. down%: share of the fight the system aimed at did nothing at all. safer: seeds on which this weapon lost less hull than the other.
```

- **Where Chainshot wins:** aimed at the Pale Sovereign's Cannons by a crew at its stations, 25.2 hull against 61.8, on 90 of 100
  seeds, with her guns stopped for 23.5% of the fight. It costs 79 s, 26% longer. Racing the Black Fin at 3 / 3 it also
  saves one fire shot (8.1 hull against 12.4).
- **Where Roundshot wins:** every other target, in all four fights, and time always. At the default stations against the Black Fin it
  is 40 s quicker and 4 hull cheaper; with 3 / 3 the boss does no damage either way, so Chainshot only adds 42 s.
- **Why 7 damage and not 6:** at 6 the boss took 460 s whatever the jam. The jam was tried from 2 to 7 s: at 4 s she hardly
  hurt a captain at all (1.6 hull over 24 seeds), at 2 s it saved only about a quarter.
- **The price stays 45 gold.** A repair is 15 gold for 30 hull, so the 37 hull it saves on the boss is worth about 18 gold of
  repairs. A recruit left in Quarters saves 11 on the boss for 40 gold. It is worth having now and still no bargain, so nothing asks
  for another price.
- **In voyages** (isolated item test, Chainshot loaded in every fight): 100 wins; opening 184.4 s and 26.1 hull, second 184.4 s and 26.9,
  boss 380.6 s and 25.1. With Roundshot: 144.7 s and 21.9, 144.7 s and 23.1, 300.4 s and 63.3.

## The eight stories and the last shipwright (#23, #26)

**No change at all** on seeds 1–12, against the game before the stories: every row was identical. The voyages now meet all eight stories, but places, passages and dice are as before, no policy buys anything at the final approach, and on seeds 1–100 morale at a fight never falls below 41, so nobody works slowly. What the stories and routes are worth is measured by `scripts/voyage-paths.ts` instead; see [the specification](SPEC.md).

## Spoils of the first Black Fin (#24)

`npx vite-node scripts/voyage-gains.ts fights`. Single fights with a fresh ship, Roundshot, seeds 1–100, nothing from Lantern Cay. "Stations" is `original-stations`, "answer" is `brace-broadside`. In "raid" Nell also boards the enemy Cannons once, retreats below 30 health and goes back to the pumps. All 1,800 fights are won. `src/spoils.test.ts` and `src/fire-shot.test.ts` play the first seeds of the rows that matter.

| Enemy | Orders | Kept | Seconds | Hull lost | Worst | Enemies down | Room-seconds on fire |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| Black Fin | Stations | nothing | 144.7 | 21.9 | 26.4 | 1.0 | 220.6 |
| Black Fin | Stations | cutlasses | 144.7 | 21.9 | 26.4 | 1.0 | 220.6 |
| Black Fin | Stations | drowned hands | 144.7 | 15.1 | 16.2 | 1.0 | 79.0 |
| Black Fin | Answer | nothing | 144.7 | 0.0 | 0.0 | 1.0 | 0.0 |
| Black Fin | Answer | cutlasses | 144.7 | 0.0 | 0.0 | 1.0 | 0.0 |
| Black Fin | Answer | drowned hands | 144.7 | 0.0 | 0.0 | 1.0 | 0.0 |
| Black Fin | Raid | nothing | 144.7 | 21.9 | 26.4 | 1.0 | 220.6 |
| Black Fin | Raid | cutlasses | 141.7 | 6.5 | 12.8 | 2.0 | 78.9 |
| Black Fin | Raid | drowned hands | 144.7 | 15.1 | 16.2 | 1.0 | 79.0 |
| Sovereign | Stations | nothing | 302.9 | 61.8 | 107.4 | 1.0 | 348.8 |
| Sovereign | Stations | cutlasses | 302.9 | 61.8 | 107.4 | 1.0 | 348.8 |
| Sovereign | Stations | drowned hands | 300.7 | 45.0 | 66.7 | 1.0 | 33.2 |
| Sovereign | Answer | nothing | 300.7 | 44.4 | 66.7 | 1.0 | 2.8 |
| Sovereign | Answer | cutlasses | 300.7 | 44.4 | 66.7 | 1.0 | 2.8 |
| Sovereign | Answer | drowned hands | 300.7 | 44.4 | 66.7 | 1.0 | 2.8 |
| Sovereign | Raid | nothing | 302.9 | 61.8 | 107.4 | 1.0 | 348.8 |
| Sovereign | Raid | cutlasses | 298.5 | 9.6 | 40.2 | 2.0 | 134.8 |
| Sovereign | Raid | drowned hands | 300.7 | 45.0 | 66.7 | 1.0 | 33.2 |

- **Against the Pale Sovereign nothing moved**: the stations and raid rows are the figures from before fire shot, digit for digit. The spoils with the Shipwright's Knot aboard were measured too and stay within 0.2 hull of the rows above.
- **Against the second Black Fin both used to be worth nothing**, because she did no damage. Now, on a fresh ship, the drowned hands save 6.8 of 21.9 hull and the cutlasses 15.4 for a captain who boards.
- **The hands are no answer to fire shot.** Each one still costs its 5 hull at once, and its fire burns for half a minute. A pirate in the marked room costs nothing. For a captain who answers every shot the hands save nothing against either ship, as before.
- **The cutlasses do nothing for a crew that stays at home**, as before.

The raid rows without cutlasses equal the stations rows. Against the Sovereign on seeds 1–30, checked fight by fight, only the number of orders differs: Nell leaves at 20 s with 29 health and her opponent at 30, nobody falls, and she is home at 26 s, before the earliest fire at 33 s. With cutlasses her opponent falls, and the enemy fights on a pirate short.

The voyage benchmark takes no spoils: rules-only harnesses never open the offer, as with mutinies.

## Whole voyages with their gains (#16, #24, #26)

`npx vite-node scripts/voyage-gains.ts voyages`. The benchmark's route, answers and dice, seeds 1–100, no purchases. The spoils are taken after the first Black Fin. The last shipwright's 30 gold is paid at the final approach. Each cell is the mean hull left after a won voyage and, in brackets, the lowest. Every voyage is won unless the cell says how many of 100 were lost. "Before" is the game with stories, spoils and shipwright but without fire shot (e84649f). A dash was not run: the tips policy is newer, and cutlasses do nothing without a raid.

Started with a sound ship, 180 hull:

| Orders | Before fire shot, nothing | Nothing | Drowned hands | Cutlasses | Mended | Planking | Hands and mended |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Stations | 116.4 (93.0) | 107.3 (54.5) | 127.9 (78.6) | - | 116.0 (86.9) | 126.3 (74.5) | 134.8 (118.0) |
| Only the tips | - | 108.5 (41.8) | 130.0 (75.3) | - | 115.0 (79.6) | 127.5 (61.8) | 134.9 (115.3) |
| Defend visible threats | 124.4 (81.1) | 118.9 (64.6) | 129.3 (87.9) | - | 123.8 (78.6) | 137.9 (84.6) | 134.2 (113.7) |
| Answer | 133.3 (113.9) | 132.9 (116.3) | 132.9 (116.3) | - | 134.7 (117.7) | 151.9 (129.7) | 134.7 (117.7) |
| Race 3 / 3 | 178.2 (168.0) | 175.6 (143.1) | 175.9 (145.0) | - | 180.0 (180.0) | 194.6 (163.1) | 180.0 (180.0) |
| Raid | 116.4 (93.0) | 107.3 (54.5) | 127.9 (78.6) | 161.3 (119.3) | 116.0 (86.9) | 126.3 (74.5) | 134.8 (118.0) |

Started on a wrecked ship, 100 hull of 180. No voyage begins like this, but one that chases gold can meet the Sovereign with less (see *Other routes*). It shows how much room is left for bad luck and dear stories:

| Orders | Before fire shot, nothing | Nothing | Drowned hands | Cutlasses | Mended | Planking | Hands and mended |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Stations | 80.6 (20.0) | 52.2 (5.6), **5 lost** | 70.9 (1.2), **1 lost** | - | 85.3 (14.5) | 68.6 (3.2), **1 lost** | 106.7 (38.6) |
| Only the tips | - | 60.1 (0.1), **5 lost** | 79.8 (10.8), **1 lost** | - | 91.2 (1.8) | 76.3 (2.8), **1 lost** | 113.8 (35.3) |
| Defend visible threats | 88.5 (19.1) | 68.1 (8.9), **1 lost** | 77.4 (7.9) | - | 102.3 (24.6) | 86.2 (4.6) | 112.5 (47.9) |
| Answer | 97.4 (37.4) | 97.0 (36.3) | 97.0 (36.3) | - | 125.5 (76.3) | 116.0 (56.3) | 125.5 (76.3) |
| Race 3 / 3 | 142.3 (88.0) | 125.5 (63.1) | 126.2 (65.0) | - | 160.3 (103.1) | 144.5 (83.1) | 161.0 (105.0) |
| Raid | 80.6 (20.0) | 52.2 (5.6), **5 lost** | 70.9 (1.2), **1 lost** | 104.9 (39.3) | 85.3 (14.5) | 68.6 (3.2), **1 lost** | 106.7 (38.6) |

- **On this one route, with its first-listed answers, no policy loses a voyage from a sound ship.** The lowest hull at the end is 41.8, for the captain who only follows the tips. Other routes are harder: see below.
- **From 100 hull, 5 of 100 are lost by keeping the stations and by only following the tips**, and 1 by defending visible threats. Before, none were. Answering the marked room and racing still lose none. The drowned hands bring 5 down to 1, and mending the hull to none.
- **Both spoils are worth about what they were.** The hands add 20.6 hull to a voyage at the stations (16.5 before), the cutlasses 54.0 to a raid (47.3 before).
- **The last shipwright matters more.** With a sound ship, mending adds 8.7 hull at the stations (1.8 before, when the ship arrived nearly whole and most of the job was wasted). Planking adds 19.0, as before. From 100 hull mending is the better job, 33.1 against 16.4 over the voyages won, and it saves all five voyages, planking four.

## Other routes (#16)

`npx vite-node scripts/voyage-gains.ts routes`. The benchmark always takes the first passage and the first answer it can pay. Here the same orders sail other ways, seeds 1–100, from 180 hull, with the dice the game itself gives each battle. "Best paid" takes the +2 passage when there is one and the answer with the most gold. "Random" draws both. Neither takes a passage known to be fatal. "Repairs" buys Oak & pitch while at least 15 hull is missing, if the way leads to Lantern Cay, and has the last shipwright mend the hull. Nothing else is bought and no spoils are kept. Each cell is the number of voyages lost of 100 and, in brackets, the mean hull on meeting the Sovereign. "Before" is e84649f again; the tips policy is newer.

| Orders | Route and answers | Before, no repairs | Now, no repairs | Before, repairs | Now, repairs |
| --- | --- | --- | --- | --- | --- |
| Stations | Best paid | 4 (122.1) | **24** (92.3) | 2 (166.0) | 2 (150.1) |
| Stations | Random | 2 (155.1) | **7** (129.9) | 2 (176.7) | 2 (169.5) |
| Only the tips | Best paid | - | **12** (101.9) | - | 2 (155.6) |
| Only the tips | Random | - | **5** (136.9) | - | 3 (172.4) |
| Defend visible threats | Best paid | 0 (122.1) | 3 (103.5) | 0 (166.0) | 0 (156.8) |
| Defend visible threats | Random | 0 (155.1) | 2 (140.5) | 0 (176.7) | 0 (173.2) |
| Answer | Best paid | 1 (122.1) | 1 (122.1) | 1 (166.0) | 1 (166.0) |
| Answer | Random | 0 (155.1) | 0 (155.1) | 0 (176.7) | 0 (176.7) |
| Race 3 / 3 | Best paid | 0 (122.1) | 0 (105.9) | 0 (166.0) | 0 (158.4) |
| Race 3 / 3 | Random | 0 (155.1) | 0 (142.5) | 0 (176.7) | 0 (173.7) |

- **Chasing gold and never repairing is where fire shot bites.** A captain who only keeps the stations then loses 24 voyages of 100, 4 before, and one who only follows the tips 12. On random ways it is 7, 2 before, and 5. The lowest hull on meeting the Sovereign is 15.
- **Gold spent on the hull brings the old rate back**, 2 of 100 at the stations on either way, and 2 or 3 for the tips. At the stations it was never none: a few duels go badly even from a mended ship.
- **Answering the marked room costs nothing on any way**, so for that captain nothing moved.

## The two starting crews (#34)

`npm run benchmark -- --crews`, seeds 1–100, both crews over the same full voyages and dice. The voyage table names Rook, Nell and Vesper, so these orders go by post instead (`src/benchmark-crews.ts`). "Defend" sends a free pirate, a Mender first, to each threat in sight. A raider boards the enemy Cannons, comes home when losing below 30 health, heals in Quarters and goes again, while the others defend. Nothing is bought. "Early" is hull lost before the Sovereign, "worst tenth from" the hull nine voyages in ten stay at or under, "down" pirates knocked out in the last fight.

| Orders | Crew | Won | Hull lost early | Hull lost to the Sovereign | Worst tenth from | Seconds | Down |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Everyone at their post | The Old Watch | 100/100 | 30.4 | 63.3 | 80.2 | 300.4 | 0 |
| Everyone at their post | The Red Watch | 94/100 | 30.7 | 115.3 | 147 | 304.6 | 0 |
| Posts + defend visible threats | The Old Watch | 100/100 | 19.3 | 49.2 | 62.6 | 299.8 | 0 |
| Posts + defend visible threats | The Red Watch | 100/100 | 19.6 | 92.8 | 111.1 | 300.8 | 0 |
| Posts + defend + power 3 Cannons / 3 Ward | The Old Watch | 100/100 | 13.9 | 0 | 0 | 185 | 0 |
| Posts + defend + power 3 Cannons / 3 Ward | The Red Watch | 100/100 | 14.1 | 24 | 28.9 | 184.4 | 0 |
| One raider, the Mender or the Cutthroat | The Old Watch | 100/100 | 7.3 | 22.9 | 52.7 | 293 | 0.5 |
| One raider, the Mender or the Cutthroat | The Red Watch | 100/100 | 3 | 19.4 | 32.4 | 286.7 | 1 |
| One raider, the third pirate | The Old Watch | 100/100 | 7.6 | 43.8 | 81 | 296.2 | 0.4 |
| One raider, the third pirate | The Red Watch | 100/100 | 3 | 19.4 | 32.4 | 286.7 | 1 |
| Two raiders, the gunner stays | The Old Watch | 100/100 | 3.3 | 31.6 | 68.3 | 287.1 | 1.7 |
| Two raiders, the gunner stays | The Red Watch | 100/100 | 0.3 | 12.8 | 39.5 | 279.1 | 2 |
| Two raiders + power 3 Cannons / 3 Ward | The Old Watch | 100/100 | 0.1 | 1.3 | 1.4 | 184.3 | 1.6 |
| Two raiders + power 3 Cannons / 3 Ward | The Red Watch | 100/100 | 0 | 0.3 | 0 | 180.4 | 1.9 |

With the cutlasses aboard from the start only the raids change:

| Orders | Crew | Won | Hull lost early | Hull lost to the Sovereign | Worst tenth from | Seconds | Down |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| One raider, the Mender or the Cutthroat | The Old Watch | 100/100 | 5.5 | 13.7 | 31.9 | 288.2 | 0.7 |
| One raider, the Mender or the Cutthroat | The Red Watch | 100/100 | 0.5 | 2.8 | 6.8 | 283 | 1 |
| One raider, the third pirate | The Old Watch | 100/100 | 5 | 25.4 | 42.9 | 287 | 0.7 |
| One raider, the third pirate | The Red Watch | 100/100 | 0.5 | 2.8 | 6.8 | 283 | 1 |
| Two raiders, the gunner stays | The Old Watch | 100/100 | 1.6 | 22.6 | 52.6 | 282.6 | 1.9 |
| Two raiders, the gunner stays | The Red Watch | 100/100 | 0 | 0 | 0 | 275.2 | 2 |
| Two raiders + power 3 Cannons / 3 Ward | The Old Watch | 100/100 | 0 | 0.7 | 1.4 | 181.8 | 2 |
| Two raiders + power 3 Cannons / 3 Ward | The Red Watch | 100/100 | 0 | 0 | 0 | 176.2 | 2 |

What it says, with fire shot in the raider fights (#16):

- **The Old Watch is better at home.** With the same orders and nobody boarding, the Red Watch loses 82–89% more hull to the Sovereign, and sinks in 6 voyages of 100 if nobody ever leaves their post.
- **The Red Watch is better aboard the enemy.** Two raiders cost them 13 hull in a voyage where the Old Watch loses 35. They pay in people: Juno goes down in nearly every voyage, and is carried home after the win.
- **At default power the crews trade**, the more clearly the more a captain stays home or boards.
- **At 3 Cannons / 3 Ward they are close.** That power is still the best for both. It no longer clears the raider fights from home: fire shot goes past the ward and costs either crew about 14 hull there.

| Best orders (3 Cannons / 3 Ward) | Won | Hull lost | Down | Seconds |
| --- | ---: | ---: | ---: | ---: |
| The Old Watch, two raiders | 100/100 | 1.4 | 1.6 | 184.3 |
| The Red Watch, two raiders | 100/100 | 0.3 | 1.9 | 180.4 |
| The Old Watch, two raiders with cutlasses | 100/100 | 0.7 | 2 | 181.8 |
| The Red Watch, two raiders with cutlasses | 100/100 | 0 | 2 | 176.2 |
| The Old Watch at home, nobody down | 100/100 | 13.9 | 0 | 185 |
| The Red Watch at home, nobody down | 100/100 | 38.1 | 0 | 184.4 |

- **So neither is a strict upgrade.** At its best the Red Watch saves about one hull and four seconds, for a little more risk to its people. A captain who keeps everyone home does far better with the Old Watch.
- **A stronger Juno is not needed.** Before fire shot, on seeds 1–12, blows of 2.5 to 4 times saved nothing at 3/3 and only tipped the trade at default power.

`--crews` prints each crew's best orders under its table: most voyages won, then least hull lost, fewest down and soonest over.

How the crew was chosen: five rosters were measured first, on twelve seeds. Two Gunners and a Mender, or a Gunner and two Menders, lost more hull at home than the Old Watch and saved some in a few raids, with nobody a captain could point at as the reason. A Gunner, a Witch-touched and a Cutthroat lost about as much at home and far less in a raid, close to a strict upgrade. A Gunner, a Mender and a Cutthroat was the one real trade. At 50% more damage instead of twice, a raid saved the Red Watch 7 to 12 hull (seeds 1–40) against the 40 to 50 they lose at home, too little to choose them for.

## The salvage rig (#27)

`npm run benchmark -- --salvage`, seeds 1–100. Single fights with a fresh ship and the Old Watch. **Before** is the Black Fin, who held the optional place at depth 4 until now. Rules: `src/strip.ts`.

| Orders | Won before → now | Seconds | Hull lost before → now | Of it stripped | Down |
| --- | ---: | ---: | ---: | ---: | ---: |
| Nobody leaves their post | 100 → 100 | 144.7 → 140.8 | 21.9 → **81.4** | 59.6 | 0 → 0 |
| Nell stands in Cargo hold | 100 → 100 | 144.8 → 140.9 | 21.1 → 21.0 | 0 | 0 → 0 |
| Defend visible threats | 100 → 100 | 144.7 → 140.8 | 14.3 → 11.4 | 0 | 0 → 0 |
| One raider, to her Cannons | 100 → 100 | 144.5 → 140.8 | 5.0 → 4.0 | 0 | 0.8 → 0.7 |
| Two raiders, to her Cannons, only the gunner at home | 100 → 100 | 141.0 → 136.2 | 1.7 → **57.8** | 54.6 | 1.8 → 1.9 |
| One raider, to her Cargo hold | 100 → 100 | 144.7 → 140.8 | 9.8 → 8.7 | 0 | 0 → 0 |
| Two raiders, to her Cargo hold | 100 → 100 | 144.3 → 140.4 | 15.9 → 16.8 | 0 | 0 → 0 |

- **A captain who answers pays what the Black Fin cost.** One who leaves the hold alone pays about sixty hull more, and a fresh ship still wins.
- **Two raiders at her Cannons is no longer free.** Someone has to see to the hold, or the raid has to go to hers.

### Her bell (#28)

The same command and seeds. Everyone answers the threats in sight; the rows below the first also go for the bell. **Home** counts fights won with the bell brought home.

| Orders | Won | Home | Home after | Hull lost | Worst | Down |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Without it | 100 | 0 | – | 11.4 | 15.8 | 0 |
| Nell fetches it and is called home at once | 100 | **100** | 12.3 s | **13.6** | 15.8 | 0 |
| Nell and Vesper go for it | 100 | 100 | 12.3 s | 11.0 | 15.9 | 0 |
| Nell, called home 10 s late | 100 | 100 | 22.3 s | 12.8 | 15.9 | 0 |
| Nell, never called home | 100 | 0 | – | 12.1 | 18.5 | 1 |
| Rook leaves the guns for it | 100 | 0 | – | 21.4 | 26.3 | 1 |

- **For a captain who gives the two orders it is nearly free:** about 2 hull and never a pirate down.
- **It is lost by forgetting, or by sending the wrong pirate.** Nell falls if she stays. Rook starts farther away, so one of hers reaches the hold before he has held it for 3 s, and beats him. The guns stand empty meanwhile: the fight takes 196 s, not 141.
- The seeds change the shots and hardly the raid. A hundred out of a hundred is one plan that works, not a hundred different fights.

### Whole voyages with the rig

Whole voyages, seeds 1–100, no purchases. 37 of them meet the rig on the benchmark's route; the other 63, and the first fight of all, are the same digit for digit.

| Orders | Voyages won before → now | Hull lost in the second fight |
| --- | ---: | ---: |
| Original stations | 100 → 97 | 23.1 → 83.0 |
| Rook + Nell at Cannons | 100 → 96 | 23.1 → 83.1 |
| Rook + Nell at Cannons + power 3 / 3 | 100 → 100 | 12.4 → 48.1 |
| Rook at Cannons + defend visible threats | 100 → 100 | 13.6 → 12.2 |
| Original stations + brace the marked room | 100 → 100 | 0 → 39.2 |
| Original stations + only what the tips say | 100 → 99 | 23.2 → 81.2 |
| One raider | 100 → 100 | 6.2 → 5.5 |
| Two raiders, the gunner stays | 100 → 99 | 4.5 → 60.5 |

Figures further up for the second fight, for the salvage rig or for whole voyages were taken before this and are history. That goes for *Whole voyages with their gains*, *Other routes* and the crew tables too. The crews were run again without spoils: the best orders are still two raiders at 3 / 3 for both, now 13.1 hull for the Old Watch and 13.6 for the Red.

## The Salt Witch, and all four enemies side by side (#30)

`npm run benchmark -- --enemies`, seeds 1–100. Single fights with a fresh ship and the Old Watch, no purchases. Rules: `src/great-ward.ts`. **Sensible** answers boarders, fires and each enemy's own habit from home. **Ignored** answers the boarders but leaves the habit alone. Raiders go where the habit comes from: her Cargo hold on the rig, her Ward-witch on the Salt Witch, her Cannons on the other two. Every fight was won.

| Hull lost · seconds | Sensible | Her habit ignored | One raider | Two raiders |
| --- | ---: | ---: | ---: | ---: |
| Black Fin | 14.3 · 145 | 16.5 · 145 | 5.0 · 145 | 1.7 · 141 |
| Salvage rig | 11.4 · 141 | **52.0** · 141 | 8.7 · 141 | 16.8 · 140 |
| Salt Witch | 11.8 · 158 | 22.8 · **235** | 5.7 · 157 | 5.5 · 131 |
| Pale Sovereign | 46.5 · 300 | 73.0 · 303 | 7.8 · 286 | 16.5 · 272 |

The Salt Witch alone, everyone at home. All rows but the last also answer the boarders.

| Her great ward | Won | Seconds | Hull lost | Worst | Rose | Stopped before it rose |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Guns swung to her Ward-witch in time, and back | 100 | **157.6** | 11.8 | 15.7 | 0 | 4 |
| Guns left on her Ward-witch all fight | 100 | 196.0 | 17.8 | 24.4 | 0 | 5 |
| Ignored | 100 | 234.5 | 21.1 | 29.4 | 3 | 0 |
| Cannons without power while it stands | 100 | 303.2 | 29.5 | 41.2 | 4 | 0 |
| No orders at all | 100 | 234.5 | 27.0 | 41.6 | 3 | 0 |

- **She costs time where the rig costs hull.** Ignoring her makes the fight half as long again, and the extra broadsides take about ten hull.
- **Swinging the guns and back is worth the two orders.** Leaving them on her Ward-witch stops every great ward too, but the iron there makes the fight 38 s longer.
- **Holding fire is the slowest answer**, because a quarter of a shot is still more than none. It wins as well, but no text in the game recommends it.
- Every one of these fights ends, without a raid, in about five minutes or less.
- The seeds hardly change her fight: the same orders end it within a second of each other. A hundred wins is one plan that works, not a hundred different fights.

Whole voyages, seeds 1–100, no purchases. The benchmark's route has a battle at depth 4 on 37 of them; on 21 it is now the Salt Witch and on 16 still the rig. Voyages that do not meet her were compared for two of the orders and are the same digit for digit.

| Orders | Voyages won before → now | Hull lost in the second fight |
| --- | ---: | ---: |
| Original stations | 96 → 98 | 83.0 → 50.3 |
| Rook + Nell at Cannons | 89 → 94 | 83.1 → 52.3 |
| Rook + Nell at Cannons + power 3 / 3 | 100 → 100 | 48.1 → 20.8 |
| Rook at Cannons + defend visible threats | 100 → 100 | 12.2 → 18.4 |
| Original stations + brace the marked room | 100 → 100 | 39.2 → 28.5 |
| Original stations + only what the tips say | 95 → 98 | 81.2 → 49.8 |

None of these captains answers the great ward. Voyages further up this page were taken before her.

## The Pale Sovereign's curse (#29)

`npm run benchmark -- --curse`, seeds 1–100. Whole voyages on the benchmark's route, no purchases. The orders are the usual ones, and the answer is added to them once she speaks. **Before** is the same voyage with no curse, and gives the same figures as the commit before it. Rules: `src/curse.ts`.

Voyages won out of 100:

| Crew and orders | Before | Ignored | Two stand in the room | One boards her Ward-witch | The bell |
| --- | ---: | ---: | ---: | ---: | ---: |
| Old Watch, original stations | 97 | 96 | 98 | 97 | 98 |
| Old Watch, only what the tips say | 99 | 95 | 99 | 99 | 99 |
| Old Watch, Rook at Cannons + defend visible threats | 100 | 100 | 100 | 100 | 100 |
| Old Watch, original stations + brace the marked room | 100 | 100 | 100 | 100 | 100 |
| Old Watch, Rook + Nell at Cannons + power 3 / 3 | 100 | 100 | 100 | 100 | 100 |
| Red Watch, everyone at their post | 94 | 89 | 96 | 96 | 96 |
| Red Watch, posts + defend visible threats | 100 | 100 | 100 | 100 | 100 |
| Red Watch, posts + defend + power 3 / 3 | 100 | 100 | 100 | 100 | 100 |
| Old Watch, two raiders + power 3 / 3 | 100 | 100 | 100 | 100 | 100 |
| Red Watch, two raiders + power 3 / 3 | 100 | 100 | 100 | 100 | 100 |

Average hull lost to the Sovereign:

| Crew and orders | Before | Ignored | Two stand in the room | One boards her Ward-witch | The bell |
| --- | ---: | ---: | ---: | ---: | ---: |
| Old Watch, original stations | 60.3 | **80.4** | 60.7 | 59.7 | 60.2 |
| Old Watch, only what the tips say | 63.7 | **84.0** | 63.8 | 62.1 | 63.4 |
| Old Watch, Rook at Cannons + defend visible threats | 56.7 | **77.8** | 55.3 | 56.0 | 56.0 |
| Old Watch, original stations + brace the marked room | 45.3 | **65.7** | 45.2 | 44.7 | 44.7 |
| Old Watch, Rook + Nell at Cannons + power 3 / 3 | 0 | **15.3** | 0.1 | 0 | 0 |
| Red Watch, everyone at their post | 113.6 | **132.2** | 109.4 | 111.2 | 111.2 |
| Red Watch, posts + defend visible threats | 91.7 | **114.0** | 88.7 | 90.0 | 90.0 |
| Red Watch, posts + defend + power 3 / 3 | 23.8 | **47.8** | 24.1 | 24.3 | 24.3 |
| Old Watch, two raiders + power 3 / 3 | 1.7 | **20.6** | 6.6 | 6.1 | 1.5 |
| Red Watch, two raiders + power 3 / 3 | 0.3 | **18.5** | 12.3 | 3.3 | 0.3 |

- **With the crew at home, any of the three answers keeps the fight where it was.** No row moves by more than 2 voyages, or by more than about 4 hull.
- **A raiding party has to think about it.** With two away there is one left at home, so standing in the room fails 25 times in 100 for the Old Watch and 60 for the Red. The two aboard can go next door to her Ward-witch, which fails 20 and 15 times. No voyage was lost to it.
- With raiders who break it from aboard, and otherwise whoever is left standing in the room, both crews' best orders are still two raiders at 3 / 3, and still close (`src/crews.test.ts`, seeds 1–10).
- **Ignoring it costs 15 to 24 hull and up to 5 voyages in a hundred.** Most of those captains still win.
- **An answer is sometimes a little better than no curse at all**, because she throws no new hook while it runs.
- Rook and Nell at our Cannons hold it off by accident 24 times in 100, when that is the room she marks.
- The benchmark's captain never misses the warning, so these are the figures for a captain who sees it.

The other tables on this page give no order for the curse. Their rows for the Sovereign, taken before it, are history: today those captains are the ones who ignore it.
