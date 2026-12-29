// Ten swimmers, one coach: the calendar, groups, lineups, scoring and the off-season.
const test = require('node:test');
const assert = require('node:assert');
const S = require('../sim.js');
const C = require('../career.js');
const T = require('../team.js');

const star = () => C.newSwimmer({ name: 'Star', specialty: 'Freestyle', fiber: 'combo', look: { skin: '#5b3622', cap: '#e5262b' }, lift: .5 });
const make = () => T.newTeam('Test', star());
const swimMeet = t => { while (!T.meetDone(t.meet)) T.finishEvent(t, null); return T.endMeet(t); };
const talk = t => { while (t.stories.length) T.choose(t, Math.random() < .5 ? 'a' : 'b'); };
const to = (t, week) => { while (t.week < week || (t.week === week && t.phase !== 'meet' && T.meetAt(t, week))) { talk(t); if (t.phase === 'week') T.runWeek(t); else if (t.phase === 'meet') swimMeet(t); else break; } };
const season = t => { while (t.phase !== 'over') { talk(t); if (t.phase === 'week') T.runWeek(t); else if (t.phase === 'meet') swimMeet(t); } };

test('the season runs from September to March with the meets in the right order', () => {
  const t = make(), iso = w => T.monday(1, w).toISOString().slice(0, 10), meets = [];
  assert.equal(iso(1), '2026-09-07'); assert.equal(iso(T.WEEKS).slice(5, 7), '03'); assert.equal(iso(T.CONF).slice(5, 7), '02'); assert.equal(iso(T.INVITE).slice(5, 7), '11');
  for (let s = 1; s < 8; s++) assert.equal(T.monday(s, 1).getUTCDay(), 1);
  for (let w = 1; w <= T.WEEKS; w++) { const m = T.meetAt(t, w); if (m) meets.push(m.kind); }
  assert.equal(meets.join(' '), 'dual dual dual invite dual dual dual conf nats');
  assert.equal(new Set(t.opponents.map(o => o.name)).size, 6); assert.equal(t.opponents[5].name, T.rivalName(t));
});
test('everyone together means one plan; groups mean their own', () => {
  const t = make(); t.plans.all = { work: 'base', volume: 'heavy', lift: 'off' }; assert.ok(t.roster.every(c => T.planFor(t, c) === t.plans.all));
  t.split = true; for (const c of t.roster) assert.equal(T.planFor(t, c), t.plans[c.group]); assert.ok(new Set(t.roster.map(c => c.group)).size > 1);
});
test('the group you coach gains more, and is the only one timed', () => {
  const t = make(); t.split = true; t.deck = 'sprint'; const [a, b] = t.roster; t.roster[1] = Object.assign(JSON.parse(JSON.stringify(a)), { name: 'Twin' });
  a.group = 'sprint'; t.roster[1].group = 'mid'; t.plans.mid = Object.assign({}, t.plans.sprint); T.runWeek(t);
  const sum = c => C.STATS.reduce((x, k) => x + c.pending[k] + c.stats[k], 0); assert.ok(sum(t.roster[0]) > sum(t.roster[1])); assert.equal(t.roster[0].tests.length, 1); assert.equal(t.roster[1].tests.length, 0);
});
test('nobody trains from bed', () => { const t = make(), c = t.roster[2]; c.bed = true; T.runWeek(t); assert.equal(c.log[c.log.length - 1].what, 'Sick'); assert.equal(c.bed, false); });
test('lineups respect the entry limits', () => {
  for (const kind of ['dual', 'invite', 'conf']) for (let n = 0; n < 20; n++) {
    const t = make(); t.roster[4].bed = n % 2 === 0; const l = T.lineup(t, kind), k = T.KINDS[kind]; t.meet = { kind, lineup: l };
    for (const id of k.events) { const e = S.evById(id); assert.equal(new Set(l[id]).size, l[id].length); if (e.relay) assert.equal(l[id].filter(i => i !== null && i !== undefined).length, 4); else assert.ok(l[id].length <= k.per); }
    t.roster.forEach((c, i) => { assert.ok(T.soloCount(t.meet, i) <= T.MAX_SOLO); assert.ok(T.relayCount(t.meet, i) <= T.MAX_RELAY); if (c.bed) assert.equal(T.soloCount(t.meet, i) + T.relayCount(t.meet, i), 0); });
  }
});
test('a dual meet scores 9-4-3-2-1 and 11-4', () => {
  const t = make(); to(t, 5); assert.equal(t.meet.kind, 'dual'); while (!T.meetDone(t.meet)) T.finishEvent(t, null);
  const total = T.table(t, t.meet).reduce((a, r) => a + r.pts, 0); assert.ok(total <= 12 * 19 + 2 * 15 && total > 12 * 16 + 2 * 15);   // an event with an empty lane leaves points in the pool
});
test('a championship has prelims, two finals and sixteen scorers', () => {
  const t = make(); to(t, T.CONF); assert.equal(t.meet.kind, 'conf'); T.finishEvent(t, null); T.finishEvent(t, null);
  const h = T.prepare(t); assert.equal(h.id, 'free500'); assert.equal(h.a.length, 8); assert.equal(h.b.length, 8); assert.ok(Math.max(...h.a.map(x => x.prelim)) <= Math.min(...h.b.map(x => x.prelim)));
  while (!T.meetDone(t.meet)) T.finishEvent(t, null);
  const total = T.table(t, t.meet).reduce((a, r) => a + r.pts, 0), full = 13 * 155 + 5 * 2 * 118; assert.ok(total <= full && total > full * .97);
});
test('the race you coach counts, and a reload mid-event keeps the heat', () => {
  let t = make(); to(t, 5);
  for (let n = 0; !T.meetDone(t.meet); n++) {
    T.prepare(t); t = JSON.parse(JSON.stringify(t)); const mine = T.coachable(T.prepare(t)); if (!mine.length) { T.finishEvent(t, null); continue; }
    const o = T.raceFor(t, mine[n % mine.length]), race = (o.legs ? new S.Relay(o) : new S.Race(o)).run(); assert.equal(new Set(o.entries.map(e => e.lane).concat(4)).size, o.entries.length + 1);
    const rows = T.finishEvent(t, race), me = rows.find(r => r.lane === 4); assert.ok(Math.abs(me.time - race.finish * race.ev.mult) < 1e-9); assert.equal(me.place, race.results().find(r => r.you).place);
  }
});
test('relays finish, split correctly and count every leg', () => {
  const t = make(); for (const ev of S.RELAYS) { const legs = [2, 0, 3, 1].map((i, n) => C.raceOptions(t.roster[i], S.evById(ev.legs[n])));
    const r = new S.Relay({ event: ev, legs, names: ['a', 'b', 'c', 'd'], plan: S.DEFAULT_PLAN, level: 'conference' }).run(); assert.ok(r.finish > 0 && !r.dq); assert.equal(r.splits.length, ev.lengths); assert.ok(Math.abs(r.d - ev.dist) < 1e-9);
    assert.ok(Math.abs(r.legs.reduce((a, l) => a + l.finish, 0) - r.finish) < 1e-9); assert.equal(r.results().length, 8); }
});
test('only swimmers with a cut go on after conference', () => {
  const t = make(); to(t, T.CONF); while (!T.meetDone(t.meet)) T.finishEvent(t, null); t.roster.forEach(c => { c.cuts = {}; }); T.endMeet(t); assert.equal(t.phase, 'over');
  const u = make(); to(u, T.CONF); while (!T.meetDone(u.meet)) T.finishEvent(u, null); u.roster.forEach(c => { c.cuts = {}; }); u.roster[0].cuts = { free50: 18.4 }; T.endMeet(u); assert.equal(u.week, T.CONF + 1); to(u, T.NATS);
  assert.deepEqual(u.meet.lineup.free50, [0]); assert.deepEqual(u.meet.lineup.free100, []); swimMeet(u); assert.equal(u.phase, 'over'); assert.ok(u.results.some(r => r.kind === 'nats'));
});
test('seniors graduate and a class is signed, season after season', () => {
  const t = make();
  for (let s = 1; s <= 5; s++) { season(t); const seniors = t.roster.filter(c => c.year === T.YEARS).length; T.endSeason(t); assert.equal(t.recruits.length, seniors * 2 + 2);
    while (t.phase === 'recruit') T.sign(t, 0); assert.equal(t.roster.length, T.SIZE); assert.equal(new Set(t.roster.map(c => c.name)).size, T.SIZE); assert.equal(t.week, 1); assert.equal(t.season, s + 1); assert.ok(t.roster.every(c => c.log.length === 1)); JSON.parse(JSON.stringify(t)); }
});
test('recruits are a real choice: ready now or more to come', () => {
  let now = 0, raw = 0; for (let n = 0; n < 3; n++) { const t = make(); t.week = T.WEEKS + 1; t.results = [{ kind: 'conf', place: 3 }]; T.endSeason(t); const sum = c => C.STATS.reduce((a, k) => a + c.stats[k], 0); for (const c of t.recruits) { if (c.scout.kind === 0) now = sum(c); if (c.scout.kind === 2) raw = sum(c); } assert.ok(now > raw + 2); }
});
test('saves from the solo and four-swimmer games become a full team', () => {
  const base = (name, year) => ({ name, specialty: 'Butterfly', fiber: 'fast', year, look: { skin: '#5b3622', cap: '#fff' }, talent: 1, stats: { speed: 7, endurance: 5, technique: 6, walls: 5 }, medals: [1, 0, 0], perks: ['kick'], level: 3, xp: 10, points: 1, best: { fly100: 52 } });
  const solo = T.upgrade(base('Old', 1)); assert.equal(solo.roster.length, 10); assert.equal(solo.roster[0].name, 'Old'); assert.equal(solo.roster[0].stats.speed, 7); assert.deepEqual(solo.medals, [1, 0, 0]);
  const four = T.upgrade({ name: 'Bay', roster: [1, 2, 3, 4].map(n => base('S' + n, n)), titles: 2, medals: [3, 1, 0], alumni: [{ name: 'Gone', medals: [0, 0, 0], season: 1 }], season: 4 });
  assert.equal(four.roster.length, 10); for (const n of [1, 2, 3, 4]) assert.equal(four.roster.filter(c => c.name === 'S' + n).length, 1); assert.equal(four.titles, 2); assert.equal(four.week, 1); T.runWeek(four); assert.equal(T.upgrade(four), four);
});
test('good coaching beats careless coaching', () => {
  const any = o => { const k = Object.keys(o); return k[Math.floor(Math.random() * k.length)]; }, own = { sprint: 'sprint', mid: 'pace', dist: 'threshold' };
  const points = good => { let a = 0; for (let n = 0; n < 4; n++) { const t = make(); t.split = true; while (!t.results.some(r => r.kind === 'conf')) { talk(t); if (t.phase === 'meet') { swimMeet(t); continue; }
    for (const g in own) t.plans[g] = !good ? { work: any(C.WORK), volume: any(C.VOLUME), lift: any(C.LIFT) } : t.week >= T.CONF - 1 ? { work: own[g], volume: 'taper', lift: 'off' } : { work: t.week % 4 ? (t.week % 3 ? own[g] : 'pace') : 'skills', volume: t.week % 4 ? 'normal' : 'easy', lift: 'heavy' }; T.runWeek(t); }
    a += t.results.find(r => r.kind === 'conf').us / 4; } return a; };
  const g = points(true), b = points(false); console.log('first-season conference points: good', g.toFixed(0), 'careless', b.toFixed(0)); assert.ok(g > b + 40);
});

test('the assistant sees swimmers as different, and points them at their own stroke', () => {
  let own = 0; const lists = new Set(); for (let n = 0; n < 10; n++) { const t = make(); for (const c of t.roster) { const b = T.bestEvents(t, c, 3); lists.add(b.map(e => e.id).join()); if (b.some(e => e.stroke === c.specialty)) own++; } }
  assert.ok(own > 90, String(own)); assert.ok(lists.size > 15);
});

test('a finished season is kept, small, and says what to fix and what worked', () => {
  const t = make(), sizes = [];
  for (let s = 1; s <= T.BOOKS + 2; s++) {
    season(t); const names = t.roster.map(c => c.name); T.endSeason(t); while (t.phase === 'recruit') T.sign(t, 0);
    const b = t.history[s - 1].book; assert.equal(b.season, s); assert.deepEqual(b.swimmers.map(x => x.name), names);
    assert.ok(b.fix.length && b.good.length <= 8 && b.fix.length <= 10); assert.ok(!/undefined|NaN|null/.test(b.fix.concat(b.good).join())); sizes.push(JSON.stringify(b).length);
    const conf = b.meets.find(r => r.kind === 'conf'); assert.equal(conf.swims.reduce((a, x) => a + x.pts, 0), conf.us);
    for (const x of conf.swims) if (x.miss) assert.ok(x.miss.by >= 0 && ['final', 'score', 'win'].includes(x.miss.what));
  }
  assert.equal(t.history.filter(h => h.book).length, T.BOOKS); assert.ok(!t.history[0].book && t.history[0].conf); assert.ok(Math.max(...sizes) < 80000, String(Math.max(...sizes)));
});
test('the look back blames the right thing', () => {
  const play = f => { const t = make(); while (t.phase !== 'over') { while (t.stories.length) T.choose(t, 'a'); if (t.phase === 'week') { f(t); T.runWeek(t); } else swimMeet(t); } return T.book(t); };
  const grind = play(t => { t.plans.all = { work: 'threshold', volume: 'heavy', lift: 'heavy' }; }); assert.match(grind.fix.join(), /tired legs/); assert.match(grind.fix.join(), /Illness/); assert.match(grind.fix.join(), /same training/);
  const good = play(t => { t.split = true; for (const g of ['sprint', 'mid', 'dist']) { const p = T.suggest(t, g); if (t.week >= 23) { p.volume = t.week === 23 ? 'easy' : 'taper'; p.lift = 'off'; } t.plans[g] = p; } }); assert.match(good.good.join(), /taper worked/); assert.doesNotMatch(good.fix.join(), /same training|tired legs/);
});
test('renaming the team is safe in the middle of a meet, and never clashes with another school', () => {
  assert.equal(T.cleanName('  '), 'South Loop University'); assert.equal(T.cleanName('harbor city'), 'harbor city SC');
  for (const week of [5, T.CONF]) { const t = make(); to(t, week); T.finishEvent(t, null); T.finishEvent(t, null); T.prepare(t); const before = T.table(t, t.meet).find(r => r.you).pts; T.rename(t, 'South Loop University');
    assert.equal(T.table(t, t.meet).find(r => r.you).pts, before); const r = swimMeet(t); assert.ok(r.us >= before); assert.equal(r.us, r.swims.reduce((a, x) => a + x.pts, 0)); assert.ok(!JSON.stringify(t.meet).includes('"Test"')); }
});
