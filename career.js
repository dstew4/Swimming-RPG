/* The RPG half: practices, dinners, story events, levels and perks. No graphics or DOM. */
(function (root) {
'use strict';
const S = typeof module !== 'undefined' && module.exports ? require('./sim.js') : root.Sim;
const { clamp, rand } = S;
const DAYS = 14, STATS = ['speed', 'endurance', 'technique', 'walls'];

/* Gains are relative: gains() scales them for fiber, perks, fatigue and how good you already are. fatigue is the cost; negative recovers. */
const SETS = [
  { id: 'sprint25',  type: 'speed', name: '16 x 25 all out',       note: 'From a push on 1:00. Every one is a race.', gain: { speed: .85 }, fatigue: 15, pace: { sprint: 26 } },
  { id: 'towers',    type: 'speed', name: 'Power towers',          note: '12 x 20 m dragging a bucket of water.',     gain: { speed: .65, walls: .2 }, fatigue: 14, pace: { sprint: 14 } },
  { id: 'broken',    type: 'speed', name: 'Broken 100s',           note: '4 x (4 x 25) at race pace, 10 seconds rest.', gain: { speed: .55, technique: .25 }, fatigue: 14, pace: { sprint: 20, mid: 14 } },
  { id: 'lactate',   type: 'speed', name: 'Lactate 100s',          note: '6 x 100 from the block on 8:00. Bring a bin.', gain: { speed: .65, endurance: .5 }, fatigue: 24, pace: { sprint: 22, mid: 22 } },
  { id: 'pace50',    type: 'speed', name: '20 x 50 race pace',     note: 'Hold 200 pace on 1:10. Miss two and the set is over.', gain: { speed: .45, endurance: .4 }, fatigue: 15, pace: { mid: 34 } },
  { id: 'thresh',    type: 'endurance', name: '5 x 400 threshold', note: 'On 5:30. Uncomfortable the whole way.',     gain: { endurance: .85 }, fatigue: 16, pace: { mid: 12, dist: 28 } },
  { id: 'hundreds',  type: 'endurance', name: '100 x 100',         note: 'On 1:30. They will tell people about this one.', gain: { endurance: 1.4 }, fatigue: 34, pace: { dist: 40 }, conf: 8 },
  { id: 'pull',      type: 'endurance', name: '8 x 200 pull',      note: 'Buoy and paddles. Lats on fire.',           gain: { endurance: .6, speed: .2 }, fatigue: 13, pace: { dist: 16 } },
  { id: 'descend',   type: 'endurance', name: '10 x 200 descend',  note: '1 to 5, twice. Number five is honest.',     gain: { endurance: .65, technique: .2 }, fatigue: 15, pace: { mid: 18, dist: 18 } },
  { id: 'im400',     type: 'endurance', name: '4 x 400 IM',        note: 'Nobody asked for this. Everyone needs it.', gain: { endurance: .5, technique: .4 }, fatigue: 17, pace: { mid: 20 } },
  { id: 'drill',     type: 'technique', name: 'Drill and scull',   note: '12 x 50 catch-up, fist and scull.',         gain: { technique: .7 }, fatigue: 6 },
  { id: 'video',     type: 'technique', name: 'Video review',      note: 'Their stroke in slow motion. Humbling.', gain: { technique: .5 }, fatigue: 1 },
  { id: 'tempo',     type: 'technique', name: 'Tempo trainer 25s', note: '24 x 25 on the beeper.',                    gain: { technique: .55, speed: .2 }, fatigue: 9, pace: { sprint: 12, mid: 8 } },
  { id: 'golf',      type: 'technique', name: 'Swim golf',         note: '10 x 50. Strokes plus seconds, lowest wins.', gain: { technique: .45, endurance: .2 }, fatigue: 8, pace: { mid: 7 } },
  { id: 'under15',   type: 'walls', name: '20 x 25 underwater',    note: 'Dolphin kick to 15 m, easy to the wall.',   gain: { walls: .85 }, fatigue: 12, pace: { sprint: 10 } },
  { id: 'vertical',  type: 'walls', name: 'Vertical kick',         note: '10 x 1:00 with your hands out of the water.', gain: { walls: .55, endurance: .25 }, fatigue: 13 },
  { id: 'turns',     type: 'walls', name: 'Turn circuit',          note: '30 turns, flags to flags, on the watch.',   gain: { walls: .55, technique: .2 }, fatigue: 8, pace: { mid: 8 } },
  { id: 'starts',    type: 'walls', name: 'Starts and breakouts',  note: '15 dives to 15 m.',                         gain: { walls: .45, speed: .35 }, fatigue: 9, pace: { sprint: 20 } },
  { id: 'squats',    type: 'dryland', name: 'Squats, 5 x 5',       note: 'Heavy. Stairs are cancelled tomorrow.',     gain: { speed: .5, walls: .45 }, fatigue: 18, pace: { sprint: 6 } },
  { id: 'pullups',   type: 'dryland', name: 'Weighted pull-ups',   note: '6 x 4, then medicine ball slams.',          gain: { speed: .6, endurance: .1 }, fatigue: 13, pace: { sprint: 6 } },
  { id: 'yoga',      type: 'dryland', name: 'Yoga and mobility',   note: 'Ankles finally point.',                gain: { technique: .2 }, fatigue: -5 },
  { id: 'tune',      type: 'taper', name: 'Taper tune-up',         note: 'Easy 1,500, then 4 x 15 m blast.',          gain: { speed: .2 }, fatigue: 2, pace: { sprint: 24, mid: 14, dist: 6 } },
  { id: 'rehearse',  type: 'taper', name: 'Race rehearsal',        note: 'Full warm-up, one 50 at pace, warm down.',  gain: { technique: .15 }, fatigue: 3, pace: { sprint: 16, mid: 18, dist: 14 }, conf: 9 },
];
const REST = { id: 'rest', type: 'rest', name: 'Rest day', note: 'Feet up. This is training too.', gain: {}, fatigue: -9 };
const setById = id => (id === 'rest' ? REST : SETS.find(s => s.id === id));

const MEALS = [
  { id: 'carbs',   name: 'Pasta and rice',     note: 'Glycogen for tomorrow. Practice costs less, races last longer' },
  { id: 'protein', name: 'Chicken and eggs',   note: 'Repair. Gets more out of today\'s work' },
  { id: 'fresh',   name: 'Salmon and greens',  note: 'Clears fatigue, so more sinks in overnight' },
];
const FUEL = 0.06;

const PERKS = {
  hands:     { name: 'Fast hands',      note: 'Leaves the block 0.08 s sooner' },
  kick:      { name: 'Dolphin',         note: 'Holds speed longer underwater' },
  metronome: { name: 'Metronome',       note: 'Stroke timing is 15% more forgiving' },
  closer:    { name: 'Closer',          note: 'Last length costs 15% less energy' },
  engine:    { name: 'Big engine',      note: 'Larger energy tank' },
  wind:      { name: 'Second wind',     note: 'Hits empty and gets 10% back, once a race' },
  walls:     { name: 'Wall hunter',     note: 'Turns and touches are more forgiving' },
  iron:      { name: 'Iron shoulders',  note: 'Hard practices cost 15% less fatigue' },
  gym:       { name: 'Gym rat',         note: '+20% speed from practice' },
  mileage:   { name: 'Mileage monster', note: '+20% endurance from practice' },
  healer:    { name: 'Good sleeper',    note: 'Recover 3 extra fatigue every night' },
  student:   { name: 'Student',         note: '+25% XP' },
};
const TITLES = ['Rookie', 'Walk-on', 'Lane leader', 'Scorer', 'Finalist', 'Captain', 'All-American', 'National teamer', 'Medalist', 'Legend'];

/* Choices either have fixed effects or a coin flip: [chance, win, lose]. */
const STORY = [
  { id: 'early', title: 'Extra practice', text: 'The pool is free at 5 a.m. tomorrow. {name} says they are in if you are.',
    a: ['Open the doors', { endurance: .35, fatigue: 8 }, 'Dark outside, steam on the water. Good work.'], b: ['Let them sleep', { fatigue: -9 }, 'Best nine hours of their season.'] },
  { id: 'shoulder', title: 'Shoulder twinge', text: '{name} feels a pinch at the front of the shoulder on every catch.',
    a: ['Send them to the trainer', { fatigue: -10 }, 'Bands, ice and a stern look. It settles down.'], b: ['Swim through it', [.5, { conf: 9 }, 'It loosens up and they feel bulletproof.', { fatigue: 16 }, 'It gets worse. They drag an arm around all day.']] },
  { id: 'pizza', title: 'Team dinner', text: 'The whole team is going out. There will be a pizza-eating contest, and {name} is the favorite.',
    a: ['Let them go', { conf: 11, fatigue: 5 }, 'Eleven slices. A legend at a second sport.'], b: ['Suggest a quiet night', { technique: .25 }, 'Stretching and stroke video. The hips will thank them.'] },
  { id: 'trash', title: '{rival} is talking', text: '{rival} posted a race clip with the caption "Lane 4 who?" {name} has a reply typed out.',
    a: ['Let them post it', [.55, { conf: 12 }, 'The reply gets more likes than the clip.', { conf: -8 }, 'It says "your" instead of "you\'re". Brutal.']], b: ['Take the phone away', { xp: 15 }, 'You print the post and tape it to their locker instead.'] },
  { id: 'exam', title: 'Exam tomorrow', text: '{name} has a statistics final in the morning and has opened the book once.',
    a: ['Make them study', { xp: 20, fatigue: 8 }, 'A late night, but they pass.'], b: ['Tell them to wing it', [.4, { conf: 8 }, 'Mostly multiple choice. They live.', { conf: -9 }, 'It was not multiple choice.']] },
  { id: 'ice', title: 'Recovery room', text: 'Two tubs are open. One is full of ice. {name} is looking at the other one.',
    a: ['Ice, ten minutes', { fatigue: -13 }, 'They lose feeling in their toes, then their fatigue.'], b: ['Fine, the hot tub', { fatigue: -5, conf: 6 }, 'Good stories, warm legs.'] },
  { id: 'legend', title: 'A visitor on deck', text: 'A retired Games champion is running a clinic and has time to help {name} with one thing.',
    a: ['Walls', { walls: .4 }, '"Your turn starts at the flags, not the wall."'], b: ['The catch', { technique: .4 }, '"Hold the water. Stop slapping it."'] },
  { id: 'goggles', title: 'Snapped strap', text: '{name}\'s goggles break in the middle of warm-up.',
    a: ['Swim without them', { technique: .3 }, 'Eyes shut, they feel their stroke for the first time in months.'], b: ['Borrow a pair', { conf: 4 }, 'They leak, but a teammate had their back.'] },
  { id: 'lesson', title: 'Learn-to-swim night', text: 'The local kids need one more helper in the shallow end.',
    a: ['Volunteer {name}', { conf: 11, fatigue: 4 }, 'A six-year-old floats for the first time and tells everyone who taught them.'], b: ['Send them home to rest', { fatigue: -7 }, 'Couch, blanket, early lights out.'] },
  { id: 'stroke', title: 'Rebuild the catch?', text: 'You have spotted a flaw in {name}\'s catch. Fixing it in the middle of a season is a risk.',
    a: ['Rebuild it now', { technique: .6, conf: -9 }, 'It feels awful to them. The clock says otherwise.'], b: ['Leave it alone', { conf: 7 }, 'They know their stroke. It has gotten them this far.'] },
  { id: 'race', title: 'Lane-line challenge', text: 'The fastest kid on the team wants {name} in a 50, right now. Loser does dishes.',
    a: ['Start the watch', [.55, { speed: .3, conf: 8 }, 'They win by a hand and dry nothing.', { speed: .2, conf: -6 }, 'They lose by a fingernail. So many dishes.']], b: ['Not today', { fatigue: -4 }, 'Discipline. Also, dishes avoided.'] },
  { id: 'press', title: 'Local paper', text: 'A reporter wants a quote from {name} before the big meet.',
    a: ['Let them predict a win', { conf: 11 }, 'It is the headline. No taking it back now.'], b: ['Have them credit the team', { xp: 18 }, 'Their lane mates noticed.'] },
  { id: 'sick', sick: true, title: 'Run down', text: 'Sore throat, heavy head. {name} has been digging a hole for days and their body just called it in.',
    a: ['Send them to bed. Lose the day', { fatigue: -12 }, 'They sleep fourteen hours and wake up human.', true], b: ['Train anyway', [.3, { conf: 8 }, 'Somehow it passes. Do not make a habit of it.', { fatigue: 22, conf: -10 }, 'Now they are properly sick.']] },
  { id: 'nap', title: 'Bad night', text: 'The upstairs neighbor took up drumming. {name} slept four hours.',
    a: ['Order a nap', { fatigue: -6 }, 'Twenty minutes became two hours.'], b: ['Coffee and carry on', { xp: 14, fatigue: 5 }, 'They vibrate through the main set.'] },
  { id: 'shave', late: true, title: 'Shave-down', text: 'The meet is days away. The team has clippers, razors and a speaker.',
    a: ['Tell {name} to shave down', { conf: 14 }, 'The water feels like silk. They feel fast.'], b: ['Save it for next year', { xp: 12 }, 'They hold the speaker and pick the songs.'] },
];

function newCareer(name, specialty, fiber, look) {
  const stats = { speed: 4, endurance: 4, technique: 4, walls: 4 };
  if (fiber === 'fast') { stats.speed += 1; stats.endurance -= 0.5; }
  if (fiber === 'slow') { stats.endurance += 1; stats.speed -= 0.5; }
  return upgrade({ name, specialty, fiber, look, stats, fatigue: 20, days: DAYS, season: 1, tier: 0, best: {}, medals: [0, 0, 0], champs: null });
}
/* Fills in anything an older save lacks, so existing careers carry on. */
function upgrade(c) {
  const base = { conf: 50, xp: 0, level: 1, points: 0, perks: [], perkOffer: null, phase: 'day', offer: null, today: null, fuel: 0, meal: null, mealRun: 0,
    story: null, seen: [], log: [], watch: {}, signs: null, from: null,
    pending: { speed: 0, endurance: 0, technique: 0, walls: 0 }, recent: { speed: 0, endurance: 0, technique: 0, walls: 0 }, idle: { speed: 0, endurance: 0, technique: 0, walls: 0 },
    pace: { sprint: 35, mid: 35, dist: 35 }, plan: Object.assign({}, S.DEFAULT_PLAN), rival: S.RIVALS[Math.floor(Math.random() * S.RIVALS.length)], h2h: [0, 0] };
  for (const k in base) if (c[k] === undefined) c[k] = base[k];
  c.v = 4; if (!c.offer) deal(c); if (!c.log.length) record(c); if (!c.signs) morning(c);
  if (!c.from) c.from = Object.assign({}, c.stats);
  return c;
}
const has = (c, p) => c.perks.includes(p);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* Three practices of different kinds each day. Close to the meet, taper work is always on offer. */
function deal(c) {
  let types = shuffle(['speed', 'endurance', 'technique', 'walls', 'dryland']).slice(0, 3);
  if (c.days <= 3) types[0] = 'taper';
  const old = c.offer || [];
  c.offer = types.map(t => { const all = SETS.filter(s => s.type === t), fresh = all.filter(s => !old.includes(s.id)); return shuffle(fresh.length ? fresh : all)[0].id; });
}
/* ---------- Training model ----------
   One game day stands for most of a training week, so time constants are compressed.
   Overload:           practice banks work in c.pending. It is not fitness yet.
   Supercompensation:  each night some of the bank turns into fitness, less when you are tired.
   Fitness/fatigue:    fatigue fades about 20% a night; fitness fades far more slowly (Banister).
   Specificity (SAID): you adapt to the pace you train. c.pace is readiness by race distance.
   Accommodation:      hitting the same quality day after day gives less each time.
   Interference:       heavy endurance work blunts speed work the next day.
   Reversibility:      untrained qualities fade after a grace period; top speed goes first.
   Overreaching:       living at very high fatigue makes you ill. */
const FADE = 0.80, ABSORB = 0.46;
const RESIDUAL = { speed: [3, .05], walls: [4, .035], endurance: [5, .035], technique: [8, .015] };   // [days of grace, loss per day]
const ZONES = ['sprint', 'mid', 'dist'];
const ZONE_NAME = { sprint: '50 to 100', mid: '200 to 400', dist: '800 to 1500' };
const zoneOf = dist => (dist <= 100 ? 'sprint' : dist <= 400 ? 'mid' : 'dist');

function gains(c, set) {
  const out = {};
  for (const k in set.gain) {
    let m = 1;
    if (k === 'speed') m = (c.fiber === 'fast' ? 1.5 : c.fiber === 'combo' ? 1.2 : 1) * (has(c, 'gym') ? 1.2 : 1) * (1 - 0.25 * Math.min(1, c.recent.endurance));
    if (k === 'endurance') m = (c.fiber === 'slow' ? 1.5 : c.fiber === 'combo' ? 1.2 : 1) * (has(c, 'mileage') ? 1.2 : 1);
    m /= 1 + 0.95 * c.recent[k];
    const have = c.stats[k] + c.pending[k], room = clamp((10 - have) / 6, 0, 1);
    out[k] = Math.max(0, Math.min(10 - have, set.gain[k] * 0.84 * (c.care || 1) * (c.talent || 1) * m * room * (1 - 0.5 * c.fatigue / 100)));
  }
  return out;
}
const cost = (c, set) => (set.fatigue > 0 ? Math.round(set.fatigue * 1.3 * (has(c, 'iron') ? 0.85 : 1) * (c.fuel ? 0.88 : 1)) : set.fatigue);
/* Everything a practice will do. */
const preview = (c, set) => Object.assign(gains(c, set), { fatigue: cost(c, set) }, set.conf ? { conf: set.conf } : {});

/* Bank a stimulus: work to absorb, race-pace readiness, and the memory of what was trained. */
function stimulate(c, gain, raw, pace) {
  for (const k in gain) c.pending[k] += gain[k];
  for (const k in raw) { c.recent[k] += raw[k]; if (raw[k] >= .15) c.idle[k] = 0; }
  for (const z in pace) c.pace[z] = Math.min(100, c.pace[z] + pace[z]);
}
function night(c) {
  const take = ABSORB * (1 - 0.7 * c.fatigue / 100);
  for (const k of STATS) {
    const got = c.pending[k] * take; c.pending[k] -= got; c.stats[k] = Math.min(10, c.stats[k] + got);
    c.recent[k] *= 0.5; c.idle[k]++;
    const [grace, loss] = RESIDUAL[k]; if (c.idle[k] > grace) c.stats[k] = Math.max(3, c.stats[k] - loss);
  }
  for (const z of ZONES) c.pace[z] *= 0.91;
  c.fatigue *= FADE; if (has(c, 'healer')) c.fatigue = Math.max(0, c.fatigue - 3);
  c.conf += (55 - c.conf) * 0.12;      // highs and lows both wear off
  c.days = Math.max(0, c.days - 1); record(c);
}
/* Points on the curves. In race speed, 100 fatigue costs what 45 points of fitness gives. */
const curve = c => { const fit = STATS.reduce((a, k) => a + c.stats[k], 0) * 2.5; return { fit, fat: c.fatigue, form: Math.max(0, fit - 0.45 * c.fatigue) }; };
const record = c => c.log.push(Object.assign({ day: DAYS - c.days, set: c.today ? c.today.name : null, watch: c.today ? c.today.watch : null, pulse: null }, curve(c)));

/* ---------- What a coach can see ----------
   The player never sees the model during a season, only these noisy signs of it. */
const LEGS = [[18, 'Springy'], [31, 'Good'], [45, 'Tired'], [60, 'Heavy'], [999, 'Dead']];
const MOODS = [[30, 'Doubtful'], [48, 'Quiet'], [66, 'Steady'], [84, 'Confident'], [999, 'Fearless']];
const word = (list, v) => list.find(x => v < x[0])[1];
function morning(c) {
  c.signs = { pulse: Math.round(45 + c.fatigue * 0.22 + rand(-2.5, 2.5)), legs: word(LEGS, c.fatigue + rand(-8, 8)), mood: word(MOODS, c.conf + rand(-6, 6)) };
  c.log[c.log.length - 1].pulse = c.signs.pulse;
}
/* The stopwatch: honest, but it mixes fitness, tiredness and luck. */
function watch(c, type) {
  if (type === 'rest' || type === 'dryland') return null;
  const s = c.stats, fast = type !== 'endurance' && type !== 'technique', kind = fast ? 'Fast 25' : 'Cruise 100';
  const time = fast ? 12.3 - 0.15 * s.speed - 0.06 * s.walls + 0.007 * c.fatigue + rand(-0.07, 0.07)
    : 73 - 1.1 * s.endurance - 0.5 * s.technique + 0.055 * c.fatigue + rand(-0.6, 0.6);
  const last = c.watch[kind]; c.watch[kind] = time;
  return { kind, time, diff: last === undefined ? null : time - last };
}
const EFFORT = [[0, 'Recovery'], [5, 'Easy'], [11, 'Moderate'], [16, 'Hard'], [26, 'Very hard'], [99, 'Brutal']];
const effort = set => EFFORT.find(x => set.fatigue <= x[0])[1];
const target = set => { const z = ZONES.filter(k => set.pace && set.pace[k] >= 14); return z.length === 1 ? ZONE_NAME[z[0]] + ' m' : z.length ? z.length === 3 ? 'every distance' : ZONE_NAME[z[0]].split(' ')[0] + ' to ' + ZONE_NAME[z[1]].split(' ').pop() + ' m' : ''; };

function apply(c, e) {
  for (const k in e) {
    if (STATS.includes(k)) c.stats[k] = clamp(c.stats[k] + e[k], 0, 10);
    else if (k === 'fatigue') c.fatigue = clamp(c.fatigue + e[k], 0, 100);
    else if (k === 'conf') c.conf = clamp(c.conf + e[k], 0, 100);
    else if (k === 'xp') addXp(c, e[k]);
  }
  return e;
}
const xpNeeded = level => 60 + 35 * level;
function addXp(c, n) {
  if (has(c, 'student')) n = Math.round(n * 1.25);
  c.xp += n;
  while (c.xp >= xpNeeded(c.level)) { c.xp -= xpNeeded(c.level); c.level++; c.points++; }
  return n;
}
const title = c => TITLES[Math.min(TITLES.length - 1, c.level - 1)];

function practice(c, id, xp) {
  const set = setById(id), e = preview(c, set);
  stimulate(c, gainsOnly(e), set.gain, set.pace); apply(c, { fatigue: e.fatigue, conf: e.conf || 0 }); addXp(c, id === 'rest' ? 4 : xp || 12);
  c.today = { name: set.name, gains: gainsOnly(e), watch: watch(c, set.type) }; c.phase = 'dinner';
  return e;
}
const gainsOnly = e => { const o = {}; STATS.forEach(k => { if (e[k]) o[k] = e[k]; }); return o; };
/* A dual meet takes the day's practice slot. */
function dualMeet(c, ev) {
  const e = { speed: .15, endurance: .15, technique: .15, walls: .15 };
  STATS.forEach(k => { e[k] = Math.max(0, Math.min(e[k], 10 - c.stats[k] - c.pending[k])); });
  stimulate(c, e, { speed: .2, endurance: .2, technique: .1, walls: .2 }, { [zoneOf(ev.dist)]: 30 }); apply(c, { fatigue: 12 }); c.today = { name: 'Dual meet', gains: e }; c.phase = 'dinner';
}

/* The same dinner three nights running only half works. */
const bored = (c, id) => c.meal === id && c.mealRun >= 2;
function mealEffect(c, id) {
  const m = bored(c, id) ? 0.5 : 1, e = {};
  if (id === 'carbs') e.fuel = FUEL * m;
  if (id === 'fresh') e.fatigue = -7 * m;
  if (id === 'protein') for (const k in c.today.gains) e[k] = Math.min(c.today.gains[k] * 0.3 * m, 10 - c.stats[k] - c.pending[k]);
  return e;
}
/* Dinner and the night after it. Returns whether they wake up sick. */
function eat(c, id) {
  const e = mealEffect(c, id); stimulate(c, gainsOnly(e)); apply(c, { fatigue: e.fatigue || 0 }); c.fuel = e.fuel || 0;
  c.mealRun = c.meal === id ? c.mealRun + 1 : 1; c.meal = id;
  const sick = c.fatigue > 68 && Math.random() < (c.fatigue - 62) / 45;
  night(c); c.today = null; morning(c);
  return sick;
}
function dinner(c, id) {
  const e = mealEffect(c, id), sick = eat(c, id); c.phase = 'day'; c.story = null; deal(c);
  if (sick && c.days > 0) { c.story = 'sick'; c.phase = 'story'; return e; }
  const late = c.days > 0 && c.days <= 2, pool = STORY.filter(s => !s.sick && !c.seen.includes(s.id) && !!s.late === late);
  const some = pool.length ? pool : STORY.filter(s => !s.sick && !c.seen.includes(s.id) && !s.late);
  if (c.days > 0 && some.length && Math.random() < 0.45) { const s = some[Math.floor(Math.random() * some.length)]; c.seen.push(s.id); c.story = s.id; c.phase = 'story'; }
  return e;
}
/* inTeam: the team keeps the calendar, so a day in bed is handled there. */
function choose(c, side, inTeam) {
  const s = STORY.find(x => x.id === c.story), o = s[side];
  let effect = o[1], text = o[2];
  if (Array.isArray(effect)) { const [p, win, wt, lose, lt] = effect; [effect, text] = Math.random() < p ? [win, wt] : [lose, lt]; }
  apply(c, effect); c.story = null; c.phase = 'day';
  if (o[3] && !inTeam) { night(c); morning(c); deal(c); }
  return { effect, text, bed: !!o[3] };
}

/* Everything a race needs to know about the swimmer. */
const raceOptions = (c, ev) => ({ plan: Object.assign({}, c.plan), pace: c.pace[zoneOf(ev.dist)], stats: Object.assign({}, c.stats), specialty: c.specialty, fatigue: c.fatigue, confidence: c.conf, fuel: c.fuel, perks: c.perks.slice(), nemesis: c.rival });
function afterRace(c, race, level) {
  const rows = race.results(), me = rows.find(r => r.you), them = rows.find(r => r.nemesis), id = race.ev.id, before = c.level;
  const pb = !race.dq && (!c.best[id] || me.time < c.best[id]); if (pb) c.best[id] = me.time;
  const beat = !!them && !race.dq && me.time < them.time; if (them) c.h2h[beat ? 0 : 1]++;
  const big = level === 'dual' ? 1 : 1.6;
  let xp = race.dq ? 5 : Math.round(([45, 34, 26][me.place - 1] || 16) * big) + (pb ? 8 : 0) + (beat ? 8 : 0);
  const conf = race.dq ? -10 : me.place === 1 ? 9 : me.place <= 3 ? 5 : pb ? 2 : me.place > 5 ? -5 : 0;
  xp = addXp(c, xp); apply(c, { conf });
  return { pb, beat, xp, conf, levels: c.level - before };
}

function perkOffer(c) {
  if (!c.points) return null;
  const left = Object.keys(PERKS).filter(p => !has(c, p));
  if (!left.length) { c.points = 0; return null; }
  if (!c.perkOffer) c.perkOffer = shuffle(left).slice(0, 3);
  return c.perkOffer;
}
function takePerk(c, id) { c.perks.push(id); c.points--; c.perkOffer = null; }

function nextSeason(c, won) {
  if (won && c.tier < S.TIERS.length - 1) c.tier++;
  // The off-season: absorb what is left, lose some sharpness.
  for (const k of STATS) { c.stats[k] = Math.min(10, c.stats[k] + c.pending[k] * 0.6); c.pending[k] = c.recent[k] = c.idle[k] = 0; }
  for (const z of ZONES) c.pace[z] = 35;
  c.season++; c.days = DAYS; c.fatigue = 20; c.champs = null; c.seen = []; c.fuel = 0; c.meal = null; c.mealRun = 0; c.phase = 'day'; c.log = []; c.watch = {}; c.from = Object.assign({}, c.stats); record(c); morning(c); deal(c);
}

const api = { DAYS, STATS, SETS, REST, MEALS, PERKS, STORY, TITLES, setById, newCareer, upgrade, preview, practice, dualMeet, mealEffect, bored, dinner, eat, choose, deal, shuffle,
  raceOptions, afterRace, perkOffer, takePerk, nextSeason, xpNeeded, title, addXp,
  ZONES, zoneOf, curve, night, effort, target };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Career = api;
})(typeof self !== 'undefined' ? self : this);
