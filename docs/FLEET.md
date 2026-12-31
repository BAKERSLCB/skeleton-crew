# Fleet battle

Open the [fleet dev preview on GitHub Pages](https://bakerslcb.github.io/skeleton-crew/fleet.html), or run `npm run dev` and open the [local fleet battle](http://localhost:5173/skeleton-crew/fleet.html). Turn the phone sideways. The original voyage is published separately; fleet saves stay separate.

This is the Black Fin fight on the game's real combat engine, with the four hulls and the camera from [the landscape duel](HORIZON.md). Every space on both ships is a real room, and every order goes through the same rules as the voyage. [Fleet battle rules](FLEET-RULES.md) lists what differs.

## Choose a game

Choose a ship and one of three games. Each keeps its own save. Tap a highlighted ship to continue. Choosing another ship asks before it ends the current game in that slot.

- **Voyage** links six fights with a harbour before each. Start with four hands.
- **Single fight** gives you a full crew for one battle.
- **Cargo raid** starts [The Heist](CARGO-RAID.md). Tap **Pick crew**, check who will leave their posts, then **Board with 2**. Tap the marked hold and press play. Once a pirate has the chest, tap **Come home** in Sea. The carrier must make it back alive while both ships float. The other ship can still be fighting when you win.

In harbour the ship lies on the left with her damage, fittings and crew as they are. On the right is what this place offers. Tap a person or a fitting to see what they cost, what they rule out and what they are good at. Timber and room repairs are paid for with one tap. **Fittings** moves guns, harpoons and benches about for nothing. The bottom left names the next Black Fin and what is not ready for her; tap it to read all of it. **Set sail** starts the next fight. [Fleet cruise](FLEET-CRUISE.md) has the rules.

## Play

1. The fight opens paused in **Sea**, with both ships in view. Tap a ship or a deck to go there. Drag to pan, pinch to zoom. Looking never gives an order.
2. Tap a pirate on deck. A mint ring and name mark your pick. Tap another pirate to switch. If your thumb covers two people, pick a portrait. To move, tap the **room name with an arrow** or clear floor. The name works even in a crowd. Follow the line to the destination. Clearing the selection leaves that order in place.
3. **Post** sends someone back to their post, or makes the space they are in their new one. **All to posts** calls everyone aboard back.
4. **Aim** brings the whole Black Fin into reach. Tap a room for all guns, or pick a gun first to change just its target. Look for the gold sight. Open Aim again to check each gun’s target. A miss leaves Aim open. **Cancel** keeps the old orders. **Her sails** picks the canvas that pulls her hardest. You can also return to **Sea** in Aim and tap the canvas itself.
5. **Harpoon** needs a pirate to load it. Fired, it holds the ships together and winds them closer until it is cut, let go or worn through. **Round shot** breaks hull and rooms. **Chain shot** tears sails and does a little over half the damage to the hull. It is for a ship that would run: tear her sails, then go back to round shot to sink her. A single fight carries both; a voyage starts with round shot.
6. **Board** shows the Black Fin. Tap a room and look for the mint flag. **Queued** means the order is in. The party crosses at 60 m or closer once the hook is ready. Watch the gap, crossing and landing above the ships. In **Sea**, **Pick** selects the party again. **Cancel** leaves everyone where they are before choosing a target. **Call off** stops a party before it crosses. **Come home** brings them back after landing.
7. **Helm** sets the range: close in, hold, evade or pull away. It needs somebody at the wheel. **Sea** shows the distance and whether it is opening. Boarders cross only at close range. The cut button says whose line it would cut. **Cut theirs** frees the ship from an enemy hook at once, and from a harpoon after four seconds at the wheel. Our own boarders stay on their line. **Cut ours** appears only when nothing of the enemy’s holds us, and asks for a second tap before it calls our boarding off. Two pirates at the oars keep a ship moving without sails, and get tired. Pull far enough away and the fight ends in an escape.
8. **Power** shares six points between the guns, ward, sails and pumps. Kestrel has guns only.

**Crew** finds anyone on either ship. **Choose several** lets you send a group by tapping anywhere in a room. If only some can go, the notice says who stayed and why. An order that would leave the helm empty or strand the ship asks for a second tap.

Red warnings name the room in danger and count down. Tap one to go there. On short screens they can sit beside the ship names to keep the top deck clear. A separate warning says who is about to stop work or what people want from the captain. Tap it to look after that person or answer a demand.

The camera only moves when asked, or to follow somebody you told it to. A threat, a shot or a crossing never takes it over. Close menus and dialogs hold the clock. In portrait the fight waits.

## Read the Black Fin

She follows one plan at a time. In Sea, the card at the top right says what it is and how it is going. Tap the card for ways to answer it. Reading it never changes the battle.

| Card | What you see | Ways to stop it |
| --- | --- | --- |
| **Closing to board**, perhaps **Winding you in**, then **Ready to board**, then **Boarding you** | Chevrons at her bow point at you, the gap falls and a party gathers at her rail. It fires the harpoon there on the way | Hold range with as much power in your sails as she has, and cut her harpoon from the helm. Break her rail. Or put two pirates at your rail for each raider. Shooting her sails slows her, but seldom in time for her first hook. |
| **Standing off to fire** | She stays between 80 and 180 m with every gun manned | Evade or brace. Shoot a gun or her helm. Or put power in your sails and close in, which she does not want. Your harpoon holds her: she does not cut it while she fights. |
| **Running away** | Chevrons point away, once her hull is below 30% | Shoot her sails, best with chain shot, close in, or harpoon her. She will be cutting the line. |

The card has a gold edge while the plan is on course, a red one when the blow is coming, and turns green when something holds it up: **Her sails are down**, **Nobody steering**, **You hold her off**, **No hands to send**, **Fighting your crew**, **No guns manned**. The red warnings on the left do not depend on it. A hook and a broadside at the same time each keep their own. A harpoon that holds you comes third, under them: tap it to go to the wheel and cut.

Someone working your rigging is your lookout. With one up there, the card's advice also names her stations that stand empty. That is all a lookout adds.

In a voyage she plans in the same way, and the seed decides her hull and crew. For a single fight the ship menu also chooses which hull she sails and how she opens, so a fight can be repeated. **Restart fight** gives the same one again. The address takes `?rival=brigantine` or `frigate`, and `?plan=guns` or `board`.

## Read a room

On your ship, the name beside a station tells you who is working it. An arrow before a name means somebody is coming. **Busy** means the pirate there has other work. **Empty** means nobody is there. Tap a pirate to see their health and duty.

Fire, water, holes, broken machinery and captured colours are drawn in the room itself. Repeated rooms carry a number. [Fleet rooms](FLEET-ROOMS.md) lists every state. Only a room with a healing cross can heal.

## What the ships show

Chevrons on the water at a bow show which way a ship is being sailed, and one to three of them how hard. There are none while she holds range, evades or drifts.

Torn and lost canvas follows the health of the rigging that works it. Oars move only while somebody rows and the helm has a use for them. A harpoon’s iron lies on its mount only while it is loaded. A struck pirate shows a star for a moment. When a battle ends the beaten ship goes down behind the waves; with reduced motion she is gone at once.

## Save

Pausing, opening the ship menu or leaving the page saves the battle. The single fight, cargo raid and voyage battle have a key each. The voyage itself is kept after every choice in harbour. A finished fight is counted at once, so closing the page on the result loses nothing. The voyage and the earlier playtests keep theirs. Opening the page again returns to it paused. An address with `?ship=frigate` opens a single fight. Use `?mission=raid` for the raid or `?mission=raid&ship=brigantine` for a raid on Wayward. Each link respects the corresponding save. If the battle is open in two tabs, the one that played on last is kept and the other says it no longer saves. A voyage that has moved on in another tab is opened again as it is there, with a line that says so. Only looking changes nothing.

**Restart fight** asks, then goes back to the opening. In a voyage that is the opening of this leg: the crew, gold and damage she sailed with stay, and so does the single fight.

## Verify

`npm test` covers where people stand, walk and climb, and that drawing never changes a battle. The browser check plays all four ships and both of the Black Fin's plans. It also switches pirates, splits fire and brings a boarder home under fire using the deck controls. See the [playtest notes](FLEET-PLAYTEST.md) for the decisions and replays. Serve the Ink build first.

```sh
npm run build:ink
npx vite preview --mode ink --outDir work/ink-preview --port 4972
```

```sh
node scripts/fleet-browser.mjs http://127.0.0.1:4972/fleet.html --engines chromium
```

The fleet check includes a raid on a 480×300 screen. Use `--raid` to isolate that test and repeat the trip with 14 crew on a 568×320 galleon. [Raid measurements and commands](CARGO-RAID.md#repeat-the-checks) include a comparison with an all-hands defence.

To check how much a thumb can miss by, add `--edges`. This runs a separate paused fight at each of 844×390 and 480×300. It taps away from the centre of Rook and Vesper, then aims and boards at opposite corners of every frigate room. It checks both the saved orders and the marks left after the notice fades.

```sh
node scripts/cruise-browser.mjs http://127.0.0.1:4972/fleet.html --engines chromium
```

The second sails a voyage to a win and another to a loss. Before that it tries what a hurried thumb, a keyboard or a second tab can do to a save. `ONLY` runs the ones with that text in their name. Leave out `--engines` to run WebKit as well. `CAPTURES` names a folder for pictures.

## Not here yet

- Costs and strengths are not balanced yet (#81).
- Real phone speed, touch and safe areas have not been measured. See #65.
