/* Menus, input, sound and the loop that joins sim.js to scene.js. */
{
const $ = id => document.getElementById(id), S = Sim, C = Career, ui = $('ui');
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const ord = n => n + (['th', 'st', 'nd', 'rd'][n] || 'th');
const evName = e => e.dist + ' ' + (e.stroke === 'Individual Medley' ? 'IM' : e.stroke);
const SHORT = { Freestyle: 'Free', Butterfly: 'Fly', Backstroke: 'Back', Breaststroke: 'Breast', 'Individual Medley': 'IM' };
const FIELD = { dual: 'Dual meet', conference: 'Conference', nationals: 'Nationals', worlds: 'Worlds', games: 'The Games' };
const KEY = 'poolside-prodigy';   // the game's first name; kept so saved careers still load
const LOOKS = { skin: ['#5b3622', '#8d5a3b', '#c98d62', '#e3b087', '#f0c8a4'], cap: ['#e5262b', '#ffce1f', '#0c2340', '#ffffff', '#12a5b8', '#22313c'] };
const CAPS = ['#ffffff', '#1758c9', '#f47b20', '#1f9d55', '#ef5f8f', '#22313c', '#7fd3e6'];
let world;
try { world = new World($('gl')); } catch (e) {
  ui.innerHTML = '<section><h2>This game needs WebGL</h2><p>Your browser could not start 3D graphics. Turn on hardware acceleration or try another browser.</p></section>'; throw e;
}
let save = { career: null, sound: true, view: 'tv', seen: false, speed: 1, quick: { event: 'free100', level: 'conference' } };
try { save = Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { /* play without saving */ }
if (save.career) C.upgrade(save.career);
if (!save.quick.plan) save.quick.plan = Object.assign({}, S.DEFAULT_PLAN);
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
function startRace(o) {                   // {event, level, stats, specialty, fatigue, plan, name, look, title, done}
  audio(); ui.innerHTML = ''; paused = false;
  const race = new S.Race(o);
  G = { o, race, mode: 'intro', t: 0, wait: 0, cyc: 0, crouch: 0, turnTotal: 1, line: talkLine(race), lineFor: 99, split: '', hurt: 0, pace: new S.Rival(race.ev, race.ev.par, 0, ''), boardAt: 0 };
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

/* Nobody touches a race once it starts. The coach can only skip the walk-out and change how fast it plays. */
function skipIntro() { if (G && !paused && G.mode === 'intro' && G.t > .5) G.t = 99; }
function setSpeed(n) { save.speed = n; store(); document.querySelectorAll('[data-speed]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.speed === n)); }
function skipRace() { if (!G) return; paused = false; ui.innerHTML = ''; G.race.run(); endRace(); }
const talkLine = r => ({ calm: ['Your voice drops. So do their shoulders', 'They nod along. It neither helps nor hurts', 'They were buzzing. Now they look half asleep'],
  fire: ['They slap the block and grin', 'They nod along', r.confidence < 48 ? 'You shout. They look at the floor' : 'They were ready already. Now they are bouncing off the walls'],
  quiet: ['You nod. They nod back. Nothing more needed', 'You keep it short. They get on with it', ''] })[r.plan.talk][1 - r.talk];
function comment(t, secs) { G.line = t; G.lineFor = secs || 2.6; }
const looks = e => (e > .55 ? 'Smooth' : e > .3 ? 'Working' : e > .12 ? 'Hurting' : e > .02 ? 'Tying up' : 'Empty');

function onEvent(e) {
  const r = G.race;
  if (e.type === 'stroke') { wash(.22, .16, 1500); G.hurt = e.q < .6 ? G.hurt + 1 : 0; if (G.hurt === 3) comment('Timing has gone'); }
  if (e.type === 'dive') judge('Reaction ' + r.reaction.toFixed(2), r.reaction < .7 ? 1 : .85);
  if (e.type === 'entry') { wash(.7, .5, 3000); world.shake = 1; }
  if (e.type === 'breakout') { wash(.4, .3, 2400); world.splash(r.lap % 2 ? 50 - r.x : r.x, -1.25, 40, 2.4); }
  if (e.type === 'wall') judge((e.q === 1 ? 'Great ' : e.q > .8 ? 'Good ' : e.q > .5 ? 'Loose ' : 'Bad ') + (e.finish ? 'touch' : 'turn'), e.q);
  if (e.type === 'move') comment(e.gear === 3 ? 'There is the move' : 'Building now');
  if (e.type === 'lift') comment('They have seen lane 5');
  if (e.type === 'empty') comment('The tank is empty. Hang on', 4);
  if (e.type === 'turn' || e.type === 'finish') { const n = r.splits.length; G.split = S.formatTime((r.splits[n - 1] - (r.splits[n - 2] || 0)) * r.ev.mult); }
  if (e.type === 'turn') { G.turnTotal = r.dwell; wash(.5, .35, 1800); if (r.lap === r.ev.lengths - 1) { say('Last length'); G.callOff = 1.4; tone(1200, .5, .15, 'triangle'); } }
  if (e.type === 'finish') {
    const place = r.standings().findIndex(x => x.you) + 1; say(ord(place) + '  ' + S.formatTime(r.clock)); G.callOff = 0;
    G.mode = 'finish'; G.t = 0; world.splash(r.lap % 2 ? .5 : 49.5, -1.25, 70, 3); wash(1.6, .4, 2600); world.hype.value = place <= 3 ? 1 : .5; tone(1000, .35, .2, 'square');
  }
  if (e.type === 'wind') { judge('Second wind', 1); tone(700, .4, .2, 'triangle'); }
  if (e.type === 'dq') { say('Disqualified'); G.mode = 'finish'; G.t = 0; tone(140, .8, .3, 'square'); }
}
function strokeCycle(r) { const n = r.strokes + Math.min(r.phase, 1); return r.alternating ? n / 2 : n; }

function updateRace(dt) {
  const r = G.race; G.t += dt; G.crouch = S.clamp(G.crouch + (G.mode === 'intro' ? -1 : 1) * dt * 2.2, 0, 1);
  if (G.mode === 'intro' && G.t > 3.4) { G.mode = 'mark'; G.t = 0; G.wait = S.rand(1.5, 2.9); say('Take your mark'); tone(300, .12, .1); }
  else if (G.mode === 'mark' && G.t > G.wait) { G.mode = 'race'; G.t = 0; say('Go'); G.callOff = .7; tone(1050, .45, .4, 'square'); world.hype.value = .6; r.t = 0; comment(r.rushed ? 'Too excited. They are out too hard' : 'Now it is up to them', 3); }
  if (G.callOff > 0 && (G.callOff -= dt) <= 0) say('');
  if (G.mode === 'race' || G.mode === 'finish') {
    let left = dt; while (left > 0) { const h = Math.min(left, 1 / 120); if (r.finish === null) r.advance(h); else r.step(h); left -= h; }
    r.drain().forEach(onEvent);
  }
  // Player
  const target = strokeCycle(r); G.cyc += Math.max(0, target - G.cyc) * (1 - Math.exp(-14 * dt)); if (target < G.cyc - .5) G.cyc = target;
  const me = world.swimmers[3], air = r.state === 'air', turning = r.state === 'turn';
  let turnK = 0; if (turning) turnK = 1 - .5 * S.clamp(r.dwell / G.turnTotal, 0, 1); else if (r.state === 'swim' && !r.lastLap && r.remaining < 1.1) turnK = .5 * (1 - r.remaining / 1.1);
  const before = r.state === 'set' || r.state === 'block';
  world.placeSwimmer(me, { d: r.d, lengths: r.ev.lengths, stroke: turning ? r.strokeAt(r.lap - 1) : r.stroke, cyc: G.cyc, crouch: G.crouch, turnK, after: turning, under: r.state === 'under',
    state: before ? 'set' : r.state === 'done' ? 'done' : 'go', cheer: true }, dt);
  // Rivals
  const time = G.mode === 'race' || G.mode === 'finish' ? r.t : 0;
  for (const sw of world.swimmers) if (sw.rival) {
    const v = sw.rival, d = v.distance(time), lap = Math.min(r.ev.lengths - 1, Math.floor(d / 50)), x = d - lap * 50, st = r.strokeAt(lap);
    const alt = st === 'Freestyle' || st === 'Backstroke'; sw.cyc += dt / (alt ? 1.12 + v.offset * .16 : st === 'Butterfly' ? .86 + v.offset * .1 : .98 + v.offset * .1);
    const rem = 50 - x, last = lap === r.ev.lengths - 1; let k = 0, after = false;
    if (!last && rem < 1.0) k = .5 * (1 - rem); else if (lap && x < .7) { k = .5 + .5 * x / .7; after = true; }
    const done = time >= v.time;
    world.placeSwimmer(sw, { d, lengths: r.ev.lengths, stroke: after ? r.strokeAt(lap - 1) : st, cyc: sw.cyc, crouch: G.crouch, turnK: k, after, under: x < v.under, state: d <= 0 ? 'set' : done ? 'done' : 'go', cheer: sw.lane === leader }, dt);
  }
  world.line(G.mode === 'race' && r.finish === null, G.pace.distance(time));
  const dir = r.lap % 2 ? -1 : 1, x = dir > 0 ? r.x : 50 - r.x, tv = { x, dir, under: r.state === 'under' && r.x > S.AIR + .3 };
  if (G.mode === 'intro') { tv.mode = 'intro'; tv.k = S.clamp(G.t / 3, 0, 1); tv.cut = G.t <= dt * 1.5; }
  else if (before) tv.mode = 'set'; else if (r.state === 'done') tv.mode = 'finish';
  world.aim(tv, dt);
  if (crowd) { const l = r.lastLap && r.state === 'swim' ? .11 : G.mode === 'finish' ? .13 : G.mode === 'race' ? .06 : .02; crowd.gain.value += (l - crowd.gain.value) * Math.min(1, dt * 2); }
  if (G.mode === 'race') world.hype.value += ((r.lastLap ? .9 : .35) - world.hype.value) * dt;
  G.lineFor -= dt; hud(); board(false);
  if (G.mode === 'finish' && G.t > 4) endRace();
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
const text = (id, t) => { const e = $(id); if (e.textContent !== t) e.textContent = t; };
function hud() {
  const r = G.race, live = G.mode === 'race' || G.mode === 'finish', going = live && r.d > 0;
  text('clock', S.formatTime(live ? r.clock : 0));
  text('lapinfo', Math.min(r.ev.dist, Math.floor(r.d * r.ev.mult)) + ' of ' + r.ev.dist + ' m' + (r.ev.stroke === 'Individual Medley' ? ', ' + r.stroke.toLowerCase() : ''));
  text('hint', G.lineFor > 0 ? G.line : r.finish !== null ? 'Done' : { all: 'Holding nothing back', easy: r.gear === 1 ? 'Relaxed, as planned' : 'Building home', steady: 'Holding the pace', late: r.gear === 3 ? 'Everything they have' : 'Waiting for the last fifth', half: r.gear === 3 ? 'Everything they have' : 'Waiting for halfway' }[r.plan.pace]);
  text('effort', going ? S.GEARS[r.gear] : '-'); text('looks', going ? looks(r.energy) : '-');
  text('splitlab', 'Last ' + 50 * r.ev.mult); text('split', G.split || '-');
  const them = r.rivals.find(x => x.lane === 5), gap = r.d - them.distance(r.t);
  text('gap', !going || r.finish !== null ? '-' : Math.abs(gap) < .25 ? 'Level' : Math.abs(gap).toFixed(1) + ' m ' + (gap > 0 ? 'back' : 'up'));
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
  show(`<h1>Swimming<br>RPG</h1><p class="lead">You are the coach. Build a swimmer, set the plan, then watch what your work was worth.</p>
    <div class="row">${c ? btn('go', 'Continue season') : ''}${btn('new', 'New career', !!c)}${btn('quick', 'Quick race', true)}${btn('help', 'How it works', true)}</div>`, 'bare',
  { go: hub, new: () => (c ? confirmNew() : create()), quick, help: () => help(home) });
}
function confirmNew() {
  show(`<h2>Start over?</h2><p>This replaces ${esc(save.career.name)}'s career, best times and medals.</p><div class="row">${btn('yes', 'Start over')}${btn('no', 'Keep it', true)}</div>`, '', { yes: () => create(), no: home });
}
function help(back) {
  show(`<h2>How it works</h2><p>You coach. You never swim. Once the starter says go, the race plays out on its own from the swimmer you built and the plan you gave them.</p>
    <h3>Training</h3><p>One practice and one dinner a day. A body adapts to the pace it trains, so sprint sets will not win a 1500. Work only counts once they recover from it. Repeat the same thing daily and it stops working; ignore something and it fades, top speed first. Dig too deep and they get sick. You see signs, not numbers, until the season is over.</p>
    <h3>The race plan</h3><dl>
    <dt>Pacing</dt><dd>When to spend the energy. Too early and they die before the wall. Too late and they finish with speed unused. The right moment depends on the distance, on endurance and on how tired they are.</dd>
    <dt>Focus</dt><dd>One thing to think about. A raw stroke falls apart in a race. A solid one leaves room to work the walls. Racing lane 5 only helps if they can stay with lane 5.</dd>
    <dt>Last words</dt><dd>Read their mood. The same speech that lifts one swimmer rattles another.</dd></dl>
    <h3>Watching</h3><p>Change the playback speed or skip to the finish. The result is the same kind of race either way. The green line on the water is record pace. In longer events each length you see counts as two or three.</p>
    <dl><dt><kbd>1</kbd> <kbd>2</kbd> <kbd>4</kbd></dt><dd>Playback speed</dd><dt><kbd>C</kbd> <kbd>M</kbd> <kbd>P</kbd></dt><dd>Camera, sound, pause</dd></dl>
    <div class="row">${btn('ok', 'Got it')}</div>`, '', { ok: back });
}
function create(d) {
  d = d || { name: '', specialty: 'Freestyle', fiber: 'combo', skin: LOOKS.skin[1], cap: LOOKS.cap[1] };
  const keep = () => { d.name = $('nm').value; }, set = k => v => { keep(); d[k] = LOOKS[k] ? LOOKS[k][v] : v; create(d); };
  show(`<h2>Who are you coaching?</h2><label class="f" for="nm">Name</label><input type="text" id="nm" maxlength="16" autocomplete="off" value="${esc(d.name)}" placeholder="Rookie">
    <h3>Specialty</h3>${pick('specialty', S.STROKES.map(s => [s, s]), d.specialty)}
    <h3>Muscle fiber</h3>${pick('fiber', [['fast', 'Fast twitch', 'Gains speed quicker'], ['combo', 'Combo', 'Balanced gains'], ['slow', 'Slow twitch', 'Gains endurance quicker']], d.fiber)}
    <div class="two"><div><h3>Skin</h3>${swatch('skin', d.skin)}</div><div><h3>Cap</h3>${swatch('cap', d.cap)}</div></div>
    <div class="row">${btn('ok', 'Start training')}${btn('back', 'Back', true)}</div>`, '',
  { specialty: set('specialty'), fiber: set('fiber'), skin: set('skin'), cap: set('cap'), back: home,
    ok: () => { keep(); save.career = C.newCareer(d.name.trim() || 'Rookie', d.specialty, d.fiber, { skin: d.skin, cap: d.cap }); store(); welcome(); } });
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
const setTags = s => s.type === 'rest' ? '' : `<em>${C.effort(s)}</em>` + (C.target(s) ? `<em>For ${C.target(s)}</em>` : '');
const KIND = { speed: 'Speed', endurance: 'Endurance', technique: 'Technique', walls: 'Walls', dryland: 'Dryland', taper: 'Taper', rest: 'Recovery' };

function welcome() {
  const c = save.career;
  show(`<h2>Day one</h2><p>You have 14 days until the ${meetName(c)}. Each day, set ${esc(c.name)} a practice and a dinner. Now and then something comes up and you make the call.</p>
    <p>You will never see fitness as a number. No coach does. Read the signs: morning pulse (low is fresh), legs, mood and the stopwatch. A slow practice might mean they are losing fitness, or that they are buried under good work.</p>
    <p>On race day you set the plan, and then it is out of your hands.</p>
    <p><strong>${c.rival}</strong> is the swimmer to beat. They will be in lane 5 at every meet, all career.</p><div class="row">${btn('ok', 'Get to work')}</div>`, '', { ok: hub });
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
    <p class="when"><b>${c.days} day${c.days === 1 ? '' : 's'}</b> to the ${meetName(c)}.</p>
    <div class="days">${Array.from({ length: 15 }, (_, i) => `<i class="${i === 14 ? 'meet' : i < 14 - c.days ? 'past' : ''}"></i>`).join('')}</div>
    ${signs(c)}<h3>Today's practice</h3><div class="cards">${sets.map(s => card('set:' + s.id, s.name, s.note, setTags(s), KIND[s.type])).join('')}</div>
    <div class="row">${btn('dual', 'Dual meet')}${btn('me', 'Swimmer', true)}${btn('home', 'Menu', true)}</div>`, 'wide hub',
  { set: id => { C.practice(c, id); store(); hub(); }, me: profile, home,
    dual: () => events('Dual meet', 'Racing replaces practice today. It earns XP and sharpens them for that distance, but it takes something out of them. It is also the safest place to test a race plan.', [], e => {
      plan(e, 'Dual meet', c, () => { const o = C.raceOptions(c, e); C.dualMeet(c, e); store(); careerRace(e, 'dual', o, hub); }, hub); }, hub) });
}
function dinner() {
  const c = save.career, w = c.today.watch;
  const read = !w ? '' : `<div class="watch"><span>${w.kind}</span><b>${S.formatTime(w.time)}</b><span>${w.diff === null ? 'First one on the watch' : Math.abs(w.diff) < .02 ? 'Same as last time' : Math.abs(w.diff).toFixed(2) + (w.diff < 0 ? ' faster' : ' slower') + ' than last time'}</span></div>`;
  show(`<h2>${c.today.name}</h2>${read || '<p>In the books.</p>'}<h3>What's for dinner?</h3><div class="cards one">${C.MEALS.map(m => card('eat:' + m.id, m.name, m.note + (C.bored(c, m.id) ? '. Third night running, so it does half as much' : ''))).join('')}</div>`, '', { eat: id => { C.dinner(c, id); store(); hub(); } });
}
function story() {
  const c = save.career, s = C.STORY.find(x => x.id === c.story), fill = t => t.replace(/\{rival\}/g, c.rival).replace(/\{name\}/g, () => esc(c.name));
  const foot = o => Array.isArray(o[1]) ? '<em>Could go either way</em>' : tags(o[1]);
  show(`<h2>${fill(s.title)}</h2><p>${fill(s.text)}</p><div class="cards one">${card('pick:a', fill(s.a[0]), '', foot(s.a))}${card('pick:b', fill(s.b[0]), '', foot(s.b))}</div>`, '',
  { pick: side => { const r = C.choose(c, side); store(); show(`<h2>${fill(s.title)}</h2><p>${fill(r.text)}</p>${r.effect.xp ? `<p class="tags">${tags(r.effect)}</p>` : ''}<div class="row">${btn('ok', 'Next day')}</div>`, '', { ok: hub }); } });
}
function perks(offer) {
  const c = save.career; tone(880, .5, .12, 'triangle');
  show(`<h2>Level up</h2><p>${esc(c.name)} is level ${c.level - c.points + 1}. Choose a perk. It lasts their whole career.</p><div class="cards one">${offer.map(p => card('perk:' + p, C.PERKS[p].name, C.PERKS[p].note)).join('')}</div>`, '',
  { perk: p => { C.takePerk(c, p); store(); hub(); } });
}
function profile() {
  const c = save.career, [w, l] = c.h2h, best = S.EVENTS.filter(e => c.best[e.id]);
  show(`<div class="top"><h2>${esc(c.name)}</h2>${badge(c)}</div><p>Season ${c.season}. ${c.specialty}, ${{ fast: 'fast twitch', combo: 'combo fiber', slow: 'slow twitch' }[c.fiber]}. ${C.xpNeeded(c.level) - c.xp} XP to level ${c.level + 1}.</p>
    <p>Medals: ${medalText(c.medals)}. ${w + l ? `Against ${c.rival}: ${w} won, ${l} lost.` : `Rival: ${c.rival}.`}</p>
    <h3>Perks</h3>${c.perks.length ? `<dl>${c.perks.map(p => `<dt>${C.PERKS[p].name}</dt><dd>${C.PERKS[p].note}</dd>`).join('')}</dl>` : '<p>None yet. Practice and race to level up.</p>'}
    ${best.length ? `<h3>Best times</h3><table>${best.map(e => `<tr><td>${evName(e)}</td><td></td><td>${S.formatTime(c.best[e.id])}</td></tr>`).join('')}</table>` : ''}
    ${logTable(c)}<div class="row">${btn('back', 'Back')}${btn('help', 'How it works', true)}</div>`, '', { back: hub, help: () => help(profile) });
}
function events(title, text, used, go, back) {
  const c = save.career;
  show(`<h2>${title}</h2><p>${text}</p>${S.STROKES.map(s => `<h3>${s}${c && c.specialty === s ? ' (specialty)' : ''}</h3>${`<div class="opts">${S.EVENTS.filter(e => e.stroke === s).map(e => `<button data-a="ev:${e.id}" ${used.includes(e.id) ? 'disabled style="opacity:.4"' : ''}>${e.dist} m${c && c.best[e.id] ? `<small>Best ${S.formatTime(c.best[e.id])}</small>` : ''}</button>`).join('')}</div>`}`).join('')}
    <div class="row">${btn('back', 'Back', true)}</div>`, 'wide', { ev: id => go(S.EVENTS.find(e => e.id === id)), back });
}
/* The last thing a coach gets to do. c is the career, or null in a quick race. */
function plan(ev, where, c, go, back) {
  const p = c ? c.plan : save.quick.plan, set = k => v => { p[k] = v; store(); plan(ev, where, c, go, back); }, opts = o => Object.entries(o).map(([k, x]) => [k, x.name, x.note]);
  show(`<h2>${evName(ev)}</h2><p>${where}. Set the plan. Once they are on the block, it is out of your hands.</p>${c ? signs(c) : ''}
    <h3>Pacing</h3>${pick('pace', opts(S.PACES), p.pace)}<h3>Focus</h3>${pick('focus', opts(S.FOCUS), p.focus)}<h3>Last words</h3>${pick('talk', opts(S.TALKS), p.talk)}
    <div class="row">${btn('go', 'Send them out')}${btn('back', 'Back', true)}</div>`, 'wide plan', { pace: set('pace'), focus: set('focus'), talk: set('talk'), go, back });
}
/* What a coach would say walking back from the scoreboard. */
function debrief(race) {
  const p = race.plan, ev = race.ev, out = [], left = Math.round(race.energy * 100), short = race.emptyAt === null ? 0 : Math.round((race.total - race.emptyAt) * ev.mult);
  if (short > ev.dist * .04) out.push(`Ran out of energy with ${short} m to go. ` + (p.pace === 'easy' ? 'Even an easy opening was too much. They need rest or endurance.' : race.rushed ? 'Nerves sent them out too hard.' : 'Move later next time, or bring them in fresher.'));
  else if (left > 12) out.push(p.pace === 'all' ? `Finished with ${left}% left even going all out. Only more speed will help here.` : `Finished with ${left}% left in the tank. They could have moved sooner.`);
  else out.push('Spent it all right at the wall. The pacing was spot on.');
  const good = race.perfects / race.strokes;
  if (p.focus === 'rival') out.push(race.lifted ? 'They got a lift from racing lane 5.' : 'Lane 5 was never close enough late on to race, so that focus was wasted.');
  else if (good < .5) out.push(p.focus === 'stroke' ? 'The stroke still wandered. That is a job for technique work.' : 'The stroke was ragged. Technique work, or a stroke focus, would steady it.');
  else out.push('The stroke held together well.');
  out.push(race.talk > 0 ? 'Your last words landed.' : race.talk < 0 ? 'Your last words did not land. Check the mood first.' : 'Your last words made no difference.');
  return out;
}
function careerRace(ev, level, stats, next, onDone) {
  const c = save.career, o = Object.assign({ event: ev, level, name: c.name, look: c.look, title: evName(ev) }, stats);
  o.done = race => { const gain = C.afterRace(c, race, level); if (onDone) onDone(race); store(); results(race, o, gain.pb, next, gain); };
  startRace(o);
}
/* The coach's notebook: only what could be written down on the day. */
function logTable(c) {
  const days = c.log.slice(1); if (!days.length) return '';
  return `<h3>Training log</h3><table class="log">${days.map(d => `<tr><td>${d.day}</td><td>${d.set || 'Sick day'}</td><td>${watchText(d.watch)}</td></tr>`).join('')}</table>`;
}
/* After the season, open the hood. */
function review() {
  const c = save.career, L = c.log, names = { speed: 'Speed', endurance: 'Endurance', technique: 'Technique', walls: 'Walls' };
  const peak = L.reduce((a, b) => (b.form > a.form ? b : a)), end = L[L.length - 1], left = C.STATS.reduce((a, k) => a + c.pending[k], 0), most = C.STATS.reduce((a, k) => a + Math.max(0, c.stats[k] - c.from[k]), 0);
  const zone = { sprint: '50 and 100', mid: '200 and 400', dist: '800 and 1500' }, z = C.ZONES.slice().sort((a, b) => c.pace[b] - c.pace[a]);
  const head = end.form >= peak.form - 2 ? 'They peaked on the right day.' : `They peaked on day ${peak.day}, not meet day.`;
  const why = end.form >= peak.form - 2 ? '' : end.fat > 22 ? 'They were still carrying fatigue when the meet started. Back off sooner.' : 'They rested too long and fitness slipped away.';
  show(`<h2>${head}</h2><p>${why} This is what was going on underneath all season. Form is fitness with the tiredness taken off, and it is what they race with.</p>
    <div class="legend"><span><i style="background:#0a78c2"></i>Fitness</span><span><i style="background:#7a3fb0"></i>Form</span><span><i style="background:#d8352a"></i>Fatigue</span></div>
    <div id="chart" tabindex="0" role="img" aria-label="Fitness, form and fatigue by day"><svg></svg><div id="tipbox" hidden></div></div>
    <div class="two"><div><h3>What you built</h3><table class="log">${C.STATS.map(k => `<tr><td>${names[k]}</td><td></td><td>${c.from[k].toFixed(1)} to ${c.stats[k].toFixed(1)}</td></tr>`).join('')}</table></div>
    <div><h3>What it was for</h3><p>The training suited the ${zone[z[0]]} best and the ${zone[z[2]]} least.</p>${left > .35 ? `<p>${Math.round(left / (left + most) * 100)}% of the work you did had not sunk in by the meet.</p>` : '<p>Nearly all the work you did had sunk in by the meet.</p>'}</div></div>
    <details><summary>Numbers by day</summary><table class="log"><tr><td>Day</td><td>Practice</td><td>Fitness</td><td>Form</td><td>Fatigue</td></tr>${L.map(d => `<tr><td>${d.day}</td><td>${d.set || (d.day ? 'Sick day' : 'Start')}</td><td>${d.fit.toFixed(0)}</td><td>${d.form.toFixed(0)}</td><td>${d.fat.toFixed(0)}</td></tr>`).join('')}</table></details>
    <div class="row">${btn('back', 'Back')}</div>`, 'wide', { back: summary });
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
  const note = c.fuel ? 'Last night was pasta, so the tank is bigger.' : '';
  if (left <= 0) return summary();
  show(`<h2>${meet}</h2><p>Enter up to three events. Each one takes a little out of them, so put the best first. A gold moves you both up to the next level. ${note}</p>${signs(c)}
    ${c.champs.length ? `<h3>So far</h3>${champRows(c)}` : ''}<div class="row">${btn('pick', c.champs.length ? 'Next event' : 'Choose your event')}${c.champs.length ? btn('end', 'Finish the season', true) : ''}${btn('home', 'Menu', true)}</div>`, '',
  { pick: () => events(meet, `${left} event${left === 1 ? '' : 's'} left.`, c.champs.map(x => x.id), e => plan(e, meet, c, () => {
      const entry = { id: e.id, place: null, time: null }; c.champs.push(entry); const o = C.raceOptions(c, e); c.fatigue = Math.min(100, c.fatigue + 12); store();
      careerRace(e, S.TIERS[c.tier], o, hub, race => { const me = race.results().find(x => x.you); entry.place = me.place; entry.time = race.dq ? null : me.time; if (me.place && me.place <= 3) c.medals[me.place - 1]++; });
    }, champs), champs), end: summary, home });
}
const champRows = c => `<table>${c.champs.map(x => `<tr${x.place === 1 ? ' class="you"' : ''}><td>${evName(S.EVENTS.find(e => e.id === x.id))}</td><td>${x.place ? ord(x.place) : 'No result'}</td><td>${x.time ? S.formatTime(x.time) : ''}</td></tr>`).join('')}</table>`;
function summary() {
  const c = save.career, won = c.champs.some(x => x.place === 1), last = c.tier === S.TIERS.length - 1;
  const msg = won && last ? 'Champion at The Games. There is nothing higher. Come back and defend it.' : won ? `Gold. Next season is the ${S.LEVELS[S.TIERS[c.tier + 1]].name}.` : 'No gold this time. The fitness carries over, so next season starts ahead of this one.';
  show(`<h2>Season ${c.season} is over</h2><p>${msg}</p>${champRows(c)}<p style="margin-top:14px">Career medals: ${medalText(c.medals)}.</p><div class="row">${btn('next', 'Next season')}${btn('review', 'See the curves', true)}</div>`, '', { review, next: () => { C.nextSeason(c, won); store(); hub(); } });
}
function results(race, o, pb, next, gain) {
  const rows = race.results(), me = rows.find(r => r.you), ev = race.ev;
  const sp = race.splits.map((t, i) => ({ d: (i + 1) * 50 * ev.mult, t: (t - (race.splits[i - 1] || 0)) * ev.mult })), slow = Math.max(...sp.map(s => s.t));
  show(`<h2>${evName(ev)}</h2><div class="big">${ord(me.place)}</div><p>${S.formatTime(me.time)}${pb ? ', a personal best.' : '.'}</p>
    ${gain ? `<p class="tags">${tags(gain)}${gain.levels ? '<em class="lvl">Level up</em>' : ''}<em class="${gain.beat ? 'good' : 'bad'}">${gain.beat ? 'Beat' : 'Lost to'} ${o.nemesis}</em></p>` : ''}
    <div class="two"><table>${rows.map(r => `<tr class="${r.you ? 'you' : r.nemesis ? 'riv' : ''}"><td>${r.place || ''}</td><td>${esc(r.you ? o.name : r.name)}</td><td>${S.formatTime(r.time)}</td></tr>`).join('')}</table>
    <div><h3 style="margin-top:0">Debrief</h3>${debrief(race).map(t => `<p style="margin-bottom:8px">${t}</p>`).join('')}<p style="margin-bottom:0">Plan: ${S.PACES[race.plan.pace].name}, ${S.FOCUS[race.plan.focus].name.toLowerCase()}, ${S.TALKS[race.plan.talk].name.toLowerCase()}. Reaction ${race.reaction.toFixed(2)}.</p>${sp.length > 1 ? '<h3>Splits</h3>' + sp.map(s => `<div class="stat" style="grid-template-columns:58px 1fr 64px"><span>${s.d} m</span><div class="bar"><i style="width:${s.t / slow * 100}%"></i></div><b>${S.formatTime(s.t)}</b></div>`).join('') : ''}</div></div>
    <div class="row">${btn('next', 'Continue')}${o.again ? btn('again', 'Race again', true) : ''}</div>`, 'wide', { next, again: o.again });
}
function quick() {
  clearPool(); const q = save.quick, c = save.career, set = k => v => { q[k] = v; store(); quick(); };
  show(`<h2>Quick race</h2><p>A fresh swimmer rated 6 in every skill. Good for trying out race plans. Your career is not affected.</p><h3>Event</h3>${pick('event', S.EVENTS.map(e => [e.id, e.dist + ' ' + SHORT[e.stroke]]), q.event)}
    <h3>Field</h3>${pick('level', Object.entries(FIELD), q.level)}<div class="row">${btn('go', 'Set the plan')}${btn('back', 'Back', true)}</div>`, 'wide tight', { event: set('event'), level: set('level'), back: home, go: () => plan(S.EVENTS.find(e => e.id === q.event), FIELD[q.level], null, runQuick, quick) });
  function runQuick() {
    const ev = S.EVENTS.find(e => e.id === q.event);
    const o = { event: ev, level: q.level, stats: { speed: 6, endurance: 6, technique: 6, walls: 6 }, specialty: null, fatigue: 0, plan: Object.assign({}, q.plan), name: c ? c.name : 'Lane 4', look: c ? c.look : { skin: LOOKS.skin[1], cap: LOOKS.cap[1] }, title: evName(ev), again: runQuick };
    o.done = r => results(r, o, false, quick); startRace(o);
  }
}

/* ---------- Input ---------- */
function pause() {
  if (!G) return; paused = !paused; if (!paused) { ui.innerHTML = ''; return; }
  show(`<h2>Paused</h2><p>Skipping swims the rest of the race straight to the result.</p><div class="row">${btn('go', 'Resume')}${btn('quit', 'Skip to finish', true)}</div>`, '', { go: pause, quit: skipRace });
}
function camera() { const v = ['tv', 'chase', 'top']; world.view = save.view = v[(v.indexOf(world.view) + 1) % 3]; store(); }
function sound() { save.sound = !save.sound; store(); if (master) master.gain.value = save.sound ? .5 : 0; $('bsound').textContent = save.sound ? 'Sound on' : 'Sound off'; }
$('bsound').textContent = save.sound ? 'Sound on' : 'Sound off';
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return; const k = e.key.toLowerCase();
  if (!G) return;
  if (k === 'p' || k === 'escape') { if (!e.repeat) pause(); return; }
  if (paused) return;
  const act = { ' ': skipIntro, enter: skipIntro, 1: () => setSpeed(1), 2: () => setSpeed(2), 4: () => setSpeed(4), c: camera, m: sound }[k];
  if (act) { e.preventDefault(); if (!e.repeat) act(); }
});
const tap = (id, f) => $(id).addEventListener('pointerdown', e => { e.preventDefault(); f(); });
document.querySelectorAll('[data-speed]').forEach(b => { b.onclick = () => setSpeed(+b.dataset.speed); }); setSpeed(save.speed); $('bskip').onclick = skipRace; $('gl').addEventListener('pointerdown', skipIntro);
tap('bcam', camera); tap('bsound', sound); tap('bpause', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden && G && !paused) pause(); });
addEventListener('resize', () => world.resize());

/* ---------- Loop ---------- */
let last = performance.now();
function tick(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (!paused) { if (G) { const n = G.mode === 'race' ? save.speed : 1; for (let i = 0; i < n && G; i++) updateRace(dt); } else { world.wakes.forEach(w => { w.w *= .95; }); world.aim({ mode: 'orbit' }, dt); } world.render(dt); }
  requestAnimationFrame(tick);
}
/* Hook for automated tests: drives the same code paths as a person. */
window.__game = { get race() { return G && G.race; }, get mode() { return G && G.mode; }, skipIntro, skipRace, setSpeed, world, step: dt => { if (G) updateRace(dt); world.render(dt); }, hold: v => { paused = v; } };
home(); requestAnimationFrame(tick);
}
