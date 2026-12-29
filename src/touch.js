// How the wood feels you: plants that stay bent where you passed, footprints, what comes near when you are still, and what the hands feel.
import * as THREE from '../vendor/three.module.js';
import { U, mat, pal } from './glsl.js';
import { clamp, lerp, sstep, height, seaward, swashJS } from './world.js';

// ---------- trodden ground: when and which way each 20 cm of plants was last pushed. Written only when you move; the shader works out how far it has risen again ----------
const N = 128,
  CELL = 0.2;
export class Trail {
  constructor() {
    this.d = new Float32Array(N * N * 4);
    for (let i = 0; i < N * N; i++) this.d[i * 4] = -999;
    const t = (this.tex = new THREE.DataTexture(this.d, N, N, THREE.RGBAFormat, THREE.FloatType));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.needsUpdate = true;
    U.uTrail.value = t;
  }
  press(x, z, r, mx, mz, k, T) {
    const d = this.d,
      i0 = Math.floor((x - r) / CELL),
      i1 = Math.floor((x + r) / CELL),
      j0 = Math.floor((z - r) / CELL),
      j1 = Math.floor((z + r) / CELL);
    let hit = false;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const dx = (i + 0.5) * CELL - x,
          dz = (j + 0.5) * CELL - z,
          l = Math.hypot(dx, dz) || 0.01,
          s = k * (1 - sstep(r * 0.45, r * 1.1, l));
        if (s < 0.05) continue;
        const q = ((((j % N) + N) % N) * N + (((i % N) + N) % N)) * 4;
        if (d[q + 3] * (1 - sstep(1.5, 18, T - d[q])) > s) continue;
        const e = Math.min(1, l / 0.15) * 0.75;
        d[q] = T;
        d[q + 1] = ((dx / l) * e + mx * 0.6) * s;
        d[q + 2] = ((dz / l) * e + mz * 0.6) * s;
        d[q + 3] = s;
        hit = true;
      }
    if (hit) this.tex.needsUpdate = true;
  }
}

// ---------- footprints: small decals, so ground without prints costs nothing. In the wood they glow and fade; in sand they stay until water takes them ----------
export class Prints {
  constructor(scene) {
    const n = (this.n = 96),
      p = new THREE.PlaneGeometry(2, 2, 3, 6),
      g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', p.attributes.position);
    g.setIndex(p.index);
    g.instanceCount = 0;
    this.A = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.B = new THREE.InstancedBufferAttribute(new Float32Array(n * 4).fill(-999), 4);
    g.setAttribute('iA', this.A);
    g.setAttribute('iB', this.B);
    this.g = g;
    this.i = 0;
    this.chk = 0;
    // iA: place, heading, left/right · iB: made at, 0 wood 1 sand, washed at, hue
    const m = (this.m = new THREE.Mesh(
      g,
      mat(
        /* glsl */ `attribute vec4 iA,iB; varying vec2 vU; varying vec3 vP; varying vec4 vB; varying float vH;
      void main(){ vec2 f=vec2(sin(iA.z),cos(iA.z)), r=vec2(-f.y,f.x); vec2 x=iA.xy+r*position.x*.092+f*position.y*.180; float y=textureLod(uHgt,wuv(x),0.).r+.012+.03*(1.-iB.y); vP=vec3(x.x,y,x.y); vU=vec2(position.x*iA.w,position.y); vB=iB; vH=iA.z;
        gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); vec3 d=cameraPosition-vP; vec4 q=projectionMatrix*viewMatrix*vec4(vP+d/length(d)*.09,1.); gl_Position.z=q.z/q.w*gl_Position.w; }`,
        /* glsl */ `varying vec2 vU; varying vec3 vP; varying vec4 vB; varying float vH;
      float e(vec2 p,vec2 c,vec2 r){ p=(p-c)/r; return exp(-dot(p,p)*1.5); }
      // one soft hollow: heel, outer edge and ball run into each other, the toes are only a hint
      float sole(vec2 u){ vec2 p=u*vec2(1.60,1.42); float o=1.-e(p,vec2(.03,-.70),vec2(.46,.40)); o*=1.-.80*e(p,vec2(.25,-.20),vec2(.36,.58)); o*=1.-e(p,vec2(.0,.28),vec2(.66,.42)); o*=1.-.62*e(p,vec2(-.36,.80),vec2(.27,.25)); o*=1.-.52*e(p,vec2(-.02,.86),vec2(.24,.21)); o*=1.-.48*e(p,vec2(.25,.77),vec2(.24,.21)); o*=1.-.42*e(p,vec2(.46,.63),vec2(.22,.20)); vec2 q=smoothstep(vec2(1.),vec2(.72),abs(u)); return smoothstep(.10,.92,1.-o)*q.x*q.y; }
      void main(){ float a=uTime-vB.x, sand=vB.y, h=sole(vU), L=distance(vP,cameraPosition), far=exp(-L*.10); float gone=vB.z>0.?1.-smoothstep(.1,1.6,uTime-vB.z):1.; 
        float in_=smoothstep(0.,.5,a), live=in_*mix(pow(max(1.-a/16.,0.),1.6),1.-smoothstep(150.,240.,a),sand)*gone; if(live*far<.004) discard;
        vec3 c=mix(pal(vB.w),vec3(.45,.62,.80),.22)*h*h*(3.-2.*h)*.105*(1.-sand); float al=h*.22*(1.-sand);
        if(sand>.5){ vec2 g=vec2(sole(vU+vec2(.07,0.))-sole(vU-vec2(.07,0.)),sole(vU+vec2(0.,.05))-sole(vU-vec2(0.,.05)))/vec2(.14*.092,.10*.180)*.0120; g.x*=vU.x==0.?1.:1.; vec2 f=vec2(sin(vH),cos(vH)), r=vec2(-f.y,f.x); vec2 w=(r*g.x*sideOf()+f*g.y); float lit=dot(w,normalize(uMoon.xz+1e-4))*min(length(uMoon.xz)/max(uMoon.y,.25),2.);
          lit/=1.+abs(lit)*.7; float edge=h*(1.-h)*2.; al=clamp(h*.40+max(lit,0.)*.50,0.,.75); c=MOON*uMoonK*max(-lit,0.)*.045+MOON*uMoonK*edge*.004; c+=vec3(.02,.30,.52)*h*h*.075*pow(max(1.-a/11.,0.),2.)*(.3+.7*vB.w); }
        finish(c*live*far,al*live*far); }`.replace(
          'sideOf()',
          '(dFdx(vU.x)*dot(dFdx(vP.xz),r)+dFdy(vU.x)*dot(dFdy(vP.xz),r)>0.?1.:-1.)',
        ),
        {
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.CustomBlending,
          blendSrc: THREE.OneFactor,
          blendDst: THREE.OneMinusSrcAlphaFactor,
        },
      ),
    ));
    m.frustumCulled = false;
    m.renderOrder = 6;
    scene.add(m);
  }
  add(x, z, yaw, side, hue, T) {
    const y = height(x, z),
      inl = -seaward(x, z);
    if (inl < 8 && this.under(x, z, y, T)) return;
    const sand = inl < 8.5 ? 1 : 0,
      i = this.i;
    this.i = (i + 1) % this.n;
    this.g.instanceCount = Math.max(this.g.instanceCount, i + 1);
    this.A.setXYZW(i, x, z, yaw, side);
    this.B.setXYZW(i, T, sand, -1, sand ? 1 - sstep(3, 7, inl) : hue);
    this.A.needsUpdate = this.B.needsUpdate = true;
  }
  under(x, z, y, T) {
    return (seaward(x, z) > 0 && U.uTide.value > y) || swashJS(x, T).y + U.uTide.value > y + 0.004;
  }
  update(T) {
    const b = this.B.array,
      a = this.A.array;
    for (let k = 0; k < 16; k++) {
      const i = (this.chk = (this.chk + 1) % this.n);
      if (b[i * 4] < 0 || b[i * 4 + 1] < 0.5 || b[i * 4 + 2] > 0) continue;
      const x = a[i * 4],
        z = a[i * 4 + 1];
      if (this.under(x, z, height(x, z), T)) {
        b[i * 4 + 2] = T;
        this.B.needsUpdate = true;
      }
    }
  }
}

// ---------- stillness: slowly earned, quickly lost ----------
export class Calm {
  constructor() {
    this.v = 0;
    this.rest = 0;
    this.lost = -99;
  }
  // returns true at the moment a sudden movement breaks it
  update(dt, T, head, sp, hv) {
    const sudden = sp > 0.7 || hv > 1.5,
      settled = sp < 0.22 && hv < 0.55,
      was = this.v;
    this.rest = settled ? this.rest + dt : 0;
    this.v = clamp(was + (sudden ? -dt / 0.9 : settled ? (this.rest > 4 ? dt / 28 : 0) : -dt * 0.12), 0, 1);
    const r = U.uRest.value;
    if (this.v < 0.02) r.copy(head);
    else r.lerp(head, 1 - Math.exp(-dt / 4));
    U.uCalm.value = this.v;
    if (sudden && was > 0.2 && T - this.lost > 2.5) {
      this.lost = T;
      return true;
    }
    return false;
  }
}
// one firefly that may settle on a quiet hand
export class Lander {
  constructor() {
    this.st = 'away';
    this.w = 0;
    this.p = new THREE.Vector3();
    this.h = null;
    this.next = 0;
    this.q = [0, 0];
  }
  update(dt, T, calm, hands, buzz) {
    hands.forEach((h, i) => {
      this.q[i] = h.pos.y > -100 && h.src && h.vel.length() < 0.16 && !h.down ? this.q[i] + dt : 0;
    });
    const u = U.uLand.value,
      h = this.h,
      bad = h && (h.pos.y < -100 || h.vel.length() > 0.6 || h.down || calm < 0.3);
    if (this.st === 'away') {
      if (calm > 0.5 && T > this.next) {
        const i = this.q[0] > this.q[1] ? 0 : 1;
        if (this.q[i] > 3) {
          this.h = hands[i];
          this.st = 'come';
          this.w = 0;
        }
      }
    } else if (this.st === 'come') {
      this.w = Math.min(1, this.w + dt / 6);
      if (bad) this.leave(T);
      else if (this.w === 1) {
        this.st = 'sit';
        this.t = T + 12 + Math.random() * 16;
        buzz(h, 0.07, 10);
      }
    } else if (this.st === 'sit') {
      if (bad || T > this.t) this.leave(T);
    } else {
      this.w = Math.max(0, this.w - dt / 3.5);
      this.p.y += dt * 0.35;
      if (!this.w) this.st = 'away';
    }
    if (this.st === 'come' || this.st === 'sit') {
      const h = this.h,
        e = (1 - this.w) * 0.3;
      this.p.set(
        h.pos.x + Math.sin(T * 2.1) * e,
        h.pos.y + 0.012 + e * (1 + 0.5 * Math.sin(T * 2.9)),
        h.pos.z + Math.cos(T * 1.7) * e,
      );
    }
    u.set(this.p.x, this.p.y, this.p.z, sstep(0, 1, this.w));
  }
  leave(T) {
    this.st = 'go';
    this.next = T + 25 + Math.random() * 30;
  }
}

// ---------- what the hands feel: faint, and only while there is something to feel ----------
export class Feel {
  constructor(net) {
    this.net = net;
  }
  thread(x, z) {
    // strength of the mycelium within a hand's width, and the light now passing along it
    const [r, g] = this.net.touch(x, z);
    return r < 40
      ? 0
      : (0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin((g / r) * 6.283 - U.uTime.value * 0.42), 5)) *
          Math.min(1, r / 160);
  }
  swell(h, k) {
    h.sw = { t: 0, k };
  }
  update(h, dt, T, on, buzz) {
    const v = h.vel.length();
    h.trav = (h.trav || 0) + v * dt;
    const rough = (step, a, ms) => {
      if (h.trav > step * (0.6 + 0.8 * Math.random())) {
        h.trav = 0;
        buzz(h, a * (0.4 + 0.6 * Math.random()), ms);
      }
    };
    if (h.sw) {
      const x = (h.sw.t += dt) / 0.2;
      if (x >= 1) h.sw = null;
      else {
        buzz(h, h.sw.k * Math.sin(Math.PI * x), 18);
        return;
      }
    } // a soft cap gives, and comes back
    if (on === 'bark') {
      rough(0.014, 0.2, 7);
      if (h.lit < 0.25) h.lit = 0.25;
      return;
    } // ridge after ridge
    if (h.wet) {
      rough(0.05, 0.09, 14);
      return;
    }
    const x = h.pos.x,
      z = h.pos.z,
      inl = -seaward(x, z);
    if (inl < 9) return;
    const y = h.pos.y - height(x, z);
    if (y < 0.24 && v < 0.4) {
      const k = this.thread(x, z);
      if (k > 0) {
        const b = (T / 1.7) % 1,
          e = Math.exp(-((b - 0.15) ** 2) * 160) + 0.55 * Math.exp(-((b - 0.36) ** 2) * 160);
        if (e > 0.1) buzz(h, 0.16 * k * e, 18);
        h.lit = Math.max(h.lit, 0.3 * k * e);
      }
    } // slow double beat of the threads
    else if (y < 0.5 && v > 0.25) rough(0.05, 0.07, 6); // grass
  }
}
