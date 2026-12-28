/* Menus, input, sound and the loop that joins sim.js to scene.js. */
{
const $ = id => document.getElementById(id), S = Sim, C = Career, ui = $('ui');
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const ord = n => n + (['th', 'st', 'nd', 'rd'][n] || 'th');
const evName = e => e.dist + ' ' + (e.stroke === 'Individual Medley' ? 'IM' : e.stroke);
const SHORT = { Freestyle: 'Free', Butterfly: 'Fly', Backstroke: 'Back', Breaststroke: 'Breast', 'Individual Medley': 'IM' };
const poolName = o => S.COURSES[o.course].name;
const FIELD = { dual: 'College dual', conference: 'College conference', nationals: 'College nationals', tuneup: 'Long course tune-up', worlds: 'Worlds', games: 'The Games' };
const KEY = 'poolside-prodigy';   // the game's first name; kept so saved careers still load
const LOOKS = { skin: ['#5b3622', '#8d5a3b', '#c98d62', '#e3b087', '#f0c8a4'], cap: ['#e5262b', '#ffce1f', '#0c2340', '#ffffff', '#12a5b8', '#22313c'] };
const CAPS = ['#ffffff', '#1758c9', '#f47b20', '#1f9d55', '#ef5f8f', '#22313c', '#7fd3e6'];
let world;
try { world = new World($('gl')); } catch (e) {
  ui.innerHTML = '<section><h2>This game needs WebGL</h2><p>Your browser could not start 3D graphics. Turn on hardware acceleration or try another browser.</p></section>'; throw e;
}
let save = { career: null, sound: true, view: 'tv', seen: false, quick: { event: 'free100', level: 'conference' } };
try { save = Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { /* play without saving */ }
if (save.career) C.upgrade(save.career);
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* storage blocked */ } };
world.view = save.view;

/* ---------- Sound: all synthesised ---------- */
let ac, master, crowd;
function audio() {
  if (!ac) {
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    ac = new A(); master = ac.createGain(); master.gain.value = save.sound ? .5 : 0; master.connect(ac.destination);
    const len = ac.sampleRate * 2, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; audio.noise = buf;
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 750; f.Q.value = .5;
    crowd = ac.createGain(); crowd.gain.value = .02; src.connect(f).connect(crowd).connect(master); src.start();
  }
  if (ac.state === 'suspended') ac.resume();
}
function tone(freq, dur, vol, type) {
  if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
  o.type = type || 'sine'; o.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g).connect(master); o.start(); o.stop(t + dur);
}
function wash(dur, vol, freq) {
  if (!ac) return; const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
  s.buffer = audio.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(200, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); s.connect(f).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + dur);
}

/* ---------- Race ---------- */
let G = null, paused = false;
function startRace(o) {                   // {event, level, stats, specialty, fatigue, name, look, title, done}
  audio(); ui.innerHTML = ''; paused = false;
  const race = new S.Race(o); world.setPool(race.pool); world.setBanner(o.team || 'Swimming RPG');
  G = { o, race, mode: 'intro', t: 0, wait: 0, cyc: 0, after: 0, crouch: 0, warned: '', turnTotal: 1, pace: new S.Rival(race.ev, race.ev.par, 0, ''), boardAt: 0 };
  world.swimmers.forEach((sw, i) => {
    const you = sw.lane === 4, r = race.rivals.find(r => r.lane === sw.lane); sw.air = true; sw.up = 1; sw.cyc = Math.random();
    sw.rival = r;
    sw.recolor(you ? { skin: o.look.skin, cap: o.look.cap, suit: 0x062b3f } : { skin: LOOKS.skin[(i * 7 + race.rivals[0].name.length) % 5], cap: CAPS[i % 7], suit: [0x0c2340, 0x8c1d2f, 0x1b1b1f][i % 3] });
  });
  $('hud').hidden = false; $('evname').textContent = evName(race.ev); $('clock').textContent = '0.00';
  $('judge').className = ''; say(o.title); hud(); board(true);
}
function say(t) { $('call').textContent = t || ''; }
function judge(label, q) { const j = $('judge'); j.textContent = label; j.style.color = q === 1 ? '#c8ff7a' : q > .8 ? '#fff' : '#ffb3a8'; j.className = ''; void j.offsetWidth; j.className = 'show'; }

function press(kind) {                    // 'L', 'R' or 'A'
  if (!G || paused) return; const r = G.race;
  if (G.mode === 'intro') { if (G.t > .5) G.t = 99; return; }
  if (G.mode === 'mark') {
    r.dq = 'False start'; r.state = 'out'; G.mode = 'race'; onEvent({ type: 'dq' }); return;
  }
  // Swimmers leave the block about 0.4 s after the hand would move, so times read like real ones.
  if (r.state === 'set') { r.launch((r.has('hands') ? .32 : .4) + Math.max(.1, G.t)); return; }
  if (kind === 'A') r.pressWall(); else r.pressStroke(kind);
}
function gear(n) { if (G && !paused) { G.race.shiftGear(n); tone(n > 0 ? 520 : 390, .06, .12, 'triangle'); } }

function onEvent(e) {
  const r = G.race;
  if (e.type === 'stroke') { judge(e.q === 1 && r.streak > 4 ? 'Perfect x' + r.streak : e.label, e.q); wash(.22, .16, 1500); if (e.q === 1) tone(880 + Math.min(r.streak, 12) * 30, .07, .07); else if (e.q < .5) tone(150, .1, .15, 'square'); }
  if (e.type === 'dive') judge('Reaction ' + r.reaction.toFixed(2), r.reaction < .7 ? 1 : .85);
  if (e.type === 'entry') { wash(.7, .5, 3000); world.shake = 1; }
  if (e.type === 'breakout') { judge('Breakout ' + e.x.toFixed(1) + ' m', .85); wash(.4, .3, 2400); world.splash(r.lap % 2 ? r.pool - r.x : r.x, -1.25, 40, 2.4); }
  if (e.type === 'wall') judge((e.finish ? 'Touch: ' : 'Turn: ') + e.label.toLowerCase(), e.q);
  if (e.type === 'turn') { G.turnTotal = r.dwell; wash(.5, .35, 1800); if (r.lap === r.ev.lengths - 1) { say('Last length'); G.callOff = 1.4; tone(1200, .5, .15, 'triangle'); } }
  if (e.type === 'finish') {
    const place = r.standings().findIndex(x => x.you) + 1; say(ord(place) + '  ' + S.formatTime(r.clock)); G.callOff = 0;
    G.mode = 'finish'; G.t = 0; world.splash(r.lap % 2 ? .5 : r.pool - .5, -1.25, 70, 3); wash(1.6, .4, 2600); world.hype.value = place <= 3 ? 1 : .5; tone(1000, .35, .2, 'square');
  }
  if (e.type === 'wind') { judge('Second wind', 1); tone(700, .4, .2, 'triangle'); }
  if (e.type === 'dq') { say('Disqualified'); G.mode = 'finish'; G.t = 0; tone(140, .8, .3, 'square'); }
}
function strokeCycle(r) { const n = r.strokes + Math.min(r.phase, 1); return r.alternating ? n / 2 : n; }

function updateRace(dt) {
  const r = G.race; G.t += dt; G.crouch = S.clamp(G.crouch + (G.mode === 'intro' ? -1 : 1) * dt * 2.2, 0, 1);
  if (G.mode === 'intro' && G.t > 3.4) { G.mode = 'mark'; G.t = 0; G.wait = S.rand(1.5, 2.9); say('Take your mark'); tone(300, .12, .1); }
  else if (G.mode === 'mark' && G.t > G.wait) { G.mode = 'race'; G.t = 0; say('Go'); G.callOff = .7; tone(1050, .45, .4, 'square'); world.hype.value = .6; r.t = 0; }
  if (G.callOff > 0 && (G.callOff -= dt) <= 0) say('');
  if (G.mode === 'race' || G.mode === 'finish') {
    if (r.state === 'set') { r.t = G.t; if (G.t > 1.1) r.launch(1.5); }
    else { let left = dt; while (left > 0) { const h = Math.min(left, 1 / 120); r.step(h); left -= h; } if (r.state === 'out') r.t += dt * r.ev.rate; }
    r.drain().forEach(onEvent);
  }
  // Player
  const target = strokeCycle(r); G.cyc += Math.max(0, target - G.cyc) * (1 - Math.exp(-14 * dt)); if (target < G.cyc - .5) G.cyc = target;
  const me = world.swimmers[3], air = r.state === 'air', turning = r.state === 'turn';
  let turnK = 0; if (turning) turnK = 1 - .5 * S.clamp(r.dwell / G.turnTotal, 0, 1); else if (r.state === 'swim' && !r.lastLap && r.remaining < 1.1) turnK = .5 * (1 - r.remaining / 1.1);
  const before = r.state === 'set' || r.state === 'block' || (r.state === 'out' && r.d === 0);
  world.placeSwimmer(me, { d: r.d, lengths: r.ev.lengths, stroke: turning ? r.strokeAt(r.lap - 1) : r.stroke, cyc: G.cyc, crouch: G.crouch, turnK, after: turning, under: r.state === 'under' || (r.state === 'out' && r.d > 0),
    state: before ? 'set' : r.state === 'done' ? 'done' : 'go', cheer: true }, dt);
  // Rivals
  const falseStart = r.dq === 'False start', time = G.mode === 'race' || G.mode === 'finish' ? (falseStart ? 0 : r.t) : 0;
  for (const sw of world.swimmers) if (sw.rival) {
    const v = sw.rival, d = v.distance(time), lap = Math.min(r.ev.lengths - 1, Math.floor(d / r.pool)), x = d - lap * r.pool, st = r.strokeAt(lap);
    const alt = st === 'Freestyle' || st === 'Backstroke'; sw.cyc += dt / (alt ? 1.12 + v.offset * .16 : st === 'Butterfly' ? .86 + v.offset * .1 : .98 + v.offset * .1);
    const rem = r.pool - x, last = lap === r.ev.lengths - 1; let k = 0, after = false;
    if (!last && rem < 1.0) k = .5 * (1 - rem); else if (lap && x < .7) { k = .5 + .5 * x / .7; after = true; }
    const done = time >= v.time;
    world.placeSwimmer(sw, { d, lengths: r.ev.lengths, stroke: after ? r.strokeAt(lap - 1) : st, cyc: sw.cyc, crouch: G.crouch, turnK: k, after, under: x < v.under, state: d <= 0 ? 'set' : done ? 'done' : 'go', cheer: sw.lane === leader }, dt);
  }
  world.line(G.mode === 'race' && r.finish === null, G.pace.distance(time));
  const dir = r.lap % 2 ? -1 : 1, x = dir > 0 ? r.x : r.pool - r.x, tv = { x, dir, under: r.state === 'under' && r.x > S.AIR + .3 };
  if (G.mode === 'intro') { tv.mode = 'intro'; tv.k = S.clamp(G.t / 3, 0, 1); tv.cut = G.t <= dt * 1.5; }
  else if (before) tv.mode = 'set'; else if (r.state === 'done') tv.mode = 'finish';
  world.aim(tv, dt);
  if (crowd) { const l = r.lastLap && r.state === 'swim' ? .11 : G.mode === 'finish' ? .13 : G.mode === 'race' ? .06 : .02; crowd.gain.value += (l - crowd.gain.value) * Math.min(1, dt * 2); }
  if (G.mode === 'race') world.hype.value += ((r.lastLap ? .9 : .35) - world.hype.value) * dt;
  hud(); board(false);
  if (G.mode === 'finish' && G.t > (r.dq ? 2 : 4)) endRace();
}
let leader = 0;
function board(force) {
  if (!force && (G.boardAt -= 1) > 0) return; G.boardAt = 8;
  const r = G.race, rows = r.standings(), top = rows[0], v = r.base; leader = top.lane;
  const list = rows.map((x, i) => ({ you: x.you, riv: x.nemesis, name: x.you ? G.o.name : x.name,
    right: x.dq ? 'DQ' : x.done ? S.formatTime(x.time) : i === 0 ? (r.t > 1 ? 'Leader' : '') : r.t > 1 ? '+' + ((top.d - x.d) / v * r.ev.mult).toFixed(1) : '' }));
  $('board').innerHTML = list.map((x, i) => `<li class="${x.you ? 'you' : x.riv ? 'riv' : ''}"><b>${i + 1}</b><span>${esc(x.name)}</span><em style="font-style:normal">${x.right}</em></li>`).join('');
  world.drawBoard(evName(r.ev).toUpperCase() + '   ' + S.formatTime(r.clock), list);
}
const touch = matchMedia('(pointer:coarse)').matches; document.body.classList.toggle('touch', touch);
const gearEls = [...document.querySelectorAll('#gears span')]; gearEls.forEach((g, i) => g.textContent = S.GEARS[i]);
function hud() {
  const r = G.race, st = r.state, m = $('meter'), zone = $('zone'), mark = $('mark');
  $('clock').textContent = S.formatTime(G.mode === 'race' || G.mode === 'finish' ? r.clock : 0);
  $('lapinfo').textContent = Math.min(r.ev.dist, Math.floor(r.d / r.total * r.ev.dist + 1e-6)) + ' of ' + r.ev.dist + ' ' + r.ev.unit + (r.ev.stroke === 'Individual Medley' ? ', ' + r.stroke.toLowerCase() : '');
  const tank = $('tank').firstElementChild; tank.style.transform = `scaleX(${r.energy})`; tank.style.background = r.energy > .4 ? '#7be08a' : r.energy > .15 ? '#ffce1f' : '#ff5a4d';
  gearEls.forEach((g, i) => g.classList.toggle('on', i === r.gear));
  let hint = '', pos = 0, z0 = 0, zw = 0, cls = '', hotA = false, next = '';
  const pct = v => (v * 100).toFixed(2) + '%', any = touch ? 'Tap L or R' : '← or →';
  if (G.mode === 'intro') hint = r.stats && G.o.fatigue > 48 ? 'Heavy legs today: you are racing tired' : 'Lane 4. ' + (touch ? 'Tap' : 'Press space') + ' to skip';
  else if (G.mode === 'mark') { hint = 'Hold still. Go on the beep'; hotA = true; }
  else if (st === 'set' || st === 'block') { hint = touch ? 'Tap anything to dive' : 'Space to dive'; hotA = true; }
  else if (st === 'air' || st === 'under') {
    const br = r.stroke === 'Breaststroke', max = 16.5, lim = br ? 13.5 : S.LIMIT; cls = 'under'; pos = Math.min(1, r.x / max); $('limit').style.width = pct(1 - lim / max);
    z0 = 6 / max; zw = (lim - 1.2 - 6) / max; const slow = r.v < r.base * .985;
    hint = st === 'air' ? 'Streamline' : r.x > lim - 2.5 && !br ? 'Break out before 15 m' : slow ? 'Losing speed: break out, ' + any : 'Ride the push-off';
    if (slow || r.x > lim - 2.5) next = 'LR';
  } else if (st === 'swim') {
    if (r.timeToWall < 1.0 || r.wallPress !== null) {
      const tt = r.wallPress === null ? r.timeToWall : G.frozen; if (r.wallPress === null) G.frozen = tt;
      cls = 'wall'; pos = 1 - tt; z0 = 1 - S.WALL_IDEAL - .15 - r.wallSlack; zw = .3 + 2 * r.wallSlack; hotA = r.wallPress === null; hint = touch ? (r.lastLap ? 'Tap Touch in the green' : 'Tap Turn in the green') : 'Space' + (r.lastLap ? ' to touch' : ' to turn');
    } else {
      const w = r.window; pos = Math.min(1, r.phase / 1.45); z0 = (1 - w) / 1.45; zw = 2 * w / 1.45;
      next = r.alternating ? r.nextSide : 'LR'; hint = touch ? 'Tap ' + (next === 'LR' ? 'either side' : next) + ' in the green' : (next === 'LR' ? '← or →' : next === 'L' ? '←' : '→') + ' in the green';
      if (r.energy <= .02) hint = 'Tank empty. ' + hint;
    }
  } else if (st === 'turn') hint = 'Push off'; else if (r.dq) hint = r.dq;
  m.className = cls; mark.style.left = pct(pos); zone.style.left = pct(z0); zone.style.width = pct(zw); zone.firstElementChild.style.display = cls === 'under' ? 'none' : '';
  $('hint').textContent = hint; $('padL').classList.toggle('next', next.includes('L')); $('padR').classList.toggle('next', next.includes('R')); $('padA').classList.toggle('hot', hotA); $('padA').textContent = r.state === 'set' ? 'Dive' : r.lastLap && r.state !== 'under' ? 'Touch' : 'Turn';
}
function endRace() { const g = G; G = null; $('hud').hidden = true; world.pace.visible = false; world.hype.value = .2; world.drawBoard('SWIMMING RPG', []); g.o.done(g.race); }
function clearPool() { world.swimmers.forEach(s => { s.root.visible = false; }); world.wakes.forEach(w => { w.w = 0; }); }

/* ---------- Menus ---------- */
const actions = {};
function show(html, cls, acts) {
  // Picking an option redraws the same screen: stay where the player was.
  const id = (html.match(/<h2>(.*?)<\/h2>/) || [])[1], top = id && id === show.last ? ui.scrollTop : 0; show.last = id;
  for (const k in actions) delete actions[k]; Object.assign(actions, acts);
  ui.innerHTML = `<section class="${cls || ''}">${html}</section>`; ui.scrollTop = top;
}
ui.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; audio(); tone(660, .05, .08, 'triangle'); const [k, v] = b.dataset.a.split(':'); actions[k] && actions[k](v, b); });
const btn = (a, t, alt) => `<button class="btn${alt ? ' alt' : ''}" data-a="${a}">${t}</button>`;
const pick = (key, items, cur) => `<div class="opts">${items.map(i => `<button data-a="${key}:${i[0]}" aria-pressed="${i[0] === cur}">${i[1]}${i[2] ? `<small>${i[2]}</small>` : ''}</button>`).join('')}</div>`;
const swatch = (key, cur) => `<div class="sw">${LOOKS[key].map((c, i) => `<button data-a="${key}:${i}" aria-label="${key} option ${i + 1}" aria-pressed="${c === cur}" style="background:${c}"></button>`).join('')}</div>`;

function home() {
  clearPool(); const c = save.career;
  show(`<h1>Swimming<br>RPG</h1><p class="lead">Train, eat, race and peak on the right day.</p>
    <div class="row">${c ? btn('go', 'Continue season') : ''}${btn('new', 'New career', !!c)}${btn('quick', 'Quick race', true)}${btn('help', 'How to swim', true)}</div>`, 'bare',
  { go: hub, new: () => (c ? confirmNew() : create()), quick, help: () => help(home) });
}
function confirmNew() {
  show(`<h2>Start over?</h2><p>This replaces ${esc(save.career.name)}'s career, best times and medals.</p><div class="row">${btn('yes', 'Start over')}${btn('no', 'Keep it', true)}</div>`, '', { yes: () => create(), no: home });
}
function help(back) {
  show(`<h2>How to swim</h2><dl>
    <dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>Stroke when the marker is in the green. Alternate arms in freestyle and backstroke; use either key in butterfly and breaststroke.</dd>
    <dt><kbd>Space</kbd></dt><dd>Dive on the beep, turn, and touch the wall. Going before the beep is a disqualification.</dd>
    <dt><kbd>↑</kbd> <kbd>↓</kbd></dt><dd>Change pace. Sprint burns energy about 50% faster than Race. Run empty and you slow badly.</dd>
    <dt>Underwater</dt><dd>You leave the wall faster than you can swim. Break out with a stroke when that speed fades, and before 15 m or you are disqualified.</dd>
    <dt><kbd>C</kbd> <kbd>M</kbd> <kbd>P</kbd></dt><dd>Camera, sound, pause.</dd></dl>
    <h3>Pacing</h3><p>In a 50, sprint the whole way. In a 200 or longer, hold Race and sprint only when the tank will last to the wall. The green line on the water is record pace.</p>
    <h3>Career</h3><p>You start in college: dual meets, conference, then nationals. After that it is Worlds and The Games. College meets are swum in a 25-yard pool. Worlds and The Games are the long course season, in a 50 m pool, where times run slower.</p><p>One practice and one dinner a day. Your body adapts to the pace you train, so sprint sets will not win you a 1500. Work only counts once you recover from it. Repeat the same thing daily and it stops working; ignore something and it fades, top speed first. Dig too deep and you get sick. None of this is shown to you until the season is over.</p><p>XP levels you up, and each level is a new perk.</p>
    <p>On a phone, use the L and R pads, with the middle pad to dive, turn and touch. In longer races each length you swim counts for several.</p>
    <div class="row">${btn('ok', 'Got it')}</div>`, '', { ok: back });
}
function create(d) {
  d = d || { name: '', team: C.TEAM, specialty: 'Freestyle', fiber: 'combo', skin: LOOKS.skin[1], cap: LOOKS.cap[1] };
  const keep = () => { d.name = $('nm').value; d.team = $('tm').value; }, set = k => v => { keep(); d[k] = LOOKS[k] ? LOOKS[k][v] : v; create(d); };
  show(`<h2>Your swimmer</h2><label class="f" for="nm">Name</label><input type="text" id="nm" maxlength="16" autocomplete="off" value="${esc(d.name)}" placeholder="Rookie">
    <label class="f" for="tm">College team</label><input type="text" id="tm" maxlength="26" autocomplete="off" value="${esc(d.team)}" placeholder="${C.TEAM}">
    <h3>Specialty</h3>${pick('specialty', S.STROKES.map(s => [s, s]), d.specialty)}
    <h3>Muscle fiber</h3>${pick('fiber', [['fast', 'Fast twitch', 'Gains speed quicker'], ['combo', 'Combo', 'Balanced gains'], ['slow', 'Slow twitch', 'Gains endurance quicker']], d.fiber)}
    <div class="two"><div><h3>Skin</h3>${swatch('skin', d.skin)}</div><div><h3>Cap</h3>${swatch('cap', d.cap)}</div></div>
    <div class="row">${btn('ok', 'Start training')}${btn('back', 'Back', true)}</div>`, '',
  { specialty: set('specialty'), fiber: set('fiber'), skin: set('skin'), cap: set('cap'), back: home,
    ok: () => { keep(); save.career = C.newCareer(d.name.trim() || 'Rookie', d.specialty, d.fiber, { skin: d.skin, cap: d.cap }, d.team.trim()); store(); welcome(); } });
}
const LABEL = { xp: 'XP' };
/* Only XP is ever shown as a number. Everything physical has to be read from the signs. */
const tags = e => (e.xp ? `<em class="good">+${Math.round(e.xp)} XP</em>` : '');
const watchText = w => (w ? S.formatTime(w.time) : '');
function signs(c) {
  const g = c.signs, w = Object.entries(c.watch);
  return `<div class="signs" aria-label="What you can see"><div><span>Pulse</span><b>${g.pulse}</b></div><div><span>Legs</span><b>${g.legs}</b></div><div><span>Mood</span><b>${g.mood}</b></div>${w.map(([k, t]) => `<div><span>${k}</span><b>${S.formatTime(t)}</b></div>`).join('')}</div>`;
}
const card = (a, name, note, foot, extra) => `<button class="card" data-a="${a}"><strong>${name}</strong>${extra ? `<span class="kind">${extra}</span>` : ''}<span class="nt">${note}</span>${foot ? `<span class="tags">${foot}</span>` : ''}</button>`;
const badge = c => `<div class="badge"><span>Level ${c.level} ${C.title(c)}</span><div class="bar"><i style="width:${c.xp / C.xpNeeded(c.level) * 100}%"></i></div></div>`;
const medalText = m => ['gold', 'silver', 'bronze'].map((n, i) => m[i] ? m[i] + ' ' + n : '').filter(Boolean).join(', ') || 'none yet';
const meetName = c => S.LEVELS[S.TIERS[c.tier]].name;
const setTags = s => s.type === 'rest' ? '' : `<em>${C.effort(s)}</em>` + (C.target(s, C.courseOf(save.career)) ? `<em>For ${C.target(s, C.courseOf(save.career))}</em>` : '');
const KIND = { speed: 'Speed', endurance: 'Endurance', technique: 'Technique', walls: 'Walls', dryland: 'Dryland', taper: 'Taper', rest: 'Recovery' };

function welcome() {
  const c = save.career;
  show(`<h2>Day one</h2><p>You swim for ${esc(c.team)}. College meets are swum in a 25-yard pool. Win gold at conference to reach nationals. Win there and you move up to the long course season, in a 50 m pool: the World Championships, then The Games.</p>
    <p>You have 14 days until the ${meetName(c)}. Each day, pick a practice and pick a dinner. Now and then something comes up and you decide how to handle it.</p>
    <p>You will never see your fitness as a number. No coach does. Read the signs: your morning pulse (low is fresh), your legs and the stopwatch. A slow practice might mean you are losing fitness, or that you are buried under good work.</p>
    <p>You get better at exactly what you train, and only once you recover from it.</p>
    <p><strong>${c.rival}</strong> is the swimmer to beat. You will see each other in lane 5 at every meet, all career.</p><div class="row">${btn('ok', 'Hit the water')}</div>`, '', { ok: hub });
}
/* The career always resumes where it stopped: perk, dinner, story, championship or a new day. */
function hub() {
  clearPool(); const c = save.career;
  const offer = C.perkOffer(c); store();
  if (offer) return perks(offer);
  if (c.phase === 'dinner') return dinner();
  if (c.phase === 'story') return story();
  if (c.days <= 0) return champs();
  const sets = c.offer.concat('rest').map(C.setById);
  show(`<div class="top"><h2>${esc(c.name)}</h2>${badge(c)}</div>
    <p class="when">${esc(c.team)}. <b>${c.days} day${c.days === 1 ? '' : 's'}</b> to the ${meetName(c)}.</p>
    <div class="days">${Array.from({ length: 15 }, (_, i) => `<i class="${i === 14 ? 'meet' : i < 14 - c.days ? 'past' : ''}"></i>`).join('')}</div>
    ${signs(c)}<h3>Today's practice</h3><div class="cards">${sets.map(s => card('set:' + s.id, s.name, s.note, setTags(s), KIND[s.type])).join('')}</div>
    <div class="row">${btn('dual', C.raceDay(c) === 'dual' ? 'College dual meet' : 'Tune-up meet')}${btn('me', 'Swimmer', true)}${btn('look', 'Look back', true)}${btn('home', 'Menu', true)}</div>`, 'wide hub',
  { set: id => { C.practice(c, id); store(); hub(); }, me: profile, look: lookback, home,
    dual: () => events(C.raceDay(c), S.LEVELS[C.raceDay(c)].about + ' Racing replaces practice today. It earns XP and sharpens you for that distance, but it takes something out of you.', [], e => {
      const o = C.raceOptions(c, e); C.dualMeet(c, e); store(); careerRace(e, C.raceDay(c), o, hub); }, hub) });
}
function dinner() {
  const c = save.career, w = c.today.watch;
  const read = !w ? '' : `<div class="watch"><span>${w.kind}</span><b>${S.formatTime(w.time)}</b><span>${w.diff === null ? 'First one on the watch' : Math.abs(w.diff) < .02 ? 'Same as last time' : Math.abs(w.diff).toFixed(2) + (w.diff < 0 ? ' faster' : ' slower') + ' than last time'}</span></div>`;
  show(`<h2>${c.today.name}</h2>${read || '<p>In the books.</p>'}<h3>What's for dinner?</h3><div class="cards one">${C.MEALS.map(m => card('eat:' + m.id, m.name, m.note + (C.bored(c, m.id) ? '. Third night running, so it does half as much' : ''))).join('')}</div>`, '', { eat: id => { C.dinner(c, id); store(); hub(); } });
}
function story() {
  const c = save.career, s = C.STORY.find(x => x.id === c.story), fill = t => t.replace(/\{rival\}/g, c.rival);
  const foot = o => Array.isArray(o[1]) ? '<em>Could go either way</em>' : tags(o[1]);
  show(`<h2>${fill(s.title)}</h2><p>${fill(s.text)}</p><div class="cards one">${card('pick:a', s.a[0], '', foot(s.a))}${card('pick:b', s.b[0], '', foot(s.b))}</div>`, '',
  { pick: side => { const r = C.choose(c, side); store(); show(`<h2>${fill(s.title)}</h2><p>${r.text}</p>${r.effect.xp ? `<p class="tags">${tags(r.effect)}</p>` : ''}<div class="row">${btn('ok', 'Next day')}</div>`, '', { ok: hub }); } });
}
function perks(offer) {
  const c = save.career; tone(880, .5, .12, 'triangle');
  show(`<h2>Level up</h2><p>You are level ${c.level - c.points + 1}. Choose a perk. You keep it for your whole career.</p><div class="cards one">${offer.map(p => card('perk:' + p, C.PERKS[p].name, C.PERKS[p].note)).join('')}</div>`, '',
  { perk: p => { C.takePerk(c, p); store(); hub(); } });
}
function profile() {
  const c = save.career, [w, l] = c.h2h, best = S.EVENTS.filter(e => c.best[e.id]);
  show(`<div class="top"><h2>${esc(c.name)}</h2>${badge(c)}</div><p>${esc(c.team)}. Season ${c.season}. ${c.specialty}, ${{ fast: 'fast twitch', combo: 'combo fiber', slow: 'slow twitch' }[c.fiber]}. ${C.xpNeeded(c.level) - c.xp} XP to level ${c.level + 1}.</p>
    <p>Medals: ${medalText(c.medals)}. ${w + l ? `Against ${c.rival}: ${w} won, ${l} lost.` : `Rival: ${c.rival}.`}</p>
    <h3>Perks</h3>${c.perks.length ? `<dl>${c.perks.map(p => `<dt>${C.PERKS[p].name}</dt><dd>${C.PERKS[p].note}</dd>`).join('')}</dl>` : '<p>None yet. Practice and race to level up.</p>'}
    ${Object.keys(S.COURSES).map(k => [S.COURSES[k].name, best.filter(e => e.course === k)]).filter(x => x[1].length).map(([n, list]) => `<h3>Best times, ${n}</h3><table>${list.map(e => `<tr><td>${evName(e)}</td><td></td><td>${S.formatTime(c.best[e.id])}</td></tr>`).join('')}</table>`).join('')}
    ${logTable(c)}<div class="row">${btn('back', 'Back')}${btn('help', 'How to swim', true)}</div>`, '', { back: hub, help: () => help(profile) });
}
function events(level, text, used, go, back) {
  const c = save.career;
  show(`<h2>${S.LEVELS[level].name}</h2><p>${text} ${poolName(S.LEVELS[level])}.</p>${S.STROKES.map(s => `<h3>${s}${c && c.specialty === s ? ' (your specialty)' : ''}</h3>${`<div class="opts">${S.eventsAt(level).filter(e => e.stroke === s).map(e => `<button data-a="ev:${e.id}" ${used.includes(e.id) ? 'disabled style="opacity:.4"' : ''}>${e.dist} ${e.unit}${c && c.best[e.id] ? `<small>Best ${S.formatTime(c.best[e.id])}</small>` : ''}</button>`).join('')}</div>`}`).join('')}
    <div class="row">${btn('back', 'Back', true)}</div>`, 'wide', { ev: id => go(S.EVENTS.find(e => e.id === id)), back });
}
function careerRace(ev, level, stats, next, onDone) {
  const c = save.career, o = Object.assign({ event: ev, level, name: c.name, team: S.LEVELS[level].course === 'short' ? c.team : null, look: c.look, title: evName(ev) }, stats);
  o.done = race => { const gain = C.afterRace(c, race, level); if (onDone) onDone(race); store(); results(race, o, gain.pb, next, gain); };
  o.quit = next; startRace(o);
}
/* The coach's notebook: only what could be written down on the day. */
function logTable(c) {
  const days = c.log.slice(1); if (!days.length) return '';
  return `<h3>Training log</h3><table class="log">${days.map(d => `<tr><td>${d.day}</td><td>${d.set || 'Sick day'}</td><td>${watchText(d.watch)}</td></tr>`).join('')}</table>`;
}
/* ---------- Season look back ---------- */
const seasonResult = s => { const m = s.champs.filter(x => x.place && x.place <= 3).sort((a, b) => a.place - b.place)[0], b = s.champs.filter(x => x.place).sort((a, b) => a.place - b.place)[0];
  return m ? ['Gold', 'Silver', 'Bronze'][m.place - 1] + ' in the ' + evName(S.EVENTS.find(e => e.id === m.id)) : b ? 'Best finish: ' + ord(b.place) : 'No result'; };
function lookback() {
  const c = save.career, done = c.history.slice().reverse(), over = c.days <= 0 && c.phase === 'day' && c.champs && c.champs.length >= 3, lost = c.season - 1 - c.history.length;
  show(`<h2>Season look back</h2><p>See what you did, what it did to you and what to change.</p><div class="cards one">
    ${card('now:1', `Season ${c.season}${over ? '' : ', so far'}`, over ? seasonResult(c) : 'Your races and training log. The fitness curves open after the championship', '', meetName(c))}
    ${done.map((s, i) => card('see:' + i, 'Season ' + s.season, seasonResult(s), '', S.LEVELS[S.TIERS[s.tier]].name)).join('')}</div>
    ${lost > 0 ? `<p>${lost === 1 ? 'One earlier season is' : lost + ' earlier seasons are'} not here. ${lost === 1 ? 'It was' : 'They were'} not saved in full.</p>` : ''}<div class="row">${btn('back', 'Back')}</div>`, '',
  { back: hub, now: () => (over ? review(C.snapshot(c), lookback) : soFar()), see: i => review(done[i], lookback) });
}
const lessonList = l => { const part = (good, h) => { const x = l.filter(y => y.good === good); return x.length ? `<h3>${h}</h3><dl class="lessons">${x.map(y => `<dt>${y.title}</dt><dd>${y.text}</dd>`).join('')}</dl>` : ''; }; return part(false, 'What to fix') + part(true, 'What worked'); };
const raceTable = races => (races.length ? `<h3>Races</h3><table class="log"><tr><td>Day</td><td>Event</td><td>Place</td><td>Time</td><td>Behind</td></tr>${races.map(r => `<tr><td>${r.day || 'Meet'}</td><td>${evName(S.EVENTS.find(e => e.id === r.id))}</td><td>${r.dq ? 'DQ' : ord(r.place)}</td><td>${r.dq ? '' : S.formatTime(r.time)}</td><td>${r.dq || r.gap <= 0 ? '' : r.gap.toFixed(2)}</td></tr>`).join('')}</table>` : '');
/* Mid-season: only what the player could already know. */
function soFar() {
  const c = save.career, some = c.races.length || c.log.length > 1;
  show(`<h2>Season ${c.season}, so far</h2>${some ? '' : '<p>Nothing to look back on yet. Practice or race first.</p>'}${lessonList(C.raceLessons(c.races))}${raceTable(c.races)}${logTable(c)}<div class="row">${btn('back', 'Back')}</div>`, '', { back: lookback });
}
/* After the season, open the hood. s is a finished season from C.snapshot. */
function review(s, back) {
  const L = s.log, names = { speed: 'Speed', endurance: 'Endurance', technique: 'Technique', walls: 'Walls' }, train = C.trainingLessons(s), meals = Object.fromEntries(C.MEALS.map(m => [m.id, m.name]));
  show(`<h2>Season ${s.season} look back</h2><p>${S.LEVELS[S.TIERS[s.tier]].name}. ${seasonResult(s)}.</p>
    ${lessonList(train.concat(C.raceLessons(s.races)))}
    <h3>Under the surface</h3><p>Form is your fitness with the tiredness taken off, and it is what you race with. You want it highest on meet day.</p>
    <div class="legend"><span><i style="background:#0a78c2"></i>Fitness</span><span><i style="background:#7a3fb0"></i>Form</span><span><i style="background:#d8352a"></i>Fatigue</span></div>
    <div id="chart" tabindex="0" role="img" aria-label="Fitness, form and fatigue by day"><svg></svg><div id="tipbox" hidden></div></div>
    <div class="two"><div><h3>What you built</h3><table class="log">${C.STATS.map(k => `<tr><td>${names[k]}</td><td></td><td>${s.from[k].toFixed(1)} to ${s.stats[k].toFixed(1)}</td></tr>`).join('')}</table></div>
    <div>${s.champs.length && !s.races.some(r => r.day === 0) ? `<h3>Championship</h3>${champRows(s)}` : ''}</div></div>${raceTable(s.races)}
    <details><summary>Day by day</summary><table class="log"><tr><td>Day</td><td>Practice</td><td>Dinner</td><td>Fitness</td><td>Form</td><td>Fatigue</td></tr>${L.map(d => `<tr><td>${d.day}</td><td>${d.set || (d.day ? 'Sick day' : 'Start')}</td><td>${d.set && meals[d.meal] || ''}</td><td>${d.fit.toFixed(0)}</td><td>${d.form.toFixed(0)}</td><td>${d.fat.toFixed(0)}</td></tr>`).join('')}</table></details>
    <div class="row">${btn('back', 'Back')}</div>`, 'wide', { back });
  drawCurves(L);
}
function drawCurves(L) {
  const box = $('chart'), svg = box.querySelector('svg'), tip = $('tipbox'), H = 230, l = 30, rgt = 10, t = 10, b = 26; let W, at = L.length - 1;
  const X = i => l + (W - l - rgt) * i / (L.length - 1), Y = v => t + (H - t - b) * (1 - v / 100), series = [['fat', '#d8352a', 'Fatigue'], ['fit', '#0a78c2', 'Fitness'], ['form', '#7a3fb0', 'Form']];
  const draw = () => {
    W = box.clientWidth; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('height', H);
    svg.innerHTML = [0, 25, 50, 75, 100].map(v => `<line x1="${l}" x2="${W - rgt}" y1="${Y(v)}" y2="${Y(v)}" stroke="#dbe8ec"/><text x="${l - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join('')
      + L.map((d, i) => (d.day % 7 === 0 ? `<text x="${X(i)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === L.length - 1 ? 'end' : 'middle'}">${d.day === 14 ? 'Meet' : 'Day ' + d.day}</text>` : '')).join('')
      + series.map(([k, c]) => `<polyline fill="none" stroke="${c}" stroke-width="${k === 'form' ? 3 : 2}" stroke-linejoin="round" points="${L.map((d, i) => X(i) + ',' + Y(d[k])).join(' ')}"/>`).join('') + '<g id="cross"></g>';
  };
  const point = i => { at = S.clamp(i, 0, L.length - 1); const d = L[at];
    $('cross').innerHTML = `<line x1="${X(at)}" x2="${X(at)}" y1="${t}" y2="${H - b}" stroke="#062b3f"/>` + series.map(([k, c]) => `<circle cx="${X(at)}" cy="${Y(d[k])}" r="5" fill="${c}" stroke="#fff" stroke-width="2"/>`).join('');
    tip.hidden = false; tip.innerHTML = `<b>${d.day ? 'Day ' + d.day : 'Start'}</b>${d.day ? `<span>${d.set || 'Sick day'}</span>` : ''}` + [series[1], series[2], series[0]].map(([k, c, n]) => `<span><i style="background:${c}"></i><b>${d[k].toFixed(0)}</b> ${n}</span>`).join('');
    tip.style.left = S.clamp(X(at) + (at > L.length / 2 ? -tip.offsetWidth - 10 : 10), 0, W - tip.offsetWidth) + 'px'; };
  draw(); const sized = new ResizeObserver(() => { if (!box.isConnected) return sized.disconnect(); draw(); tip.hidden = true; }); sized.observe(box);
  const move = e => { const r = box.getBoundingClientRect(); point(Math.round((e.clientX - r.left - l) / (W - l - rgt) * (L.length - 1))); };
  box.onpointermove = move; box.onpointerdown = move; box.onpointerleave = () => { tip.hidden = true; $('cross').innerHTML = ''; };
  box.onkeydown = e => { const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (n) { e.preventDefault(); point(at + n); } };
}
function champs() {
  clearPool(); const c = save.career, meet = S.LEVELS[S.TIERS[c.tier]].name; c.champs = c.champs || []; store(); const left = 3 - c.champs.length;
  const note = c.fuel ? 'You carbo-loaded last night, so your tank is bigger.' : '';
  if (left <= 0) return summary();
  show(`<h2>${meet}</h2><p>${S.LEVELS[S.TIERS[c.tier]].about}</p><p>Swim up to three events. Each one takes a little out of you, so put your best first. A gold moves you up to the next level. ${note}</p>${signs(c)}
    ${c.champs.length ? `<h3>So far</h3>${champRows(c)}` : ''}<div class="row">${btn('pick', c.champs.length ? 'Next event' : 'Choose your event')}${c.champs.length ? btn('end', 'Finish the season', true) : ''}${btn('home', 'Menu', true)}</div>`, '',
  { pick: () => events(S.TIERS[c.tier], `${left} event${left === 1 ? '' : 's'} left.`, c.champs.map(x => x.id), e => {
      const entry = { id: e.id, place: null, time: null }; c.champs.push(entry); const o = C.raceOptions(c, e); c.fatigue = Math.min(100, c.fatigue + 12); store();
      careerRace(e, S.TIERS[c.tier], o, hub, race => { const me = race.results().find(x => x.you); entry.place = me.place; entry.time = race.dq ? null : me.time; if (me.place && me.place <= 3) c.medals[me.place - 1]++; });
    }, champs), end: summary, home });
}
const champRows = c => `<table>${c.champs.map(x => `<tr${x.place === 1 ? ' class="you"' : ''}><td>${evName(S.EVENTS.find(e => e.id === x.id))}</td><td>${x.place ? ord(x.place) : 'No result'}</td><td>${x.time ? S.formatTime(x.time) : ''}</td></tr>`).join('')}</table>`;
function summary() {
  const c = save.career, won = c.champs.some(x => x.place === 1), last = c.tier === S.TIERS.length - 1;
  const msg = won && last ? 'Champion at The Games. There is nothing higher. Come back and defend it.' : won ? `Gold. Next season you swim at the ${S.LEVELS[S.TIERS[c.tier + 1]].name}.${C.courseOf(c) === 'short' && S.LEVELS[S.TIERS[c.tier + 1]].course === 'long' ? ' That is long course: a 50 m pool, fewer walls and slower times.' : ''}` : 'No gold this time. Your fitness carries over, so next season starts ahead of this one.';
  show(`<h2>Season ${c.season} is over</h2><p>${msg}</p>${champRows(c)}<p style="margin-top:14px">Career medals: ${medalText(c.medals)}.</p><div class="row">${btn('next', 'Next season')}${btn('review', 'Season look back', true)}</div>`, '', { review: () => review(C.snapshot(c), summary), next: () => { C.nextSeason(c, won); store(); hub(); } });
}
function results(race, o, pb, next, gain) {
  const rows = race.results(), me = rows.find(r => r.you), ev = race.ev;
  const per = ev.course === 'short' && ev.mult === 1 && ev.lengths > 2 ? 2 : 1, marks = race.splits.filter((t, i) => (i + 1) % per === 0);   // yards races read in 50s
  const sp = marks.map((t, i) => ({ d: (i + 1) * per * ev.dist / ev.lengths, t: (t - (marks[i - 1] || 0)) * ev.mult })), slow = Math.max(...sp.map(s => s.t));
  const tip = race.dq === 'False start' ? 'Wait for the beep. Any press before it counts.' : race.dq ? 'Break out when the marker nears the red.' :
    race.energy > .15 ? `You finished with ${Math.round(race.energy * 100)}% energy left. Sprint earlier.` : race.energy <= .005 && ev.dist > 50 ? 'You ran out of energy before the wall. Hold Race longer before you sprint.' :
    race.perfects < race.strokes * .4 ? 'Aim for the bright centre of the green zone. That is where the speed is.' : 'Well paced. More speed has to come from training and walls.';
  show(`<h2>${evName(ev)}</h2><p>${o.team ? esc(o.team) + '. ' : ''}${S.LEVELS[o.level].name}, ${poolName(ev)}</p><div class="big">${me.dq ? 'DQ' : ord(me.place)}</div><p>${me.dq ? me.dq + '.' : S.formatTime(me.time) + (pb ? ', a personal best.' : '.')} ${tip}</p>
    ${gain ? `<p class="tags">${tags(gain)}${gain.levels ? '<em class="lvl">Level up</em>' : ''}<em class="${gain.beat ? 'good' : 'bad'}">${gain.beat ? 'Beat' : 'Lost to'} ${o.nemesis}</em></p>` : ''}
    <div class="two"><table>${rows.map(r => `<tr class="${r.you ? 'you' : r.nemesis ? 'riv' : ''}"><td>${r.place || ''}</td><td>${esc(r.you ? o.name : r.name)}</td><td>${S.formatTime(r.time)}</td></tr>`).join('')}</table>
    <div>${me.dq ? '' : `<p style="margin:0">Reaction ${race.reaction.toFixed(2)}. Perfect strokes: ${race.perfects} of ${race.strokes}.</p>${sp.length > 1 ? '<h3>Splits</h3>' + sp.map(s => `<div class="stat" style="grid-template-columns:58px 1fr 64px"><span>${s.d} ${ev.unit}</span><div class="bar"><i style="width:${s.t / slow * 100}%"></i></div><b>${S.formatTime(s.t)}</b></div>`).join('') : ''}`}</div></div>
    <div class="row">${btn('next', 'Continue')}${o.again ? btn('again', 'Race again', true) : ''}</div>`, 'wide', { next, again: o.again });
}
function quick() {
  clearPool(); const q = save.quick, c = save.career, set = k => v => { q[k] = v; store(); quick(); };
  show(`<h2>Quick race</h2><p>You are rated 6 in every skill. Your career is not affected.</p><h3>Event</h3>${pick('event', S.eventsAt(q.level).map(e => [e.slot, e.dist + ' ' + SHORT[e.stroke]]), q.event)}
    <h3>Field</h3>${pick('level', Object.entries(FIELD), q.level)}<p>${S.LEVELS[q.level].about} ${poolName(S.LEVELS[q.level])}.</p><div class="row">${btn('go', 'Race')}${btn('back', 'Back', true)}</div>`, 'wide tight', { event: set('event'), level: set('level'), back: home, go: runQuick });
  function runQuick() {
    const ev = S.eventAt(q.event, q.level);
    const o = { event: ev, level: q.level, stats: { speed: 6, endurance: 6, technique: 6, walls: 6 }, specialty: null, fatigue: 0, name: c ? c.name : 'You', look: c ? c.look : { skin: LOOKS.skin[1], cap: LOOKS.cap[1] }, title: evName(ev), again: runQuick, quit: quick };
    o.done = r => results(r, o, false, quick); startRace(o);
  }
}

/* ---------- Input ---------- */
function pause() {
  if (!G) return; paused = !paused; if (!paused) { ui.innerHTML = ''; return; }
  show(`<h2>Paused</h2><p>Leaving now records no result${save.career && G.o.quit !== quick ? ', and the race still counts as entered' : ''}.</p><div class="row">${btn('go', 'Resume')}${btn('quit', 'Leave race', true)}</div>`, '',
    { go: pause, quit: () => { const q = G.o.quit; G = null; paused = false; $('hud').hidden = true; world.pace.visible = false; q(); } });
}
function camera() { const v = ['tv', 'chase', 'top']; world.view = save.view = v[(v.indexOf(world.view) + 1) % 3]; store(); }
function sound() { save.sound = !save.sound; store(); if (master) master.gain.value = save.sound ? .5 : 0; $('bsound').textContent = save.sound ? 'Sound on' : 'Sound off'; }
$('bsound').textContent = save.sound ? 'Sound on' : 'Sound off';
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return; const k = e.key.toLowerCase();
  if (!G) return;
  if (k === 'p' || k === 'escape') { if (!e.repeat) pause(); return; }
  if (paused) return;
  const act = { arrowleft: () => press('L'), a: () => press('L'), arrowright: () => press('R'), d: () => press('R'), ' ': () => press('A'), enter: () => press('A'),
    arrowup: () => gear(1), w: () => gear(1), arrowdown: () => gear(-1), s: () => gear(-1), c: camera, m: sound }[k];
  if (act) { e.preventDefault(); if (!e.repeat) act(); }
});
const tap = (id, f) => $(id).addEventListener('pointerdown', e => { e.preventDefault(); f(); });
tap('padL', () => press('L')); tap('padR', () => press('R')); tap('padA', () => press('A')); tap('gup', () => gear(1)); tap('gdown', () => gear(-1));
tap('bcam', camera); tap('bsound', sound); tap('bpause', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden && G && !paused) pause(); });
addEventListener('resize', () => world.resize());

/* ---------- Loop ---------- */
let last = performance.now();
function tick(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (!paused) { if (G) updateRace(dt); else { world.wakes.forEach(w => { w.w *= .95; }); world.aim({ mode: 'orbit' }, dt); } world.render(dt); }
  requestAnimationFrame(tick);
}
/* Hook for automated tests: drives the same code paths as a person. */
window.__game = { get race() { return G && G.race; }, get mode() { return G && G.mode; }, press, gear, world, step: dt => { if (G) updateRace(dt); world.render(dt); }, hold: v => { paused = v; } };
home(); requestAnimationFrame(tick);
}
