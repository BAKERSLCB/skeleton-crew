# Fleet exteriors, stations and anchors

The four hulls in [fleet.ts](../src/horizon/fleet.ts) share one drawing layer. This guide covers what can change on the outside of a ship, how to draw it and where the contact points are. See [the landscape duel](HORIZON.md) for the playable reference and [Ink ships](INK-SHIP-DESIGN.md) for the earlier three-column pair.

## Deck plans

Each space is 450 × 220 units. Column 1 is at the stern. The number is the bay id, counted from the stern end of the top deck. Every column has one ladder through all of its floors, and neighbouring rooms on a deck share an open doorway. The Black Fin sails the Tempest or Wayward plan with the same ids, mirrored.

**Kestrel, sloop, 3 across**

| Deck | 1 | 2 | 3 |
| --- | --- | --- | --- |
| Top | 0 Helm | 1 Rigging | 2 Harpoon |
| Below | 3 Quarters | 4 Cannons | 5 Cargo |

**Wayward, brigantine, 4 across**

| Deck | 1 | 2 | 3 | 4 |
| --- | --- | --- | --- | --- |
| Top | 0 Helm | 1 Rigging | 2 Deck gun | 3 Harpoon |
| Gun | 4 Sails | 5 Ward | 6 Cannons | 7 Armoury |
| Hold | 8 Quarters | 9 Galley | 10 Cargo | 11 Pumps |

**Tempest, frigate, 5 across**

| Deck | 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- |
| Top | 0 Helm | 1 Deck gun | 2 Rigging | 3 Deck gun | 4 Harpoon |
| Gun | 5 Cabin | 6 Armoury | 7 Cannons | 8 Cannons | 9 Sails |
| Living | 10 Quarters | 11 Infirmary | 12 Galley | 13 Ward | 14 Quarters |
| Hold | 15 Brig | 16 Oars | 17 Cargo | 18 Cargo | 19 Pumps |

**Crownfall, galleon, 7 across**

| Deck | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Top | 0 Helm | 1 Rigging | 2 Deck gun | 3 Rigging | 4 Deck gun | 5 Deck gun | 6 Harpoon |
| Gun | 7 Cabin | 8 Sails | 9 Cannons | 10 Armoury | 11 Cannons | 12 Cannons | 13 Ward |
| Living | 14 Quarters | 15 Infirmary | 16 Galley | 17 Quarters | 18 Ward | 19 Quarters | 20 Armoury |
| Hold | 21 Brig | 22 Oars | 23 Cargo | 24 Pumps | 25 Cargo | 26 Oars | 27 Pumps |

## The changing exterior

[look.ts](../src/explore/look.ts) holds a plain `Look`. All three records are keyed by bay id.

| Field | Values | When a key is missing |
| --- | --- | --- |
| `canvas` | `sound`, `torn`, `lost`, `patched` per rigging bay | `sound` |
| `mounts` | `empty`, `deckgun`, `harpoon` per top-deck mount | the fitting on the plan |
| `oars` | fitted or not per Oars bay | not fitted |

`launchLook(ship)` gives a ship as launched. `lookKey(ship, look)` is equal for looks that draw the same baked layer.

### Which station works which mast

Each mast belongs to the nearest rigging bay along the deck. The ropes painted from the bell frames already lead to the same masts. A mast takes every sail set on it, including its gaff and staysails.

| Ship | Rigging bay | Masts from the stern | Mast x |
| --- | --- | --- | --- |
| Kestrel | 1 | 1 (kestrel mainsail, both jibs) | 435 |
| Wayward | 1 | 1 (anchor), 2 | 435, 1350 |
| Tempest | 2 | 1, 2 (storm crest or skull), 3 | 425, 1345, 1800 |
| Crownfall | 1 | 1 | 435 |
| Crownfall | 3 | 2 (crowned skull), 3, 4 | 1335, 2250, 2700 |

Crownfall's split is uneven. Losing bay 3 strips three masts and the crowned sail, while bay 1 keeps the aftermost mast drawing. How much way each station is worth is a rule for #74.

- **Torn.** Real holes through the cloth, so sky and mast show through. Folded edges, a slightly canted yard and slack lines from its ends.
- **Lost.** Bare yards, gaff, boom and stays with rags and frayed rope. The crest is gone. Masts, lookouts, shrouds and pennants stay.
- **Patched.** The sail fills again. Patches sit over the same holes in mismatched cloth with long stitches.

A square sail with a crest has only its two outer rips and patches, so the anchor, crown and skull stay whole. The Kestrel's mainsail keeps all three, set aft and forward of the bird. The plates are in [rips.ts](../src/explore/rips.ts).

### Mounts and the boarding rail

| Ship | Mount bays |
| --- | --- |
| Kestrel | 2 |
| Wayward | 2, 3 |
| Tempest | 1, 3, 4 |
| Crownfall | 2, 4, 5, 6 |

Either weapon can stand on any mount. An empty one shows a bolted iron ring with an open pivot. The lashed posts in the last column mark the boarding rail. With a look they stay at the bow whatever is fitted there. A bow gun stands behind them, with its barrel just above the posts.

### Oars

Tempest has one bank in bay 16. Crownfall has two, in bays 22 and 26. Kestrel and the Wayward have no Oars bay. Each bank has two oars. The loom drops through a slot in the floor and leaves the hull through a port in the wale below. Unfitted banks have shuttered ports, and the room shows bare bench bolts. `drawOars` takes a stroke in turns, with the catch at 0 and the release at .5, or `'still'`.

## Drawing order

Bake the first two into one layer per ship and rebuild it when the key changes. Draw the rest each frame.

1. `drawHull(c, ship, look)`: spars and canvas, hull, ports, rail, stern, bow.
2. `drawBays(c, ship, { look })`: rooms, fixed fittings, posts, beams, floor slots, ladders.
3. `drawTools(c, ship, time, staffed, look)`: wheel, bell, deck guns, harpoons, room tools. With a look this leaves the oars out.
4. `drawFlags(c, ship, time)`: pennants and swell.
5. `drawOars(c, ship, look, stroke)`. A function in place of the stroke sets each bank by bay id.
6. Crew, then shots and lines.

```ts
const key = lookKey(ship, look);
if (key !== baked) { drawHull(layer, ship, look); drawBays(layer, ship, { look }); baked = key; }
```

Leave the look out and the drawing is the one in the existing studies. `horizon.html` and `explore.html` do this.

## Anchors

[anchors.ts](../src/explore/anchors.ts) returns points in ship units with x = 0 at the stern edge of the first bay and y = 0 at the top of the first enclosed deck. For a mirrored ship use `cols × 450 − x`. Values below are local to a bay whose top edge is 0. Add `(row − 1) × 220` for the row.

| Anchor | Local x, y | Source |
| --- | --- | --- |
| Feet | y 193.12, x 72 to 450 | `FEET`, `LADDER_X` in ships.ts |
| Work position | 158 facing the bow, or the room's own spot | `station` in crew.ts |
| Ladder | x 72, eight rungs from 13 every 27 below each upper floor | `RUNGS` in bays.ts |
| Wheel grip | 185.96, 105.12 | `HELM`, `WHEEL_GRIP` in props.ts |
| Rigging belay | 233, 160 | `BELL` in bays.ts |
| Side gun muzzle | 384.82, 109.94 | `GUN` in bays.ts, `MUZZLE` in woodcut.ts |
| Deck gun muzzle | 406.48, 89.65 | `DECK_GUN` in bays.ts |
| Harpoon tip and line | 398.29, 68.44 and 262, 134.12 | `HARPOON` in props.ts |
| Boarding rail and feet | 382, 135 and 382, 193.12 in the last top-deck bay | `POSTS` in bays.ts |
| Oar ports | 274 and 391, 259 | `OAR` in oars.ts |
| Rowers' feet | 158 and 275, 193.12 | `OAR` in oars.ts |
| Oar grips, still | 190.63 and 307.63, 108.55 | `oarPoints` in oars.ts |

`bayAnchors(ship, bay, look, stroke)` follows the fitting on a mount and the oars through a stroke. Rigging bays also list the middle of the largest sail on each mast they work. Muzzles and the harpoon are given at rest, before recoil or elevation.

## Export the plates

Run `npm run dev -- --port 5173`, then in a second terminal:

```sh
node scripts/fleet-looks.mjs
npm test -- src/explore/look.test.ts src/explore/anchors.test.ts
```

The [exporter](../scripts/fleet-looks.mjs) writes 50 PNGs and a manifest to `work/fleet-looks`. Set `CAPTURES` to change the folder and `PLAYWRIGHT_CORE` to use another Playwright entry. Each hull has:

- all four canvas states as the player and as the Black Fin
- every mount empty, with a harpoon and with a gun. The first has the oar ports shut, the others show the catch and the release
- an `anchors` plate with every contact point marked
- for Crownfall, each rigging station lost on its own

Each plate has 20 extra units under the swell, because the oars and their water dip up to 5 below `hullBounds`. The manifest records the origin of each hull, SHA-256 hashes and the anchors as numbers. Two runs in the same browser give the same hashes.

## Open

- A player recognising each ship and its sail state on a physical phone without labels.
- The Black Fin on these hulls is told by black sails, red trim and the skull. The separate ram and raked fins of the earlier three-column ship are not on this plan.
- Second rower poses, and whether hands follow the moving grip, belong to #63 and #77.
