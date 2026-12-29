/* Menus, input, sound and the loop that joins sim.js to scene.js. */
{
const $ = id => document.getElementById(id), S = Sim, C = Career, T = Team, ui = $('ui');
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const ord = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const evName = e => e.relay ? e.name : e.dist + ' ' + (e.stroke === 'Individual Medley' ? 'IM' : e.stroke);
const SHORT = { Freestyle: 'Free', Butterfly: 'Fly', Backstroke: 'Back', Breaststroke: 'Breast', 'Individual Medley': 'IM' };
const KEY = 'poolside-prodigy';   // the game's first name; kept so saved careers still load
const LOOKS = { skin: ['#5b3622', '#8d5a3b', '#c98d62', '#e3b087', '#f0c8a4'], cap: ['#e5262b', '#ffce1f', '#0c2340', '#ffffff', '#12a5b8', '#22313c'] };
const CAPS = ['#ffffff', '#1758c9', '#f47b20', '#1f9d55', '#ef5f8f', '#22313c', '#7fd3e6'];
let world;
try { world = new World($('gl')); } catch (e) {
  ui.innerHTML = '<section><h2>This game needs WebGL</h2><p>Your browser could not start 3D graphics. Turn on hardware acceleration or try another browser.</p></section>'; throw e;
}
let save = { team: null, career: null, sound: true, view: 'tv', seen: false, speed: 1, quick: { event: 'free100', level: 'conference' } };
try { save = Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { /* play without saving */ }
/* Earlier versions had one swimmer, then four. Either becomes part of a full team, starting a new season. */
if (save.career && !save.team) { save.team = T.upgrade(save.career); save.career = null; }
if (save.team && save.team.v !== 2) save.team = T.upgrade(save.team);
if (!S.evById(save.quick.event)) save.quick.event = 'free100'; if (!S.LEVELS[save.quick.level]) save.quick.level = 'conference';
if (!save.quick.plan) save.quick.plan = Object.assign({}, S.DEFAULT_PLAN);
/* The team name is South Loop University unless the player picked something else. */
if (save.team && (save.team.name === 'Lakeside' || /^south loop( uni.*)?$/i.test(save.team.name))) T.rename(save.team, T.HOME);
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
  stage = next3d = null;
  audio(); ui.innerHTML = ''; paused = false;
  const race = o.legs ? new S.Relay(o) : new S.Race(o);
  G = { o, race, mode: 'intro', t: 0, wait: 0, cyc: 0, crouch: 0, turnTotal: 1, line: talkLine(race), lineFor: 99, split: '', hurt: 0, touched: [], place: 9, pace: new S.Rival(race.ev, race.ev.par, 0, ''), boardAt: 0 };
  world.clear(); G.legs3d = race.ev.relay ? 4 : 1;
  world.swimmers.forEach((sw, i) => {
    const you = sw.lane === 4, r = race.rivals.find(r => r.lane === sw.lane); sw.rival = r; if (!you && !r) return;
    for (let k = 0; k < G.legs3d; k++) {
      const a = world.actor(sw.lane, k); a.cyc = Math.random();
      a.recolor(Object.assign({ build: Math.random() }, you ? mine(o, k) : r.mate ? { skin: LOOKS.skin[(i * 3 + k * 2) % 5], cap: save.team.cap, suit: 0x062b3f } : { skin: LOOKS.skin[(i * 7 + race.ev.dist + k * 3) % 5], cap: CAPS[i % 7], suit: [0x0c2340, 0x8c1d2f, 0x1b1b1f][i % 3] }));
    }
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
  if (e.type === 'entry') { wash(.7, .5, 3000); world.shake = .6; }
  if (e.type === 'breakout') { wash(.4, .3, 2400); world.splash(r.lap % 2 ? S.LEN - r.x : r.x, -1.25, 40, 2.4); }
  if (e.type === 'wall') judge((e.q === 1 ? 'Great ' : e.q > .8 ? 'Good ' : e.q > .5 ? 'Loose ' : 'Bad ') + (e.finish ? 'touch' : 'turn'), e.q);
  if (e.type === 'move') comment(e.gear === 3 ? 'There is the move' : 'Building now');
  if (e.type === 'exchange') { G.touched[e.leg - 1] = r.offset; world.splash(.35, -1.25, 30, 2.4); G.cyc = 0; G.hurt = 0;
    judge('Exchange ' + r.reaction.toFixed(2), r.reaction < .2 ? 1 : .85); comment(G.o.names[e.leg] + ' is in', 3); }
  if (e.type === 'lift') comment('They have seen lane 5');
  if (e.type === 'empty') comment('The tank is empty. Hang on', 4);
  if (e.type === 'turn' || e.type === 'finish' || e.type === 'exchange') { const n = r.splits.length; if (n % 2 === 0) G.split = S.formatTime((r.splits[n - 1] - (r.splits[n - 3] || 0)) * r.ev.mult); }
  if (e.type === 'turn') { G.turnTotal = Math.max(.01, r.dwell); wash(.5, .35, 1800); if (r.lap === r.ev.lengths - 1) { say('Last length'); G.callOff = 1.4; tone(1200, .5, .15, 'triangle'); } }
  if (e.type === 'finish') {
    const place = r.standings().findIndex(x => x.you) + 1; say(ord(place) + '  ' + S.formatTime(r.clock)); G.callOff = 0;
    G.mode = 'finish'; G.t = 0; G.place = place; world.splash(r.lap % 2 ? .5 : S.LEN - .5, -1.25, 70, 3); wash(1.6, .4, 2600); world.hype.value = place <= 3 ? 1 : .5; tone(1000, .35, .2, 'square');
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
  const time = G.mode === 'race' || G.mode === 'finish' ? r.t : 0, before = r.state === 'set' || r.state === 'block', relay = !!r.ev.relay;
  swim3d(4, r.legIndex || 0, k => r.t - (G.touched[k] ?? r.finish), r.state === 'swim' && r.legLast ? r.remaining / Math.max(1, r.v) + .2 : Infinity, r.legLast, {
    d: r.legD, lengths: r.legLengths, stroke: r.stroke, prev: r.lap ? r.strokeAt(r.lap - 1) : null, cyc: G.cyc, crouch: G.crouch, me: true, hold: r.state === 'turn' ? 1 - S.clamp(r.dwell / G.turnTotal, 0, 1) : null,
    under: r.state === 'under', underTo: r.stroke === 'Breaststroke' ? 13 : S.clamp(r.x + 2.5, 8, 14), leave: r.state === 'block' ? r.dwell : Infinity, state: before ? 'set' : r.state === 'done' ? 'done' : 'go',
    cheer: G.place <= 3, tired: r.state === 'done' ? .9 : Math.max(Body.ease(.45, .03, r.energy), .9 * (1 - r.energy) * Body.ease(.55, 1.05, r.legD / (r.legLengths * S.LEN))) }, dt);
  for (const sw of world.swimmers) if (sw.rival) {
    const v = sw.rival, d = v.distance(time), lap = Math.min(r.ev.lengths - 1, Math.floor(d / S.LEN)), x = d - lap * S.LEN, st = r.strokeAt(lap), per = r.legLengths, leg = Math.floor(lap / per), inLeg = lap % per, done = time >= v.time;
    // They have no fuel gauge, so how badly they fade is a habit of theirs, worse over distance.
    const u = (inLeg + x / S.LEN) / per, tired = done ? .8 : Body.ease(.55, 1.02, u) * (.25 + .75 * v.offset) * (per > 2 ? 1 : .6), a = world.actor(sw.lane, leg), alt = st === 'Freestyle' || st === 'Backstroke';
    a.cyc += dt / ((alt ? 1.12 + v.offset * .16 : st === 'Butterfly' ? .86 + v.offset * .1 : .98 + v.offset * .1) * (1 + .15 * tired));
    swim3d(sw.lane, leg, k => time - v.marks[(k + 1) * per], v.marks[(leg + 1) * per] - time, inLeg === per - 1, {
      d: d - leg * per * S.LEN, lengths: per, stroke: st, prev: inLeg ? r.strokeAt(lap - 1) : null, cyc: a.cyc, crouch: G.crouch, me: false, hold: null, under: x < v.under, underTo: v.under, leave: time > 0 ? v.reaction - time : Infinity,
      state: d <= 0 ? 'set' : done ? 'done' : 'go', cheer: sw.lane === leader, tired }, dt);
  }
  world.line(G.mode === 'race' && r.finish === null, G.pace.distance(time));
  const dir = r.lap % 2 ? -1 : 1, x = dir > 0 ? r.x : S.LEN - r.x, tv = { x, dir, under: r.state === 'under' && r.x > S.AIR + .3 };
  if (G.mode === 'intro') { tv.mode = 'intro'; tv.k = S.clamp(G.t / 3, 0, 1); tv.cut = G.t <= dt * 1.5; }
  else if (before && !r.legIndex) tv.mode = relay ? 'exchange' : 'set'; else if (r.state === 'done') tv.mode = 'finish';
  else if (relay && ((r.legLast && r.legIndex < 3 && r.remaining < 6) || (r.legIndex && (before || r.state === 'air')))) tv.mode = 'exchange';
  world.aim(tv, dt);
  if (crowd) { const l = r.lastLap && r.state === 'swim' ? .11 : G.mode === 'finish' ? .13 : G.mode === 'race' ? .06 : .02; crowd.gain.value += (l - crowd.gain.value) * Math.min(1, dt * 2); }
  if (G.mode === 'race') world.hype.value += ((r.lastLap ? .9 : .35) - world.hype.value) * dt;
  G.lineFor -= dt; hud(); board(false);
  if (G.mode === 'finish' && G.t > 4) endRace();
}
/* Everyone in one lane: whoever is swimming, and in a relay the ones before and after them.
   gone(k): seconds since leg k touched. next: seconds until the following leg may leave. */
function swim3d(lane, leg, gone, next, home, s, dt) {
  const n = G.legs3d; s.since = gone(leg); s.more = leg < n - 1; s.relay = leg > 0; world.placeSwimmer(world.actor(lane, leg), s, dt);
  for (let k = 0; k < n; k++) {
    if (k < leg) world.placeSwimmer(world.actor(lane, k), { d: s.lengths * S.LEN, lengths: s.lengths, state: 'done', since: gone(k), more: true, cheer: false, tired: Math.max(0, 1 - gone(k) / 25) }, dt);
    else if (k === leg + 1 && next < 1.25) world.placeSwimmer(world.actor(lane, k), { d: 0, lengths: s.lengths, state: 'set', relay: true, leave: next, stroke: 'Freestyle' }, dt);
    else if (k > leg) world.placeWaiting(world.actor(lane, k), k, k === leg + 1 && home, home);
  }
}
let leader = 0;
function board(force) {
  if (!force && (G.boardAt -= 1) > 0) return; G.boardAt = 8;
  const r = G.race, rows = r.standings(), top = rows[0], v = r.base; leader = top.lane;
  const list = rows.map((x, i) => ({ you: x.you, mate: x.mate, riv: x.nemesis, name: x.you ? G.o.name : x.name,
    right: x.dq ? 'DQ' : x.done ? S.formatTime(x.time) : i === 0 ? (r.t > 1 ? 'Leader' : '') : r.t > 1 ? '+' + ((top.d - x.d) / v * r.ev.mult).toFixed(1) : '' }));
  $('board').innerHTML = list.map((x, i) => `<li class="${x.you ? 'you' : x.mate ? 'mate' : x.riv ? 'riv' : ''}"><b>${i + 1}</b><span>${esc(x.name)}</span><em>${x.right}</em></li>`).join('');
  world.drawBoard(evName(r.ev).toUpperCase() + '   ' + S.formatTime(r.clock), list);
}
const text = (id, t) => { const e = $(id); if (e.textContent !== t) e.textContent = t; };
function hud() {
  const r = G.race, live = G.mode === 'race' || G.mode === 'finish', going = live && r.d > 0;
  $('hud').dataset.mode = G.mode; text('clock', S.formatTime(live ? r.clock : 0));
  text('lapinfo', Math.min(r.ev.dist, Math.floor(r.d * r.ev.mult)) + ' of ' + r.ev.dist + ' yd' + (r.ev.stroke === 'Individual Medley' || r.ev.relay ? ', ' + r.stroke.toLowerCase() : ''));
  const who = G.o.names ? G.o.names[r.legIndex] + ', ' + r.stroke.toLowerCase() : null;
  text('hint', G.lineFor > 0 ? G.line : r.finish !== null ? 'Done' : who ? who : { all: 'Holding nothing back', easy: r.gear === 1 ? 'Relaxed, as planned' : 'Building home', steady: 'Holding the pace', late: r.gear === 3 ? 'Everything they have' : 'Waiting for the last fifth', half: r.gear === 3 ? 'Everything they have' : 'Waiting for halfway' }[r.plan.pace]);
  text('effort', going ? S.GEARS[r.gear] : '-'); text('looks', going ? looks(r.energy) : '-');
  text('splitlab', 'Last ' + 50 * r.ev.mult); text('split', G.split || '-');
  const them = r.rivals.find(x => x.lane === 5), gap = them ? r.d - them.distance(r.t) : 0;
  text('gap', !going || !them || r.finish !== null ? '-' : Math.abs(gap) < .25 ? 'Level' : Math.abs(gap).toFixed(1) + ' yd ' + (gap > 0 ? 'back' : 'up'));
}
function endRace() { const g = G; G = null; $('hud').hidden = true; world.pace.visible = false; world.hype.value = .2; world.drawBoard('SWIMMING RPG', []); g.o.done(g.race); }
function clearPool() { if (!stage) world.clear(); }

/* ---------- Menus ---------- */
const actions = {};
/* Who is standing behind the menu: the team on the blocks, or one swimmer up close. A screen names them just before it is drawn. */
let stage = null, next3d = null;
const FREE = { d: 0, lengths: 1, state: 'set', stroke: 'Freestyle', crouch: 0, leave: Infinity, hold: null };
function onStage(mode, looks) { next3d = { mode, looks, key: mode + JSON.stringify(looks) }; }
function setStage() {
  const s = next3d; next3d = null; if ((s && s.key) === (stage && stage.key)) return; stage = s; world.clear(); if (!s) return;
  const lanes = s.mode === 'solo' ? [4] : s.looks.length === 4 ? [3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 7, 8];
  s.lanes = lanes.slice(0, s.looks.length); s.lanes.forEach((l, i) => { const x = s.looks[i]; world.actor(l, 0).recolor({ skin: x.skin, cap: x.cap, suit: 0x062b3f, build: x.build ?? (i * .37) % 1 }); });
}
function show(html, cls, acts) {
  // Picking an option redraws the same screen: stay where the player was.
  const id = (html.match(/<h2>(.*?)<\/h2>/) || [])[1], top = id && id === show.last ? ui.scrollTop : 0; show.last = id;
  for (const k in actions) delete actions[k]; Object.assign(actions, acts);
  const same = id && id === show.kept; show.kept = id; if (!G) setStage();
  ui.innerHTML = `<section class="${cls || ''}${same ? ' same' : ''}">${html}</section>`; ui.scrollTop = top;
}
ui.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; audio(); tone(660, .05, .08, 'triangle'); const [k, v, w] = b.dataset.a.split(':'); actions[k] && actions[k](v, w); });
const btn = (a, t, alt) => `<button class="btn${alt ? ' alt' : ''}" data-a="${a}">${t}</button>`;
const pick = (key, items, cur) => `<div class="opts">${items.map(i => `<button data-a="${key}:${i[0]}" aria-pressed="${i[0] === cur}">${i[1]}${i[2] ? `<small>${i[2]}</small>` : ''}</button>`).join('')}</div>`;
const swatch = (key, cur) => `<div class="sw">${LOOKS[key].map((c, i) => `<button data-a="${key}:${i}" aria-label="${key} option ${i + 1}" aria-pressed="${c === cur}" style="background:${c}"></button>`).join('')}</div>`;
const card = (a, name, note, foot, extra) => `<button class="card" data-a="${a}"><strong>${name}</strong>${extra ? `<span class="kind">${extra}</span>` : ''}<span class="nt">${note}</span>${foot ? `<span class="tags">${foot}</span>` : ''}</button>`;
const badge = c => `<div class="badge"><span>Level ${c.level} ${C.title(c)}</span><div class="bar"><i style="width:${c.xp / C.xpNeeded(c.level) * 100}%"></i></div><small>${Math.round(c.xp)} of ${C.xpNeeded(c.level)} to level ${c.level + 1}</small></div>`;
const medalText = m => ['gold', 'silver', 'bronze'].map((n, i) => m[i] ? m[i] + ' ' + n : '').filter(Boolean).join(', ') || 'none yet';
const signs = c => `<div class="signs"><div><span>Pulse</span><b>${c.signs.pulse}</b></div><div><span>Legs</span><b>${c.signs.legs}</b></div><div><span>Mood</span><b>${c.signs.mood}</b></div></div>`;
const xpTag = e => (e.xp ? `<em class="good">+${Math.round(e.xp)} XP</em>` : '');
const CLASS = ['', 'Freshman', 'Sophomore', 'Junior', 'Senior'], CLS = ['', 'Fr', 'So', 'Jr', 'Sr'], FIBER = { fast: 'Fast twitch', combo: 'Combo fiber', slow: 'Slow twitch' };
const GROUP = Object.fromEntries(T.GROUPS), first = c => esc(c.name.split(' ')[0]), STROKE = s => (s === 'Individual Medley' ? 'IM' : s);
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dates = (t, w) => { const a = T.monday(t.season, w), b = new Date(+a + 5 * 864e5), m = d => MONTH[d.getUTCMonth()]; return `${m(a)} ${a.getUTCDate()} to ${m(a) === m(b) ? '' : m(b) + ' '}${b.getUTCDate()}`; };
const evById = S.evById;
const QUALITY = { speed: 'speed', endurance: 'endurance', technique: 'technique', walls: 'starts and turns' }, LOAD = { swim: 'Other swimming', grind: 'Threshold, VO2', lift: 'Lifting', race: 'Racing', life: 'Life outside' };
const shape = c => { const s = C.shape(c, save.team.roster); return s.even ? 'All-rounder for this team' : `Next to teammates: ahead on ${QUALITY[s.best]}, behind on ${QUALITY[s.worst]}`; };
const short = e => e.dist + ' ' + SHORT[e.stroke].toLowerCase().replace('im', 'IM');
const wrongGroup = (t, c) => t.split && Math.abs(C.ZONES.indexOf(c.group) - C.ZONES.indexOf(C.AIM[c.fiber])) > 1;
const verdictTag = v => `<em class="${v.on ? 'good' : 'bad'}">${v.word}</em>`;
/* Why one swimmer is more worn down than the next. Recovery itself is the same for everyone. */
function tiredWhy(t, c) {
  const why = C.causes(c.load), live = t.roster.filter(x => T.active(t, x)), mean = live.reduce((a, x) => a + x.fatigue, 0) / Math.max(1, live.length), d = c.fatigue - mean;
  const than = d > 5 ? 'More tired than most of the team.' : d < -5 ? 'Fresher than most of the team.' : 'About as tired as the rest of the team.';
  return `<p>${than} Everyone clears about a third of their fatigue a week${c.perks.includes('healer') ? ', and Good sleeper clears a little more' : ''}. What differs is how much goes in${c.perks.includes('iron') ? '. Iron shoulders takes 15% off practice' : ''}.</p>${why.map(([k, v]) => `<div class="stat" style="grid-template-columns:116px 1fr 48px"><span>${LOAD[k]}</span><div class="bar"><i style="width:${v * 100}%"></i></div><b>${Math.round(v * 100)}%</b></div>`).join('')}`;
}

function home() {
  clearPool(); const c = save.team; world.banner(c ? c.name : 'SWIMMING RPG'); if (c && c.roster.length > 7) onStage('team', c.roster.slice(0, 8).map(x => x.look));
  show(`<h1>Swimming<br>RPG</h1><p class="lead">${c ? `${esc(c.name)}<br>Season ${c.season}, week ${c.week}` : 'You are the coach. Ten swimmers, one season, September to March.'}</p>
    <div class="row">${c ? btn('go', 'Continue season') : ''}${btn('new', 'New team', !!c)}${btn('quick', 'Quick race', true)}${btn('help', 'How it works', true)}</div>`, 'bare',
  { go: hub, new: () => (c ? confirmNew() : create()), quick, help: () => help(home) });
}
function confirmNew() {
  show(`<h2>Start over?</h2><p>This replaces ${esc(save.team.name)}, its swimmers, records and medals.</p><div class="row">${btn('yes', 'Start over')}${btn('no', 'Keep it', true)}</div>`, '', { yes: () => create(), no: home });
}
function help(back) {
  show(`<h2>How it works</h2><p>You coach. You never swim. Once the starter says go, the race plays out on its own from the swimmers you built and the plan you gave them.</p>
    <h3>The season</h3><p>Twenty-nine weeks, from Labor Day to late March. Six dual meets, a midseason invitational before Thanksgiving, conference in February, then nationals for anyone who makes a cut. Expect slow swims in the fall. Everyone is tired.</p>
    <h3>Training</h3><p>Each week, choose what the team works on, how much they swim and how much they lift. Keep everyone together, or split into sprint, middle distance and distance groups with their own weeks. Groups get work that suits them, but you can only stand on deck with one, and that group gets a little more from you and is the only one timed.</p>
    <p>Bodies adapt to the pace they train. Work counts only once they recover from it. The same week over and over stops working. About a third of fatigue clears each week, so a real taper takes two or three. Stay buried too long and people get sick.</p>
    <p>Threshold and VO2 max weeks hurt the most, whatever the group. They build the engine, but stack them and nobody has legs. Sprint weeks cost far less, which is why sprinters can lift heavy three days a week.</p>
    <p>Nobody recovers faster by nature. Some swimmers look worse because their group swam more, they lifted more, or they raced more. Tap a name to see where the fatigue came from.</p>
    <h3>Dual meets</h3><p>Fourteen events. Places score 9, 4, 3, 2, 1, and relays score 11 and 4. Three entries per event, three individual events per swimmer.</p>
    <h3>Championships</h3><p>Prelims, then an A final and a B final. The top 16 score, from 20 points down to 1, and relays count double. The assistant fills in a lineup and you can change it.</p>
    <h3>The race plan</h3><dl><dt>Pacing</dt><dd>When to spend the energy. The right moment depends on distance, endurance and how tired they are.</dd>
    <dt>Focus</dt><dd>One thing to think about. A raw stroke falls apart in a race. A solid one leaves room to work the walls.</dd>
    <dt>Last words</dt><dd>Read their mood. The same speech that lifts one swimmer rattles another.</dd></dl><p>Anyone you do not coach yourself swims a safe, ordinary plan.</p>
    <h3>Looking back</h3><p>When a season ends, Look back shows what to fix, what worked, every race and the real fitness curves. The last ten seasons are kept under Team.</p>
    <h3>Watching</h3><dl><dt><kbd>1</kbd> <kbd>2</kbd> <kbd>4</kbd></dt><dd>Playback speed</dd><dt><kbd>C</kbd> <kbd>M</kbd> <kbd>P</kbd></dt><dd>Camera, sound, pause</dd></dl><p>The green line on the water is the fastest anyone has ever swum. In races of 400 and up, each length you see counts as two or three.</p>
    <div class="row">${btn('ok', 'Got it')}</div>`, '', { ok: back });
}
function create(d) {
  d = d || { team: T.HOME, name: '', specialty: 'Freestyle', fiber: 'combo', skin: LOOKS.skin[1], cap: LOOKS.cap[1] };
  const keep = () => { d.name = $('nm').value; d.team = $('tm').value; }, set = k => v => { keep(); d[k] = LOOKS[k] ? LOOKS[k][v] : v; create(d); };
  onStage('solo', [{ skin: d.skin, cap: d.cap, build: .5 }]);
  show(`<h2>Your team</h2><label class="f" for="tm">Team name</label><input type="text" id="tm" maxlength="24" autocomplete="off" value="${esc(d.team)}" placeholder="${T.HOME}">
    <h3>Your first recruit</h3><p>Nine teammates are already here. This freshman is yours from day one.</p><label class="f" for="nm">Name</label><input type="text" id="nm" maxlength="16" autocomplete="off" value="${esc(d.name)}" placeholder="Rookie">
    <h3>Specialty</h3>${pick('specialty', S.STROKES.map(s => [s, s]), d.specialty)}
    <h3>Muscle fiber</h3>${pick('fiber', [['fast', 'Fast twitch', 'Sprint group'], ['combo', 'Combo', 'Middle distance'], ['slow', 'Slow twitch', 'Distance group']], d.fiber)}
    <div class="two"><div><h3>Skin</h3>${swatch('skin', d.skin)}</div><div><h3>Team cap</h3>${swatch('cap', d.cap)}</div></div>
    <div class="row">${btn('ok', 'Start the season')}${btn('back', 'Back', true)}</div>`, '',
  { specialty: set('specialty'), fiber: set('fiber'), skin: set('skin'), cap: set('cap'), back: home,
    ok: () => { keep(); save.team = T.newTeam(T.cleanName(d.team), C.newSwimmer({ name: d.name.trim() || 'Rookie', specialty: d.specialty, fiber: d.fiber, lift: .5, talent: 1.1, look: { skin: d.skin, cap: d.cap } })); store(); world.banner(save.team.name); welcome(); } });
}
function welcome() {
  const t = save.team;
  show(`<h2>Labor Day</h2><p>${esc(t.name)} has ten swimmers and 25 weeks until conference. Build a base in September, race through the fall, rest a little for the Midseason Invitational, train hard over winter break, then taper for the meet that counts.</p>
    <p>You will never see fitness as a number. No coach does. Read the pulse, the legs, the mood and the clock.</p>
    <p><strong>${T.rivalName(t)}</strong> has won conference for as long as anyone remembers. You race them on senior day, two weeks before the championship taper ends.</p><div class="row">${btn('ok', 'Get to work')}</div>`, '', { ok: hub });
}

/* ---------- The week ---------- */
function hub() {
  clearPool(); const t = save.team; store();
  if (t.phase === 'recruit') return recruit();
  if (t.phase === 'over') return summary();
  if (t.phase === 'meet') return t.meet.started ? meet() : lineup();
  if (t.stories.length) return story();
  const next = T.nextMeet(t), away = next ? next.week - t.week : 0, note = T.NOTES[t.week], live = t.roster.filter(c => T.active(t, c)), perks = t.roster.filter(c => C.perkOffer(c)).length;
  const keys = t.split ? T.GROUPS.map(g => g[0]).filter(g => live.some(c => c.group === g)) : ['all'];
  const strip = Array.from({ length: T.WEEKS }, (_, i) => { const m = T.meetAt(t, i + 1); return `<i class="${m ? m.kind : ''}${i + 1 < t.week ? ' past' : i + 1 === t.week ? ' now' : ''}"></i>`; }).join('');
  onStage('team', live.slice(0, 8).map(x => x.look));
  show(`<div class="links"><button data-a="cal">Calendar</button><button data-a="team">Team</button><button data-a="home">Menu</button></div>
    <div class="mast"><div><h2>${esc(t.name)}</h2><p>Week ${t.week}, ${dates(t, t.week)}. ${T.phase(t.week)}.</p></div>${next ? `<div class="count">${away ? `<b>${away}</b><span>week${away === 1 ? '' : 's'}<br>${esc(next.name)}</span>` : `<span><strong>Meet week</strong><br>${esc(next.name)}</span>`}</div>` : ''}</div>
    <div class="season" aria-hidden="true">${strip}</div>${note && note.note ? `<p class="flag"><b>${note.name}.</b> ${note.note}</p>` : ''}
    <h3>Training</h3>${pick('split', [['0', 'Everyone together'], ['1', 'Training groups']], t.split ? '1' : '0')}
    <div class="cards plans">${keys.map(g => { const p = t.plans[g], who = live.filter(c => g === 'all' || c.group === g);
      return `<div class="group${t.split && t.deck === g ? ' eyes' : ''}"><button class="card" data-a="plan:${g}"><strong>${g === 'all' ? 'Whole team' : GROUP[g]}</strong><span class="kind">Change</span><span class="nt">${C.WORK[p.work].name}. ${C.board(p, t.week, false, g).yards.toLocaleString('en-US')} yards. ${C.LIFT[p.lift].name}.</span><span class="nt">${g === 'all' ? '' : who.map(first).join(', ')}</span></button>${t.split ? `<button class="eye" data-a="deck:${g}" aria-pressed="${t.deck === g}">${t.deck === g ? 'You are on deck here' : 'Coach this group'}</button>` : ''}</div>`; }).join('')}</div>
    <div class="lanehead"><h3>Monday morning</h3><span>Fresher legs swim further right</span></div>${live.map(c => { const x = c.tests[c.tests.length - 1], fresh = x && x.week === t.week - 1, at = c.bed ? 0 : { Springy: 1, Good: .76, Tired: .5, Heavy: .25, Dead: .05 }[c.signs.legs], why = !c.bed && c.fatigue > 27 && C.causes(c.load).length ? LOAD[C.causes(c.load)[0][0]].toLowerCase() : '';
      return `<button class="lane" data-a="who:${t.roster.indexOf(c)}"><span><strong>${esc(c.name)}</strong><small>${C.perkOffer(c) ? '<b>Perk ready</b>' : wrongGroup(t, c) ? `<b>In ${GROUP[c.group].toLowerCase()} group</b>` : `${CLS[c.year]}, ${C.kind(c).replace(/^[SMD]/, x => x.toLowerCase())}`}</small></span><span class="water ${at > .5 ? 'l' : 'r'}" style="--at:${at};--cap:${c.look.cap}"><i></i><em>${c.bed ? 'Sick' : c.signs.legs}</em></span><span class="m">${c.signs.mood}<small>${fresh && x.diff !== null ? `<span class="${x.diff < 0 ? 'fast' : 'slow'}">${(x.diff < 0 ? '−' : '+') + Math.abs(x.diff).toFixed(2)}</span>` : why ? why : 'Pulse ' + c.signs.pulse}</small></span></button>`; }).join('')}
    <div class="row">${btn('go', away || !next ? 'Run the week' : 'Train, then race')}${away > 1 ? btn('jump', 'To meet week', true) : ''}${perks ? btn('perks', `Perks (${perks})`, true) : ''}</div>`, 'wide hub',
  { home, cal: calendar, team: teamPage, who: i => profile(+i), perks: allPerks, plan: planner, split: v => { t.split = v === '1'; hub(); }, deck: g => { t.deck = g; hub(); },
    go: () => { T.runWeek(t); hub(); },
    /* Stops early for anything that needs a decision. */
    jump: () => { while (t.phase === 'week' && !t.stories.length && T.nextMeet(t) && T.nextMeet(t).week > t.week) T.runWeek(t); hub(); } });
}
function planner(g) {
  const t = save.team, p = t.plans[g], m = T.meetAt(t, t.week), b = C.board(p, t.week, !!m, g), set = k => v => { p[k] = v; store(); planner(g); };
  show(`<h2>${g === 'all' ? 'Whole team' : GROUP[g] + ' group'}</h2><p>This plan stays in place until you change it. ${g === 'all' ? '' : 'Move swimmers between groups from their own page.'}</p>
    <h3>Main work</h3>${pick('work', Object.entries(C.WORK).map(([k, w]) => [k, w.name, w.note]), p.work)}
    <h3>Volume</h3>${pick('volume', Object.entries(C.VOLUME).map(([k, v]) => [k, v.name, v.note]), p.volume)}
    <h3>Weight room</h3>${pick('lift', Object.entries(C.LIFT).map(([k, v]) => [k, v.name]), p.lift)}
    <h3>On the board, week ${t.week}</h3><p>About ${b.yards.toLocaleString('en-US')} yards.</p><table class="log week">${b.rows.map(r => `<tr><td>${r.day}</td><td>${r.set === 'Meet' ? esc(m.name) : r.set}${r.am ? `<small>${r.am}</small>` : ''}${r.lift ? '<small>Lift after practice</small>' : ''}</td></tr>`).join('')}</table>
    <div class="row">${btn('ok', 'Done')}${btn('ask', 'Ask the assistant', true)}</div>`, 'wide', { work: set('work'), volume: set('volume'), lift: set('lift'), ok: hub, ask: () => { t.plans[g] = T.suggest(t, g); store(); planner(g); } });
}
function calendar() {
  const t = save.team;
  show(`<h2>Season ${t.season}</h2><p>Dual meets: ${t.duals[0]} won, ${t.duals[1]} lost.${t.results.some(r => r.swims) ? ' Tap a meet you have swum to see every result.' : ''}</p><table class="log cal">${Array.from({ length: T.WEEKS }, (_, i) => { const w = i + 1, m = T.meetAt(t, w), r = t.results.find(x => x.week === w), n = T.NOTES[w];
    return `<tr class="${w === t.week ? 'you' : ''}"><td>${dates(t, w)}</td><td>${m ? (r && r.swims ? `<button class="nm" data-a="meet:${t.results.indexOf(r)}">${esc(m.name)}</button>` : `<b>${esc(m.name)}</b>`) : n ? n.name : T.phase(w)}</td><td>${r ? meetScore(r) : ''}</td></tr>`; }).join('')}</table><div class="row">${btn('back', 'Back')}${canLook(t) ? btn('look', 'Past seasons', true) : ''}</div>`, 'wide', { back: hub, look: () => lookBack(calendar), meet: i => meetPage(t.results[i], calendar) });
}
const canLook = t => t.history.some(h => h.book);
function renameTeam() {
  const t = save.team;
  show(`<h2>Team name</h2><label class="f" for="tm">Name</label><input type="text" id="tm" maxlength="24" autocomplete="off" value="${esc(t.name)}" placeholder="${T.HOME}"><div class="row">${btn('ok', 'Save')}${btn('back', 'Cancel', true)}</div>`, '', { back: teamPage, ok: () => { T.rename(t, $('tm').value); store(); world.banner(t.name); teamPage(); } });
}
function story() {
  const t = save.team, { who, id } = t.stories[0], c = t.roster.find(x => x.name === who), s = C.STORY.find(x => x.id === id), star = t.conf[0].roster[0].name; onStage('solo', [c.look]);
  const fill = x => x.replace(/\{rival\}/g, star).replace(/\{name\}/g, () => esc(c.name)), foot = o => (Array.isArray(o[1]) ? '<em>Could go either way</em>' : xpTag(o[1]));
  show(`<h2>${fill(s.title)}</h2><p>${fill(s.text)}</p>${signs(c)}<div class="cards one">${card('pick:a', fill(s.a[0]), '', foot(s.a))}${card('pick:b', fill(s.b[0]), '', foot(s.b))}</div>`, '',
  { pick: side => { const r = T.choose(t, side); store(); onStage('solo', [c.look]); show(`<h2>${fill(s.title)}</h2><p>${fill(r.text)}</p>${r.effect.xp ? `<p class="tags">${xpTag(r.effect)}</p>` : ''}<div class="row">${btn('ok', 'Next')}</div>`, '', { ok: hub }); } });
}
function allPerks() {
  const t = save.team, c = t.roster.find(x => C.perkOffer(x)); if (!c) return hub();
  tone(880, .5, .12, 'triangle'); onStage('solo', [c.look]);
  show(`<h2>Level up</h2><p>${esc(c.name)}, ${CLASS[c.year].toLowerCase()}, ${STROKE(c.specialty).toLowerCase()}, ${GROUP[c.group].toLowerCase()} group. Choose a perk. It lasts until they graduate.</p><div class="cards one">${C.perkOffer(c).map(p => card('perk:' + p, C.PERKS[p].name, C.PERKS[p].note)).join('')}</div><div class="row">${btn('later', 'Later', true)}</div>`, '',
    { perk: p => { C.takePerk(c, p); store(); allPerks(); }, later: hub });
}
function profile(i) {
  const t = save.team, c = t.roster[i], best = S.EVENTS.filter(e => c.best[e.id]); onStage('solo', [c.look]);
  show(`<div class="top"><h2>${esc(c.name)}</h2>${badge(c)}</div><p><strong>${C.kind(c)}</strong>, ${CLASS[c.year].toLowerCase()}. ${shape(c)}. Medals: ${medalText(c.medals)}.</p>${signs(c)}
    <h3>What kind of swimmer</h3><dl><dt>Best events</dt><dd>${T.bestEvents(t, c, 3).map(short).join(', ')}, says the assistant</dd><dt>${FIBER[c.fiber]}</dt><dd>${C.RESPONDS[c.fiber]}</dd>${c.last ? `<dt>Last season</dt><dd>${c.last.word}. ${c.last.why}</dd>` : ''}</dl>
    <h3>Why they feel this way</h3>${tiredWhy(t, c)}
    <h3>Training group</h3>${pick('group', T.GROUPS, c.group)}
    ${best.length ? `<h3>Best times</h3><table class="log"><tr><th>Event</th><th>Best</th><th>National cut</th></tr>${best.map(e => `<tr><td>${evName(e)}</td><td>${S.formatTime(c.best[e.id])}${c.cuts[e.id] ? '<small>Qualified</small>' : ''}</td><td>${e.id === 'free1000' ? '' : S.formatTime(T.cutTime(e))}</td></tr>`).join('')}</table>` : ''}
    <h3>Perks</h3>${c.perks.length ? `<dl>${c.perks.map(p => `<dt>${C.PERKS[p].name}</dt><dd>${C.PERKS[p].note}</dd>`).join('')}</dl>` : '<p>None yet. Practice and race to level up.</p>'}
    ${c.tests.length ? `<h3>Test sets</h3><table class="log">${c.tests.slice(-8).reverse().map(x => `<tr><td>Week ${x.week}</td><td>${C.TEST[x.kind]}</td><td>${S.formatTime(x.time)}</td></tr>`).join('')}</table>` : ''}
    <div class="row">${btn('back', 'Back')}</div>`, '', { back: hub, group: v => { c.group = v; store(); profile(i); } });
}
function teamPage() {
  const t = save.team, recs = S.EVENTS.concat(S.RELAYS).filter(e => t.records[e.id]);
  show(`<h2>${esc(t.name)}</h2><p>Season ${t.season}. Conference titles: ${t.titles}. Championship medals: ${medalText(t.medals)}.</p>
    <h3>Who is who</h3><div class="cards">${t.roster.map((c, i) => card('who:' + i, esc(c.name), `<b>${C.kind(c)}</b>. ${shape(c)}.<br>Best: ${T.bestEvents(t, c, 3).map(short).join(', ')}.${t.split ? `<br>${GROUP[c.group]} group${wrongGroup(t, c) ? ', which does not suit them' : ''}.` : ''}`, '', CLASS[c.year])).join('')}</div>
    ${t.history.length ? `<h3>Seasons</h3><table class="log">${t.history.slice().reverse().map(h => `<tr><td>${h.book ? `<button class="nm" data-a="look:${h.season}">Season ${h.season}</button>` : `Season ${h.season}`}</td><td>Duals ${h.duals[0]}-${h.duals[1]}</td><td>${ord(h.conf)} in conference${h.nats ? `<small>${ord(h.nats)} at nationals</small>` : ''}</td></tr>`).join('')}</table>` : ''}
    ${recs.length ? `<h3>Team records</h3><table class="log">${recs.map(e => `<tr><td>${evName(e)}</td><td>${esc(t.records[e.id].name)}</td><td>${S.formatTime(t.records[e.id].time)}</td></tr>`).join('')}</table>` : ''}
    ${t.alumni.length ? `<h3>Alumni</h3><table class="log">${t.alumni.slice(-12).reverse().map(a => `<tr><td>${esc(a.name)}</td><td>Season ${a.season}</td><td>${medalText(a.medals).replace('none yet', 'no medals')}</td></tr>`).join('')}</table>` : ''}
    <div class="row">${btn('back', 'Back')}${btn('name', 'Rename', true)}${btn('help', 'How it works', true)}</div>`, 'wide', { back: hub, name: renameTeam, look: s => lookBack(teamPage, s), help: () => help(teamPage), who: i => profile(+i) });
}

/* ---------- Meets ---------- */
const entrants = (t, m, id) => m.lineup[id].map(i => (i === null ? '?' : esc(t.roster[i].name.split(' ').pop()))).join(', ');
function lineup() {
  clearPool(); const t = save.team, m = t.meet, k = T.KINDS[m.kind]; store();
  const text = m.kind === 'dual' ? `${m.home ? 'At home' : 'On the road'} against ${esc(m.vs)}. They will not be rested either.` : m.kind === 'invite' ? 'The halfway point. Three days, prelims and finals, and a first real look at where you stand.' : m.kind === 'conf' ? 'Four days. Everything since September was for this.' : 'Only the swimmers who made a cut are here.';
  show(`<h2>${esc(m.name)}</h2><p>${text} The assistant has filled in a lineup. Tap an event to change it. Nobody swims more than ${T.MAX_SOLO} individual events.</p>
    ${k.events.map((id, i) => `<button class="ln" data-a="ev:${id}"><b>${i + 1}</b><strong>${evName(evById(id))}</strong><span>${entrants(t, m, id) || 'No entry'}</span></button>`).join('')}
    <div class="row">${btn('go', 'Start the meet')}</div>`, 'wide', { ev: id => entry(id), go: () => { m.started = true; store(); meet(); } });
}
function entry(id, slot) {
  const t = save.team, m = t.meet, ev = evById(id), l = m.lineup[id], relay = ev.relay;
  const row = i => { const c = t.roster[i], leg = relay ? evById(ev.legs[slot || 0]) : ev, why = T.blocked(t, id, i), used = `${T.soloCount(m, i)} individual, ${T.relayCount(m, i)} relay`, b = c.best[leg.id];
    return `<button class="card" data-a="in:${i}" aria-pressed="${relay ? l[slot || 0] === i : l.includes(i)}" ${why ? 'disabled style="opacity:.45"' : ''}><strong>${esc(c.name)}</strong><span class="kind">${STROKE(c.specialty)}, ${GROUP[c.group].toLowerCase()}</span><span class="nt">${why ? why + '.' : `${b ? 'Best ' + S.formatTime(b) + '. ' : ''}Legs ${c.signs.legs.toLowerCase()}. ${used}.`}</span></button>`; };
  show(`<h2>${evName(ev)}</h2>${relay ? `<p>Pick a leg, then the swimmer for it. Choosing someone already on this relay swaps them.</p>${pick('leg', ev.legs.map((x, n) => [String(n), `${n + 1}. ${evById(x).stroke}`, l[n] === undefined || l[n] === null ? 'Empty' : esc(t.roster[l[n]].name)]), String(slot || 0))}` : `<p>Tap to add or remove. ${l.length} entered.</p>`}
    <div class="cards" style="margin-top:12px">${t.roster.map((_, i) => row(i)).join('')}</div><div class="row">${btn('ok', 'Done')}</div>`, 'wide',
  { ok: lineup, leg: n => entry(id, +n), in: v => { const i = +v, n = slot || 0;
      if (relay) { const at = l.indexOf(i); if (at >= 0) l[at] = l[n]; l[n] = i; } else if (l.includes(i)) l.splice(l.indexOf(i), 1); else l.push(i);
      store(); entry(id, slot); } });
}
const scoreboard = (t, m) => { const rows = T.table(t, m); if (rows.length === 2) return `<div class="score">${rows.slice().sort((a, b) => !!b.you - !!a.you).map(r => `<div class="${r.you ? 'you' : ''}"><span>${esc(r.name)}</span><b>${r.pts}</b></div>`).join('')}</div>`; const show = rows.filter((r, i) => i < 8 || r.you); return `<table class="log">${show.map(r => `<tr class="${r.you ? 'you' : r.riv ? 'riv' : ''}"><td>${rows.indexOf(r) + 1}</td><td>${esc(r.name)}</td><td>${r.pts}</td></tr>`).join('')}</table>`; };
const swims = l => `<table class="log">${l.rows.map(x => `<tr class="${x.mine ? 'you' : ''}"><td>${x.place}</td><td>${esc(x.name)}${x.mine || x.name === x.school ? '' : `<small>${esc(x.school)}</small>`}${x.pb || x.cut ? `<small>${[x.pb ? 'Best time' : '', x.cut ? 'National cut' : ''].filter(Boolean).join(', ')}</small>` : ''}</td><td>${S.formatTime(x.time)}</td></tr>`).join('')}</table>`;
function meet() {
  clearPool(); const t = save.team, m = t.meet; if (T.meetDone(m)) return meetOver();
  const h = T.prepare(t), ev = evById(h.id), k = T.KINDS[m.kind], last = m.log[m.log.length - 1]; store();
  const mine = h.a.filter(x => x.me !== undefined), b = h.b.concat(h.out).filter(x => x.me !== undefined);
  const heat = x => { const c = Array.isArray(x.me) ? null : t.roster[x.me]; return card('coach:' + (c ? x.me : 'relay'), 'Coach ' + (c ? esc(c.name) : 'the relay'), c ? `${x.prelim ? `${ord(x.seed)} in prelims, ${S.formatTime(x.prelim)}. ` : ''}Pulse ${c.signs.pulse}. Legs ${c.signs.legs.toLowerCase()}. Mood ${c.signs.mood.toLowerCase()}.` : x.me.map(i => esc(t.roster[i].name)).join(', '), '', x.pb ? 'Best time' : ''); };
  { const who = (mine[0] && mine[0].me); if (who !== undefined) onStage('team', (Array.isArray(who) ? who : t.roster.map((_, i) => i).slice(0, 8)).map(i => t.roster[i].look)); }
  show(`<div class="links"><button data-a="home">Menu</button></div><h2>${esc(m.name)}</h2>${m.kind === 'dual' ? scoreboard(t, m) : ''}<p class="evt"><small>Event ${m.at + 1} of ${k.events.length}${k.finals && !ev.relay ? '. Prelims are done' : ''}</small>${evName(ev)}</p>
    <div class="cards one">${mine.map(heat).join('') || `<p>${b.length ? 'Nobody in the A final.' : 'No entry in this event.'}</p>`}</div>
    ${b.length ? `<p style="margin-top:12px">${b.map(x => `${esc(x.name)}, ${ord(x.seed)} in ${S.formatTime(x.prelim)}${x.seed <= 16 ? ' (B final)' : ''}`).join('. ')}.</p>` : ''}
    ${m.kind === 'dual' ? (last ? `<h3>Last event: ${evName(evById(last.id))}</h3>${swims(last)}` : '') : `<div class="two"><div><h3>Score</h3>${scoreboard(t, m)}</div><div>${last ? `<h3>${evName(evById(last.id))}</h3>${swims(last)}` : ''}</div></div>`}
    <div class="row">${btn('run', 'Let them swim')}${btn('rest', 'Finish the meet', true)}</div>`, 'wide',
  { home, run: () => { T.finishEvent(t, null); store(); meet(); }, rest: () => { while (!T.meetDone(m)) T.finishEvent(t, null); store(); meet(); },
    coach: v => { const x = mine.find(y => (v === 'relay' ? Array.isArray(y.me) : String(y.me) === v)), who = x.me, people = Array.isArray(who) ? who.map(i => t.roster[i]) : t.roster[who];
      plan(ev, m.name, people, () => { const o = T.raceFor(t, who); store(); o.title = evName(ev); o.done = race => { const rows = T.finishEvent(t, race); store(); results(race, o, rows.find(r => r.lane === 4 && r.me !== undefined && r.time !== undefined), meet); }; startRace(o); }, meet); } });
}
function meetOver() {
  const t = save.team, m = t.meet, rows = T.table(t, m), place = rows.findIndex(r => r.you) + 1, mine = m.log.filter(l => l.rows.some(r => r.mine)), cuts = m.log.flatMap(l => l.rows.filter(r => r.cut).map(r => `${esc(r.name)} in the ${evName(evById(l.id))}`));
  const head = m.kind === 'dual' ? (place === 1 ? 'Meet won' : 'Meet lost') : place === 1 ? (m.kind === 'conf' ? 'Conference champions' : m.kind === 'nats' ? 'National champions' : 'Invitational winners') : ord(place) + ' place';
  show(`<h2>${head}</h2><p>${esc(m.name[0].toUpperCase() + m.name.slice(1))}.${cuts.length ? ` National cuts: ${cuts.join(', ')}.` : ''}</p><div class="two"><div><h3>Final score</h3>${scoreboard(t, m)}</div>
    <div><h3>Your swims</h3><table class="log">${mine.flatMap(l => l.rows.filter(r => r.mine).map(r => `<tr><td>${ord(r.place)}</td><td>${evById(l.id).relay ? evName(evById(l.id)) : esc(r.name) + `<small>${evName(evById(l.id))}${r.pb ? ', best time' : ''}</small>`}</td><td>${S.formatTime(r.time)}</td></tr>`)).join('')}</table></div></div>
    <div class="row">${btn('ok', 'Continue')}</div>`, 'wide', { ok: () => { T.endMeet(t); hub(); } });
}
/* The last thing a coach gets to do. c is the swimmer, an array for a relay, or null in a quick race. */
function plan(ev, where, c, go, back) {
  const p = c ? save.team.plan : save.quick.plan, set = k => v => { p[k] = v; store(); plan(ev, where, c, go, back); }, opts = o => Object.entries(o).map(([k, x]) => [k, x.name, x.note]);
  onStage(Array.isArray(c) ? 'team' : 'solo', c ? [].concat(c).map(x => x.look) : [{ skin: LOOKS.skin[1], cap: LOOKS.cap[1] }]);
  const read = Array.isArray(c) ? `<table class="log">${c.map((x, i) => `<tr><td>${esc(x.name)}</td><td>${evById(ev.legs[i]).stroke}</td><td>${x.signs.mood}, legs ${x.signs.legs.toLowerCase()}</td></tr>`).join('')}</table><p style="margin-top:10px">One plan for all four legs, and each of them hears the same words.</p>` : c ? signs(c) : '';
  show(`<h2>${evName(ev)}</h2><p>${esc(where[0].toUpperCase() + where.slice(1))}. ${c && !Array.isArray(c) ? `Set the plan for ${esc(c.name)}` : 'Set the plan'}. Once they are on the block, it is out of your hands.</p>${read}
    <h3>Pacing</h3>${pick('pace', opts(S.PACES), p.pace)}<h3>Focus</h3>${pick('focus', opts(S.FOCUS), p.focus)}<h3>Last words</h3>${pick('talk', opts(S.TALKS), p.talk)}
    <div class="row">${btn('go', 'Send them out')}${btn('back', 'Back', true)}</div>`, 'wide plan', { pace: set('pace'), focus: set('focus'), talk: set('talk'), go, back });
}
/* What a coach would say walking back from the scoreboard. */
function debrief(race) {
  const p = race.plan, ev = race.ev, out = [], left = Math.round(race.energy * 100), short = race.emptyAt === null ? 0 : Math.round((race.total - race.emptyAt) * ev.mult);
  if (short > ev.dist * .04) out.push(`Ran out of energy with ${short} yards to go. ` + (p.pace === 'easy' ? 'Even an easy opening was too much. They need rest or endurance.' : race.rushed ? 'Nerves sent them out too hard.' : 'Move later next time, or bring them in fresher.'));
  else if (left > 12) out.push(p.pace === 'all' ? `Finished with ${left}% left even going all out. Only more speed will help here.` : `Finished with ${left}% left in the tank. They could have moved sooner.`);
  else out.push('Spent it all right at the wall. The pacing was spot on.');
  const good = race.perfects / race.strokes;
  if (p.focus === 'rival') out.push(race.lifted ? 'They got a lift from racing lane 5.' : 'Lane 5 was never close enough late on to race, so that focus was wasted.');
  else if (good < .5) out.push(p.focus === 'stroke' ? 'The stroke still wandered. That is a job for technique weeks.' : 'The stroke was ragged. Technique work, or a stroke focus, would steady it.');
  else out.push('The stroke held together well.');
  out.push(race.talk > 0 ? 'Your last words landed.' : race.talk < 0 ? 'Your last words did not land. Check the mood first.' : 'Your last words made no difference.');
  return out;
}
/* One line per leg: the thing that mattered most. */
function legNote(l) {
  const short = l.emptyAt === null ? 0 : Math.round(l.total - l.emptyAt);
  return short > 4 ? `Empty with ${short} yards to go` : l.talk < 0 ? 'Rattled by the speech' : l.energy > .15 ? 'Had more to give' : l.lifted ? 'Lifted by lane 5' : l.perfects / l.strokes < .5 ? 'Ragged stroke' : 'Clean leg';
}
/* By the 50, as splits are read on deck; by the 100 or 150 where a shown length stands for more. */
const splits = race => { const m = race.ev.mult, s = race.splits.filter((_, i) => i % 2); return s.map((t, i) => ({ d: (i + 1) * 2 * S.LEN * m, t: (t - (s[i - 1] || 0)) * m })); };
/* me is the entry in the meet results, or null for a quick race. */
function results(race, o, me, next) {
  const rows = race.results(), mine = rows.find(r => r.you), ev = race.ev, relay = !!ev.relay, sp = splits(race), slow = Math.max(...sp.map(s => s.t));
  onStage(o.looks ? 'team' : 'solo', o.looks || [o.look]);
  const extra = me ? [me.pts ? `<em class="good">+${me.pts} points</em>` : '', me.pb ? '<em class="good">Best time</em>' : '', me.cut ? '<em class="lvl">National cut</em>' : ''].join('') : '';
  show(`<h2>${evName(ev)}</h2><div class="big${mine.place === 1 ? ' win' : ''}">${ord(mine.place)}</div><p>${S.formatTime(mine.time)}</p>${extra ? `<p class="tags">${extra}</p>` : ''}
    <div class="two"><table>${rows.map(r => `<tr class="${r.you ? 'you' : r.mate ? 'mate' : r.nemesis ? 'riv' : ''}"><td>${r.place}</td><td>${esc(r.you ? o.name : r.name)}</td><td>${S.formatTime(r.time)}</td></tr>`).join('')}</table>
    <div>${relay ? `<h3 style="margin-top:0">Legs</h3><table class="log">${race.legs.map((l, i) => `<tr><td>${esc(o.names[i])}</td><td>${legNote(l)}</td><td>${S.formatTime(l.finish)}</td></tr>`).join('')}</table>` : `<h3 style="margin-top:0">Debrief</h3>${debrief(race).map(t => `<p style="margin-bottom:8px">${t}</p>`).join('')}`}
    <p style="margin:10px 0 0">Plan: ${S.PACES[race.plan.pace].name}, ${S.FOCUS[race.plan.focus].name.toLowerCase()}, ${S.TALKS[race.plan.talk].name.toLowerCase()}.${relay ? '' : ` Reaction ${race.reaction.toFixed(2)}.`}</p>${sp.length > 1 && !relay ? '<h3>Splits</h3>' + sp.map(s => `<div class="stat" style="grid-template-columns:58px 1fr 64px"><span>${s.d}</span><div class="bar"><i style="width:${s.t / slow * 100}%"></i></div><b>${S.formatTime(s.t)}</b></div>`).join('') : ''}</div></div>
    <div class="row">${btn('next', 'Continue')}${o.again ? btn('again', 'Race again', true) : ''}</div>`, 'wide', { next, again: o.again });
}

/* ---------- End of season ---------- */
function summary() {
  const t = save.team, conf = t.results.find(r => r.kind === 'conf'), nats = t.results.find(r => r.kind === 'nats'), going = t.roster.filter(c => c.year >= T.YEARS);
  show(`<h2>Season ${t.season} is over</h2><p>${conf.won ? 'Conference champions.' : `${ord(conf.place)} in conference.`} ${nats ? (nats.us ? `${ord(nats.place)} at nationals with ${nats.us} points.` : 'You raced at nationals but did not score.') : 'Nobody made a national cut this year.'} Dual meets: ${t.duals[0]} won, ${t.duals[1]} lost.</p>
    ${going.length ? `<h3>Graduating</h3><table class="log">${going.map(c => `<tr><td>${esc(c.name)}</td><td>${STROKE(c.specialty)}</td><td>${medalText(c.medals).replace('none yet', 'no medals')}</td></tr>`).join('')}</table>` : ''}
    <div class="row">${btn('next', 'Off-season')}${btn('look', 'Look back', true)}</div>`, '', { look: () => lookBack(summary), next: () => { T.endSeason(t); store(); hub(); } });
}
/* ---------- Looking back ---------- */
/* Opens one finished season. b is a T.book; the season that just ended is made on the spot. */
function lookBack(back, season, now) {
  const t = save.team, kept = t.history.filter(h => h.book).map(h => h.book).concat(t.phase === 'over' ? [now || T.book(t)] : []), b = kept.find(x => x.season === +season) || kept[kept.length - 1];
  if (!b) return back();
  const conf = b.meets.find(r => r.kind === 'conf'), nats = b.meets.find(r => r.kind === 'nats'), li = a => `<ul>${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`, self = () => lookBack(back, b.season, now), fresh = kept[kept.length - 1];
  show(`<h2>Look back</h2>${kept.length > 1 ? pick('season', kept.map(x => [String(x.season), 'Season ' + x.season]), String(b.season)) : ''}
    <p style="margin-top:12px"><b>Season ${b.season}.</b> ${conf ? `${ord(conf.place)} in conference with ${conf.us} points` : ''}${nats && nats.us ? `, ${ord(nats.place)} at nationals` : ''}. Dual meets: ${b.duals[0]} won, ${b.duals[1]} lost.</p>
    <div class="two"><div><h3>What to fix</h3>${li(b.fix)}</div><div><h3>What worked</h3>${b.good.length ? li(b.good) : '<p>Not much this year.</p>'}</div></div>
    <h3>Meets</h3>${meetRows(b.meets, true)}
    <h3>Who peaked</h3><p>${b.swimmers.filter(s => s.v.on).length} of ${b.swimmers.length} were at their best for conference. Tap anyone to see their season.</p>
    <div class="cards">${b.swimmers.map((s, i) => [s, i]).sort((x, y) => x[0].v.on - y[0].v.on).map(([s, i]) => card('see:' + i, esc(s.name), `${s.v.why}${bestWeek(s.v)}`, verdictTag(s.v), s.kind)).join('')}</div>
    <div class="row">${btn('back', 'Back')}</div>`, 'wide', { back, season: s => { lookBack(back, s, t.phase === 'over' ? fresh : null); ui.scrollTop = 0; }, meet: i => meetPage(b.meets[i], self), see: i => review(b, i, self) });
}
const bestWeek = v => (v.on || v.week === T.CONF ? '' : ` Best form was week ${v.week}.`);
const meetScore = r => (r.kind === 'dual' ? `${r.won ? 'Won' : 'Lost'} ${r.us}-${r.them}` : `${ord(r.place)}, ${r.us} pts`);
const meetRows = list => `<table class="log cal">${list.map((r, i) => `<tr><td>Week ${r.week}</td><td>${r.swims ? `<button class="nm" data-a="meet:${i}">${esc(r.name)}</button>` : esc(r.name)}</td><td>${meetScore(r)}</td></tr>`).join('')}</table>`;
const MISS = { final: 'from the A final', score: 'from scoring', win: 'from the win' };
/* Every swim your team had at one meet. */
function meetPage(r, back) {
  show(`<h2>${esc(r.name)}</h2><p>Week ${r.week}. ${meetScore(r)}.</p><table class="log">${r.swims.map(s => { const e = evById(s.id), bits = [s.pb ? 'best time' : '', s.cut ? 'national cut' : '', s.miss && s.miss.by >= 0 && (s.miss.what !== 'win' || s.place < 4) ? `${Math.max(.01, s.miss.by).toFixed(2)} ${MISS[s.miss.what]}` : ''].filter(Boolean).join(', ');
    return `<tr><td>${ord(s.place)}</td><td>${evName(e)}<small>${e.relay ? '' : esc(s.who)}${bits ? (e.relay ? '' : ', ') + bits : ''}</small></td><td>${S.formatTime(s.time)}${s.pts ? `<small>${s.pts} pt${s.pts === 1 ? '' : 's'}</small>` : ''}</td></tr>`; }).join('')}</table>
    <div class="row">${btn('back', 'Back')}</div>`, 'wide', { back });
}
/* The curves nobody sees during a season. */
function review(b, i, back) {
  i = +i || 0; const c = b.swimmers[i], L = c.log, names = { speed: 'Speed', endurance: 'Endurance', technique: 'Technique', walls: 'Walls' }, v = c.v, mine = b.meets.flatMap(r => (r.swims || []).filter(s => s.who === c.name).map(s => [r, s]));
  show(`<h2>The real curves</h2>${pick('see', b.swimmers.map((x, k) => [String(k), esc(x.name)]), String(i))}<p style="margin-top:14px"><strong>${esc(c.name)}, ${c.kind.replace(/^[SMD]/, x => x.toLowerCase())}: ${v.word.toLowerCase()}${v.on ? ' at conference' : ''}.</strong> ${v.why} Form is fitness with the tiredness taken off, and it is what they race with.</p>
    <div class="legend"><span><i style="background:#4cc3ff"></i>Fitness</span><span><i style="background:#d0a6ff"></i>Form</span><span><i style="background:#ff7265"></i>Fatigue</span></div>
    <div id="chart" tabindex="0" role="img" aria-label="Fitness, form and fatigue by week"><svg></svg><div id="tipbox" hidden></div></div>
    <h3>What you built</h3><table class="log">${C.STATS.map(k => `<tr><td>${names[k]}</td><td></td><td>${c.from[k].toFixed(1)} to ${c.to[k].toFixed(1)}</td></tr>`).join('')}</table>
    ${mine.length ? `<details><summary>Every race</summary><table class="log"><tr><th>Week</th><th>Event</th><th></th></tr>${mine.map(([r, s]) => `<tr><td>${r.week}</td><td>${evName(evById(s.id))}<small>${ord(s.place)}${s.pb ? ', best time' : ''}</small></td><td>${S.formatTime(s.time)}</td></tr>`).join('')}</table></details>` : ''}
    <details><summary>Numbers by week</summary><table class="log"><tr><td>Week</td><td>Work</td><td>Fitness</td><td>Form</td><td>Fatigue</td></tr>${L.map(d => `<tr><td>${d.week}</td><td>${d.what || 'Start'}</td><td>${d.fit.toFixed(0)}</td><td>${d.form.toFixed(0)}</td><td>${d.fat.toFixed(0)}</td></tr>`).join('')}</table></details>
    <div class="row">${btn('back', 'Back')}</div>`, 'wide', { back, see: k => review(b, k, back) });
  drawCurves(L);
}
function drawCurves(L) {
  const box = $('chart'), svg = box.querySelector('svg'), tip = $('tipbox'), H = 230, l = 30, rgt = 10, t = 10, b = 26; let W, at = L.length - 1;
  const X = i => l + (W - l - rgt) * i / (L.length - 1), Y = v => t + (H - t - b) * (1 - v / 100), series = [['fat', '#ff7265', 'Fatigue'], ['fit', '#4cc3ff', 'Fitness'], ['form', '#d0a6ff', 'Form']];
  const draw = () => {
    W = box.clientWidth; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('height', H);
    svg.innerHTML = [0, 25, 50, 75, 100].map(v => `<line x1="${l}" x2="${W - rgt}" y1="${Y(v)}" y2="${Y(v)}" stroke="#1d3f5a"/><text x="${l - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join('')
      + [[0, 'Sep', 'start'], [T.INVITE, 'Invite', 'middle'], [T.CONF, 'Conf', L.length - 1 > T.CONF ? 'middle' : 'end']].filter(m => m[0] < L.length).map(([w, text, anchor]) => `<line x1="${X(w)}" x2="${X(w)}" y1="${t}" y2="${H - b}" stroke="#1d3f5a"/><text x="${X(w)}" y="${H - 6}" text-anchor="${anchor}">${text}</text>`).join('')
      + series.map(([k, c]) => `<polyline fill="none" stroke="${c}" stroke-width="${k === 'form' ? 3 : 2}" stroke-linejoin="round" points="${L.map((d, i) => X(i) + ',' + Y(d[k])).join(' ')}"/>`).join('') + '<g id="cross"></g>';
  };
  const point = i => { at = S.clamp(i, 0, L.length - 1); const d = L[at];
    $('cross').innerHTML = `<line x1="${X(at)}" x2="${X(at)}" y1="${t}" y2="${H - b}" stroke="#f4fbff"/>` + series.map(([k, c]) => `<circle cx="${X(at)}" cy="${Y(d[k])}" r="5" fill="${c}" stroke="#0a2031" stroke-width="2"/>`).join('');
    tip.hidden = false; tip.innerHTML = `<b>${d.week ? 'Week ' + d.week : 'Start'}</b>${d.what ? `<span>${d.what}</span>` : ''}` + [series[1], series[2], series[0]].map(([k, c, n]) => `<span><i style="background:${c}"></i><b>${d[k].toFixed(0)}</b> ${n}</span>`).join('');
    tip.style.left = S.clamp(X(at) + (at > L.length / 2 ? -tip.offsetWidth - 10 : 10), 0, W - tip.offsetWidth) + 'px'; };
  draw(); const sized = new ResizeObserver(() => { if (!box.isConnected) return sized.disconnect(); draw(); tip.hidden = true; }); sized.observe(box);
  const move = e => { const r = box.getBoundingClientRect(); point(Math.round((e.clientX - r.left - l) / (W - l - rgt) * (L.length - 1))); };
  box.onpointermove = move; box.onpointerdown = move; box.onpointerleave = () => { tip.hidden = true; $('cross').innerHTML = ''; };
  box.onkeydown = e => { const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (n) { e.preventDefault(); point(at + n); } };
}
const SCOUT = [['Ready now', 'Can score as a freshman. The scouts do not see much more to come.'], ['Solid', 'Does everything well. Should keep improving.'], ['High ceiling', 'Raw. Learns faster than anyone they saw.']];
function recruit() {
  const t = save.team;
  show(`<h2>Signing day</h2><p>${t.left.map(esc).join(' and ')} graduated. You have ${t.open} place${t.open === 1 ? '' : 's'} to fill, and whoever you sign is yours for four years.</p>
    <p>Staying: ${t.roster.map(c => `${esc(c.name)} (${STROKE(c.specialty)}, ${CLASS[c.year].toLowerCase()})`).join(', ')}.</p>
    <div class="cards">${t.recruits.map((c, k) => card('sign:' + k, esc(c.name), SCOUT[c.scout.kind][1], `<em>${SCOUT[c.scout.kind][0]}</em><em>${FIBER[c.fiber]}</em><em>${evName(evById(c.scout.event))}: ${S.formatTime(c.scout.time)}</em>`, STROKE(c.specialty))).join('')}</div>`, 'wide', { sign: k => { T.sign(t, +k); store(); hub(); } });
}
function quick() {
  clearPool(); const q = save.quick, set = k => v => { q[k] = v; store(); quick(); };
  show(`<h2>Quick race</h2><p>A rested swimmer rated 6 in every skill. Good for trying out race plans. Your team is not affected.</p><h3>Event</h3>${pick('event', S.EVENTS.map(e => [e.id, e.dist + ' ' + SHORT[e.stroke]]), q.event)}
    <h3>Field</h3>${pick('level', Object.entries(S.LEVELS).map(([k, l]) => [k, l.name]), q.level)}<div class="row">${btn('go', 'Set the plan')}${btn('back', 'Back', true)}</div>`, 'wide tight', { event: set('event'), level: set('level'), back: home, go: () => plan(evById(q.event), S.LEVELS[q.level].name, null, runQuick, quick) });
  function runQuick() {
    const ev = evById(q.event), c = save.team && save.team.roster[0];
    const o = { event: ev, level: q.level, plan: Object.assign({}, q.plan), stats: { speed: 6, endurance: 6, technique: 6, walls: 6 }, specialty: null, fatigue: 0, name: c ? c.name : 'Lane 4', look: c ? c.look : { skin: LOOKS.skin[1], cap: LOOKS.cap[1] }, title: evName(ev), again: runQuick };
    o.done = r => results(r, o, null, quick); startRace(o);
  }
}

/* ---------- Input ---------- */
function pause() {
  if (!G) return; paused = !paused; if (!paused) { ui.innerHTML = ''; return; }
  show(`<h2>Paused</h2><p>Skipping swims the rest of the race straight to the result.</p><div class="row">${btn('go', 'Resume')}${btn('quit', 'Skip to finish', true)}</div>`, '', { go: pause, quit: skipRace });
}
function camera() { const v = ['tv', 'chase', 'top']; world.view = save.view = v[(v.indexOf(world.view) + 1) % 3]; store(); }
function sound() { save.sound = !save.sound; store(); if (master) master.gain.value = save.sound ? .5 : 0; $('bsound').classList.toggle('off', !save.sound); }
$('bsound').classList.toggle('off', !save.sound);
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
  const dt = Math.max(0, Math.min(.05, (now - last) / 1000)); last = now;   // the first frame can carry a time from before loading finished
  if (!paused) { if (G) { const n = G.mode === 'race' ? save.speed : 1; for (let i = 0; i < n && G; i++) updateRace(dt); } else { world.wakes.forEach(w => { w.w *= .95; }); if (stage) stage.lanes.forEach(l => world.placeSwimmer(world.actor(l, 0), FREE, dt)); world.aim({ mode: stage ? stage.mode : 'orbit', cut: tick.was !== (stage ? stage.mode : 'orbit') }, dt); tick.was = stage ? stage.mode : 'orbit'; } if (G) tick.was = null; world.frame(G ? '' : ui.querySelector('.bare') ? 'title' : 'panel', dt); world.render(dt); }
  requestAnimationFrame(tick);
}
/* Hook for automated tests: drives the same code paths as a person. */
window.__game = { start: startRace, get race() { return G && G.race; }, get mode() { return G && G.mode; }, skipIntro, skipRace, setSpeed, world, step: dt => { if (G) updateRace(dt); world.render(dt); }, hold: v => { paused = v; } };
home(); requestAnimationFrame(tick);
/* The banners and scoreboard are drawn with these fonts, so draw them again once the fonts are in. */
if (document.fonts) Promise.all(['italic 800 60px', '700 42px'].map(f => document.fonts.load(f + ' "Barlow Condensed"'))).then(() => { const n = world.banText || 'SWIMMING RPG'; world.banText = ''; world.banner(n); if (!G) world.drawBoard('SWIMMING RPG', []); }).catch(() => {});
}
