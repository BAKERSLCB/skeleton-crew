# Fleet battle

Run `npm run dev` and open the [fleet battle](http://localhost:5173/skeleton-crew/fleet.html). Turn the phone sideways.

This is the Black Fin fight on the game's real combat engine, with the four hulls and the camera from [the landscape duel](HORIZON.md). Every space on both ships is a real room, and every order goes through the same rules as the voyage. [Fleet battle rules](FLEET-RULES.md) lists what differs.

## Play

1. The fight opens paused in **Sea**, with both ships in view. Tap a ship or a deck to go there. Drag to pan, pinch to zoom. Looking never gives an order.
2. Tap a pirate, then a space. They walk room by room and do what the space needs. **Crew** lists everyone. **Choose several** gives one order to a group. If only some can go, the notice names the others and why. An order that would leave the helm empty or strand the ship asks for a second tap.
3. **Post** sends someone back to their post, or makes the space they are in their new one. **All to posts** calls everyone aboard back.
4. **Aim** points every gun at one enemy room. Pick a single gun first to give it a target of its own. **Her sails** picks the soundest station that works her canvas, and the next one if you tap it again. From **Sea** you can also tap **Aim**, go back to Sea and tap the canvas itself.
5. **Board** sends the chosen crew over the rail to a room on the Black Fin. **Come home** brings them back.
6. **Helm** sets the range: close in, hold, evade or pull away. It needs somebody at the wheel. **Sea** shows the distance and whether it is opening. Boarders cross only at close range. **Cut line** frees the ship from a hook. Pull far enough away and the fight ends in an escape.
7. **Power** shares six points between the guns, ward, sails and pumps. Kestrel has guns only.

Red warnings at the top left name the room in danger and count down. Tap one to go there.

The camera only moves when asked, or to follow somebody you told it to. A threat, a shot or a crossing never takes it over. Close menus and dialogs hold the clock. In portrait the fight waits.

## Read the Black Fin

She follows one plan at a time. In Sea, the card at the top right says what it is and how it is going. Tap the card for ways to answer it. Reading it never changes the battle.

| Card | What you see | Ways to stop it |
| --- | --- | --- |
| **Closing to board**, then **Ready to board**, then **Boarding you** | Chevrons at her bow point at you, the gap falls and a party gathers at her rail | Shoot her sails. Hold range with as much power in your sails as she has. Break her rail. Or put two pirates at your rail for each raider. |
| **Standing off to fire** | She stays between 80 and 180 m with every gun manned | Evade or brace. Shoot a gun or her helm. Or put power in your sails and close in, which she does not want. |
| **Running away** | Chevrons point away, once her hull is below 30% | Shoot her sails, close in, or hook on. |

The card has a gold edge while the plan is on course, a red one when the blow is coming, and turns green when something holds it up: **Her sails are down**, **Nobody steering**, **You are holding her off**, **No guns manned**. The red warnings on the left do not depend on it. A hook and a broadside at the same time each keep their own.

Someone working your rigging is your lookout. With one up there, the card's advice also names her stations that stand empty. That is all a lookout adds.

**Change ship** also chooses which hull she sails and how she opens, so a fight can be repeated. **Restart fight** gives the same one again. The address takes `?rival=brigantine` or `frigate`, and `?plan=guns` or `board`.

## Read a room

Fire, water, holes, broken machinery and captured colours are drawn in the room itself. Repeated rooms carry a number. [Fleet rooms](FLEET-ROOMS.md) lists every state. Only a room with a healing cross can heal.

## What the ships show

Chevrons on the water at a bow show which way a ship is being sailed, and one to three of them how hard. There are none while she holds range, evades or drifts. Torn and lost canvas follows the health of the rigging that works it. A struck pirate shows a star for a moment. When a battle ends the beaten ship goes down behind the waves; with reduced motion she is gone at once.

## Save

Pausing, or leaving the page, saves this one battle under its own key. The voyage and the earlier playtests keep theirs. Opening the page again returns to it paused. An address with `?ship=frigate` starts there, but asks first if a battle is in progress. If the battle is open in two tabs, the one that played on last is kept and the other says it no longer saves. Only looking changes nothing. **Choose your ship** and **Restart fight** begin a new one.

## Verify

`npm test` covers where people stand, walk and climb, and that drawing never changes a battle. The browser check plays all four ships, then both of the Black Fin's plans on four phone sizes. Serve the Ink build first.

```sh
npm run build:ink
npx vite preview --mode ink --outDir work/ink-preview --port 4972
```

```sh
node scripts/fleet-browser.mjs http://127.0.0.1:4972/fleet.html --engines chromium
```

Leave out `--engines` to run WebKit as well. `CAPTURES` names a folder for pictures.

## Not here yet

- Canvas with its own damage, chain shot and fitting out the deck come with #74 and #75. Aiming at her sails now means aiming at the rooms that work them.
- Real phone speed, touch and safe areas have not been measured. See #65.
