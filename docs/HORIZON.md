# The Black Fin on one sea

Run `npm run dev` and open the [landscape duel](http://localhost:5173/skeleton-crew/horizon.html). Turn the phone sideways. In portrait the fight waits behind a rotation prompt, including while a menu is open.

## Choose a ship

The top-left ship button switches between four fights. Each keeps its own crew positions, damage and pause state until the page reloads. Only the current fight advances. The game opens aboard Tempest.

| Ship | Decks including the top | Spaces across | Crew |
| --- | ---: | ---: | ---: |
| [Kestrel · Sloop](http://localhost:5173/skeleton-crew/horizon.html?ship=sloop) | 2 | 3 | 4 |
| [Wayward · Brigantine](http://localhost:5173/skeleton-crew/horizon.html?ship=brigantine) | 3 | 4 | 6 |
| [Tempest · Frigate](http://localhost:5173/skeleton-crew/horizon.html?ship=frigate) | 4 | 5 | 10 |
| [Crownfall · Galleon](http://localhost:5173/skeleton-crew/horizon.html?ship=galleon) | 4 | 7 | 14 |

## Try a crossing

1. Tap the **Black Fin** at the right. Drag to look around. A quick swipe right at deck zoom returns to your ship. Pinch closer for fine control. The ship names, **Sea** and deck shortcuts work throughout.
2. Choose **Crew**, select Kit and tap the lowest deck. Send Kit to a room and tap the portrait to follow. Close the selection with **×**. **Helm** needs a pirate at the wheel before you can close or pull away. Send Kit back or give someone else the job.
3. Both sides wait for your first attack. **Aim** opens the enemy cutaway. Tap a room, then **Fire**. Hitting guns delays the next enemy shot. Cargo and Armoury take extra damage. More staffed guns shorten your reload.
4. Try **Hook** from the opening range. A pirate at Harpoon reels the ships together. Tap **Board** once alongside. The camera frames the crossing. **Sea** restores the wide view. Raiders continue to deal damage after landing.
5. Try **Helm → Pull away** to cut the line and escape. Pulling away mid-crossing cancels the raid. Pause to queue a shot or crew order and resume to see it play out. The book menu can restart the current fight.

This is a stand-alone comparison of hull sizes and controls. The Black Fin uses a brigantine or frigate with dark sails. Fighting uses a short duel with equal starting hull health and a scripted boarding party. The voyage, earlier playtests and their saves stay separate.

[Fleet rooms](FLEET-ROOMS.md) covers the damage, hazards and room numbers drawn for these four hulls. This page does not use them yet.

## Verify

Run `npm test` and `npm run build`. Serve the Ink output with `python3 -m http.server 4972 --bind 127.0.0.1 --directory work/ink-preview`. With Playwright, Chromium and WebKit installed, use a second terminal for the phone checks.

```sh
node scripts/horizon-browser.mjs http://127.0.0.1:4972/horizon.html
```

Set `PLAYWRIGHT_CORE` to an external Playwright entry module if needed. Set `BROWSERS=chromium` or `BROWSERS=webkit` to use one engine. Set `CAPTURES` to a screenshot directory for comparison. The script covers rotation, controls, all four hulls, crew orders, manual pause, return fire, aiming, swiping and boarding. Check real phone performance, safe areas and pinch gestures on device.
