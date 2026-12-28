# Swimming RPG

A 3D swimming RPG that runs in the browser. You are a college swimmer: train, eat, taper and race your way from your conference meet to The Games. Race seven rivals in an eight-lane pool, 25 yards for college meets and 50 m for the long course season: react to the beep, time every stroke, hit your walls and manage your energy.

**[Play it in your browser](https://dstew4.github.io/Swimming-RPG/)**

![A 100 freestyle race in Swimming RPG](docs/race.jpg)

I swam Division I at Notre Dame, so the training model follows how swimmers actually train and taper. It began in 2023 as Terminal Swimmer, a text game I wrote in Python. That version is still here as `Swimming.py`.

## Run it locally

Clone the repo and open `index.html` in a modern browser. There is nothing to install or build.

```bash
git clone https://github.com/dstew4/Swimming-RPG.git
```

## Controls

| Key | Action |
| --- | --- |
| Left / Right (or A / D) | Stroke. Alternate arms in freestyle and backstroke; either key works in butterfly and breaststroke |
| Space | Dive, turn, touch |
| Up / Down (or W / S) | Change pace: Easy, Cruise, Race, Sprint |
| C, M, P | Camera, sound, pause |

On a phone, use the on-screen pads.

## How it works

- **Timing:** Stroke when the marker is in the green zone. The bright centre is fastest. The zone narrows when you are nearly out of energy.
- **Pacing:** Sprint burns energy about 50% faster than Race. Sprint the whole 50; in a 200 or longer, save it for the end.
- **Walls:** You leave the wall faster than you can swim. Break out as that speed fades, and before 15 m, or you are disqualified. Breaststroke surfaces automatically.
- **False starts:** Any press before the beep is a disqualification.
- **Career:** Each season is 14 days, then a championship. Every day you choose one of three real practice sets, or rest, or race a dual meet. Then you choose dinner. Sometimes a story event needs a decision. A gold moves you up: college conference, college nationals, Worlds, The Games.
- **Courses:** College meets (dual, conference, nationals) are in yards, with the 500, 1000 and 1650. Worlds and The Games are long course metres. Best times are kept separately.
- **Levels:** Practice and racing earn XP. Each level is a choice of three permanent perks. A named rival meets you in lane 5 all career.

### The training model

You never see your fitness during a season. You see what a coach sees: morning pulse, legs, mood and the stopwatch, all a little noisy. After the championship, the season look back opens the real curves and tells you what to fix. Past seasons are kept.

- **Specificity (SAID):** you adapt to the pace you train, by race distance.
- **Fitness and fatigue:** both rise with training, but fatigue fades in days and fitness in weeks. Form is the difference.
- **Supercompensation:** work is banked first and turns into fitness overnight, more slowly when you are tired.
- **Accommodation:** repeating the same stimulus pays less each time.
- **Interference:** heavy endurance work blunts speed work the next day.
- **Reversibility:** untrained qualities fade, top speed first.
- **Overreaching:** stay too tired and you get sick.
- **Nutrition:** carbohydrate for tomorrow's work or race, protein to build on today, greens to recover.
- **Fiber type:** fast twitch gains speed quicker, slow twitch endurance, combo a little extra in both.

- **Events:** 14 in each course, from the 50 freestyle to the 1650 or 1500, plus butterfly, backstroke, breaststroke and individual medley. In the longest events, each length you swim counts for several.

Progress is saved in your browser.

## Code

| File | Contents |
| --- | --- |
| `sim.js` | Race engine and rivals. No graphics |
| `career.js` | Training model, meals, story events, levels and perks |
| `scene.js` | Pool, water, crowd, swimmers and camera (three.js) |
| `game.js` | Menus, input, sound and the main loop |
| `tests/` | Checks that every event is winnable and that pacing, specificity and taper behave as they should |

Run the tests with `node --test tests/*.test.js`.

## License

MIT. `vendor/three.min.js` is three.js r160, also MIT (`vendor/three.LICENSE`).
