# Explore the Ink fleet

Use this phone playtest to compare ship sizes. Try finding the helm in the full cutaway, then follow a pirate from there to the lowest deck. The same controls work in portrait and landscape.

Run `npm run dev` and open [the explorer](http://localhost:5173/skeleton-crew/explore.html). Pick a ship at the top or open one directly.

| Ship | Decks including the open deck | Crew | Lowest deck |
| --- | --- | --- | --- |
| [Kestrel · Sloop](http://localhost:5173/skeleton-crew/explore.html?ship=sloop) | 2 | 4 | Below |
| [Wayward · Brigantine](http://localhost:5173/skeleton-crew/explore.html?ship=brigantine) | 3 | 6 | Hold |
| [Tempest · Frigate](http://localhost:5173/skeleton-crew/explore.html?ship=frigate) | 4 | 10 | Hold |

## Try the same order on each ship

1. Tap a room to move closer. Drag to look around or pinch to zoom. The deck buttons jump vertically and **Ship** brings the whole vessel back into view.
2. Open **Crew** and choose **Kit** at the helm. You can also tap a pirate when close.
3. Jump to the lowest deck. Tap the leftmost room, **Quarters** on Kestrel and Wayward or **Brig** on Tempest. If you zoomed back out, the first tap moves the camera and a second tap gives the order.
4. Tap Kit’s name to follow the journey down the ladders. Try pausing, sending Kit back to **Helm** on the top deck and resuming.

Only the current ship moves. Switching ships keeps each crew’s orders in memory until reload. This study runs separately from the voyage and Ink battle. It has no combat, upgrades or saved progress.

## Browser checks

Run `npm test` and `npm run build`. Serve `work/ink-preview/` as a static directory, for example with `python3 -m http.server 4962 --bind 127.0.0.1 --directory work/ink-preview`, then run the following in another terminal.

```sh
node scripts/explore-browser.mjs http://127.0.0.1:4962/explore.html
```

The script uses Playwright with WebKit and Chromium installed. Set `PLAYWRIGHT_CORE` to the path of an external Playwright entry module if needed. Set `CAPTURES` to a directory to save comparison screenshots. Browser checks cover the ship links, resizing, deck controls, touch gestures and crew routes. Check readability and performance on a physical phone as well.
