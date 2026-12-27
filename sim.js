/* Race engine and season rules. No graphics here, so it runs in Node for tests. */
(function (root) {
'use strict';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);

/* par: the time the best possible swimmer with perfect execution just beats (seconds).
   lengths: how many lengths you actually swim. mult: real lengths each one stands for.
   rate: how much faster than real life the race plays. */
const EVENTS = [
  { id: 'free50',    stroke: 'Freestyle',         dist: 50,   par: 20.9,  lengths: 1,  mult: 1, rate: 1.15 },
  { id: 'free100',   stroke: 'Freestyle',         dist: 100,  par: 46.4,  lengths: 2,  mult: 1, rate: 1.5 },
  { id: 'free200',   stroke: 'Freestyle',         dist: 200,  par: 102.0, lengths: 4,  mult: 1, rate: 2 },
  { id: 'free400',   stroke: 'Freestyle',         dist: 400,  par: 220.0, lengths: 4,  mult: 2, rate: 2 },
  { id: 'free800',   stroke: 'Freestyle',         dist: 800,  par: 452.0, lengths: 8,  mult: 2, rate: 2.8 },
  { id: 'free1500',  stroke: 'Freestyle',         dist: 1500, par: 871.0, lengths: 10, mult: 3, rate: 2.9 },
  { id: 'fly100',    stroke: 'Butterfly',         dist: 100,  par: 49.5,  lengths: 2,  mult: 1, rate: 1.5 },
  { id: 'fly200',    stroke: 'Butterfly',         dist: 200,  par: 110.3, lengths: 4,  mult: 1, rate: 2 },
  { id: 'back100',   stroke: 'Backstroke',        dist: 100,  par: 51.6,  lengths: 2,  mult: 1, rate: 1.5 },
  { id: 'back200',   stroke: 'Backstroke',        dist: 200,  par: 111.9, lengths: 4,  mult: 1, rate: 2 },
  { id: 'breast100', stroke: 'Breaststroke',      dist: 100,  par: 56.9,  lengths: 2,  mult: 1, rate: 1.6 },
  { id: 'breast200', stroke: 'Breaststroke',      dist: 200,  par: 125.5, lengths: 4,  mult: 1, rate: 2.1 },
  { id: 'im200',     stroke: 'Individual Medley', dist: 200,  par: 112.7, lengths: 4,  mult: 1, rate: 2 },
  { id: 'im400',     stroke: 'Individual Medley', dist: 400,  par: 242.5, lengths: 4,  mult: 2, rate: 2 },
];
const STROKES = ['Freestyle', 'Butterfly', 'Backstroke', 'Breaststroke', 'Individual Medley'];
const IM_ORDER = ['Butterfly', 'Backstroke', 'Breaststroke', 'Freestyle'];
const IM_SPEED = [1.07, 0.98, 0.87, 1.10];

const GEARS = ['Easy', 'Cruise', 'Race', 'Sprint'];
const GEAR_SPEED = [0.93, 0.965, 1.0, 1.04];
const GEAR_COST = [0.55, 0.78, 1.0, 1.55];
/* Seconds between strokes. Alternating strokes count each arm. */
const TEMPO = {
  Freestyle: [0.74, 0.64, 0.55, 0.47],
  Backstroke: [0.76, 0.66, 0.57, 0.49],
  Butterfly: [1.08, 0.95, 0.83, 0.73],
  Breaststroke: [1.2, 1.06, 0.93, 0.82],
};
const SPEED_WEIGHT = { 50: 0.9, 100: 0.75, 200: 0.5, 400: 0.3, 800: 0.15, 1500: 0.05 };
const TANK_SCALE = { 50: 0.62, 100: 0.84 };
const WALL_IDEAL = 0.30;   // ideal real seconds before the wall to hit a turn or finish
const AIR = 3.2;           // metres of dive before entry
const LIMIT = 15;          // surfacing rule

/* Fastest and slowest rival as a multiple of par. */
const LEVELS = {
  dual:       { name: 'Dual meet',                fast: 1.105, slow: 1.20 },
  conference: { name: 'Conference Championships', fast: 1.072, slow: 1.15 },
  nationals:  { name: 'National Championships',   fast: 1.048, slow: 1.105 },
  worlds:     { name: 'World Championships',      fast: 1.030, slow: 1.075 },
  games:      { name: 'The Games',                fast: 1.018, slow: 1.055 },
};
const TIERS = ['conference', 'nationals', 'worlds', 'games'];
const RIVALS = ['K. Okafor', 'M. Lindqvist', 'T. Baptiste', 'J. Moreau', 'R. Tanaka', 'D. Whitlock', 'A. Ferreira',
  'S. Kowalski', 'C. Mbeki', 'L. Hargrove', 'P. Novak', 'E. Castellano', 'N. Achterberg', 'B. Fontaine', 'O. Rahimi', 'W. Delacroix'];

const MAX_STATS = { speed: 10, endurance: 10, technique: 10, walls: 10 };

function rating(stats, ev, specialty) {
  const w = SPEED_WEIGHT[ev.dist];
  return w * stats.speed + (1 - w) * stats.endurance + (specialty === ev.stroke ? 1 : 0);
}

class Race {
  constructor(o) {
    this.ev = typeof o.event === 'string' ? EVENTS.find(e => e.id === o.event) : o.event;
    this.stats = o.stats; this.specialty = o.specialty; this.fatigue = o.fatigue || 0;
    const ev = this.ev;
    this.total = ev.lengths * 50;
    const k = o.k || calibration(ev);
    this.V = k * this.total / (ev.par / ev.mult)
      * (0.90 + 0.01 * rating(this.stats, ev, this.specialty)) * (1 - 0.03 * this.fatigue / 100);
    this.capacity = 0.86 + 0.022 * this.stats.endurance - 0.10 * this.fatigue / 100;
    this.energy = 1;
    this.d = 0; this.v = 0; this.t = 0;       // pool metres, pool m/s, pool seconds since the gun
    this.state = 'set'; this.gear = 2; this.drive = 0;
    this.phase = 0; this.strokes = 0; this.lastSide = null; this.streak = 0; this.perfects = 0;
    this.quality = 1; this.wallPress = null; this.dwell = 0;
    this.reaction = null; this.splits = []; this.dq = null; this.finish = null;
    this.events = [];
    this.rivals = o.level ? makeRivals(this.ev, LEVELS[o.level]) : [];
  }
  get lap() { return Math.min(this.ev.lengths - 1, Math.floor(this.d / 50)); }
  get x() { return this.d - this.lap * 50; }
  get remaining() { return 50 - this.x; }
  get lastLap() { return this.lap === this.ev.lengths - 1; }
  strokeAt(lap) { return this.ev.stroke === 'Individual Medley' ? IM_ORDER[lap] : this.ev.stroke; }
  get stroke() { return this.strokeAt(this.lap); }
  get alternating() { return this.stroke === 'Freestyle' || this.stroke === 'Backstroke'; }
  get nextSide() { return this.lastSide === 'L' ? 'R' : 'L'; }
  get tempo() { return TEMPO[this.stroke][this.gear]; }
  get clock() { return (this.finish ?? this.t) * this.ev.mult; }
  get base() { return this.V * (this.ev.stroke === 'Individual Medley' ? IM_SPEED[this.lap] : 1); }
  /* Half-width of the good zone as a share of the stroke; shrinks when the tank runs low. */
  get window() { return (0.17 + 0.011 * this.stats.technique) * (this.energy < 0.2 ? 0.65 + 1.75 * this.energy : 1); }
  get kickSpeed() { return this.base * (0.86 + 0.014 * this.stats.walls); }
  get timeToWall() { return this.remaining / Math.max(0.3, this.v * this.ev.rate); }
  get swimSpeed() {
    const fade = 1 - 0.22 * clamp((0.15 - this.energy) / 0.15, 0, 1);
    return this.base * GEAR_SPEED[this.gear] * fade * (0.72 + 0.28 * this.drive);
  }
  emit(type, data) { this.events.push(Object.assign({ type }, data)); }
  drain() { const e = this.events; this.events = []; return e; }

  launch(reaction) {
    if (this.state !== 'set') return;
    this.reaction = reaction; this.state = 'block'; this.dwell = Math.max(0, reaction - this.t);
  }
  shiftGear(n) { this.gear = clamp(this.gear + n, 0, 3); }

  pressStroke(side) {
    if (this.state === 'under') return this.breakout(side);
    if (this.state !== 'swim' || this.wallPress !== null) return null;
    const w = this.window, off = this.phase - 1, a = Math.abs(off);
    let q, label;
    if (this.alternating && side === this.lastSide) { q = 0.3; label = 'Wrong arm'; }
    else if (a <= w * 0.42) { q = 1; label = 'Perfect'; }
    else if (a <= w) { q = 0.88; label = 'Good'; }
    else if (off < 0) { q = 0.3; label = 'Too early'; }
    else { q = 0.55; label = 'Late'; }
    if (q === 1) { this.streak++; this.perfects++; } else if (q < 0.8) this.streak = 0;
    this.drive += (q - this.drive) * 0.42;
    if (q < 0.5) this.energy = Math.max(0, this.energy - 0.008);
    this.lastSide = side; this.strokes++; this.phase = 0;
    this.emit('stroke', { q, label, side });
    return label;
  }
  breakout(side) {
    if (this.x < (this.lap ? 3 : AIR + 1.5)) return null;
    this.state = 'swim'; this.phase = 0; this.lastSide = side || 'L'; this.drive = 0.92; this.strokes++;
    this.emit('breakout', { x: this.x });
    return 'Breakout';
  }
  /* The action button: turn or touch. Ignored until the wall is close. */
  pressWall() {
    if (this.state === 'under') return this.breakout();
    if (this.state !== 'swim' || this.wallPress !== null || this.timeToWall > 1.0) return null;
    const err = Math.abs(this.timeToWall - WALL_IDEAL);
    const q = err < 0.07 ? 1 : err < 0.15 ? 0.85 : err < 0.3 ? 0.6 : 0.3;
    this.wallPress = q;
    const label = q === 1 ? 'Perfect' : q > 0.8 ? 'Good' : this.timeToWall > WALL_IDEAL ? 'Too early' : 'Late';
    this.emit('wall', { q, label, finish: this.lastLap });
    return label;
  }

  step(dtReal) {
    if (this.state === 'set' || this.state === 'out') return;
    const dt = dtReal * this.ev.rate;
    this.t += dt;
    if (this.state === 'done') return;
    if (this.state === 'block') {
      this.dwell -= dt;
      if (this.dwell <= 0) { this.state = 'air'; this.v = this.base * 1.95; this.emit('dive'); }
      return;
    }
    if (this.state === 'turn') {
      this.dwell -= dt;
      if (this.dwell <= 0) {
        this.state = 'under'; this.v = this.base * 1.6 * (0.82 + 0.18 * this.quality); this.emit('push');
      }
      return;
    }
    const lap = this.lap;
    if (this.state === 'air') {
      if (this.x >= AIR) { this.state = 'under'; this.emit('entry'); }
    } else if (this.state === 'under') {
      this.v += (this.kickSpeed - this.v) * (1 - Math.exp(-0.85 * dt));
      this.useEnergy(0.8, dt);
      if (this.stroke === 'Breaststroke') { if (this.x > 13.5) this.breakout(); }
      else if (this.x > LIMIT) { this.dq = 'Surfaced past 15 m'; this.state = 'out'; this.emit('dq'); return; }
    } else if (this.state === 'swim') {
      this.phase += dtReal / this.tempo;
      if (this.phase > 1.45) this.drive = Math.max(0, this.drive - dtReal * 0.9);
      let target = this.swimSpeed;
      if (this.wallPress !== null) target *= this.lastLap ? 0.75 + 0.6 * this.wallPress : 0.8 + 0.25 * this.wallPress;
      this.v += (target - this.v) * (1 - Math.exp(-3.2 * dt));
      this.useEnergy(GEAR_COST[this.gear], dt);
    }
    const edge = (lap + 1) * 50, next = this.d + this.v * dt;
    if (next < edge) { this.d = next; return; }
    const at = this.t - (next - edge) / this.v;     // exact touch time, not the frame's
    this.splits.push(at);
    this.quality = this.wallPress ?? 0.35;
    if (this.lastLap) {
      this.d = this.total; this.finish = at; this.v = 0; this.state = 'done'; this.emit('finish');
    } else {
      this.d = edge; this.state = 'turn'; this.phase = 0; this.v = 0;
      this.dwell = 0.3 + 0.55 * (1 - this.quality); this.emit('turn', { q: this.quality });
    }
    this.wallPress = null;
  }
  useEnergy(cost, dt) {
    const share = this.v * dt / this.total;
    this.energy = Math.max(0, this.energy - share * cost * (TANK_SCALE[this.ev.dist] || 1) / this.capacity);
  }

  standings() {
    const rows = this.rivals.map(r => ({ name: r.name, lane: r.lane, d: r.distance(this.t), time: r.time * this.ev.mult, done: this.t >= r.time }));
    rows.push({ you: true, lane: 4, d: this.d, time: this.finish === null ? Infinity : this.finish * this.ev.mult, done: this.finish !== null, dq: this.dq });
    return rows.sort((a, b) => (a.dq ? 1 : 0) - (b.dq ? 1 : 0) || b.done - a.done || (a.done ? a.time - b.time : b.d - a.d));
  }
  results() {
    const rows = this.rivals.map(r => ({ name: r.name, lane: r.lane, time: r.time * this.ev.mult }));
    rows.push({ you: true, lane: 4, time: this.dq ? Infinity : this.finish * this.ev.mult, dq: this.dq });
    rows.sort((a, b) => a.time - b.time);
    rows.forEach((r, i) => { r.place = r.dq ? null : i + 1; });
    return rows;
  }
}

/* A rival is a finish time plus a pacing style, so results never depend on frame rate. */
class Rival {
  constructor(ev, time, lane, name) {
    this.time = time / ev.mult; this.lane = lane; this.name = name;
    this.reaction = rand(0.61, 0.76); this.under = rand(8.5, 13); this.offset = Math.random();
    const style = rand(-0.03, 0.05), n = ev.lengths, w = [];
    for (let i = 0; i < n; i++) {
      let s = ev.stroke === 'Individual Medley' ? 1 / IM_SPEED[i] : 1;
      if (n > 1) s *= 1 + style * (i / (n - 1) - 0.5);
      if (i === 0 && n > 1) s *= 0.95;
      w.push(s);
    }
    const sum = w.reduce((a, b) => a + b), swim = this.time - this.reaction;
    this.marks = [this.reaction];
    w.forEach(s => this.marks.push(this.marks[this.marks.length - 1] + swim * s / sum));
    this.marks[n] = this.time;
  }
  distance(t) {
    const m = this.marks, n = m.length - 1;
    if (t <= m[0]) return 0;
    if (t >= m[n]) return n * 50;
    let i = 0; while (t >= m[i + 1]) i++;
    const f = (t - m[i]) / (m[i + 1] - m[i]), b = i === 0 ? 0.24 : 0.15;
    return (i + f + b * f * (1 - f) * (1 - f)) * 50;
  }
}
function makeRivals(ev, level) {
  const names = RIVALS.slice().sort(() => Math.random() - 0.5);
  /* Fastest seeds swim beside you, as in a real final. */
  return [5, 3, 6, 2, 7, 1, 8].map((lane, i) => {
    const f = level.fast + (level.slow - level.fast) * i / 6 + rand(-0.006, 0.006);
    return new Rival(ev, ev.par * f, lane, names[i]);
  });
}

/* Computer swimmer. err is timing noise in stroke-widths: 0 is perfect. */
function autopilot(race, err, dt, plan) {
  if (race.state === 'under') {
    const limit = race.stroke === 'Breaststroke' ? 13 : 14.2;
    if (race.x > limit || (race.x > 5 && race.v < race.base * 0.985)) race.breakout();
  } else if (race.state === 'swim') {
    const left = 1 - race.d / race.total;
    race.gear = plan !== undefined ? plan : left * GEAR_COST[3] * (TANK_SCALE[race.ev.dist] || 1) / race.capacity < race.energy ? 3 : 2;
    if (race._aim === undefined) race._aim = 1 + rand(-err, err);
    if (race._wall === undefined) race._wall = WALL_IDEAL + rand(-err, err) * 0.6;
    if (race.wallPress === null && race.timeToWall <= race._wall) { race.pressWall(); race._wall = undefined; }
    else if (race.phase >= race._aim) { race.pressStroke(race.nextSide); race._aim = undefined; }
  }
}
function simulate(opts, err, plan) {
  const r = new Race(opts), dt = 1 / 120;
  r.launch(0.62 + (err || 0) * 0.4);
  for (let i = 0; i < 120 * 400 && r.finish === null && !r.dq; i++) { autopilot(r, err || 0, dt, plan); r.step(dt); }
  return r;
}

/* Solve each event's base speed so a maxed specialist swimming perfectly goes just under par. */
const cache = {};
function calibration(ev) {
  if (cache[ev.id]) return cache[ev.id];
  let lo = 0.6, hi = 1.4;
  for (let i = 0; i < 14; i++) {
    const k = (lo + hi) / 2;
    const r = simulate({ event: ev, stats: MAX_STATS, specialty: ev.stroke, k }, 0);
    if (r.finish !== null && r.finish * ev.mult < ev.par * 0.995) hi = k; else lo = k;
  }
  return (cache[ev.id] = hi);
}

/* ---------- Season ---------- */
const SEASON_DAYS = 14;
const TRAINING = {
  sprint:    { name: 'Sprint set',    stat: 'speed',     fatigue: 15, gain: 0.85, note: '16 x 25 all out' },
  distance:  { name: 'Distance set',  stat: 'endurance', fatigue: 16, gain: 0.85, note: '5 x 400 at threshold' },
  technique: { name: 'Drill work',    stat: 'technique', fatigue: 6,  gain: 0.65, note: 'Wider timing zone' },
  walls:     { name: 'Walls',         stat: 'walls',     fatigue: 11, gain: 0.8,  note: 'Faster underwaters' },
  rest:      { name: 'Rest day',      stat: null,        fatigue: -24, gain: 0,   note: 'Clears fatigue' },
};
function newCareer(name, specialty, fiber, look) {
  const stats = { speed: 4, endurance: 4, technique: 4, walls: 4 };
  if (fiber === 'fast') { stats.speed += 1; stats.endurance -= 0.5; }
  if (fiber === 'slow') { stats.endurance += 1; stats.speed -= 0.5; }
  return { v: 1, name, specialty, fiber, look, stats, fatigue: 20, days: SEASON_DAYS, season: 1, tier: 0, best: {}, medals: [0, 0, 0], champs: null };
}
function trainingGain(c, id) {
  const t = TRAINING[id]; if (!t.stat) return 0;
  let m = 1;
  if (c.fiber === 'fast' && id === 'sprint') m = 1.5;
  if (c.fiber === 'slow' && id === 'distance') m = 1.5;
  if (c.fiber === 'combo' && (id === 'sprint' || id === 'distance')) m = 1.2;
  const room = clamp((10 - c.stats[t.stat]) / 5, 0, 1);
  return Math.min(10 - c.stats[t.stat], t.gain * m * room * (1 - 0.7 * c.fatigue / 100));
}
function train(c, id) {
  const gain = trainingGain(c, id), t = TRAINING[id];
  if (t.stat) c.stats[t.stat] += gain;
  c.fatigue = clamp(c.fatigue + t.fatigue, 0, 100);
  c.days = Math.max(0, c.days - 1);
  return gain;
}
function nextSeason(c, won) {
  if (won && c.tier < TIERS.length - 1) c.tier++;
  c.season++; c.days = SEASON_DAYS; c.fatigue = 20; c.champs = null;
}

function formatTime(s) {
  if (!isFinite(s)) return 'DQ';
  const c = Math.floor(s * 100 + 1e-6), m = Math.floor(c / 6000), r = c % 6000;
  const sec = (r / 100).toFixed(2);
  return m ? m + ':' + sec.padStart(5, '0') : sec;
}

const api = { EVENTS, STROKES, GEARS, LEVELS, TIERS, TRAINING, SEASON_DAYS, WALL_IDEAL, AIR, LIMIT, MAX_STATS,
  Race, Rival, simulate, autopilot, calibration, newCareer, train, trainingGain, nextSeason, formatTime, clamp, rand };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Sim = api;
})(typeof self !== 'undefined' ? self : this);
