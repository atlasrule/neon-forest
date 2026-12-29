// Gnomes. Shy, curious, seldom seen. One instanced draw call; the skeleton lives in the shader.
import * as THREE from '../vendor/three.module.js';
import { mat, U } from './glsl.js';
import { rng, lerp, clamp, height, seaward, noise2, sstep } from './world.js';

function geo() {
  const pos = [],
    nor = [],
    aA = [],
    idx = [],
    v = new THREE.Vector3();
  const add = (g, part, m, fn, k = 0) => {
    const b = pos.length / 3,
      p = g.attributes.position,
      uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const u = uv ? uv.getX(i) : 0,
        w = uv ? uv.getY(i) : 0;
      if (fn) fn(v, u, w);
      if (m) v.applyMatrix4(m);
      pos.push(v.x, v.y, v.z);
      aA.push(part, u, w, k);
    }
    const id = g.index.array;
    for (const i of id) idx.push(b + i);
  };
  const T = (x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) =>
    new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(sx, sy, sz),
    );
  const lathe = (pts, n = 26) =>
      new THREE.LatheGeometry(
        pts.map((p) => new THREE.Vector2(...p)),
        n,
      ),
    sph = (a = 18, b = 12) => new THREE.SphereGeometry(1, a, b);
  // coat with folds, belt
  add(
    lathe([
      [0.001, 0.13],
      [0.17, 0.14],
      [0.185, 0.17],
      [0.17, 0.26],
      [0.152, 0.33],
      [0.15, 0.36],
      [0.14, 0.44],
      [0.1, 0.53],
      [0.05, 0.57],
      [0.001, 0.57],
    ]),
    0,
    null,
    (p, u) => {
      const f = 1 + 0.05 * Math.cos(u * 6.283 * 9) * clamp((0.36 - p.y) * 6, 0, 1);
      p.x *= f;
      p.z *= f;
    },
  );
  // head, nose, ears, cheeks
  add(sph(), 1, T(0, 0.645, 0, 0.098, 0.095, 0.092));
  add(sph(12, 8), 1, T(0, 0.632, 0.102, 0.034, 0.03, 0.036), null, 1);
  for (const s of [-1, 1]) {
    add(sph(10, 8), 1, T(s * 0.105, 0.645, -0.005, 0.016, 0.034, 0.024, 0, 0, s * -0.35));
    add(sph(10, 8), 1, T(s * 0.056, 0.62, 0.068, 0.024, 0.02, 0.02), null, 1);
    add(sph(12, 10), 8, T(s * 0.038, 0.668, 0.08, 0.0155, 0.0185, 0.012), null, s);
    add(sph(10, 6), 1, T(s * 0.04, 0.698, 0.082, 0.027, 0.009, 0.013, 0, 0, s * 0.25), null, 3);
  }
  // beard: combed strands
  add(
    sph(40, 16),
    1,
    null,
    (p, u, w) => {
      const y = p.y;
      const L = y < 0.2 ? 1.75 : 0.5;
      const st = 1 + 0.1 * Math.sin(u * 6.283 * 17 + y * 3) * (0.3 + Math.max(0, -y));
      p.x *= 0.108 * st * (1 - 0.45 * Math.max(0, -y) ** 1.5);
      p.y = 0.592 + y * 0.088 * L;
      p.z = 0.045 + p.z * 0.072 * st + Math.max(0, -y) * 0.038;
    },
    2,
  );
  for (const s of [-1, 1])
    add(sph(14, 8), 1, T(s * 0.036, 0.608, 0.108, 0.046, 0.017, 0.02, 0, s * 0.35, s * -0.35), null, 2);
  // hat: tall, crooked, with a brim roll
  add(
    lathe(
      [
        [0.085, 0.7],
        [0.168, 0.682],
        [0.182, 0.694],
        [0.16, 0.728],
        [0.118, 0.79],
        [0.082, 0.88],
        [0.058, 0.97],
        [0.034, 1.06],
        [0.016, 1.13],
        [0.001, 1.16],
      ],
      28,
    ),
    2,
    null,
    (p, u) => {
      const h = Math.max(0, p.y - 0.74);
      p.x *= 1 + 0.05 * Math.sin(u * 25 + p.y * 40) * Math.min(1, h * 6);
      p.z -= h * h * 0.75;
      p.x += h * h * 0.35 + Math.sin(p.y * 34) * 0.008 * Math.min(1, h * 5);
    },
  );
  add(sph(12, 8), 2, T(0.063, 1.155, -0.132, 0.024), null, 1);
  // arms, mittens
  for (const [s, id] of [
    [-1, 3],
    [1, 4],
  ]) {
    add(new THREE.CylinderGeometry(0.036, 0.046, 0.2, 12, 3), id, T(s * 0.142, 0.405, 0, 1, 1, 1, 0, 0, s * 0.12));
    add(sph(12, 8), id, T(s * 0.155, 0.285, 0.004, 0.036, 0.04, 0.036), null, 1);
  }
  // legs, boots
  for (const [s, id] of [
    [-1, 5],
    [1, 6],
  ]) {
    add(new THREE.CylinderGeometry(0.045, 0.042, 0.15, 12, 2), id, T(s * 0.068, 0.115, 0));
    add(
      sph(14, 10),
      id,
      T(s * 0.07, 0.036, 0.032, 0.05, 0.038, 0.082),
      (p) => {
        if (p.z > 0.5) p.y += (p.z - 0.5) * 0.9;
        if (p.y < -0.6) p.y = -0.6;
      },
      1,
    );
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aA', new THREE.Float32BufferAttribute(aA, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const material = () =>
  mat(
    /* glsl */ `
  attribute vec4 aA,iA,iB,iC; varying vec3 vP,vN,vL,vR; varying vec4 vA,vI;
  mat3 rx(float a){float c=cos(a),s=sin(a);return mat3(1,0,0, 0,c,s, 0,-s,c);} mat3 ry(float a){float c=cos(a),s=sin(a);return mat3(c,0,-s, 0,1,0, s,0,c);} mat3 rz(float a){float c=cos(a),s=sin(a);return mat3(c,s,0, -s,c,0, 0,0,1);}
  void main(){
    vec3 p=position,n=normal; float id=aA.x, ph=iA.x, sp=iA.y; float sw=sin(ph)*sp;
    if(id>7.5){ vec3 e=vec3(.038*aA.w,.668,.080); p=e+(p-e)*(1.+1.15*smoothstep(9.,22.,distance(instanceMatrix[3].xyz,cameraPosition))); }   // far off, the shine of an eye looks larger than the eye
    if(id>4.5&&id<6.5){ float s=id<5.5?1.:-1.; vec3 o=vec3(0.,.20,0.); mat3 r=rx(-s*sw*.95); p=r*(p-o)+o; n=r*n; p.y+=max(0.,s*cos(ph))*.05*sp; }
    vec3 sh=vec3(.142,.49,0.);
    mat3 ar=rx(-sw*.9);
    if(id>2.5&&id<3.5){ vec3 o=vec3(-.142,.49,0.); mat3 r=mix(0.,1.,iB.y)>.01? rz(-2.55*iB.y+sin(uTime*11.)*.32*iB.y)*rx(sw*.9*(1.-iB.y)):rx(sw*.9); p=r*(p-o)+o; n=r*n; }
    if(id>3.5&&id<4.5){ p=ar*(p-sh)+sh; n=ar*n; }
    if((id>.5&&id<2.5)||id>7.5){ vec3 o=vec3(0.,.57,0.);
      if(id>7.5){ float bl=step(.965,fract(uTime*.27+iB.w))+step(.985,fract(uTime*.41+iB.w*3.)); p.y=mix(p.y,.668,min(bl,1.)*.9); }
      mat3 r=ry(iA.z)*rx(iA.w)*rz(sin(uTime*.6+iB.w*8.)*.10);
      if(id>1.5&&id<2.5){ // the hat: iC = where its middle (xy) and tip (zw) have been left behind, iB.z = how far it still has to turn
        float f=clamp((p.y-.715)/.445,0.,1.); mat3 tw=ry(iB.z*f); p=tw*p; n=tw*n;
        vec2 b=mix(iC.xy,iC.zw,f), o=b*f*f, sl=b*2.*f/.445; p.xz+=o; p.y-=dot(o,o)*1.15; n.y-=dot(n.xz,sl); n=normalize(n); }
      if(id<1.5&&aA.w>1.5&&aA.w<2.5){ float f=max(0.,.60-p.y); p.xz+=iC.xy*f*1.3; }
      p=r*(p-o)+o; n=r*n; }
    if(id<4.5||id>6.5){ mat3 b=rx(sp*.30)*rz(sw*.09); p=b*p; n=b*n; p.y+=abs(cos(ph))*.035*sp + sin(uTime*2.+iB.w*7.)*.003; }
    vec4 w=instanceMatrix*vec4(p,1.); vP=w.xyz; vL=position; vN=normalize(mat3(instanceMatrix)*n); vA=aA; vI=iB; vR=rip(w.xyz); gl_Position=projectionMatrix*viewMatrix*w;
  }`,
    /* glsl */ `
  varying vec3 vP,vN,vL,vR; varying vec4 vA,vI;
  void main(){ vec3 V=normalize(cameraPosition-vP), N=normalize(vN); float nv=max(dot(N,V),0.); float id=vA.x, k=vA.w; vec3 al=vec3(.1), em=vec3(0.); float hue=vI.x;
    float cloth=.7+.5*texture2D(uNoise,vL.xy*3.+vL.z).b;
    if(id<.5){ al=mix(vec3(.035,.05,.10),pal(hue+.1)*.12,.35)*cloth; vec2 q=vec2(vA.y*9.,vL.y*13.+.35*sin(vA.y*31.)); q.x+=.5*mod(floor(q.y),2.); vec2 f=fract(q); float pt=1.-smoothstep(.55,1.,abs(f.x-.5)*2.+(1.-f.y)*.75); float lf=pt*(.35+.65*f.y); al=mix(vec3(.010,.016,.011),vec3(.060,.085,.045),lf)*(.5+.9*texture2D(uNoise,vL.xy*4.+vL.z).r); em=pal(hue+.08)*.02*(1.-smoothstep(.0,.08,abs(f.x-.5)))*step(.6,h21(floor(q)+3.)); }
    else if(id<1.5){ al=vec3(.20,.14,.115); if(k>2.5) al=vec3(.22); else if(k>1.5) al=vec3(.23,.24,.25)*(.55+.6*pow(.5+.5*sin(vA.y*107.+vL.y*30.),1.5)); else if(k>.5) al=vec3(.23,.12,.10); }
    else if(id<2.5){ float st=texture2D(uNoise,vec2(vA.y*3.,vL.y*.5)).a; al=mix(vec3(.05,.022,.016),pal(hue)*.10+vec3(.10,.05,.03),st)*cloth; vec2 q=vec2(vA.y*11.,vL.y*17.),id=floor(q); vec2 f=fract(q)-.5-(h22(id)-.5)*.5; float sp=step(.52,h21(id))*(1.-smoothstep(.10,.22,length(f))); al=mix(al,vec3(.30,.27,.24),sp*.6); em=pal(hue)*(sp*.05+.03*(1.-smoothstep(0.,.05,abs(vL.y-.695)))); if(k>.5) em=pal(hue+.1)*.10; }
    else if(id<4.5) al=k>.5?vec3(.16,.09,.05):vec3(.035,.05,.10)*cloth;
    else if(id<6.5) al=k>.5?vec3(.055,.03,.02):vec3(.05,.045,.05);
    else { vec2 e=normalize(vL-vec3(.038*k,.668,.080)).xy; al=vec3(.02); float iris=1.-smoothstep(.55,.95,length(e)); em=mix(vec3(.55,.42,.16),vec3(.20,.48,.42),step(.5,vI.w))*iris*(.65+.35*sin(uTime*.5+vI.w*9.))*(.34+1.0*smoothstep(9.,22.,distance(vP,cameraPosition))); }
    // no light of their own: a darker patch of the dark, and the faintest wet glint of an eye
    al=fair(al,1.15); vec3 lp=lamps(vP,N);
    float far=smoothstep(8.,24.,distance(vP,cameraPosition)); vec3 c=al*(night(vP,N)*(1.15+1.1*far)+lp*1.4)+em*step(7.5,id)+em*.25*step(id,7.5)+(textureLod(uGlow,wuv(vP.xz),3.).rgb*.5+vec3(.03,.045,.07))*pow(1.-nv,2.2)*.22+MOON*uMoonK*pow(1.-nv,2.)*max(dot(N,uMoon)*.6+.4,0.)*mix(moonlit(vP),1.,.45*far)*(.20+.26*far)+vR*(.1+al);
    finish(mist(c,vP),1.); }`,
  );

const MAX = 3;
const NEAR = 15,
  FAR = 30; // they live in this ring around you and never inside it
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// A soft cone on two springs, pushed by everything the wearer does: starts, stops, turns, footfalls and wind.
class Hat {
  constructor() {
    this.s = new Float32Array(10);
    this.reset();
  } // mid x z vx vz, tip x z vx vz, twist, twist speed
  reset() {
    this.s.fill(0);
    this.px = null;
  }
  update(dt, x, z, yaw, ph, sp, t) {
    const s = this.s;
    if (dt <= 0) return;
    if (this.px === null) {
      this.px = x;
      this.pz = z;
      this.py = yaw;
      this.vx = this.vz = 0;
    }
    const vx = (x - this.px) / dt,
      vz = (z - this.pz) / dt,
      yr = clamp(wrap(yaw - this.py) / dt, -14, 14),
      c = Math.cos(yaw),
      n = Math.sin(yaw);
    let ax = clamp((vx - this.vx) / dt, -70, 70),
      az = clamp((vz - this.vz) / dt, -70, 70);
    this.vx = vx;
    this.vz = vz;
    this.px = x;
    this.pz = z;
    this.py = yaw;
    const lx = ax * c - az * n,
      lz = ax * n + az * c,
      wx = vx * c - vz * n,
      wz = vx * n + vz * c; // into the head's own frame
    const N = Math.min(8, Math.ceil(dt / 0.006)),
      h = dt / N,
      br = Math.sin(t * 1.1) * 0.012,
      bob = Math.cos(ph * 2) * sp,
      sw = Math.sin(ph) * sp;
    for (let i = 0; i < N; i++) {
      const tx = -wx * 0.03 - yr * 0.016 + br,
        tz = -wz * 0.03;
      s[2] += (-120 * (s[0] - tx) - 8 * s[2] - lx * 0.1 - sw * 9) * h;
      s[3] += (-120 * (s[1] - tz) - 8 * s[3] - lz * 0.1 + bob * 11) * h;
      s[0] += s[2] * h;
      s[1] += s[3] * h;
      s[6] += (-62 * (s[4] - s[0] * 1.45) - 4.2 * s[6] - lx * 0.16 - sw * 7) * h;
      s[7] += (-62 * (s[5] - s[1] * 1.45) - 4.2 * s[7] - lz * 0.16 + bob * 9) * h;
      s[4] += s[6] * h;
      s[5] += s[7] * h;
      s[9] += (-70 * s[8] - 5 * s[9] - yr * 9) * h;
      s[8] += s[9] * h;
    }
    for (const k of [0, 1]) s[k] = clamp(s[k], -0.26, 0.26);
    for (const k of [4, 5]) s[k] = clamp(s[k], -0.42, 0.42);
    s[8] = clamp(s[8], -1.3, 1.3);
  }
}
// can you actually see that spot from here, between the trunks and over the ground?
const clear = (x, z, head, trees, skip) => {
  const dx = x - head.x,
    dz = z - head.z,
    L = Math.hypot(dx, dz),
    y = height(x, z) + 0.5;
  for (const k of trees) {
    if (!k.tr) continue;
    const ex = k.pos.x - head.x,
      ez = k.pos.z - head.z,
      u = (ex * dx + ez * dz) / L;
    if (u < 0.5 || u > L + 0.5) continue;
    let R = k.tr + 0.12;
    if (k.reach) {
      const h = (lerp(head.y, y, Math.min(1, u / L)) - k.pos.y) / k.scale / 0.4;
      if (h < 9) R = Math.max(R, Math.max(k.reach[Math.max(0, h | 0)], k.reach[Math.max(0, h | 0) + 1]) * k.scale);
    }
    if (k === skip) {
      if (R > k.tr + 0.9) return false;
      continue;
    }
    if (Math.abs(ex * dz - ez * dx) / L < R) return false;
  }
  for (let i = 1; i < 8; i++) {
    const f = i / 8;
    if (height(head.x + dx * f, head.z + dz * f) + 0.15 > lerp(head.y, y, f)) return false;
  }
  return true;
};
export class Gnomes {
  constructor(scene) {
    const g = geo();
    this.m = new THREE.InstancedMesh(g, material(), MAX);
    this.m.frustumCulled = false;
    this.m.renderOrder = 3;
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
    this.b = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
    g.setAttribute('iA', this.a);
    g.setAttribute('iB', this.b);
    this.c = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
    g.setAttribute('iC', this.c);
    scene.add(this.m);
    this.list = Array.from({ length: MAX }, (_, i) => ({
      i,
      on: false,
      pos: new THREE.Vector3(),
      yaw: 0,
      ph: i * 2,
      sp: 0,
      ly: 0,
      lp: 0,
      wave: 0,
      sink: 1,
      st: 'away',
      t: 0,
      hue: [0.02, 0.62, 0.19][i],
      sc: 0.8 + i * 0.06,
      tgt: new THREE.Vector3(),
      step: 0,
      hat: new Hat(),
    }));
    this.next = 18;
    this.count = 0;
  }
  spawn(head, fwd, trees, mush = this.mush || []) {
    const on = this.list.filter((g) => g.on).length;
    if (on > 2) return null;
    const free = this.list.filter((g) => !g.on),
      g = free[(Math.random() * free.length) | 0];
    // choose a tree far off, toward the edge of vision, whose flank you can really see
    const c = [];
    for (const t of trees) {
      if (t.kind !== 'tree' || t.tr < 0.2) continue;
      /* something to hide behind */ const dx = t.pos.x - head.x,
        dz = t.pos.z - head.z,
        d = Math.hypot(dx, dz);
      if (d < NEAR + 1 || d > FAR - 2 || seaward(t.pos.x, t.pos.z) > -4) continue;
      const a = (dx * fwd.x + dz * fwd.z) / d;
      if (a < 0.74 || a > 0.975 || this.list.some((o) => o.on && o.tree === t)) continue; // off to one side, but where you can see it
      for (const side of [-1, 1]) {
        this.place(g, head, 1, t, side);
        if (
          clear(g.pos.x, g.pos.z, head, trees, t) &&
          !mush.some((m) => {
            if (m.scale < 0.5) return false;
            const u = ((m.pos.x - head.x) * dx + (m.pos.z - head.z) * dz) / d;
            return u > 0 && u < d && Math.abs((m.pos.x - head.x) * dz - (m.pos.z - head.z) * dx) / d < m.scale * 0.5;
          })
        )
          c.push([t, side]);
      }
    }
    if (!c.length) return null;
    const [tree, side] = c[(Math.random() * c.length) | 0];
    Object.assign(g, {
      on: true,
      st: 'peek',
      t: 0,
      dur: 22 + Math.random() * 18,
      dash: null,
      cue: 0,
      tree,
      side,
      sink: 0,
      sp: 0,
      wave: 0,
      hit: false,
      hop: 0,
      seen: 0,
      out: 0,
      near: 1e9,
    });
    this.place(g, head, 0);
    g.yaw = Math.atan2(head.x - g.pos.x, head.z - g.pos.z);
    g.hat.reset();
    this.count++;
    // now and then it is already on its way: a small thing crossing from one trunk to the next at the edge of sight
    if (Math.random() < 0.38) {
      const dx = g.pos.x - head.x,
        dz = g.pos.z - head.z,
        s = dx * fwd.z - dz * fwd.x > 0 ? 1 : -1;
      g.st = 'flee';
      g.t = 0.2;
      g.dash = Math.atan2(dx, dz) + s * (1.25 + Math.random() * 0.3);
      g.yaw = g.dash;
      this.place(g, head, 1);
    }
    return g;
  }
  place(g, head, out, tree = g.tree, side = g.side) {
    const dx = tree.pos.x - head.x,
      dz = tree.pos.z - head.z,
      d = Math.hypot(dx, dz),
      R = tree.tr + 0.16;
    g.pos.x = tree.pos.x + (dx / d) * R * 0.7 - (dz / d) * side * R * out * 1.25;
    g.pos.z = tree.pos.z + (dz / d) * R * 0.7 + (dx / d) * side * R * out * 1.25;
  }
  // the heading nearest the wanted one without meeting the sea or a trunk; null when cornered
  steer(g, away, trees) {
    let best = null,
      score = -1e9;
    for (const o of [0, 0.3, -0.3, 0.6, -0.6, 0.95, -0.95, 1.3, -1.3]) {
      const a = away + o,
        sx = Math.sin(a),
        sz = Math.cos(a);
      if (seaward(g.pos.x + sx * 5, g.pos.z + sz * 5) > -5) continue;
      let s = -Math.abs(o) * 1.6 - Math.abs(wrap(a - g.yaw)) * 0.25;
      for (const k of trees) {
        if (!k.tr) continue;
        const ex = k.pos.x - g.pos.x,
          ez = k.pos.z - g.pos.z,
          u = ex * sx + ez * sz;
        if (u > 0 && u < 4.5 && Math.abs(ex * sz - ez * sx) < k.tr + 0.3) s -= 2;
      }
      if (s > score) {
        score = s;
        best = a;
      }
    }
    return best;
  }
  update(t, dt, head, fwd, vel, still, trees, step) {
    this.next -= dt * (1 + still * 0.6);
    if (this.next < 0)
      this.next = this.spawn(head, fwd, trees) ? (Math.random() < 0.25 ? 3 : 28 + Math.random() * 32) : 2;
    let n = 0;
    for (const g of this.list) {
      if (!g.on) continue;
      g.t += dt;
      const dx = g.pos.x - head.x,
        dz = g.pos.z - head.z,
        d = Math.hypot(dx, dz);
      let speed = 0,
        face = Math.atan2(-dx, -dz),
        look = true;
      if (d < NEAR - 5) {
        g.on = false;
        continue;
      } // you leapt towards it: nothing was ever there
      const closing = (vel.x * dx + vel.z * dz) / (d + 0.01); // how fast you come at them
      // it feels a gaze: look straight at it and it is only there for another moment
      if ((dx * fwd.x + dz * fwd.z) / (d * Math.hypot(fwd.x, fwd.z) + 0.001) > 0.985) g.seen += dt;
      if (g.st === 'peek') {
        if (g.cue < 3 && g.t > 0.5 + g.cue * 0.19) {
          g.cue++;
          step(g);
        } // a twig gives, somewhere over there
        if (g.hit || d < NEAR - 2 + clamp(closing, 0, 3) * 0.8) {
          g.st = 'flee';
          g.t = 0;
          g.hit = false;
        } else {
          const back = g.seen > 7 || g.t > g.dur;
          g.out = lerp(
            g.out,
            back ? -0.35 : 1.15 + 0.75 * Math.sin(t * 1.15 + g.i * 2) * sstep(1.5, 4, g.t),
            1 - Math.exp(-dt * (back ? 7 : 1.6)),
          );
          this.place(g, head, g.out);
          if (back && g.out < -0.2) {
            if (Math.random() < 0.7) {
              g.st = 'flee';
              g.t = 0;
            } else {
              g.on = false;
              continue;
            }
          }
        }
      } else {
        // a jump of fright, then away between the trunks until something hides it
        look = false;
        g.hop = g.t < 0.22 ? Math.sin((g.t / 0.22) * Math.PI) * 0.2 : 0;
        const a = this.steer(g, g.dash ?? Math.atan2(dx, dz), trees);
        if (a !== null) {
          face = a + Math.sin(g.t * 6 + g.i) * 0.22;
          speed = g.t < 0.16 ? 0 : 8.5;
        }
        if (a === null || d > FAR + 8 || g.t > 3.5) g.sink += dt * 1.4;
        if (g.sink >= 1 || (g.t > 1.3 && !clear(g.pos.x, g.pos.z, head, trees))) {
          g.on = false;
          continue;
        }
      }
      g.near = Math.min(g.near, d);
      g.sp = lerp(g.sp, speed > 2 ? 1 : 0, 1 - Math.exp(-dt * 10));
      g.ph += dt * (speed > 6 ? 31 : 0);
      if (speed > 0) {
        let nx = g.pos.x + Math.sin(g.yaw) * speed * dt,
          nz = g.pos.z + Math.cos(g.yaw) * speed * dt;
        for (const k of trees) {
          const ex = nx - k.pos.x,
            ez = nz - k.pos.z,
            e = Math.hypot(ex, ez),
            R = k.tr + 0.16;
          if (k.tr && e < R) {
            nx = k.pos.x + (ex / e) * R;
            nz = k.pos.z + (ez / e) * R;
          }
        }
        g.pos.x = nx;
        g.pos.z = nz;
        const s = Math.floor(g.ph / Math.PI);
        if (s !== g.step) {
          g.step = s;
          step(g);
        }
      }
      g.yaw += wrap(face - g.yaw) * (1 - Math.exp(-dt * (speed > 2 ? 13 : 4)));
      const wantY = look ? clamp(wrap(Math.atan2(-dx, -dz) - g.yaw), -1.2, 1.2) : 0;
      g.ly = lerp(g.ly, wantY, 1 - Math.exp(-dt * 5));
      g.lp = lerp(g.lp, look ? -Math.atan2(head.y - g.pos.y - 0.45, d) * 0.8 : 0, 1 - Math.exp(-dt * 5));
      g.hat.update(dt, g.pos.x, g.pos.z, g.yaw + g.ly, g.ph, g.sp, t + g.i * 3);
      const q = g.hat.s;
      this.c.setXYZW(n, q[0], q[1], q[4], q[5]);
      g.pos.y = height(g.pos.x, g.pos.z) - g.sink * 1.0 * g.sc * 1.2 + (g.hop || 0);
      _q.setFromAxisAngle(_u, g.yaw);
      _s.setScalar(g.sc * (1 - 0.2 * g.sink));
      _m.compose(g.pos, _q, _s);
      this.m.setMatrixAt(n, _m);
      this.a.setXYZW(n, g.ph, g.sp, g.ly, g.lp);
      this.b.setXYZW(n, g.hue, g.wave, q[8], g.i * 0.37);
      n++;
    }
    // one that nobody noticed comes back sooner than one that was watched
    for (const g of this.list) {
      if (g.on) g.was = true;
      else if (g.was) {
        g.was = false;
        if (g.seen < 0.8) this.next = Math.min(this.next, 14);
      }
    }
    this.m.count = n;
    this.m.visible = n > 0;
    this.m.instanceMatrix.needsUpdate = this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = true;
  }
}
const _q = new THREE.Quaternion(),
  _u = new THREE.Vector3(0, 1, 0),
  _s = new THREE.Vector3(),
  _m = new THREE.Matrix4();
