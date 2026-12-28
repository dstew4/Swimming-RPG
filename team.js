/* The team: four swimmers, one coach, a rival program, relays, graduation and recruiting. No graphics or DOM.
   Each swimmer is a career.js career. The team keeps the calendar and hands out the coach's attention. */
(function (root) {
'use strict';
const node = typeof module !== 'undefined' && module.exports;
const S = node ? require('./sim.js') : root.Sim, C = node ? require('./career.js') : root.Career;
const { clamp, rand } = S;
const SIZE = 4, YEARS = 4;
const ENTRIES = 6, PER_SWIMMER = 2, POINTS = [9, 7, 6, 5, 4, 3, 2, 1];     // relays count double
/* Your eyes are the scarce resource: more from the work, and the only stopwatch. */
const CARE = 1.3, ASSISTANT = 0.88, XP = [12, 7];
/* A roster turns over every year, so team fields are gentler than one star would need. By tier. */
const EASE = [0.013, 0.021, 0.029, 0.034];
const FIRST = ['Theo', 'Andre', 'Caleb', 'Julian', 'Miles', 'Isaiah', 'Noah', 'Darius', 'Owen', 'Malik', 'Elias', 'Xavier', 'Kofi', 'Mateo', 'Jonah', 'Simon', 'Desmond', 'Kenji', 'Luca', 'Rafael'];
const LAST = ['Banks', 'Wells', 'Ortiz', 'Park', 'Carter', 'Grant', 'Lind', 'Cole', 'Tran', 'Reed', 'Hayes', 'Osei', 'Brooks', 'Silva', 'Quinn', 'Shaw', 'Ellis', 'Mori', 'Frost', 'Vance'];
const SCHOOLS = ['Harbor City', 'Northgate', 'Eastlake', 'Summit', 'Riverton', 'Cedar Falls', 'Bay State'];
const LANES = [5, 3, 6, 2, 7, 1, 8];
const SKIN = ['#5b3622', '#8d5a3b', '#c98d62', '#e3b087', '#f0c8a4'];
const any = a => a[Math.floor(Math.random() * a.length)];

function swimmer(o) {
  const c = C.newCareer(o.name, o.specialty, o.fiber, o.look);
  if (o.lift) for (const k of C.STATS) c.stats[k] = clamp(c.stats[k] + o.lift + rand(-.3, .3), 3, 9.5);
  c.from = Object.assign({}, c.stats); c.talent = o.talent || 1; c.year = o.year || 1; c.aim = { fast: 'sprint', combo: 'mid', slow: 'dist' }[o.fiber]; c.log = c.log.slice(-1);
  Object.assign(c.log[0], C.curve(c));
  return c;
}
const newName = taken => { let n; do n = any(FIRST) + ' ' + any(LAST); while (taken.some(t => t.split(' ').some(w => n.split(' ').includes(w)))); return n; };

/* star is the swimmer the player made. Teammates start one, two and three years ahead, so somebody graduates every season. */
function newTeam(name, star) {
  const names = C.shuffle(S.RIVALS), schools = {}; let n = 0;
  LANES.forEach((lane, i) => { schools[lane] = { name: SCHOOLS[i], swimmers: names.slice(n, n += i ? 2 : 4) }; });
  const t = { v: 1, name, cap: star.look.cap, season: 1, tier: 0, days: C.DAYS, phase: 'day', offer: null, assign: {}, eyes: 0, stories: [], seen: [], swims: [], points: {}, medals: [0, 0, 0], titles: 0,
    schools, records: {}, alumni: [], recruits: null, last: null, plan: Object.assign({}, S.DEFAULT_PLAN), roster: [star] };
  const strokes = C.shuffle(S.STROKES.slice(0, 4).filter(s => s !== star.specialty)), fibers = C.shuffle(['fast', 'combo', 'slow']);
  for (let i = 0; i < 3; i++) t.roster.push(swimmer({ name: newName(t.roster.map(c => c.name)), specialty: strokes[i], fiber: fibers[i], year: i + 2, lift: .35 * (i + 1), look: { skin: any(SKIN), cap: t.cap } }));
  sync(t); open(t); return t;
}
/* A one-swimmer save becomes the first member of a team. */
function fromCareer(c, name) {
  C.upgrade(c); c.year = 1; c.talent = 1; c.aim = { fast: 'sprint', combo: 'mid', slow: 'dist' }[c.fiber]; c.today = null; c.story = null; c.phase = 'day';
  const { season, tier, days } = c;      // newTeam starts everyone at season one
  const t = newTeam(name, c); Object.assign(t, { season, tier, days, medals: c.medals.slice() });
  for (const m of t.roster.slice(1)) { for (const k of C.STATS) m.stats[k] = clamp(m.stats[k] + tier * .8, 3, 9.5); m.from = Object.assign({}, m.stats); }
  for (const e of S.EVENTS) if (c.best[e.id]) t.records[e.id] = { time: c.best[e.id], name: c.name };
  sync(t); open(t); return t;
}
const rivalName = t => t.schools[5].name;
function sync(t) { for (const c of t.roster) { c.days = t.days; c.tier = t.tier; c.season = t.season; c.rival = t.schools[5].swimmers[0]; c.look.cap = t.cap; } }

/* ---------- The day ---------- */
function open(t) {
  C.deal(t); t.assign = {}; t.roster.forEach((c, i) => { t.assign[i] = suggest(t, c); }); if (t.eyes >= t.roster.length) t.eyes = 0;
}
/* The assistant's guess. Sensible, but works only from what anyone on deck can see. */
function suggest(t, c) {
  if (c.bed || c.signs.legs === 'Heavy' || c.signs.legs === 'Dead' || c.signs.pulse >= 57) return 'rest';
  const sets = t.offer.map(C.setById), taper = sets.find(s => s.type === 'taper');
  if (t.days <= 3 && taper) return taper.id;
  const last = c.log[c.log.length - 1].set;
  return sets.slice().sort((a, b) => worth(b) - worth(a))[0].id;
  function worth(s) { return ((s.pace && s.pace[c.aim]) || 0) + (s.name === last ? -30 : 0) + (s.type === 'technique' ? 9 : 0); }
}
function train(t, c, i, eyes) {
  c.care = eyes ? CARE : ASSISTANT; const id = c.bed ? 'rest' : t.assign[i];
  const before = Object.assign({}, c.watch); C.practice(c, id, XP[eyes ? 0 : 1]);
  if (!eyes) { c.today.watch = null; c.watch = before; }
  if (c.bed) { c.today.name = 'Sick day'; c.bed = false; }
}
function practice(t) { t.roster.forEach((c, i) => train(t, c, i, i === t.eyes)); t.phase = 'dinner'; }
/* You travel with one swimmer. Everyone else trains with the assistant. */
function dualMeet(t, i, ev) { t.roster.forEach((c, j) => { if (j === i) C.dualMeet(c, ev); else train(t, c, j, false); }); t.phase = 'dinner'; }
function dinner(t, meal) {
  t.days--; t.stories = [];
  t.roster.forEach((c, i) => { if (C.eat(c, meal) && t.days > 0) t.stories.push({ i, id: 'sick' }); c.phase = 'day'; });
  sync(t);
  if (t.days > 0 && !t.stories.length && Math.random() < .5) {
    const late = t.days <= 2, fresh = C.STORY.filter(s => !s.sick && !t.seen.includes(s.id)), pool = fresh.filter(s => !!s.late === late), some = pool.length ? pool : fresh.filter(s => !s.late);
    if (some.length) { const s = any(some); t.seen.push(s.id); t.stories.push({ i: Math.floor(Math.random() * t.roster.length), id: s.id }); }
  }
  t.phase = 'day'; open(t);
}
function choose(t, side) {
  const { i, id } = t.stories.shift(), c = t.roster[i]; c.story = id; const out = C.choose(c, side, true);
  if (out.bed) c.bed = true; t.assign[i] = suggest(t, c); return out;
}

/* ---------- Racing ---------- */
const lineup = (t, ev) => { const f = {}; for (const lane of LANES) { const s = t.schools[lane]; f[lane] = ev.relay ? s.name : s.swimmers[S.STROKES.indexOf(ev.stroke) % s.swimmers.length]; } return f; };
function raceOptions(t, i, ev) {
  const o = C.raceOptions(t.roster[i], ev), field = lineup(t, ev); return Object.assign(o, { event: ev, plan: Object.assign({}, t.plan), field, ease: EASE[t.tier], nemesis: field[5] });
}
function relayOptions(t, order, ev) {
  const field = lineup(t, ev);
  return { event: ev, plan: Object.assign({}, t.plan), field, ease: EASE[t.tier], nemesis: field[5], legs: order.map((i, leg) => C.raceOptions(t.roster[i], S.EVENTS.find(e => e.id === ev.legs[leg]))) };
}
const swimsOf = (t, i) => t.swims.filter(s => s.who === i).length;
const left = t => ENTRIES - t.swims.filter(s => !s.relay).length;
const relayDone = t => t.swims.some(s => s.relay);
const meetOver = t => left(t) <= 0 && relayDone(t);
/* Entered before the start, so leaving halfway still uses the entry. */
function enter(t, ev, who) {
  const s = { id: ev.id, who, relay: !!ev.relay, place: null, time: null }; t.swims.push(s);
  (ev.relay ? t.roster : [t.roster[who]]).forEach(c => { c.fatigue = Math.min(100, c.fatigue + (ev.relay ? 7 : 12)); }); return s;
}
function score(t, race) {
  race.results().forEach(r => { if (r.place) t.points[r.lane] = (t.points[r.lane] || 0) + POINTS[r.place - 1] * (race.ev.relay ? 2 : 1); });
}
/* swim is the entry from enter(), or null at a dual meet. */
function afterRace(t, race, level, swim, who) {
  const me = race.results().find(r => r.you), id = race.ev.id, rec = t.records[id];
  if (!race.dq && (!rec || me.time < rec.time)) t.records[id] = { time: me.time, name: race.ev.relay ? t.name : t.roster[who].name };
  let gain;
  if (race.ev.relay) {
    const beat = me.place < race.results().find(r => r.nemesis).place, conf = me.place === 1 ? 9 : me.place <= 3 ? 5 : me.place > 5 ? -4 : 0;
    gain = { beat, pb: false, levels: 0, xp: me.place <= 3 ? 30 : 15 };
    for (const c of t.roster) { C.addXp(c, gain.xp); c.conf = clamp(c.conf + conf, 0, 100); if (swim && me.place <= 3) c.medals[me.place - 1]++; }
  } else { gain = C.afterRace(t.roster[who], race, level); if (swim && me.place <= 3) t.roster[who].medals[me.place - 1]++; }
  if (swim) { swim.place = me.place; swim.time = me.time; score(t, race); if (me.place <= 3) t.medals[me.place - 1]++; }
  return gain;
}
const table = t => [4].concat(LANES).map(lane => ({ lane, you: lane === 4, riv: lane === 5, name: lane === 4 ? t.name : t.schools[lane].name, pts: t.points[lane] || 0 })).sort((a, b) => b.pts - a.pts || (b.you ? 1 : 0) - (a.you ? 1 : 0));
const wonTitle = t => table(t)[0].you;

/* ---------- Off-season ---------- */
/* Ready now, high ceiling, or in between. Scouts are honest but not exact. */
function scout(t) {
  const names = t.roster.map(c => c.name).concat(t.alumni.slice(-4).map(a => a.name)), base = .3 + t.tier * .7, kinds = [[1.1, .88], [.35, 1.04], [-.45, 1.3]];
  const have = t.roster.map(c => c.specialty), strokes = C.shuffle(S.STROKES), need = strokes.filter(s => !have.includes(s)).concat(strokes.filter(s => have.includes(s)));
  return kinds.map(([lift, talent], k) => {
    const fiber = any(['fast', 'combo', 'slow']), name = newName(names); names.push(name);
    const c = swimmer({ name, specialty: need[k], fiber, lift: base + lift, talent: talent + rand(-.06, .06), year: 1, look: { skin: any(SKIN), cap: t.cap } });
    const ev = S.EVENTS.find(e => e.stroke === c.specialty && e.dist === (c.specialty === 'Individual Medley' ? 200 : 100));
    c.scout = { event: ev.id, time: new S.Race(Object.assign(C.raceOptions(c, ev), { event: ev })).run().finish * ev.mult + rand(-.3, .3), kind: k };
    return c;
  });
}
function endSeason(t) {
  const won = wonTitle(t), up = won && t.tier < S.TIERS.length - 1; if (won) t.titles++; if (up) t.tier++;
  t.season++; t.days = C.DAYS;
  const leaving = t.roster.filter(c => c.year >= YEARS); t.alumni.push(...leaving.map(c => ({ name: c.name, medals: c.medals, season: t.season - 1 })));
  t.roster = t.roster.filter(c => c.year < YEARS);
  for (const c of t.roster) { C.nextSeason(c, false); c.year++; c.bed = false; }
  t.last = { won, up, left: leaving.map(c => c.name) }; t.swims = []; t.points = {}; t.seen = []; t.stories = []; t.eyes = 0;
  sync(t); t.phase = 'recruit'; t.recruits = scout(t);
}
function sign(t, k) {
  const c = t.recruits[k]; t.roster.push(c); sync(t);
  if (t.roster.length < SIZE) { t.recruits = scout(t); return c; }
  t.recruits = null; t.phase = 'day'; t.offer = null; open(t); return c;
}

const api = { SIZE, YEARS, ENTRIES, PER_SWIMMER, POINTS, swimmer, newTeam, fromCareer, rivalName, suggest, practice, dualMeet, dinner, choose, raceOptions, relayOptions,
  swimsOf, left, relayDone, meetOver, enter, afterRace, table, wonTitle, endSeason, sign };
if (node) module.exports = api; else root.Team = api;
})(typeof self !== 'undefined' ? self : this);
