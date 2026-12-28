/* One swimmer: how training, tiredness, mood and luck turn into speed. No graphics or DOM.
   The unit of time is a training week, September to March. */
(function (root) {
'use strict';
const S = typeof module !== 'undefined' && module.exports ? require('./sim.js') : root.Sim;
const { clamp, rand } = S;
const STATS = ['speed', 'endurance', 'technique', 'walls'];

/* What a group works on for a week. gain is relative at normal volume; pace is readiness by race distance; load scales the cost.
   sets: main sets to choose from, as they would be written on the board. */
const WORK = {
  base: { name: 'Aerobic base', note: 'Long repeats, short rest. Build the engine', gain: { endurance: .85, technique: .15 }, pace: { mid: 5, dist: 13 }, load: 1, sets: [
    '3 x (8 x 100) on 1:15, 1:10, 1:05 by round', '10 x 200 on 2:20, descend 1 to 5 twice', '5 x 500 on 5:40, negative split each one', '6 x 400 pull on 4:30, buoy and paddles, breathe every 5',
    '4 x 400 IM on 5:00, then 8 x 50 choice on :50', '3,000 straight, build by 1,000', '20 x 150 on 1:50, last 50 of each stroke'] },
  threshold: { name: 'Threshold', note: 'Best average on tight send-offs', gain: { endurance: .75, speed: .12 }, pace: { mid: 12, dist: 12 }, load: 1.4, grind: true, sets: [
    '30 x 100 on 1:10, best average', '3 x (5 x 200) on 2:10, one minute between rounds', '6 x 300 on 3:20, descend 1 to 3 and 4 to 6', 'T-30: swim 30 minutes for distance',
    '4 x (4 x 150) on 1:40, hold 500 pace plus 3', '12 x 200 on 2:15, odds free, evens stroke', '5 x (4 x 100) on 1:05, 100 easy between'] },
  vo2: { name: 'VO2 max', note: 'Hard 100s to 300s at max heart rate. The worst week there is', gain: { endurance: .85, speed: .22 }, pace: { mid: 17, dist: 8 }, load: 1.55, grind: true, sets: [
    '12 x 100 on 2:00, best average', '3 x (4 x 100) on 1:30 at 400 pace, 200 easy between', '6 x 200 on 4:00, best average', '5 x 300 on 5:00, all at max heart rate',
    '4 x (4 x 75) on 1:15 at 200 pace plus 1', '16 x 100 on 1:45, odds hard, evens harder', '2 x (6 x 100) on 1:40, descend to all out'] },
  pace: { name: 'Race pace', note: 'Goal speed with enough rest to hold it', gain: { speed: .4, endurance: .38, technique: .1 }, pace: { sprint: 9, mid: 18, dist: 5 }, load: 1.1, sets: [
    '30 x 50 on 1:00 at 200 pace', '4 x (4 x 50) on :50 at 200 pace, 200 easy between', '3 broken 200s from the block, 10 seconds at each 50', '20 x 100 on 1:20 at 500 pace',
    '3 x (6 x 75) on 1:15, last 25 at 100 pace', '24 x 25 on :35 at 100 pace. Miss two and get out', '6 x 100 from the block on 8:00, all out'] },
  sprint: { name: 'Speed and power', note: 'Short, fast, fully rested', gain: { speed: .75, walls: .2 }, pace: { sprint: 20, mid: 3 }, load: .72, sets: [
    '16 x 25 from the block on 2:00, all out', '12 x 25 on the power tower on 2:00', '8 x 50 from the block on 5:00, fastest average', '10 x 15 m against the cord, then 10 x 25 overspeed',
    '3 x (4 x 25) at 100 pace on :30, 300 easy between', '6 x (15 m blast, 35 easy) on 1:30, parachute', '4 broken 100s, 10 seconds at each 25'] },
  skills: { name: 'Technique and walls', note: 'Drill, underwaters, starts, turns, exchanges', gain: { technique: .62, walls: .6 }, pace: { sprint: 5, mid: 4 }, load: .62, sets: [
    '20 x 25 underwater dolphin kick with fins on :45', '16 x 50 on :55, 25 drill, 25 swim, hold stroke count', '12 starts to 15 m off the beep', '12 x 50 on 1:00, middle of the pool, fast flags to flags',
    '8 x 100 scull, drill, kick, swim by 25 on 1:45', 'Vertical kick, 12 x :30 on, :30 off', 'Relay exchanges, 10 each, on the timing pad'] },
  mix: { name: 'Mixed week', note: 'Some of everything', gain: { speed: .3, endurance: .38, technique: .18, walls: .18 }, pace: { sprint: 8, mid: 9, dist: 6 }, load: 1, sets: null },
};
const VOLUME = {
  taper:  { name: 'Taper',  yards: 16, gain: .22, pace: .8, cost: 3,  note: 'Short and sharp. For the weeks before a big meet' },
  easy:   { name: 'Easy',   yards: 26, gain: .52,  pace: .8, cost: 8,  note: 'A down week' },
  normal: { name: 'Normal', yards: 40, gain: 1,   pace: 1,  cost: 16, note: 'Sustainable' },
  heavy:  { name: 'Heavy',  yards: 56, gain: 1.35, pace: 1.1, cost: 27, note: 'Doubles most days. Not for long' },
};
const LIFT = {
  off:      { name: 'No lifting', gain: {}, cost: 0 },
  maintain: { name: 'Two lifts', gain: { speed: .1, walls: .06 }, cost: 2 },
  heavy:    { name: 'Heavy lifting', gain: { speed: .32, walls: .18 }, cost: 4.5 },
};
/* Sprinters are built for the weight room. Distance swimmers feel it for days. */
const LIFT_COST = { fast: .6, combo: 1, slow: 1.4 };
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/* The week as posted on the board. The same week always reads the same; next week rotates the sets. */
function board(plan, week, meet, group) {
  const w = WORK[plan.work], v = plan.volume, at = (k, i) => WORK[k].sets[(week * 3 + i) % WORK[k].sets.length], main = i => (plan.work === 'mix' ? at(['threshold', 'sprint', 'skills', 'pace', 'base'][i % 5], i) : at(plan.work, i));
  const lift = { off: '', maintain: 'Mon Fri', heavy: 'Mon Wed Fri' }[plan.lift];
  const sharp = ['1,500 easy, 8 x 25 build on :40', '4 x 50 at race pace on 3:00', '1,200 easy, 6 x 15 m from the block', 'Broken 100 at goal pace, long warm-down', 'Warm-up as on meet day, 2 x 25 fast'];
  const rows = DAYS.map((day, i) => {
    let set = v === 'taper' ? sharp[i % 5] : i === 2 && plan.work !== 'skills' ? at('skills', 0) : i === 4 && (plan.work === 'base' || WORK[plan.work].grind) ? at('sprint', 1) : main(i > 2 ? i - 1 : i);
    if (i === 5) set = meet ? 'Meet' : v === 'taper' ? 'Off' : v === 'easy' ? 'Off' : main(4);
    return { day, set, lift: lift.includes(day), am: v === 'heavy' && i % 2 === 0 ? 'Morning: 3,500 aerobic' : v === 'normal' && i === 1 ? 'Morning: 3,000 kick and pull' : '' };
  });
  return { rows, yards: Math.round(VOLUME[v].yards * ({ sprint: .65, dist: 1.2 }[group] || 1)) * 1000 };
}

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
  healer:    { name: 'Good sleeper',    note: 'Recovers a little extra every week' },
  student:   { name: 'Student',         note: '+25% XP' },
};
const TITLES = ['Rookie', 'Walk-on', 'Lane leader', 'Scorer', 'Finalist', 'Captain', 'All-American', 'National teamer', 'Medalist', 'Legend'];

const STORY = [
  { id: 'early', title: 'Extra practice', text: 'The pool is free at 5 a.m. all week. {name} says they are in if you are.',
    a: ['Open the doors', { endurance: .35, fatigue: 8 }, 'Dark outside, steam on the water. Good work.'], b: ['Let them sleep', { fatigue: -9 }, 'Best nine hours of their season.'] },
  { id: 'shoulder', title: 'Shoulder twinge', text: '{name} feels a pinch at the front of the shoulder on every catch.',
    a: ['Send them to the trainer', { fatigue: -10 }, 'Bands, ice and a stern look. It settles down.'], b: ['Swim through it', [.5, { conf: 9 }, 'It loosens up and they feel bulletproof.', { fatigue: 16 }, 'It gets worse. They drag an arm around all day.']] },
  { id: 'pizza', title: 'Team dinner', text: 'The whole team is going out. There will be a pizza-eating contest, and {name} is the favorite.',
    a: ['Let them go', { conf: 11, fatigue: 5 }, 'Eleven slices. A legend at a second sport.'], b: ['Suggest a quiet night', { technique: .25 }, 'Stretching and stroke video. The hips will thank them.'] },
  { id: 'trash', title: '{rival} is talking', text: '{rival} posted a race clip with the caption "Lane 4 who?" {name} has a reply typed out.',
    a: ['Let them post it', [.55, { conf: 12 }, 'The reply gets more likes than the clip.', { conf: -8 }, 'It says "your" instead of "you\'re". Brutal.']], b: ['Take the phone away', { xp: 15 }, 'You print the post and tape it to their locker instead.'] },
  { id: 'exam', finals: true, title: 'Finals', text: '{name} has a statistics final in the morning and has opened the book once.',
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
  { id: 'sick', sick: true, title: 'Run down', text: 'Sore throat, heavy head. {name} has been digging a hole for weeks and their body just called it in.',
    a: ['Send them to bed. Lose the week', { fatigue: -12 }, 'Four days of sleep and soup. They come back human.', true], b: ['Train anyway', [.3, { conf: 8 }, 'Somehow it passes. Do not make a habit of it.', { fatigue: 22, conf: -10 }, 'Now they are properly sick.']] },
  { id: 'nap', title: 'Bad night', text: 'The upstairs neighbor took up drumming. {name} has slept four hours a night this week.',
    a: ['Order a nap', { fatigue: -6 }, 'Twenty minutes became two hours.'], b: ['Coffee and carry on', { xp: 14, fatigue: 5 }, 'They vibrate through the main set.'] },
  { id: 'shave', late: true, title: 'Shave-down', text: 'Conference is this week. The team has clippers, razors and a speaker.',
    a: ['Tell {name} to shave down', { conf: 14 }, 'The water feels like silk. They feel fast.'], b: ['Save it for next year', { xp: 12 }, 'They hold the speaker and pick the songs.'] },
];


const AIM = { fast: 'sprint', combo: 'mid', slow: 'dist' };
const zero = () => ({ speed: 0, endurance: 0, technique: 0, walls: 0 });
function newSwimmer(o) {
  const stats = { speed: 4, endurance: 4, technique: 4, walls: 4 };
  if (o.fiber === 'fast') { stats.speed += 1; stats.endurance -= .5; }
  if (o.fiber === 'slow') { stats.endurance += 1; stats.speed -= .5; }
  if (o.lift) for (const k of STATS) stats[k] = clamp(stats[k] + o.lift + rand(-.35, .35), 3, 9.5);
  return fresh({ name: o.name, specialty: o.specialty, fiber: o.fiber, look: o.look, stats, talent: o.talent || 1, year: o.year || 1, group: AIM[o.fiber],
    xp: 0, level: 1, points: 0, perks: [], perkOffer: null, conf: 50, best: {}, medals: [0, 0, 0] });
}
/* Everything that starts over in September. */
function fresh(c) {
  Object.assign(c, { fatigue: 12, pending: zero(), recent: zero(), idle: zero(), pace: { sprint: 25, mid: 25, dist: 25 }, bed: false, cuts: {}, tests: [], from: Object.assign({}, c.stats) });
  c.load = { swim: 12, lift: 0, race: 0, life: 0 };
  c.log = [Object.assign({ week: 0, what: null }, curve(c))]; morning(c); return c;
}
const has = (c, p) => c.perks.includes(p);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ---------- Training model ----------
   Overload:           a week banks work in c.pending. It is not fitness yet.
   Supercompensation:  each week some of the bank turns into fitness, less when you are tired.
   Fitness/fatigue:    about a third of fatigue clears each week; fitness fades far more slowly (Banister). Hence two or three weeks of taper.
   Specificity (SAID): you adapt to the pace you train. c.pace is readiness by race distance.
   Accommodation:      the same work week after week gives less each time.
   Interference:       heavy endurance work blunts speed work.
   Reversibility:      untrained qualities fade after a grace period; top speed goes first.
   Overreaching:       living at very high fatigue makes you ill. */
const FADE = 0.68, ABSORB = 0.46, RATE = 0.36;
const RESIDUAL = { speed: [3, .08], walls: [5, .05], endurance: [4, .07], technique: [8, .02] };   // [weeks of grace, loss per week]
const ZONES = ['sprint', 'mid', 'dist'];
const zoneOf = dist => (dist <= 100 ? 'sprint' : dist <= 500 ? 'mid' : 'dist');

/* extra: { gain, cost } multipliers for the week, e.g. finals or the training trip. care: how much coaching they get. */
function trainWeek(c, plan, care, extra) {
  const w = WORK[plan.work], v = VOLUME[plan.volume], l = LIFT[plan.lift], raw = {}, got = {};
  const x = Object.assign({ gain: 1, cost: 1 }, extra);
  for (const k of STATS) { const n = ((w.gain[k] || 0) * v.gain + (l.gain[k] || 0)) * x.gain; if (n) raw[k] = n; }
  for (const k in raw) {
    let m = 1;
    if (k === 'speed') m = (c.fiber === 'fast' ? 1.4 : c.fiber === 'combo' ? 1.15 : 1) * (has(c, 'gym') ? 1.2 : 1) * (1 - .25 * Math.min(1, c.recent.endurance));
    if (k === 'endurance') m = (c.fiber === 'slow' ? 1.4 : c.fiber === 'combo' ? 1.15 : 1) * (has(c, 'mileage') ? 1.2 : 1);
    m /= 1 + .8 * c.recent[k];
    const have = c.stats[k] + c.pending[k], room = clamp((10 - have) / 6, 0, 1);
    got[k] = clamp(raw[k] * RATE * care * c.talent * m * room * (1 - .5 * c.fatigue / 100), 0, 10 - have);
  }
  for (const k in got) c.pending[k] += got[k];
  for (const k in raw) { c.recent[k] += raw[k]; if (raw[k] >= .1) c.idle[k] = 0; }
  for (const z in w.pace) c.pace[z] = Math.min(100, c.pace[z] + w.pace[z] * v.pace * x.gain);
  const tough = x.cost * (has(c, 'iron') ? .85 : 1); tire(c, v.cost * w.load * tough, w.grind ? 'grind' : 'swim'); tire(c, l.cost * LIFT_COST[c.fiber] * tough, 'lift');
  addXp(c, 6);
  return got;
}
/* All fatigue goes through here, so the game can say where it came from. c.load always adds up to c.fatigue. */
function tire(c, n, from) {
  if (!c.load) c.load = { swim: c.fatigue, lift: 0, race: 0, life: 0 };   // saves from before this was tracked
  const old = c.fatigue; c.fatigue = clamp(old + n, 0, 100);
  if (n > 0) c.load[from] = (c.load[from] || 0) + c.fatigue - old; else for (const k in c.load) c.load[k] *= old ? c.fatigue / old : 0;
}
function rest(c) { tire(c, -6); }
/* Sunday: absorb, recover, lose what was neglected. Returns whether they come down sick. */
function settle(c, week, what) {
  const sick = c.fatigue > 62 && Math.random() < (c.fatigue - 58) / 70;
  const take = ABSORB * (1 - .7 * c.fatigue / 100);
  for (const k of STATS) {
    const got = c.pending[k] * take; c.pending[k] -= got; c.stats[k] = Math.min(10, c.stats[k] + got);
    c.recent[k] *= .5; c.idle[k]++;
    const [grace, loss] = RESIDUAL[k]; if (c.idle[k] > grace) c.stats[k] = Math.max(3, c.stats[k] - loss);
  }
  for (const z of ZONES) c.pace[z] *= .86;
  tire(c, c.fatigue * (FADE - 1) - (has(c, 'healer') ? 3 : 0)); c.conf += (55 - c.conf) * .15;
  c.log.push(Object.assign({ week, what, load: Object.assign({}, c.load) }, curve(c))); morning(c);
  return sick;
}
/* Points on the curves. */
function curve(c) { const fit = STATS.reduce((a, k) => a + c.stats[k], 0) * 2.5; return { fit, fat: c.fatigue, form: Math.max(0, fit - .6 * c.fatigue) }; }

/* ---------- What a coach can see: noisy signs, never the model ---------- */
const LEGS = [[14, 'Springy'], [27, 'Good'], [42, 'Tired'], [57, 'Heavy'], [999, 'Dead']];
const MOODS = [[30, 'Doubtful'], [48, 'Quiet'], [66, 'Steady'], [84, 'Confident'], [999, 'Fearless']];
const word = (list, v) => list.find(x => v < x[0])[1];
function morning(c) {
  c.signs = { pulse: Math.round(45 + c.fatigue * .24 + rand(-2, 2)), legs: word(LEGS, c.fatigue + rand(-6, 6)), mood: word(MOODS, c.conf + rand(-6, 6)) };
}
/* A test set each week, by group. Honest, but it mixes fitness, tiredness and luck. */
const TEST = { sprint: '50 from a dive', mid: '10 x 100 average', dist: 'T-30 pace per 100' };
function testSet(c, week) {
  const s = c.stats, f = c.fatigue, z = c.group;
  const time = z === 'sprint' ? 24.4 - .23 * s.speed - .09 * s.walls + .016 * f + rand(-.12, .12)
    : z === 'mid' ? 64 - .6 * s.endurance - .35 * s.speed - .25 * s.technique + .05 * f + rand(-.35, .35) : 67 - s.endurance - .35 * s.technique + .05 * f + rand(-.35, .35);
  const same = c.tests.filter(t => t.kind === z), last = same[same.length - 1];
  c.tests.push({ week, kind: z, time, diff: last ? time - last.time : null });
}

function apply(c, e) {
  for (const k in e) {
    if (STATS.includes(k)) c.stats[k] = clamp(c.stats[k] + e[k] * .5, 0, 10);
    else if (k === 'fatigue') tire(c, e[k], 'life');
    else if (k === 'conf') c.conf = clamp(c.conf + e[k], 0, 100);
    else if (k === 'xp') addXp(c, e[k]);
  }
}
const xpNeeded = level => 100 + 60 * level;
function addXp(c, n) {
  if (has(c, 'student')) n = Math.round(n * 1.25);
  c.xp += n;
  while (c.xp >= xpNeeded(c.level)) { c.xp -= xpNeeded(c.level); c.level++; c.points++; }
  return n;
}
const title = c => TITLES[Math.min(TITLES.length - 1, c.level - 1)];
function choose(c, id, side) {
  const o = STORY.find(x => x.id === id)[side]; let effect = o[1], text = o[2];
  if (Array.isArray(effect)) { const [p, win, wt, lose, lt] = effect; [effect, text] = Math.random() < p ? [win, wt] : [lose, lt]; }
  apply(c, effect); if (o[3]) c.bed = true; morning(c); return { effect, text };
}
/* Everything a race needs to know about the swimmer. */
const raceOptions = (c, ev) => ({ pace: c.pace[zoneOf(ev.dist)], stats: Object.assign({}, c.stats), specialty: c.specialty, fatigue: c.fatigue, confidence: c.conf, perks: c.perks.slice() });

/* ---------- Plain words about a swimmer ---------- */
const NOUN = { Freestyle: 'freestyler', Butterfly: 'butterflyer', Backstroke: 'backstroker', Breaststroke: 'breaststroker', 'Individual Medley': 'IMer' };
function kind(c) {
  const i = ['fast', 'combo', 'slow'].indexOf(c.fiber), lead = c.specialty === 'Freestyle' ? ['Sprint', 'Middle-distance', 'Distance'] : c.specialty === 'Individual Medley' ? ['200', '200 and 400', '400'] : ['100', '100 and 200', '200'];
  return lead[i] + ' ' + NOUN[c.specialty];
}
const RESPONDS = { fast: 'Speed work pays off quickest and heavy lifting barely dents them. Endurance comes slowly.', combo: 'Responds a little better than most to both speed and endurance work.', slow: 'Endurance work pays off quickest. Speed comes slowly, and heavy lifting wears them down.' };
/* Best and worst quality next to their teammates, without the numbers. A whole team gets fit together, so raw values would make everyone sound alike. */
function shape(c, team) { const d = k => c.stats[k] - team.reduce((a, x) => a + x.stats[k], 0) / team.length, s = STATS.slice().sort((a, b) => d(b) - d(a)); return { best: s[0], worst: s[3], even: d(s[0]) - d(s[3]) < .5 }; }
/* Shares of the fatigue they carry, largest first. */
function causes(load) { const sum = load ? Object.values(load).reduce((a, b) => a + b, 0) : 0; return sum < 1 ? [] : Object.entries(load).map(([k, v]) => [k, v / sum]).filter(x => x[1] > .03).sort((a, b) => b[1] - a[1]); }
const list = a => (a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0]);
/* Did they peak for the meet in week `end`, and if not, why? Early fall does not count: everyone is fresh in September. */
function verdict(c, end) {
  const L = c.log, at = L[Math.min(end, L.length - 1)], run = L.slice(Math.min(10, at.week), at.week + 1), peak = run.reduce((a, b) => (b.form > a.form ? b : a)), top = run.reduce((a, b) => (b.fit > a.fit ? b : a));
  const recent = L.slice(Math.max(1, at.week - 5), at.week + 1), is = v => recent.filter(d => (d.what || '').endsWith(', ' + v)).map(d => d.week), heavy = is('heavy'), sick = recent.filter(d => d.what === 'Sick').map(d => d.week);
  let taper = 0; while (at.week - taper > 0 && /, (taper|easy)$|^Sick$/.test(L[at.week - taper].what || '')) taper++;
  const weeks = a => `week${a.length > 1 ? 's' : ''} ${list(a)}`, down = taper ? `${taper} light week${taper > 1 ? 's' : ''}` : 'No light weeks';
  const lostFit = top.fit - at.fit, extra = .6 * (at.fat - peak.fat), src = causes(at.load).filter(x => x[0] !== 'swim' && x[1] > .25)[0];
  if (at.fat > 28 || (peak.form - at.form > 1.5 && extra >= lostFit)) {
    const why = [`${down} before the meet${taper ? ' was not enough' : ''}.`];
    if (heavy.length) why.push(`Heavy yardage in ${weeks(heavy)} was still in their legs.`);
    if (src) why.push({ grind: 'Most of it was threshold and VO2 work.', lift: 'A lot of it was the weight room.', race: 'A lot of it was racing.', life: 'A lot of it came from outside the pool.' }[src[0]]);
    return { on: false, word: 'Too tired', week: peak.week, why: why.join(' ') };
  }
  if (peak.form - at.form > 1.5 || (taper > 4 && lostFit > 2)) return { on: false, word: 'Lost fitness', week: peak.week, why: `${sick.length ? `Sick in ${weeks(sick)}. ` : ''}${taper > 3 ? `${down} was too long a rest.` : 'The work stopped building them.'} Fitness was best in week ${top.week}.` };
  if (sick.length && taper && sick.includes(at.week - taper + 1)) return { on: true, word: 'Peaked', week: at.week, why: `Lucky timing: sick in ${weeks(sick)}, and the time off rested them.` };
  return { on: true, word: 'Peaked', week: at.week, why: `${taper ? `${down} cleared the fatigue` : 'They arrived fresh'} and fitness held.` };
}

function perkOffer(c) {
  if (!c.points) return null;
  const left = Object.keys(PERKS).filter(p => !has(c, p));
  if (!left.length) { c.points = 0; return null; }
  if (!c.perkOffer) c.perkOffer = shuffle(left).slice(0, 3);
  return c.perkOffer;
}
function takePerk(c, id) { c.perks.push(id); c.points--; c.perkOffer = null; }
/* The summer: absorb what is left, then start again. */
/* end: the week of the big meet. */
function summer(c, end) { if (end) c.last = verdict(c, end); for (const k of STATS) c.stats[k] = Math.min(10, c.stats[k] + c.pending[k] * .6); c.year++; return fresh(c); }

const api = { STATS, WORK, VOLUME, LIFT, TEST, PERKS, STORY, TITLES, ZONES, AIM, zoneOf, board, newSwimmer, fresh, trainWeek, rest, settle, curve, morning, testSet, apply, choose, addXp, xpNeeded, title, raceOptions, perkOffer, takePerk, summer, tire, kind, RESPONDS, shape, causes, verdict, shuffle };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Career = api;
})(typeof self !== 'undefined' ? self : this);
