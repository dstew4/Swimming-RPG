/* A swimmer: a rigged human body (body.js), solved each frame from where the hands, hips and feet should be.
   Everything here is in the swimmer's own lane frame: x is the way they are heading, y is up, z is to the side. */
(function (root) {
'use strict';
const T = THREE, PI = Math.PI, B = root.BODY;
root.Body = { env: null };      // the pool sets env, the room its swimmers' wet skin reflects
const V = (x, y, z) => new T.Vector3(x, y, z), Q = () => new T.Quaternion();
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, k) => a + (b - a) * k;
const ease = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const bump = (p, a, b) => (p <= a || p >= b ? 0 : Math.sin(PI * (p - a) / (b - a)));
const fr = x => x - Math.floor(x);

/* ---------- Rig ---------- */
const ID = Object.fromEntries(B.bones.map((b, i) => [b[0], i])), PARENT = B.bones.map(b => b[1]), REST = B.bones.map(b => V(b[2], b[3], b[4]));
const OFF = REST.map((r, i) => (PARENT[i] < 0 ? V(0, 0, 0) : r.clone().sub(REST[PARENT[i]])));
const AX = { x: V(1, 0, 0), y: V(0, 1, 0), z: V(0, 0, 1) };
const _m = new T.Matrix4(), _a = V(), _b = V(), _c = V(), _d = V(), _e = V(), _f = V(), _q = Q(), _r = Q();
/* The orientation whose x axis is dir and whose z axis is as near as possible to hinge. */
function frame(out, dir, hinge) {
  _a.copy(dir).normalize(); _b.copy(hinge).addScaledVector(_a, -hinge.dot(_a)); if (_b.lengthSq() < 1e-8) _b.set(0, 1, 0).addScaledVector(_a, -_a.y); _b.normalize();
  _c.crossVectors(_b, _a); return out.setFromRotationMatrix(_m.makeBasis(_a, _c, _b));
}
const SIDES = ['L', 'R'].map((n, i) => {
  const id = k => ID[k + n], dir = (a, b) => REST[id(b)].clone().sub(REST[id(a)]), u = dir('arm', 'fore'), f = dir('fore', 'hand'), h = dir('hand', 'fing'), hinge = u.clone().cross(f), inv = (d, z) => frame(Q(), d, z).invert();
  const across = V(...B.marks.pinkyL).sub(V(...B.marks.indexL)); if (i) across.z *= -1; const palm = h.clone().cross(across).normalize(); if (palm.x > 0) palm.negate();
  return { s: i ? 1 : -1, id: Object.fromEntries(['clav', 'delt', 'arm', 'fore', 'twist', 'hand', 'fing', 'thigh', 'shin', 'foot', 'toes'].map(k => [k, id(k)])),
    u: u.clone().normalize(), lu: u.length(), lf: f.length(), iu: inv(u, hinge), if: inv(f, hinge), ih: inv(h, palm), it: inv(dir('thigh', 'shin'), AX.z), is: inv(dir('shin', 'foot'), AX.z), ifo: inv(dir('foot', 'toes'), AX.z), lt: dir('thigh', 'shin').length(), ls: dir('shin', 'foot').length() };
});
const euler = (out, roll, yaw, pitch) => out.setFromAxisAngle(AX.z, pitch).multiply(_r.setFromAxisAngle(AX.y, yaw)).multiply(_r.setFromAxisAngle(AX.x, roll));

/* ---------- Geometry ---------- */
const bytes = s => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a.buffer; };
const cache = {};
function geometry(kind) {
  if (cache[kind]) return cache[kind];
  const d = B[kind], g = new T.BufferGeometry(), q = new Int16Array(bytes(d.pos)), p = new Float32Array(q.length); for (let i = 0; i < q.length; i++) p[i] = q[i] / 32767 * 1.6;
  g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('skinIndex', new T.BufferAttribute(new Uint8Array(bytes(d.bone)), 4)); g.setAttribute('skinWeight', new T.BufferAttribute(new Uint8Array(bytes(d.wt)), 4, true));
  g.setAttribute('shade', new T.BufferAttribute(new Uint8Array(bytes(d.shade)), 1, true)); g.setIndex(new T.BufferAttribute(new Uint16Array(bytes(d.tri)), 1)); g.computeVertexNormals();
  return cache[kind] = g;
}
/* Where cap, goggles and suit sit on the body, in the body's rest shape. Shared by the live shader and the baked people. */
const REGIONS = `
float capOn(vec3 r){return smoothstep(-.0015,.0015,r.x-(.905-(r.y+.19)*.52))*step(.7,r.x);}
float suitOn(vec3 r){return smoothstep(-.002,.002,.085-r.x+.12*r.y)*smoothstep(-.002,.002,r.x+.40)*step(abs(r.z),.33);}
float strapOn(vec3 r){return smoothstep(.011,.009,abs(r.x-(.846+(r.y+.15)*.17)))*step(.7,r.x)*smoothstep(-.178,-.17,r.y);}
`;
function skinMaterial(u) {
  const m = new T.MeshStandardMaterial({ roughness: .5, envMap: root.Body.env, envMapIntensity: .5 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = 'attribute float shade;varying float vShade;varying vec3 vRest,vW;\n' + REGIONS + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest=position;vShade=shade;transformed+=normal*(suitOn(position)*.007+capOn(position)*.006);')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = 'uniform vec3 uSkin,uCap,uSuit;uniform float t,uWet,uFlush;varying float vShade;varying vec3 vRest,vW;\n' + REGIONS + `
      float hh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float nn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}
      float cau(vec2 p){float a=nn(p*2.1+vec2(t*.55,t*.3)),b=nn(p*2.6-vec2(t*.4,-t*.5));return pow(1.-abs(a-b),9.);}\n` + s.fragmentShader
      .replace('#include <color_fragment>', `
        float cap=capOn(vRest),suit=suitOn(vRest),strap=strapOn(vRest);
        vec3 sk=uSkin*mix(.98,.62,smoothstep(.1,.75,dot(uSkin,vec3(.3,.6,.1))))*mix(vec3(.62,.50,.46),vec3(1.),vShade);
        sk*=.95+.1*nn(vRest.xz*38.+vRest.y*21.);
        sk*=mix(vec3(1.),vec3(1.06,.80,.78),uFlush*.7*smoothstep(.35,.7,vRest.x));
        float face=step(.72,vRest.x)*step(vRest.y,-.1);
        float lips=face*smoothstep(1.,.75,length(vec2((vRest.x-.757)/.012,vRest.z/.030)));sk=mix(sk,sk*vec3(.80,.52,.50),lips*.75);
        float brow=face*smoothstep(1.,.7,length(vec2((vRest.x-.872+abs(vRest.z)*.08)/.007,(abs(vRest.z)-.038)/.026)));sk=mix(sk,sk*.25,brow*.8);
        vec3 fab=uSuit*(.8+.2*vShade)*(1.+.25*smoothstep(.95,1.,sin(vRest.z*60.+vRest.x*8.)));
        vec3 capc=uCap*(.86+.14*vShade);
        diffuseColor.rgb=mix(mix(mix(sk,fab,suit),capc,cap),vec3(.02,.03,.04),strap);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(roughness-.16*uWet+.12*(1.-vShade),.62,suit),.26,cap);')
      .replace('#include <opaque_fragment>', `
        float dep=clamp(-vW.y,0.,3.);
        if(dep>0.){outgoingLight+=diffuseColor.rgb*cau(vW.xz*1.5+vW.y*.5)*.75*smoothstep(0.,.25,dep)*max(0.,normalize(vNormal).y*.5+.6);
          outgoingLight*=mix(vec3(1.),vec3(.62,.92,.98),smoothstep(0.,1.4,dep));outgoingLight=mix(outgoingLight,vec3(.03,.42,.55),.12*smoothstep(0.,1.6,dep));}
        #include <opaque_fragment>`);
  };
  return m;
}

/* ---------- Stroke paths ----------
   Each row: phase, then the wrist (x forward, y up, z out from the midline), the way the elbow points, and the way the palm faces.
   Measured from midway between the shoulders. Underwater pull, exit, recovery, entry. */
const PATHS = {
  Freestyle: [
    [0, .56, .03, .17, 0, .9, .5, -.1, -1, .1], [.1, .68, -.05, .20, 0, .8, .7, -.2, -1, 0], [.21, .58, -.22, .25, .15, .75, .7, -.85, -.5, 0], [.32, .27, -.47, .22, .2, .6, .8, -1, 0, 0],
    [.42, -.06, -.50, .16, 0, .5, .85, -1, .05, 0], [.5, -.38, -.30, .20, -.1, .8, .6, -.9, .4, 0], [.565, -.50, .00, .28, 0, 1, .5, -.2, .2, -1], [.66, -.32, .20, .40, 0, 1, .35, -.5, .2, -.6],
    [.77, .06, .25, .42, 0, 1, .28, -.9, -.2, 0], [.89, .40, .17, .27, 0, 1, .4, -.4, -1, 0]],
  Backstroke: [
    [0, .66, .00, .22, 0, -.4, 1, 0, 0, 1], [.1, .58, -.20, .36, -.1, -1, .3, -.6, -.6, .2], [.22, .27, -.27, .53, -.3, -1, .1, -1, 0, 0], [.34, -.12, -.24, .47, -.3, -1, .3, -1, 0, 0],
    [.45, -.48, -.34, .30, -.1, -.7, .6, -.5, -.9, 0], [.54, -.60, -.08, .25, 0, -.4, 1, 0, 0, -1], [.63, -.46, .34, .24, 0, -.3, 1, 0, 0, -1], [.76, .02, .68, .25, .1, -.2, 1, .1, 0, .6], [.89, .50, .42, .24, 0, -.3, 1, 0, 0, 1]],
  Butterfly: [
    [0, .60, .04, .25, 0, .7, .8, -.1, -1, .2], [.12, .60, -.12, .42, .1, .6, .85, -.4, -.8, .4], [.25, .32, -.38, .36, .2, .5, .9, -1, -.1, 0], [.36, -.04, -.50, .15, 0, .4, .9, -1, 0, 0],
    [.46, -.38, -.30, .24, -.1, .7, .7, -.9, .3, 0], [.54, -.50, .03, .42, 0, .9, .5, -.2, .8, -.4], [.67, -.18, .20, .72, -.3, 1, .1, -.3, .5, -.4], [.80, .28, .20, .64, -.2, 1, .3, -.2, -.6, 0], [.92, .56, .11, .38, 0, .8, .6, -.1, -1, .1]],
  Breaststroke: [
    [0, .69, -.03, .05, 0, .6, .8, 0, -1, 0], [.28, .69, -.04, .06, 0, .6, .8, 0, -1, .1], [.4, .58, -.10, .40, .1, .7, .7, -.3, -.6, .8], [.51, .30, -.28, .43, .3, .6, .8, -1, -.2, -.1], [.6, .20, -.33, .16, 0, -.2, 1, -.4, .1, -1],
    [.68, .27, -.26, .07, -.3, -.7, .7, -.2, .3, -1], [.79, .52, -.10, .05, -.2, -.4, .9, 0, -.6, -.6], [.9, .69, -.03, .05, 0, .5, .8, 0, -1, 0]],
};
function along(path, p, out) {              // periodic Catmull-Rom through the rows
  const n = path.length; p = fr(p); let i = n - 1; while (i > 0 && path[i][0] > p) i--;
  const at = k => path[(k + n) % n], a = at(i), b = at(i + 1), t0 = a[0], t1 = i === n - 1 ? 1 + b[0] : b[0], k = clamp((p - t0) / (t1 - t0), 0, 1), z = at(i - 1), c = at(i + 2), k2 = k * k, k3 = k2 * k;
  for (let j = 1; j < 10; j++) out[j - 1] = .5 * (2 * a[j] + (b[j] - z[j]) * k + (2 * z[j] - 5 * a[j] + 4 * b[j] - c[j]) * k2 + (3 * a[j] - z[j] - 3 * b[j] + c[j]) * k3);
  return out;
}

/* ---------- Swimmer ---------- */
const GOG = {};
class Swimmer {
  constructor(look, kind, time) {
    this.root = new T.Group(); this.u = { uSkin: { value: new T.Color() }, uCap: { value: new T.Color() }, uSuit: { value: new T.Color() }, uWet: { value: 1 }, uFlush: { value: 0 }, t: time || { value: 0 } };
    this.bones = B.bones.map((_, i) => { const b = new T.Bone(); b.position.copy(OFF[i]); return b; }); this.bones.forEach((b, i) => { if (PARENT[i] >= 0) this.bones[PARENT[i]].add(b); });
    this.mesh = new T.SkinnedMesh(geometry(kind || 'full'), skinMaterial(this.u)); this.mesh.frustumCulled = false; this.mesh.add(this.bones[0]);
    this.mesh.bind(new T.Skeleton(this.bones, REST.map(r => new T.Matrix4().makeTranslation(-r.x, -r.y, -r.z))), new T.Matrix4()); this.root.add(this.mesh);
    // Goggles
    const lens = GOG.lens || (GOG.lens = new T.SphereGeometry(1, 14, 10)), glass = GOG.glass || (GOG.glass = new T.MeshStandardMaterial({ color: 0x0a1620, roughness: .08, metalness: .75, envMap: root.Body.env, envMapIntensity: 1.6 }));
    const g = GOG.pair || (GOG.pair = (() => { const m = new T.Object3D(), pos = [], nor = [], idx = []; for (const e of [B.marks.eyeL, B.marks.eyeR]) { m.position.set(e[0], e[1] - .018, e[2] * 1.02).sub(REST[ID.head]); m.scale.set(.0165, .016, .025); m.rotation.x = Math.sign(e[2]) * .28; m.updateMatrix(); const c = lens.clone().applyMatrix4(m.matrix), n = pos.length / 3; pos.push(...c.attributes.position.array); nor.push(...c.attributes.normal.array); for (const i of c.index.array) idx.push(i + n); } const o = new T.BufferGeometry(); o.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); o.setIndex(idx); return o; })());
    this.goggles = new T.Mesh(g, glass); this.bones[ID.head].add(this.goggles);
    this.q = B.bones.map(Q); this.p = B.bones.map(() => V()); this.arms = [0, 1].map(() => ({ to: V(), pole: V(), palm: V(), curl: .15, free: false })); this.legs = [0, 1].map(() => ({ flex: 0, abd: 0, knee: 0, point: 1.3, out: 0, to: null }));
    this.row = new Float32Array(9); this.tired = 0; this.key = null; this.fade = 0; this.was = null; this.snap = B.bones.map(Q); this.snapAt = V(); this.hip = V(); this.hipQ = Q(); this.reset(); this.recolor(look);
  }
  recolor(l) {
    this.u.uSkin.value.set(l.skin); this.u.uCap.value.set(l.cap); this.u.uSuit.value.set(l.suit);
    // Nobody is built quite the same.
    const h = l.build ?? .5; this.mesh.scale.set(mix(.965, 1.035, h), mix(1.05, .97, h), mix(1.04, .98, h));
  }
  reset() {
    Object.assign(this, { hipRoll: 0, hipPitch: 0, hipYaw: 0, chestRoll: 0, chestPitch: 0, chestYaw: 0, headRoll: 0, headPitch: 0, armsWithChest: false }); (this.at || (this.at = V())).set(0, 0, 0);
    for (const l of this.legs) Object.assign(l, { flex: 0, abd: 0, knee: 0, point: 1.3, out: 0, to: null }); for (const a of this.arms) { a.curl = .15; a.hd = null; a.abs = false; }
  }
  /* Hand target for arm i, in lane space from between the shoulders. z grows away from the midline on that arm's side. */
  arm(i, x, y, z, px, py, pz, mx, my, mz) { const a = this.arms[i], s = SIDES[i].s * (this.supine ? -1 : 1); a.to.set(x, y, z * s); a.pole.set(px, py, pz * s); a.palm.set(mx, my, mz * s); }
  /* The same, but at a fixed spot in the lane, such as the edge of the block. */
  grip(i, x, y, z, ...v) { this.arm(i, x, y, z, ...v); this.arms[i].abs = true; }
  both(...v) { this.arm(0, ...v); this.arm(1, ...v); }
  leg(i, flex, knee, abd, point, out) { Object.assign(this.legs[i], { flex, knee, abd: abd || 0, point: point ?? 1.3, out: out || 0, to: null }); }

  /* Turn the targets into bone rotations. */
  solve() {
    const q = this.q, p = this.p, set = (i, f) => { const k = PARENT[i]; p[i].copy(OFF[i]); if (k >= 0) p[i].applyQuaternion(q[k]).add(p[k]); if (f) f(q[i]); };
    set(ID.hips, o => euler(o, this.hipRoll, this.hipYaw, this.hipPitch)); p[0].copy(this.at);
    [['spine1', .3], ['spine2', .65], ['chest', 1]].forEach(([n, k]) => set(ID[n], o => euler(o, mix(this.hipRoll, this.chestRoll, k), mix(this.hipYaw, this.chestYaw, k), mix(this.hipPitch, this.chestPitch, k))));
    const chest = q[ID.chest];
    set(ID.neck, o => euler(o, mix(this.chestRoll, this.headRoll, .45), this.chestYaw * .5, mix(this.chestPitch, this.headPitch, .45))); set(ID.head, o => euler(o, this.headRoll, 0, this.headPitch));
    // Midpoint of the shoulders
    const mid = _d.copy(REST[ID.armL]).add(REST[ID.armR]).multiplyScalar(.5).sub(REST[ID.chest]).applyQuaternion(chest).add(p[ID.chest]).clone();
    for (let i = 0; i < 2; i++) {
      const S = SIDES[i], a = this.arms[i], I = S.id, H = a.to.clone(), pole = a.pole.clone(), palm = a.palm.clone();
      if (this.armsWithChest) { H.applyQuaternion(chest); pole.applyQuaternion(chest); palm.applyQuaternion(chest); } if (!a.abs) H.add(mid);
      // The shoulder blade follows the arm up.
      set(I.clav); q[I.clav].copy(chest); const sh = OFF[I.delt].clone().applyQuaternion(chest).add(p[I.clav]), want = H.clone().sub(sh).normalize(), rest = S.u.clone().applyQuaternion(chest);
      q[I.clav].premultiply(_q.setFromUnitVectors(rest, want)); q[I.clav].slerp(chest, 1 - .24 - .2 * ease(.2, .95, want.dot(_f.set(1, 0, 0).applyQuaternion(chest))));
      set(I.delt); const s = p[I.delt], d = H.clone().sub(s), len = clamp(d.length(), .16, (S.lu + S.lf) * .997); d.normalize();
      const e = pole.addScaledVector(d, -pole.dot(d)).normalize(), ca = clamp((S.lu * S.lu + len * len - S.lf * S.lf) / (2 * S.lu * len), -1, 1), sa = Math.sqrt(1 - ca * ca);
      const ud = d.clone().multiplyScalar(ca).addScaledVector(e, sa), el = s.clone().addScaledVector(ud, S.lu), wr = s.clone().addScaledVector(d, len), fd = wr.sub(el).normalize(), hinge = e.clone().cross(d);
      frame(q[I.arm], ud, hinge).multiply(S.iu); q[I.delt].copy(q[I.clav]).slerp(q[I.arm], .55); p[I.arm].copy(s);
      set(I.fore, o => frame(o, fd, hinge).multiply(S.if));
      const hd = a.hd ? _e.copy(a.hd).setZ(a.hd.z * S.s).normalize().lerp(fd, .4).normalize().clone() : fd; const hq = frame(Q(), hd, palm).multiply(S.ih);
      set(I.twist, o => o.copy(q[I.fore]).slerp(hq, .55)); set(I.hand, o => o.copy(hq)); set(I.fing, o => o.copy(hq).multiply(_q.setFromAxisAngle(_e.set(...FINGER[i]), a.curl)));
      const l = this.legs[i];
      if (l.to) {
        set(I.thigh); const d2 = l.to.clone().sub(p[I.thigh]), n = clamp(d2.length(), .3, (S.lt + S.ls) * .999); d2.normalize(); const e2 = l.pole.clone().addScaledVector(d2, -l.pole.dot(d2)).normalize(), c = clamp((S.lt * S.lt + n * n - S.ls * S.ls) / (2 * S.lt * n), -1, 1), t = d2.clone().multiplyScalar(c).addScaledVector(e2, Math.sqrt(1 - c * c));
        const kn = p[I.thigh].clone().addScaledVector(t, S.lt), sd = p[I.thigh].clone().addScaledVector(d2, n).sub(kn).normalize(), hg = d2.clone().cross(e2).negate(); if (hg.lengthSq() < 1e-6) hg.set(0, 0, 1);
        hg.negate(); frame(q[I.thigh], t, hg).multiply(S.it); set(I.shin, o => frame(o, sd, hg).multiply(S.is)); set(I.foot, o => frame(o, l.toe, hg).multiply(S.ifo)); set(I.toes, o => o.copy(q[I.foot]).multiply(_q.setFromAxisAngle(AX.z, l.bend || 0)));
      } else {
        const tw = S.s * l.out;
        set(I.thigh, o => o.copy(q[0]).multiply(_q.setFromAxisAngle(AX.y, S.s * l.abd)).multiply(_q.setFromAxisAngle(AX.z, l.flex)).multiply(_q.setFromAxisAngle(AX.x, tw)));
        set(I.shin, o => o.copy(q[I.thigh]).multiply(_q.setFromAxisAngle(AX.z, -l.knee))); set(I.foot, o => o.copy(q[I.shin]).multiply(_q.setFromAxisAngle(AX.x, tw * .6)).multiply(_q.setFromAxisAngle(AX.z, -l.point))); set(I.toes, o => o.copy(q[I.foot]).multiply(_q.setFromAxisAngle(AX.z, -l.point * .12)));
      }
    }
    this.bones.forEach((b, i) => { if (PARENT[i] < 0) { b.quaternion.copy(q[i]); b.position.copy(p[i]); } else b.quaternion.copy(q[PARENT[i]]).invert().multiply(q[i]); });
  }

  /* Say which movement this is. A change from the last one is blended rather than cut. */
  move(key, secs) { if (key === this.key) return; this.key = key; if (this.was) { this.was = null; this.bones.forEach((b, i) => this.snap[i].copy(b.quaternion)); this.snap[0].copy(this.hipQ); this.snapAt.copy(this.hip); this.fade = this.fadeFor = secs ?? .22; } }
  cut() { this.key = null; this.was = null; this.fade = 0; }
  update(dt) {
    this.solve(); const b = this.bones[0], r = this.root; this.hipQ.copy(r.quaternion).multiply(b.quaternion); this.hip.copy(b.position).applyQuaternion(r.quaternion).add(r.position);
    this.fade = Math.max(0, this.fade - dt);
    if (this.fade > 0) {
      const k = ease(0, 1, this.fade / this.fadeFor); for (let i = 1; i < this.bones.length; i++) this.bones[i].quaternion.slerp(this.snap[i], k);
      this.hipQ.slerp(this.snap[0], k); this.hip.lerp(this.snapAt, k); _q.copy(r.quaternion).invert(); b.quaternion.copy(_q).multiply(this.hipQ); b.position.copy(this.hip).sub(r.position).applyQuaternion(_q);
    }
    this.was = this.key;
  }

  /* ---------- In the water ---------- */
  streamline(amp, t, roll, tilt) {
    const w = t, wave = k => Math.sin(w - k) * amp; this.reset(); this.armsWithChest = true; this.supine = false;
    this.hipRoll = this.chestRoll = this.headRoll = roll || 0; this.chestPitch = .07 * wave(0); this.hipPitch = .16 * wave(1.1); this.headPitch = this.chestPitch - .05; this.at.y = .05 * wave(.2); if (tilt) { this.chestPitch += tilt; this.hipPitch += tilt; this.headPitch += tilt; }
    for (let i = 0; i < 2; i++) { this.arm(i, .80, .02 + i * .025, .015, 0, .5, .9, 0, -1, 0); this.leg(i, .20 * wave(2.0) + .03 * amp, amp * (.28 + .42 * Math.sin(w - 3.2)), .0, 1.35); this.legs[i].abd = -.07; }
  }
  /* cyc counts arm cycles. tired 0..1: the stroke shortens, elbows drop, hips sink, the kick dies and the head comes up. */
  stroke(name, cyc, breathe) {
    const f = this.tired, w = 2 * PI * cyc, P = PATHS[name], r = this.row; this.reset(); this.supine = name === 'Backstroke';
    const hand = (i, p) => { along(P, p, r); const pull = bump(fr(p), .1, .5), rec = bump(fr(p), .54, 1); this.arm(i, (r[0] + .15 * ease(.32, .66, r[0])) * (1 - .14 * f), r[1] + .10 * f * pull - .07 * f * rec, r[2] + .05 * f * rec, r[3], r[4] - f * 1.0 * pull - .5 * f * rec, r[5], r[6], r[7], r[8]); this.arms[i].curl = .1 + .35 * rec; };
    if (name === 'Freestyle' || name === 'Backstroke') {
      const back = this.supine, turn = Math.cos(w - (back ? .5 : .75)), base = back ? PI : 0, sg = back ? 1 : -1;       // arm 0 is the left
      this.chestRoll = base + sg * turn * (back ? .62 : .72) * (1 - .15 * f); this.hipRoll = base + sg * turn * .5 * (1 + .1 * f); this.chestYaw = .05 * Math.sin(w) * (1 + 2 * f); this.hipYaw = -this.chestYaw;
      this.chestPitch = .03 + .05 * f; this.hipPitch = .02 + .16 * f; this.headRoll = base; this.headPitch = back ? -.12 : .16 + .22 * f; this.at.y = -.05 * f;
      for (let i = 0; i < 2; i++) {
        hand(i, cyc + i * .5); const k = w * 3 + i * PI, amp = 1 - .55 * f;
        if (!back && this.arms[i].to.y > .1) this.arms[i].hd = V(.75, -.65, 0);
        this.leg(i, (Math.sin(k) * .20 + .03) * amp, (.14 + .20 * Math.max(0, Math.sin(k - 1.25))) * (amp + .5 * f), -.03, 1.35, back ? 0 : -.12);
      }
      if (!back && breathe) { const p = fr(cyc + .5), b = ease(.38, .52, p) * (1 - ease(.74, .92, p)); this.headRoll = -b * (1.15 + .2 * f); this.headPitch += .06 * b; }
    } else if (name === 'Butterfly') {
      const p = fr(cyc), up = bump(p, .30, .82), press = bump(fr(p + .12), .0, .42), k = 2 * w + .5;
      this.chestPitch = .36 * up - .26 * press + .08 * f; this.hipPitch = .15 * Math.sin(w - .4) - .05 + .16 * f; this.at.y = .07 * press - .07 * up * (.4 + f) + .02; this.headPitch = breathe ? .62 * bump(p, .30, .72) - .22 * press : .1 * up - .15 * press; this.headPitch += this.chestPitch * .4;
      for (let i = 0; i < 2; i++) { hand(i, p); this.leg(i, (.17 * Math.sin(k) + .02) * (1 - .4 * f), (.32 + .42 * Math.sin(k - 1.3)) * (1 - .35 * f), -.04, 1.35, -.1); }
    } else {
      const p = fr(cyc), up = bump(p, .38, .84), draw = ease(.50, .69, p) * (1 - ease(.71, .86, p)), snap = bump(p, .69, .88), amp = 1 - .25 * f;
      this.chestPitch = .62 * up * amp + .03; this.hipPitch = .18 * up + .10 * f; this.at.y = -.02 * up; this.headPitch = .42 * up + .05 - .12 * bump(p, .85, 1.1);
      for (let i = 0; i < 2; i++) { hand(i, p); this.leg(i, .72 * draw * amp + .02, 2.25 * draw * amp + .03, .30 * draw + .34 * snap, mix(1.35, .05, ease(.55, .68, p) * (1 - ease(.80, .9, p))), 1.05 * draw + .5 * snap); }
    }
  }
  /* k: 0..1, chin tucked to toes over. Leaves the swimmer on their back with their feet on the wall. */
  flip(k, onBack) {
    this.reset(); this.supine = false; this.armsWithChest = true; const r = onBack ? PI * (1 - ease(0, .3, k)) : 0, turn = ease(.12, 1, k), tuck = bump(k, .1, 1.05);
    this.hipPitch = -PI * turn + .3 * tuck; this.chestPitch = -PI * ease(0, .82, k) - .25 * tuck; this.headPitch = this.chestPitch - .55 * tuck; this.hipRoll = this.chestRoll = this.headRoll = r; this.at.set(-.28 * tuck, -.12 * tuck, 0);
    for (let i = 0; i < 2; i++) { this.arm(i, mix(-.62, .66, ease(.35, 1, k)), -.22 * tuck, mix(.26, .06, k), 0, .4, 1, 0, -1, 0); this.leg(i, 1.75 * tuck + .9 * ease(.7, 1, k), 1.9 * tuck + 1.2 * ease(.75, 1, k), .06, 1.2 - ease(.6, 1, k)); }
  }
  /* Pushing off, k 0..1. face: 0 on the front, PI on the back. Feet stay planted at `wall` behind the hips. */
  pushOff(k, roll) {
    this.streamline(0, 0, roll); const b = 1 - ease(.1, 1, k);
    for (let i = 0; i < 2; i++) { this.leg(i, 1.5 * b, 1.9 * b, .03, mix(1.35, .1, b)); this.arms[i].to.x = mix(.45, .70, 1 - b); }
  }
  /* Breaststroke's one long pull underwater. k 0..1 from the push to the surface. */
  pullout(k, t) {
    this.streamline(.5 * bump(k, .2, .5), t, 0); const down = ease(.22, .46, k) * (1 - ease(.66, .9, k)), wide = bump(k, .2, .44), kick = ease(.68, .82, k) * (1 - ease(.84, .95, k));
    if (down > 0) for (let i = 0; i < 2; i++) { this.arm(i, mix(.80, -.52, down), .02 - .22 * wide - .14 * bump(k, .66, .9), mix(.02, .20, down) + .28 * wide - .1 * bump(k, .66, .9), 0, .4, 1, mix(0, -1, wide), -1 + wide, 0); this.leg(i, .7 * kick, 2.1 * kick, .28 * kick, mix(1.35, .1, kick), kick); }
  }
  /* Last reach for the wall, `far` in front of the hips. */
  reach(name, cyc, far) {
    this.stroke(name, cyc, 0); const two = name === 'Breaststroke' || name === 'Butterfly';
    if (!two) { this.headRoll = this.supine ? PI : 0; if (this.supine) { this.chestRoll = PI + .5; this.hipRoll = PI + .3; } else { this.chestRoll = -.6; this.hipRoll = -.35; } }
    for (let i = 0; i < 2; i++) { if (i && !two) { this.arm(i, -.45, this.supine ? -.05 : -.12, .22, 0, this.supine ? -.3 : .5, 1, 0, 0, -1); continue; } this.grip(i, far - .16, two ? .02 : -.06, .16, 0, this.supine ? -.5 : .5, .8, .3, -1, 0); }
  }

  /* ---------- At the wall ---------- the wall is x = 0 and the pool is behind, at x < 0 */
  /* Hands touch, knees come under, one arm goes back and the other over the top. */
  openTurn(k) {
    this.reset(); this.supine = false; const body = PI * ease(.12, .95, k), lean = bump(k, .1, .9);
    this.at.set(mix(-1.32, -.62, ease(0, .55, k)), -.06 - .16 * lean, 0); this.hipPitch = body + .15 * lean; this.chestPitch = PI * ease(.2, 1, k) + .1 * (1 - k); this.headPitch = this.chestPitch + .25 * lean;
    this.hipRoll = -1.25 * ease(.2, .9, k); this.chestRoll = -1.25 * ease(.15, .9, k); this.headRoll = -.9 * ease(.2, .9, k);
    for (let i = 0; i < 2; i++) {
      if (k < (i ? .52 : .24)) this.grip(i, -.07, .05, .18, -.2, .3, 1, .5, -1, 0); else if (i) this.arm(i, -.45, mix(.45, .02, ease(.52, .9, k)), .10, .2, 1, .3, -.6, -.5, 0); else this.arm(i, -.45, mix(-.32, -.02, ease(.3, .9, k)), .10, 0, -.4, 1, -.6, -.5, 0);
      if (i ? k >= .52 : k >= .24) this.arms[i].to.z *= -1 + 2 * (1 - ease(.5, .95, k));
      const up = ease(0, .5, k); this.leg(i, 1.5 * up, 1.9 * up, .06, mix(1.3, .1, up));
    }
  }
  /* The race is over. mood 1 celebrating, 0 hanging on. */
  finished(t, mood) {
    const pant = Math.sin(t * (5 + this.tired * 2)), sag = this.tired * (mood ? .3 : 1); this.reset(); this.supine = false; this.at.set(-.50, -.62 + .02 * pant, 0); this.hipPitch = 1.42; this.chestPitch = mix(1.5, 1.22, sag) + .05 * pant; this.headPitch = mood ? 1.85 : mix(1.5, .75, sag) + .08 * pant;
    for (let i = 0; i < 2; i++) this.leg(i, .3 + .22 * Math.sin(t * 2.6 + i * PI), .5 + .25 * Math.sin(t * 2.6 + i * PI + 1), .12, .9);
    this.grip(0, -.03, .24, .24, -.3, -.6, 1, .2, -1, 0); this.arms[0].curl = .7;
    if (mood) { const p = Math.sin(t * 8); this.arm(1, .10, .46 + .10 * p, .30, -.1, -.3, 1, 1, 0, 0); this.arms[1].curl = 1.5; } else { this.grip(1, -.03, .24, .24, -.3, -.6, 1, .2, -1, 0); this.arms[1].curl = .7; }
  }
  /* Out of the pool after a relay leg. k 0..1 presses up over the edge, 1..2 gets the feet under. deck is its height. */
  climb(k, deck) {
    const up = ease(0, 1, k), st = ease(1, 2, k); this.reset(); this.supine = false; this.at.set(mix(mix(-.42, -.14, up), .42, st), mix(mix(-.55, deck + .42, up), deck + .92, st), 0); this.hipPitch = mix(mix(1.4, 1.15, up), .85, st); this.chestPitch = mix(mix(1.35, .75, up), .45, st); this.headPitch = this.chestPitch + .2;
    for (let i = 0; i < 2; i++) { this.leg(i, .15, .35, .06, .9); this.grip(i, mix(.06, .62, st), deck + mix(.05, .55, st), .27, -.6, mix(.2, .4, up), .8, 0, -1, 0); }
    const foot = (i, x, y) => { const l = this.legs[i]; l.to = V(x, y, SIDES[i].s * .14); l.pole = V(1, .3, SIDES[i].s * .3); l.toe = V(1, -.32, 0); l.bend = 0; }; if (k > 1) foot(1, mix(.05, .40, st), deck + .085 + .15 * bump(k, 1, 1.5)); if (k > 1.4) foot(0, mix(-.1, .30, ease(1.4, 1.9, k)), deck + .085 + .12 * bump(k, 1.4, 1.9));
  }
  /* p is the stride, in radians. Feet at y = 0. */
  walk(p) {
    this.reset(); this.supine = false; this.at.set(-.05, 1.08 + .02 * Math.cos(2 * p), 0); this.hipPitch = 1.48; this.chestPitch = 1.32; this.headPitch = 1.1;
    const step = q => [-.05 + .26 * Math.sin(q), .09 + .10 * Math.max(0, Math.cos(q)), 1, -.4]; this.feet(step(p), step(p + PI), .11); for (let i = 0; i < 2; i++) this.arm(i, .02 - .16 * Math.sin(p + i * PI), -.60, .27, -1, .1, .4, 0, 0, -1);
  }
  /* Bent over, hands on knees, getting their breath. Feet at y = 0. */
  spent(t) {
    const pant = Math.sin(t * 5.2); this.reset(); this.supine = false; this.at.set(-.22, .97, 0); this.hipPitch = .62; this.chestPitch = .18 + .05 * pant; this.headPitch = -.2 + .09 * pant; this.feet([-.10, .085], [-.02, .085], .17);
    for (let i = 0; i < 2; i++) { this.grip(i, .20, .61, .17, -.4, .3, 1, -.3, -1, 0); this.arms[i].curl = .5; }
  }

  /* ---------- On the block ---------- the block's front edge is x = 0, its top is y = 0 */
  feet(back, front, spread) {
    for (let i = 0; i < 2; i++) { const l = this.legs[i], f = i ? front : back, s = SIDES[i].s; l.to = V(f[0], f[1], s * (spread || .13)); l.pole = V(1, .15, s * .12); l.toe = V(f[2] ?? 1, f[3] ?? -.42, 0); l.bend = f[4] || 0; }
  }
  /* crouch 0 standing loose, 1 folded into a track start. excite pumps a fist. */
  stand(crouch, t, excite) {
    const c = ease(0, 1, crouch), sway = Math.sin(t * 1.3) * .02 * (1 - c), loose = (1 - c) * (.5 + .5 * Math.sin(t * 9)); this.reset(); this.supine = false; this.hipPitch = mix(1.5, -.42, c); this.chestPitch = mix(1.46, -.98, c) + sway; this.headPitch = mix(1.5, -1.35, c);
    this.at.set(mix(-.32, -.22, c) + sway, mix(1.10, .90, c), 0); this.feet([mix(-.32, -.62, c), mix(.10, .20, c), .8, mix(-.3, -.75, c), .3 * c], [mix(-.32, -.17, c), .10], .13);
    for (let i = 0; i < 2; i++) { if (c > .55) this.grip(i, .045, .03, .23, -.7, .5, .7, -1, -.2, 0); else if (excite) { this.arm(i, .22 + .05 * Math.sin(t * 7 + i), .30 + .16 * Math.sin(t * 7 + i * 1.5), .30, -.2, -.6, .8, 0, 0, -1); } else this.arm(i, mix(-.02, .25, c / .55), -.62 + .02 * loose, .30, -1, .1, .5, 0, 0, -1); this.arms[i].curl = mix(excite ? 1.4 : .4, 1.3, c); }
  }
  /* The next swimmer in a relay, k 0..1: arms point at the swimmer coming in, then swing up, back and through as they step. */
  relayReady(k, t) {
    const wind = ease(0, 1, k); this.reset(); this.supine = false; const sway = .015 * Math.sin(t * 2), low = mix(.35, 1, bump(k, 0, 1.25)); this.hipPitch = mix(.62, .32, wind); this.chestPitch = mix(.15, -.05, low); this.headPitch = mix(.05, .25, wind);
    this.at.set(mix(-.42, -.04, ease(.3, 1, k)) + sway, mix(.98, .80, low), 0); this.feet([mix(-.55, -.17, ease(.15, .6, k)), .10 + .16 * bump(k, .15, .6)], [-.17, .10], .13);
    const a = -.75 + (2 * PI - .15) * ease(.12, 1, k); for (let i = 0; i < 2; i++) this.arm(i, Math.cos(a) * .62, Math.sin(a) * .62, mix(.10, .28, bump(k, .1, .9)), 0, -.2, 1, -Math.sin(a) * .2, -1, -.3);
  }
  /* Off the block: hips drive forward over planted feet until the legs are straight. */
  drive(k, relay) {
    const g = k * k * .6 + k * .4; this.reset(); this.supine = false; this.at.set(mix(relay ? -.04 : -.22, .55, g), mix(relay ? .84 : .90, .80, g), 0); this.hipPitch = mix(relay ? .32 : -.42, .72, g); this.chestPitch = mix(relay ? 0 : -.98, .22, ease(0, .9, k)); this.headPitch = mix(relay ? .25 : -1.35, .35, ease(.1, .9, k));
    const lift = ease(.35, 1, k); this.feet([mix(relay ? -.17 : -.62, relay ? -.14 : -.40, lift), mix(relay ? .10 : .20, relay ? .17 : .42, lift), 1, mix(-.75, -1.6, lift), .4], [mix(-.17, -.13, lift), mix(.10, .18, lift), 1, mix(-.42, -1.6, lift), .7 * lift], .13);
    const a = mix(relay ? -.9 : -1.6, .12, ease(relay ? 0 : .1, 1, k)); for (let i = 0; i < 2; i++) this.arm(i, Math.cos(a) * .66, Math.sin(a) * .66, mix(.24, .10, k), 0, .4, .9, Math.sin(a), -Math.cos(a), 0);
  }
  /* k 0..1 from the toes leaving the block to the hips reaching the water. */
  dive(k) {
    this.reset(); this.supine = false; const drop = ease(.22, 1, k), pike = bump(k, .12, .8); this.armsWithChest = false;
    this.chestPitch = mix(mix(.22, .12, ease(0, .3, k)), -.74, drop); this.hipPitch = mix(mix(.72, .30, ease(0, .4, k)), -.62, ease(.34, 1.05, k)) - .12 * pike; this.headPitch = this.chestPitch - .25 * ease(.1, .45, k) + .13 * (1 - ease(0, .3, k));
    const a = this.chestPitch; for (let i = 0; i < 2; i++) { this.arm(i, Math.cos(a) * .78, Math.sin(a) * .78, mix(.10, .015, ease(0, .3, k)), 0, .5, .9, Math.sin(a), -Math.cos(a), 0); this.leg(i, .02 + .22 * pike, .12 * (1 - ease(0, .3, k)), -.05 * ease(0, .4, k), 1.35); }
  }
  /* ---------- Backstroke start ---------- the wall is x = 0 and the pool is ahead. Hands on the bar, feet on the wall. */
  backSet(crouch, t) {
    this.reset(); this.supine = true; this.hipRoll = this.chestRoll = this.headRoll = PI; this.hipPitch = mix(1.05, 1.28, crouch); this.chestPitch = mix(1.15, 1.42, crouch); this.headPitch = mix(1.4, 1.9, crouch); this.at.set(mix(.80, .66, crouch), mix(-.34, -.08, crouch) + .01 * Math.sin(t * 2), 0);
    for (let i = 0; i < 2; i++) { this.grip(i, .10, .52, .24, .1, -.9, .7, 0, -1, 0); this.arms[i].curl = 1.3; this.leg(i, 1.72, 1.95, .1, .35); }
  }
  /* Throwing the head and arms back over the water, feet still on the wall. */
  backDrive(k) {
    this.reset(); this.supine = true; const g = ease(0, 1, k); this.hipRoll = this.chestRoll = this.headRoll = PI; this.hipPitch = mix(1.28, .32, g); this.chestPitch = mix(1.42, .22, g); this.headPitch = this.chestPitch - .3 * g + .48 * (1 - g); this.at.set(mix(.66, 1.10, g), mix(-.08, .30, g), 0);
    const a = mix(PI * .8, .3, ease(.05, 1, k)); for (let i = 0; i < 2; i++) { this.arm(i, Math.cos(a) * .66, Math.sin(a) * .66, .16 + .35 * Math.sin(PI * g), 0, -.3, 1, 0, 1, 0); this.leg(i, 1.72 * (1 - g), 1.95 * (1 - g), .05, mix(.35, 1.2, g)); }
  }
  backDive(k) {
    this.reset(); this.supine = true; const arch = bump(k, .0, 1); this.hipRoll = this.chestRoll = this.headRoll = PI; this.chestPitch = mix(.22, -.42, ease(0, .85, k)); this.hipPitch = mix(.32, -.28, ease(.2, 1, k)) + .22 * arch; this.headPitch = this.chestPitch - .3 * (1 - k); const a = this.chestPitch - .05;
    for (let i = 0; i < 2; i++) { this.arm(i, Math.cos(a) * .78, Math.sin(a) * .78, mix(.14, .015, ease(0, .4, k)), 0, -.4, 1, 0, 1, 0); this.leg(i, -.18 * arch, .2 * arch, -.05, 1.35); }
  }
}
/* Fingers curl toward the palm, about the line of the knuckles. */
const FINGER = SIDES.map((S, i) => { const a = V(...B.marks.pinkyL).sub(V(...B.marks.indexL)).normalize(); if (i) a.z *= -1; const h = REST[S.id.fing].clone().sub(REST[S.id.hand]).normalize(); const n = a.clone().cross(h), test = h.clone().applyAxisAngle(a, .3).sub(h); const palm = h.clone().cross(a); if (palm.x > 0) palm.negate(); return (test.dot(palm) > 0 ? a : a.negate()).toArray(); });

/* A still figure for the crowd and the deck: pose a swimmer, freeze the skin, keep the rest shape so clothes know where they go. */
function statue(kind, pose) {
  const s = new Swimmer({ skin: 0xffffff, cap: 0xffffff, suit: 0xffffff }, kind); s.recolor({ skin: 0xffffff, cap: 0xffffff, suit: 0xffffff }); pose(s); s.solve(); s.mesh.scale.setScalar(1); s.root.updateMatrixWorld(true); s.mesh.skeleton.update();
  const g = geometry(kind), n = g.attributes.position.count, out = new Float32Array(n * 3), v = V(), nr = V(), rest = g.attributes.position; for (let i = 0; i < n; i++) { v.fromBufferAttribute(rest, i); nr.fromBufferAttribute(g.attributes.normal, i); const arm = Math.abs(v.z) > .37 && v.x < .62; if (v.x < .66 && v.x > -1 && !arm) v.addScaledVector(nr, v.x > -.03 ? .024 : .02);        // clothes hang off the body
    s.mesh.applyBoneTransform(i, v); v.toArray(out, i * 3); }
  const r = new T.BufferGeometry(); r.setAttribute('position', new T.BufferAttribute(out, 3)); r.setAttribute('rest', rest); r.setIndex(g.index); r.computeVertexNormals(); return r;
}
Object.assign(root.Body, { Swimmer, statue, ease, bump });
})(typeof self !== 'undefined' ? self : this);
