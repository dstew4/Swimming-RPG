/* The pool, the crowd, the water and the swimmers. Reads race state; never changes it. */
(function (root) {
'use strict';
const T = THREE, PI = Math.PI, clamp = Sim.clamp;
const bump = (p, a, b) => (p <= a || p >= b ? 0 : Math.sin(PI * (p - a) / (b - a)));
const mix = (a, b, k) => a + (b - a) * k;
const laneZ = lane => (lane - 4.5) * 2.5;

const NOISE = `
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float caustic(vec2 p,float t){float c=0.;
 for(int i=0;i<3;i++){p+=vec2(noise(p*1.1+t*.35),noise(p*1.1-t*.3+7.))*1.1;
 c+=pow(1.-abs(noise(p*1.5+float(i)*3.1+t*.2)*2.-1.),7.);}return c/3.;}`;

/* ---------- Swimmer ---------- */
const GEO = {};
function geo(key, make) { return GEO[key] || (GEO[key] = make()); }
class Swimmer {
  constructor(look) {
    this.root = new T.Group();
    this.body = new T.Group(); this.root.add(this.body);
    this.skin = new T.MeshStandardMaterial({ color: look.skin, roughness: .45 });
    this.cap = new T.MeshStandardMaterial({ color: look.cap, roughness: .3 });
    this.suit = new T.MeshStandardMaterial({ color: look.suit, roughness: .6 });
    const dark = new T.MeshStandardMaterial({ color: 0x0b1a22, roughness: .1, metalness: .4 });
    const add = (parent, g, m, x, y, z, sx, sy, sz) => {
      const o = new T.Mesh(g, m); o.position.set(x || 0, y || 0, z || 0);
      if (sx) o.scale.set(sx, sy, sz); parent.add(o); return o;
    };
    const limb = (len, r0, r1) => geo('l' + len + r0, () => {
      const g = new T.CylinderGeometry(r0, r1, len, 10, 1); g.rotateZ(PI / 2); g.translate(len / 2, 0, 0); return g;
    });
    const ball = geo('ball', () => new T.SphereGeometry(1, 16, 12));
    // Torso: shoulders at +x, hips at the origin side.
    add(this.body, ball, this.skin, .2, 0, 0, .34, .15, .25);
    add(this.body, ball, this.skin, .0, 0, 0, .36, .125, .18);
    add(this.body, ball, this.suit, -.26, 0, 0, .2, .13, .18);
    this.head = new T.Group(); this.head.position.set(.52, .02, 0); this.body.add(this.head);
    add(this.head, ball, this.skin, .06, 0, 0, .14, .115, .1);
    add(this.head, ball, this.cap, .075, .025, 0, .142, .118, .108);
    add(this.head, ball, dark, .11, -.075, .045, .035, .03, .035);
    add(this.head, ball, dark, .11, -.075, -.045, .035, .03, .035);
    this.arms = []; this.legs = [];
    for (const s of [-1, 1]) {
      const sh = new T.Group(); sh.position.set(.34, 0, s * .2); sh.rotation.order = 'ZYX'; this.body.add(sh);
      add(sh, ball, this.skin, 0, 0, 0, .085, .08, .08);
      add(sh, limb(.32, .05, .064), this.skin);
      const el = new T.Group(); el.position.x = .32; sh.add(el);
      add(el, ball, this.skin, 0, 0, 0, .05, .05, .05);
      add(el, limb(.28, .036, .048), this.skin);
      add(el, ball, this.skin, .36, 0, 0, .1, .022, .05);
      this.arms.push({ sh, el, s });
      const hip = new T.Group(); hip.position.set(-.34, 0, s * .09); hip.rotation.order = 'ZYX'; this.body.add(hip);
      const thigh = new T.Group(); thigh.rotation.y = PI; hip.add(thigh);
      add(thigh, limb(.24, .083, .1), this.suit); add(thigh, limb(.46, .058, .09), this.skin);
      const kn = new T.Group(); kn.position.x = -.45; hip.add(kn);
      const shin = new T.Group(); shin.rotation.y = PI; kn.add(shin);
      add(shin, ball, this.skin, 0, 0, 0, .062, .062, .062);
      add(shin, limb(.42, .036, .06), this.skin);
      const ft = new T.Group(); ft.position.x = -.43; kn.add(ft);
      add(ft, ball, this.skin, -.1, -.01, 0, .13, .03, .05);
      this.legs.push({ hip, kn, ft, s });
    }
    this.body.scale.setScalar(1.18);
    this.breath = 0;
  }
  recolor(l) { this.skin.color.set(l.skin); this.cap.color.set(l.cap); this.suit.color.set(l.suit); }
  arm(i, th, ab, el, ely) { const a = this.arms[i]; a.sh.rotation.set(0, -a.s * ab, th); a.el.rotation.set(0, (ely || 0) * a.s, el); }
  leg(i, hip, knee, ab, foot) { const l = this.legs[i]; l.hip.rotation.set(0, l.s * (ab || 0), hip); l.kn.rotation.z = knee; l.ft.rotation.z = foot || 0; }
  pose(roll, pitch, y) { this.body.rotation.set(roll, 0, pitch); this.body.position.y = y; this.head.rotation.set(0, 0, 0); }

  stand(crouch) {                         // on the block, folded over to grip the edge
    const p = mix(.95, -.75, crouch);
    this.pose(0, p, mix(1.02, .84, crouch));
    for (let i = 0; i < 2; i++) {
      const front = i ? .22 : -.22;
      this.leg(i, mix(PI / 2 - p, 2.0 - p + front, crouch), mix(0, -1.0 - front, crouch), 0, -1.5);
      this.arm(i, mix(-PI + .2, -PI / 2 - p - .1, crouch), .05, .05);
    }
    this.head.rotation.z = mix(-.9, -.4, crouch);
  }
  wallHold() {                            // backstroke start
    this.pose(PI, -.9, .1);
    for (let i = 0; i < 2; i++) { this.leg(i, -1.9, 2.0, .1); this.arm(i, .3, .1, .3); }
  }
  streamline(t, amp, roll) {
    const k = Math.sin(t * 15);
    this.pose(roll || 0, k * .07 * amp, 0);
    for (let i = 0; i < 2; i++) { this.arm(i, .06 + k * -.05 * amp, -.24, 0); this.leg(i, (k * .34 + .05) * amp, (-.3 - Math.sin(t * 15 - 1) * .4) * amp, -.05); }
  }
  tuck(k, roll) {                         // k 0..1 through the somersault
    this.pose(roll || 0, -k * PI, -.25 * Math.sin(k * PI));
    const b = Math.sin(k * PI);
    for (let i = 0; i < 2; i++) { this.leg(i, 2.1 * b, -2.1 * b); this.arm(i, -PI + PI * k, .1, -.6 * b); }
  }
  stroke(name, cyc, t, breathe) {
    const w = 2 * PI * cyc, fr = x => x - Math.floor(x);
    if (name === 'Freestyle' || name === 'Backstroke') {
      const back = name === 'Backstroke', sway = Math.sin(w);
      this.pose(back ? PI + sway * .38 : -sway * .5, .03, -.02);
      for (let i = 0; i < 2; i++) {
        const p = fr(cyc + i * .5);
        if (back) this.arm(i, 2 * PI * p, .12 + .1 * bump(p, 0, .5), .9 * bump(p, .08, .45));
        else this.arm(i, -2 * PI * p, .04 + .3 * bump(p, .5, 1), -1.0 * bump(p, .04, .46) - 1.5 * bump(p, .54, .98));
        const k = Math.sin(w * 3 + i * PI);
        this.leg(i, k * .24 + .04, (back ? 1 : -1) * (.12 + .22 * Math.max(0, Math.cos(w * 3 + i * PI))), 0);
      }
      if (!back) this.head.rotation.x = breathe ? 1.0 * bump(fr(cyc), .45, .95) : 0;
    } else if (name === 'Butterfly') {
      const p = fr(cyc), k = Math.sin(w * 2 + .6);
      this.pose(0, .2 * Math.sin(w - 1.6) + .04, .1 * bump(p, .4, .95) - .05);
      for (let i = 0; i < 2; i++) {
        this.arm(i, -2 * PI * p, .1 + .85 * bump(p, .5, 1), -.9 * bump(p, .05, .45) - .25 * bump(p, .55, .95));
        this.leg(i, k * .28 + .02, -.25 - .4 * Math.max(0, Math.cos(w * 2 + .6)), .02);
      }
      this.head.rotation.z = .5 * bump(p, .35, .75);
    } else {
      const p = fr(cyc), up = bump(p, .12, .6), out = bump(p, 0, .5), kick = bump(p, .4, .88);
      this.pose(0, .42 * up, .12 * up - .06);
      for (let i = 0; i < 2; i++) {
        this.arm(i, -.65 * out - .2 * up, .95 * out, -.5 * bump(p, .15, .55), 1.7 * bump(p, .18, .6));
        this.leg(i, .75 * kick - .15 * up, -1.7 * bump(p, .38, .74), .45 * kick, -.9 * kick);
      }
      this.head.rotation.z = -.2 * up;
    }
  }
}

/* ---------- World ---------- */
class World {
  constructor(canvas) {
    const r = this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.scene = new T.Scene();
    this.air = new T.Color(0x9fd3e6); this.deep = new T.Color(0x0a86ad);
    this.scene.background = this.air.clone();
    this.scene.fog = new T.Fog(this.air.clone(), 45, 130);
    this.camera = new T.PerspectiveCamera(50, 1, .05, 220);
    this.camPos = new T.Vector3(25, 12, 30); this.camAt = new T.Vector3(25, 0, 0);
    this.scene.add(new T.HemisphereLight(0xffffff, 0x4bb8d0, 2.1));
    const sun = new T.DirectionalLight(0xfff4e0, 2.2); sun.position.set(12, 30, 16); this.scene.add(sun);
    this.time = { value: 0 }; this.hype = { value: .2 }; this.view = 'tv'; this.shake = 0;
    this.len = { value: 50 }; this.sets = { 50: new T.Group(), 22.86: new T.Group() }; for (const k in this.sets) this.scene.add(this.sets[k]);
    this.buildPool(); this.buildWater(); this.buildLanes(50); this.buildLanes(22.86); this.buildPace(); this.buildBulkhead(); this.buildArena(); this.setPool(22.86); this.buildSplash();
    this.swimmers = [];
    for (let lane = 1; lane <= 8; lane++) {
      const s = new Swimmer({ skin: 0x8d5a3b, cap: 0xffffff, suit: 0x112233 });
      s.lane = lane; s.root.position.z = laneZ(lane); s.root.visible = false; s.cyc = Math.random(); s.under = 0;
      this.scene.add(s.root); this.swimmers.push(s);
    }
    this.resize();
  }
  buildPool() {
    const floor = new T.ShaderMaterial({
      uniforms: { t: this.time, L: this.len, fogc: { value: new T.Color(0x0a86ad) }, near: { value: 40 }, far: { value: 130 } },
      vertexShader: `varying vec3 w;varying float dep;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;vec4 v=viewMatrix*p;dep=-v.z;gl_Position=projectionMatrix*v;}`,
      fragmentShader: `uniform float t,near,far,L;uniform vec3 fogc;varying vec3 w;varying float dep;${NOISE}
      float box(vec2 p,vec2 c,vec2 h){vec2 d=abs(p-c)-h;return 1.-smoothstep(0.,.03,max(d.x,d.y));}
      void main(){
        bool wall=w.y>-2.38;
        vec2 uv=wall?(abs(w.x)<.01||min(abs(w.x-50.),abs(w.x-L))<.01?w.zy:w.xy):w.xz;
        vec3 c=vec3(.13,.70,.83);
        vec2 g=abs(fract(uv*2.)-.5);float line=smoothstep(.475,.5,max(g.x,g.y))*(1.-smoothstep(10.,34.,dep));
        c*=1.-.13*line; c*=.96+.08*hash(floor(uv*2.));
        float k=0.;
        if(!wall){float z=mod(w.z+10.,2.5)-1.25;
          k=max(box(vec2(w.x,z),vec2(L*.5,0.),vec2(L*.5-2.,.125)),max(box(vec2(w.x,z),vec2(2.,0.),vec2(.125,.5)),box(vec2(w.x,z),vec2(L-2.,0.),vec2(.125,.5))));}
        else if(abs(w.x)<.01||min(abs(w.x-50.),abs(w.x-L))<.01){float z=mod(w.z+10.,2.5)-1.25;
          k=max(box(vec2(z,w.y),vec2(0.,-1.1),vec2(.125,.9)),box(vec2(z,w.y),vec2(0.,-.55),vec2(.4,.125)));}
        c=mix(c,vec3(.02,.10,.22),k*.9);
        c+=vec3(.55,.62,.5)*caustic(w.xz*.75+w.y*.4,t)*.62;
        c=mix(c,fogc,smoothstep(near,far,dep)*.95);
        gl_FragColor=vec4(c,1.);}`, side: T.DoubleSide,
    });
    this.floorMat = floor;
    const f = new T.Mesh(new T.PlaneGeometry(50, 20), floor); f.rotation.x = -PI / 2; f.position.set(25, -2.4, 0); this.scene.add(f);
    for (const [x, z, ry, w] of [[0, 0, PI / 2, 20], [50, 0, -PI / 2, 20], [25, -10, 0, 50], [25, 10, PI, 50]]) {
      const m = new T.Mesh(new T.PlaneGeometry(w, 2.7), floor); m.position.set(x, -1.05, z); m.rotation.y = ry; this.scene.add(m);
    }
  }
  buildWater() {
    this.wakes = Array.from({ length: 8 }, () => new T.Vector4(0, 0, 1, 0));
    this.waterMat = new T.ShaderMaterial({
      transparent: true, side: T.DoubleSide, depthWrite: false,
      uniforms: { t: this.time, wake: { value: this.wakes }, below: { value: 0 } },
      vertexShader: `uniform float t;varying vec3 w;void main(){vec3 p=position;vec4 q=modelMatrix*vec4(p,1.);
        q.y+=sin(q.x*1.7+t*1.6)*.018+sin(q.z*2.3-t*1.9+q.x*.6)*.02;w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}`,
      fragmentShader: `uniform float t,below;uniform vec4 wake[8];varying vec3 w;${NOISE}
      float h(vec2 p){return noise(p*1.6+vec2(t*.5,t*.35))*.55+noise(p*3.7-vec2(t*.6,-t*.4))*.28+noise(p*8.+t*.9)*.1;}
      void main(){
        vec2 p=w.xz;float foam=0.,rip=0.;
        for(int i=0;i<8;i++){vec4 k=wake[i];if(k.w<=.001)continue;
          float b=(k.x-p.x)*k.z,s=abs(p.y-k.y);
          if(b>-1.6&&b<9.){
            float bb=max(b,0.),wd=.30+.085*bb;
            float body=exp(-bb*.30)*(1.-smoothstep(wd*.35,wd*1.25,s))*smoothstep(-1.3,-.4,b);
            float bow=exp(-pow((s-(.18+max(b+1.,0.)*.33))*4.,2.))*exp(-max(b,0.)*.42)*smoothstep(-1.2,-.7,b);
            foam+=k.w*(body*1.15+bow*.55);rip+=k.w*exp(-bb*.2)*sin((s*7.-b*1.5)+t*7.)*(1.-smoothstep(.3,1.3,s))*.10;}}
        float n0=h(p)+rip,nx=h(p+vec2(.06,0.))+rip,nz=h(p+vec2(0.,.06))+rip;
        vec3 n=normalize(vec3((n0-nx)*1.5,1.,(n0-nz)*1.5));
        vec3 v=normalize(cameraPosition-w);
        if(below>.5){
          float up=clamp(abs(v.y),0.,1.);
          vec3 c=mix(vec3(.05,.55,.70),vec3(.75,.97,1.),smoothstep(.45,.8,up+(n0-.5)*.5));
          c+=smoothstep(.62,.8,n0)*.25;float f=smoothstep(.25,.8,foam*(.5+noise(p*9.+t)));
          gl_FragColor=vec4(mix(c,vec3(.93,1.,1.),f),.86);return;}
        float fr=.03+.97*pow(1.-max(dot(n,v),0.),5.);
        vec3 r=reflect(-v,n);r.y=max(r.y,.02);
        vec2 q=p+r.xz*(15./r.y);
        float panel=smoothstep(.72,.8,abs(fract(q.x/7.)-.5)*2.)*step(abs(q.y),24.)*step(abs(q.x-25.),42.);
        vec3 refl=mix(vec3(.30,.66,.80),vec3(1.,.99,.94),panel);
        vec3 c=mix(vec3(.02,.55,.72),refl,clamp(fr*1.25+panel*.20,0.,1.));
        float a=.26+clamp(fr*1.5,0.,.62)+panel*.24;
        float nf=noise(p*vec2(7.,9.)+vec2(t*.8,0.))*.6+noise(p*21.-t)*.4;
        float f=smoothstep(.32,.72,foam*(.35+nf*1.05));
        c=mix(c,vec3(.95,.99,1.),f);a=mix(a,.95,f);
        gl_FragColor=vec4(c,a);}`,
    });
    const m = new T.Mesh(new T.PlaneGeometry(50, 20, 120, 50), this.waterMat); m.rotation.x = -PI / 2; m.position.set(25, 0, 0); m.renderOrder = 2;
    this.scene.add(m);
  }
  /* One 50 m tank. For college meets a bulkhead goes in at 25 yards, as many real pools do. */
  setPool(L) { this.len.value = L; for (const k in this.sets) this.sets[k].visible = +k === L; }
  buildBulkhead() {
    const L = 22.86, g = this.sets[L], m = new T.Mesh(new T.BoxGeometry(1.2, 2.7, 20), new T.MeshStandardMaterial({ color: 0xe9f1f4, roughness: .6 }));
    m.position.set(L + .62, -1.05, 0); g.add(m);
    const face = new T.Mesh(new T.PlaneGeometry(20, 2.7), this.floorMat); face.position.set(L, -1.05, 0); face.rotation.y = -PI / 2; g.add(face);
  }
  buildLanes(L) {
    const g = new T.CylinderGeometry(.075, .075, .15, 8); g.rotateZ(PI / 2);
    const per = Math.round(L * 5.4), n = 9 * per, m = new T.InstancedMesh(g, new T.MeshStandardMaterial({ roughness: .4 }), n), o = new T.Object3D();
    const red = new T.Color(0xe5262b), yel = new T.Color(0xffce1f), blu = new T.Color(0x1758c9), grn = new T.Color(0x1f9d55), wht = new T.Color(0xffffff);
    let i = 0;
    for (let l = 0; l < 9; l++) for (let k = 0; k < per; k++) {
      const x = .2 + k * ((L - .4) / (per - 1));
      o.position.set(x, .02 + Math.sin(x * 1.7) * .015, (l - 4) * 2.5); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
      const main = l === 3 || l === 4 || l === 5 ? yel : l === 0 || l === 8 ? grn : blu;
      const mark = Math.abs(x - 15) < .3 || Math.abs(x - (L - 15)) < .3;
      m.setColorAt(i++, x < 5 || x > L - 5 || mark ? red : Math.floor(k / 5) % 2 && main !== yel ? wht : main);
    }
    this.sets[L].add(m);
  }
  buildPace() {
    // Pace line: where a par swim would be right now.
    this.pace = new T.Mesh(new T.PlaneGeometry(.16, 20), new T.MeshBasicMaterial({ color: 0xc6ff3d, transparent: true, opacity: .85 }));
    this.pace.rotation.x = -PI / 2; this.pace.position.y = .07; this.pace.renderOrder = 3; this.pace.visible = false; this.scene.add(this.pace);
  }
  label(text, bg, fg, w, h, size) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
    x.fillStyle = bg; x.fillRect(0, 0, w, h); x.fillStyle = fg; x.font = `italic 800 ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`;
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, h / 2 + size * .04);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  setBanner(text) {
    if (text === this.bannerText) return; this.bannerText = text;
    if (this.banner.map) this.banner.map.dispose(); this.banner.map = this.label(text.toUpperCase(), '#0b4f8a', '#ffffff', 1024, 96, 74);
  }
  buildArena() {
    const S = this.scene, std = (color, r) => new T.MeshStandardMaterial({ color, roughness: r ?? .8 });
    const box = (w, h, d, mat, x, y, z) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); S.add(m); return m; };
    const deck = std(0x9fb9c4, .7), edge = std(0xffffff), steel = std(0x2d3f4c, .4);
    box(12, .5, 34, deck, -6, .05, 0); box(12, .5, 34, deck, 56, .05, 0);
    box(50, .5, 7, deck, 25, .05, -13.5); box(50, .5, 7, deck, 25, .05, 13.5);
    // Blocks
    for (let l = 1; l <= 8; l++) {
      const z = laneZ(l);
      box(.55, .42, .5, steel, -.42, .5, z);
      const top = box(.72, .06, .6, std(0xf4f7f8), -.4, .76, z); top.rotation.z = -.1;
      const num = new T.MeshBasicMaterial({ map: this.label(String(l), l === 4 ? '#ffce1f' : '#ffffff', '#0b2c3d', 128, 96, 90) });
      const back = new T.Mesh(new T.PlaneGeometry(.5, .38), num); back.position.set(-.71, .5, z); back.rotation.y = -PI / 2; S.add(back);
      const front = new T.Mesh(new T.PlaneGeometry(.46, .3), num); front.position.set(-.135, .5, z); front.rotation.y = PI / 2; S.add(front);
      for (const [x, set] of [[.04, S], [49.96, this.sets[50]], [22.82, this.sets[22.86]]]) { const pad = new T.Mesh(new T.PlaneGeometry(2.2, .3), new T.MeshBasicMaterial({ color: 0xffce1f, side: T.DoubleSide })); pad.position.set(x, .14, z); pad.rotation.y = PI / 2; set.add(pad); }
    }
    // Backstroke flags
    const tri = new T.BufferGeometry(); tri.setAttribute('position', new T.Float32BufferAttribute([0, 0, -.13, 0, 0, .13, 0, -.32, 0], 3)); tri.computeVertexNormals();
    for (const [x, set] of [[5, S], [45, this.sets[50]], [18.29, this.sets[22.86]]]) {
      for (const z of [-11, 11]) set.add(box(.07, 2.3, .07, steel, x, 1.4, z));
      for (let i = 0; i < 44; i++) {
        const f = new T.Mesh(tri, new T.MeshBasicMaterial({ color: [0xe5262b, 0xffffff, 0x1758c9, 0xffce1f][i % 4], side: T.DoubleSide }));
        const z = -10.75 + i * .5; f.position.set(x, 2.5 - .22 * (1 - (z / 11) ** 2), z); set.add(f);
      }
    }
    // Stands and crowd
    const conc = std(0x7f9dab), seats = [];
    const stand = (along, x0, x1, base, dir) => {
      for (let r = 0; r < 9; r++) {
        const off = base + r * 1.0, y = .9 + r * .62, len = x1 - x0, mid = (x0 + x1) / 2;
        if (along === 'x') box(len, y, 1, conc, mid, y / 2, dir * (off + .5)); else box(1, y, len, conc, dir > 0 ? off + .5 : 50 - off - .5, y / 2, mid);
        for (let a = x0 + .4; a < x1 - .3; a += .72) if (Math.random() < .86) seats.push(along === 'x' ? [a, y, dir * (off + .5)] : [dir > 0 ? off + .5 : 50 - off - .5, y, a]);
      }
    };
    stand('x', -10, 60, 17, -1); stand('x', -10, 60, 17, 1); stand('z', -15, 15, 62, 1);
    const bg = new T.CapsuleGeometry(.2, .42, 3, 7); bg.translate(0, .4, 0);
    const hg = new T.SphereGeometry(.145, 8, 6); hg.translate(0, .98, 0);
    const bob = mat => { mat.onBeforeCompile = s => {
      s.uniforms.t = this.time; s.uniforms.hype = this.hype;
      s.vertexShader = 'uniform float t,hype;\n' + s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nfloat ph=instanceMatrix[3].x*3.7+instanceMatrix[3].z*2.3;transformed.y+=max(0.,sin(t*(5.+sin(ph))+ph*3.))*.34*hype;');
    }; return mat; };
    const cb = new T.InstancedMesh(bg, bob(std(0xffffff)), seats.length), ch = new T.InstancedMesh(hg, bob(std(0xffffff)), seats.length);
    const shirts = [0xe5262b, 0xffce1f, 0x1758c9, 0xffffff, 0xf47b20, 0x12a5b8, 0x22313c, 0xef5f8f], skins = [0xf0c8a4, 0xc98d62, 0x8d5a3b, 0x5b3622, 0xe3b087];
    const o = new T.Object3D(), col = new T.Color();
    seats.forEach((p, i) => { o.position.set(p[0], p[1], p[2]); o.scale.setScalar(.9 + Math.random() * .2); o.updateMatrix();
      cb.setMatrixAt(i, o.matrix); ch.setMatrixAt(i, o.matrix);
      cb.setColorAt(i, col.set(shirts[Math.random() * shirts.length | 0])); ch.setColorAt(i, col.set(skins[Math.random() * skins.length | 0])); });
    S.add(cb, ch);
    // Barrier banners
    const ban = this.banner = new T.MeshBasicMaterial(); this.setBanner('Swimming RPG');
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { const m = new T.Mesh(new T.PlaneGeometry(10, .95), ban); m.position.set(i * 10, .8, s * 16.9); if (s > 0) m.rotation.y = PI; S.add(m); }
    // Shell: far walls and roof lights
    const wall = std(0xa9cfdc); box(100, 26, .5, wall, 25, 11, -28); box(100, 26, .5, wall, 25, 11, 28); box(.5, 26, 58, wall, 74, 11, 0); box(.5, 26, 58, wall, -16, 11, 0);
    box(100, .5, 58, std(0x8fbccb), 25, 20, 0);
    const lamp = new T.MeshBasicMaterial({ color: 0xffffff });
    for (let i = -1; i < 9; i++) box(1.2, .2, 46, lamp, i * 7 + 1, 19.6, 0);
    // Scoreboard
    const c = this.board = document.createElement('canvas'); c.width = 1024; c.height = 512;
    this.boardTex = new T.CanvasTexture(c); this.boardTex.colorSpace = T.SRGBColorSpace;
    const scr = new T.MeshBasicMaterial({ map: this.boardTex });
    box(17, 8.7, .4, steel, 25, 12.2, -26.4); const a = new T.Mesh(new T.PlaneGeometry(16.4, 8.2), scr); a.position.set(25, 12.2, -26.1); S.add(a);
    box(.4, 7, 13.6, steel, 72.6, 12.5, 0); const b = new T.Mesh(new T.PlaneGeometry(13, 6.5), scr); b.position.set(72.3, 12.5, 0); b.rotation.y = -PI / 2; S.add(b);
    this.drawBoard('SWIMMING RPG', []);
  }
  drawBoard(title, rows) {
    const x = this.board.getContext('2d'), F = '"Barlow Condensed", "Arial Narrow", sans-serif';
    x.fillStyle = '#062b3f'; x.fillRect(0, 0, 1024, 512); x.fillStyle = '#ffce1f'; x.fillRect(0, 0, 1024, 72);
    x.fillStyle = '#062b3f'; x.font = `italic 800 52px ${F}`; x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillText(title, 24, 38);
    rows.slice(0, 8).forEach((r, i) => { const y = 100 + i * 54;
      if (r.you) { x.fillStyle = '#0e7f9e'; x.fillRect(0, y - 26, 1024, 52); }
      x.fillStyle = '#fff'; x.font = `700 42px ${F}`; x.textAlign = 'left'; x.fillText(i + 1, 24, y); x.fillText(r.name, 90, y, 640); x.textAlign = 'right'; x.fillText(r.right, 1000, y); });
    this.boardTex.needsUpdate = true;
  }
  buildSplash() {
    const n = this.maxDrops = 1400, g = new T.BufferGeometry();
    this.dp = new Float32Array(n * 3).fill(-50); this.dv = new Float32Array(n * 3); this.dl = new Float32Array(n); this.di = 0;
    g.setAttribute('position', new T.BufferAttribute(this.dp, 3));
    const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), gr = x.createRadialGradient(16, 16, 1, 16, 16, 15);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.5, 'rgba(240,252,255,.75)'); gr.addColorStop(1, 'rgba(230,250,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
    this.drops = new T.Points(g, new T.PointsMaterial({ map: new T.CanvasTexture(c), size: .13, transparent: true, depthWrite: false, opacity: .9 }));
    this.drops.frustumCulled = false; this.drops.renderOrder = 4; this.scene.add(this.drops);
  }
  splash(x, z, n, power, dir) {
    for (let k = 0; k < n; k++) {
      const i = this.di = (this.di + 1) % this.maxDrops, j = i * 3, a = Math.random() * 2 * PI, s = Math.random() * power;
      this.dp[j] = x + (Math.random() - .5) * .35; this.dp[j + 1] = .03; this.dp[j + 2] = z + (Math.random() - .5) * .35;
      this.dv[j] = Math.cos(a) * s * .5 + (dir || 0) * power * .3; this.dv[j + 1] = (.5 + Math.random()) * power; this.dv[j + 2] = Math.sin(a) * s * .5; this.dl[i] = 1.4;
    }
  }
  resize() {
    const w = innerWidth, h = innerHeight; this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.fov = w < h ? 68 : 50; this.camera.updateProjectionMatrix();
  }
  line(show, d) { this.pace.visible = show && d > .5; if (show) { const L = this.len.value, x = d % (2 * L); this.pace.position.x = x > L ? 2 * L - x : x; } }

  /* s: {d, lengths, stroke, phase, under, state, crouch, turnK, v} */
  placeSwimmer(sw, s, dt) {
    const L = this.len.value, lap = Math.min(s.lengths - 1, Math.floor(s.d / L)), x = s.d - lap * L, dir = lap % 2 ? -1 : 1, t = this.time.value;
    const wx = dir > 0 ? x : L - x, z = laneZ(sw.lane), back = s.stroke === 'Backstroke', wake = this.wakes[sw.lane - 1];
    sw.root.visible = true; sw.root.rotation.y = dir > 0 ? 0 : PI;
    let y = 0, px = wx + dir * mix(.8, -1.1, x / L), foam = 0;
    if (s.state === 'set') {
      if (back) { sw.wallHold(); px = .72; y = -.15; } else { sw.stand(s.crouch); px = -.42; y = .8; }
      sw.air = true; sw.wasUp = false;
    } else if (s.state === 'done') {
      sw.pose(0, 1.15, -.42); for (let i = 0; i < 2; i++) { const cheer = s.cheer && i ? 1.5 + .25 * Math.sin(t * 9) : -.6; sw.arm(i, cheer - .6, .5, .2); sw.leg(i, .3 + .15 * Math.sin(t * 4 + i * PI), -.4); }
      px = wx - dir * .55; sw.root.rotation.y = dir > 0 ? 0 : PI;
    } else if (lap === 0 && x < Sim.AIR) {
      const k = x / Sim.AIR, h = back ? .42 : 1.15;
      sw.streamline(0, 0, back ? PI : 0);
      const e = Math.min(1, k * 2.6);
      if (!back) for (let i = 0; i < 2; i++) { sw.arm(i, mix(-1.4, .05, e), -.24 * e, 0); sw.leg(i, mix(1.5, 0, e), mix(-1, 0, e)); }
      sw.body.rotation.z = back ? mix(-.75, .5, k) : mix(.25, -.68, k);
      if (back) sw.body.rotation.z = mix(.45, -.4, k);
      y = mix(back ? 0 : 1.05, -.05, k * k) + h * .42 * Math.sin(PI * Math.min(1, k * 1.15)); px = mix(back ? .6 : 0, Sim.AIR + .7, k);
      sw.air = true;
    } else {
      if (sw.air) { sw.air = false; this.splash(wx + .4, z, sw.lane === 4 ? 90 : 45, 3.1, dir); }
      if (s.turnK > 0) {
        const flip = s.stroke === 'Freestyle' || back;
        if (flip) sw.tuck(s.turnK, back ? PI * (1 - s.turnK) : 0); else { sw.tuck(s.turnK * .5, 0); sw.body.rotation.y = s.turnK * PI; sw.body.rotation.z = .5 * Math.sin(s.turnK * PI); }
        px = wx - dir * .75; if (s.after) { sw.root.rotation.y = dir > 0 ? PI : 0; px = wx + dir * .75; }
        y = -.15; foam = .8;
        if (Math.random() < dt * 40) this.splash(px, z, 5, 2.2);
      } else if (s.under) {
        const start = lap ? 0 : Sim.AIR, depth = back || lap ? .75 : .95;
        y = -depth * Math.min(1, (x - start) / 2 + .12) ; sw.streamline(t * (s.stroke === 'Breaststroke' ? .35 : 1), 1, back ? PI : 0); sw.up = 0;
      } else {
        sw.up = Math.min(1, (sw.up ?? 1) + dt * 3); y = -.03 - .6 * (1 - sw.up);
        sw.stroke(s.stroke, s.cyc, t, Math.floor(s.cyc) % 2 === 0); foam = s.stroke === 'Breaststroke' ? .55 : .95;
        const alt = s.stroke === 'Freestyle' || back, beat = Math.floor(s.cyc * (alt ? 2 : 1) + (s.stroke === 'Butterfly' ? .05 : 0));
        if (beat !== sw.beat) { sw.beat = beat; this.splash(wx + dir * .75, z + (alt ? (beat % 2 ? .22 : -.22) : 0), s.stroke === 'Butterfly' ? 26 : 9, s.stroke === 'Butterfly' ? 2.1 : 1.4, dir); }
        if (s.stroke !== 'Breaststroke' && Math.random() < dt * 32) this.splash(wx - dir * 1.25, z, 3, 1.7, -dir);
      }
    }
    sw.root.position.set(px, y, z);
    wake.set(wx, z, dir, mix(wake.w, foam, Math.min(1, dt * 6)));
    sw.dir = dir;
  }

  /* Camera. focus: {x, dir, under, mode} */
  aim(f, dt) {
    const p = this._p || (this._p = new T.Vector3()), a = this._a || (this._a = new T.Vector3()), t = this.time.value;
    const tall = innerHeight > innerWidth; let ease = 3.2;
    const z = laneZ(4);
    if (f.mode === 'orbit') { p.set(25 + Math.cos(t * .05 + 2.2) * 25, 6.5 + Math.sin(t * .11) * 1.5, 14 * Math.sin(t * .05 + 2.2) * .4 + 11); a.set(25 + Math.cos(t * .05 + 2.2) * 6, 0, -4); ease = 1; }
    else if (f.mode === 'intro') { p.set(4.6, 1.5, z + mix(6.5, 2.4, f.k)); a.set(-.6, .95, z + mix(3, -.2, f.k)); ease = 2; }
    else if (f.mode === 'set') { p.set(-3.6, 2.5, z + 2.6); a.set(5, .1, z - .5); ease = 2.4; }
    else if (f.mode === 'finish') { p.set(f.x - f.dir * 4.6, 2.0, z + 3.4); a.set(f.x, .2, z); ease = 2; }
    else if (f.under && this.view === 'tv') { if (tall) { p.set(f.x + f.dir * 4.6, -1.5, z + 1.1); a.set(f.x + f.dir * .6, -2.0, z); } else { p.set(f.x + f.dir * 3.5, -1.25, z + 1.5); a.set(f.x + f.dir * .3, -.6, z); } ease = 9; }
    else if (this.view === 'top') { p.set(f.x + f.dir * 1.5, 14, z + 5); a.set(f.x + f.dir * 1.5, 0, z); }
    else if (this.view === 'chase') { p.set(f.x - f.dir * 5.2, 2.7, z + .9); a.set(f.x + f.dir * 5, 0, z); }
    else { p.set(f.x - f.dir * (tall ? 2.4 : 1.6), tall ? 4.6 : 3.7, z + (tall ? 6.4 : 6)); a.set(f.x + f.dir * (tall ? 1.2 : 2.4), tall ? -1.2 : -.5, z - .8); }
    // Cut, don't fly, across the surface.
    if ((p.y < 0) !== (this.camPos.y < 0) || f.cut) { this.camPos.copy(p); this.camAt.copy(a); }
    const k = 1 - Math.exp(-ease * dt); this.camPos.lerp(p, k); this.camAt.lerp(a, k);
    this.shake = Math.max(0, this.shake - dt * 1.6);
    this.camera.position.copy(this.camPos); this.camera.position.y += Math.sin(t * 40) * .05 * this.shake;
    this.camera.lookAt(this.camAt);
    const under = this.camPos.y < 0;
    if (under !== this.wasUnder) {
      this.wasUnder = under; const c = under ? this.deep : this.air; this.scene.background.copy(c); this.scene.fog.color.copy(c);
      this.scene.fog.near = under ? 3 : 45; this.scene.fog.far = under ? 26 : 130; this.waterMat.uniforms.below.value = under ? 1 : 0;
      this.floorMat.uniforms.near.value = under ? 4 : 40; this.floorMat.uniforms.far.value = under ? 26 : 130;
    }
  }
  render(dt) {
    this.time.value += dt;
    for (let i = 0; i < this.maxDrops; i++) if (this.dl[i] > 0) {
      const j = i * 3; this.dl[i] -= dt; this.dv[j + 1] -= 9.8 * dt;
      this.dp[j] += this.dv[j] * dt; this.dp[j + 1] += this.dv[j + 1] * dt; this.dp[j + 2] += this.dv[j + 2] * dt;
      if (this.dp[j + 1] < -.05 || this.dl[i] <= 0) { this.dl[i] = 0; this.dp[j + 1] = -50; }
    }
    this.drops.geometry.attributes.position.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
  }
}
root.World = World;
})(self);
