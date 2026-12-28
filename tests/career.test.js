const test = require('node:test');
const assert = require('node:assert');
const S = require('../sim.js');
const C = require('../career.js');

const make = (fiber = 'combo') => { const c = C.newCareer('Test', 'Freestyle', fiber, {}); c.offer = ['sprint25', 'thresh', 'drill']; return c; };
const stats = v => ({ speed: v, endurance: v, technique: v, walls: v });

test('fiber type changes what practice gives you', () => {
  const g = (f, id, k) => { const c = make(f); c.stats = stats(5); return C.preview(c, C.setById(id))[k]; };
  assert.ok(g('fast', 'sprint25', 'speed') > g('slow', 'sprint25', 'speed'));
  assert.ok(g('slow', 'thresh', 'endurance') > g('fast', 'thresh', 'endurance'));
});
test('practice banks work instead of paying out at once', () => {
  for (const s of C.SETS) {
    const c = make(), before = Object.assign({}, c.stats), e = C.preview(c, s); C.practice(c, s.id);
    for (const k of C.STATS) assert.ok(Math.abs(c.pending[k] - (e[k] || 0)) < 1e-9 && c.stats[k] === before[k], s.id);
  }
});
test('each dinner does its own job, and repeats wear off', () => {
  const c = make(); C.practice(c, 'sprint25');
  assert.ok(C.mealEffect(c, 'carbs').fuel > 0); assert.ok(C.mealEffect(c, 'protein').speed > 0); assert.ok(C.mealEffect(c, 'fresh').fatigue < 0);
  const full = C.mealEffect(c, 'carbs').fuel; c.meal = 'carbs'; c.mealRun = 2;
  assert.equal(C.mealEffect(c, 'carbs').fuel, full / 2);
});
test('a day is practice, dinner, then maybe a story', () => {
  for (let i = 0; i < 200; i++) {
    const c = make(); let days = 0;
    while (c.days > 0) { C.practice(c, i % 2 ? 'rest' : c.offer[0]); assert.equal(c.phase, 'dinner'); C.dinner(c, 'fresh'); days++; if (c.phase === 'story') { const d = c.days; C.choose(c, i % 3 ? 'a' : 'b'); days += d - c.days; } assert.equal(c.phase, 'day'); }
    assert.equal(days, 14); assert.equal(new Set(c.seen).size, c.seen.length);
    for (const k of C.STATS) assert.ok(c.stats[k] >= 0 && c.stats[k] <= 10);
    assert.ok(c.fatigue >= 0 && c.fatigue <= 100 && c.conf >= 0 && c.conf <= 100);
  }
});
test('taper work is offered in the last three days', () => {
  const c = make(); while (c.days > 3) { C.practice(c, 'rest'); C.dinner(c, 'fresh'); c.phase = 'day'; }
  assert.ok(c.offer.some(id => C.setById(id).type === 'taper'));
});
test('perks run out cleanly', () => {
  const c = make(); C.addXp(c, 100000);
  while (C.perkOffer(c)) C.takePerk(c, C.perkOffer(c)[0]);
  assert.equal(new Set(c.perks).size, Object.keys(C.PERKS).length); assert.equal(c.points, 0);
});
test('race perks and carbs never make you slower', () => {
  const run = o => S.simulate(Object.assign({ event: 'free200', stats: stats(6) }, o), 0).finish, base = run({});
  assert.ok(run({ fuel: 0.06 }) < base);
  for (const p of ['kick', 'closer', 'engine']) assert.ok(run({ perks: [p] }) < base, p);
  const dying = p => S.simulate({ event: 'free200', stats: stats(6), perks: p }, 0, 3).finish;
  assert.ok(dying(['wind']) < dying([]));
});
test('your rival is always in lane 5', () => {
  const c = make(), r = new S.Race(Object.assign({ event: 'free100', level: 'dual' }, C.raceOptions(c, S.EVENTS[1])));
  assert.equal(r.rivals.find(x => x.nemesis).name, c.rival); assert.equal(r.rivals.find(x => x.nemesis).lane, 5);
});
test('a save from the first version still loads', () => {
  const old = { v: 1, name: 'Old', specialty: 'Butterfly', fiber: 'fast', look: {}, stats: stats(5), fatigue: 30, days: 6, season: 2, tier: 1, best: { fly100: 52 }, medals: [1, 0, 0], champs: null };
  const c = C.upgrade(JSON.parse(JSON.stringify(old)));
  assert.equal(c.days, 6); assert.deepEqual(c.best, old.best); assert.equal(c.offer.length, 3); assert.ok(c.rival);
  C.practice(c, c.offer[0]); C.dinner(c, 'carbs'); assert.equal(c.days, 5); assert.ok(c.signs.legs);
});

/* ---- Training model ---- */
const mean = (n, f) => { let a = 0; for (let i = 0; i < n; i++) a += f(); return a / n; };
function season(plan, event) {
  const c = C.newCareer('T', 'Freestyle', 'combo', {}), ev = S.EVENTS.find(e => e.id === event); let d = 0;
  while (c.days > 0) { if (c.phase === 'story') { if (c.story === 'sick') C.choose(c, 'a'); else c.phase = 'day'; continue; } C.practice(c, plan(c, d++)); C.dinner(c, ['protein', 'carbs', 'fresh'][d % 3]); }
  return S.simulate(Object.assign({ event }, C.raceOptions(c, ev), { perks: [] }), 0.05).finish * ev.mult;
}
const block = (...sets) => (c, d) => (c.days <= 2 ? 'tune' : c.fatigue > 48 ? 'rest' : sets[d % sets.length]);
test('SAID: you get fast at the distance you train', () => {
  const sprint = block('sprint25', 'drill', 'broken', 'starts'), dist = block('thresh', 'drill', 'pull', 'descend');
  assert.ok(mean(20, () => season(sprint, 'free50')) < mean(20, () => season(dist, 'free50')));
  assert.ok(mean(20, () => season(dist, 'free1500')) < mean(20, () => season(sprint, 'free1500')));
});
test('tapering beats hammering to the end', () => {
  const hard = ['pace50', 'thresh', 'sprint25', 'squats'];
  assert.ok(mean(20, () => season(block(...hard), 'free200')) < mean(20, () => season((c, d) => hard[d % 4], 'free200')));
});
test('fatigue fades faster than fitness, so form rises in a taper', () => {
  const c = make(); for (let i = 0; i < 6; i++) { C.practice(c, ['pace50', 'thresh', 'under15'][i % 3]); C.night(c); }
  const before = C.curve(c); for (let i = 0; i < 3; i++) C.night(c); const after = C.curve(c);
  assert.ok(after.fat < before.fat * 0.6); assert.ok(after.form > before.form); assert.ok(after.fit > before.fit * 0.97);
});
test('repeating a set pays less, and unused speed fades', () => {
  const c = make(), first = C.preview(c, C.setById('sprint25')).speed; C.practice(c, 'sprint25'); c.fatigue = 20;
  assert.ok(C.preview(c, C.setById('sprint25')).speed < first * 0.8);
  const d = make(), s = d.stats.speed; for (let i = 0; i < 8; i++) C.night(d); assert.ok(d.stats.speed < s);
});
test('digging too deep makes you sick', () => {
  let sick = 0; for (let i = 0; i < 60; i++) { const c = make(); c.fatigue = 95; C.practice(c, 'hundreds'); C.dinner(c, 'carbs'); if (c.story === 'sick') sick++; }
  assert.ok(sick > 20);
});

/* ---- Team and look back ---- */
test('older careers join South Loop University, and a chosen team is kept', () => {
  const c = make(); delete c.team; delete c.races; delete c.history; C.upgrade(c);
  assert.equal(c.team, 'South Loop University'); assert.deepEqual(c.history, []); assert.deepEqual(c.races, []);
  assert.equal(C.newCareer('A', 'Freestyle', 'combo', {}, 'Other U').team, 'Other U');
});
function played(plan) {
  const c = make(); while (c.days > 0) { if (c.phase === 'story') { c.phase = 'day'; continue; } C.practice(c, plan(c)); C.dinner(c, 'fresh'); }
  c.champs = [{ id: 'scy-free1500', place: 4, time: 1000 }];
  const race = S.simulate(Object.assign({ level: 'conference' }, C.raceOptions(c, S.EVENTS[1]), { event: 'scy-free100' }), .1); C.afterRace(c, race, 'conference'); return c;
}
test('a finished season is kept and never changes afterwards', () => {
  const c = played(() => 'sprint25'), before = JSON.stringify(C.snapshot(c)); C.nextSeason(c, false);
  assert.equal(c.races.length, 0); assert.equal(c.history.length, 1); C.practice(c, 'thresh'); C.dinner(c, 'carbs');
  assert.equal(JSON.stringify(c.history[0]), before); assert.equal(c.history[0].races[0].day, 0);
  for (let i = 0; i < 30; i++) C.nextSeason(c, false); assert.equal(c.history.length, 20);
});
test('lessons name the actual mistakes', () => {
  const t = c => C.trainingLessons(C.snapshot(c)).filter(l => !l.good).map(l => l.title).join('|');
  const bad = t(played(() => 'sprint25'));
  assert.match(bad, /not meet day/); assert.match(bad, /day after day/); assert.match(bad, /wrong distance/); assert.match(bad, /faded/);
  assert.match(t(played(() => 'rest')), /faded/);
  const race = { id: 'scy-free100', day: 0, place: 2, gap: .2, energy: .3, perfect: .2, walls: .5, reaction: 1, dq: null }, r = C.raceLessons([race, Object.assign({}, race, { dq: 'False start' })]).map(l => l.title).join('|');
  for (const x of [/1 disqualification/, /Energy left/, /timing/, /walls/, /Slow starts/, /So close/]) assert.match(r, x);
  assert.deepEqual(C.raceLessons([]), []);
});
