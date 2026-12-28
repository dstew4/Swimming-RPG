# Swimming RPG

A 3D swimming RPG that runs in the browser. You coach a team of four. Train them, split your attention, set the race plans, then watch the races play out. You never control the swimming: the result comes from the swimmers you built and the plan you gave them.

It began as Terminal Swimmer, a text game in Python. The original is still here as `Swimming.py`.

## Play

Open `index.html` in a modern browser. There is nothing to install or build.

```bash
git clone https://github.com/dstew4/Swimming-Terminal-Game.git
```

## Controls

Everything is menus. While a race plays you can change how you watch it, not what happens.

| Key | Action |
| --- | --- |
| Space | Skip the walk-out |
| 1, 2, 4 | Playback speed |
| C, M, P | Camera, sound, pause |

"Skip to finish" goes straight to the result.

## How it works

### The race plan

Before every race you make three choices, then it is out of your hands.

- **Pacing:** When to spend the energy, from "Out easy, build" to "All out". Move too early and they run empty before the wall; too late and they finish with speed unused. The right moment depends on distance, endurance and how tired they are.
- **Focus:** Start and walls, hold the stroke, or race lane 5. A raw stroke needs attention. A solid one leaves room to work the walls. Racing lane 5 only helps if they can stay close.
- **Last words:** Settle them, fire them up, or say little. Which one helps depends on their mood.

The race is then simulated stroke by stroke. Technique, confidence and fatigue decide how clean each stroke and turn is. Afterwards you get a debrief on whether the plan was right.

### The team

- **Season:** 14 days, then a championship. Each day you set a practice or rest for each swimmer and one team dinner. Sometimes a story event needs a decision.
- **Attention:** you watch one swimmer a day. They gain more, earn more XP and are the only one you get a stopwatch time for. An assistant runs the rest and suggests practices from each swimmer's goal distance.
- **Dual meets:** you travel with one swimmer while the others train.
- **Championship:** six individual entries, at most two each, plus one 4 x 100 relay, freestyle or medley, in the order you choose. Places score 9, 7, 6, 5, 4, 3, 2, 1, and relays count double.
- **Rival program:** the same school has lane 5 all career. Top the table and you move up: Conference, Nationals, Worlds, The Games.
- **Four years:** swimmers graduate after four seasons. Each off-season you sign one of three recruits, from ready now to raw with a high ceiling.
- **Levels:** practice and racing earn XP. Each level is a choice of three perks.

### The training model

You never see fitness as a number during a season. You see what a coach sees: morning pulse, legs, mood and the stopwatch, all a little noisy. After the championship you can open the real curves for each swimmer.

- **Specificity (SAID):** you adapt to the pace you train, by race distance.
- **Fitness and fatigue:** both rise with training, but fatigue fades in days and fitness in weeks. Form is the difference.
- **Supercompensation:** work is banked first and turns into fitness overnight, more slowly when you are tired.
- **Accommodation:** repeating the same stimulus pays less each time.
- **Interference:** heavy endurance work blunts speed work the next day.
- **Reversibility:** untrained qualities fade, top speed first.
- **Overreaching:** stay too tired and you get sick.
- **Nutrition:** carbohydrate for tomorrow's work or race, protein to build on today, greens to recover.
- **Fiber type:** fast twitch gains speed quicker, slow twitch endurance, combo a little extra in both.

- **Events:** 14, from the 50 freestyle to the 1500, plus butterfly, backstroke, breaststroke and individual medley. In events of 400 m and up, each length shown counts as two or three.

Progress is saved in your browser. A solo career from an earlier version becomes the first member of a team.

## Code

| File | Contents |
| --- | --- |
| `sim.js` | Race engine, relays, race plans and rivals. No graphics |
| `career.js` | Training model, meals, story events, levels and perks |
| `team.js` | Roster, attention, relay entries, team scoring, graduation and recruiting |
| `scene.js` | Pool, water, crowd, swimmers and camera (three.js) |
| `game.js` | Menus, race playback, sound and the main loop |
| `tests/` | Checks that every event is winnable, that race plans involve real trade-offs, and that specificity and taper behave as they should |

Run the tests with `node --test tests/*.test.js`.

## License

MIT. `vendor/three.min.js` is three.js r160, also MIT (`vendor/three.LICENSE`).
