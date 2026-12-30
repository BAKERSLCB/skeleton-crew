# Fleet battle

Run `npm run dev` and open the [fleet battle](http://localhost:5173/skeleton-crew/fleet.html). Turn the phone sideways.

This is the Black Fin fight on the game's real combat engine, with the four hulls and the camera from [the landscape duel](HORIZON.md). Every space on both ships is a real room, and every order goes through the same rules as the voyage. [Fleet battle rules](FLEET-RULES.md) lists what differs.

## Play

1. The fight opens paused in **Sea**, with both ships in view. Tap a ship or a deck to go there. Drag to pan, pinch to zoom. Looking never gives an order.
2. Tap a pirate, then a space. They walk room by room and do what the space needs. **Crew** lists everyone. **Choose several** gives one order to a group.
3. **Post** sends someone back to their post, or makes the space they are in their new one. **All to posts** calls everyone aboard back.
4. **Aim** points every gun at one enemy room. Pick a single gun first to give it a target of its own.
5. **Board** sends the chosen crew over the rail to a room on the Black Fin. **Come home** brings them back.
6. **Power** shares six points between the guns, ward, sails and pumps. Kestrel has guns only.

Red warnings at the top left name the room in danger and count down. Tap one to go there.

The camera only moves when asked. A threat, a shot or a crossing never takes it over. Close menus and dialogs hold the clock. In portrait the fight waits.

## Save

Pausing, or leaving the page, saves this one battle under its own key. The voyage and the earlier playtests keep theirs. Opening the page again returns to it paused. **Choose your ship** and **Restart fight** begin a new one.

## Verify

`npm test` covers where people stand, walk and climb, and that drawing never changes a battle. The browser check plays all four ships. Serve the Ink build first.

```sh
npm run build:ink
npx vite preview --mode ink --outDir work/ink-preview --port 4972
```

```sh
node scripts/fleet-browser.mjs http://127.0.0.1:4972/fleet.html --engines chromium
```

Leave out `--engines` to run WebKit as well. `CAPTURES` names a folder for pictures.

## Not here yet

- The two ships keep one distance. Steering comes with #73.
- Sails, deck mounts and room damage have one look each until #66 and #68 are connected.
- Real phone speed, touch and safe areas have not been measured. See #65.
