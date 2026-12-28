/* Race engine. No graphics here, so it runs in Node for tests. */
(function (root) {
'use strict';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);

/* Short course yards: a 25-yard pool, the college event list.
   par: roughly the fastest anyone has swum (seconds). lengths: how many you see. mult: real lengths each one stands for.
   rate: how much faster than real life the race plays. */
const LEN = 25;
const EVENTS = [
  { id: 'free50',    stroke: 'Freestyle',         dist: 50,   par: 17.6,  lengths: 2,  mult: 1, rate: 1.15 },
  { id: 'free100',   stroke: 'Freestyle',         dist: 100,  par: 39.8,  lengths: 4,  mult: 1, rate: 1.4 },
  { id: 'free200',   stroke: 'Freestyle',         dist: 200,  par: 88.8,  lengths: 8,  mult: 1, rate: 2 },
  { id: 'free500',   stroke: 'Freestyle',         dist: 500,  par: 242.0, lengths: 10, mult: 2, rate: 2 },
  { id: 'free1000',  stroke: 'Freestyle',         dist: 1000, par: 513.0, lengths: 20, mult: 2, rate: 2.8 },
  { id: 'free1650',  stroke: 'Freestyle',         dist: 1650, par: 852.0, lengths: 22, mult: 3, rate: 2.9 },
  { id: 'fly100',    stroke: 'Butterfly',         dist: 100,  par: 42.7,  lengths: 4,  mult: 1, rate: 1.4 },
  { id: 'fly200',    stroke: 'Butterfly',         dist: 200,  par: 96.4,  lengths: 8,  mult: 1, rate: 2 },
  { id: 'back100',   stroke: 'Backstroke',        dist: 100,  par: 43.3,  lengths: 4,  mult: 1, rate: 1.4 },
  { id: 'back200',   stroke: 'Backstroke',        dist: 200,  par: 94.9,  lengths: 8,  mult: 1, rate: 2 },
  { id: 'breast100', stroke: 'Breaststroke',      dist: 100,  par: 49.5,  lengths: 4,  mult: 1, rate: 1.5 },
  { id: 'breast200', stroke: 'Breaststroke',      dist: 200,  par: 106.3, lengths: 8,  mult: 1, rate: 2.1 },
  { id: 'im200',     stroke: 'Individual Medley', dist: 200,  par: 96.3,  lengths: 8,  mult: 1, rate: 2 },
  { id: 'im400',     stroke: 'Individual Medley', dist: 400,  par: 208.8, lengths: 8,  mult: 2, rate: 2 },
];
/* Fifties of the other strokes are only swum in the 200 medley relay. */
const LEG_EVENTS = [
  { id: 'back50',   stroke: 'Backstroke',   dist: 50, par: 20.2, lengths: 2, mult: 1, rate: 1.15 },
  { id: 'breast50', stroke: 'Breaststroke', dist: 50, par: 22.6, lengths: 2, mult: 1, rate: 1.15 },
  { id: 'fly50',    stroke: 'Butterfly',    dist: 50, par: 19.2, lengths: 2, mult: 1, rate: 1.15 },
];
/* Par is the four legs less what three flying starts save. */
const relay = (id, name, legs, rate) => { const L = legs.map(k => EVENTS.concat(LEG_EVENTS).find(e => e.id === k));
  return { id, relay: true, name, stroke: id.includes('medley') ? 'Medley' : 'Freestyle', dist: L[0].dist * 4, par: L.reduce((a, e) => a + e.par, -1.5), lengths: L[0].lengths * 4, mult: 1, rate, legs }; };
const four = id => [id, id, id, id];
const RELAYS = [
  relay('medley200', '200 Medley Relay', ['back50', 'breast50', 'fly50', 'free50'], 1.15),
  relay('medley400', '400 Medley Relay', ['back100', 'breast100', 'fly100', 'free100'], 1.4),
  relay('relay200', '200 Freestyle Relay', four('free50'), 1.15),
  relay('relay400', '400 Freestyle Relay', four('free100'), 1.4),
  relay('relay800', '800 Freestyle Relay', four('free200'), 2),
];
const evById = id => EVENTS.find(e => e.id === id) || LEG_EVENTS.find(e => e.id === id) || RELAYS.find(e => e.id === id);
const STROKES = ['Freestyle', 'Butterfly', 'Backstroke', 'Breaststroke', 'Individual Medley'];
const IM_ORDER = ['Butterfly', 'Backstroke', 'Breaststroke', 'Freestyle'];
const IM_SPEED = [1.07, 0.98, 0.87, 1.10];

const imLeg = (ev, lap) => Math.min(3, Math.floor(lap * 4 / ev.lengths));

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
const SPEED_WEIGHT = { 50: 0.9, 100: 0.75, 200: 0.5, 400: 0.35, 500: 0.28, 1000: 0.12, 1650: 0.05 };
const TANK_SCALE = { 50: 0.62, 100: 0.84 };
const WALL_IDEAL = 0.30;   // ideal real seconds before the wall to hit a turn or finish
const AIR = 3.5;           // yards of dive before entry
const LIMIT = 16.4;        // the 15 m mark, in yards

/* Fastest and slowest rival in a quick race, as a multiple of par. */
const LEVELS = {
  dual:       { name: 'Dual meet',               fast: 1.11,  slow: 1.21 },
  conference: { name: 'Conference final',        fast: 1.07,  slow: 1.13 },
  nationals:  { name: 'National final',          fast: 1.022, slow: 1.05 },
};
const RIVALS = ['K. Okafor', 'M. Lindqvist', 'T. Baptiste', 'J. Moreau', 'R. Tanaka', 'D. Whitlock', 'A. Ferreira',
  'S. Kowalski', 'C. Mbeki', 'L. Hargrove', 'P. Novak', 'E. Castellano', 'N. Achterberg', 'B. Fontaine', 'O. Rahimi', 'W. Delacroix'];

/* ---------- Coaching ----------
   All the control there is over a race, and it is spent before the start.
   A pace is a list of [share of the race done, gear]. */
const PACES = {
  easy:   { name: 'Out easy, build',     note: 'Cruise to halfway, then race home', gears: [[0, 1], [0.5, 2]] },
  steady: { name: 'Hold race pace',      note: 'Same speed all the way to the wall', gears: [[0, 2]] },
  late:   { name: 'Save it for the end', note: 'Race pace, then sprint the last fifth', gears: [[0, 2], [0.8, 3]] },
  half:   { name: 'Move at halfway',     note: 'Race pace, then sprint the second half', gears: [[0, 2], [0.5, 3]] },
  all:    { name: 'All out',             note: 'Sprint from the start and hang on', gears: [[0, 3]] },
};
const FOCUS = {
  walls:  { name: 'Start and walls', note: 'Quicker off the block, cleaner turns and touch' },
  stroke: { name: 'Hold the stroke', note: 'Better timing on every stroke' },
  rival:  { name: 'Race lane 5',     note: 'A lift if they are level late on. Deflating if they are gone' },
};
const TALKS = {
  calm:  { name: 'Settle them',  note: 'Slow breath. They have done the work' },
  fire:  { name: 'Fire them up', note: 'Loud, close, and about winning' },
  quiet: { name: 'Say little',   note: 'A nod. Let them get on with it' },
};
const COACHED = 0.983;      // sets how hard the fields are for a coached swimmer
const DEFAULT_PLAN = { pace: 'steady', focus: 'stroke', talk: 'quiet' };
/* The same words land differently depending on mood: 1 helps, 0 nothing, -1 hurts. */
function talkEffect(talk, confidence) {
  const mood = confidence < 48 ? 0 : confidence < 76 ? 1 : 2;
  return { calm: [1, 0, -1], fire: [-1, 1, -1], quiet: [0, 0, 1] }[talk][mood];
}

const MAX_STATS = { speed: 10, endurance: 10, technique: 10, walls: 10 };

function rating(stats, ev, specialty) {
  const w = SPEED_WEIGHT[ev.dist];
  return w * stats.speed + (1 - w) * stats.endurance + (specialty === ev.stroke ? 1 : 0);
}

class Race {
  constructor(o) {
    this.ev = typeof o.event === 'string' ? evById(o.event) : o.event;
    this.stats = o.stats; this.specialty = o.specialty; this.fatigue = o.fatigue || 0;
    this.perks = o.perks || []; this.confidence = o.confidence ?? 50;
    const ev = this.ev;
    this.total = ev.lengths * LEN;
    const k = o.k || calibration(ev);
    this.V = k * this.total / (ev.par / ev.mult)
      * (0.90 + 0.01 * rating(this.stats, ev, this.specialty)) * (1 - 0.06 * this.fatigue / 100) * (1 + 0.02 * ((o.pace ?? 40) - 40) / 100);
    this.capacity = 0.86 + 0.022 * this.stats.endurance - 0.10 * this.fatigue / 100
      + (o.fuel || 0) + (this.has('engine') ? 0.05 : 0);
    this.wallSlack = this.has('walls') ? 0.04 : 0;
    this.energy = 1;
    this.d = 0; this.v = 0; this.t = 0;       // pool metres, pool m/s, pool seconds since the gun
    this.state = 'set'; this.gear = 2; this.drive = 0;
    this.phase = 0; this.strokes = 0; this.lastSide = null; this.streak = 0; this.perfects = 0;
    this.quality = 1; this.wallPress = null; this.dwell = 0;
    this.reaction = null; this.splits = []; this.dq = null; this.finish = null;
    this.events = [];
    this.rivals = makeField(this.ev, o);
    this.lift = 1; this.emptyAt = null;
    if (o.plan) this.brief(o.plan);
  }
  /* Turn the plan, the swimmer's skill and the state they are in into how well they will execute. */
  brief(plan) {
    this.plan = plan; this.talk = talkEffect(plan.talk, this.confidence);
    this.err = clamp(0.35 - 0.028 * this.stats.technique - 0.0012 * (this.confidence - 50) + 0.0008 * this.fatigue, 0.04, 0.4)
      * (plan.focus === 'stroke' ? .50 : 1) * (1 - 0.15 * this.talk);
    this.wallErr = clamp(0.32 - 0.025 * this.stats.walls, 0.05, 0.3) * (plan.focus === 'walls' ? .7 : 1);
    this.V *= COACHED + 0.003 * this.talk + rand(-0.006, 0.006);      // some days are just better than others
    this.rushed = plan.talk === 'fire' && this.talk < 0;        // over-excited: goes out too hard
    this.moveJitter = rand(-0.03, 0.03);
  }
  /* The gun. Reaction times include leaving the block, so they read like real ones. */
  go() { this.launch(rand(0.64, 0.74) - (this.plan.focus === 'walls' ? 0.05 : 0) - (this.has('hands') ? 0.08 : 0)); }
  /* One frame of a coached swimmer: carry out the plan, then move. Nobody else touches a race. */
  advance(dt) {
    if (this.state === 'set') this.go();
    const done = this.d / this.total; let gear = 2, err = this.err;
    for (const [from, g] of PACES[this.plan.pace].gears) if (from === 0 || done >= from + this.moveJitter) gear = g;
    if (this.rushed && done < 0.25) gear = Math.min(3, gear + 1);
    if (gear > this.gear && done > 0.1) this.emit('move', { gear });
    if (this.plan.focus === 'rival' && done > 0.55) {
      const them = this.rivals.find(x => x.lane === 5), gap = them ? them.distance(this.t) - this.d : 99;
      const was = this.lift; this.lift = Math.abs(gap) < 2 ? 1.02 : 1; if (gap > 4) err *= 1.3;
      if (this.lift > was && !this.lifted) { this.lifted = true; this.emit('lift'); }
    }
    autopilot(this, err, dt, gear); this.step(dt);
    if (this.energy <= 0.001 && this.emptyAt === null && this.finish === null) { this.emptyAt = this.d; this.emit('empty'); }
  }
  /* Straight to the result. */
  run() { for (let i = 0; i < 120 * 400 && this.finish === null && !this.dq; i++) this.advance(1 / 120); return this; }
  has(perk) { return this.perks.includes(perk); }
  get lap() { return Math.min(this.ev.lengths - 1, Math.floor(this.d / LEN)); }
  /* The same view of a single race that Relay gives of its current leg. */
  get legD() { return this.d; }
  get legLengths() { return this.ev.lengths; }
  get legLast() { return this.lastLap; }
  get legIndex() { return 0; }
  get x() { return this.d - this.lap * LEN; }
  get remaining() { return LEN - this.x; }
  get lastLap() { return this.lap === this.ev.lengths - 1; }
  strokeAt(lap) { return this.ev.stroke === 'Individual Medley' ? IM_ORDER[imLeg(this.ev, lap)] : this.ev.stroke; }
  get stroke() { return this.strokeAt(this.lap); }
  get alternating() { return this.stroke === 'Freestyle' || this.stroke === 'Backstroke'; }
  get nextSide() { return this.lastSide === 'L' ? 'R' : 'L'; }
  get tempo() { return TEMPO[this.stroke][this.gear]; }
  get clock() { return (this.finish ?? this.t) * this.ev.mult; }
  get base() { return this.V * this.lift * (this.ev.stroke === 'Individual Medley' ? IM_SPEED[imLeg(this.ev, this.lap)] : 1); }
  /* Half-width of the good zone as a share of the stroke; shrinks when the tank runs low. */
  get window() { return (0.17 + 0.011 * this.stats.technique) * (0.92 + 0.16 * this.confidence / 100)
    * (this.has('metronome') ? 1.15 : 1) * (this.energy < 0.2 ? 0.65 + 1.75 * this.energy : 1); }
  get kickSpeed() { return this.base * (0.86 + 0.014 * this.stats.walls + (this.has('kick') ? 0.03 : 0) + (this.plan && this.plan.focus === 'walls' ? 0.005 : 0)); }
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
    const q = err < 0.07 + this.wallSlack ? 1 : err < 0.15 + this.wallSlack ? 0.85 : err < 0.3 ? 0.6 : 0.3;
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
      if (this.stroke === 'Breaststroke') { if (this.x > 13) this.breakout(); }
      else if (this.x > LIMIT) { this.dq = 'Surfaced past 15 m'; this.state = 'out'; this.emit('dq'); return; }
    } else if (this.state === 'swim') {
      this.phase += dtReal / this.tempo;
      if (this.phase > 1.45) this.drive = Math.max(0, this.drive - dtReal * 0.9);
      let target = this.swimSpeed;
      if (this.wallPress !== null) target *= this.lastLap ? 0.75 + 0.6 * this.wallPress : 0.8 + 0.25 * this.wallPress;
      this.v += (target - this.v) * (1 - Math.exp(-3.2 * dt));
      this.useEnergy(GEAR_COST[this.gear] * (this.lastLap && this.has('closer') ? 0.85 : 1), dt);
    }
    const edge = (lap + 1) * LEN, next = this.d + this.v * dt;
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
    if (this.energy <= 0 && this.has('wind') && !this.windUsed) { this.windUsed = true; this.energy = 0.1; this.emit('wind'); }
  }

  standings() { return standings(this); }
  results() { return results(this); }
}
function standings(race) {
  const m = race.ev.mult, rows = race.rivals.map(r => ({ name: r.name, nemesis: r.nemesis, mate: r.mate, key: r.key, lane: r.lane, d: r.distance(race.t), time: r.time * m, done: race.t >= r.time }));
  rows.push({ you: true, lane: 4, d: race.d, time: race.finish === null ? Infinity : race.finish * m, done: race.finish !== null, dq: race.dq });
  return rows.sort((a, b) => (a.dq ? 1 : 0) - (b.dq ? 1 : 0) || b.done - a.done || (a.done ? a.time - b.time : b.d - a.d));
}
function results(race) {
  const m = race.ev.mult, rows = race.rivals.map(r => ({ name: r.name, nemesis: r.nemesis, mate: r.mate, key: r.key, lane: r.lane, time: r.time * m }));
  rows.push({ you: true, lane: 4, time: race.dq ? Infinity : race.finish * m, dq: race.dq });
  rows.sort((a, b) => a.time - b.time);
  rows.forEach((r, i) => { r.place = r.dq ? null : i + 1; });
  return rows;
}

/* Four coached races end to end. Anything not defined here is read from the leg in the water. */
class Relay {
  constructor(o) {
    this.ev = typeof o.event === 'string' ? evById(o.event) : o.event;
    this.legs = o.legs.map((leg, i) => new Race(Object.assign({}, leg, { event: this.ev.legs[i], level: null, entries: null, plan: leg.plan || o.plan })));
    this.rivals = makeField(this.ev, o);
    this.plan = o.plan; this.total = this.ev.lengths * LEN; this.offset = 0; this.legIndex = 0;
    this.finish = null; this.dq = null; this.events = []; this.enter();
  }
  get leg() { return this.legs[this.legIndex]; }
  /* Each leg sees the field from its own clock and its own start. */
  enter() {
    const at = this.offset, from = this.legIndex * this.leg.total;
    this.leg.rivals = this.rivals.map(r => ({ lane: r.lane, distance: t => r.distance(at + t) - from }));
    if (this.legIndex) this.leg.launch(rand(0.1, 0.3) - (this.leg.has('hands') ? 0.08 : 0));
  }
  get d() { return this.legIndex * this.leg.total + this.leg.d; }
  get t() { return this.offset + this.leg.t; }
  set t(v) { this.leg.t = v - this.offset; }
  get legD() { return this.leg.d; }
  get legLengths() { return this.leg.ev.lengths; }
  get legLast() { return this.leg.lastLap; }
  get lap() { return this.legIndex * this.legLengths + this.leg.lap; }
  get lastLap() { return this.lap === this.ev.lengths - 1; }
  get clock() { return this.finish ?? this.t; }
  get splits() { const out = []; let at = 0; for (const l of this.legs) { l.splits.forEach(s => out.push(at + s)); at += l.finish ?? 0; } return out; }
  strokeAt(lap) { return this.legs[Math.floor(lap / this.legLengths)].ev.stroke; }
  advance(dt) {
    const leg = this.leg; leg.advance(dt);
    const over = leg.finish !== null, last = this.legIndex === 3;
    this.events.push(...leg.drain().filter(e => e.type !== 'finish' || last));
    if (!over) return;
    if (last) { this.finish = this.offset + leg.finish; return; }
    this.offset += leg.finish; this.legIndex++; this.enter(); this.events.push({ type: 'exchange', leg: this.legIndex });
  }
  step(dt) { this.leg.step(dt); }
  drain() { const e = this.events; this.events = []; return e; }
  run() { for (let i = 0; i < 120 * 400 && this.finish === null; i++) this.advance(1 / 120); return this; }
  standings() { return standings(this); }
  results() { return results(this); }
}
for (const k of ['x', 'remaining', 'stroke', 'alternating', 'base', 'v', 'state', 'gear', 'energy', 'strokes', 'phase', 'dwell', 'reaction', 'talk', 'rushed', 'confidence'])
  Object.defineProperty(Relay.prototype, k, { get() { return this.leg[k]; } });

/* A rival is a finish time plus a pacing style, so results never depend on frame rate. */
class Rival {
  constructor(ev, time, lane, name) {
    this.time = time / ev.mult; this.lane = lane; this.name = name;
    this.reaction = rand(0.61, 0.76); this.under = rand(8.5, 13); this.offset = Math.random();
    const style = rand(-0.03, 0.05), n = ev.lengths, w = [], per = ev.relay ? n / 4 : n;
    for (let i = 0; i < n; i++) {
      let s = ev.stroke === 'Individual Medley' ? 1 / IM_SPEED[imLeg(ev, i)] : ev.relay ? evById(ev.legs[Math.floor(i / per)]).par / per : 1;
      s *= 1 + style * (i % per / (per - 1) - 0.5);
      if (i % per === 0) s *= 0.91;          // the dive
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
    if (t >= m[n]) return n * LEN;
    let i = 0; while (t >= m[i + 1]) i++;
    const f = (t - m[i]) / (m[i + 1] - m[i]), b = i === 0 ? 0.24 : 0.15;
    return (i + f + b * f * (1 - f) * (1 - f)) * LEN;
  }
}
const RELAY_DEPTH = 0.012;     // nobody has four stars
/* o.entries is a real field: [{ lane, name, time, mate, riv, key }]. o.level makes one up. */
function makeField(ev, o) {
  if (o.entries) return o.entries.map(e => Object.assign(new Rival(ev, e.time, e.lane, e.name), { mate: !!e.mate, nemesis: !!e.riv, key: e.key }));
  if (!o.level) return [];
  const level = LEVELS[o.level], names = RIVALS.slice().sort(() => Math.random() - 0.5);
  /* Fastest seeds swim beside you, as in a real final. */
  return [5, 3, 6, 2, 7, 1, 8].map((lane, i) => new Rival(ev, ev.par * (level.fast + (level.slow - level.fast) * i / 6 + rand(-0.006, 0.006) + (ev.relay ? RELAY_DEPTH : 0)), lane, names[i]));
}

/* The swimmer's body. err is timing noise in stroke-widths: 0 is perfect. */
function autopilot(race, err, dt, plan) {
  if (race.state === 'under') {
    const limit = race.stroke === 'Breaststroke' ? 12.5 : 15.2;
    if (race.x > limit || (race.x > 5 && race.v < race.base * 0.985)) race.breakout();
  } else if (race.state === 'swim') {
    const left = 1 - race.d / race.total;
    race.gear = plan !== undefined ? plan : left * GEAR_COST[3] * (TANK_SCALE[race.ev.dist] || 1) / race.capacity < race.energy ? 3 : 2;
    if (race._aim === undefined) race._aim = 1 + rand(-err, err);
    if (race._wall === undefined) race._wall = WALL_IDEAL + rand(-1, 1) * (race.wallErr ?? err * 0.6);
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

function formatTime(s) {
  if (!isFinite(s)) return 'DQ';
  const c = Math.floor(s * 100 + 1e-6), m = Math.floor(c / 6000), r = c % 6000;
  const sec = (r / 100).toFixed(2);
  return m ? m + ':' + sec.padStart(5, '0') : sec;
}

const api = { PACES, FOCUS, TALKS, DEFAULT_PLAN, talkEffect, Relay, RELAYS, LEN, evById, RELAY_DEPTH, EVENTS, STROKES, GEARS, LEVELS, RIVALS, WALL_IDEAL, AIR, LIMIT, MAX_STATS,
  Race, Rival, simulate, autopilot, calibration, formatTime, clamp, rand };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Sim = api;
})(typeof self !== 'undefined' ? self : this);
