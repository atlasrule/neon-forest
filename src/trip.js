// The mushroom that lets you see. One number, uTrip (0..1), and one slow heartbeat, uBeat, reach every material in the wood;
// nothing is laid over the picture and the camera is never touched. What was always there simply becomes visible.
import * as THREE from '../vendor/three.module.js';
import { mat, U, pal } from './glsl.js';
import { rng, clamp, lerp, sstep, height, seaward, onPath, CIRCLE, bank, WALK, Grid } from './world.js';
import { PX } from './fx.js';
import { SONG } from './song.js';

const smooth = (a, b, x) => {
  x = clamp((x - a) / (b - a), 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
};
export const ONSET = 80,
  PEAK = 240,
  FADE = 340,
  END = 392; // seconds after the last bite

export class Trip {
  constructor() {
    this.age = 1e9;
    this.dose = 0;
    this.level = 0;
    this.leaving = false;
    this.beat = 0;
    this.next = 0;
    this.bites = 0;
    this.dial = 1;
    try {
      this.dial = clamp(+localStorage.getItem('trip') || 1, 0.25, 1);
    } catch {}
  }
  // song: the music this trip follows, if there is any, see song.js
  get on() {
    return this.age < END || !!this.song?.busy;
  }
  get phase() {
    return this.level < 0.004 && !this.on
      ? 'none'
      : this.leaving
        ? 'leaving'
        : this.age < ONSET
          ? 'onset'
          : this.age < PEAK
            ? 'peak'
            : this.age < FADE
              ? 'decay'
              : 'recovery';
  }
  bite(p) {
    if (!this.on) {
      this.dose = 0;
      this.bites = 0;
      U.uTripO.value.copy(p);
      this.beat = 0;
      this.next = 34;
    }
    this.bites++;
    this.dose = Math.min(1, this.dose ? this.dose + 0.22 : 0.78);
    this.age = this.on ? Math.min(this.age, ONSET * 0.8) : 0;
    this.leaving = false;
  }
  leave() {
    if (this.song?.busy) return this.song.leave();
    if (this.level > 0.004 || this.on) {
      this.leaving = true;
      this.age = 1e9;
    }
  }
  adjust(d) {
    this.dial = clamp(this.dial + d, 0.25, 1);
    try {
      localStorage.setItem('trip', this.dial.toFixed(2));
    } catch {}
  }
  // while music plays: everything comes from its clock, nothing from dt but what only softens a change of the dial
  follow(dt) {
    const s = this.song,
      [a, b, x] = s.chord,
      soft = Math.exp(-dt / 0.4);
    if (!this.led) {
      this.led = true;
      this.turned = this.dial;
      this.rest = this.level; // of a trip that was just being left
    }
    this.rest *= soft;
    this.turned = lerp(this.dial, this.turned, soft);
    const k = s.stay * this.turned;
    this.age = s.t; // only for the surprises in journey()
    this.leaving = s.gone !== null;
    this.level = Math.min(Math.max(s.level * k, this.rest), 1);
    this.beat = s.beat;
    U.uPeak.value = s.peak * k;
    U.uKick.value = s.kick * k;
    U.uThump.value.set(s.thump * k, SONG.thump.near);
    s.sweep(U.uWave.value, U.uWaveO.value, U.uWaveK.value, k);
    U.uLag.value = s.lag;
    U.uCover.value = s.cover * k;
    pal(a, _t).lerp(pal(b, _s), x);
    U.uChord.value.set(_t.x, _t.y, _t.z, SONG.chords.lean);
  }
  update(dt) {
    if (this.song?.on) this.follow(dt);
    else this.alone(dt);
    U.uTrip.value = this.level;
    U.uBeat.value = this.beat;
    U.uFlow.value += dt * 0.022 * this.level;
    return this.level;
  }
  alone(dt) {
    if (this.led) {
      // the last note: from here on it is as if nothing had been eaten, and the heart beats on from where it is
      this.led = this.leaving = false;
      this.age = 1e9;
      this.level = U.uPeak.value = U.uLag.value = U.uCover.value = U.uKick.value = 0;
      U.uThump.value.set(0, 0);
      U.uChord.value.set(0, 0, 0, 0);
      U.uWaveK.value.set(0, 0, 0, 0);
    }
    this.age += dt;
    const a = this.age,
      want = this.on
        ? smooth(0, ONSET, a) * (1 - 0.84 * smooth(PEAK, FADE, a)) * (1 - smooth(FADE, END, a)) * this.dose * this.dial
        : 0;
    this.level += (want - this.level) * (1 - Math.exp(-dt / (this.leaving ? 0.4 : 3)));
    if (this.level < 0.0015 && !this.on) {
      this.level = 0;
      this.leaving = false;
    }
    this.beat += dt / lerp(8.5, 10.5, this.level);
  }
}

// ---------- light with real places in space: motes at every depth, pulses climbing from tree to tree, and a seed head whose spirals never settle ----------
export class Visions {
  constructor(scene, trees) {
    const r = rng(777),
      P = [],
      B = [],
      C = [],
      put = (a, b, c) => {
        P.push(...a);
        B.push(...b);
        C.push(...c);
      };
    for (let i = 0; i < 1500; i++) put([r(), r(), r()], [r(), r(), r()], [0, r(), r(), r()]);
    // room for which trees speak to which; see link()
    const LINKS = 62,
      STEPS = 22;
    this.at0 = P.length / 3;
    this.links = Array(LINKS).fill(null);
    this.trees = trees.filter((t) => !t.always && t.scale > 0.7);
    this.r = rng(778);
    for (let i = 0; i < LINKS * STEPS; i++) put([0, -99, 0], [0, -99, 0], [1, (i % STEPS) / STEPS, 0, 0]);
    // a seed head: every seed a golden angle on from the last. Let that angle drift by a hair and the spirals regroup into new arms
    const NS = 1500;
    for (let i = 0; i < NS; i++) put([(i + 0.5) / NS, i, 0], [r(), 0, 0], [2, 0, 0, 0]);
    const G = new THREE.BufferGeometry();
    G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    G.setAttribute('aB', new THREE.Float32BufferAttribute(B, 3));
    G.setAttribute('aC', new THREE.Float32BufferAttribute(C, 4));
    const cy = height(CIRCLE.x, CIRCLE.z) + 2.5;
    this.m = new THREE.Points(
      G,
      mat(
        /* glsl */ `
      attribute vec3 aB; attribute vec4 aC; uniform float uPx; varying vec3 vC; varying float vK;
            void main(){ vec3 p; float sz=.008, k=0.; vec3 col; vK=0.;
        if(aC.x<.5){ // dust that was always in the air
          const float R=13.; vec3 q=position*vec3(2.*R,1.,2.*R); float t=uTime*.05;
          q.xz+=1.6*vec2(sin(t*1.7+aC.y*40.+q.z*.35),cos(t*1.3+aC.z*40.+q.x*.31)); vec2 x=uHead.xz+mod(q.xz-uHead.xz+R,2.*R)-R; vec4 H=textureLod(uHgt,wuv(x),0.);
          p=vec3(x.x,max(H.r,0.)+.08+5.2*fract(position.y+uTime*.006*(.4+aC.w))*(.3+.7*aB.x)+.18*sin(t*6.+x.x*.8+x.y*.6),x.y); float L=length(p-cameraPosition);
          k=step(aC.w,uTrip*1.1)*(1.-smoothstep(R*.72,R*.98,length(x-uHead.xz)))*smoothstep(.5,1.2,L); float hp=heart(p); k*=(.03+.30*hp*hp)*(1.+1.2*uAud.x)*(.25+.75*aB.z)*smoothstep(0.,.10,fract(position.y+uTime*.006*(.4+aC.w)))*smoothstep(1.,.85,fract(position.y+uTime*.006*(.4+aC.w)));
          col=pal(.50+.28*sin(p.x*.13+uTime*.02)+.16*sin(p.z*.17-uTime*.015)+.12*p.y*.3); sz=.004+.007*aB.y*aB.y;
        } else if(aC.x<1.5){ // a thought on its way: up one trunk, across, and down into the roots of the next
          float t=fract(uBeat*.17+aC.z*7.)*1.25-aC.y*.040; float h=aC.w*.60; vec3 A=position, Z=aB; float a=t*11.+aC.z*40., up=smoothstep(0.,.36,t), dn=smoothstep(.62,1.,t), ac=smoothstep(.30,.70,t);
          p=mix(A,Z,ac); p.y+=h*up*(1.-dn)+1.1*sin(3.1416*ac)*sin(3.1416*ac)+.15; float rr=mix(.62,.16,up*(1.-dn)); p.xz+=rr*vec2(cos(a),sin(a)); p+=.10*sin(vec3(3.1,2.3,2.7)*t*6.+aC.z*30.);
          k=step(0.,t)*(1.-smoothstep(.95,1.,t))*pow(1.-aC.y,1.6)*smoothstep(.30,.60,uTrip)*step(fract(aC.z*13.7+floor(uBeat*.17+aC.z*7.)*.381),.30+.45*uTrip)*1.25; col=pal(aC.z*3.+.25*t+uTime*.004); sz=.036*(1.-.75*aC.y); vK=1.;
        } else { // the seed head over the pool
          vec3 C=vec3(${CIRCLE.x.toFixed(2)},${cy.toFixed(2)},${CIRCLE.z.toFixed(2)}); float open=smoothstep(.36,.74,uTrip), i=position.y, u=position.x, y=1.-2.*u, an=i*(2.399963+.0011*sin(uTime*.023)+.0004*sin(uTime*.061))+uTime*.03, hb=heart(C), ph=acos(clamp(y,-1.,1.));
          float R=(1.25+.10*hb)*(1.+.13*sin(ph*5.-uTime*.16)+.05*sin(an*8.+ph*3.))*mix(.25,1.,open); vec3 d=vec3(sin(ph)*cos(an),y,sin(ph)*sin(an)); p=C+d*R;
          float fc=dot(d,normalize(cameraPosition-C)); k=open*(.06+.94*smoothstep(-.15,.55,fc))*(.35+.65*pow(.5+.5*sin(ph*5.-uTime*.16),2.))*(.6+.6*hb);
          col=pal(.20+.17*sin(ph*2.5-uTime*.05)+.10*sin(an*3.)); sz=.030*(.55+.45*sin(ph)); vK=.5; }
        vec4 v=viewMatrix*vec4(p,1.); float L=-v.z; vC=col*k*uTripG*smoothstep(.2,.8,L)*exp(-L*.028); gl_Position=projectionMatrix*v;
        float px=uPx*projectionMatrix[1][1]*.5*sz/max(L,.1); vC*=min(1.,px*px/2.6); gl_PointSize=clamp(px,1.6,30.); if(k<.004) gl_Position=vec4(0.,0.,-9.,1.); }`,
        `varying vec3 vC; varying float vK; void main(){ vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q), k=max(0.,1.-r); vec3 c=vC*(k*k*.7+pow(k,9.)*1.5*vK);
#ifdef REAL
      c*=NEON;                                                 // the scale of everything that glows, see glsl.js
#endif
      finish(c,1.); }`,
        { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending },
        { uPx: PX },
      ),
    );
    this.m.frustumCulled = false;
    this.m.renderOrder = 17;
    this.m.visible = false;
    scene.add(this.m);
  }
  // each tree speaks to its nearest neighbours. As you walk on, links left far behind are given to trees ahead
  link(h) {
    const G = this.m.geometry,
      p = G.attributes.position,
      B = G.attributes.aB,
      C = G.attributes.aC,
      L = this.links,
      S = 22,
      T = this.trees.filter((t) => Math.hypot(t.pos.x - h.x, t.pos.z - h.z) < 30),
      have = new Set();
    L.forEach((l, i) => {
      if (l && Math.hypot(l[0].pos.x - h.x, l[0].pos.z - h.z) > 38) {
        L[i] = null;
        for (let j = 0; j < S; j++)
          (p.setXYZ(this.at0 + i * S + j, 0, -99, 0), B.setXYZ(this.at0 + i * S + j, 0, -99, 0));
      } else if (l) {
        have.add(l[0]);
      }
    });
    const done = new Set(L.filter(Boolean).map((l) => l[2])),
      id = (t) => (t.id2 ??= Visions.n = (Visions.n || 0) + 1);
    let at = 0;
    T.sort((a, b) => Math.hypot(a.pos.x - h.x, a.pos.z - h.z) - Math.hypot(b.pos.x - h.x, b.pos.z - h.z));
    for (const t of T) {
      if (have.has(t)) continue;
      for (const [d, o] of T.map((o) => [Math.hypot(o.pos.x - t.pos.x, o.pos.z - t.pos.z), o])
        .sort((a, b) => a[0] - b[0])
        .slice(1, 3)) {
        const k = [id(t), id(o)].sort().join();
        if (done.has(k) || d > 13) continue;
        while (at < L.length && L[at]) at++;
        if (at >= L.length) break;
        done.add(k);
        L[at] = [t, o, k];
        const s = this.r();
        for (let j = 0; j < S; j++) {
          const q = this.at0 + at * S + j;
          p.setXYZ(q, t.pos.x, t.pos.y, t.pos.z);
          B.setXYZ(q, o.pos.x, o.pos.y, o.pos.z);
          C.setXYZW(q, 1, j / S, s, Math.min(t.h, o.h));
        }
      }
    }
    for (const a of [p, B, C]) {
      a.clearUpdateRanges();
      a.addUpdateRange(this.at0 * a.itemSize, L.length * S * a.itemSize);
      a.needsUpdate = true;
    }
  }
  update(k) {
    const on = k > 0.01,
      h = U.uHead.value;
    this.m.visible = on;
    if (on && (!this.seen || Math.hypot(h.x - this.seen.x, h.z - this.seen.z) > 8)) {
      this.seen = { x: h.x, z: h.z };
      this.link(h);
    }
  }
}

// ---------- the mushrooms themselves: five small groups, colours never quite still, waiting beside the ways you walk ----------
export class Magic {
  constructor(field, place) {
    this.F = field;
    this.list = [];
    this.r = rng(4242);
    for (const [x, z, n] of place) this.group(x, z, n);
  }
  group(x, z, n) {
    const r = this.r;
    let lead = null;
    for (let i = 0; i < n; i++) {
      const a = r() * 6.28,
        d = i ? 0.1 + r() * 0.16 : 0,
        X = x + Math.cos(a) * d,
        Z = z + Math.sin(a) * d,
        sc = i ? 0.11 + r() * 0.05 : 0.19;
      const it = this.F.add({
        kind: 'magic',
        pos: new THREE.Vector3(X, height(X, Z) - 0.012, Z),
        scale: sc,
        yaw: r() * 6.28,
        tx: (r() - 0.5) * 0.25,
        tz: (r() - 0.5) * 0.25,
        rad: 0.3,
        cy: 0.1,
        big: 1.6,
        a: [r(), 0.13 + r() * 0.1, 0, 0],
        b: [0, 0.9, 0, 0],
      });
      it.home = it.pos.clone();
      it.top = it.pos.clone();
      it.g = 1;
      it.h = null;
      it.q0 = new THREE.Quaternion().setFromRotationMatrix(it.mat);
      it.full = sc;
      it.lead = i ? lead : it;
      if (!i) {
        lead = it;
        it.call = 0;
      }
      this.list.push(it);
    }
  }
  near(p, R) {
    let b = null,
      d = R;
    for (const m of this.list)
      if (!m.h && m.g > 0.6) {
        const q = m.top.distanceTo(p);
        if (q < d) {
          d = q;
          b = m;
        }
      }
    return b;
  }
  take(m, h) {
    m.h = h;
    m.held = 0;
    h.eat = m;
  }
  drop(m, g = 0) {
    if (m.h) m.h.eat = null;
    m.h = null;
    m.auto = false;
    m.pos.copy(m.home);
    m.g = g;
  }
  update(dt, T, head, mouth, eat) {
    // come near and they wake, slowly; walk on and they settle again. From afar nothing gives them away
    let c = null;
    for (const m of this.list)
      if (m.lead === m) {
        const d = Math.hypot(head.x - m.home.x, head.z - m.home.z);
        m.call += (1 - sstep(2.5, 6.5, d) - m.call) * (1 - Math.exp(-dt / 3.5));
        if (!c || m.call > c.call) c = m;
      }
    if (c) U.uCall.value.set(c.home.x, c.home.z, c.a[0], c.call);
    this.woke = c;
    for (const m of this.list) {
      m.a[0] = (m.a[0] + dt * 0.021) % 1;
      m.b[1] =
        0.75 + 0.25 * Math.sin(T * 0.7 + m.a[1] * 40) + m.lead.call * (0.45 + 0.45 * Math.sin(T * 0.55 + m.a[1] * 9));
      m.a[2] *= Math.exp(-dt * 1.2);
      if (m.h) {
        const h = m.h;
        m.held += dt;
        if (h.pos.y < -100) {
          this.drop(m, 0.7);
          continue;
        }
        _t.copy(h.pos).addScaledVector(h.d, 0.03);
        if (m.auto) _t.lerp(mouth, sstep(0.7, 1.9, m.held));
        _t.y -= m.full * 0.5;
        m.pos.lerp(_t, 1 - Math.exp(-dt * 16));
        m.a[2] = Math.max(m.a[2], 0.25);
        m.top.copy(m.pos);
        m.top.y += m.full * 0.5;
        if (m.held > 0.35 && m.top.distanceTo(mouth) < 0.17) {
          this.drop(m);
          eat(m);
          continue;
        }
      } else {
        m.g = Math.min(1, m.g + dt / 40);
        m.top.copy(m.pos);
        m.top.y += m.full * 0.85 * m.g;
      }
      const s = m.full * (m.h ? 0.8 : sstep(0, 1, m.g)) + 0.0004;
      m.scale = s;
      _s.setScalar(s);
      m.mat.compose(m.pos, m.q0, _s);
    }
  }
}
const _t = new THREE.Vector3(),
  _s = new THREE.Vector3();
// beside the path, by the pool, under old trees, on the dune
export function magicSpots(trees, rocks, mush, eco) {
  const TG = new Grid(4),
    MG = new Grid(4),
    RG = new Grid(4);
  for (const t of trees) TG.add(t.pos.x, t.pos.z, t);
  for (const m of mush) MG.add(m.pos.x, m.pos.z, m);
  for (const o of rocks) RG.add(o.pos.x, o.pos.z, o);
  const hidden = (x, z) => {
    const L = Math.hypot(x, z);
    return MG.some(x / 2, z / 2, 6, (m) => {
      const t = clamp((m.pos.x * x + m.pos.z * z) / (L * L), 0, 1);
      return m.scale > 0.12 && t > 0.1 && t < 1 && Math.hypot(m.pos.x - x * t, m.pos.z - z * t) < 0.25 + m.scale * 0.6;
    });
  }; // the first group can be seen from where you arrive
  const r = rng(909),
    out = [],
    ok = (x, z) =>
      -seaward(x, z) > 9 &&
      onPath(x, z) > 0.7 &&
      bank(x, z) > 0.5 &&
      Math.hypot(x - CIRCLE.x, z - CIRCLE.z) > 3.4 &&
      !TG.some(x, z, 3, (t) => Math.hypot(t.pos.x - x, t.pos.z - z) < t.tr + 0.45) &&
      !MG.some(x, z, 5, (m) => Math.hypot(m.pos.x - x, m.pos.z - z) < 0.75 + m.scale * 1.5) &&
      !RG.some(x, z, 4, (o) => Math.hypot(o.pos.x - x, o.pos.z - z) < o.scale * 1.3 + 0.2);
  // one near where you arrive, one by the pods, the others wherever damp shade and a net of roots suit them, well apart from each other: six within an easy walk, the rest out in the wood
  const odds = (x, z, k) => {
    const d = Math.hypot(x, z);
    if (k === 0) return d > 3.2 && d < 7 && z > 1.5 && !hidden(x, z) ? 1 : 0;
    const c = Math.hypot(x - CIRCLE.x, z - CIRCLE.z);
    if (k === 1) return c > 3.6 && c < 6.4 ? 1 : 0;
    return (
      sstep(0.3, 0.75, eco.wet(x, z)) *
      (1 - 0.7 * eco.light(x, z)) *
      (k < 8 ? 1 - sstep(24, 52, d) : sstep(42, 56, d)) *
      (0.35 + 0.65 * eco.zone(x, z).grove) *
      (out.every((o) => Math.hypot(o[0] - x, o[1] - z) > (k < 8 ? 9 : 17)) ? 1 : 0)
    );
  };
  for (let k = 0; k < 40; k++)
    for (let i = 0; i < 6000; i++) {
      const R = k > 7 ? WALK - 4 : k ? 52 : 7,
        a = r() * 6.28,
        d = R * Math.sqrt(r()),
        x = Math.cos(a) * d,
        z = Math.sin(a) * d + (k ? 6 : 0);
      if (r() < odds(x, z, k) && ok(x, z)) {
        out.push([x, z, 3 + ((r() * 3) | 0)]);
        break;
      }
    }
  return out;
}
