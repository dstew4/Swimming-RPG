// Four swimmers, one coach: attention, relays, team scoring and the off-season.
const test = require('node:test');
const assert = require('node:assert');
const S = require('../sim.js');
const C = require('../career.js');
const T = require('../team.js');

const star = () => T.swimmer({ name: 'Star', specialty: 'Freestyle', fiber: 'combo', look: { skin: '#5b3622', cap: '#e5262b' } });
const make = () => T.newTeam('Test', star());
const any = a => a[Math.floor(Math.random() * a.length)];
const train = (t, days = 14) => { for (let i = 0; i < days && t.days > 0; i++) { while (t.stories.length) T.choose(t, any(['a', 'b'])); T.practice(t); T.dinner(t, ['protein', 'carbs', 'fresh'][i % 3]); } while (t.stories.length) T.choose(t, 'a'); };
const relay = (t, order, id, plan = {}) => { Object.assign(t.plan, S.DEFAULT_PLAN, plan); return new S.Relay(Object.assign(T.relayOptions(t, order, S.RELAYS.find(e => e.id === id)), { level: 'conference' })).run(); };
function meet(t) {
  const level = S.TIERS[t.tier];
  for (let n = 0; n < T.ENTRIES; n++) { const i = [0, 1, 2, 3].find(i => T.swimsOf(t, i) < T.PER_SWIMMER), ev = S.EVENTS[n], o = T.raceOptions(t, i, ev), s = T.enter(t, ev, i); T.afterRace(t, new S.Race(Object.assign(o, { level })).run(), level, s, i); }
  const ev = S.RELAYS[1], o = T.relayOptions(t, [0, 1, 2, 3], ev), s = T.enter(t, ev, null); T.afterRace(t, new S.Relay(Object.assign(o, { level })).run(), level, s);
}

test('a team keeps one calendar for everyone, and nobody is asked to train from bed', () => {
  for (let k = 0; k < 40; k++) {
    const t = make(); let n = 0;
    while (t.days > 0) { while (t.stories.length) T.choose(t, 'a'); T.practice(t); assert.equal(t.phase, 'dinner'); T.dinner(t, 'carbs'); n++; for (const c of t.roster) assert.equal(c.days, t.days); }
    assert.equal(n, 14); for (const c of t.roster) assert.equal(c.log.length, 15);
  }
  const t = make(); t.stories = [{ i: 1, id: 'sick' }]; T.choose(t, 'a'); assert.ok(t.roster[1].bed); assert.equal(t.days, 14);
  t.assign[1] = t.offer[0]; T.practice(t); assert.equal(t.roster[1].today.name, 'Sick day'); assert.deepEqual(t.roster[1].today.gains, {}); assert.ok(!t.roster[1].bed);
});
test('the swimmer you watch gains more, and is the only one timed', () => {
  const t = make(); t.roster[1] = JSON.parse(JSON.stringify(t.roster[0])); t.assign = { 0: 'sprint25', 1: 'sprint25', 2: 'rest', 3: 'thresh' }; t.eyes = 0; T.practice(t);
  const [a, b, , d] = t.roster; assert.ok(a.pending.speed > b.pending.speed * 1.2); assert.ok(a.xp > b.xp);
  assert.ok(a.today.watch); assert.ok(!b.today.watch && !d.today.watch && !Object.keys(b.watch).length);
});
test('relays finish, split correctly and count every leg', () => {
  for (const ev of S.RELAYS) for (const pace in S.PACES) for (const focus in S.FOCUS) {
    const r = relay(make(), [2, 0, 3, 1], ev.id, { pace, focus });
    assert.ok(r.finish > 0 && !r.dq); assert.equal(r.splits.length, 8); assert.ok(Math.abs(r.d - 400) < 1e-9);
    assert.ok(Math.abs(r.legs.reduce((a, l) => a + l.finish, 0) - r.finish) < 1e-9); r.splits.forEach((s, i) => assert.ok(!i || s > r.splits[i - 1]));
    assert.equal(r.results().length, 8);
  }
});
test('a relay moves forward steadily and hands over three times', () => {
  const t = make(), r = new S.Relay(Object.assign(T.relayOptions(t, [0, 1, 2, 3], S.RELAYS[1]), { level: 'dual' })); let d = 0, time = 0, swaps = 0, ends = 0;
  while (r.finish === null) { r.advance(1 / 60); assert.ok(r.d >= d - 1e-9 && r.t >= time - .05); d = r.d; time = r.t; r.drain().forEach(e => { if (e.type === 'exchange') swaps++; if (e.type === 'finish') ends++; }); }
  assert.equal(swaps, 3); assert.equal(ends, 1);
});
test('medley order matters: put specialists on their own stroke', () => {
  const t = make(), strokes = ['Backstroke', 'Breaststroke', 'Butterfly', 'Freestyle']; t.roster.forEach((c, i) => { c.specialty = strokes[i]; Object.assign(c.stats, { speed: 6, endurance: 6, technique: 6, walls: 6 }); });
  const avg = o => { let a = 0; for (let i = 0; i < 25; i++) a += relay(t, o, 'relaymedley').finish; return a / 25; };
  assert.ok(avg([0, 1, 2, 3]) < avg([1, 2, 3, 0]));
});
test('points add up, and the title goes to the top team', () => {
  const t = make(); train(t); meet(t); assert.ok(T.meetOver(t));
  assert.equal(T.table(t).reduce((a, x) => a + x.pts, 0), 37 * (T.ENTRIES + 2)); assert.equal(T.wonTitle(t), T.table(t)[0].you);
});
test('one swimmer graduates and one is signed, season after season', () => {
  const t = make();
  for (let s = 1; s <= 6; s++) {
    train(t); meet(t); const senior = t.roster.find(c => c.year === T.YEARS).name; T.endSeason(t);
    assert.equal(t.phase, 'recruit'); assert.equal(t.roster.length, 3); assert.equal(t.alumni[t.alumni.length - 1].name, senior); assert.equal(t.recruits.length, 3);
    T.sign(t, s % 3); assert.equal(t.roster.length, 4); assert.equal(t.phase, 'day'); assert.equal(t.days, 14); assert.equal(new Set(t.roster.map(c => c.name)).size, 4);
    assert.deepEqual(t.roster.map(c => c.year).sort(), [1, 2, 3, 4]); assert.ok(t.roster.every(c => c.tier === t.tier && c.log.length === 1));
    JSON.parse(JSON.stringify(t));
  }
});
test('recruits are a real choice: ready now or more to come', () => {
  const t = make(); train(t); meet(t); T.endSeason(t); const [now, , raw] = t.recruits, sum = c => C.STATS.reduce((a, k) => a + c.stats[k], 0);
  assert.ok(sum(now) > sum(raw) + 2); assert.ok(raw.talent > now.talent + .2);
});
test('a solo career carries over into a team', () => {
  const c = C.newCareer('Old', 'Butterfly', 'fast', { cap: '#fff' }); c.tier = 2; c.season = 3; c.days = 6; c.best = { fly100: 52 }; c.medals = [2, 1, 0]; c.phase = 'dinner'; c.today = { name: 'x', gains: {} };
  const t = T.fromCareer(JSON.parse(JSON.stringify(c)), 'Lakeside');
  assert.equal(t.roster[0].name, 'Old'); assert.equal(t.tier, 2); assert.equal(t.days, 6); assert.deepEqual(t.medals, [2, 1, 0]); assert.equal(t.records.fly100.time, 52);
  train(t); assert.equal(t.days, 0);
});
