# Skeleton Crew

A fantasy pirate, FTL-style real-time-with-pause roguelite for **landscape iPhone Safari**. Captain the Wayward across the Hollow Sea: three pirates, six rooms, four powered systems, and a final duel with a ghost ship. Static Vite + TypeScript + HTML canvas; no backend, engine, external assets, or account required.

**Live URL:** [https://bakerslcb.github.io/skeleton-crew/](https://bakerslcb.github.io/skeleton-crew/) — the main-branch Pages workflow publishes here after merge and Pages setup below.

[Where things stand](docs/HANDOVER.md) · [Release roadmap](docs/roadmap.md), written before the latest round · [Open epics](https://github.com/BAKERSLCB/skeleton-crew/issues?q=is%3Aissue%20is%3Aopen%20label%3Aepic)

## Play

1. Open the game in a desktop browser, or hold your phone sideways. Start a **New voyage** or **Continue** a saved one. Choose a reachable stop on the chart and press **Sail**.
2. Battles start paused. Tap a pirate in the roster, then a friendly room to order movement. Orders execute after **Resume**. Pirates walk room by room: the dashed line shows the way and the time they arrive, fires and boarders on the way hurt them, and a new order carries on from the room they have reached. Of equally short routes they take the one with the least fire and deep water. When someone is off their post, **All hands** appears beside Crew orders: one tap pauses and sends every free pirate back, and names anyone who stays (fighting a boarder, boarding, aboard the enemy or down). To change a pirate's post for the voyage, send them to a room, then choose **Crew orders → Make this their post**. Crew automatically extinguish fires, seal breaches, then repair room systems. They cannot restore hull in combat. **Quarters is your sick bay**: a hurt pirate standing there heals 3 health a second, shown by a cross on them, **HEALING** under the room and **✚ Healing** on their card. Fighting, any fire, deep water or capture stops it. Select a badly hurt pirate and the command line suggests it; nobody goes unless you send them, and their post stays empty meanwhile. The enemy’s Quarters heal nobody.
3. Tap **Cannons** on the bottom rail, then an enemy room to target it. Cannons automatically repeat fire when charged; the gold outline marks the target. Tapping an enemy room without choosing Cannons lets you inspect it. Where you aim matters: enemy pirates leave their posts to put out fires, seal breaches and repair broken systems, then go back. The symbol beside each one shows their job (crossed swords, flame, waves, hammer, an eye when at their post, Z when badly hurt), and choosing a room to board names any post left unguarded. Keep hitting a room far from the one you want to raid. They drop everything when you board.
4. Use **− / +** to distribute six power across Cannons, Ward-witch, Sails and Bilge pumps. Free power from one system before adding it elsewhere. Each system supports 0–3 power. The rail shows power pips, what each system is really doing (reload time, ward per second, dodge chance, water drained) and the main thing holding it back: **CAPTURED**, **NO POWER**, **DAMAGED**, **FLOODED**, or its specialist missing (**NO GUNNER**, **NO WITCH**) or down. Tap a system for the full list and a fix. The command strip shows cannon charge.
5. Click or tap the battlefield to pause, give orders, then press **Resume**. Desktop also supports Space when a button does not have focus. Switching tabs or turning a phone upright pauses combat. On desktop, resizing the window keeps your voyage running.
6. Watch the gauge over the enemy Cannons. For the last four seconds of the reload the target room is bracketed and labelled **AIMED**. A pirate standing there and not fighting **braces** it (**BRACED**), halving the fire and breach chance. Adding Sails power before the shot lands also raises your chance to dodge. Capturing the enemy Cannons puts the shot on hold. Every other broadside of the **Black Fin** is **fire shot**: a flame on her gauge while she loads it, then **FIRE** on an empty room, eight seconds ahead. Your ward does not stop it. Send a pirate there and they smother it (**GUARDED**); leave the room empty and it burns. The first one pauses the battle once and suggests whom to send.
7. Sink the enemy before your hull reaches zero. Battles pay gold; encounters offer repairs or morale. Defeat the Pale Sovereign to break the curse. Read your ship’s log, then sail again.

**The crew:** Rook / Gunner reloads faster when stationed at Cannons. Nell / Mender extinguishes, seals, and repairs faster. Vesper / Witch-touched strengthens ward recharge when stationed at Ward-witch. Their roster shows morale (MRL), health (HP), and destination. Morale below 35 slows movement and work; fire can incapacitate crew. Crew recover health after a win.

**A second crew:** these three are the Old Watch, and they always sail first. Break the curse once and the **Red Watch** will sail too: Grist / Gunner, Hazel / Mender and Juno / Cutthroat, who hits twice as hard aboard an enemy ship. They have nobody to hurry the ward, so the enemy's shots cost them more. Same ship, same gold, same number of hands. From then on a new voyage shows both crews side by side and asks who sails. The first victory is remembered on this device, apart from the saved voyage and the past voyages, so clearing those does not take it away. It also earns a small mark on the title screen, which does nothing.

**The ship:** Green ward absorbs cannon damage and recharges after five seconds without a hit. Sails increase dodge chance. Lower-deck breaches admit water; pumps drain every room. Orange flames spread and hurt crew, rooms and hull; blue water slows crew and harms systems. Send crew to damaged rooms. Room health bars show system condition. Hull, gold and morale carry between battles; hazards and room damage clear between them.

**Your guns:** you always own Roundshot. The port sells **Chainshot**: a hit past the enemy ward stops the system it strikes for 3 seconds (**JAMMED**), for less hull damage. Aimed at the Pale Sovereign’s Cannons it saves hull, though that fight then lasts about a quarter longer. Against the Black Fin, or aimed anywhere else, Roundshot is usually better. Load either one for nothing, in port or in **Crew orders** before a battle starts. A reload keeps your choice.

**The Sovereign’s curse:** at half hull she curses one of your rooms. After 25 seconds that costs 20 hull and wrecks half the room. Stand two crew there, or have one hold her Ward-witch for 3 seconds, and it is broken.

**The Salt Witch:** on about half of all voyages she holds the last battle before the Sovereign, in the salvage rig’s place. The chart names her before you sail. Now and then her Ward-witch raises a great ward, announced 15 seconds ahead: for 30 seconds your shots do a quarter. One shot at that room stops it or brings it down, and so does a pirate who holds the room for 3 seconds. Then aim elsewhere again: that room is armoured. She pays 35 gold and has no bell.

**The stolen bell:** a bell hangs in the salvage rig’s Cargo hold. Taking it is optional. Board that hold, keep it for 3 seconds, then order whoever has the bell to **Retreat**: it is yours once they are home and she is sunk. Against the Sovereign, **Ring bell** breaks her curse at once. It works once in a voyage.

A fight with the Black Fin lasts about **1½ to 2½ active minutes**, the Pale Sovereign about **3 to 5**, excluding tactical pauses. The game saves your voyage in this browser. If you reload during combat, **Continue** restores the start of that battle, paused.


**Telling things apart:** every ship has its own silhouette, gunwale trim, sail cut and flag emblem: the round-bowed Wayward (compass-anchor), the ram-bowed Black Fin (fin), the patched Black Fin salvage rig at depth 4 (crossed hooks), the crescent-hulled Salt Witch who may hold that place instead (warding eye) and the spired Pale Sovereign (bone crown). The same emblem marks battle nodes on the chart. Every pirate wears one mark (▲ ● ◆ ■ ★ plus an initial) on their crew card and on their body in the ship cutaway, so you can find a pirate without relying on colour. Combat shows muzzle flashes, shot trails, ward shimmer or shatter, hull splinters, grapple trails, sword sparks, capture flags and floating damage/status pop-ups. Effects never cover or move a room's tap target, and fires, breaches, captures, threats and a broken ward stay drawn after the effect fades. With **Reduce motion** on, every cue is shown as a still badge instead.

**Sound:** all sound is synthesized in the browser with the Web Audio API (no audio files). It starts on your first tap, as iPhone Safari requires, and goes quiet when you switch apps, lock the phone or rotate to portrait. The speaker button on the title screen and in the header mutes at once and is remembered on this device. Every sound has a visible equivalent, so muted play loses nothing.

**Crew memory and mutiny:** pirates remember being left in a fire, cut down, a heavy hull beating, harsh passages and cursed gold, as well as wins, raids, healing and rescues. Memories move each pirate's loyalty and form bonds (∞, from fighting side by side) and grudges (⚔, against the captain after repeated hardship, or against a mutineer you rewarded). Open **Crew** on the chart to see loyalty, ties and recent memories. When loyalty and morale both run low, the chart warns of mutiny risk. If it boils over, the Wayward cannot sail until you answer. A lone refuser can be paid or rested (the fog advances), or you can stand firm. A showdown can be bribed, rallied or quelled by force. Rally and quell show their odds, and the outcome is fixed for that event, so reloading cannot change it. A failure can cost you the ringleader and a share of the gold.

**Eight stories:** the chart deals eight short stories, never the same one twice on a voyage. Tap a stop to see both of its offers before you sail. Some offers settle two stops later; the chart and the log say when. A treacherous passage costs an extra step of fog. A wreck lies on the way, in rough water: 15 gold for 10 hull.

**The last shipwright:** at the final approach one job is for sale for 30 gold: up to 40 hull mended, or 20 more hull for good. It costs no jump and no fog, and you can sail on without it.

**Spoils:** the first Black Fin you sink leaves you one thing to keep for the whole voyage. Her cutlasses make your boarders hit 50% harder aboard an enemy ship. Her drowned hands slowly put out fires and stop leaks in your empty rooms. **Crew** on the chart shows what you kept.

**The end:** every voyage ends by saying what decided it, who was still standing when the last battle ended, what you won on the way, and one thing worth remembering. The title screen keeps your last five under **Past voyages**, on this device only, and can clear them without touching a voyage under way.

**Special answers:** every encounter has two ordinary choices, and at least one is always free. Who and what you have aboard can open a third, outlined in brass with the reason: “✚ Nell can help”, “⚒ Shipwright’s Knot aboard” or “∞ Rook and Nell, bonded”. It trades differently rather than better, often in the health of the pirate who helps, which they carry into the next battle. A pirate too hurt to pay that price cannot offer. Lose the pirate and you lose the answer. Each choice shows what it will really do, and the ship’s log names who or what helped.

## Black Fin phone playtest

Run `npm run dev` and open [the Ink battle](http://localhost:5173/skeleton-crew/views.html) or [Rook’s cannon drill](http://localhost:5173/skeleton-crew/shot.html). The [playtest guide](docs/BLACK-FIN-VIEWS.md) covers the camera, orders and a five-pirate example. The separate [replay](docs/INK-SHOT.md) lets you inspect a single shot at different scales.

Open [the ship explorer](http://localhost:5173/skeleton-crew/explore.html) to compare a sloop, brigantine and frigate. The [phone guide](docs/SHIP-EXPLORER.md) walks through a crew order on all three.

Play [the landscape duel](http://localhost:5173/skeleton-crew/horizon.html) on one continuous sea. The [battle guide](docs/HORIZON.md) covers the four wider hulls, steering, aiming and boarding. The [fleet design guide](docs/FLEET-DESIGN.md) maps their decks, sails, mounts and anchors.

Play [the fleet battle](http://localhost:5173/skeleton-crew/fleet.html), the same four hulls on the real combat engine. See [the guide](docs/FLEET.md) and [the rules](docs/FLEET-RULES.md). Where things stand and what comes next is in the [handover](docs/HANDOVER.md).

`npm run build` checks all four playtests and writes them to `work/ink-preview/`. Only the regular voyage in `dist/` goes to GitHub Pages.

## Develop and verify

Requires Node.js **22.12+** (or 24) and npm.

```sh
npm ci
npm run dev
# Open the printed URL, normally http://localhost:5173/skeleton-crew/
npm test
npm run build
npm run preview
npm run test:browser
```

`npm run build` type-checks TypeScript and creates static files in `dist/`. Vite’s base is `/skeleton-crew/`, including production asset URLs. Serve the build over HTTP rather than opening `index.html` as a file. No environment variables are needed.

`npm run test:browser` plays that build in a real browser: wins, defeats, purchases, boarding, reloads, rotation and keyboard use, at two phone sizes and on a desktop. Install the browsers once with `npx playwright install chromium webkit`. The [browser test guide](docs/BROWSER-TESTS.md) lists the seeds, routes, clock control and failure files.

The ship cutaways, room interiors, crew sprites, portraits and ferryman illustration come from two original paintings. For the source images, sprite dimensions and texture preparation command, see the [Hollow Sea artwork guide](art/README.md).

Combat lives in `src/combat.ts`, independent of canvas/DOM, with boarding in `src/boarding.ts`, enemy crew jobs in `src/enemy-crew.ts` and walking routes in `src/movement.ts`. Vitest covers pause invariance, power limits, wards/dodge, crew movement/morale, routes and hazards on the way, reload/traits, flooding/pumps, spreading fire, crew damage control, enemy fire, aimed broadsides and bracing, healing in Quarters, enemy crew priorities, displayed versus simulated system output, and battle outcomes. Twenty seeded first battles also check average pacing against the 90–150 second target. Fire shot is in `src/fire-shot.ts`, Chainshot's jam in `src/chainshot.ts` and the choice of weapon in `src/arsenal.ts`; `src/pacing.ts` and `src/weapon-comparison.ts` measure them. Rendering is in `src/render.ts` (ship and pirate identity in `src/identity.ts`, transient effects in `src/vfx.ts`, driven by the combat cue log in `src/cues.ts`); sound is in `src/audio.ts`; crew memory, loyalty and mutiny rules are in `src/crew-memory.ts`; the stories are in `src/catalog.ts`, dealt onto the chart by `src/story-deck.ts`, answered by the rules in `src/encounters.ts` and settled later by `src/owed.ts`; the last shipwright is in `src/shipwright.ts`; system values, causes and fixes are worded in `src/readouts.ts` from `systemOutput` in `src/combat.ts`, the same function the simulation applies; voyage and touch controls are in `src/app.ts`. See [the short specification](docs/SPEC.md) and [validation record](docs/VALIDATION.md).

## GitHub Pages

In the repository’s **Settings → Pages → Build and deployment → Source**, choose **GitHub Actions**. Merge the pull request into `main`.

- `.github/workflows/ci.yml` runs `npm ci`, tests and production build on pull requests and non-main pushes, then plays the build in Chromium and WebKit through `.github/workflows/browser.yml`.
- `.github/workflows/pages.yml` runs tests/build on every push to `main` (or manual dispatch), plays the build in Chromium, uploads `dist`, and deploys using GitHub’s Pages Actions and OIDC. No deployment secrets are needed.
- The workflow uses a `github-pages` environment and serialized deployments. Check its deployment URL and job status in Actions after merging.

The battle and Widow’s Passage layouts have been exercised in phone-sized WebKit and Chromium viewports. A physical iPhone Safari playthrough is still needed to verify the browser toolbar and safe-area behavior on a device.
