/* Menus, input, sound and the loop that joins sim.js to scene.js. */
{
const $ = id => document.getElementById(id), S = Sim, C = Career, T = Team, ui = $('ui');
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const ord = n => n + (['th', 'st', 'nd', 'rd'][n] || 'th');
const evName = e => e.relay ? e.name : e.dist + ' ' + (e.stroke === 'Individual Medley' ? 'IM' : e.stroke);
const SHORT = { Freestyle: 'Free', Butterfly: 'Fly', Backstroke: 'Back', Breaststroke: 'Breast', 'Individual Medley': 'IM' };
const FIELD = { dual: 'Dual meet', conference: 'Conference', nationals: 'Nationals', worlds: 'Worlds', games: 'The Games' };
const KEY = 'poolside-prodigy';   // the game's first name; kept so saved careers still load
const LOOKS = { skin: ['#5b3622', '#8d5a3b', '#c98d62', '#e3b087', '#f0c8a4'], cap: ['#e5262b', '#ffce1f', '#0c2340', '#ffffff', '#12a5b8', '#22313c'] };
const CAPS = ['#ffffff', '#1758c9', '#f47b20', '#1f9d55', '#ef5f8f', '#22313c', '#7fd3e6'];
let world;
try { world = new World($('gl')); } catch (e) {
  ui.innerHTML = '<section><h2>This game needs WebGL</h2><p>Your browser could not start 3D graphics. Turn on hardware acceleration or try another browser.</p></section>'; throw e;
}
let save = { team: null, career: null, sound: true, view: 'tv', seen: false, speed: 1, quick: { event: 'free100', level: 'conference' } };
try { save = Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { /* play without saving */ }
if (save.career && !save.team) { save.team = T.fromCareer(save.career, 'Lakeside'); save.solo = save.career; save.career = null; }   // solo careers become teams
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
  const race = o.legs ? new S.Relay(o) : new S.Race(o);
  G = { o, race, mode: 'intro', t: 0, wait: 0, cyc: 0, crouch: 0, turnTotal: 1, line: talkLine(race), lineFor: 99, split: '', hurt: 0, legs: 0, leg: 0, pace: new S.Rival(race.ev, race.ev.par, 0, ''), boardAt: 0 };
  world.swimmers.forEach((sw, i) => {
    const you = sw.lane === 4, r = race.rivals.find(r => r.lane === sw.lane); sw.air = true; sw.up = 1; sw.cyc = Math.random();
    sw.rival = r;
    sw.leg3d = 0; sw.recolor(you ? mine(o, 0) : { skin: LOOKS.skin[(i * 7 + race.rivals[0].name.length) % 5], cap: CAPS[i % 7], suit: [0x0c2340, 0x8c1d2f, 0x1b1b1f][i % 3] });
  });
  $('hud').hidden = false; $('evname').textContent = evName(race.ev); $('clock').textContent = '0.00';
  $('judge').className = ''; say(o.title); hud(); board(true);
}
const mine = (o, leg) => { const l = o.looks ? o.looks[leg] : o.look; return { skin: l.skin, cap: l.cap, suit: 0x062b3f }; };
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
  if (e.type === 'dive' && !r.legIndex) judge('Reaction ' + r.reaction.toFixed(2), r.reaction < .7 ? 1 : .85);
  if (e.type === 'entry') { wash(.7, .5, 3000); world.shake = 1; }
  if (e.type === 'breakout') { wash(.4, .3, 2400); world.splash(r.lap % 2 ? 50 - r.x : r.x, -1.25, 40, 2.4); }
  if (e.type === 'wall') judge((e.q === 1 ? 'Great ' : e.q > .8 ? 'Good ' : e.q > .5 ? 'Loose ' : 'Bad ') + (e.finish ? 'touch' : 'turn'), e.q);
  if (e.type === 'move') comment(e.gear === 3 ? 'There is the move' : 'Building now');
  if (e.type === 'exchange') { G.leg = e.leg; const me = world.swimmers[3]; me.recolor(mine(G.o, e.leg)); me.air = true; me.up = 1; G.cyc = 0; G.hurt = 0;
    judge('Exchange ' + r.reaction.toFixed(2), r.reaction < .2 ? 1 : .85); comment(G.o.names[e.leg] + ' is in', 3); }
  if (e.type === 'lift') comment('They have seen lane 5');
  if (e.type === 'empty') comment('The tank is empty. Hang on', 4);
  if (e.type === 'turn' || e.type === 'finish') { const n = r.splits.length; G.split = S.formatTime((r.splits[n - 1] - (r.splits[n - 2] || 0)) * r.ev.mult); }
  if (e.type === 'turn') { G.turnTotal = Math.max(.01, r.dwell); wash(.5, .35, 1800); if (r.lap === r.ev.lengths - 1) { say('Last length'); G.callOff = 1.4; tone(1200, .5, .15, 'triangle'); } }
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
  let turnK = 0; if (turning) turnK = 1 - .5 * S.clamp(r.dwell / G.turnTotal, 0, 1); else if (r.state === 'swim' && !r.legLast && r.remaining < 1.1) turnK = .5 * (1 - r.remaining / 1.1);
  const before = r.state === 'set' || r.state === 'block';
  world.placeSwimmer(me, { d: r.legD, lengths: r.legLengths, stroke: turning ? r.strokeAt(r.lap - 1) : r.stroke, cyc: G.cyc, crouch: G.crouch, turnK, after: turning, under: r.state === 'under',
    state: before ? 'set' : r.state === 'done' ? 'done' : 'go', cheer: true }, dt);
  // Rivals
  const time = G.mode === 'race' || G.mode === 'finish' ? r.t : 0;
  for (const sw of world.swimmers) if (sw.rival) {
    const v = sw.rival, d = v.distance(time), lap = Math.min(r.ev.lengths - 1, Math.floor(d / 50)), x = d - lap * 50, st = r.strokeAt(lap);
    const per = r.legLengths, leg = Math.floor(lap / per), inLeg = lap % per; if (leg !== sw.leg3d) { sw.leg3d = leg; sw.air = true; sw.up = 1; }
    const alt = st === 'Freestyle' || st === 'Backstroke'; sw.cyc += dt / (alt ? 1.12 + v.offset * .16 : st === 'Butterfly' ? .86 + v.offset * .1 : .98 + v.offset * .1);
    const rem = 50 - x, last = inLeg === per - 1; let k = 0, after = false;
    if (!last && rem < 1.0) k = .5 * (1 - rem); else if (inLeg && x < .7) { k = .5 + .5 * x / .7; after = true; }
    const done = time >= v.time;
    world.placeSwimmer(sw, { d: d - leg * per * 50, lengths: per, stroke: after ? r.strokeAt(lap - 1) : st, cyc: sw.cyc, crouch: G.crouch, turnK: k, after, under: x < v.under, state: d <= 0 ? 'set' : done ? 'done' : 'go', cheer: sw.lane === leader }, dt);
  }
  world.line(G.mode === 'race' && r.finish === null, G.pace.distance(time));
  const dir = r.lap % 2 ? -1 : 1, x = dir > 0 ? r.x : 50 - r.x, tv = { x, dir, under: r.state === 'under' && r.x > S.AIR + .3 };
  if (G.mode === 'intro') { tv.mode = 'intro'; tv.k = S.clamp(G.t / 3, 0, 1); tv.cut = G.t <= dt * 1.5; }
  else if (before && !r.legIndex) tv.mode = 'set'; else if (r.state === 'done') tv.mode = 'finish';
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
  text('lapinfo', Math.min(r.ev.dist, Math.floor(r.d * r.ev.mult)) + ' of ' + r.ev.dist + ' m' + (r.ev.stroke === 'Individual Medley' || r.ev.relay ? ', ' + r.stroke.toLowerCase() : ''));
  const who = G.o.names ? G.o.names[r.legIndex] + ', ' + r.stroke.toLowerCase() : null;
  text('hint', G.lineFor > 0 ? G.line : r.finish !== null ? 'Done' : who ? who : { all: 'Holding nothing back', easy: r.gear === 1 ? 'Relaxed, as planned' : 'Building home', steady: 'Holding the pace', late: r.gear === 3 ? 'Everything they have' : 'Waiting for the last fifth', half: r.gear === 3 ? 'Everything they have' : 'Waiting for halfway' }[r.plan.pace]);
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
  clearPool(); const c = save.team;
  show(`<h1>Swimming<br>RPG</h1><p class="lead">You are the coach. Four swimmers, one of you. Build a team, set the plan, then watch what your work was worth.</p>
    <div class="row">${c ? btn('go', 'Continue season') : ''}${btn('new', 'New career', !!c)}${btn('quick', 'Quick race', true)}${btn('help', 'How it works', true)}</div>`, 'bare',
  { go: hub, new: () => (c ? confirmNew() : create()), quick, help: () => help(home) });
}
function confirmNew() {
  show(`<h2>Start over?</h2><p>This replaces ${esc(save.team.name)}, its swimmers, records and medals.</p><div class="row">${btn('yes', 'Start over')}${btn('no', 'Keep it', true)}</div>`, '', { yes: () => create(), no: home });
}
function help(back) {
  show(`<h2>How it works</h2><p>You coach. You never swim. Once the starter says go, the race plays out on its own from the swimmer you built and the plan you gave them.</p>
    <h3>Your attention</h3><p>There are four of them and one of you. The swimmer you watch gets more out of practice, earns more XP and is the only one you get a stopwatch time for. The assistant runs the rest, and suggests practices from each swimmer's goal, but only sees what anyone on deck sees.</p>
    <h3>The championship</h3><p>Six individual entries and one relay. Nobody swims more than two individual events, and you cannot enter the same event twice. Places score 9, 7, 6, 5, 4, 3, 2, 1, and relays count double. Top the table and the whole team moves up a level.</p>
    <h3>Four years</h3><p>Everyone graduates after their fourth season. Then you sign a recruit: some are ready now, some have more to grow.</p>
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
  d = d || { team: '', name: '', specialty: 'Freestyle', fiber: 'combo', skin: LOOKS.skin[1], cap: LOOKS.cap[1] };
  const keep = () => { d.name = $('nm').value; d.team = $('tm').value; }, set = k => v => { keep(); d[k] = LOOKS[k] ? LOOKS[k][v] : v; create(d); };
  show(`<h2>Your team</h2><label class="f" for="tm">Team name</label><input type="text" id="tm" maxlength="16" autocomplete="off" value="${esc(d.team)}" placeholder="Lakeside">
    <h3>Your first recruit</h3><p>Three teammates are already here. This one is yours from day one.</p><label class="f" for="nm">Name</label><input type="text" id="nm" maxlength="16" autocomplete="off" value="${esc(d.name)}" placeholder="Rookie">
    <h3>Specialty</h3>${pick('specialty', S.STROKES.map(s => [s, s]), d.specialty)}
    <h3>Muscle fiber</h3>${pick('fiber', [['fast', 'Fast twitch', 'Gains speed quicker'], ['combo', 'Combo', 'Balanced gains'], ['slow', 'Slow twitch', 'Gains endurance quicker']], d.fiber)}
    <div class="two"><div><h3>Skin</h3>${swatch('skin', d.skin)}</div><div><h3>Team cap</h3>${swatch('cap', d.cap)}</div></div>
    <div class="row">${btn('ok', 'Start training')}${btn('back', 'Back', true)}</div>`, '',
  { specialty: set('specialty'), fiber: set('fiber'), skin: set('skin'), cap: set('cap'), back: home,
    ok: () => { keep(); save.team = T.newTeam(d.team.trim() || 'Lakeside', T.swimmer({ name: d.name.trim() || 'Rookie', specialty: d.specialty, fiber: d.fiber, look: { skin: d.skin, cap: d.cap } })); store(); welcome(); } });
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

const YEAR = y => `Year ${y} of ${T.YEARS}`, FIBER = { fast: 'Fast twitch', combo: 'Combo fiber', slow: 'Slow twitch' }, first = c => esc(c.name.split(' ')[0]);
const AIMS = [['sprint', '50 and 100'], ['mid', '200 and 400'], ['dist', '800 and 1500']];
function welcome() {
  const t = save.team;
  show(`<h2>Day one</h2><p>${esc(t.name)} has four swimmers and one coach. You have 14 days until the ${meetName(t)}.</p>
    <p>Each day, set four practices and one team dinner. Then choose who you watch. They get more from the work, and yours is the only stopwatch on deck.</p>
    <p>You will never see fitness as a number. No coach does. Read the signs: morning pulse (low is fresh), legs, mood and the clock.</p>
    <p><strong>${T.rivalName(t)}</strong> is the program to beat. Their best swimmer is in lane 5 every time. Outscore them and you move up.</p><div class="row">${btn('ok', 'Get to work')}</div>`, '', { ok: hub });
}
/* The team always resumes where it stopped: perk, story, dinner, championship, recruiting or a new day. */
function hub() {
  clearPool(); const t = save.team, up = t.roster.findIndex(c => C.perkOffer(c)); store();
  if (up >= 0) return perks(t.roster[up]);
  if (t.phase === 'recruit') return recruit();
  if (t.phase === 'dinner') return dinner();
  if (t.stories.length) return story();
  if (t.days <= 0) return champs();
  const sets = t.offer.concat('rest').map(C.setById);
  show(`<div class="top"><h2>${esc(t.name)}</h2><p class="when"><b>${t.days} day${t.days === 1 ? '' : 's'}</b> to the ${meetName(t)}</p></div>
    <div class="days">${Array.from({ length: 15 }, (_, i) => `<i class="${i === 14 ? 'meet' : i < 14 - t.days ? 'past' : ''}"></i>`).join('')}</div>
    <h3>On the board</h3><ul class="board">${sets.slice(0, 3).map(s => `<li><b>${s.name}</b> <span>${s.note}</span> <span class="tags"><em>${KIND[s.type]}</em>${setTags(s)}</span></li>`).join('')}</ul>
    <h3>Lanes</h3>${t.roster.map((c, i) => `<div class="lane${t.eyes === i ? ' eyes' : ''}"><div class="who"><button class="nm" data-a="me:${i}">${esc(c.name)}</button><span>${c.specialty}, year ${c.year}</span></div>
      <button class="eye" data-a="eyes:${i}" aria-pressed="${t.eyes === i}">${t.eyes === i ? 'Watching' : 'Watch'}</button>${signs(c)}
      <div class="opts">${c.bed ? '<p>Sick in bed today.</p>' : sets.map(s => `<button data-a="set:${i}:${s.id}" aria-pressed="${t.assign[i] === s.id}">${s.type === 'rest' ? 'Rest' : s.name}</button>`).join('')}</div></div>`).join('')}
    <div class="row">${btn('go', 'Run practice')}${btn('dual', 'Dual meet', true)}${btn('team', 'Team', true)}${btn('home', 'Menu', true)}</div>`, 'wide hub',
  { set: (i, b) => { t.assign[i] = b.dataset.a.split(':')[2]; store(); hub(); }, eyes: i => { t.eyes = +i; store(); hub(); }, me: i => profile(+i), team: teamPage, home,
    go: () => { T.practice(t); store(); hub(); }, dual });
}
function dual() {
  const t = save.team;
  who('Dual meet', 'You travel with one swimmer, who races instead of practicing. Everyone else trains with the assistant on the practices you set. It is the safest place to test a race plan.', t.roster.map(c => c.bed ? 'Sick today' : ''), i => events('Dual meet', `Which event for ${first(t.roster[i])}? Racing earns XP and sharpens them for that distance, but takes something out of them.`, [], t.roster[i], e =>
    plan(e, 'Dual meet', t.roster[i], () => { const o = T.raceOptions(t, i, e); T.dualMeet(t, i, e); store(); teamRace(e, 'dual', o, null, i); }, hub), dual), hub);
}
/* blocked[i] is why swimmer i cannot be chosen, or ''. */
function who(title, text, blocked, go, back) {
  const t = save.team;
  show(`<h2>${title}</h2><p>${text}</p><div class="cards">${t.roster.map((c, i) => `<button class="card" data-a="who:${i}" ${blocked[i] ? 'disabled style="opacity:.45"' : ''}><strong>${esc(c.name)}</strong><span class="kind">${c.specialty}</span><span class="nt">Pulse ${c.signs.pulse}. Legs ${c.signs.legs.toLowerCase()}. Mood ${c.signs.mood.toLowerCase()}.${blocked[i] ? ' ' + blocked[i] + '.' : ''}</span></button>`).join('')}</div><div class="row">${btn('back', 'Back', true)}</div>`, 'wide', { who: i => go(+i), back });
}
function dinner() {
  const t = save.team;
  const line = c => { const w = c.today.watch; return `<tr><td>${esc(c.name)}</td><td>${c.today.name}</td><td>${w ? S.formatTime(w.time) : ''}</td></tr>`; };
  const c = t.roster.find(x => x.today.watch), w = c && c.today.watch;
  const read = !w ? '' : `<div class="watch"><span>${first(c)}, ${w.kind.toLowerCase()}</span><b>${S.formatTime(w.time)}</b><span>${w.diff === null ? 'First one on the watch' : Math.abs(w.diff) < .02 ? 'Same as last time' : Math.abs(w.diff).toFixed(2) + (w.diff < 0 ? ' faster' : ' slower') + ' than last time'}</span></div>`;
  show(`<h2>Practice is done</h2>${read}<table class="log">${t.roster.map(line).join('')}</table><h3>Team dinner</h3><div class="cards one">${C.MEALS.map(m => card('eat:' + m.id, m.name, m.note + (C.bored(t.roster[0], m.id) ? '. Third night running, so it does half as much' : ''))).join('')}</div>`, '', { eat: id => { T.dinner(t, id); store(); hub(); } });
}
function story() {
  const t = save.team, { i, id } = t.stories[0], c = t.roster[i], s = C.STORY.find(x => x.id === id), fill = x => x.replace(/\{rival\}/g, c.rival).replace(/\{name\}/g, () => esc(c.name));
  const foot = o => Array.isArray(o[1]) ? '<em>Could go either way</em>' : tags(o[1]);
  show(`<h2>${fill(s.title)}</h2><p>${fill(s.text)}</p>${signs(c)}<div class="cards one">${card('pick:a', fill(s.a[0]), '', foot(s.a))}${card('pick:b', fill(s.b[0]), '', foot(s.b))}</div>`, '',
  { pick: side => { const r = T.choose(t, side); store(); show(`<h2>${fill(s.title)}</h2><p>${fill(r.text)}</p>${r.effect.xp ? `<p class="tags">${tags(r.effect)}</p>` : ''}<div class="row">${btn('ok', 'Next')}</div>`, '', { ok: hub }); } });
}
function perks(c) {
  const offer = C.perkOffer(c); tone(880, .5, .12, 'triangle');
  show(`<h2>Level up</h2><p>${esc(c.name)} is level ${c.level - c.points + 1}. Choose a perk. It lasts until they graduate.</p><div class="cards one">${offer.map(p => card('perk:' + p, C.PERKS[p].name, C.PERKS[p].note)).join('')}</div>`, '',
  { perk: p => { C.takePerk(c, p); store(); hub(); } });
}
function profile(i) {
  const t = save.team, c = t.roster[i], best = S.EVENTS.filter(e => c.best[e.id]);
  show(`<div class="top"><h2>${esc(c.name)}</h2>${badge(c)}</div><p>${YEAR(c.year)}. ${c.specialty}. ${FIBER[c.fiber]}. ${C.xpNeeded(c.level) - c.xp} XP to level ${c.level + 1}. Medals: ${medalText(c.medals)}.</p>${signs(c)}
    <h3>Goal</h3><p>The assistant picks practices for this distance.</p>${pick('aim', AIMS, c.aim)}
    <h3>Perks</h3>${c.perks.length ? `<dl>${c.perks.map(p => `<dt>${C.PERKS[p].name}</dt><dd>${C.PERKS[p].note}</dd>`).join('')}</dl>` : '<p>None yet. Practice and race to level up.</p>'}
    ${best.length ? `<h3>Best times</h3><table>${best.map(e => `<tr><td>${evName(e)}</td><td></td><td>${S.formatTime(c.best[e.id])}</td></tr>`).join('')}</table>` : ''}
    ${logTable(c)}<div class="row">${btn('back', 'Back')}</div>`, '', { back: hub, aim: v => { c.aim = v; store(); profile(i); } });
}
function teamPage() {
  const t = save.team, recs = S.EVENTS.concat(S.RELAYS).filter(e => t.records[e.id]);
  show(`<h2>${esc(t.name)}</h2><p>Season ${t.season}. Team titles: ${t.titles}. Medals: ${medalText(t.medals)}.</p>
    <table class="log">${t.roster.map(c => `<tr><td>${esc(c.name)}</td><td>${c.specialty}</td><td>Year ${c.year}, level ${c.level}</td></tr>`).join('')}</table>
    ${recs.length ? `<h3>Team records</h3><table class="log">${recs.map(e => `<tr><td>${evName(e)}</td><td>${esc(t.records[e.id].name)}</td><td>${S.formatTime(t.records[e.id].time)}</td></tr>`).join('')}</table>` : ''}
    ${t.alumni.length ? `<h3>Alumni</h3><table class="log">${t.alumni.slice().reverse().map(a => `<tr><td>${esc(a.name)}</td><td>Class of season ${a.season}</td><td>${medalText(a.medals).replace('none yet', 'no medals')}</td></tr>`).join('')}</table>` : ''}
    <div class="row">${btn('back', 'Back')}${btn('help', 'How it works', true)}</div>`, 'wide', { back: hub, help: () => help(teamPage) });
}
/* c is whose best times to show, or null. */
function events(title, text, used, c, go, back) {
  show(`<h2>${title}</h2><p>${text}</p>${S.STROKES.map(s => `<h3>${s}${c && c.specialty === s ? ' (specialty)' : ''}</h3>${`<div class="opts">${S.EVENTS.filter(e => e.stroke === s).map(e => `<button data-a="ev:${e.id}" ${used.includes(e.id) ? 'disabled style="opacity:.4"' : ''}>${e.dist} m${c && c.best[e.id] ? `<small>Best ${S.formatTime(c.best[e.id])}</small>` : ''}</button>`).join('')}</div>`}`).join('')}
    <div class="row">${btn('back', 'Back', true)}</div>`, 'wide', { ev: id => go(S.EVENTS.find(e => e.id === id)), back });
}
/* The last thing a coach gets to do. c is the swimmer, an array for a relay, or null in a quick race. */
function plan(ev, where, c, go, back) {
  const p = c ? save.team.plan : save.quick.plan, set = k => v => { p[k] = v; store(); plan(ev, where, c, go, back); }, opts = o => Object.entries(o).map(([k, x]) => [k, x.name, x.note]);
  const read = Array.isArray(c) ? `<table class="log">${c.map(x => `<tr><td>${esc(x.name)}</td><td>${x.signs.mood}</td><td>Legs ${x.signs.legs.toLowerCase()}</td></tr>`).join('')}</table><p>One plan for all four legs, and each of them hears the same words.</p>` : c ? signs(c) : '';
  show(`<h2>${evName(ev)}</h2><p>${where}. ${c && !Array.isArray(c) ? `Set the plan for ${esc(c.name)}` : 'Set the plan'}. Once they are on the block, it is out of your hands.</p>${read}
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
/* One line per leg: the split, and the thing that mattered most. */
function legNote(l) {
  const short = l.emptyAt === null ? 0 : Math.round(l.total - l.emptyAt);
  return short > 4 ? `Empty with ${short} m to go` : l.talk < 0 ? 'Rattled by the speech' : l.energy > .15 ? 'Had more to give' : l.lifted ? 'Lifted by lane 5' : l.perfects / l.strokes < .5 ? 'Ragged stroke' : 'Clean leg';
}
/* swim is the championship entry, or null. i is the swimmer, or null for a relay. */
function teamRace(ev, level, o, swim, i) {
  const t = save.team, c = i === null ? null : t.roster[i];
  Object.assign(o, { level, name: c ? c.name : t.name, title: ev.relay ? ev.name.replace(' Relay', '') : evName(ev) }, c ? { look: c.look } : {});
  o.done = race => { const gain = T.afterRace(t, race, level, swim, i); store(); results(race, o, gain.pb, hub, gain); };
  startRace(o);
}
/* The coach's notebook: only what could be written down on the day. */
function logTable(c) {
  const days = c.log.slice(1); if (!days.length) return '';
  return `<h3>Training log</h3><table class="log">${days.map(d => `<tr><td>${d.day}</td><td>${d.set || 'Sick day'}</td><td>${watchText(d.watch)}</td></tr>`).join('')}</table>`;
}
/* After the season, open the hood. */
function review(i) {
  i = +i || 0; const t = save.team, c = t.roster[i], L = c.log, names = { speed: 'Speed', endurance: 'Endurance', technique: 'Technique', walls: 'Walls' };
  const peak = L.reduce((a, b) => (b.form > a.form ? b : a)), end = L[L.length - 1], left = C.STATS.reduce((a, k) => a + c.pending[k], 0), most = C.STATS.reduce((a, k) => a + Math.max(0, c.stats[k] - c.from[k]), 0);
  const zone = { sprint: '50 and 100', mid: '200 and 400', dist: '800 and 1500' }, z = C.ZONES.slice().sort((a, b) => c.pace[b] - c.pace[a]);
  const on = end.form >= peak.form - 2, head = on ? 'peaked on the right day.' : `peaked on day ${peak.day}, not meet day.`;
  const why = on ? '' : end.fat > 22 ? 'They were still carrying fatigue when the meet started. Back off sooner.' : 'They rested too long and fitness slipped away.';
  show(`<h2>The real curves</h2>${pick('see', t.roster.map((x, k) => [String(k), esc(x.name)]), String(i))}<p style="margin-top:14px"><strong>${esc(c.name)} ${head}</strong> ${why} Form is fitness with the tiredness taken off, and it is what they race with.</p>
    <div class="legend"><span><i style="background:#0a78c2"></i>Fitness</span><span><i style="background:#7a3fb0"></i>Form</span><span><i style="background:#d8352a"></i>Fatigue</span></div>
    <div id="chart" tabindex="0" role="img" aria-label="Fitness, form and fatigue by day"><svg></svg><div id="tipbox" hidden></div></div>
    <div class="two"><div><h3>What you built</h3><table class="log">${C.STATS.map(k => `<tr><td>${names[k]}</td><td></td><td>${c.from[k].toFixed(1)} to ${c.stats[k].toFixed(1)}</td></tr>`).join('')}</table></div>
    <div><h3>What it was for</h3><p>The training suited the ${zone[z[0]]} best and the ${zone[z[2]]} least.</p>${left > .35 ? `<p>${Math.round(left / (left + most) * 100)}% of the work had not sunk in by the meet.</p>` : '<p>Nearly all the work had sunk in by the meet.</p>'}</div></div>
    <details><summary>Numbers by day</summary><table class="log"><tr><td>Day</td><td>Practice</td><td>Fitness</td><td>Form</td><td>Fatigue</td></tr>${L.map(d => `<tr><td>${d.day}</td><td>${d.set || (d.day ? 'Sick day' : 'Start')}</td><td>${d.fit.toFixed(0)}</td><td>${d.form.toFixed(0)}</td><td>${d.fat.toFixed(0)}</td></tr>`).join('')}</table></details>
    <div class="row">${btn('back', 'Back')}</div>`, 'wide', { back: summary, see: review });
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
const scores = t => `<table class="log">${T.table(t).map((x, i) => `<tr class="${x.you ? 'you' : x.riv ? 'riv' : ''}"><td>${i + 1}</td><td>${esc(x.name)}</td><td>${x.pts}</td></tr>`).join('')}</table>`;
const evById = id => S.EVENTS.concat(S.RELAYS).find(e => e.id === id);
const swimRows = t => `<table class="log">${t.swims.map(x => `<tr${x.place === 1 ? ' class="you"' : ''}><td>${x.place ? ord(x.place) : 'No result'}</td><td>${x.relay ? '' : esc(t.roster[x.who].name) + ', '}${evName(evById(x.id))}</td><td>${x.time ? S.formatTime(x.time) : ''}</td></tr>`).join('')}</table>`;
function champs() {
  clearPool(); const t = save.team, meet = meetName(t), left = T.left(t); store();
  if (T.meetOver(t)) return summary();
  const todo = [left ? `${left} individual entr${left === 1 ? 'y' : 'ies'}` : '', T.relayDone(t) ? '' : 'one relay'].filter(Boolean).join(' and ');
  show(`<h2>${meet}</h2><p>Still to swim: ${todo}. Score more than every other team and you move up. Every race takes something out of the swimmer, and a relay takes something out of all four.${t.roster[0].fuel ? ' Last night was pasta, so the tanks are bigger.' : ''}</p>
    <div class="two"><div><h3>Team scores</h3>${scores(t)}</div><div><h3>Your swims</h3>${t.swims.length ? swimRows(t) : '<p>None yet.</p>'}</div></div>
    <div class="row">${left ? btn('one', 'Enter a swimmer') : ''}${T.relayDone(t) ? '' : btn('relay', 'Swim the relay', !!left)}${btn('home', 'Menu', true)}</div>`, 'wide', { one, relay: () => relay(), home });
  function one() {
    who('Enter a swimmer', 'Two individual events each, at most.', t.roster.map((c, i) => (T.swimsOf(t, i) >= T.PER_SWIMMER ? 'Has swum twice' : '')), i =>
      events(first(t.roster[i]), 'Choose an event. Each can be entered once.', t.swims.map(x => x.id), t.roster[i], e => plan(e, meet, t.roster[i], () => {
        const o = T.raceOptions(t, i, e), swim = T.enter(t, e, i); store(); teamRace(e, S.TIERS[t.tier], o, swim, i);
      }, champs), one), champs);
  }
}
/* Tap two swimmers to swap their legs. */
function relay(d) {
  const t = save.team; d = d || { id: 'relaymedley', order: medley(t), held: null }; const ev = evById(d.id), redo = x => relay(Object.assign(d, x));
  show(`<h2>Relay</h2><p>Four legs of 100, one swimmer each. Points count double. Tap two swimmers to swap their legs.</p>${pick('ev', S.RELAYS.map(e => [e.id, e.name]), d.id)}
    <h3>Order</h3><div class="cards one">${d.order.map((i, leg) => { const c = t.roster[i], e = evById(ev.legs[leg]); return `<button class="card" data-a="leg:${leg}" aria-pressed="${d.held === leg}"><strong>${leg + 1}. ${esc(c.name)}</strong><span class="kind">${e.stroke}</span><span class="nt">${c.specialty === e.stroke ? 'Specialty. ' : ''}Legs ${c.signs.legs.toLowerCase()}.${c.best[e.id] ? ' Best ' + S.formatTime(c.best[e.id]) + '.' : ''}</span></button>`; }).join('')}</div>
    <div class="row">${btn('go', 'Set the plan')}${btn('back', 'Back', true)}</div>`, '', { ev: id => redo({ id }), back: champs,
    leg: v => { const leg = +v; if (d.held === null) return redo({ held: leg }); [d.order[leg], d.order[d.held]] = [d.order[d.held], d.order[leg]]; redo({ held: null }); },
    go: () => plan(ev, meetName(t), d.order.map(i => t.roster[i]), () => {
      const team = d.order.map(i => t.roster[i]), o = T.relayOptions(t, d.order, ev), swim = T.enter(t, ev, null); store();
      o.names = team.map(c => c.name); o.looks = team.map(c => c.look); teamRace(ev, S.TIERS[t.tier], o, swim, null);
    }, () => relay(d)) });
}
/* Start from the obvious order: specialists on their stroke, the rest filling in. */
function medley(t) {
  const legs = evById('relaymedley').legs.map(id => evById(id).stroke), free = [0, 1, 2, 3], order = legs.map(s => { const k = free.findIndex(i => t.roster[i].specialty === s); return k < 0 ? null : free.splice(k, 1)[0]; });
  return order.map(i => (i === null ? free.shift() : i));
}
function summary() {
  const t = save.team, won = T.wonTitle(t), last = t.tier === S.TIERS.length - 1, going = t.roster.filter(c => c.year >= T.YEARS), top = T.table(t)[0];
  const msg = won && last ? 'Team champions at The Games. There is nothing higher. Come back and defend it.' : won ? `Team champions. Next season is the ${S.LEVELS[S.TIERS[t.tier + 1]].name}.` : `${esc(top.name)} took the title. The swimmers who stay keep what they have built.`;
  show(`<h2>Season ${t.season} is over</h2><p>${msg}</p><div class="two"><div><h3>Final scores</h3>${scores(t)}</div><div><h3>Your swims</h3>${swimRows(t)}</div></div>
    ${going.length ? `<h3>Graduating</h3>${going.map(c => `<p>${esc(c.name)}, level ${c.level}. Career medals: ${medalText(c.medals).replace('none yet', 'none')}.</p>`).join('')}` : ''}
    <div class="row">${btn('next', 'Off-season')}${btn('review', 'See the curves', true)}</div>`, 'wide', { review: () => review(0), next: () => { T.endSeason(t); store(); hub(); } });
}
const SCOUT = [['Ready now', 'Already fast. The scouts do not see much more to come.'], ['Solid', 'Does everything well. Should keep improving.'], ['High ceiling', 'Raw and well behind the others. Learns faster than anyone they saw.']];
function recruit() {
  const t = save.team;
  show(`<h2>Recruiting</h2><p>${t.last.left.length ? `${t.last.left.map(esc).join(' and ')} graduated. ` : ''}One place is open${t.last.up ? `, and the ${meetName(t)} will be faster than anything you have faced` : ''}. Whoever you sign is yours for ${T.YEARS} seasons.</p>
    <p>Staying: ${t.roster.map(c => `${esc(c.name)} (${c.specialty.toLowerCase()}, year ${c.year})`).join(', ')}.</p>
    <div class="cards one">${t.recruits.map((c, k) => card('sign:' + k, esc(c.name), SCOUT[c.scout.kind][1], `<em>${SCOUT[c.scout.kind][0]}</em><em>${FIBER[c.fiber]}</em><em>${evName(evById(c.scout.event))}: ${S.formatTime(c.scout.time)}</em>`, c.specialty)).join('')}</div>`, '',
  { sign: k => { const c = T.sign(t, k); store(); show(`<h2>Welcome, ${first(c)}</h2><p>${esc(c.name)} signs with ${esc(t.name)}. Season ${t.season} starts now, with 14 days to the ${meetName(t)}.</p><div class="row">${btn('ok', 'Day one')}</div>`, '', { ok: hub }); } });
}
function results(race, o, pb, next, gain) {
  const rows = race.results(), me = rows.find(r => r.you), ev = race.ev, relay = !!ev.relay;
  const sp = race.splits.map((t, i) => ({ d: (i + 1) * 50 * ev.mult, t: (t - (race.splits[i - 1] || 0)) * ev.mult })), slow = Math.max(...sp.map(s => s.t));
  show(`<h2>${evName(ev)}</h2><div class="big">${ord(me.place)}</div><p>${S.formatTime(me.time)}${pb ? ', a personal best.' : '.'}</p>
    ${gain ? `<p class="tags">${tags(gain)}${gain.levels ? '<em class="lvl">Level up</em>' : ''}<em class="${gain.beat ? 'good' : 'bad'}">${gain.beat ? 'Beat' : 'Lost to'} ${o.nemesis}${relay || !save.team || o.nemesis === undefined ? '' : ' of ' + T.rivalName(save.team)}</em></p>` : ''}
    <div class="two"><table>${rows.map(r => `<tr class="${r.you ? 'you' : r.nemesis ? 'riv' : ''}"><td>${r.place || ''}</td><td>${esc(r.you ? o.name : r.name)}</td><td>${S.formatTime(r.time)}</td></tr>`).join('')}</table>
    <div>${relay ? `<h3 style="margin-top:0">Legs</h3><table class="log">${race.legs.map((l, i) => `<tr><td>${esc(o.names[i])}</td><td>${legNote(l)}</td><td>${S.formatTime(l.finish)}</td></tr>`).join('')}</table>` : ''}<h3 style="${relay ? '' : 'margin-top:0'}">${relay ? 'The plan' : 'Debrief'}</h3>${(relay ? [] : debrief(race)).map(t => `<p style="margin-bottom:8px">${t}</p>`).join('')}<p style="margin-bottom:0">${relay ? '' : 'Plan: '}${S.PACES[race.plan.pace].name}, ${S.FOCUS[race.plan.focus].name.toLowerCase()}, ${S.TALKS[race.plan.talk].name.toLowerCase()}. ${relay ? '' : `Reaction ${race.reaction.toFixed(2)}.`}</p>${sp.length > 1 && !relay ? '<h3>Splits</h3>' + sp.map(s => `<div class="stat" style="grid-template-columns:58px 1fr 64px"><span>${s.d} m</span><div class="bar"><i style="width:${s.t / slow * 100}%"></i></div><b>${S.formatTime(s.t)}</b></div>`).join('') : ''}</div></div>
    <div class="row">${btn('next', 'Continue')}${o.again ? btn('again', 'Race again', true) : ''}</div>`, 'wide', { next, again: o.again });
}
function quick() {
  clearPool(); const q = save.quick, c = save.team && save.team.roster[0], set = k => v => { q[k] = v; store(); quick(); };
  show(`<h2>Quick race</h2><p>A fresh swimmer rated 6 in every skill. Good for trying out race plans. Your team is not affected.</p><h3>Event</h3>${pick('event', S.EVENTS.map(e => [e.id, e.dist + ' ' + SHORT[e.stroke]]), q.event)}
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
