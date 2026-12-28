// Run with: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const S = require('../sim.js');

const stats = v => ({ speed: v, endurance: v, technique: v, walls: v });
const mean = (n, f) => { let a = 0; for (let i = 0; i < n; i++) a += f(); return a / n; };
const ratio = (e, v, err, gear, spec = e.stroke) => {
  const r = S.simulate({ event: e, stats: stats(v), specialty: spec }, err, gear);
  return r.finish * e.mult / e.par;
};

test('every event can be won, including outside your specialty', () => {
  for (const e of S.EVENTS) {
    assert.ok(ratio(e, 10, 0.05, undefined, 'none') < S.LEVELS.nationals.fast + .02, e.id);
    assert.ok(ratio(e, 7, 0.1) < S.LEVELS.conference.fast, e.id);
  }
});
test('a rookie does not walk away with a title', () => {
  for (const e of S.EVENTS) assert.ok(ratio(e, 4.5, 0.3) > S.LEVELS.conference.fast, e.id);
});
test('specialty helps', () => {
  for (const e of S.EVENTS) assert.ok(ratio(e, 6, 0) < ratio(e, 6, 0, undefined, 'none'), e.id);
});
test('better timing is faster', () => {
  for (const e of S.EVENTS) assert.ok(mean(8, () => ratio(e, 6, 0)) < mean(8, () => ratio(e, 6, 0.35)), e.id);
});
test('sprinting from the gun loses to pacing in every event from 200 up', () => {
  for (const e of S.EVENTS.filter(e => e.dist >= 200)) assert.ok(ratio(e, 6, 0) < ratio(e, 6, 0, 3) - 0.005, e.id);
});
test('staying under past 15 m is a disqualification, except in breaststroke', () => {
  const go = id => { const r = new S.Race({ event: id, stats: stats(5) }); r.launch(0.6); for (let i = 0; i < 2400; i++) r.step(1 / 120); return r; };
  assert.equal(go('free50').dq, 'Surfaced past 15 m');
  assert.equal(go('breast100').dq, null);
});
test('rivals finish exactly on their time and never swim backwards', () => {
  for (const e of S.EVENTS) for (const r of new S.Race({ event: e, stats: stats(5), level: 'nationals' }).rivals) {
    let last = 0;
    for (let i = 0; i <= 500; i++) { const d = r.distance(i === 500 ? r.time : r.time * i / 500); assert.ok(d >= last - 1e-9, e.id); last = d; }
    assert.equal(last, e.lengths * S.LEN);
  }
});
test('racing tired is slower', () => {
  const f = x => S.simulate({ event: 'free200', stats: stats(6), fatigue: x }, 0).finish;
  assert.ok(f(0) < f(80));
});
test('the event list is short course yards, and every distance fits the pool', () => {
  assert.equal(S.LEN, 25);
  for (const e of S.EVENTS) { assert.equal(e.lengths * e.mult * S.LEN, e.dist, e.id); assert.equal(e.lengths % 2, 0); }
  assert.deepEqual(S.EVENTS.filter(e => e.stroke === 'Freestyle').map(e => e.dist), [50, 100, 200, 500, 1000, 1650]);
});
test('the medley goes fly, back, breast, free in equal parts', () => {
  for (const id of ['im200', 'im400']) { const r = new S.Race({ event: id, stats: stats(6) }), q = r.ev.lengths / 4; assert.deepEqual([0, 1, 2, 3].map(i => r.strokeAt(i * q)), ['Butterfly', 'Backstroke', 'Breaststroke', 'Freestyle']); assert.equal(r.strokeAt(q - 1), 'Butterfly'); }
});
test('time format', () => {
  assert.equal(S.formatTime(59.999), '59.99');
  assert.equal(S.formatTime(60), '1:00.00');
  assert.equal(S.formatTime(871.5), '14:31.50');
});
