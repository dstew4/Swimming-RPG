# Poolside Prodigy

A 3D swimming game that runs in the browser. Race seven rivals in an eight-lane, 50 m pool: react to the beep, time every stroke, hit your walls and manage your energy.

It began as Terminal Swimmer, a text game in Python. The original is still here as `Swimming.py`.

## Play

Open `index.html` in a modern browser. There is nothing to install or build.

```bash
git clone https://github.com/dstew4/Swimming-Terminal-Game.git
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
- **Career:** Each season is 14 days of training and dual meets, then a championship. Training builds speed, endurance, technique and walls but adds fatigue, so taper before the meet. A gold moves you up: Conference, Nationals, Worlds, The Games.
- **Muscle fiber:** Fast twitch gains speed quicker, slow twitch gains endurance quicker, combo gains a little extra in both.
- **Events:** 14, from the 50 freestyle to the 1500, plus butterfly, backstroke, breaststroke and individual medley. In events of 400 m and up, each length you swim counts as two or three.

Progress is saved in your browser.

## Code

| File | Contents |
| --- | --- |
| `sim.js` | Race engine, rivals and season rules. No graphics |
| `scene.js` | Pool, water, crowd, swimmers and camera (three.js) |
| `game.js` | Menus, input, sound and the main loop |
| `tests/sim.test.js` | Checks that every event is winnable and that pacing, timing and taper matter |

Run the tests with `node --test tests/sim.test.js`.

## License

MIT. `vendor/three.min.js` is three.js r160, also MIT (`vendor/three.LICENSE`).
