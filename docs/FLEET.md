# Fleet battle

Run `npm run dev` and open the [fleet battle](http://localhost:5173/skeleton-crew/fleet.html). Turn the phone sideways.

This is the Black Fin fight on the game's real combat engine, with the four hulls and the camera from [the landscape duel](HORIZON.md). Every space on both ships is a real room, and every order goes through the same rules as the voyage. [Fleet battle rules](FLEET-RULES.md) lists what differs.

## Voyage or single fight

The first visit asks for a ship and one of two games. **Voyage** is six fights on one ship, starting with four hands, with a harbour before each. **Single fight** is one battle with a full crew. Each keeps its own save, and the ship menu goes back to either. The highlighted ship is the one still sailing: a tap on her carries on. Any other ship, or **New voyage** and **New fight**, asks before it ends what is going. Leaving before choosing anything saves nothing, so the menu opens again next time.

In harbour the ship lies on the left with her damage, fittings and crew as they are. On the right is what this place offers. Tap a person or a fitting to see what they cost, what they rule out and what they are good at. Timber and room repairs are paid for with one tap. **Fittings** moves guns, harpoons and benches about for nothing. The bottom left names the next Black Fin and what is not ready for her; tap it to read all of it. **Set sail** starts the next fight. [Fleet cruise](FLEET-CRUISE.md) has the rules.

## Play

1. The fight opens paused in **Sea**, with both ships in view. Tap a ship or a deck to go there. Drag to pan, pinch to zoom. Looking never gives an order.
2. Tap a pirate, then a space. They walk room by room and do what the space needs. **Crew** lists everyone. **Choose several** gives one order to a group. If only some can go, the notice names the others and why. An order that would leave the helm empty or strand the ship asks for a second tap.
3. **Post** sends someone back to their post, or makes the space they are in their new one. **All to posts** calls everyone aboard back.
4. **Aim** points every gun at one enemy room. Pick a single gun first to give it a target of its own. The harpoon and the kind of shot are in the same row.
5. **Harpoon** needs a pirate to load it. Fired, it holds the ships together and winds them closer until it is cut, let go or worn through. **Round shot** breaks hull and rooms. **Chain shot** tears sails and does half the damage to the hull. A single fight carries both; a voyage starts with round shot.
6. **Board** sends the chosen crew over the rail to a room on the Black Fin. **Come home** brings them back.
7. **Helm** sets the range: close in, hold, evade or pull away. It needs somebody at the wheel. **Sea** shows the distance and whether it is opening. Boarders cross only at close range. The cut button says whose line it would cut. **Cut theirs** frees the ship from an enemy hook at once, and from a harpoon after four seconds at the wheel. Our own boarders stay on their line. **Cut ours** appears only when nothing of the enemy’s holds us, and asks for a second tap before it calls our boarding off. Two pirates at the oars keep a ship moving without sails, and get tired. Pull far enough away and the fight ends in an escape.
8. **Power** shares six points between the guns, ward, sails and pumps. Kestrel has guns only.

Red warnings at the top left name the room in danger and count down. Tap one to go there. A line under them says who is about to stop work or what people want from the captain, whichever ship is on screen. Tap it to look after that person, or to read what they want and answer.

The camera only moves when asked, or to follow somebody you told it to. A threat, a shot or a crossing never takes it over. Close menus and dialogs hold the clock. In portrait the fight waits.

## Read a room

Fire, water, holes, broken machinery and captured colours are drawn in the room itself. Repeated rooms carry a number. [Fleet rooms](FLEET-ROOMS.md) lists every state. Only a room with a healing cross can heal.

## What the ships show

Torn and lost canvas follows the health of the rigging that works it. Oars move only while somebody rows and the helm has a use for them. A harpoon’s iron lies on its mount only while it is loaded. A struck pirate shows a star for a moment. When a battle ends the beaten ship goes down behind the waves; with reduced motion she is gone at once.

## Save

Pausing, opening the ship menu or leaving the page saves the battle. A single fight and the fight of a voyage have a key each, and the voyage itself is kept after every choice in harbour. A finished fight is counted at once, so closing the page on the result loses nothing. The voyage and the earlier playtests keep theirs. Opening the page again returns to it paused. An address with `?ship=frigate` starts there, but asks first if a battle is in progress. If the battle is open in two tabs, the one that played on last is kept and the other says it no longer saves. A voyage that has moved on in another tab is opened again as it is there, with a line that says so. Only looking changes nothing.

**Restart fight** asks, then goes back to the opening. In a voyage that is the opening of this leg: the crew, gold and damage she sailed with stay, and so does the single fight.

## Verify

`npm test` covers where people stand, walk and climb, and that drawing never changes a battle. The browser check plays all four ships. Serve the Ink build first.

```sh
npm run build:ink
npx vite preview --mode ink --outDir work/ink-preview --port 4972
```

```sh
node scripts/fleet-browser.mjs http://127.0.0.1:4972/fleet.html --engines chromium
```

```sh
node scripts/cruise-browser.mjs http://127.0.0.1:4972/fleet.html --engines chromium
```

The second sails a voyage to a win and another to a loss. Before that it tries what a hurried thumb, a keyboard or a second tab can do to a save. `ONLY` runs the ones with that text in their name. Leave out `--engines` to run WebKit as well. `CAPTURES` names a folder for pictures.

## Not here yet

- A smarter Black Fin (#80). Costs and strengths are not balanced yet (#81).
- Real phone speed, touch and safe areas have not been measured. See #65.
