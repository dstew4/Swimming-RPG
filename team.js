/* A college season: ten swimmers, training groups, dual meets, a midseason invitational, conference and nationals.
   No graphics or DOM. Swimmers are career.js objects; this file keeps the calendar and runs the meets. */
(function (root) {
'use strict';
const node = typeof module !== 'undefined' && module.exports;
const S = node ? require('./sim.js') : root.Sim, C = node ? require('./career.js') : root.Career;
const { clamp, rand } = S;
const SIZE = 10, YEARS = 4, HOME = 'South Loop University', BOOKS = 10;
const FIRST = ['Theo', 'Andre', 'Caleb', 'Julian', 'Miles', 'Isaiah', 'Noah', 'Darius', 'Owen', 'Malik', 'Elias', 'Xavier', 'Kofi', 'Mateo', 'Jonah', 'Simon', 'Desmond', 'Kenji', 'Luca', 'Rafael', 'Marcus', 'Evan', 'Cyrus', 'Dante', 'Felix', 'Gabe', 'Hugo', 'Ivan', 'Jalen', 'Kai', 'Leo', 'Nico', 'Omar', 'Pierce', 'Quincy', 'Reese', 'Silas', 'Tobias', 'Victor', 'Wes'];
const LAST = ['Banks', 'Wells', 'Ortiz', 'Park', 'Carter', 'Grant', 'Lind', 'Cole', 'Tran', 'Reed', 'Hayes', 'Osei', 'Brooks', 'Silva', 'Quinn', 'Shaw', 'Ellis', 'Mori', 'Frost', 'Vance', 'Adler', 'Boyd', 'Chen', 'Dorsey', 'Egan', 'Flores', 'Gaines', 'Holt', 'Irving', 'Jacobs', 'Keane', 'Lowe', 'Marsh', 'Nash', 'Okoye', 'Pratt', 'Rhodes', 'Stone', 'Tate', 'Webb'];
const SKIN = ['#5b3622', '#8d5a3b', '#c98d62', '#e3b087', '#f0c8a4'];
const any = a => a[Math.floor(Math.random() * a.length)];

/* ---------- Calendar ---------- */
const DUALS = [5, 7, 9, 19, 21, 22], INVITE = 11, CONF = 25, NATS = 29, WEEKS = 29;
const NOTES = {
  1: { name: 'First week back' },
  12: { name: 'Thanksgiving week', note: 'Half the team goes home. Less gets done.', gain: .7, cost: .7 },
  14: { name: 'Finals week', note: 'Exams all week. Practice is optional and nobody sleeps.', gain: .5, cost: .9, finals: true },
  16: { name: 'Winter break', note: 'Everyone trains at their home club.', gain: .75, cost: .8 },
  17: { name: 'Training trip', note: 'Florida, long course, twice a day. The hardest work of the year.', gain: 1.3, cost: 1.3 },
  18: { name: 'Training trip', note: 'Florida, week two. Everything hurts.', gain: 1.3, cost: 1.3 },
};
const FIRST_MONDAY = Date.UTC(2026, 8, 7), DAY = 864e5;
/* Every season starts on the Monday of the same calendar week. */
const monday = (season, week) => new Date(FIRST_MONDAY + ((season - 1) * 364 + (week - 1) * 7) * DAY);
const phase = week => (week <= 4 ? 'Base' : week <= 9 ? 'Fall build' : week <= INVITE ? 'Midseason rest' : week <= 16 ? 'Rebuild' : week <= 20 ? 'Heavy block' : week <= 22 ? 'Sharpen' : week <= CONF ? 'Conference taper' : 'Nationals');

/* ---------- Other teams ----------
   Rivals are people too: a stroke, a distance, a class year. f is a time as a multiple of par at full taper. */
const CONFERENCE = [['Harbor City', 1.041], ['Northgate', 1.050], ['Eastlake', 1.057], ['Summit', 1.063], ['Riverton', 1.069], ['Cedar Falls', 1.075], ['Bay State', 1.081]];
const NATIONAL = [['Pacific Tech', 1.015], ['Lone Star', 1.018], ['Blue Ridge', 1.024], ['Great Lakes', 1.028], ['Capital', 1.032], ['Gulf Coast', 1.036], ['Sierra', 1.039], ['Old Dominion Bay', 1.042], ['Prairie State', 1.046], ['Tidewater', 1.049], ['Granite', 1.052], ['Commonwealth', 1.056]];
const zoneNo = d => C.ZONES.indexOf(C.zoneOf(d));
const SPREAD = .05;
/* mates: names already on your team, so nobody shares a first or last name in the same pool. */
const newName = (taken, mates) => { const used = new Set((mates || []).flatMap(c => c.name.split(' '))); let n, f, l, go = 0; do { f = any(FIRST); l = any(LAST); n = f + ' ' + l; } while (taken.has(n) || (go++ < 500 && (used.has(f) || used.has(l)))); taken.add(n); return n; };
const rival = (taken, i, base, year) => ({ name: newName(taken), stroke: S.STROKES[[0, 0, 0, 2, 2, 3, 3, 1, 1, 4][i]], zone: [0, 1, 2, 0, 1, 0, 1, 0, 1, 1][i], f: base + rand(0, SPREAD), year });
function newSchools(list, taken) { return list.map(([name, base]) => ({ name, base, roster: Array.from({ length: SIZE }, (_, i) => rival(taken, i, base, 1 + i % 4)) })); }
function rivalFactor(r, ev) {
  const off = r.stroke === ev.stroke ? 0 : ev.stroke === 'Freestyle' ? .014 : ev.stroke === 'Individual Medley' ? .022 : r.stroke === 'Individual Medley' ? .02 : .05;
  return r.f + off + .013 * Math.abs(r.zone - zoneNo(ev.dist));
}

/* ---------- Meets ---------- */
/* The real dual meet order, and the four-day championship order. */
const DUAL_EVENTS = ['medley200', 'free1000', 'free200', 'back100', 'breast100', 'fly200', 'free50', 'free100', 'back200', 'breast200', 'free500', 'fly100', 'im200', 'relay400'];
const CHAMP_EVENTS = ['medley200', 'relay800', 'free500', 'im200', 'free50', 'relay200', 'im400', 'fly100', 'free200', 'breast100', 'back100', 'medley400', 'free1650', 'back200', 'free100', 'breast200', 'fly200', 'relay400'];
/* slow: how far from full taper everyone else is. */
const KINDS = {
  dual:   { name: 'Dual meet', events: DUAL_EVENTS, slow: .015, tired: 2.5, per: 3 },
  invite: { name: 'Midseason Invitational', events: CHAMP_EVENTS, slow: .009, tired: 3, per: 3, finals: true, medals: false },
  conf:   { name: 'Conference Championships', events: CHAMP_EVENTS, slow: 0, tired: 3, per: 3, finals: true, medals: true },
  nats:   { name: 'National Championships', events: CHAMP_EVENTS.filter(id => !S.evById(id).relay), slow: 0, tired: 3, per: 2, finals: true, medals: true },
};
const MAX_SOLO = 3, MAX_RELAY = 4;
const DUAL_POINTS = [9, 4, 3, 2, 1], DUAL_RELAY = [11, 4], FINAL_POINTS = [20, 17, 16, 15, 14, 13, 12, 11, 9, 7, 6, 5, 4, 3, 2, 1];
const CUT = 1.06;                 // a national qualifying time, as a multiple of par
const cutTime = ev => ev.par * CUT;
const LANE = [4, 5, 3, 6, 2, 7, 1, 8];

/* ---------- Team ---------- */
const startPlan = () => ({ all: { work: 'base', volume: 'normal', lift: 'maintain' }, sprint: { work: 'sprint', volume: 'normal', lift: 'heavy' }, mid: { work: 'pace', volume: 'normal', lift: 'maintain' }, dist: { work: 'threshold', volume: 'normal', lift: 'off' } });
const names = t => new Set(t.roster.concat(...t.conf.map(s => s.roster), ...t.nat.map(s => s.roster), t.recruits || []).map(c => c.name));
function newTeam(name, star) {
  const t = { v: 2, name, cap: star.look.cap, season: 1, week: 1, phase: 'week', split: false, deck: 'sprint', plans: startPlan(), opponents: [], results: [], duals: [0, 0], meet: null, stories: [], seen: [],
    prestige: 20, titles: 0, medals: [0, 0, 0], records: {}, alumni: [], history: [], recruits: null, open: 0, plan: Object.assign({}, S.DEFAULT_PLAN), roster: [star], conf: [], nat: [] };
  const taken = new Set([star.name]); t.conf = newSchools(CONFERENCE, taken); t.nat = newSchools(NATIONAL, taken);
  const strokes = C.shuffle(['Freestyle', 'Freestyle', 'Backstroke', 'Backstroke', 'Breaststroke', 'Breaststroke', 'Butterfly', 'Butterfly', 'Individual Medley']), years = [1, 2, 2, 2, 3, 3, 3, 4, 4], fibers = C.shuffle(['fast', 'fast', 'fast', 'combo', 'combo', 'combo', 'combo', 'slow', 'slow']);
  strokes.forEach((specialty, i) => t.roster.push(C.newSwimmer({ name: newName(taken, t.roster), specialty, fiber: fibers[i], year: years[i], lift: .15 + .75 * (years[i] - 1), talent: rand(.9, 1.12), look: { skin: any(SKIN), cap: t.cap } })));
  schedule(t); return t;
}
/* Scores are kept by school name, so yours may not match anyone else's. */
function cleanName(name) { const n = String(name || '').replace(/\s+/g, ' ').trim() || HOME; return CONFERENCE.concat(NATIONAL).some(s => s[0].toLowerCase() === n.toLowerCase()) ? n + ' SC' : n; }
/* Safe at any time, even in the middle of a meet. */
function rename(t, name) {
  const old = t.name, now = cleanName(name), m = t.meet; if (now === old) return now; t.name = now;
  if (m) {
    m.scores = Object.fromEntries(Object.entries(m.scores).map(([k, v]) => [k === old ? now : k, v]));
    for (const x of [].concat(...m.log.map(l => l.rows), ...(m.heat ? [m.heat.a, m.heat.b, m.heat.out] : []))) if (x.school === old) { if (x.name === old) x.name = now; x.school = now; }
  }
  return now;
}
/* Saves from the four-swimmer game, or from the one-swimmer game before it. */
function upgrade(old, name) {
  if (old.v === 2) return old;
  const list = (old.roster || [old]).map((c, i) => { const n = C.newSwimmer({ name: c.name, specialty: c.specialty, fiber: c.fiber, year: Math.min(YEARS, c.year || 1), look: c.look, talent: c.talent }); Object.assign(n.stats, c.stats); return Object.assign(C.fresh(n), { xp: c.xp || 0, level: c.level || 1, points: c.points || 0, perks: c.perks || [], medals: c.medals || [0, 0, 0] }); });
  const t = newTeam(cleanName(old.roster ? old.name : name || old.team), list[0]);
  for (const c of list.slice(1)) { let i = t.roster.findIndex(x => !list.includes(x) && x.specialty === c.specialty); if (i < 0) i = t.roster.findIndex(x => !list.includes(x)); t.roster[i] = c; }
  if (old.roster) Object.assign(t, { titles: old.titles || 0, medals: old.medals, alumni: (old.alumni || []).map(a => Object.assign({}, a)) });
  else t.medals = (old.medals || [0, 0, 0]).slice();
  return t;
}
const rivalName = t => t.conf[0].name;
/* Six of the seven conference teams, home and away, with the rival last on senior day. */
function schedule(t) {
  const others = C.shuffle(t.conf.slice(1).map(s => s.name)).slice(0, 5); t.opponents = others.concat(rivalName(t)).map((name, i) => ({ week: DUALS[i], name, home: i % 2 === 1 }));
}
function meetAt(t, week) {
  if (week === INVITE) return { kind: 'invite', name: KINDS.invite.name };
  if (week === CONF) return { kind: 'conf', name: KINDS.conf.name };
  if (week === NATS) return { kind: 'nats', name: KINDS.nats.name };
  const o = t.opponents.find(x => x.week === week); return o ? { kind: 'dual', name: (o.home ? 'vs. ' : 'at ') + o.name, vs: o.name, home: o.home } : null;
}
const nextMeet = t => { for (let w = t.week; w <= WEEKS; w++) { const m = meetAt(t, w); if (m) return Object.assign({ week: w }, m); } return null; };
const qualified = c => Object.keys(c.cuts).length > 0;
/* After conference only the national qualifiers are still in season. */
const active = (t, c) => t.week <= CONF || qualified(c);

/* ---------- The week ---------- */
const GROUPS = [['sprint', 'Sprint'], ['mid', 'Middle distance'], ['dist', 'Distance']];
const groupOf = (t, c) => (t.split ? c.group : 'all');
const planFor = (t, c) => t.plans[groupOf(t, c)];
/* You can only stand at one end of the pool. */
const care = (t, c) => (!t.split ? 1 : c.group === t.deck ? 1.14 : .95);
/* The assistant: a safe season plan that never pushes and tapers late. */
function suggest(t, g) {
  const w = t.week, m = nextMeet(t), big = m && m.kind !== 'dual' && m.week - w <= 0, own = { all: 'mix', sprint: 'sprint', mid: 'pace', dist: 'threshold' }[g];
  if (big) return { work: g === 'all' ? 'pace' : own, volume: 'taper', lift: 'off' };
  if (w <= 4) return { work: g === 'sprint' ? 'skills' : 'base', volume: 'normal', lift: 'maintain' };
  if (w === 17 || w === 18) return { work: g === 'sprint' ? 'pace' : w === 17 ? 'threshold' : 'base', volume: w === 17 ? 'heavy' : 'normal', lift: 'maintain' };
  if (w % 4 === 0) return { work: 'skills', volume: 'easy', lift: 'maintain' };
  /* Never two threshold or VO2 weeks in a row. */
  const work = { all: ['mix', 'pace', 'threshold'], sprint: ['sprint', 'pace', 'sprint'], mid: ['pace', 'vo2', 'base'], dist: ['base', 'threshold', 'pace'] }[g][w % 3];
  return { work, volume: 'normal', lift: g === 'sprint' ? 'heavy' : g === 'dist' ? 'off' : 'maintain' };
}
/* Train Monday to Friday, then race on Saturday if there is a meet. */
function runWeek(t) {
  const extra = NOTES[t.week];
  for (const c of t.roster) {
    if (!active(t, c)) { C.settle(c, t.week, 'Season over'); continue; }
    if (c.bed) { C.rest(c); c.bed = false; C.settle(c, t.week, 'Sick'); continue; }
    const p = planFor(t, c); C.trainWeek(c, p, care(t, c), extra); if (!t.split || c.group === t.deck) C.testSet(c, t.week);
    if (C.settle(c, t.week, C.WORK[p.work].name + ', ' + C.VOLUME[p.volume].name.toLowerCase())) t.stories.push({ who: c.name, id: 'sick' });
  }
  const m = meetAt(t, t.week); if (m) startMeet(t, m); else nextWeek(t);
}
function nextWeek(t) {
  t.week++; t.meet = null; t.phase = 'week';
  if (t.week > WEEKS || (t.week > CONF && !t.roster.some(qualified))) { t.phase = 'over'; t.stories = []; return; }
  t.stories = t.stories.filter(s => active(t, t.roster.find(c => c.name === s.who)));
  if (!t.stories.length && Math.random() < .34) {
    const finals = !!(NOTES[t.week] || {}).finals, late = t.week === CONF, fresh = C.STORY.filter(s => !s.sick && !t.seen.includes(s.id));
    const pool = fresh.filter(s => !!s.late === late && !!s.finals === finals), who = t.roster.filter(c => active(t, c));
    if (pool.length) { const s = any(pool); t.seen.push(s.id); t.stories.push({ who: any(who).name, id: s.id }); }
  }
}
function choose(t, side) { const { who, id } = t.stories.shift(); return C.choose(t.roster.find(c => c.name === who), id, side); }

/* ---------- Lineups ---------- */
/* Best swimmers in their best events, within the entry limits. f(swimmer, event) is lower for faster. */
function fill(count, f, ids, per, solo) {
  const all = [], used = Array(count).fill(0), out = {}; ids.forEach(id => { out[id] = []; });
  for (const id of ids) for (let i = 0; i < count; i++) { const v = f(i, S.evById(id)); if (v !== null) all.push([v, i, id]); }
  all.sort((a, b) => a[0] - b[0]);
  /* Two in every event first, then the extras. Otherwise the quickest swimmers crowd a few events and leave others nearly empty. */
  for (const most of [Math.min(2, per), per]) for (const [, i, id] of all) if (used[i] < solo && out[id].length < most && !out[id].includes(i)) { out[id].push(i); used[i]++; }
  return out;
}
/* What the assistant expects from the stopwatch, the specialty and the group. */
function project(c, ev) { const w = { sprint: .8, mid: .45, dist: .12 }[C.zoneOf(ev.dist)]; const r = w * c.stats.speed + (1 - w) * c.stats.endurance + (c.specialty === ev.stroke ? 1 : 0) + (c.pace[C.zoneOf(ev.dist)] - 40) * .02; return 1.2 - .011 * r - .003 * (c.stats.technique + c.stats.walls) / 2; }
/* The assistant's opinion of where someone belongs. The 1000 is only swum in duals. */
/* Measured against teammates, or whichever distance the whole team trained for would top every list. */
function bestEvents(t, c, n) {
  const edge = ev => project(c, ev) - t.roster.reduce((a, x) => a + project(x, ev), 0) / t.roster.length;
  return S.EVENTS.filter(e => e.id !== 'free1000').map(e => [edge(e), e]).sort((a, b) => a[0] - b[0]).slice(0, n).map(x => x[1]);
}
function lineup(t, kind) {
  const k = KINDS[kind], solo = k.events.filter(id => !S.evById(id).relay), out = fill(t.roster.length, (i, ev) => { const c = t.roster[i]; if (c.bed || (kind === 'nats' && !c.cuts[ev.id])) return null; return project(c, ev); }, solo, kind === 'nats' ? SIZE : k.per, MAX_SOLO);
  const legs = Array(t.roster.length).fill(0);
  for (const id of k.events) { const ev = S.evById(id); if (!ev.relay) continue; out[id] = relayTeam(t, ev, legs); }
  return out;
}
function relayTeam(t, ev, legs) {
  const free = t.roster.map((c, i) => i).filter(i => !t.roster[i].bed && legs[i] < MAX_RELAY), team = Array(4).fill(null);
  /* Fill the hardest legs to cover first; freestyle is last because anyone can swim it. */
  for (const leg of [1, 0, 2, 3]) { const e = S.evById(ev.legs[leg]); free.sort((a, b) => project(t.roster[a], e) - project(t.roster[b], e)); team[leg] = free.shift(); }
  team.forEach(i => legs[i]++); return team;
}
const soloCount = (m, i) => Object.entries(m.lineup).filter(([id, l]) => !S.evById(id).relay && l.includes(i)).length;
const relayCount = (m, i) => Object.entries(m.lineup).filter(([id, l]) => S.evById(id).relay && l.includes(i)).length;
/* Why swimmer i cannot be added to an event, or ''. */
function blocked(t, id, i) {
  const m = t.meet, c = t.roster[i], ev = S.evById(id);
  if (c.bed) return 'Sick'; if (m.lineup[id].includes(i)) return '';
  if (m.kind === 'nats' && !c.cuts[id]) return 'No cut';
  if (ev.relay) return relayCount(m, i) >= MAX_RELAY ? 'Four relays already' : '';
  return soloCount(m, i) >= MAX_SOLO ? 'Three events already' : m.lineup[id].length >= (m.kind === 'nats' ? SIZE : KINDS[m.kind].per) ? 'Event is full' : '';
}

/* ---------- Running a meet ---------- */
const fieldSchools = (t, m) => (m.kind === 'dual' ? t.conf.filter(s => s.name === m.vs) : m.kind === 'nats' ? t.nat : t.conf);
function startMeet(t, m) {
  const k = KINDS[m.kind], solo = k.events.filter(id => !S.evById(id).relay), schools = fieldSchools(t, m);
  t.meet = Object.assign({ at: 0, started: false, lineup: lineup(t, m.kind), scores: {}, log: [], heat: null, theirs: {} }, m); t.phase = 'meet';
  t.meet.scores[t.name] = 0; for (const s of schools) { t.meet.scores[s.name] = 0; t.meet.theirs[s.name] = fill(SIZE, (i, ev) => rivalFactor(s.roster[i], ev), solo, k.per, MAX_SOLO); }
}
const eventNow = m => S.evById(KINDS[m.kind].events[m.at]);
const meetDone = m => m.at >= KINDS[m.kind].events.length;
/* A sensible plan for anyone you are not coaching yourself. */
const usual = ev => { const d = ev.relay ? ev.dist / 4 : ev.dist; return { pace: d === 50 ? 'all' : d === 100 ? 'late' : 'steady', focus: 'stroke', talk: 'quiet' }; };
const swim = (t, i, ev) => new S.Race(Object.assign(C.raceOptions(t.roster[i], ev), { event: ev, plan: usual(ev) })).run().finish * ev.mult;
function tire(t, i, m) { C.tire(t.roster[i], KINDS[m.kind].tired, 'race'); }
const theirTime = (r, ev, k) => ev.par * (rivalFactor(r, ev) + k.slow + rand(-.007, .007));
/* Gets the next event ready: entries, prelims at a championship, and who is in which final. Kept in the save. */
function prepare(t) {
  const m = t.meet, k = KINDS[m.kind], ev = eventNow(m); if (m.heat) return m.heat; m.started = true;
  const mine = m.lineup[ev.id], schools = fieldSchools(t, m), h = m.heat = { id: ev.id, a: [], b: [], out: [] };
  if (ev.relay) {
    const legs = ev.legs.map(S.evById);
    for (const s of schools) {
      /* Each school puts its best on each leg; a flat start in the time is what the flying start gives back. */
      const free = s.roster.slice(), par = [1, 0, 2, 3].reduce((a, leg) => { const e = legs[leg]; free.sort((x, y) => rivalFactor(x, e) - rivalFactor(y, e)); return a + e.par * rivalFactor(free.shift(), e); }, 0);
      h.a.push({ name: s.name, school: s.name, time: par - 1.5 + ev.par * (k.slow + rand(-.005, .005)) });
    }
    if (mine.length === 4 && mine.every(i => i !== null)) h.a.push({ me: mine.slice(), name: t.name, school: t.name });
    seed(h.a); return h;
  }
  const field = mine.map(i => ({ me: i, name: t.roster[i].name, school: t.name }));
  for (const s of schools) for (const i of m.theirs[s.name][ev.id]) field.push({ r: i, name: s.roster[i].name, school: s.name });
  if (!k.finals) { h.a = field; seed(h.a, x => (x.me === undefined ? rivalFactor(rosterOf(t, x), ev) : project(t.roster[x.me], ev))); return h; }
  for (const x of field) { x.prelim = x.me === undefined ? theirTime(rosterOf(t, x), ev, k) + ev.par * .005 : swim(t, x.me, ev); if (x.me !== undefined) { tire(t, x.me, m); note(t, x.me, ev, x.prelim, x); } }
  field.sort((a, b) => a.prelim - b.prelim); field.forEach((x, i) => { x.seed = i + 1; });
  h.a = field.slice(0, 8); h.b = field.slice(8, 16); h.out = field.slice(16); seed(h.a); return h;
}
const rosterOf = (t, x) => t.conf.concat(t.nat).find(s => s.name === x.school).roster[x.r];
function seed(list, by) { if (by) list.sort((a, b) => by(a) - by(b)); list.forEach((x, i) => { x.lane = LANE[i]; }); }
/* Which of yours you can coach in this event: roster indexes, or the relay. */
const coachable = h => h.a.filter(x => x.me !== undefined).map(x => x.me);
/* Set up a race to watch. who is a roster index, or an array for a relay. Everyone else's time is settled now. */
function raceFor(t, who) {
  const m = t.meet, h = m.heat, ev = S.evById(h.id), k = KINDS[m.kind], relay = Array.isArray(who), hero = h.a.find(x => (relay ? Array.isArray(x.me) : x.me === who));
  for (const x of h.a) if (x !== hero && x.time === undefined) x.time = x.me === undefined ? theirTime(rosterOf(t, x), ev, k) : swim(t, x.me, ev);
  /* The camera is on lane 4, so whoever you coach swims there. */
  const lead = h.a.find(x => x.lane === 4); if (lead && lead !== hero) [lead.lane, hero.lane] = [hero.lane, 4];
  hero.lane = 4;
  const entries = h.a.filter(x => x !== hero).map(x => ({ lane: x.lane, name: x.name, time: x.time, mate: x.school === t.name, riv: x.school === rivalName(t), key: x.name }));
  const base = { event: ev, plan: Object.assign({}, t.plan), entries, name: hero.name };
  return relay ? Object.assign(base, { legs: who.map((i, leg) => C.raceOptions(t.roster[i], S.evById(ev.legs[leg]))), names: who.map(i => t.roster[i].name), looks: who.map(i => t.roster[i].look) })
    : Object.assign(C.raceOptions(t.roster[who], ev), base, { look: t.roster[who].look });
}
/* Best times, records and national cuts. */
function note(t, i, ev, time, x) {
  const c = t.roster[i]; if (!c.best[ev.id] || time < c.best[ev.id]) { x.pb = !!c.best[ev.id]; c.best[ev.id] = time; }
  if (!t.records[ev.id] || time < t.records[ev.id].time) t.records[ev.id] = { time, name: c.name, season: t.season };
  if (ev.id !== 'free1000' && t.week <= CONF && time <= cutTime(ev) && !c.cuts[ev.id]) { x.cut = true; c.cuts[ev.id] = time; }
}
/* Finish the event. race is the one you watched, or null to let everyone swim it on the usual plan. */
function finishEvent(t, race) {
  const m = t.meet, h = prepare(t), ev = S.evById(h.id), k = KINDS[m.kind], hero = race && h.a.find(x => x.lane === 4);
  if (race) hero.time = race.finish * ev.mult;
  for (const x of h.a.concat(h.b)) if (x.time === undefined) {
    if (x.me === undefined) x.time = theirTime(rosterOf(t, x), ev, k);
    else if (ev.relay) x.time = new S.Relay({ event: ev, plan: usual(ev), legs: x.me.map((i, leg) => C.raceOptions(t.roster[i], S.evById(ev.legs[leg]))) }).run().finish;
    else x.time = swim(t, x.me, ev);
  }
  const by = (a, b) => a.time - b.time, rows = h.a.sort(by).concat(h.b.sort(by), h.out); rows.forEach((x, i) => { x.place = i + 1; });
  /* What it came down to, for the look back. */
  const cut = n => h.b.concat(h.out).length && h.a.concat(h.b, h.out).find(x => x.seed === n);
  for (const x of rows) if (x.me !== undefined) {
    const line = x.seed > 16 ? 16 : x.seed > 8 ? 8 : 0, at = line && cut(line);
    if (at) x.miss = { what: line === 8 ? 'final' : 'score', by: x.prelim - at.prelim };
    else if (x.place > 1) x.miss = { what: 'win', by: x.time - rows[0].time };
  }
  if (race && !ev.relay) { const short = race.emptyAt === null ? 0 : (race.total - race.emptyAt) * ev.mult; hero.run = { end: short > ev.dist * .04 ? 'empty' : race.energy > .12 && race.plan.pace !== 'all' ? 'left' : 'even', talk: Math.sign(race.talk) }; }
  const pts = ev.relay ? (k.finals ? FINAL_POINTS.map(p => p * 2) : DUAL_RELAY) : k.finals ? FINAL_POINTS : DUAL_POINTS; let won = 0;
  rows.forEach((x, i) => { const p = i < (k.finals ? 16 : 8) ? pts[i] || 0 : 0; x.pts = p; m.scores[x.school] = (m.scores[x.school] || 0) + p; if (x.school === t.name) won += p; });
  for (const x of rows) if (x.me !== undefined) {
    const list = ev.relay ? x.me : [x.me], medal = k.medals && x.place <= 3;
    if (ev.relay) { if (!t.records[ev.id] || x.time < t.records[ev.id].time) t.records[ev.id] = { time: x.time, name: x.me.map(i => t.roster[i].name.split(' ').pop()).join(', '), season: t.season }; }
    else if (x.time !== undefined) note(t, x.me, ev, x.time, x);
    if (medal) t.medals[x.place - 1]++;
    for (const i of list) { const c = t.roster[i]; tire(t, i, m); C.addXp(c, x.place === 1 ? 10 : x.place <= 3 ? 7 : 4); c.conf = clamp(c.conf + (x.place === 1 ? 4 : x.place <= 3 ? 2 : x.pb ? 2 : x.place > 8 ? -2 : -.5) + (x.pb ? 1 : 0), 0, 100); if (medal) c.medals[x.place - 1]++; }
  }
  m.log.push({ id: ev.id, pts: won, rows: rows.filter((x, i) => i < 3 || x.me !== undefined).map(x => ({ name: x.name, school: x.school, mine: x.me !== undefined, place: x.place, time: x.time ?? x.prelim, pb: x.pb, cut: x.cut, pts: x.pts, miss: x.miss, run: x.run })) });
  m.heat = null; m.at++; return rows;
}
const table = (t, m) => Object.entries(m.scores).map(([name, pts]) => ({ name, pts, you: name === t.name, riv: name === rivalName(t) })).sort((a, b) => b.pts - a.pts || (b.you ? 1 : 0) - (a.you ? 1 : 0));
function endMeet(t) {
  const m = t.meet, rows = table(t, m), place = rows.findIndex(r => r.you) + 1, won = place === 1;
  const res = { week: t.week, kind: m.kind, name: m.name, place, of: rows.length, us: m.scores[t.name], them: m.kind === 'dual' ? m.scores[m.vs] : null, won,
    swims: m.log.flatMap(l => l.rows.filter(r => r.mine).map(r => ({ id: l.id, who: r.name, place: r.place, time: Math.round(r.time * 1e4) / 1e4, pb: r.pb, cut: r.cut, pts: r.pts, miss: r.miss, run: r.run }))) };
  t.results.push(res);
  if (m.kind === 'dual') { t.duals[won ? 0 : 1]++; for (const c of t.roster) c.conf = clamp(c.conf + (won ? 4 : -3), 0, 100); t.prestige += won ? .8 : 0; }
  if (m.kind === 'conf') { if (won) t.titles++; t.prestige += [16, 11, 8, 5, 3, 1, -1, -3][place - 1]; }
  if (m.kind === 'nats') t.prestige += Math.min(20, res.us / 6);
  for (const c of t.roster) C.morning(c);
  nextWeek(t); return res;
}

/* ---------- Looking back ----------
   One finished season, small enough to keep: results, every swim, everyone's curves, and what a coach should take from it. */
const round = n => Math.round(n * 10) / 10;
function book(t) {
  const swimmers = t.roster.map(c => ({ name: c.name, year: c.year, kind: C.kind(c), group: c.group, fiber: c.fiber, v: C.verdict(c, CONF), from: Object.assign({}, c.from), to: Object.assign({}, c.stats),
    log: c.log.map(d => ({ week: d.week, what: d.what, fit: round(d.fit), form: round(d.form), fat: round(d.fat) })) }));
  const b = { season: t.season, duals: t.duals.slice(), meets: t.results.map(r => Object.assign({}, r)), swimmers };
  return Object.assign(b, lessons(t, b));
}
const some = (a, n) => { const l = a.slice(0, n), more = a.length - l.length; if (more) l.push(more + ' more'); return l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1] : l[0] || ''; };
const evLabel = id => { const e = S.evById(id); return e.relay ? e.name.toLowerCase() : e.dist + ' ' + (e.stroke === 'Individual Medley' ? 'IM' : e.stroke.toLowerCase()); };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
function lessons(t, b) {
  const fix = [], good = [], n = b.swimmers.length, is = w => b.swimmers.filter(s => s.v.word === w), names = l => some(l.map(s => s.name), 3);
  const conf = b.meets.find(r => r.kind === 'conf'), nats = b.meets.find(r => r.kind === 'nats'), swims = conf && conf.swims || [], solo = swims.filter(s => !S.evById(s.id).relay);
  // The taper
  const tired = is('Too tired'), lost = is('Lost fitness'), on = b.swimmers.filter(s => s.v.on).length;
  if (tired.length > 1) fix.push(`${tired.length} of ${n} raced conference on tired legs: ${names(tired)}. Go light a week sooner, and drop threshold, VO2 and heavy lifting before that.`);
  if (lost.length > 1) fix.push(`${lost.length} of ${n} were past their best by conference: ${names(lost)}. The rest began too early, or the work stopped changing.`);
  if (on >= n * .7) good.push(`The taper worked. ${on} of ${n} were at their best for conference.`);
  // Training
  const weeks = s => s.log.filter(d => d.week && d.week <= CONF), sick = b.swimmers.map(s => [s, weeks(s).filter(d => d.what === 'Sick').length]).filter(x => x[1]).sort((a, z) => z[1] - a[1]), days = sick.reduce((a, x) => a + x[1], 0);
  if (days > n) fix.push(`Illness cost ${plural(days, 'training week')} across the team. ${sick[0][0].name} missed the most, with ${sick[0][1]}. Go easy the week after a meet or the training trip, when fatigue has piled up.`);
  else if (days <= n * .2) good.push(days ? `Almost nobody got sick: ${plural(days, 'week')} lost across the whole team.` : 'Nobody lost a week to illness.');
  const same = Array.from({ length: CONF }, (_, i) => new Set(b.swimmers.map(s => (s.log[i + 1] || {}).what).filter(x => x && x !== 'Sick')).size < 2).filter(Boolean).length;
  if (same > CONF * .8) fix.push('Everyone did the same training nearly all season. Splitting into groups gives sprinters and distance swimmers work that suits them.');
  const off = b.swimmers.filter(s => Math.abs(C.ZONES.indexOf(s.group) - C.ZONES.indexOf(C.AIM[s.fiber])) > 1);
  if (off.length && same <= CONF * .8) fix.push(`${names(off)} trained in a group that does not suit ${off.length > 1 ? 'their muscle types' : 'their muscle type'}.`);
  // Racing
  const close = l => l.filter(s => s.miss && s.miss.by >= 0 && s.miss.by < S.evById(s.id).par * (s.miss.what === 'win' ? .003 : .004)).sort((a, z) => a.miss.by / S.evById(a.id).par - z.miss.by / S.evById(z.id).par);
  const what = { final: 'missed the A final', score: 'missed scoring', win: 'missed winning' }, near = close(swims.concat(nats && nats.swims || []));
  if (near.length) fix.push(`Close ones at the championships: ${near.slice(0, 3).map(s => `${s.who} ${what[s.miss.what]} in the ${evLabel(s.id)} by ${Math.max(.01, s.miss.by).toFixed(2)}`).join('; ')}.`);
  for (const r of b.meets.filter(r => r.kind === 'dual' && !r.won && r.them - r.us <= 20).sort((a, z) => (a.them - a.us) - (z.them - z.us)).slice(0, 1)) {
    const d = r.them - r.us, relay = (r.swims || []).find(s => S.evById(s.id).relay && s.place === 2);
    fix.push(`You lost ${r.name} by ${plural(d, 'point')}.${relay && d < 14 ? ` Winning the ${evLabel(relay.id)} would have turned it: a relay swings 14 points.` : ' Look for events where a third entry could pick up a point or two.'}`);
  }
  const runs = b.meets.flatMap(r => (r.swims || []).map(s => s.run).filter(Boolean)), rate = f => runs.filter(f).length;
  if (runs.length >= 3) {
    const empty = rate(r => r.end === 'empty'), left = rate(r => r.end === 'left'), even = rate(r => r.end === 'even'), bad = rate(r => r.talk < 0), of = `of the ${runs.length} solo races you coached`;
    if (empty / runs.length >= .35) fix.push(`They ran out of energy in ${empty} ${of}. Make the move later, or bring them in fresher.`);
    if (left / runs.length >= .35) fix.push(`They finished with energy to spare in ${left} ${of}. Let them go sooner.`);
    if (even / runs.length >= .6) good.push(`Your pacing was right in ${even} ${of}.`);
    if (bad / runs.length >= .35) fix.push(`Your last words backfired in ${bad} ${of}. Calm works on a nervous swimmer, and fire needs some confidence to land on.`);
  }
  // Where the points came from
  if (solo.length) {
    const by = S.STROKES.map(k => [k, solo.filter(s => S.evById(s.id).stroke === k).reduce((a, s) => a + (s.pts || 0), 0) / S.EVENTS.filter(e => e.stroke === k && KINDS.conf.events.includes(e.id)).length]).sort((a, z) => z[1] - a[1]), word = k => (k === 'Individual Medley' ? 'IM' : k.toLowerCase()), low = by[by.length - 1];
    if (low[1] < by[0][1] * .4) fix.push(`Only ${plural(Math.round(low[1]), 'point')} an event in ${word(low[0])} at conference, against ${Math.round(by[0][1])} in ${word(by[0][0])}. Keep that in mind when you sign recruits.`);
    if (by[0][1] > 0) good.push(`${by[0][0] === 'Individual Medley' ? 'IM' : by[0][0]} was your best stroke at conference, at ${plural(Math.round(by[0][1]), 'point')} an event.`);
    const pb = solo.filter(s => s.pb).length; if (pb / solo.length >= .5) good.push(`${pb} of ${solo.length} individual swims at conference were best times.`);
  }
  const grew = b.swimmers.map(s => [s, C.STATS.reduce((a, k) => a + s.to[k] - s.from[k], 0)]).sort((a, z) => z[1] - a[1])[0]; if (grew && grew[1] > .5) good.push(`${grew[0].name} improved the most from September.`);
  if (!fix.length) fix.push('Nothing stands out. Better recruits are the next step.');
  return { fix, good };
}

/* ---------- Off-season ---------- */
/* Ready now, solid, or raw with a high ceiling. Better programs get better letters back. */
function scout(t) {
  const taken = names(t), base = .1 + t.prestige * .013, kinds = [[.95, .86], [.3, 1.02], [-.35, 1.28]], strokes = C.shuffle(S.STROKES.concat(S.STROKES, ['Freestyle']));
  const have = s => t.roster.filter(c => c.specialty === s).length; strokes.sort((a, b) => have(a) - have(b));
  const mates = t.roster.slice();
  return Array.from({ length: t.open * 2 + 2 }, (_, n) => {
    const kind = n % 3, [lift, talent] = kinds[kind], specialty = strokes[n % strokes.length], c = C.newSwimmer({ name: newName(taken, mates), specialty, fiber: any(['fast', 'combo', 'slow']), lift: base + lift, talent: talent + rand(-.06, .06), look: { skin: any(SKIN), cap: t.cap } });
    const dist = specialty === 'Individual Medley' ? 200 : c.fiber === 'slow' ? (specialty === 'Freestyle' ? 500 : 200) : 100, ev = S.EVENTS.find(e => e.stroke === specialty && e.dist === dist);
    c.scout = { event: ev.id, time: new S.Race(Object.assign(C.raceOptions(c, ev), { pace: 45, event: ev, plan: usual(ev) })).run().finish * ev.mult * (1 + rand(-.004, .004)), kind }; mates.push(c); return c;
  });
}
function endSeason(t) {
  const leaving = t.roster.filter(c => c.year >= YEARS), conf = t.results.find(r => r.kind === 'conf'), nats = t.results.find(r => r.kind === 'nats');
  t.history.push({ season: t.season, duals: t.duals.slice(), conf: conf.place, nats: nats && nats.us ? nats.place : null, natPts: nats ? nats.us : 0, book: book(t) });
  t.history.slice(0, -BOOKS).forEach(h => { delete h.book; });
  t.alumni.push(...leaving.map(c => ({ name: c.name, medals: c.medals, season: t.season })));
  t.roster = t.roster.filter(c => c.year < YEARS); t.roster.forEach(c => C.summer(c, c.log.length > CONF ? CONF : 0)); t.left = leaving.map(c => c.name); t.open = SIZE - t.roster.length;
  t.prestige = clamp(t.prestige * .88, 0, 100); t.season++; t.week = 1; t.results = []; t.duals = [0, 0]; t.seen = []; t.stories = []; t.meet = null;
  const taken = names(t); for (const s of t.conf.concat(t.nat)) s.roster = s.roster.map((r, i) => (r.year >= YEARS ? rival(taken, i, s.base, 1) : Object.assign(r, { year: r.year + 1, f: r.f - .002 })));
  for (const s of t.conf.concat(t.nat)) { const mean = s.roster.reduce((a, r) => a + r.f, 0) / SIZE, want = s.base + SPREAD / 2; s.roster.forEach(r => { r.f += (want - mean) * .5; }); }
  schedule(t); t.phase = 'recruit'; t.recruits = scout(t);
}
function sign(t, k) { const c = t.recruits.splice(k, 1)[0]; t.roster.push(c); if (--t.open > 0) return c; t.recruits = null; t.phase = 'week'; return c; }

const api = { HOME, BOOKS, cleanName, rename, book, evLabel, SIZE, YEARS, WEEKS, INVITE, CONF, NATS, NOTES, KINDS, GROUPS, MAX_SOLO, MAX_RELAY, monday, phase, newTeam, upgrade, rivalName, meetAt, nextMeet, qualified, active, groupOf, planFor, suggest, runWeek, choose, lineup, blocked, soloCount, relayCount,
  eventNow, meetDone, prepare, coachable, raceFor, finishEvent, table, endMeet, cutTime, endSeason, sign, bestEvents };
if (node) module.exports = api; else root.Team = api;
})(typeof self !== 'undefined' ? self : this);
