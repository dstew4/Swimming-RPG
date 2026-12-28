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
    assert.ok(ratio(e, 10, 0.05, undefined, 'none') < S.LEVELS[e.course === 'short' ? 'nationals' : 'games'].fast, e.id);
    assert.ok(ratio(e, 6, 0.1) < S.LEVELS.conference.fast, e.id);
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
  for (const e of S.EVENTS) for (const r of new S.Race({ event: e, stats: stats(5), level: 'games' }).rivals) {
    let last = 0;
    for (let i = 0; i <= 500; i++) { const d = r.distance(i === 500 ? r.time : r.time * i / 500); assert.ok(d >= last - 1e-9, e.id); last = d; }
    assert.ok(Math.abs(last - e.lengths * e.pool) < 1e-9);
  }
});
test('racing tired is slower', () => {
  const f = x => S.simulate({ event: 'free200', stats: stats(6), fatigue: x }, 0).finish;
  assert.ok(f(0) < f(80));
});
test('time format', () => {
  assert.equal(S.formatTime(59.999), '59.99');
  assert.equal(S.formatTime(60), '1:00.00');
  assert.equal(S.formatTime(871.5), '14:31.50');
});
test('college races in yards, internationals in a 50 m pool', () => {
  for (const l of ['dual', 'conference', 'nationals']) assert.ok(S.eventsAt(l).every(e => e.pool === 22.86 && e.unit === 'yd'), l);
  for (const l of ['tuneup', 'worlds', 'games']) assert.ok(S.eventsAt(l).every(e => e.pool === 50 && e.unit === 'm'), l);
  assert.equal(S.eventAt('free400', 'conference').dist, 500); assert.equal(S.eventAt('free400', 'worlds').dist, 400);
  for (const e of S.EVENTS) { assert.ok(S.eventAt(e.slot, 'dual') && S.eventAt(e.slot, 'games')); assert.ok(Number.isInteger(e.dist / (e.course === 'short' ? 25 : 50) / e.mult) && e.lengths * e.mult * (e.course === 'short' ? 25 : 50) === e.dist, e.id); }
});
test('medley changes stroke every quarter in either pool', () => {
  for (const e of S.EVENTS.filter(e => e.stroke === 'Individual Medley')) {
    const r = new S.Race({ event: e, stats: stats(5) }), order = Array.from({ length: e.lengths }, (_, i) => r.strokeAt(i));
    assert.deepEqual([...new Set(order)], ['Butterfly', 'Backstroke', 'Breaststroke', 'Freestyle']); assert.equal(order.filter(s => s === 'Butterfly').length, e.lengths / 4);
  }
});
