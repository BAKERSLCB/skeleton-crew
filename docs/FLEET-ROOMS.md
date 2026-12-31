# Fleet rooms

Every room on the four hulls can show what is happening to it. This page is for whoever connects a battle to the drawing, and for whoever reviews the art. The rooms come from [fleet.ts](../src/horizon/fleet.ts). The published voyage, `horizon.html`, `explore.html` and `views.html` still use the plain rooms until they ask for these.

## Draw a ship

```ts
drawHull(c, ship);                                      // once, onto the cached hull
drawBays(c, ship, { live: true, landmarks: true });     // once, same cache

for (const bay of ship.rooms) drawBehind(c, ship, bay, state(bay), time, quiet, { landmarks: true });
drawCrew();
for (const bay of ship.rooms) drawFront(c, ship, bay, state(bay), time, quiet);
```

- All of them use ship coordinates, the same as `drawTools`. Mirror the context for the enemy hull.
- `live: true` leaves out the guns, lamps, loose crate, sick bay sign and the upper stay of the bell frame, because `drawBehind` paints those. Do not call `drawTools` as well.
- Skip bays that are off screen. Each call draws one bay.
- Pass the same `landmarks` value everywhere, so a number plate stays up when its room is damaged, burning, leaking or captured. Only deep water covers it.
- `quiet` is reduced motion. Machinery holds one pose, a loading gun stays inboard until it is ready, and every fault stays visible.

`state(bay)` comes from `bayState({ ... })` in [bay-state.ts](../src/explore/bay-state.ts). Leave out anything that is normal, or pass `undefined`. The drawing never changes it.

| Field | Range | Default | What the player sees |
| --- | --- | --- | --- |
| `health` | 0 to 100 | 100 | Worn below 80, broken below 50, wrecked below 20 |
| `fire` | 0 to 1 | 0 | One flame, then more and taller ones, with black smoke along the ceiling |
| `water` | 0 to 1 | 0 | A see-through sheet from the floor up to the ceiling. The pump sight glass agrees with it. The open deck drains. |
| `breach` | 0 to 1 | 0 | A splintered hole. On the lowest deck a jet pours through it, or boils at the surface once the hole is under water. Higher up it shows the night. |
| `captured` | yes or no | no | The captor’s flag, on the ceiling beam with bunting below deck, or on a pole on the open deck. A black fin on your ship, your anchor on theirs. The machinery stops. |
| `staffed` | yes or no | no | The wheel, bell, harpoon, winch, rammer, oars and Ward sparks move |
| `powered` | yes or no | yes | Pumps stroke and lines pull. Without it the beam lies level, the dial goes dark and the tackle hangs slack. |
| `charge` | 0 to 1 | 1 | Guns: rammed below 0.62, run out from there to 0.95, then a lit match beside the breech. Harpoons: no iron on the mount below 1 |
| `recoil` | seconds, or `null` | `null` | Guns only. Set it to 0 on the shot. The gun jumps back until its ropes stop it, then stays inboard. Drop `charge` to 0 on the same frame. The rammer comes out 0.87 s later. |
| `ward` | 0 to 1 | 1 | Ward rooms only. The light climbs the crystal. At 0 it splits and glass lies on the floor. |
| `healing` | yes or no | no | The cross glows, only in the bay that can heal |
| `mending` | yes or no | no | A fresh board and a swinging mallet beside the worker |

`output(state)` gives the share of work the art is showing. It uses the voyage’s efficiency rule, so a wrecked pump still limps at 30%. If the battle stops a system for another reason, pass `powered: false`. The Ward art has no hit flash of its own. Combat effects cover that in #64.

## Damage in each room

| Room | Worn | Broken | Wrecked |
| --- | --- | --- | --- |
| Helm | One spoke gone | Two gone, wheel off centre | Half the wheel on the deck |
| Rigging | Split post | Bell hanging crooked, upper stay parted | Bell on the deck |
| Harpoon | Split mount, frayed string | Mount tipped, line parted | Bolt gone, bow pointing down |
| Deck gun | Cracked barrel | Barrel drooping | Muzzle on the deck, wheel off |
| Cannons | Cracked carriage | Wheel off, shot rolling loose | Gun on its nose, hole by the port |
| Sails | Small tear | Slashed canvas, turns off the drum, slack fall | Winch wheel on the floor, drum split |
| Ward | Hairline crack | Ring broken, books down | Ring gone, crystal badly cracked |
| Pumps | Cracked glass and cylinder | Pipe hanging and dripping | Beam off its pivot, valve on the floor |
| Cargo | Split crate | Lashing parted, coins loose | Chest over, crates stove in |
| Quarters | Torn hammock | One hammock down | Both down |
| Cabin | Cracked pane | Window holed, globe on the floor | Desk collapsed |
| Armoury | Split shield, loose pike | Shield on the floor | Rack torn off the wall |
| Galley | Split hearth, fallen pan | Pot over and fire out | Hearth in pieces |
| Infirmary | Broken bottles, torn sheet | Cot leg gone | Cupboard smashed, sign hanging |
| Brig | Bent bars | Lock on the floor | Bars out |
| Oars | Cracked loom and bench | One blade gone, bench tipped | Both blades gone |

A wrecked room below deck also loses its lamp.

## State or scenery

**Follows the battle:** guns, ropes and match; crystal and its light; pump beam, dial and sight glass; winch, tackle and torn canvas; wheel, bell and harpoon; oars; loose crate; sick bay sign; lamps, which go out when the room is wrecked or the water reaches them; everything in the table above.

**Scenery only:** the shot pile and powder keg, which never count ammunition; coins and jewels, which never show the purse; books, globe, chart, laundry, boots, bottles and pans; the brig’s keys and lock, which say nothing about a prisoner; steam from the galley pot; small glints on metal. The galley fire is scenery too, but water or broken bricks put it out.

A lamp is small, caged and steady, and hangs from the ceiling. The galley coals stay inside the hearth. A real fire has tall flames with a black outline, stands on the floor and fills the ceiling with smoke.

**The cross** hangs only where a pirate can be healed. That is the Quarters on Kestrel and Wayward, and the Infirmary on Tempest and Crownfall. Fire, deep water or capture boards it over. Berths on the two larger ships have a plain locker. The Black Fin never has a cross, even in its infirmary, which flies a skull instead.

## Tell two of the same room apart

`landmark(ship, bay)` returns `{ ordinal, of, plate }`. It counts from the helm end, top deck first. A room with no twin has `plate: null`. Numbers never move when a ship is mirrored.

| Number | Plate | Deck pennant |
| --- | --- | --- |
| I | Gold square | Gold point |
| II | Teal hexagon | Teal swallowtail |
| III | Red shield | Red square |

| Room | I | II | III |
| --- | --- | --- | --- |
| Cannons | Fire bucket | Brass bell | Horseshoe |
| Deck gun | Gold number block | Teal number block | Red number block |
| Rigging | Gold roof | Teal roof | |
| Quarters | Teal blankets | Red and gold blankets | Purple blankets |
| Cargo | Crown mark | Star mark | |
| Pumps | Cork ring | Tool chest | |
| Ward | Moon | Sun | |
| Armoury | Helmet | Target | |
| Oars | Drum, gold cushions | Water butt, teal cushions | |

Plates hang from the beam, above heads and smoke. They read at whole-ship zoom on a phone. With both ships in view they are too small to read, and the outline and colour are all that is left.

A fourth room of one kind would repeat a board shape and need a new keepsake. The unit test fails if a hull adds one.

## Review sheets

```sh
npm test -- src/explore/bay-state.test.ts src/explore/landmarks.test.ts
npm run dev -- --port 4953
CAPTURES=work/fleet-rooms node scripts/fleet-rooms.mjs http://127.0.0.1:4953/skeleton-crew/horizon.html
```

Set `PLAYWRIGHT_CORE` to a Playwright entry module if it is not installed here. The script paints everything twice at a fixed time and fails if a pixel differs. It also fails if damage, fire, a leak or capture changes any number plate.

| Sheet | Shows |
| --- | --- |
| `rooms-a`, `rooms-b` | All 16 rooms intact, occupied, at three damage steps, burning, flooded and captured |
| `repeats-crownfall` | Every repeated room on Crownfall side by side |
| `repeats-damaged`, `repeats-trouble` | The same rooms broken, wrecked, leaking and captured |
| `machines` | Gun cycle, Ward levels, pumps, leaks, slack lines, the sick bay on each ship, and the Black Fin |
| `crownfall-ship-*`, `crownfall-deck-*` | A busy fight with labels off at 844 × 390 and 667 × 320 |

Ask a player to name each room and say what is wrong with it from the last four. Nobody has done that yet.
