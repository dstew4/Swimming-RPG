// The race is a simulation: the plan and the swimmer's condition are the only inputs.
const test = require('node:test');
const assert = require('node:assert');
const S = require('../sim.js');
const C = require('../career.js');

const stats = v => ({ speed: v, endurance: v, technique: v, walls: v });
const mean = (n, f) => { let a = 0; for (let i = 0; i < n; i++) a += f(); return a / n; };
const race = (event, v, plan, o) => new S.Race(Object.assign({ event, stats: stats(v), confidence: 60, level: 'conference', plan: Object.assign({}, S.DEFAULT_PLAN, plan) }, o)).run();
const time = (event, v, plan, o) => mean(60, () => race(event, v, plan, o).finish);

test('every plan finishes every event without a disqualification', () => {
  for (const e of S.EVENTS) for (const v of [3, 10]) for (const pace in S.PACES) for (const focus in S.FOCUS) for (const talk in S.TALKS) {
    const r = race(e, v, { pace, focus, talk }, { fatigue: v === 3 ? 90 : 0, confidence: v === 3 ? 5 : 95 });
    assert.ok(r.finish > 0 && !r.dq, [e.id, pace, focus, talk].join());
  }
});
test('no pacing is right for everyone', () => {
  assert.ok(time('free50', 6, { pace: 'all' }) < time('free50', 6, { pace: 'steady' }));
  assert.ok(time('free200', 6, { pace: 'steady' }) < time('free200', 6, { pace: 'all' }));
  assert.ok(time('free100', 9, { pace: 'half' }) < time('free100', 9, { pace: 'steady' }));
  assert.ok(time('free200', 4, { pace: 'easy' }, { fatigue: 60 }) < time('free200', 4, { pace: 'late' }, { fatigue: 60 }));
});
test('a raw stroke needs attention; a solid one can work the walls', () => {
  assert.ok(time('free200', 4, { focus: 'stroke' }) < time('free200', 4, { focus: 'walls' }));
  assert.ok(time('free200', 9, { focus: 'walls' }) < time('free200', 9, { focus: 'stroke' }));
});
test('the right words depend on the mood', () => {
  const best = confidence => Object.keys(S.TALKS).map(talk => [time('free200', 6, { talk }, { confidence }), talk]).sort((a, b) => a[0] - b[0])[0][1];
  assert.equal(best(30), 'calm'); assert.equal(best(60), 'fire'); assert.equal(best(90), 'quiet');
});
test('frame rate does not change the race', () => {
  const at = fps => mean(150, () => { const r = new S.Race({ event: 'free100', stats: stats(6), plan: S.DEFAULT_PLAN }); while (r.finish === null) r.advance(1 / fps); return r.finish; });
  assert.ok(Math.abs(at(120) / at(60) - 1) < 0.006);
});
test('the career hands its plan to the race', () => {
  const c = C.newCareer('T', 'Freestyle', 'combo', {}); c.plan.pace = 'all'; assert.equal(C.raceOptions(c, S.EVENTS[0]).plan.pace, 'all');
});
test('confidence settles instead of sticking at the top', () => {
  const c = C.newCareer('T', 'Freestyle', 'combo', {}); c.conf = 100; for (let i = 0; i < 8; i++) C.night(c); assert.ok(c.conf < 76);
});
test('stories address the coach and name the swimmer', () => {
  for (const s of C.STORY) for (const t of [s.a[0], s.b[0], s.text]) assert.ok(!/\byour (shoulder|goggles|catch|legs)\b/i.test(t), s.id);
});
test('good coaching wins often, careless coaching rarely, in the first season', () => {
  const any = o => { const k = Object.keys(o); return k[Math.floor(Math.random() * k.length)]; }, plan = ['sprint25', 'drill', 'pace50', 'under15', 'broken', 'thresh', 'starts'];
  const gold = good => mean(80, () => {
    const c = C.newCareer('T', 'Freestyle', 'combo', {}); let d = 0, won = 0;
    while (c.days > 0) { if (c.phase === 'story') { C.choose(c, 'a'); continue; }
      C.practice(c, !good ? any(Object.fromEntries(C.SETS.map(s => [s.id, 1]))) : c.days <= 2 ? 'tune' : c.fatigue > 42 ? 'rest' : plan[d % 7]); C.dinner(c, ['protein', 'carbs', 'fresh'][d++ % 3]); }
    for (const event of ['free50', 'free100', 'free200']) {
      const o = C.raceOptions(c, S.EVENTS.find(e => e.id === event));
      o.plan = good ? { pace: event === 'free50' ? 'all' : 'late', focus: 'stroke', talk: c.conf < 48 ? 'calm' : c.conf < 76 ? 'fire' : 'quiet' } : { pace: any(S.PACES), focus: any(S.FOCUS), talk: any(S.TALKS) };
      const r = new S.Race(Object.assign({ event, level: 'conference' }, o)).run(); c.fatigue += 12; C.afterRace(c, r, 'conference');
      if (r.results()[0].you) won = 1;
    }
    return won;
  });
  const g = gold(true), b = gold(false); console.log('first-season gold: good', g.toFixed(2), 'careless', b.toFixed(2));
  assert.ok(g > 0.25 && g < 0.9 && b < 0.15);
});
