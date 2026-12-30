# Last Lift

A 3D browser game. You run a lift in an old hotel. By day, match their mood. By night, match their kind.

Built with Vite, TypeScript and Three.js. There is no backend, no account and no analytics. After loading, the game makes no network calls.

## Run it

Needs Node 22 or newer.

```bash
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Starts the game at the address it prints |
| `npm test` | Runs the unit tests for rules, guest balance, scoring, timing and research figures |
| `npm run build` | Checks types and writes the finished game to `dist/` |
| `npm run preview` | Serves `dist/` to try the finished build |
| `npm run models -- "<originals>" "<rebuilt>"` | Gives the characters their skeletons and compresses every GLB into `public/models/` |

To play on a phone on the same Wi-Fi, run `npm run dev -- --host` and open the network address it prints.

## Deploy it

Run `npm run build` and upload the contents of `dist/` to any static host. Addresses are relative, so a subfolder works too. Serve it over HTTPS.

## Controls

Tap or click the buttons on screen or in the lift. On a keyboard, `←` or `A` lets the guest in, `→` or `D` shuts the doors, and `Esc` pauses.

## Difficulty and dev mode

Difficulty, on the start screen, has three levels and nothing else:

| Level | Effect |
|---|---|
| Easy | 40% more time to answer |
| Normal | The game as described here |
| Hard | Guests run, all five emotions show from the first ride, and the light changes on about three floors in four |

Settings has a Dev mode switch, for testing. It adds Dev controls, with a control for nearly everything about a shift, in seven groups: Emotions, Guest speed, Day and night, Answers, Ride, Lives and mistakes, and Screen. Each heading counts what was changed in it.

Infinite mode, under Ride, keeps one ride going until the player pauses and ends the shift, so no end screen ever comes up. It deals more floors with the same balance, light and passenger carrying over.

Changes made while paused start a new shift on the same ride. Picking a level replaces every dev change. Turning dev mode off keeps a level that was picked, and puts anything else back to Normal.

The controls and their limits are listed in `src/game/setup.ts`. The levels are `DIFFICULTY` in `src/config.ts`.

## Address options

| Option | Effect |
|---|---|
| `?ride=4` | Starts at that ride, without the story. Wins over the dev control |
| `?seed=5` | Deals the same guests every time |
| `?research=1` | Turns dev mode on, where the results are |

Join them with `&`, for example `?ride=3&research=1`.

## Change the numbers

Everything you can tune is in `src/config.ts`. Save the file while `npm run dev` is running and the page reloads.

| To change | Edit |
|---|---|
| Rides: light, floors, switch chance, walk time, which emotions | `RIDES` |
| Shortest walk time, and how fast guests speed up | `WALK` |
| Points, streaks and the speed bonus | `POINTS` |
| Lives | `LIVES` |
| Length of each step of a turn | `TIMING` |
| Difficulty levels, running and faster light changes | `DIFFICULTY` |
| Limits on repeated answers and turns without a switch | `GUESTS` |
| Hoodie and button colours | `COLORS` |
| Day and night lighting | `LIGHTS`, and `DUSK` for the paint and the moon |
| Cameras and where people stand | `CAMERA`, `PLACE` |
| How the lift travels between floors, its gate and its marble floor | `TRAVEL` |
| How people walk, stand and gesture in each mood | `BODY` |
| Pace of the story opening | `STORY` |
| Haze and mist | `AIR` |
| Traced light, bloom, reflections, lacquered wood | `FINISH` |
| Picture quality on slow devices | `QUALITY` |
| Simpler shapes for far things, and what counts as out of view | `FAR` |

Run `npm test` afterwards. Some tests check the numbers from the design, so they fail on purpose when you change those numbers. Update the test if the change is intended.

Keep the mistake dips safe: `MOTION.dips` divided by `TIMING.mistake` in seconds must stay under 3 a second.

## Where things are

```
src/config.ts        all tunable numbers
src/game/            rules, guest schedule, lives and score (no Three.js)
src/play.ts          the steps of a turn, and what moves in each
src/story.ts         the opening story and its guided tries
src/scene/           loading, lights, cameras, title view, characters
src/ui/              screens, HUD, input, settings
src/audio/           generated sounds
src/data/            saving turns, research figures, CSV
scripts/             rebuilding, rigging and compressing the models
tests/               unit tests
```

## Decisions that may change

From the brief:

- The ground floor is hidden and random, between 12 and 18 floors from ride 3. It is not endless.
- Day and night mix from the first ride, where the brief had a ride of each first. The light changes once or twice in ride 1, twice in ride 2, and more often in each ride up to the sixth.
- A mistake restarts the same ride.
- After losing all lives, "Try again" restarts that ride with three lives.
- Walk time never goes below 900 ms. This needs testing with real players.

Chosen while building:

- Lives, score and streak carry into the next ride. "Try again" sets the score back to 0.
- The 5th and 10th correct answers in a row are the first to score ×2 and ×3. The multiplier also covers the bonus points.
- The speed bonus starts after three correct answers in a ride.
- Guests who run lean in and pump their arms, with their hands below the mouth. The face and head still follow the mood.
- "Fast switching" means the light changes on more floors. How long each change takes is a dev control.
- Winning a ride always earns at least one star.
- A third turn in a row with no press is dropped, and the game asks "Still there?". Otherwise it would always end the shift first.
- Pausing throws the current guest away and a new one comes, so pausing to think does not help.
- New emotions join one ride at a time: happy and sad first, angry from ride 4, calm from ride 5, scared from ride 6. The brief had only angry, from ride 6. Calm is the neutral one: level brows, a flat closed mouth and an upright, even walk. Posture always says the same as the face.
- Nobody can see the next guest until the gate opens. It has a solid brass middle, and the guest is not drawn at all until then, so no shadow or reflection gives them away. As the gate starts to open they set off, the buttons go live and the clock starts, all on the same frame. The brief had guests appear 300 to 800 ms after landing. To keep the light in view for long enough first, rides between floors last 900 to 1,500 ms.
- After a Let in, the two in the lift change places as it sets off. The earlier passenger waits by the gate with their back to us, and gets off to the left as it opens, never in front of the new guest. So the clock starts the same way on every floor.
- The first shift opens with a short story and one untimed try at each rule. It can be skipped, and watched again from the title. Nothing in it is scored or saved. Finish it and the rides give no more tips. Skip it and the first ride shows the rule for each floor in one line.
- A mistake is shown for what it was. Let the wrong guest in and the gate shuts, the camera tilts in close while the lights dip twice, the view shakes, and the two square up in a red glare with sparks, by day as well as by night. With "Reduce flicker and motion" on, the camera and lights hold still. Miss the time and the gate squeezes the guest like a cartoon, with a line saying why. Shut out the right guest and they hold the gate apart, crying, while the lights turn red and the lift sinks away. These run 0.8 to 3 seconds instead of the 400 ms in the brief. There are never more than two soft dips. A short sign gives the reason each time.
- On phones in portrait, the camera is further back with a narrower view than the tested position. That makes the guest's face about 80 px tall.
- Leaves, trunks and pots in the hotel and the lobbies are simplified by `scripts/lighten.mjs`. People on the main menu, in floor reflections and in shadows are drawn with about an eighth of their triangles. The parts of a lobby that cannot be seen through the doorway are left out, and so is anyone out of view.
- Large, sharp screens are drawn slightly softer than their full resolution, because bloom and reflections would otherwise be too slow. Slow devices lose bloom and bounced light first, then floor reflections. The main menu is drawn sharper than a ride, and steps down by itself on slow devices.
- "Ray tracing" here means rays traced in ordinary shaders: soft shadows and reflections of people in the lift's walls and floor, and light bounced between nearby things. The haze is only a few still, see-through sheets hung in the lobby. Nothing in it moves or is worked out live. Full ray tracing would be too slow for phones.
- The gate is grand hotel brass, kept to simple shapes: solid doors with a star, rays and fans to match the lift's floor, under an open sunburst arch and between open side panels. Through those the old lobby, the shaft wall and the next lobby can be seen going past. In calm mode the view fades to dark and back instead.
- The lift's own lamps change with the light: golden by day, moonlight blue by night. The brief kept them warm in both, but the gate now hides most of the lobby, so the change was easy to miss. Day is bright. Night is darker, the lift's wood, brass and floor turn blue with it, and the full moon is now a crescent so it does not look like the sun.
- The rule for the light is never shown during a normal shift. The opening story teaches it. Dev controls can show it on every floor.
- The lift floor is midnight marble with inlaid brass fans, an ivory star and a few chips, not the checkered tiles in the lift model.
- The interface follows the hotel (old brass and enamel, a little crooked and chipped, with Galindo and Caesar Dressing lettering) instead of the plain black and white in the brief. Lives are hotel key tags, and the score sits in a floor-counter plate at the top centre.
- The characters and the hotel are rebuilt from the Blender file by `scripts/build-models.py`, with joined sleeves, rounded hands, new calm and scared faces, and a tidied but crooked roof sign. Run it on a copy of the file: `Blender -b copy.blend -P scripts/build-models.py -- <rebuilt>`. `Lift_shaft.glb` and `Mutant_slightly_sad.glb` are not used.
- Mutants have long elf-like ears in place of the horns and spiky fins in the Blender file, which looked angry whatever the face said. Add a name after the output folder, such as `Mutant`, to rebuild only that character.

## Recorded data

Each answered turn is saved in the browser's IndexedDB on the player's own device. To see it, turn on Dev mode in Settings, open Dev controls and choose See results. Results are not linked from anywhere else. The page has a table of every session and a table of every turn with everything measured, and can filter, download it as CSV, or delete it.

- Reaction time runs from the frame on which the gate starts to open, which is when the guest is first drawn and the buttons go live, to the input event's own timestamp. If that stamp is in the future or more than 150 ms old, as faulty touch clocks on some iPhones can give, the time the press arrived is used instead. The guest comes into view as the leaves part: half the face after about 0.15 s and all of it after about 0.2 s, the same on every floor. The screen shows the first frame slightly later, usually by one or two refreshes, so compare times within a device and not between devices.
- `cueTime` runs from the middle of the light change to that same frame. `previewTime` is how long the guest could be seen before it, and is always 0 now.
- `timingVersion` is 2 for turns timed this way. Turns saved before that count as 1: their guests could be seen through the gate before the clock started, for longer after a Let in. The Results page leaves them out of reaction time and switch cost, and says how many there are. They still count for accuracy.
- `passengerChanged` marks turns after a Let in, when someone is getting off as the guest appears. Consider comparing those apart.
- `difficulty` is easy, normal, hard or custom. `setup` lists every setting that was not as in the ordinary game, such as `run=true;lives=5`, and is empty when none was. Turns saved before there were difficulties count as normal. When turns with different settings are on the device, the Results page can show one set at a time. Do not average across them.
- `worstFrame` is the longest gap between frames during the turn. Consider leaving out turns where it is high.
- The figures leave out the first turn of a ride, turns after a mistake or pause, and times under 200 ms.
- Switch cost uses ride 3 onwards. Each direction is compared with repeat turns in the light it switches to.

This is an untested training idea. It does not treat, diagnose or improve any condition, and nothing in the game should say that it does.
