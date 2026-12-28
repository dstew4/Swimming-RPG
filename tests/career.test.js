// One swimmer: the weekly training model.
const test = require('node:test');
const assert = require('node:assert');
const S = require('../sim.js');
const C = require('../career.js');

const make = (fiber = 'combo') => C.newSwimmer({ name: 'Test', specialty: 'Freestyle', fiber });
const stats = v => ({ speed: v, endurance: v, technique: v, walls: v });
const plan = (work, volume = 'normal', lift = 'maintain') => ({ work, volume, lift });
const mean = (n, f) => { let a = 0; for (let i = 0; i < n; i++) a += f(); return a / n; };

test('fiber type changes what training gives you', () => {
  const g = (f, w, k) => { const c = make(f); c.stats = stats(5); return C.trainWeek(c, plan(w), 1)[k]; };
  assert.ok(g('fast', 'sprint', 'speed') > g('slow', 'sprint', 'speed'));
  assert.ok(g('slow', 'threshold', 'endurance') > g('fast', 'threshold', 'endurance'));
});
test('a week banks work instead of paying out at once', () => {
  for (const w in C.WORK) for (const v in C.VOLUME) { const c = make(), before = Object.assign({}, c.stats), got = C.trainWeek(c, plan(w, v), 1); for (const k of C.STATS) assert.ok(Math.abs(c.pending[k] - (got[k] || 0)) < 1e-9 && c.stats[k] === before[k], w); }
});
test('numbers stay in range whatever the plan', () => {
  const any = o => { const k = Object.keys(o); return k[Math.floor(Math.random() * k.length)]; };
  for (let i = 0; i < 60; i++) { const c = make(); for (let w = 1; w <= 29; w++) { C.trainWeek(c, plan(any(C.WORK), any(C.VOLUME), any(C.LIFT)), 1.14, { gain: 1.3, cost: 1.3 }); C.testSet(c, w); C.settle(c, w, 'x'); }
    for (const k of C.STATS) assert.ok(c.stats[k] >= 3 && c.stats[k] <= 10); assert.ok(c.fatigue >= 0 && c.fatigue <= 100 && c.conf >= 0 && c.conf <= 100); assert.equal(c.log.length, 30); }
});
/* A season for one swimmer, raced at conference. */
function season(f, event) {
  const c = make(), ev = S.evById(event); for (let w = 1; w <= 25; w++) { C.trainWeek(c, f(w), 1); C.settle(c, w, ''); }
  return S.simulate(Object.assign({ event }, C.raceOptions(c, ev), { perks: [] }), 0.05).finish * ev.mult;
}
const block = (...work) => w => (w >= 24 ? plan(work[0], 'taper', 'off') : plan(work[w % work.length], w % 4 ? 'normal' : 'easy'));
test('SAID: you get fast at the distance you train', () => {
  const sprint = block('sprint', 'pace', 'skills'), dist = block('threshold', 'base', 'skills');
  assert.ok(mean(20, () => season(sprint, 'free50')) < mean(20, () => season(dist, 'free50')));
  assert.ok(mean(20, () => season(dist, 'free1650')) < mean(20, () => season(sprint, 'free1650')));
});
test('tapering beats hammering to the end, and beats resting for three months', () => {
  const work = ['pace', 'threshold', 'sprint'], run = rest => mean(100, () => season(w => (w > 25 - rest ? plan('pace', 'taper', 'off') : plan(work[w % 3], w % 4 === 1 ? 'heavy' : 'normal')), 'free200'));
  const right = run(3); assert.ok(right < run(0) - 1); assert.ok(right < run(12));
});
test('fatigue fades faster than fitness, so form rises in a taper', () => {
  const c = make(); for (let i = 1; i < 7; i++) { C.trainWeek(c, plan(['pace', 'threshold', 'sprint'][i % 3], 'heavy', 'heavy'), 1); C.settle(c, i); }
  const before = C.curve(c); for (let i = 7; i < 10; i++) { C.trainWeek(c, plan('pace', 'taper', 'off'), 1); C.settle(c, i); } const after = C.curve(c);
  assert.ok(after.fat < before.fat * 0.6); assert.ok(after.form > before.form); assert.ok(after.fit > before.fit * 0.97);
});
test('repeating a week pays less, and unused speed fades', () => {
  const c = make(), first = C.trainWeek(c, plan('sprint'), 1).speed; c.fatigue = 12; assert.ok(C.trainWeek(c, plan('sprint'), 1).speed < first * 0.85);
  const d = make(), s = d.stats.speed; for (let i = 0; i < 8; i++) C.settle(d, i); assert.ok(d.stats.speed < s);
});
test('digging too deep makes you sick', () => {
  let sick = 0; for (let i = 0; i < 60; i++) { const c = make(); c.fatigue = 90; C.trainWeek(c, plan('threshold', 'heavy', 'heavy'), 1); if (C.settle(c, 1)) sick++; }
  assert.ok(sick > 20);
});
test('the board shows real work for six days, and rotates week to week', () => {
  for (const w in C.WORK) for (const v in C.VOLUME) for (const meet of [true, false]) {
    const b = C.board(plan(w, v, 'heavy'), 6, meet, 'mid'); assert.equal(b.rows.length, 6); for (const r of b.rows) assert.ok(r.set, w + v); assert.equal(b.rows[5].set === 'Meet', meet); assert.ok(b.yards > 5000 && b.yards < 80000);
    assert.deepEqual(b, C.board(plan(w, v, 'heavy'), 6, meet, 'mid'));
  }
  assert.notDeepEqual(C.board(plan('threshold'), 6).rows, C.board(plan('threshold'), 7).rows);
  assert.ok(C.board(plan('sprint'), 6, false, 'sprint').yards < C.board(plan('threshold'), 6, false, 'dist').yards);
});
test('perks run out cleanly', () => {
  const c = make(); C.addXp(c, 100000); while (C.perkOffer(c)) C.takePerk(c, C.perkOffer(c)[0]);
  assert.equal(new Set(c.perks).size, Object.keys(C.PERKS).length); assert.equal(c.points, 0);
});
test('race perks never make you slower', () => {
  const run = o => S.simulate(Object.assign({ event: 'free200', stats: stats(6) }, o), 0).finish, base = run({});
  for (const p of ['kick', 'closer', 'engine']) assert.ok(run({ perks: [p] }) < base, p);
  const dying = p => S.simulate({ event: 'free200', stats: stats(6), perks: p }, 0, 3).finish; assert.ok(dying(['wind']) < dying([]));
});

test('the sources of fatigue always add up to the fatigue', () => {
  const c = make(); for (let w = 1; w < 26; w++) { C.trainWeek(c, plan('threshold', w % 3 ? 'heavy' : 'easy', 'heavy'), 1); C.tire(c, 9, 'race'); C.apply(c, { fatigue: w % 2 ? 8 : -9 }); C.settle(c, w, ''); assert.ok(Math.abs(Object.values(c.load).reduce((a, b) => a + b, 0) - c.fatigue) < 1e-6); }
  delete c.load; C.tire(c, 5, 'race'); assert.ok(Math.abs(Object.values(c.load).reduce((a, b) => a + b, 0) - c.fatigue) < 1e-6);
});
test('the verdict names the right reason', () => {
  const go = f => { const c = make(); for (let w = 1; w <= 25; w++) { const p = f(w); C.trainWeek(c, p, 1); C.settle(c, w, C.WORK[p.work].name + ', ' + p.volume); } return C.verdict(c, 25); };
  const work = ['pace', 'threshold', 'sprint'], build = w => plan(work[w % 3], w % 4 ? 'normal' : 'heavy');
  assert.equal(go(w => (w > 22 ? plan('pace', 'taper', 'off') : build(w))).word, 'Peaked');
  const tired = go(w => (w > 20 ? plan('pace', 'heavy') : build(w))); assert.equal(tired.word, 'Too tired'); assert.match(tired.why, /No light weeks.*Heavy yardage in weeks 20, 21/);
  const ill = make(); for (let w = 1; w <= 25; w++) { if (w > 23) C.rest(ill); else C.trainWeek(ill, build(w), 1); C.settle(ill, w, w > 23 ? 'Sick' : 'Race pace, normal'); } assert.match(C.verdict(ill, 25).why, /[Ss]ick in weeks 24 and 25/);
  const rested = go(w => (w > 12 ? plan('pace', 'taper', 'off') : build(w))); assert.equal(rested.word, 'Lost fitness'); assert.match(rested.why, /too long/);
});

test('threshold and VO2 hurt most, and sprinters can carry the lifting', () => {
  const cost = (fiber, ...p) => { const c = make(fiber); C.trainWeek(c, plan(...p), 1); return c.fatigue - 12; }, all = Object.keys(C.WORK).sort((a, b) => cost('combo', b, 'normal', 'off') - cost('combo', a, 'normal', 'off'));
  assert.deepEqual(all.slice(0, 2), ['vo2', 'threshold']);
  assert.ok(cost('fast', 'sprint', 'normal', 'heavy') < cost('slow', 'threshold', 'normal', 'off') * .75);
  const lift = f => cost(f, 'sprint', 'normal', 'heavy') - cost(f, 'sprint', 'normal', 'off'); assert.ok(lift('fast') < lift('combo') && lift('combo') < lift('slow'));
  const c = make(); C.trainWeek(c, plan('vo2'), 1); assert.ok(c.load.grind > c.load.lift);
});
