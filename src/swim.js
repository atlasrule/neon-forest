// Swimming. Water carries you as soon as your feet no longer reach the ground; you go where you look, or where your arms push you.
import * as THREE from '../vendor/three.module.js';
import { mat, U } from './glsl.js';
import { NIGHT } from './lean.js';
import { rng, clamp, lerp, sstep, WALK, height, seaward, shoreZ, noise2, Field } from './world.js';
import { foot } from './geology.js';
import { seaHeight } from './sea.js';
import { PX } from './fx.js';

const FLOAT = 0.16; // how far your eyes ride above the water
export class Swim {
  constructor() {
    this.v = new THREE.Vector3();
    this.want = new THREE.Vector3();
    this.deep = 0;
    this.afloat = false;
    this.under = false;
    this.lv = null;
    this.eye = null;
    this.pull = 0;
    this.top = 0;
  }
  // hands: a pull through the water sends you the other way, and the way forward costs nothing
  arms(H, dt, f) {
    this.pull = 0;
    if (!this.afloat) return;
    for (const h of H) {
      if (!h.on || h.pos.y < -100 || h.pos.y > this.top) continue;
      _a.copy(h.vel).sub(this.v);
      const l = _a.length();
      if (l < 0.45 || l > 7) continue;
      const back = -(_a.x * f.x + _a.y * f.y + _a.z * f.z) / l;
      if (back < 0.15 && _a.y > -0.6 * l) continue;
      this.v.addScaledVector(_a, -Math.min(1, dt * 1.7) * clamp(back + 0.25, 0.2, 1));
      this.pull = Math.max(this.pull, clamp(l / 2.5, 0, 1));
    }
    if (this.v.length() > 2.3) this.v.setLength(2.3);
  }
  // eye: how high your eyes really are above the floor of your room. Gives back how high that floor should be in the world.
  step(dt, t, hd, eye) {
    const g = foot(hd.x, hd.z),
      s = seaward(hd.x, hd.z),
      top = (this.top = s > 0 ? seaHeight(hd.x, hd.z, t) : -99);
    this.eye = this.eye === null ? eye : lerp(this.eye, eye, 1 - Math.exp(-dt * (this.afloat ? 0.7 : 6))); // your own small movements stay your own
    if (s <= 3) {
      this.lv = null;
      this.afloat = false;
      this.deep = 0;
      this.v.multiplyScalar(Math.exp(-dt * 6));
      return Math.max(g, -0.55);
    }
    this.lv = this.lv === null ? top : lerp(this.lv, top, 1 - Math.exp(-dt * 3.2));
    this.lv = Math.max(this.lv, top - 0.005); // a quick swell lifts you with it: your eyes never sink into it by themselves
    const up = this.lv + FLOAT;
    this.afloat = g + this.eye < up;
    const moving = this.want.lengthSq() > 0.01;
    if (moving) this.v.lerp(this.want, 1 - Math.exp(-dt * 2.2));
    else this.v.multiplyScalar(Math.exp(-dt * 0.9));
    if (!this.afloat) {
      this.v.multiplyScalar(Math.exp(-dt * 5));
      this.deep = Math.min(0, this.deep + dt * 1.1);
    } else {
      this.deep += this.v.y * dt;
      if (!moving && this.pull < 0.1) this.deep += dt * 0.1;
      this.deep = clamp(this.deep, Math.min(0, g + 0.42 - up), 0);
      if (this.deep === 0 && this.v.y > 0) this.v.y = 0;
    }
    return (
      (this.afloat || this.deep < -0.02 ? Math.max(up + this.deep, Math.min(g + 0.42, g + this.eye)) : g + this.eye) -
      this.eye
    );
  }
  // which side of the surface your eyes are on; true when that has just changed
  look(hd) {
    const d = this.top - hd.y,
      u = this.under ? d > -0.03 : d > 0.03,
      ch = u !== this.under;
    this.under = u;
    U.uSub.value.set(u ? Math.max(d, 0) : 0, u ? 1 : 0);
    U.uMoonK.value = U.uMoonS.value * (u ? 1 : NIGHT.moon); // down here the moon is all there is
    return ch;
  }
}
const _a = new THREE.Vector3();

// ---------- what you see down there ----------
function weedGeo(lod) {
  // a tuft of long blades, each a ribbon with a midrib, all from one holdfast
  const r = rng(515),
    pos = [],
    aA = [],
    idx = [],
    N = [20, 10][lod],
    J = [14, 6][lod];
  for (let b = 0; b < N; b++) {
    const a = b * 2.4 + r() * 0.5,
      d = 0.02 + 0.26 * Math.sqrt(r()),
      h = 0.35 + 0.65 * r(),
      w = (0.011 + 0.015 * r()) * (lod ? 1.5 : 1),
      tw = r() * 6.28,
      k0 = pos.length / 3;
    for (let j = 0; j <= J; j++)
      for (let i = 0; i < 3; i++) {
        const t = j / J,
          u = i - 1,
          W = w * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.9)) * (1 + 0.22 * Math.sin(t * 21 + b * 2 + u)),
          an = tw + t * 1.5;
        pos.push(Math.cos(a) * d + Math.cos(an) * u * W, t * h, Math.sin(a) * d + Math.sin(an) * u * W);
        aA.push(t * h, a, u, r());
        if (j && i) {
          const k = k0 + j * 3 + i;
          idx.push(k - 4, k - 3, k - 1, k - 1, k - 3, k);
        }
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aA', new THREE.Float32BufferAttribute(aA, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const weedMat = () =>
  mat(
    /* glsl */ `
  attribute vec4 aA,iA,iB; varying vec3 vP,vN; varying vec4 vA; varying float vH;
  void main(){ vec3 p=position; vec4 w=instanceMatrix*vec4(p,1.); float t=aA.x, S=length(instanceMatrix[1].xyz), a=uTime*.55+w.x*.35+w.z*.22;
    vec2 b=vec2(sin(a)+.45*sin(a*2.3+aA.y+t*4.),.8*cos(a*.8+1.)+.4*sin(a*1.9+aA.y*2.+t*3.)); w.xz+=b*t*t*.24*S; w.y-=dot(b,b)*t*t*.03*S;
    { vec3 e=w.xyz-uHead; w.xz+=normalize(e.xz+1e-3)*.30*exp(-dot(e,e)*2.2)*t; }                    // parts for a swimmer
    vP=w.xyz; vN=normalize(mat3(instanceMatrix)*normal); vA=aA; vH=iA.x; gl_Position=projectionMatrix*viewMatrix*w; }`,
    /* glsl */ `
  varying vec3 vP,vN; varying vec4 vA; varying float vH;
  void main(){ vec3 V=normalize(cameraPosition-vP), N=normalize(vN); if(dot(N,V)<0.) N=-N; float n=texture2D(uNoise,vec2(vA.y*3.+vA.z*.1,vA.x*1.6)).r, rib=exp(-vA.z*vA.z*40.);
    vec3 al=mix(vec3(.030,.044,.018),vec3(.075,.070,.026),n)*(.45+.8*vA.x)*(1.+.35*rib); al=fair(al,1.6); float back=pow(max(dot(-V,uMoon),0.),2.);
    vec3 c=al*(night(vP,N)*1.6+lamps(vP,N)*2.)*exp(-max(uTide-vP.y,0.)*vec3(.45,.10,.12))+al*vec3(.8,1.2,.6)*back*uMoonK*.9; finish(mist (c,vP),1.); }`,
    { side: THREE.DoubleSide },
    {},
    { STIR: '.5' },
  );

export class Below {
  constructor(scene, rockField) {
    this.rockField = rockField;
    // the water itself, in every direction
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 16),
      mat(
        'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+position*300.,1.); }',
        'varying vec3 vD; void main(){ finish(brine(normalize(vD)),1.); }',
        { side: THREE.BackSide, depthWrite: false },
      ),
    );
    this.dome.renderOrder = 7.5;
    // fine drift in the water: it is what lets you feel that you move. Alive, too: stirred, it answers with a spark
    const n = 1100,
      r = rng(616),
      p = [],
      a = [];
    for (let i = 0; i < n; i++) {
      p.push(r(), r(), r());
      a.push(r(), r());
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('aS', new THREE.Float32BufferAttribute(a, 2));
    this.stir = [new THREE.Vector4(0, -99, 0, 0), new THREE.Vector4(0, -99, 0, 0)];
    this.snow = new THREE.Points(
      g,
      mat(
        /* glsl */ `attribute vec2 aS; uniform float uPx; uniform vec4 uStir[2]; varying vec3 vC;
      void main(){ const float R=6.; vec3 q=position*2.*R+vec3(sin(uTime*.11+aS.x*9.)*.3+uTime*.03,-uTime*.018*(.4+aS.y),cos(uTime*.09+aS.y*9.)*.3); vec3 p=uHead+mod(q-uHead+R,2.*R)-R; float L=distance(p,cameraPosition), gr=textureLod(uHgt,wuv(p.xz),0.).r, k=(1.-smoothstep(R*.6,R*.97,distance(p,uHead)))*smoothstep(.12,.5,L)*step(gr+.03,p.y)*step(p.y,uHead.y+uSub.x-.04);
        float s=0.; for(int i=0;i<2;i++){ vec3 d=p-uStir[i].xyz; s+=uStir[i].w*exp(-dot(d,d)*9.); } s*=step(.35,aS.y);
        vC=(vec3(.075,.115,.115)*exp(-uSub.x*.18)*(.4+aS.x)+vec3(.05,.62,.95)*s*(.5+.5*sin(uTime*9.+aS.x*40.)))*k*exp(-L*.2); vec4 v=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; float px=uPx*projectionMatrix[1][1]*.5*(.0045+.005*aS.x*aS.x+.004*min(s,1.))/max(-v.z,.1); vC*=min(1.,px*px/3.); gl_PointSize=clamp(px,1.7,14.); if(k<.004) gl_Position=vec4(0.,0.,-9.,1.); }`,
        'varying vec3 vC; void main(){ vec2 q=gl_PointCoord*2.-1.; float k=max(0.,1.-dot(q,q)); finish(vC*k*k,1.); }',
        { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending },
        { uPx: PX, uStir: { value: this.stir } },
      ),
    );
    this.snow.renderOrder = 17;
    for (const m of [this.dome, this.snow]) {
      m.frustumCulled = false;
      m.visible = false;
      scene.add(m);
    }
    // weed grows in beds where the ground suits it, thickest where light still reaches; stones lie about between. Nobody put them there
    this.weed = new Field(scene, weedMat(), [weedGeo(0), weedGeo(1)], [34, 150], [4.5], 16);
    this.n = 0;
    const q = rng(717);
    for (let i = 0; i < 120000 && this.n < 7600; i++) {
      const x = (q() - 0.5) * 2 * (WALK + 10),
        s = 17 + q() * WALK,
        z = shoreZ(x) - s;
      if (Math.hypot(x, z - 4) > WALK + 12) continue;
      const d = -height(x, z),
        bed = sstep(0.02, 0.42, noise2(x * 0.09 + 40, z * 0.09) + 0.35 * noise2(x * 0.4, z * 0.4));
      if (q() > bed * (1 - 0.55 * sstep(2.6, 5, d))) continue;
      const h = Math.min(0.55 + 2 * q() * q() + 0.5 * bed, d - 0.8);
      if (h < 0.4) continue;
      this.weed.add({
        pos: new THREE.Vector3(x, -d - 0.02, z),
        scl: new THREE.Vector3(h * 0.8 + 0.3, h, h * 0.8 + 0.3),
        scale: h,
        yaw: q() * 6.28,
        rad: h,
        cy: h * 0.5,
        a: [q(), 0, 0, 0],
      });
      this.n++;
    }
    this.rocks = [];
    for (let i = 0; i < 9000 && this.rocks.length < 700; i++) {
      const x = (q() - 0.5) * 2 * (WALK + 8),
        s = 28 + q() * (WALK - 12),
        z = shoreZ(x) - s;
      if (Math.hypot(x, z - 4) > WALK + 12) continue;
      if (q() > sstep(-0.05, 0.4, noise2(x * 0.07 + 9, z * 0.07 + 50))) continue;
      const sc = 0.14 + q() * q() * 0.95;
      this.rocks.push(
        rockField.add({
          kind: 'rock',
          pos: new THREE.Vector3(x, height(x, z) - sc * 0.08, z),
          scale: sc,
          scl: new THREE.Vector3(sc * (1 + q() * 0.4), sc * (0.5 + 0.4 * q()), sc),
          yaw: q() * 6.28,
          rad: sc * 1.4,
          cy: 0,
          far: 18,
          big: clamp(sc * 1.6, 0.5, 2),
          a: [q(), q(), 0, 0],
        }),
      );
    }
  }
  update(dt, hd, f, detail, swim, H, xr, moving) {
    const out = seaward(hd.x, hd.z) > 6;
    if (out) {
      this.weed.update(hd, f, detail, dt);
      this.wasOut = true;
    } else if (this.wasOut) {
      this.wasOut = false;
      for (const s of this.weed.sets) s.m.visible = false;
    }
    this.dome.visible = this.snow.visible = swim.under;
    this.stir.forEach((q, i) => {
      const h = H[i];
      let k = 0,
        x = q.x,
        y = q.y,
        z = q.z;
      if (xr && h.on && h.pos.y > -100 && h.pos.y < swim.top) {
        k = sstep(0.35, 2, h.vel.length());
        x = h.pos.x;
        y = h.pos.y;
        z = h.pos.z;
      } else if (!xr && moving) {
        const a = Math.sin(U.uTime.value * 3.1 + i * 3.14);
        k = 0.55 * Math.max(0, a);
        const l = Math.hypot(f.x, f.z) || 1,
          o = i ? 0.34 : -0.34;
        x = hd.x + f.x * 0.6 - (f.z / l) * o;
        y = hd.y + f.y * 0.6 - 0.25;
        z = hd.z + f.z * 0.6 + (f.x / l) * o;
      }
      if (k > 0.02) q.set(x, y, z, Math.max(k, q.w));
      q.w *= Math.exp(-dt * 1.8);
    });
  }
}
