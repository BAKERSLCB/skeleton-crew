# Skeleton Crew

A fantasy pirate, FTL-style real-time-with-pause roguelite for **landscape iPhone Safari**. Captain the Wayward across the Hollow Sea: three pirates, six rooms, four powered systems, and a last duel with the Pale Sovereign. Static Vite + TypeScript + HTML canvas; no backend, engine, external assets, or account required.

**Original voyage:** [Play on GitHub Pages](https://bakerslcb.github.io/skeleton-crew/).

**Fleet dev preview:** [Play the expanded fleet on your phone](https://bakerslcb.github.io/skeleton-crew/fleet.html). This is an opt-in playtest, with separate fleet save keys. Hold your phone sideways. The main-branch Pages workflow publishes both entry points.

[Where things stand](docs/HANDOVER.md) · [Release roadmap](docs/roadmap.md), written before the latest round · [Open epics](https://github.com/BAKERSLCB/skeleton-crew/issues?q=is%3Aissue%20is%3Aopen%20label%3Aepic)

## Play

Six jumps east, with two or three fights on the way. These eight points are enough to start. The **?** in the corner of the game says the same in short.

1. **Start.** Hold the phone sideways and tap **New voyage**. The chart opens with a next stop already picked: read what it offers, or tap another one marked SAFE, then **Sail**. The first stop is a story with a choice to make. The Black Fin always waits at the second.
2. **The first fight** opens paused, with your cannons already laid on the enemy Cannons. Read the tip, tap **Resume ▶**, and they fire each time they are charged. To aim at another room, tap **✹ Cannons**, then that enemy room. The gold outline shows the target, and it stays until you aim again. Tapping an enemy room without **✹ Cannons** only tells you about it.
3. **Pause whenever you like.** While the fight runs, a tap on the battlefield only pauses it. Give your orders, then **Resume ▶**. Turning the phone upright or leaving the page pauses too. With a keyboard: Space pauses unless a button has the focus, 1–5 select a pirate, Escape lets go.
4. **Send crew.** Tap a pirate, then one of your rooms. They walk there room by room, through any fire on the way. They put out fires, seal leaks, then repair the room, all by themselves. **All hands** sends everyone free back to their posts. **Crew orders → Make this their post** changes a post for the voyage.
5. **Boarders** come over on a hook, and the warning names the room. One alone in a room for 3 seconds captures it and stops its system. Send crew there. One defender drives a boarder off but ends up badly hurt; two do it in half the time.
6. **Broadsides.** The gauge over the enemy Cannons shows them loading. At least four seconds before they fire, the target room is marked **AIMED**. A pirate standing there halves the chance of fire and leaks. A flame on the gauge means **fire shot**, which only the Black Fin and her salvage rig have. It is marked at least eight seconds ahead and passes your ward, but anyone standing in the room smothers it.
7. **Power.** You have six for Cannons, Ward, Sails and Pumps, three at most in each. Take some with **−**, then give it with **+**. The ward soaks up shots and comes back after five seconds without a hit. Sails dodge. Pumps drain leaks. An orange word under a system says what holds it back; tap the system for the cure.
8. **Quarters is your sick bay.** A hurt pirate standing there heals 3 health a second, unless there is fighting, fire or deep water. Someone knocked out stays down until the fight is won. Then everybody is patched up.

Sink the enemy before your own hull reaches zero. Hull damage stays with you after a fight. Only the port, some stories and the last shipwright mend it.

### For later, when you meet it

**Boarding and coming back:** tap a pirate, then **Crew orders → Board**, then an enemy room, and **Resume ▶**. It takes about five seconds from your Cargo hold. Alone in a room for 3 seconds, your pirate stops its system. **Crew orders → Retreat** brings them home, and it takes your order: until the fight is won nobody comes back by themselves. The enemy crew leave their posts to put out fires and seal leaks, so shoot at one room and board another.

**Fog** follows you and moves only when you sail: one depth, or two on a dashed, treacherous passage. The first time it catches you costs 30 hull. The second time ends the voyage. The chart says what each passage will cost before you take it. Every treacherous passage has a wreck in rough water: 15 gold for 10 hull.

**Port:** Lantern Cay lies at depth 3, and every Black Fin has a passage to it. It sells repairs, recruits (up to five aboard), Chainshot and two charms. The fog stands still there. One more job waits just before the end: the last shipwright, 30 gold, mends 40 hull or adds 20 for good.

**The Salt Witch:** on about half of all voyages she holds the last battle before the Sovereign, in the salvage rig’s place. The chart names her before you sail. Now and then her Ward-witch raises a great ward, announced 15 seconds ahead: for 30 seconds your shots do a quarter. One shot at that room stops it or brings it down, and so does a pirate who holds the room for 3 seconds. Then aim elsewhere again: that room is armoured. She pays 35 gold and has no bell.

**The Black Fin’s spoils:** the first one you sink leaves you one thing for the whole voyage. Her cutlasses make your boarders hit 50% harder. Her drowned hands put out fires and stop leaks in your empty rooms.

**The salvage rig** may lie in your way at depth 4. Her boarders make for your Cargo hold and strip it: 4 hull every 8 seconds until your crew fight them there or board hers. A bell hangs in her hold, and it is yours to take or leave. Board that hold, keep it alone for 3 seconds, then order whoever has the bell to **Retreat**. It is yours once they are home and she is sunk.

**The Sovereign’s curse:** at half hull she curses one of your rooms. After 25 seconds that costs 20 hull and wrecks half the room. Stand two crew there, or have one hold her Ward-witch for 3 seconds, and it is broken. **Ring bell** breaks it at once, if you brought the bell home. It rings once.

**Chainshot** stops the system it hits for 3 seconds (**JAMMED**), for less damage. Aimed at the Sovereign’s Cannons it saves hull, though that fight lasts about a quarter longer. Elsewhere Roundshot is usually better. Load either one for nothing, in port or in **Crew orders** before the first shot.

**Your crew:** ♥ is health, ☺ is morale. Below 35 morale they walk and work slower. Rook reloads the Cannons faster, Nell repairs faster, Vesper hurries the ward, each at their post. They remember what you put them through. When loyalty and morale both run low somebody may refuse to sail or lead a mutiny, and you have to answer. Open **Crew** on the chart to see it coming. Some stories have a third answer, outlined in brass, for someone or something you have aboard.

**Saving:** the voyage saves itself on this device after every arrival, choice, purchase and battle. Close the page whenever you like and tap **Continue voyage**. A fight you leave starts again from its beginning, paused, with nothing lost or paid twice. **?** or **Ship’s log → Save & return to title** does the same. There is one saved voyage: **New voyage** replaces it, after asking.

**Playing again:** every voyage ends by saying what decided it. **Sail another day** starts a new one, on another chart. Your last five are under **Past voyages** on the title screen. Sink the Sovereign once and a second crew, the **Red Watch**, will sail too: Grist / Gunner, Hazel / Mender and Juno / Cutthroat, who hits twice as hard aboard an enemy ship. They have nobody to hurry the ward. Same ship, same gold; you choose who sails.

A fight with the Black Fin lasts about **1½ to 2½ active minutes**, the Pale Sovereign about **3 to 5**, not counting pauses.

**Sound:** it starts with your first tap. The speaker button turns it off, on the title and in the game, and is remembered. Everything you hear can also be seen, so you miss nothing without it. It goes quiet when you leave the page or turn the phone upright.

**Accessibility:** nothing has to be done in a hurry, because every order can be given while paused. Every pirate, ship and warning has a shape or a word as well as a colour. If your phone is set to **Reduce motion**, effects become still badges. On a computer you can play from the keyboard. Rooms, crew and systems carry labels for screen readers.

**Telling things apart:** every ship has its own silhouette, gunwale trim, sail cut and flag emblem: the round-bowed Wayward (compass-anchor), the ram-bowed Black Fin (fin), the patched Black Fin salvage rig at depth 4 (crossed hooks), the crescent-hulled Salt Witch who may hold that place instead (warding eye) and the spired Pale Sovereign (bone crown). The same emblem marks battle nodes on the chart. Every pirate wears one mark (▲ ● ◆ ■ ★ plus an initial) on their crew card and on their body in the ship cutaway, so you can find a pirate without relying on colour. Combat shows muzzle flashes, shot trails, ward shimmer or shatter, hull splinters, grapple trails, sword sparks, capture flags and floating damage/status pop-ups. Effects never cover or move a room's tap target, and fires, breaches, captures, threats and a broken ward stay drawn after the effect fades. With **Reduce motion** on, every cue is shown as a still badge instead.

## Black Fin phone playtest

Run `npm run dev` and open [the Ink battle](http://localhost:5173/skeleton-crew/views.html) or [Rook’s cannon drill](http://localhost:5173/skeleton-crew/shot.html). The [playtest guide](docs/BLACK-FIN-VIEWS.md) covers the camera, orders and a five-pirate example. The separate [replay](docs/INK-SHOT.md) lets you inspect a single shot at different scales.

Open [the ship explorer](http://localhost:5173/skeleton-crew/explore.html) to compare a sloop, brigantine and frigate. The [phone guide](docs/SHIP-EXPLORER.md) walks through a crew order on all three.

Play [the landscape duel](http://localhost:5173/skeleton-crew/horizon.html) on one continuous sea. The [battle guide](docs/HORIZON.md) covers the four wider hulls, steering, aiming and boarding. The [fleet design guide](docs/FLEET-DESIGN.md) maps their decks, sails, mounts and anchors.

Play [the fleet battle](http://localhost:5173/skeleton-crew/fleet.html), the same four hulls on the real combat engine. See [the guide](docs/FLEET.md), [the rules](docs/FLEET-RULES.md) and [the touch playtest](docs/FLEET-PLAYTEST.md). The [handover](docs/HANDOVER.md) covers the rest of the game.

Try [The Heist](http://localhost:5173/skeleton-crew/fleet.html?mission=raid) in the fleet preview. Board the marked hold, grab the pay chest and get it home while both ships float. See the [raid guide and playtests](docs/CARGO-RAID.md).

`npm run build` writes the playtests to `work/ink-preview/`. The Pages build in `dist/` contains the original voyage and the separate fleet preview.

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
