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
  assert.ok(time('free100', 9, { pace: 'half' }) < time('free100', 9, { pace: 'easy' }));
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
test('confidence settles instead of sticking at the top', () => {
  const c = C.newSwimmer({ name: 'T', specialty: 'Freestyle', fiber: 'combo' }); c.conf = 100; for (let i = 0; i < 8; i++) C.settle(c, i); assert.ok(c.conf < 76);
});
test('stories address the coach and name the swimmer', () => {
  for (const s of C.STORY) for (const t of [s.a[0], s.b[0], s.text]) assert.ok(!/\byour (shoulder|goggles|catch|legs)\b/i.test(t), s.id);
});
