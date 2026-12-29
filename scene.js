/* The pool, the crowd, the water, and where everyone is in it. The bodies themselves are in swimmer.js. Reads race state; never changes it. */
(function (root) {
'use strict';
const T = THREE, PI = Math.PI, clamp = Sim.clamp;
const { bump, ease } = Body;
const mix = (a, b, k) => a + (b - a) * k;
const L = Sim.LEN, H = L / 2;
const laneZ = lane => (lane - 4.5) * 2.5;

const NOISE = `
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float caustic(vec2 p,float t){float c=0.;
 for(int i=0;i<3;i++){p+=vec2(noise(p*1.1+t*.35),noise(p*1.1-t*.3+7.))*1.1;
 c+=pow(1.-abs(noise(p*1.5+float(i)*3.1+t*.2)*2.-1.),7.);}return c/3.;}`;

/* ---------- World ---------- */
class World {
  constructor(canvas) {
    const r = this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.scene = new T.Scene();
    this.air = new T.Color(0x071a2a); this.deep = new T.Color(0x07608a);
    this.scene.background = this.air.clone();
    this.scene.fog = new T.Fog(this.air.clone(), 45, 130);
    this.camera = new T.PerspectiveCamera(50, 1, .05, 220);
    this.camPos = new T.Vector3(H, 12, 30); this.camAt = new T.Vector3(H, 0, 0);
    this.buildSky(); this.scene.add(new T.HemisphereLight(0xfff2e4, 0x6f98a8, .9));
    const sun = new T.DirectionalLight(0xffe6cc, 2.35); sun.position.set(12, 30, 16); this.scene.add(sun);
    this.time = { value: 0 }; this.hype = { value: .2 }; this.view = 'tv'; this.shake = 0;
    this.buildPool(); this.buildWater(); this.buildLanes(); this.buildArena(); this.buildSplash();
    // One lane, up to four bodies: a relay needs the one swimming, the one on the block and the ones who are done.
    this.lanes = Array.from({ length: 8 }, () => []); this.swimmers = []; this.shades = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-PI / 2), new T.MeshBasicMaterial({ map: this.blob(), color: 0x02222e, transparent: true, depthWrite: false, opacity: .5 }), 32); this.shades.frustumCulled = false; this.shades.renderOrder = 1; this.scene.add(this.shades);
    for (let lane = 1; lane <= 8; lane++) this.swimmers.push(this.actor(lane, 0));
    this.resize();
  }
  /* The body for one leg in one lane. Made the first time a relay needs it. */
  actor(lane, leg) {
    const team = this.lanes[lane - 1]; if (team[leg]) return team[leg];
    const near = lane === 4 || (!leg && (lane === 3 || lane === 5)), s = new Body.Swimmer({ skin: 0x8d5a3b, cap: 0xffffff, suit: 0x112233 }, near ? 'full' : 'mid', this.time);
    s.lane = lane; s.order = leg; s.root.visible = false; s.cyc = Math.random(); s.off = Math.random() * 9; this.scene.add(s.root); return team[leg] = s;
  }
  clear() { this.lanes.flat().forEach(s => { s.root.visible = false; s.cut(); s.beat = null; s.wet = false; s.out = 0; }); this.wakes.forEach(w => { w.w = 0; }); }
  blob() { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); }
  /* A room of bright panels, only ever seen reflected in wet skin, caps and goggles. */
  buildSky() {
    const room = new T.Scene(), m = (c, k) => new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.BackSide }), pm = new T.PMREMGenerator(this.renderer);
    room.add(new T.Mesh(new T.BoxGeometry(40, 16, 30), [m(0x8fc3d4, .7), m(0x8fc3d4, .7), m(0xb8d8e2, .8), m(0x1487a6, .6), m(0x8fc3d4, .7), m(0x8fc3d4, .7)]));
    for (let i = -2; i < 3; i++) { const p = new T.Mesh(new T.BoxGeometry(1.6, .2, 24), new T.MeshBasicMaterial({ color: new T.Color(9, 8.7, 8) })); p.position.set(i * 7, 7, 0); room.add(p); }
    Body.env = pm.fromScene(room, .02).texture; pm.dispose();
  }
  buildPool() {
    const floor = new T.ShaderMaterial({
      uniforms: { t: this.time, fogc: { value: new T.Color(0x07608a) }, near: { value: 40 }, far: { value: 130 } },
      vertexShader: `varying vec3 w;varying float dep;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;vec4 v=viewMatrix*p;dep=-v.z;gl_Position=projectionMatrix*v;}`,
      fragmentShader: `uniform float t,near,far;uniform vec3 fogc;varying vec3 w;varying float dep;${NOISE}
      float box(vec2 p,vec2 c,vec2 h){vec2 d=abs(p-c)-h;return 1.-smoothstep(0.,.03,max(d.x,d.y));}
      void main(){
        bool wall=w.y>-2.38;
        vec2 uv=wall?(abs(w.x)<.01||abs(w.x-25.)<.01?w.zy:w.xy):w.xz;
        vec3 c=vec3(.13,.70,.83);
        vec2 g=abs(fract(uv*2.)-.5);float line=smoothstep(.475,.5,max(g.x,g.y))*(1.-smoothstep(10.,34.,dep));
        c*=1.-.13*line; c*=.96+.08*hash(floor(uv*2.));
        float k=0.;
        if(!wall){float z=mod(w.z+10.,2.5)-1.25;
          k=max(box(vec2(w.x,z),vec2(12.5,0.),vec2(10.5,.125)),max(box(vec2(w.x,z),vec2(2.,0.),vec2(.125,.5)),box(vec2(w.x,z),vec2(23.,0.),vec2(.125,.5))));}
        else if(abs(w.x)<.01||abs(w.x-25.)<.01){float z=mod(w.z+10.,2.5)-1.25;
          k=max(box(vec2(z,w.y),vec2(0.,-1.1),vec2(.125,.9)),box(vec2(z,w.y),vec2(0.,-.55),vec2(.4,.125)));}
        c=mix(c,vec3(.02,.10,.22),k*.9);
        c+=vec3(.55,.62,.5)*caustic(w.xz*.75+w.y*.4,t)*.62;
        c=mix(c,fogc,smoothstep(near,far,dep)*.95);
        gl_FragColor=vec4(c,1.);}`, side: T.DoubleSide,
    });
    this.floorMat = floor;
    const f = new T.Mesh(new T.PlaneGeometry(L, 20), floor); f.rotation.x = -PI / 2; f.position.set(H, -2.4, 0); this.scene.add(f);
    for (const [x, z, ry, w] of [[0, 0, PI / 2, 20], [L, 0, -PI / 2, 20], [H, -10, 0, L], [H, 10, PI, L]]) {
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
            float body=exp(-bb*.30)*(1.-smoothstep(wd*.35,wd*1.25,s))*(.40*smoothstep(-1.1,-.5,b)+.60*smoothstep(.7,1.7,b));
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
        float panel=smoothstep(.72,.8,abs(fract(q.x/7.)-.5)*2.)*step(abs(q.y),24.)*step(abs(q.x-12.5),29.);
        vec3 refl=mix(vec3(.02,.10,.18),vec3(1.,.99,.94),panel);
        vec3 c=mix(vec3(.02,.55,.72),refl,clamp(fr*1.25+panel*.20,0.,1.));
        float a=.26+clamp(fr*1.5,0.,.62)+panel*.24;
        float nf=noise(p*vec2(7.,9.)+vec2(t*.8,0.))*.6+noise(p*21.-t)*.4;
        float f=smoothstep(.32,.72,foam*(.35+nf*1.05));
        c=mix(c,vec3(.95,.99,1.),f);a=mix(a,.95,f);
        gl_FragColor=vec4(c,a);}`,
    });
    const m = new T.Mesh(new T.PlaneGeometry(L, 20, 60, 50), this.waterMat); m.rotation.x = -PI / 2; m.position.set(H, 0, 0); m.renderOrder = 2;
    this.scene.add(m);
  }
  buildLanes() {
    const g = new T.CylinderGeometry(.075, .075, .15, 8); g.rotateZ(PI / 2);
    const n = 9 * 135, m = new T.InstancedMesh(g, new T.MeshStandardMaterial({ roughness: .4 }), n), o = new T.Object3D();
    const red = new T.Color(0xe5262b), yel = new T.Color(0xffce1f), blu = new T.Color(0x1758c9), grn = new T.Color(0x1f9d55), wht = new T.Color(0xffffff);
    let i = 0;
    for (let l = 0; l < 9; l++) for (let k = 0; k < 135; k++) {
      const x = .2 + k * ((L - .4) / 134);
      o.position.set(x, .02 + Math.sin(x * 1.7) * .015, (l - 4) * 2.5); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
      const main = l === 3 || l === 4 || l === 5 ? yel : l === 0 || l === 8 ? grn : blu;
      const mark = Math.abs(x - Sim.LIMIT) < .3 || Math.abs(x - L + Sim.LIMIT) < .3;
      m.setColorAt(i++, x < 5 || x > L - 5 || mark ? red : Math.floor(k / 5) % 2 && main !== yel ? wht : main);
    }
    this.scene.add(m);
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
  buildArena() {
    const S = this.scene, std = (color, r) => new T.MeshStandardMaterial({ color, roughness: r ?? .8 });
    const box = (w, h, d, mat, x, y, z) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); S.add(m); return m; };
    const deck = std(0x2b4456, .45), edge = std(0xffffff), steel = std(0x1b2a36, .4);
    box(12, .5, 34, deck, -6.02, .05, 0); box(12, .5, 34, deck, L + 6.02, .05, 0);
    box(L, .5, 7, deck, H, .05, -13.52); box(L, .5, 7, deck, H, .05, 13.52);
    // Blocks
    for (let l = 1; l <= 8; l++) {
      const z = laneZ(l);
      box(.55, .42, .5, steel, -.42, .5, z);
      const top = box(.72, .06, .6, std(0xf4f7f8), -.4, .76, z); top.rotation.z = -.1;
      const wedge = box(.16, .1, .5, steel, -.70, .87, z); wedge.rotation.z = -.5;
      for (const s of [-1, 1]) { const bar = new T.Mesh(new T.CylinderGeometry(.018, .018, .34, 8), steel); bar.position.set(.03, .56, z + s * .24); S.add(bar); } box(.05, .035, .5, steel, .03, .56, z);
      const num = new T.MeshBasicMaterial({ map: this.label(String(l), l === 4 ? '#ffce1f' : '#ffffff', '#0b2c3d', 128, 96, 90) });
      const back = new T.Mesh(new T.PlaneGeometry(.5, .38), num); back.position.set(-.71, .5, z); back.rotation.y = -PI / 2; S.add(back);
      const front = new T.Mesh(new T.PlaneGeometry(.46, .3), num); front.position.set(-.135, .5, z); front.rotation.y = PI / 2; S.add(front);
      for (const x of [.04, L - .04]) { const pad = new T.Mesh(new T.PlaneGeometry(2.2, .3), new T.MeshBasicMaterial({ color: 0xffce1f, side: T.DoubleSide })); pad.position.set(x, .14, z); pad.rotation.y = PI / 2; S.add(pad); }
    }
    // Backstroke flags
    const tri = new T.BufferGeometry(); tri.setAttribute('position', new T.Float32BufferAttribute([0, 0, -.13, 0, 0, .13, 0, -.32, 0], 3)); tri.computeVertexNormals();
    for (const x of [5, L - 5]) {
      for (const z of [-11, 11]) box(.07, 2.3, .07, steel, x, 1.4, z);
      for (let i = 0; i < 44; i++) {
        const f = new T.Mesh(tri, new T.MeshBasicMaterial({ color: [0xe5262b, 0xffffff, 0x1758c9, 0xffce1f][i % 4], side: T.DoubleSide }));
        const z = -10.75 + i * .5; f.position.set(x, 2.5 - .22 * (1 - (z / 11) ** 2), z); S.add(f);
      }
    }
    // Stands and crowd
    const conc = std(0x1a2f3f), seats = [];
    const stand = (along, x0, x1, base, dir) => {
      for (let r = 0; r < 9; r++) {
        const off = base + r * 1.0, y = .9 + r * .62, len = x1 - x0, mid = (x0 + x1) / 2;
        if (along === 'x') box(len, y, 1, conc, mid, y / 2, dir * (off + .5)); else box(1, y, len, conc, dir > 0 ? off + .5 : L - off - .5, y / 2, mid);
        for (let a = x0 + .4; a < x1 - .3; a += .72) if (Math.random() < .86) seats.push(along === 'x' ? [a, y, dir * (off + .5), dir * PI / 2] : [dir > 0 ? off + .5 : L - off - .5, y, a, PI]);
      }
    };
    stand('x', -10, L + 10, 17, -1); stand('x', -10, L + 10, 17, 1); stand('z', -15, 15, L + 12, 1);
    // Real figures, frozen in a few poses and dressed in the shader.
    const poses = [s => s.stand(0, 0), s => s.stand(0, .3, true), s => { s.stand(0, 0); for (let i = 0; i < 2; i++) s.arm(i, .02 + .1 * i, .62, .22, 0, -.2, 1, 1, 0, 0); }, s => { s.stand(0, 0); for (let i = 0; i < 2; i++) s.arm(i, .34, -.20, .06, -.2, -.7, .8, 0, 0, -1); }];
    const shirts = [0xe5262b, 0xffce1f, 0x1758c9, 0xffffff, 0xf47b20, 0x12a5b8, 0x22313c, 0xef5f8f], skins = [0xf0c8a4, 0xc98d62, 0x8d5a3b, 0x5b3622, 0xe3b087], legs = [0x22313c, 0x31507a, 0x4a4a52, 0xb9a27c], hair = [0x15100d, 0x15100d, 0x3a2416, 0x8a6236, 0x9a9a9a];
    const people = (kind, spots, jump, wear) => poses.forEach((pose, k) => {
      const mine = spots.filter((_, i) => (wear ? k === (i % 2 ? 0 : 3) : i % 4 === k)); if (!mine.length) return;
      const g = Body.statue(kind, pose).clone(), n = mine.length, at = name => { const a = new T.InstancedBufferAttribute(new Float32Array(n * 3), 3); g.setAttribute(name, a); return a; }, A = at('iSkin'), P = at('iLegs'), R = at('iHair'), c = new T.Color(), pick = l => c.set(l[Math.random() * l.length | 0]);
      const mat = std(0xffffff, .85); mat.onBeforeCompile = s => {
        s.uniforms.t = this.time; s.uniforms.hype = this.hype;
        s.vertexShader = 'uniform float t,hype;attribute vec3 rest,iSkin,iLegs,iHair;varying vec3 vR,vS,vL,vH,vT;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          float ph=instanceMatrix[3].x*3.7+instanceMatrix[3].z*2.3;transformed.y+=max(0.,sin(t*(5.+sin(ph))+ph*3.))*.30*hype*${jump ? '1.' : '0.'};transformed.x+=sin(t*1.3+ph)*.02*transformed.y;
          vR=rest;vS=iSkin;vL=iLegs;vH=iHair;vT=instanceColor;`);
        s.fragmentShader = 'varying vec3 vR,vS,vL,vH,vT;\n' + s.fragmentShader.replace('#include <color_fragment>', `float az=abs(vR.z);bool arm=az>.30&&vR.x<.62;
          diffuseColor.rgb=vR.x>.905-(vR.y+.19)*.75?vH:vR.x>.655-max(0.,-vR.y-.05)*.3?vS:arm&&az>.37?vS:vR.x>-.03||arm?vT:vR.x>-1.?vL:vec3(.85);`);
      };
      const m = new T.InstancedMesh(g, mat, n), o = new T.Object3D(); m.frustumCulled = false;
      mine.forEach((p, i) => { o.position.set(p[0], p[1], p[2]); o.rotation.y = p[3] + (Math.random() - .5) * .5; o.scale.setScalar(.88 + Math.random() * .14); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, wear ? c.set(wear) : pick(shirts).multiplyScalar(.42)); pick(skins).multiplyScalar(wear ? 1 : .45).toArray(A.array, i * 3); (wear ? c.set(0x1b2530) : pick(legs)).toArray(P.array, i * 3); pick(hair).toArray(R.array, i * 3); });
      S.add(m);
    });
    people('low', seats, true);
    // Two timers a lane, in white.
    const timers = []; for (const l of [1, 2, 3, 4, 7, 8]) timers.push([-1.0, .3, laneZ(l) - .85, 0], [-1.6, .3, laneZ(l) - 1.05, 0]); people('mid', timers, false, 0xf6f8fa);
    // Phones going off in the stands. More of them when it gets loud.
    if (!matchMedia('(prefers-reduced-motion:reduce)').matches) {
      const g = new T.BufferGeometry(), at = seats.filter((_, i) => i % 4 === 0).flatMap(p => [p[0], p[1] + 1.35, p[2]]); g.setAttribute('position', new T.Float32BufferAttribute(at, 3));
      const f = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { t: this.time, hype: this.hype },
        vertexShader: 'uniform float t,hype;varying float k;void main(){float id=position.x*7.31+position.z*3.17+position.y*5.7,s=floor(t*9.+fract(id)*9.);k=step(.9988-hype*.012,fract(sin(id*12.9+s*78.2)*43758.5));vec4 v=modelViewMatrix*vec4(position,1.);gl_PointSize=k*260./-v.z;gl_Position=projectionMatrix*v;}',
        fragmentShader: 'varying float k;void main(){if(k<.5)discard;float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vec3(.95,.98,1.)*pow(max(0.,1.-d),2.2)*1.6,1.);}' })); f.frustumCulled = false; S.add(f);
    }
    // Barrier banners
    const ban = this.ban = new T.MeshBasicMaterial({ map: this.label('SWIMMING RPG', '#0a3a5c', '#ffffff', 1024, 96, 74) });
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const m = new T.Mesh(new T.PlaneGeometry(10, .95), ban); m.position.set(i * 10 - 2.5, .8, s * 16.9); if (s > 0) m.rotation.y = PI; S.add(m); }
    { const m = new T.Mesh(new T.PlaneGeometry(40, 3.75), ban); m.position.set(-15.6, 6.2, 0); m.rotation.y = PI / 2; S.add(m); }
    // Shell: far walls and roof lights
    const wall = std(0x0f2536); box(66, 26, .5, wall, 16.5, 11, -28); box(66, 26, .5, wall, 16.5, 11, 28); box(.5, 26, 58, wall, L + 24, 11, 0); box(.5, 26, 58, wall, -16, 11, 0);
    box(66, .5, 58, std(0x0a1b29), 16.5, 20, 0);
    const lamp = new T.MeshBasicMaterial({ color: 0xffffff });
    for (let i = -1; i < 7; i++) box(1.2, .2, 46, lamp, i * 7 + 1, 19.6, 0);
    // Scoreboard
    const c = this.board = document.createElement('canvas'); c.width = 1024; c.height = 512;
    this.boardTex = new T.CanvasTexture(c); this.boardTex.colorSpace = T.SRGBColorSpace;
    const scr = new T.MeshBasicMaterial({ map: this.boardTex });
    box(17, 8.7, .4, steel, H, 12.2, -26.4); const a = new T.Mesh(new T.PlaneGeometry(16.4, 8.2), scr); a.position.set(H, 12.2, -26.1); S.add(a);
    box(.4, 7, 13.6, steel, L + 22.6, 12.5, 0); const b = new T.Mesh(new T.PlaneGeometry(13, 6.5), scr); b.position.set(L + 22.3, 12.5, 0); b.rotation.y = -PI / 2; S.add(b);
    this.drawBoard('SWIMMING RPG', []);
  }
  /* The barriers around the pool carry the team's name. */
  banner(text) {
    text = text.toUpperCase(); if (text === this.banText) return; this.banText = text;
    this.ban.map.dispose(); this.ban.map = this.label(text, '#0a3a5c', '#ffffff', 1024, 96, text.length > 20 ? 64 : 74);
  }
  drawBoard(title, rows) {
    const x = this.board.getContext('2d'), F = '"Barlow Condensed", "Arial Narrow", sans-serif';
    x.fillStyle = '#04121f'; x.fillRect(0, 0, 1024, 512); x.fillStyle = '#ffce1f'; x.fillRect(0, 0, 1024, 72);
    x.fillStyle = '#062b3f'; x.font = `italic 800 52px ${F}`; x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillText(title, 24, 38);
    rows.slice(0, 8).forEach((r, i) => { const y = 100 + i * 54;
      if (r.you) { x.fillStyle = '#ffce1f'; x.fillRect(0, y - 26, 1024, 52); }
      x.fillStyle = r.you ? '#062b3f' : '#fff'; x.font = `700 42px ${F}`; x.textAlign = 'left'; x.fillText(i + 1, 24, y); x.fillText(r.name, 90, y, 640); x.textAlign = 'right'; x.fillText(r.right, 1000, y); });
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
  /* Menus cover part of the picture, so the middle of the shot moves to what is still showing: above the sheet on a phone, right of the panel on a desktop. */
  frame(menu, dt) {
    const w = innerWidth, h = innerHeight, k = 1 - Math.exp(-5 * dt), to = menu === 'panel' ? (w <= 760 ? [0, .31] : [-.23, 0]) : menu === 'title' ? (w <= 760 ? [0, .24] : [-.2, 0]) : [0, 0], o = this.off || (this.off = to.slice());
    o[0] += (to[0] - o[0]) * k; o[1] += (to[1] - o[1]) * k;
    if (Math.abs(o[0]) + Math.abs(o[1]) < .002) { if (this.camera.view && this.camera.view.enabled) this.camera.clearViewOffset(); } else this.camera.setViewOffset(w, h, o[0] * w, o[1] * h, w, h);
  }
  line(show, d) { this.pace.visible = show && d > .5; if (show) this.pace.position.x = d % (2 * L) > L ? 2 * L - d % (2 * L) : d % (2 * L); }

  /* One swimmer, one frame.
     s: { d yards into this leg, lengths, stroke, prev the stroke of the length before, state 'set' | 'go' | 'done', under, underTo,
          leave seconds until their feet leave the block, crouch 0..1, relay not the first leg, hold 0..1 through a wall stop or null,
          me, tired 0..1, since seconds since they touched, cheer, more another leg follows } */
  placeSwimmer(sw, s, dt) {
    const lap = Math.min(s.lengths - 1, Math.floor(s.d / L)), x = s.d - lap * L, dir = lap % 2 ? -1 : 1, t = this.time.value + sw.off, rem = L - x;
    const z = laneZ(sw.lane), back = s.stroke === 'Backstroke', wake = this.wakes[sw.lane - 1], R = sw.root, near = sw.lane === 4;
    const wall = () => { R.position.set(dir > 0 ? L : 0, 0, z); R.rotation.y = dir > 0 ? 0 : PI; };          // stand the frame at the wall ahead
    const hips = (h, y) => { R.position.set(dir > 0 ? h : L - h, y, z); R.rotation.y = dir > 0 ? 0 : PI; };
    R.visible = true; sw.tired = s.tired || 0; sw.u.uFlush.value = sw.tired; sw.dir = dir; let foam = 0;
    if (s.state === 'set') {
      R.rotation.y = 0; const off = s.leave < .3 ? 1 - s.leave / .3 : -1;
      if (back && !s.relay) { R.position.set(0, 0, z); if (off >= 0) { sw.move('drive', .1); sw.backDrive(off); } else { sw.move('set', .4); sw.backSet(s.crouch, t); } }
      else {
        R.position.set(-.04, .755, z);
        if (off >= 0) { sw.move('drive', .1); sw.drive(off, s.relay); } else if (s.relay) { sw.move('ready', .5); sw.relayReady(clamp(1 - (s.leave - .3) / .95, 0, 1), t); } else { sw.move('set', .4); sw.stand(s.crouch, t); }
      }
      sw.wet = false; if (!s.relay) wake.w = 0; return;
    }
    if (s.state === 'done') return this.placeDone(sw, s, t, z, wall);
    const flip = s.stroke === 'Freestyle' || back, last = lap === s.lengths - 1, early = !s.me, stop = last || (!flip && !early) ? -1.36 : flip ? -.62 : -.45;
    const at = h => h + mix(.62, stop, h / L);                                                              // hips, given how far the race says they are
    if (lap === 0 && x < Sim.AIR) {                                                                         // in the air
      const k = x / Sim.AIR; sw.move('fly', .12);
      if (back) { sw.backDive(k); hips(mix(1.10, at(Sim.AIR), k), .30 + .62 * k - .98 * k * k); } else { sw.dive(k); hips(mix(.51, at(Sim.AIR), k), 1.555 + .42 * k - 1.62 * k * k); }
      if (!sw.wet && k > (back ? .62 : .72)) { sw.wet = true; const e = mix(.51, at(Sim.AIR), k) + 1.25; this.splash(e, z, near ? 60 : 26, back ? 2.6 : 2.2, 1); }
      if (k > .9 && sw.beat !== 'in') { sw.beat = 'in'; this.splash(at(Sim.AIR) + .3, z, near ? 80 : 30, 3.2, .4); this.ring(at(Sim.AIR), z); }
      wake.set(at(x), z, dir, wake.w * .9); return;
    }
    if (s.hold !== null && !((s.prev || s.stroke) === 'Freestyle' || (s.prev || s.stroke) === 'Backstroke')) {      // both hands on the wall behind us
      const k = clamp(s.hold, 0, 1); sw.move(k < .24 ? 'wall1' : k < .52 ? 'wall2' : 'wall3', .16); R.position.set(dir > 0 ? 0 : L, 0, z); R.rotation.y = dir > 0 ? PI : 0; sw.openTurn(k); foam = .7;
    } else if (!last && flip && rem < 1.15) {                                                               // over they go
      const k = 1 - rem / 1.15; sw.move('flip', .14); sw.flip(k, back); hips(at(x), -.14 - .12 * bump(k, 0, 1)); foam = 1; if (Math.random() < dt * 50) this.splash(R.position.x - dir * .4, z, near ? 7 : 3, 2.6);
    } else if (!last && !flip && early && rem < .9) {
      const k = 1 - rem / .9; sw.move(k < .24 ? 'wall1' : k < .52 ? 'wall2' : 'wall3', .16); wall(); sw.openTurn(k); foam = .7;
    } else if (lap && x < .62) {                                                                            // feet on the wall, then not
      const was = s.prev || s.stroke, open = was === 'Butterfly' || was === 'Breaststroke', from = open ? 1.9 : PI, k = x / .62; sw.move('push', .16);
      sw.pushOff(k, back ? PI : mix(from, from * .55, k)); hips(at(x), mix(-.32, -.55, k)); foam = .5 * (1 - k);
    } else if (s.under) {
      const start = lap ? .62 : Sim.AIR, u = clamp((x - start) / Math.max(1, s.underTo - start), 0, 1), deep = lap ? .72 : 1.0, breast = s.stroke === 'Breaststroke';
      const y = -mix(lap ? .55 : .06, deep, ease(0, lap ? .3 : .34, u)) + (deep - .22) * ease(.55, 1, u), tilt = lap ? mix(0, .2, ease(.5, .8, u)) : mix(-.62, 0, ease(0, .34, u)) + .2 * ease(.5, .8, u);
      const from = lap && !back ? ((s.prev || s.stroke) === 'Butterfly' || (s.prev || s.stroke) === 'Breaststroke' ? 1.05 : 1.73) : 0; sw.move('under', .2);
      if (breast) { sw.pullout(u, t * 9); sw.hipRoll = sw.chestRoll = sw.headRoll = from * (1 - ease(0, .25, u)); sw.hipPitch += tilt * .7; sw.chestPitch += tilt * .7; sw.headPitch += tilt * .7; }
      else sw.streamline(ease(0, .15, u) * (1 - .35 * sw.tired), t * (13.5 - 3 * sw.tired), back ? PI : from * (1 - ease(0, .3, u)), tilt);
      hips(at(x), y); sw.beat = null; if (y < -.4 && Math.random() < dt * (near ? 26 : 8)) this.bubble(R.position.x + dir * .8, y - .1, z);
    } else if ((last || (!flip && !early)) && rem < .45) {                                                                         // stretching for it
      sw.move('reach', .18); sw.reach(s.stroke, s.cyc, L - at(x)); hips(at(x), -.09); foam = .9;
    } else {
      sw.move('swim', .3); sw.stroke(s.stroke, s.cyc, s.stroke === 'Butterfly' ? Math.floor(s.cyc) % 2 === 0 : Math.floor(s.cyc + .5) % (sw.tired > .6 ? 1 : 2) === 0 && !(rem < 3 && last)); foam = (s.stroke === 'Breaststroke' ? .5 : .95) * (1 - .25 * sw.tired);
      hips(at(x), (s.stroke === 'Breaststroke' ? -.10 : -.05) - .06 * sw.tired);
      const alt = flip, c = s.cyc * (alt ? 2 : 1) + (s.stroke === 'Butterfly' ? .02 : 0), beat = Math.floor(c), px = R.position.x;
      if (beat !== sw.beat && s.stroke !== 'Breaststroke') { sw.beat = beat; const fly = s.stroke === 'Butterfly', side = (beat % 2 ? 1 : -1) * dir * .2;       // the hand going in
        if (fly) for (const q of [-.26, .26]) this.splash(px + dir * 1.3, z + q, near ? 12 : 5, 1.9, dir); else this.splash(px + dir * (back ? 1.2 : 1.3), z + side, near ? 7 : 3, 1.2 + .5 * sw.tired, dir); }
      if (s.stroke !== 'Breaststroke' && Math.random() < dt * 34 * (1 - .6 * sw.tired)) this.splash(px - dir * 1.05, z, near ? 4 : 2, 1.9 - .7 * sw.tired, -dir);
    }
    wake.set(R.position.x + dir * .55, z, dir, mix(wake.w, foam, Math.min(1, dt * 6)));
  }
  /* Touched. On the wall, or if a teammate still has to dive over them, out of the way and out of the water. */
  placeDone(sw, s, t, z, wall) {
    const q = s.since; wall(); if (!s.more || q < 1.7) { sw.move('done', .45); sw.finished(t, s.cheer ? 1 : 0); }
    if (!s.more) { this.wakes[sw.lane - 1].w *= .96; return; }
    const R = sw.root, side = z + .92 * ease(.5, 1.7, q); R.position.z = side; if (q < 1.7) return;
    if (q < 3.7) { sw.move('climb', .35); sw.climb(ease(0, 1, (q - 1.7) / 1) + ease(0, 1, (q - 2.7) / 1), .3); return; }
    // Off to the side of the blocks to fold in half, then turn round and watch.
    const w = ease(3.7, 5.6, q), face = ease(6.4, 7.4, q); R.position.set(mix(-.55, -3 + sw.order, w), .3, side + .1); R.rotation.y = PI * (1 - face);
    if (w < 1) { sw.move('walk', .5); sw.walk(q * 7.5); } else if (q < 9) { sw.move('spent', .5); sw.spent(t); } else { sw.move('watch', .9); sw.stand(0, t, true); }
  }
  /* Behind the block, waiting their turn. */
  placeWaiting(sw, spot, up, excited) {
    const z = laneZ(sw.lane), t = this.time.value + sw.off, R = sw.root; R.visible = true; R.rotation.y = 0; sw.tired = 0; sw.u.uFlush.value = 0;
    if (up) { R.position.set(-.04, .755, z); sw.move('ready', .8); sw.relayReady(0, t); } else { const [x, dz] = [[-1.5, 0], [-2.2, .25], [-2.35, -.45]][spot - 1]; R.position.set(x, .3, z + dz); sw.move('wait', .5); sw.stand(0, t, excited); }
  }
  bubble(x, y, z) { const i = this.di = (this.di + 1) % this.maxDrops, j = i * 3; this.dp[j] = x + (Math.random() - .5) * .3; this.dp[j + 1] = y; this.dp[j + 2] = z + (Math.random() - .5) * .3; this.dv[j] = this.dv[j + 2] = 0; this.dv[j + 1] = .5 + Math.random() * .4; this.dl[i] = -1.2; }
  ring(x, z) { for (let k = 0; k < 26; k++) { const a = k / 26 * 2 * PI, i = this.di = (this.di + 1) % this.maxDrops, j = i * 3; this.dp[j] = x + Math.cos(a) * .3; this.dp[j + 1] = .03; this.dp[j + 2] = z + Math.sin(a) * .25; this.dv[j] = Math.cos(a) * 1.5; this.dv[j + 1] = 2.2; this.dv[j + 2] = Math.sin(a) * 1.5; this.dl[i] = 1.2; } }

  /* Camera. focus: {x, dir, under, mode} */
  aim(f, dt) {
    const p = this._p || (this._p = new T.Vector3()), a = this._a || (this._a = new T.Vector3()), t = this.time.value;
    const tall = innerHeight > innerWidth; let rate = 3.2;
    const z = laneZ(4);
    if (f.mode === 'orbit') { p.set(H + Math.cos(t * .05 + 2.2) * 15, 6.5 + Math.sin(t * .11) * 1.5, 14 * Math.sin(t * .05 + 2.2) * .4 + 11); a.set(H + Math.cos(t * .05 + 2.2) * 6, 0, -4); rate = 1; }
    else if (f.mode === 'team') { const s = Math.sin(t * .16); p.set(tall ? 4.4 : 4.2, 2.35, (tall ? 11.8 : 11) + s * .9); a.set(tall ? -.7 : -.9, tall ? 1.55 : 1.35, 4.6 + s * .4); rate = 1.6; }
    else if (f.mode === 'solo') { const s = Math.sin(t * .22); p.set(tall ? 2.75 : 3.5, tall ? 2.25 : 1.75, z + 1 + s * .5); a.set(-.3, tall ? 2.14 : 1.5, z); rate = 2.6; }
    else if (f.mode === 'intro') { p.set(4.6, 1.5, z + mix(6.5, 2.4, f.k)); a.set(-.6, .95, z + mix(3, -.2, f.k)); rate = 2; }
    else if (f.mode === 'set') { p.set(-3.6, 2.5, z + 2.6); a.set(5, .1, z - .5); rate = 2.4; }
    else if (f.mode === 'finish') { p.set(f.x - f.dir * 3.7, 1.25, z + 2.5); a.set(f.x - f.dir * .3, .15, z); rate = 2; }
    else if (f.mode === 'exchange' && this.view === 'tv') { p.set(tall ? 4.8 : 4.6, 1.75, z + 1.3); a.set(0, tall ? .5 : .7, z - (tall ? 0 : .5)); rate = 2.2; }
    else if (f.under && this.view === 'tv') { if (tall) { p.set(f.x + f.dir * 5.2, -1.35, z + 1.3); a.set(f.x + f.dir * .5, -1.35, z); } else { p.set(f.x + f.dir * 3.5, -1.25, z + 1.5); a.set(f.x + f.dir * .3, -.6, z); } rate = 9; }
    else if (this.view === 'top') { p.set(f.x + f.dir * 1.5, 14, z + 5); a.set(f.x + f.dir * 1.5, 0, z); }
    else if (this.view === 'chase') { p.set(f.x - f.dir * 5.2, 2.7, z + .9); a.set(f.x + f.dir * 5, 0, z); }
    else { p.set(f.x - f.dir * (tall ? 2 : 1.2), tall ? 3.5 : 2.6, z + (tall ? 5 : 4.6)); a.set(f.x + f.dir * (tall ? .8 : 1.6), tall ? -.9 : -.4, z - .7); }
    // Cut, don't fly, across the surface.
    if ((p.y < 0) !== (this.camPos.y < 0) || f.cut) { this.camPos.copy(p); this.camAt.copy(a); }
    const k = 1 - Math.exp(-rate * dt); this.camPos.lerp(p, k); this.camAt.lerp(a, k);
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
    const o = this._o || (this._o = new T.Object3D()); let n = 0;
    for (const team of this.lanes) for (const sw of team) if (sw && sw.root.visible) {
      sw.update(dt); const h = sw.hip, deck = h.x < -.08 || h.x > L + .08, y = deck ? .312 : -2.385, up = h.y - y;      // a soft shadow under everyone
      if (h.x < -.03 && h.x > -.8 && h.y > 1.2) continue; o.position.set(h.x + (deck ? 0 : sw.dir * .1 || 0), y, h.z); o.scale.set(deck ? .8 : 2.7, 1, deck ? .8 : 1.1 + up * .1); o.updateMatrix(); this.shades.setMatrixAt(n++, o.matrix);
    }
    this.shades.count = n; this.shades.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.maxDrops; i++) if (this.dl[i] < 0) {               // a bubble, rising
      const j = i * 3; this.dl[i] = Math.min(0, this.dl[i] + dt); this.dp[j + 1] += this.dv[j + 1] * dt; if (this.dp[j + 1] > -.05 || this.dl[i] === 0) { this.dl[i] = 0; this.dp[j + 1] = -50; }
    } else if (this.dl[i] > 0) {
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
