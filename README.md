# Swimming RPG

A 3D swimming RPG that runs in the browser. You coach a college team of ten from September to March, in a 25-yard pool. Plan the training weeks, fill in the lineups, set the race plans, then watch the races play out. You never control the swimming: the result comes from the swimmers you built and the plan you gave them.

**[Play it in your browser](https://dstew4.github.io/Swimming-RPG/)**

![A 100 freestyle race in Swimming RPG](docs/race.jpg)

I swam Division I at Notre Dame, so the training model follows how swimmers actually train and taper. It began in 2023 as Terminal Swimmer, a text game I wrote in Python. That version is still here as `Swimming.py`.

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

### The season

One turn is one training week. There are 29, starting around Labor Day.

| When | What |
| --- | --- |
| September | Base training |
| October, early November | Three dual meets |
| Mid November | Midseason Invitational, prelims and finals |
| December, January | Finals week, winter break, a two-week training trip |
| January, early February | Three dual meets, the last against your rival on senior day |
| Late February | Conference Championships |
| Late March | National Championships, for anyone who made a cut |

- **Together or in groups:** the whole team can do the same week, or split into sprint, middle distance and distance groups with their own plans. You can stand on deck with one group. It gains a little more and is the only one timed.
- **A week:** main work (aerobic base, threshold, VO2 max, race pace, speed and power, technique and walls, or mixed), volume in yards, and lifting. The board shows the main sets for each day. Plans carry over until you change them.
- **Dual meets:** 14 events in the usual order. Places score 9, 4, 3, 2, 1, relays 11 and 4.
- **Championships:** prelims, A final and B final. Sixteen places score, from 20 points to 1, and relays count double.
- **Lineups:** the assistant fills one in and you can change it. At most three individual events and four relays each. Coach any race yourself, or let them swim.
- **Four years:** seniors graduate each spring and you sign a class to replace them. Better seasons bring better recruits.
- **Levels:** practice and racing earn XP. Each level is a choice of three perks.

### The events

Short course yards: freestyle 50, 100, 200, 500, 1000 and 1650, 100 and 200 of each stroke, 200 and 400 IM, and five relays. In individual events of 400 yards and up, each length shown counts as two or three.

### The training model

You never see fitness as a number during a season. You see what a coach sees: morning pulse, legs, mood and test set times, all a little noisy. Each swimmer's page says what kind of swimmer they are and where their fatigue came from. After the season, Look back shows what to fix, what worked, every race, who peaked for conference and why, and the real curves. The last ten seasons are kept.

- **Specificity (SAID):** you adapt to the pace you train, by race distance.
- **Fitness and fatigue:** both rise with training. About a third of fatigue clears each week, while fitness lasts for weeks. Form is the difference, which is why a taper of two to four weeks works.
- **Supercompensation:** work is banked first and turns into fitness later, more slowly when you are tired.
- **Accommodation:** repeating the same week pays less each time.
- **What hurts:** threshold and VO2 max weeks cost the most, sprint weeks the least. Lifting wears down distance swimmers more than sprinters.
- **Interference:** heavy endurance work blunts speed work.
- **Reversibility:** neglected qualities fade.
- **Overreaching:** stay too tired and you get sick.
- **Fiber type:** fast twitch gains speed quicker, slow twitch endurance, combo a little extra in both.

Progress is saved in your browser. A team or solo career from an earlier version carries its swimmers into a new season.

## Code

| File | Contents |
| --- | --- |
| `sim.js` | Race engine, relays, race plans and rivals. No graphics |
| `career.js` | Training weeks and sets, the body model, story events, levels and perks |
| `team.js` | Calendar, groups, lineups, meets, scoring, rival schools, graduation, recruiting and the season look back |
| `scene.js` | Pool, water, crowd, camera, and where every swimmer is (three.js) |
| `swimmer.js` | The swimmer's body in motion: strokes, kicks, starts, turns, relay takeoffs and fading |
| `body.js` | The rigged human body, generated by `tools/build_body.py` |
| `game.js` | Menus, race playback, sound and the main loop |
| `tests/` | Checks that every event is winnable, that race plans involve real trade-offs, and that specificity and taper behave as they should |

Run the tests with `node --test tests/*.test.js`.

## License

Copyright (c) 2023-2026 David C. Stewart. All rights reserved. You can play the game and share the link. Copying, hosting, modifying or reusing any of it needs written permission. See `LICENSE`.

Third-party parts keep their own licenses: `vendor/three.min.js` is three.js r160, MIT (`vendor/three.LICENSE`). The body in `body.js` is made from [MakeHuman](https://github.com/makehumancommunity/makehuman) assets, which are CC0. The typefaces in `fonts/` are Barlow and Barlow Condensed (SIL Open Font License).
