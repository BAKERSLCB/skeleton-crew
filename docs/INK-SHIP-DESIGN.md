# Ink ships and working decks

The [battle](BLACK-FIN-VIEWS.md) and [gun drill](INK-SHOT.md) share an editable Canvas cutaway. Use `views.html?deck=1` to try the new stations. The original three-person rules remain at `views.html?deck=0`. Both use the current drawing. The ordinary voyage is separate. See [the six rooms](INK-ROOMS.md) for tool, lighting and damage states.

The Wayward has a tall glazed stern, pale square sails, anchor and a gilded seabird. The Black Fin faces it with a toothed ram, a spiked gallery and three swept sails. The sail edges, rail, gallery and figureheads distinguish the vessels in silhouette. See #66 and #68 for the remaining player recognition checks.

## Deck plans at the opening

Each cell is 450 × 220 drawing units. Numbers in parentheses are location IDs. A vertical column connects through **both** floors. The original paintings showed two ladders. The simulation uses all three routes.

| Ship and deck | Screen left | Centre | Screen right |
| --- | --- | --- | --- |
| Wayward, open | Helm (6) · Kit | Rigging (7) · open | Rail (8) · open, harpoon |
| Wayward, gun | Sails (2) | Ward (1) | Cannons (0) |
| Wayward, hold | Quarters (5) | Cargo (4) | Pumps (3) |
| Black Fin, open | Rail (8) · open, harpoon | Rigging (7) · open | Helm (6) · Wake |
| Black Fin, gun | Cannons (0) | Ward (1) | Sails (2) |
| Black Fin, hold | Pumps (3) | Cargo (4) | Quarters (5) |

Positions start at the upper left of the gun deck and increase right and down. Mirroring maps x to 1350 − x, keeping the same IDs. There are two open doorways per interior deck at x = 450 and 900. The upper walkway is continuous. An active worker stands beside their tool. Two other pirates can stand with them in view. A count marks a larger crowd and the roster keeps every pirate selectable.

| Anchor in ship units | Wayward | Black Fin |
| --- | --- | --- |
| Helm ↔ Sails ↔ Quarters | x = 72 | x = 1278 |
| Rigging ↔ Ward ↔ Cargo | x = 522 | x = 828 |
| Rail ↔ Cannons ↔ Pumps | x = 972 | x = 378 |
| Feet, top / gun / hold | y = −26.88 / 193.12 / 413.12 | same |
| Wheel centre / near grip | (262, −100) / (189, −100) | (1088, −100) / (1161, −100) |
| Rigging, central mast / lookout | (675, −26) / (675, −805) | same |
| Rail tie / harpoon tip | (1328, −82) / (1283, −137) | (22, −82) / (67, −137) |
| Optional deck gun muzzle | (1293, −106) | (57, −106) |
| Optional oar pivots | (615, 431) / (762, 431) | (735, 431) / (588, 431) |
| Live gun muzzle before recoil | (1198.16, 133.72) | (151.84, 133.72) |

The drill places Rook’s rig at (908, 25) at scale 0.36. His boots set the standing line. The battle draws the loading performance when Rook is free at the Wayward’s gun. Moving, fighting or repairing takes him out of the drill pose. Charge and the shot event drive the gun. [Projection](../src/views/ink.ts) maps fixtures and hazards to the painted bay including the three-pixel touch gutter. Only interior rooms have fire, water, breach and capture overlays. Sea can scale axes independently to preserve a 44px touch area.

## Playable and proposed equipment

The helm is fixed. The wheel only turns with a worker present in the expanded battle. Sail cloth shows damage to the Sails room, patching during repair and remnants at zero health. The separate sailing model and helm manoeuvres remain in #73 and #74. The crow’s nest is a landmark. The exposed Rail has a replaceable fitting and a clear boarding rope tie. The harpoon is shown at rest. Boarding currently runs through Cargo until #76. The alternate cannon and oars are export studies. Swap out the harpoon before fitting the deck cannon, and replace the middle stores before fitting rowing benches. Check all three stroke positions against the ladder and doorways. Slot counts, lookout effects and crew requirements remain open.

## Sources and exports

These paths extend the original project artwork in [broadside](../src/decks/broadside.ts), [weather deck](../src/decks/weather-deck.ts), [props](../src/decks/props.ts), [gun deck](../src/decks/gun-deck.ts) and [hold](../src/decks/hold.ts). They introduce no third-party art, tracing or external runtime licence. Separate concept paintings are excluded. The game renders these sources directly and caches static layers. Sail damage invalidates the cache only on a change of appearance.

Run `npm ci` and `npm run dev -- --port 5173`. With Chromium available to Playwright, use a second terminal. Set `PLAYWRIGHT_CORE` to the local playwright-core entry if necessary.

```sh
node scripts/export-ink-ships.mjs
npm test -- src/views/anchors.test.ts src/decks/interior-state.test.ts
node scripts/deck-browser.mjs http://127.0.0.1:5173/skeleton-crew/views.html
```

The [exporter](../scripts/export-ink-ships.mjs) writes 1820 × 1520 PNGs and a SHA-256 manifest under `work/ink-ships`. The cutaway origin is (235, 937) in the export. Composite one sails state, hull, rooms, access, then equipment in that order. Props, light and foreground occlusion remain individually editable in source. The empty cutaway, occupied battle and monochrome silhouette are comparison plates. Inspect the identification and staged malfunction examples in the [room guide](INK-ROOMS.md) at 667 × 320 and 844 × 390. On a physical phone, try to identify each ship and room before revealing the labels, then send a pirate from the hold to the helm.
