# Ink room interiors

The six enclosed rooms on the [Wayward and Black Fin](INK-SHIP-DESIGN.md) share the same working parts. Both ships use original Canvas paths and the Ink palette. The battle reads each ship’s own combat state. The cannon drill shows a sound ship and uses its existing shot timeline.

## What to look for

| Room | Fixed details | What changes in battle |
| --- | --- | --- |
| Cannons · 0 | Skull-marked powder keg, fuse, rack of round shot, spare sponge and breeching tackle | Rook’s rammer and loading pose follow his eligibility and cannon charge. The shot cue starts recoil, cable movement, flash and smoke. The decorative shot pile has no ammunition count. |
| Ward · 1 | Brass astrolabe, serpent fittings, books and suspended charms | The lit area of the crystal and pool below it follow remaining Ward. Sparks rise when recharge is available. An absorbed hit outlines a shield. A break scatters bright fragments and leaves two dark shards until charge returns. |
| Sails · 2 | Mast step, stitched spare canvas, pins, cleat, rope hank and windlass drum | The winch and lines respond to effective Sails output. When it stops, the tackle hangs slack. The spare cloth shows a tear when the room takes damage and a patch while a free crew member repairs it. The working deck uses the same repair check for the sails aloft. |
| Pumps · 3 | Copper collars, outlet manifold and red hand valve | The walking beam drives two pistons. Power, damage, flood and capture affect the stroke and pressure needle. At zero output the beam rests level and the dial goes dark. The glass between the cylinders measures local water. The room flood overlay shows the same water level. |
| Cargo · 4 | Ropes, netted sacks, braced crates, cask, open chest and necklace | The top crate tilts as health falls. At 15% damage the lashing parts, a plank splits and coins spill. Repairs reverse the scene. Coins are scenery and never change the player’s balance. |
| Quarters · 5 | Paired slings, patched blankets, pillows, boots, bedroll, letter and hanging laundry | The Wayward’s medicine locker has a cream cross. A lit chevron appears during actual healing. Fire, deep water or capture shutter it. The Black Fin has a skull chest and no healing marker. |

Lanterns have a fixed metal cage and a steady warm pool of light. Flames rise from the floor in the combat hazard layer. A room’s ordinary glow never triggers an alert.

## Editable layers

1. [The hull painter](../src/decks/broadside.ts) caches the walls, lanterns, fixed equipment, door frames, deck edges and ladders. The [gun deck](../src/decks/gun-deck.ts) and [hold](../src/decks/hold.ts) paint each tool group separately. [Shared props](../src/decks/props.ts) supply rope, pins, stores, portholes and lamps.
2. [Interior state](../src/decks/interior-state.ts) reads system output, room condition, repair eligibility, sick bay rules and recent Ward cues. Drawing consumes no combat time or randomness. A cue remains visible for 0.55 combat seconds. Crew and machinery share the combat clock. Reduced motion holds the moving fittings in a fixed pose while charge, faults and recovery remain visible.
3. `crewAndSea` adds rigging, focus light, the gun, the medicine locker, the loose crate and the pump linkage over the cached interior. [The battle renderer](../src/render.ts) then draws hazards, crew, routes, labels and warnings. Keep any new foreground lip below the boots and away from door thresholds.

## Crew and effects anchors

Use `fittings` and `winchCrank(t, tension)` from [interior-state.ts](../src/decks/interior-state.ts). Points below use the top left of a 450 × 220 bay as origin. For room `i`, the Wayward’s ship position is `(450 × (2 − i % 3) + x, 220 × floor(i / 3) + y)`. The Black Fin reflects that ship x about 675. For screen coordinates use the actual room box, reflect local x to `450 − x` on the Black Fin, and scale x by `(box.w + 3) / 450` and y by `(box.h + 3) / 220`. The two scale factors can differ at sea.

| Contact or origin | Local point |
| --- | --- |
| Powder shelf, gun carriage rig, muzzle before recoil | (137, 144), (8, 25) at scale 0.36, (298.16, 133.72) |
| Ward hit and collapse | (187, 101) |
| Sails running lines, winch hub and resting crank grip | (130, 8) and (301, 8), (318, 136), (342, 108) |
| Pump beam pivot, valve hub and near grip | (187, 79), (369, 120), (343, 120) |
| Cargo chest and top crate foot | (303, 137), (177, 101) before damage |
| Wayward locker or Black Fin sea chest | (347, 116) |

Leave the ladder at x = 72 and the passage between x = 40 and 102 clear in both rows. The doorways occupy the outer 39 units at adjoining edges. The walk line is y = 193.12. The Cargo boarding route crosses the full foreground. For optional rowing, swap out the stores and loose crate behind it. The reserved equipment rectangle runs from (112, 62) to (394, 174). The [separate rowing study](../src/decks/weather-deck.ts) places rowlocks below that rectangle at ship points (615, 431) and (762, 431). The live scene keeps Cargo installed.

## Review at phone scale

Run the unit checks, then start the local Vite server. Run the browser script in a second terminal with Playwright available, or set `PLAYWRIGHT_CORE` to a local `playwright-core/index.mjs`.

```sh
npm test -- src/decks/interior-state.test.ts src/views/anchors.test.ts
npm run dev -- --port 4953
CAPTURES=work/rooms/proof node scripts/ink-rooms-browser.mjs
```

The [browser check](../scripts/ink-rooms-browser.mjs) uses Chromium and WebKit at 667 × 320 and 844 × 390 with the actual controls. It checks room targets and visible art at ship and bench scale, then compares pump pixels with power on, off, paused and under reduced motion. Local test bindings exist only in the intercepted Vite response. The damage images are staged examples of a collapsed Ward, torn sail, flooded idle pumps, shifted cargo and burning Quarters. The separate crowd example uses the 24-hand test roster.

For the player review, start with the `identify` images and ask the player to point to each station. Then show `damage` and ask which equipment has failed and what they would do first. Compare their answers with `fit` and `room-0` through `room-5`. Browser checks cannot establish unaided recognition or physical-phone legibility.
