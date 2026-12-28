# Swimming RPG

A 3D swimming RPG that runs in the browser. You are the coach. Train, feed and taper your swimmer, set the race plan, then watch the race play out. You never control the swimming: the result comes from the swimmer you built and the plan you gave them.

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

### The career

- **Career:** Each season is 14 days, then a championship. Every day you set one of three real practices, or rest, or a dual meet. Then you set dinner. Sometimes a story event needs a decision. At the championship you enter up to three events. A gold moves you up: Conference, Nationals, Worlds, The Games.
- **Levels:** Practice and racing earn XP. Each level is a choice of three permanent perks. A named rival is in lane 5 all career.

### The training model

You never see fitness as a number during a season. You see what a coach sees: morning pulse, legs, mood and the stopwatch, all a little noisy. After the championship you can open the real curves.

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

Progress is saved in your browser.

## Code

| File | Contents |
| --- | --- |
| `sim.js` | Race engine, race plans and rivals. No graphics |
| `career.js` | Training model, meals, story events, levels and perks |
| `scene.js` | Pool, water, crowd, swimmers and camera (three.js) |
| `game.js` | Menus, race playback, sound and the main loop |
| `tests/` | Checks that every event is winnable, that race plans involve real trade-offs, and that specificity and taper behave as they should |

Run the tests with `node --test tests/*.test.js`.

## License

MIT. `vendor/three.min.js` is three.js r160, also MIT (`vendor/three.LICENSE`).
