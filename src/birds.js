// Night birds. Dark on dark: a loose flock on its way somewhere, and two loners that work along the shore. Every feather is grown,
// wings bend at shoulder and wrist, and what the air does to them (glide, bank, hurry) decides how they beat.
import * as THREE from '../vendor/three.module.js';
import { mat, U } from './glsl.js';
import { rng, clamp, lerp, sstep, height, seaward, shoreZ } from './world.js';

const WR = 0.27; // how far out the wrist sits
function geo() {
  const pos = [],
    aA = [],
    aB = [],
    idx = [],
    put = (x, y, z, a, b) => {
      pos.push(x, y, z);
      aA.push(...a);
      aB.push(...b);
    };
  // aA: part (0 body, 1 wing, 2 tail), along a feather, across it, seed · aB: distance out along the wing, side
  const feather = (part, side, bx, by, bz, dx, dz, L, W, seed, tip = 0.8) => {
    const J = 6,
      k0 = pos.length / 3,
      l = Math.hypot(dx, dz);
    dx /= l;
    dz /= l;
    for (let j = 0; j <= J; j++)
      for (const u of [-1, 0, 1]) {
        const t = j / J,
          w =
            W * Math.pow(Math.sin(Math.PI * Math.min(0.5, 0.16 + t * 0.5)), 0.8) * (1 - Math.pow(t, 5 / tip)) + 0.0006,
          cv = 0.05 * L * t * t,
          x = bx + dx * t * L + dz * u * w,
          z = bz + dz * t * L - dx * u * w - cv * 0.6;
        put(
          side * x,
          by + (u ? 0 : 0.0025) - cv * 0.35,
          z,
          [part, t, u, seed],
          [part === 1 ? Math.max(x - 0.05, 0) : 0, side],
        );
        const i = u + 1;
        if (j && i) {
          const k = k0 + j * 3 + i;
          idx.push(k - 4, k - 3, k - 1, k - 1, k - 3, k);
        }
      }
  };
  // body: one smooth loft from bill to tail
  const Z = [
      [0.385, 0.0015, -0.004],
      [0.345, 0.006, -0.002],
      [0.312, 0.011, 0.002],
      [0.3, 0.022, 0.006],
      [0.28, 0.033, 0.01],
      [0.255, 0.037, 0.012],
      [0.225, 0.034, 0.01],
      [0.19, 0.038, 0.003],
      [0.14, 0.052, -0.004],
      [0.08, 0.064, -0.01],
      [0.01, 0.067, -0.012],
      [-0.07, 0.057, -0.008],
      [-0.14, 0.04, -0.002],
      [-0.2, 0.022, 0.002],
      [-0.25, 0.008, 0.003],
    ],
    C = 14;
  Z.forEach(([z, r, y], j) => {
    for (let i = 0; i <= C; i++) {
      const a = (i / C) * 6.28318;
      put(
        Math.sin(a) * r,
        y + Math.cos(a) * r * (j > 6 && j < 12 ? 0.86 : 1),
        z,
        [0, j / (Z.length - 1), Math.cos(a), 0.5],
        [0, 0],
      );
      if (j && i) {
        const k = j * (C + 1) + i,
          w = C + 1;
        idx.push(k - w - 1, k - 1, k - w, k - 1, k, k - w);
      }
    }
  });
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const t = i / 8,
        th = lerp(0.24, 1.42, t);
      feather(
        1,
        s,
        WR + 0.012 + 0.055 * t,
        0.004 - i * 0.0009,
        0.055 - 0.012 * t,
        Math.sin(th),
        -Math.cos(th),
        lerp(0.2, 0.325, Math.sin(Math.min(t * 1.15, 1) * 1.5708)),
        0.0195,
        i * 0.11,
        1.5,
      );
    } // primaries, a hand of long fingers
    for (let i = 0; i < 11; i++) {
      const t = i / 10;
      feather(
        1,
        s,
        lerp(0.052, WR + 0.012, t),
        0.006 - i * 0.0004,
        lerp(0.035, 0.052, t),
        0.05 + 0.14 * t,
        -1,
        lerp(0.155, 0.188, t),
        0.0225,
        0.3 + i * 0.07,
        1.2,
      );
    } // secondaries
    // the arm and its small covering feathers: a thick leading edge that thins backwards
    const M = 12,
      k0 = pos.length / 3,
      V = [
        [0.026, 0],
        [0.018, 0.005],
        [-0.006, 0.0075],
        [-0.046, 0.0062],
        [-0.092, 0.0035],
        [-0.034, -0.0015],
        [0.012, -0.0035],
      ];
    for (let j = 0; j <= M; j++) {
      const t = j / M,
        x = lerp(0.035, WR + 0.085, t),
        z0 = 0.06 + 0.032 * Math.sin(t * 2.6) - 0.05 * Math.pow(t, 6),
        k = 1 - 0.72 * Math.pow(t, 5);
      V.forEach(([z, y], i) => {
        put(
          s * x,
          y * k + 0.003,
          z0 + z * k,
          [1, 0.25 + 0.06 * i, 0.62, 0.1 + (0.8 * ((i * 7 + j * 3) % 5)) / 5],
          [Math.max(x - 0.05, 0), s],
        );
      });
      if (j)
        for (let i = 0; i < 7; i++) {
          const a = k0 + (j - 1) * 7 + i,
            b = k0 + (j - 1) * 7 + ((i + 1) % 7);
          idx.push(a, a + 7, b, b, a + 7, b + 7);
        }
    }
  }
  for (let i = 0; i < 9; i++) {
    const a = ((i - 4) / 4) * 0.36;
    feather(
      2,
      1,
      Math.sin(a) * 0.02,
      0.004 - Math.abs(i - 4) * 0.001,
      -0.205,
      Math.sin(a),
      -Math.cos(a),
      0.15 - 0.012 * Math.abs(a),
      0.0195,
      i * 0.1,
      1.2,
    );
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aA', new THREE.Float32BufferAttribute(aA, 4));
  g.setAttribute('aB', new THREE.Float32BufferAttribute(aB, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const material = () =>
  mat(
    /* glsl */ `
  attribute vec4 aA,iA; attribute vec2 aB; attribute vec4 iB; varying vec3 vP,vN; varying vec4 vA,vI; varying float vD;
  void main(){ vec3 p=position,n=normal; float ph=iA.x, am=iA.y, s=aB.y;                        // iA: wing phase, strength of the beat, tail spread, tilt of the head
    if(aA.x>.5&&aA.x<1.5){ float d=aB.x, w=${(WR - 0.05).toFixed(3)}, up=max(0.,cos(ph))*am;           // rising: wrist first, the hand folds and follows; falling: one broad blade
      float a1=.10+.62*am*sin(ph), a2=a1*.55-.10*(1.-am)+.85*am*sin(ph-1.05)-.42*up; float o=max(d-w,0.), i=min(d,w), th=p.y;
      float x=.05+cos(a1)*i+cos(a2)*o*(1.-.30*up), y=sin(a1)*i+sin(a2)*o; float a=d<w?a1:a2; x-=sin(a)*th; y+=cos(a)*th; float z=p.z-o*.62*up-i*.10*up+(d<w?0.:0.)-.10*o*am*cos(ph);
      y+=(p.z-.05)*(.16*am*cos(ph)*min(d*4.,1.)-.05);                                                    // the trailing edge gives in the beat
      if(abs(p.x)>.05) p=vec3(s*x,y,z); else p.y=th; float c=cos(a), sn=sin(a)*s; n=vec3(n.x*c-n.y*sn,n.x*sn+n.y*c,n.z); }
    else if(aA.x>1.5){ p.x*=.55+iA.z*1.5; p.y-=(p.z+.2)*.0+iA.z*(-.2-p.z)*.25; }
    else if(p.z>.18){ float k=smoothstep(.18,.27,p.z); p.y+=k*(.012-.010*am*sin(ph+.4))+k*iA.w*.03; }
    p.y-=.030*am*sin(ph-.35);                                                                                   // the body answers the wings
    vec4 w=instanceMatrix*vec4(p,1.); vP=w.xyz; vN=normalize(mat3(instanceMatrix)*n); vA=aA; vI=iB; vD=aB.x; gl_Position=projectionMatrix*viewMatrix*w; }`,
    /* glsl */ `
  varying vec3 vP,vN; varying vec4 vA,vI; varying float vD;
  void main(){ vec3 V=normalize(cameraPosition-vP), N=normalize(vN); if(!gl_FrontFacing) N=-N; float nv=max(dot(N,V),0.), body=step(vA.x,.5);
    float shaft=exp(-vA.z*vA.z*90.)*(1.-body), barb=.5+.5*sin((vA.y*46.+abs(vA.z)*7.)), fine=1.-smoothstep(3.,9.,distance(vP,cameraPosition));
    vec3 al=mix(vec3(.011,.012,.016),vec3(.026,.025,.028),mix(.4+.35*vA.w,.5-.5*vA.z,body))*(1.-.30*(1.-body)*smoothstep(.55,1.,vA.y)); al*=1.+fine*((barb-.5)*.35+shaft*.5);
    float cov=(1.-body)*step(.6,abs(vA.z))*step(abs(vA.z),.64); al*=1.-cov*(.45+.35*(.5+.5*sin(vD*120.+vA.y*30.))); al=fair(al,1.); vec3 c=al*(night(vP,N)+lamps(vP,N)*2.); c+=MOON*uMoonK*.030*pow(max(dot(-V,uMoon),0.),3.)*(1.-body)*(.6+.4*vA.y)+MOON*uMoonK*.008*pow(1.-nv,3.);     // moonlight through a spread wing
    float g=vI.y; if(g>.003){ float ed=smoothstep(.45,1.,abs(vA.z))*(1.-body), run=.5+.5*sin(vD*13.-uTime*2.1+vA.y*3.); vec3 q=pal(vI.x+.45*vD+.10*vA.y+uTime*.012);
      c+=q*g*(ed*(.18+.42*run)+shaft*.50+(1.-body)*(.030+.10*vA.y*vA.y*run)+body*(.03+.30*pow(1.-nv,2.5))); }     // what the mushroom shows: the light that runs in every quill
    finish(mist (c,vP),1.); }`,
    { side: THREE.DoubleSide },
  );

const FLOCK = 12,
  LONE = 2,
  N = FLOCK + LONE,
  wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export class Birds {
  constructor(scene, trees) {
    const g = geo(),
      r = rng(828);
    this.m = new THREE.InstancedMesh(g, material(), N);
    this.m.frustumCulled = false;
    this.m.renderOrder = 3;
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4);
    this.b = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4);
    g.setAttribute('iA', this.a);
    g.setAttribute('iB', this.b);
    scene.add(this.m);
    this.trees = trees.filter((t) => !t.always);
    this.glow = 0;
    this.gate = 0;
    this.lit = false;
    this.turn = 0;
    this.shown = 0;
    this.away = 14;
    this.out = true; // the first time they pass is a little after you arrive
    this.list = Array.from({ length: N }, (_, i) => {
      const lone = i >= FLOCK,
        k = lone ? 0 : i,
        side = k % 2 ? 1 : -1,
        row = Math.ceil(k / 2);
      return {
        i,
        lone,
        pos: new THREE.Vector3(0, -200, 0),
        v: new THREE.Vector3(),
        yaw: r() * 6,
        pitch: 0,
        roll: 0,
        ph: r() * 6,
        am: 1,
        beat: r() * 4,
        glide: false,
        f: (lone ? 1.9 : 2.7) * (0.94 + 0.12 * r()),
        sc: lone ? 1.45 : 1.02 + 0.16 * r(),
        off: new THREE.Vector3(side * row * 1.15 + (r() - 0.5) * 0.8, (r() - 0.5) * 0.9, -row * 1.35 - r() * 0.8),
        n: r() * 9,
        hue: 0.3 + 0.55 * r(),
        glow: 0,
        to: new THREE.Vector3(),
        t: 0,
      };
    });
    for (const b of this.list)
      if (b.lone) {
        b.pos.set(b.i === FLOCK ? -30 : 34, 5, -22);
        this.aim(b, b.pos);
      }
  }
  // tree tops under a point
  roof(x, z) {
    let y = Math.max(height(x, z), 0);
    for (const t of this.trees)
      if (Math.abs(t.pos.x - x) < 5 && Math.abs(t.pos.z - z) < 5) y = Math.max(y, t.pos.y + t.h);
    return y;
  }
  aim(b, hd) {
    const x = clamp(hd.x + (Math.random() - 0.5) * 90, -212, 212),
      s = 3 + Math.random() * 26;
    b.to.set(x, 2.6 + Math.random() * 4.5, shoreZ(x) - s);
    b.t = 25;
  }
  // the flock crosses the sky within sight of you, then is gone for a while
  pass(hd, f) {
    const a0 = Math.atan2(f.x, f.z) + (Math.random() - 0.5) * 1.0,
      side = Math.random() < 0.5 ? 1 : -1,
      R = 20 + Math.random() * 16,
      cx = hd.x + Math.sin(a0) * R,
      cz = hd.z + Math.cos(a0) * R,
      c = a0 + side * (1.25 + Math.random() * 0.6);
    this.way = [
      [cx - Math.sin(c) * 58, cz - Math.cos(c) * 58],
      [cx, cz],
      [cx + Math.sin(c + side * 0.35) * 42, cz + Math.cos(c + side * 0.35) * 42],
      [cx + Math.sin(c + side * 0.9) * 130, cz + Math.cos(c + side * 0.9) * 130],
    ];
    this.k = 1;
    this.alt = 3.5 + Math.random() * 5;
    this.out = false;
    this.shown++;
    const L = this.list[0];
    L.yaw = Math.atan2(cx - this.way[0][0], cz - this.way[0][1]);
    L.pos.set(this.way[0][0], this.roof(...this.way[0]) + this.alt, this.way[0][1]);
    for (const b of this.list)
      if (!b.lone && b.i) {
        this.slot(b, b.pos);
        b.yaw = L.yaw;
        b.pitch = b.roll = 0;
      }
  }
  slot(b, o) {
    const L = this.list[0],
      c = Math.cos(L.yaw),
      s = Math.sin(L.yaw),
      w = b.off;
    const t = U.uTime.value,
      x = w.x + Math.sin(t * 0.31 + b.n) * 0.5,
      z = w.z + Math.sin(t * 0.23 + b.n * 2) * 0.6;
    return o.set(L.pos.x + x * c + z * s, L.pos.y + w.y + Math.sin(t * 0.4 + b.n * 3) * 0.3, L.pos.z - x * s + z * c);
  }
  startle(b) {
    for (const o of this.list)
      if (o === b || (!b.lone && !o.lone)) {
        o.fright = 1.6 + Math.random();
        o.roll += (Math.random() - 0.5) * 0.8;
      }
    if (!b.lone) this.alt += 5;
    else b.to.y += 5;
  }
  update(t, dt, hd, f, trip, wing) {
    // neon comes and goes: half a minute or so of it, then plain dark birds again
    if (trip > 0.22) {
      this.turn -= dt;
      if (this.turn < 0) {
        this.lit = !this.lit;
        this.turn = this.lit ? 24 + Math.random() * 18 : 34 + Math.random() * 34;
      }
    } else {
      this.lit = false;
      this.turn = 8 + Math.random() * 14;
    }
    this.glow += ((this.lit ? sstep(0.15, 0.6, trip) : 0) - this.glow) * (1 - Math.exp(-dt * 0.5));
    for (const b of this.list) b.glow = lerp(b.glow, this.glow, 1 - Math.exp(-dt * (0.5 + 0.16 * (b.i % 7))));
    if (this.out) {
      this.away -= dt * (this.lit ? 3 : 1);
      if (this.away < 0) this.pass(hd, f);
    }
    const L = this.list[0];
    let n = 0,
      near = 1e9,
      nb = null;
    for (const b of this.list) {
      if (!b.lone && this.out) continue;
      let tx,
        ty,
        tz,
        sp = b.lone ? 6.4 : 8.6;
      b.fright = Math.max(0, (b.fright || 0) - dt);
      if (b.fright) sp *= 1.35;
      if (b.lone) {
        b.t -= dt;
        if (b.t < 0 || Math.hypot(b.to.x - b.pos.x, b.to.z - b.pos.z) < 7) this.aim(b, hd);
        tx = b.to.x;
        tz = b.to.z;
        ty = b.to.y;
      } else if (b === L) {
        let w = this.way[this.k];
        if (Math.hypot(w[0] - b.pos.x, w[1] - b.pos.z) < 9) {
          this.k++;
          w = this.way[this.k];
          if (!w) {
            this.out = true;
            this.away = 35 + Math.random() * 55;
            n = 0;
            for (const q of this.list) if (!q.lone) q.pos.y = -200;
            continue;
          }
        }
        [tx, tz] = w;
        b.chk = (b.chk || 0) - dt;
        if (b.chk < 0) {
          b.chk = 0.4;
          const l = 10;
          b.rf = Math.max(
            this.roof(b.pos.x, b.pos.z),
            this.roof(b.pos.x + Math.sin(b.yaw) * l, b.pos.z + Math.cos(b.yaw) * l),
          );
        }
        ty = b.rf + this.alt;
      } else {
        this.slot(b, _t);
        const d = _t.distanceTo(b.pos),
          k = 5;
        tx = _t.x + Math.sin(L.yaw) * k;
        ty = _t.y;
        tz = _t.z + Math.cos(L.yaw) * k;
        const ah = (_t.x - b.pos.x) * Math.sin(b.yaw) + (_t.z - b.pos.z) * Math.cos(b.yaw);
        sp = clamp(8.6 + ah * 0.9, 6, 13);
      }
      // turning is banking
      const want = Math.atan2(tx - b.pos.x, tz - b.pos.z),
        e = wrap(want - b.yaw),
        rate = clamp(e * 1.2, -1, 1) * (b.lone ? 0.75 : 1.1);
      b.rate = lerp(b.rate || 0, rate, 1 - Math.exp(-dt * 2.2));
      b.yaw = wrap(b.yaw + b.rate * dt);
      b.roll = lerp(b.roll, clamp(-b.rate * 0.85, -0.9, 0.9), 1 - Math.exp(-dt * 3));
      const vy = clamp((ty - b.pos.y) * 0.5, -2.2, 2.4);
      b.vy = lerp(b.vy || 0, vy, 1 - Math.exp(-dt * 1.5));
      b.sp = lerp(b.sp || sp, sp, 1 - Math.exp(-dt * 1.2));
      b.pitch = lerp(b.pitch, Math.atan2(b.vy, b.sp) * 0.8, 1 - Math.exp(-dt * 3));
      b.pos.x += Math.sin(b.yaw) * b.sp * dt;
      b.pos.z += Math.cos(b.yaw) * b.sp * dt;
      b.pos.y += b.vy * dt;
      {
        const fl = seaward(b.pos.x, b.pos.z) > 0 ? 1.2 : height(b.pos.x, b.pos.z) + 2.4;
        if (b.pos.y < fl) b.pos.y = lerp(b.pos.y, fl, 1 - Math.exp(-dt * 4));
      }
      // a few beats, then a glide; climbing or hurrying, no glide at all
      b.beat -= dt;
      if (b.beat < 0) {
        b.glide = !b.glide;
        b.beat = b.glide
          ? b.lone
            ? 2.5 + Math.random() * 4
            : 0.7 + Math.random() * 1.6
          : b.lone
            ? 1.6 + Math.random() * 2
            : 2.5 + Math.random() * 4;
      }
      const hard = b.vy > 0.5 || b.fright || b.sp > 9.6;
      b.am = lerp(b.am, b.glide && !hard ? 0.05 : hard ? 1.12 : 0.85, 1 - Math.exp(-dt * 3.4));
      const p0 = b.ph;
      b.ph += dt * 6.28318 * b.f * (0.55 + 0.45 * b.am) * (b.fright ? 1.35 : 1);
      const d = b.pos.distanceTo(hd);
      if (
        Math.floor((b.ph - 1.57) / 6.28318) !== Math.floor((p0 - 1.57) / 6.28318) &&
        b.am > 0.4 &&
        d < 17 &&
        d < near
      ) {
        near = d;
        nb = b;
      }
      if (d > 150) continue;
      _e.set(-b.pitch, b.yaw, b.roll, 'YXZ');
      _q.setFromEuler(_e);
      _s.setScalar(b.sc);
      _m.compose(b.pos, _q, _s);
      this.m.setMatrixAt(n, _m);
      this.a.setXYZW(n, b.ph, b.am, clamp(Math.abs(b.rate) * 0.5 + (b.glide ? 0.25 : 0) - b.vy * 0.1, 0, 0.8), b.pitch);
      this.b.setXYZW(n, b.hue, b.glow, b.i, 0);
      n++;
    }
    if (nb) wing(nb, 1 - near / 17);
    this.m.count = n;
    this.m.visible = n > 0;
    this.m.instanceMatrix.needsUpdate = this.a.needsUpdate = this.b.needsUpdate = true;
  }
}
const _t = new THREE.Vector3(),
  _e = new THREE.Euler(),
  _q = new THREE.Quaternion(),
  _s = new THREE.Vector3(),
  _m = new THREE.Matrix4();
