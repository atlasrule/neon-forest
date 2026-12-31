// Fungi, ferns, grass, fallen leaves and rocks.
import { STRATA, strataMaps } from './strata.js';
import { CAP } from './pile.js';
import * as THREE from '../vendor/three.module.js';
import { mat, U } from './glsl.js';
import { metreInView, Ring } from './herd.js';
import { rng, lerp, clamp, sstep, MAP, HALF, GLADE, LITTER, LAND, noiseAt, seaward } from './world.js';
import { relief } from './lean.js';
import { SONG } from './song.js';
import { COSMOS } from './pods.js';
import { noise3, sculpt } from './sculpt.js';
import { leafBlade, leafShapes } from './bakery.js';

const TAU = Math.PI * 2;
function build(pos, nor, aA, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aA', new THREE.Float32BufferAttribute(aA, 4));
  g.setIndex(idx);
  if (!nor) g.computeVertexNormals();
  return g;
}
// average normals across the seam of a revolved surface, so no line runs down the side
function closeSeam(g, seams) {
  const n = g.attributes.normal;
  for (const [a, b] of seams) {
    const x = n.getX(a) + n.getX(b),
      y = n.getY(a) + n.getY(b),
      z = n.getZ(a) + n.getZ(b),
      l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l);
    n.setXYZ(b, x / l, y / l, z / l);
  }
  return g;
}

// ---------- mushrooms, after real ones ----------
// 0 amanita · 1 bonnet (mycena) · 2 chanterelle · 3 ink cap · 4 parasol · 5 veiled lady
// parts (aA.z): 0 stem · 1 cap · 2 gills · 4 lace     aA.x along the part, aA.y around, aA.w raised detail
const KIND = [
  { R: 0.4, H: 0.24, st: 0.046, y: 0.86, dome: 1.0, curl: -0.02, gills: 64, bulb: 0.75, ring: 0.7 },
  { R: 0.2, H: 0.33, st: 0.024, y: 0.82, dome: 0.74, curl: 0.025, gills: 30, bulb: 0.15, ring: 0 },
  { R: 0.4, H: 0.05, st: 0.075, y: 0.8, dome: 1.0, curl: 0.06, gills: 34, bulb: 0.05, ring: 0 },
  { R: 0.19, H: 0.52, st: 0.042, y: 0.56, dome: 0.52, curl: -0.06, gills: 40, bulb: 0.25, ring: 0.32 },
  { R: 0.5, H: 0.15, st: 0.04, y: 0.9, dome: 1.25, curl: 0.015, gills: 78, bulb: 0.9, ring: 0.74 },
  { R: 0.165, H: 0.23, st: 0.048, y: 0.88, dome: 0.7, curl: 0.0, gills: 20, bulb: 0.5, ring: 0 },
];
export const KINDS = KIND.length;
const lean1 = (x) => lerp(x, Math.sin((x * Math.PI) / 2), 0.85); // more rows where the cap turns over, fewer on the crown
export function mushroomGeo(kind, lod) {
  const K = KIND[kind],
    S = [96, 48, 20, 11][lod],
    m = [26, 12, 6, 4][lod],
    pos = [],
    aA = [],
    idx = [],
    seams = [],
    r = rng(100 + kind * 7);
  const strip = (n, S, part, f, flip) => {
    const b = pos.length / 3;
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= S; i++) {
        const a = (i / S) * TAU,
          [R, y, d = 0] = f(j / n, i === S ? 0 : a, i);
        pos.push(Math.cos(a) * R, y, Math.sin(a) * R);
        aA.push(j / n, i / S, part, d);
        if (i && j) {
          const p = b + j * (S + 1) + i,
            q = p - S - 1;
          flip ? idx.push(q - 1, p - 1, q, q, p - 1, p) : idx.push(q - 1, q, p - 1, p - 1, q, p);
        }
        if (i === S) seams.push([b + j * (S + 1), b + j * (S + 1) + S]);
      }
  };
  const n3 = (a, y, f, s = 0) => noise3(Math.cos(a) * f + s, y * f + kind * 9, Math.sin(a) * f),
    hi = lod === 0 ? 1 : lod === 1 ? 0.8 : 0;
  // margin: lobed, split here and there, never a perfect circle
  const lobe = (a, t) =>
      1 +
      t * t * (0.055 * n3(a, 0, 1.3) + 0.05 * n3(a, 3, 3.1) * (kind === 2 ? 2.6 : 1)) -
      (kind === 1 || kind === 3 ? 0 : 0.1) * hi * Math.pow(t, 8) * sstep(0.42, 0.62, n3(a, 5, 2.4)),
    wave = (a, t) =>
      K.R * t * t * t * (kind === 2 ? 0.2 : 0.055) * n3(a, 1, 2.2, 4) +
      (kind === 2 ? 0.05 * Math.pow(t, 4) * Math.sin(a * 5 + 2 * Math.sin(a * 2)) : 0);
  const capY = (t) =>
    K.y -
    0.02 +
    K.curl * Math.pow(t, 6) +
    (kind === 2
      ? -0.1 + 0.17 * Math.pow(t, 1.4)
      : K.H * Math.pow(Math.max(0, 1 - Math.pow(t, 2 * K.dome)), 0.5 + 0.12 * K.dome)) +
    (kind === 4 ? 0.045 * Math.exp(-t * t * 30) : kind === 1 ? 0.03 * Math.exp(-t * t * 40) : 0);
  // things that sit on the cap: warts, torn scales
  const W = [];
  if (kind === 0 || kind === 4 || kind === 3) {
    const n = kind === 0 ? 46 : kind === 4 ? 90 : 80;
    for (let i = 0; i < n; i++) {
      const t = kind === 3 ? 0.15 + 0.8 * Math.sqrt((i + 0.5) / n) : 0.1 + 0.84 * Math.sqrt((i + r() * 0.6) / n),
        a = i * 2.39996 + r() * 0.5;
      W.push([
        Math.cos(a) * t,
        Math.sin(a) * t,
        (kind === 0 ? 0.03 + r() * 0.045 : 0.028 + r() * 0.025) * (1.15 - t * 0.5),
        r(),
      ]);
    }
  }
  const detail = (t, a) => {
    if (!hi) return 0;
    const x = Math.cos(a) * t,
      z = Math.sin(a) * t;
    let d = 0;
    for (const [wx, wz, s, h] of W) {
      const q = ((x - wx) ** 2 + (z - wz) ** 2) / (s * s);
      if (q < 1) d = Math.max(d, Math.pow(1 - q, 0.45) * (0.6 + 0.4 * h));
    }
    return d;
  };
  const stria = (t, a) =>
    (kind === 1 ? 0.014 : kind === 0 || kind === 4 ? 0.003 : kind === 3 ? 0.006 : 0) *
    hi *
    sstep(0.45, 1, t) *
    Math.cos(a * K.gills);
  strip(
    m,
    S,
    1,
    (v, a) => {
      const t = lean1(1 - v),
        d = detail(t, a),
        k = lobe(a, t) * (1 + 0.03 * n3(a, t * 2, 1.6)),
        h = d * (kind === 0 ? 0.022 : 0.01) + stria(t, a) + 0.01 * n3(a, t * 3, 3) * hi;
      return [
        Math.max(1e-3, K.R * Math.pow(t, kind === 3 ? 0.55 : 1) * k + h * t),
        capY(t) + wave(a, t) + h * (1.2 - t),
        d,
      ];
    },
    true,
  );
  {
    const P = pos.length / 3;
    for (let i = P - (m + 1) * (S + 1); i < P; i++) aA[i * 4] = lean1(1 - aA[i * 4]);
  } // 0 crown, 1 margin
  // gills: folded blades, the short ones between the long
  const gs = lod === 0 ? K.gills * 4 : lod === 1 ? 48 : S,
    gm = [10, 5, 2, 1][lod],
    yIn = kind === 2 ? 0.34 : kind === 5 ? K.y - 0.02 : K.y - 0.02 + (kind === 3 ? K.H * 0.55 : K.H * 0.3);
  strip(
    gm,
    gs,
    2,
    (t, a, i) => {
      const q = lerp(kind === 2 ? K.st * 0.95 : K.st * 0.9, K.R, kind === 2 ? Math.pow(t, 1.5) : t),
        T = q / K.R,
        dp = lod
          ? 0
          : (i % 4 === 0 ? 1 : i % 4 === 2 ? sstep(0.35, 0.6, t) * 0.75 : 0) *
            Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.84)), 0.8) *
            K.R *
            (kind === 2 ? 0.055 : 0.15),
        roof = kind === 2 ? lerp(yIn, capY(1), Math.pow(t, 0.62)) : lerp(yIn, capY(1) - 0.004, Math.pow(t, 1.6));
      return [q * lobe(a, T) * 0.996, roof + wave(a, T) - dp, i % 2 ? 0.25 : dp > 0 ? 1 : 0];
    },
    false,
  );
  // stem: bulb, fibres, a hanging skirt
  const sm = [44, 18, 6, 4][lod],
    ss = [56, 24, 9, 5][lod],
    top = kind === 2 ? yIn + 0.004 : yIn + 0.01,
    lean = (y, k) => 0.05 * Math.sin(y * 2.2 + kind) * k;
  strip(
    sm,
    ss,
    0,
    (t, a) => {
      const foot = K.st * (0.3 + 0.75 * K.bulb) * Math.exp(-Math.pow(t / 0.13, 2)) + K.st * 0.3 * Math.exp(-t * 7),
        neck = kind === 2 ? 0 : K.st * 0.42 * Math.pow(t, 9),
        base = K.st * (1.24 - 0.34 * t + 0.1 * Math.sin(t * 9 + kind * 2) * (1 - t)) + foot + neck;
      const tw = a + t * 1.1 + 0.5 * n3(a, t * 2, 0.7),
        rib = Math.pow(Math.abs(Math.cos(tw * 3.5 + 0.9 * n3(a, t * 1.5, 1.2))), 0.7) - 0.6,
        fib = Math.abs(n3(tw, t * 2.2, 5.5)); // uneven ribs that wander and twist on their way up
      const torn =
        kind === 0 || kind === 3 || kind === 4
          ? 0.16 * Math.pow(Math.max(0, Math.sin(t * 46 + 5 * n3(a, t * 3, 2.2))), 6) * sstep(0.75, 0.1, t)
          : 0; // shaggy belts left from when it grew
      const f =
        1 + hi * (kind === 2 ? 1 - Math.pow(t, 4) : 1) * (0.15 * rib + 0.11 * fib + 0.22 * n3(a, t * 4, 1.1) + torn);
      return [base * f, -0.04 + t * (top + 0.04), kind === 2 ? 0 : K.R];
    },
    false,
  );
  if (K.ring && lod < 2)
    strip(
      lod ? 4 : 10,
      lod ? 24 : 72,
      4.6,
      (t, a) => {
        const q = K.st * 0.92 + t * K.st * (1.5 + 0.35 * n3(a, 0, 2)),
          fold = t * t * 0.012 * Math.cos(a * 13 + 2 * Math.sin(a * 3));
        return [q + fold, K.y * K.ring - t * t * 0.075 - t * 0.012 * n3(a, 2, 4) + fold, (K.y * K.ring) / top];
      },
      true,
    );
  if (kind === 5)
    strip(
      [26, 12, 6, 3][lod],
      [72, 32, 14, 9][lod],
      4,
      (t, a) => {
        const q = K.st * 1.1 + 0.33 * Math.sin(t * 1.45) * (1 + 0.1 * n3(a, t, 1.5)),
          fold = t * 0.03 * Math.cos(a * 9 + 1.5 * Math.sin(a * 2));
        return [q + fold, K.y - 0.03 - 0.62 * Math.pow(t, 1.35) + fold * 0.4, 0];
      },
      true,
    );
  return closeSeam(build(pos, null, aA, idx), seams);
}
// shelf fungus: overlapping brackets with growth rings and a pored underside (local +z points away from the bark)
export function shelfGeo(lod) {
  const pos = [],
    aA = [],
    idx = [],
    n = [56, 22, 8, 5][lod],
    m = [20, 8, 3, 2][lod];
  for (let q = 0; q < 4; q++) {
    const oy = q * 0.3 - 0.4,
      ox = Math.sin(q * 2.4) * 0.16,
      S = 0.55 - q * 0.07 + 0.1 * Math.sin(q * 5);
    for (const top of [1, 0]) {
      const b = pos.length / 3;
      for (let j = 0; j <= m; j++)
        for (let i = 0; i <= n; i++) {
          const t = j / m,
            a = (i / n) * Math.PI,
            w =
              1 +
              t *
                (0.13 * noise3(Math.cos(a) * 2, q * 7, Math.sin(a) * 2) +
                  0.05 * noise3(Math.cos(a) * 7, q * 7, Math.sin(a) * 7)),
            rings = lod < 2 ? 0.012 * Math.sin(t * 34 + 2 * noise3(a * 2, q, 1)) * t : 0,
            sag = 0.05 * t * t * noise3(a * 1.6, q * 3, 5);
          pos.push(
            ox + Math.cos(a) * S * t * w,
            oy + sag + (top ? 0.13 * Math.pow(1 - t * t, 0.7) + rings : -0.1 * (1 - t * t)) + t * t * 0.05,
            Math.sin(a) * S * t * w * 1.05 - 0.08,
          );
          aA.push(t, (i / n) * 0.5, top ? 1 : 2, top ? rings * 20 : 0.5 + 0.5 * Math.cos(i * 1.7));
          if (j && i) {
            const k = b + j * (n + 1) + i;
            top
              ? idx.push(k - n - 2, k - n - 1, k - 1, k - 1, k - n - 1, k)
              : idx.push(k - n - 2, k - 1, k - n - 1, k - n - 1, k - 1, k);
          }
        }
    }
  }
  return build(pos, null, aA, idx);
}
// coral fungus: grown as branching limbs, melted into one flesh
export function coralGeo(lod) {
  const r = rng(61),
    caps = [],
    chain = [],
    blend = [],
    V = (x, y, z) => new THREE.Vector3(x, y, z),
    tips = [];
  const D = 4;
  const go = (p, d, L, r0, lv) => {
    const id = blend.length;
    blend.push(Math.max(0.02, r0 * 1.3));
    let q = p.clone(),
      e = d.clone();
    const n = 3;
    for (let i = 0; i < n; i++) {
      const a = q.clone();
      e.add(V((r() - 0.5) * 0.4, 0.14, (r() - 0.5) * 0.4)).normalize();
      q = q.clone().addScaledVector(e, L / n);
      const ra = r0 * (1 - (0.28 * i) / n),
        rb = r0 * (1 - (0.28 * (i + 1)) / n) * (lv === D && i === n - 1 ? 0.7 : 1);
      caps.push(a.x, a.y, a.z, ra, q.x, q.y, q.z, rb, a.y, q.y, 1, 0, 0, 1, 0, 0);
      chain.push(id);
    }
    if (lv < D) {
      const k = r() < 0.3 ? 3 : 2,
        a0 = r() * 6;
      for (let i = 0; i < k; i++) {
        const a = a0 + (i / k) * TAU;
        go(
          q,
          e
            .clone()
            .add(V(Math.cos(a) * 0.72, 0, Math.sin(a) * 0.72))
            .normalize(),
          L * 0.74,
          r0 * 0.7,
          lv + 1,
        );
      }
    } else tips.push(q);
  };
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4;
    go(
      V(Math.cos(a) * 0.05, -0.05, Math.sin(a) * 0.05),
      V(Math.cos(a) * 0.55, 1, Math.sin(a) * 0.55).normalize(),
      0.25,
      0.052,
      0,
    );
  }
  const m = sculpt({
    caps: new Float32Array(caps),
    chain: new Int32Array(chain),
    blend: new Float32Array(blend),
    h: [0.0145, 0.027, 0.062][lod],
    lump: 0.5,
  });
  const n = m.pos.length / 3,
    aA = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    let d = 9;
    const x = m.pos[i * 3],
      y = m.pos[i * 3 + 1],
      z = m.pos[i * 3 + 2];
    for (const t of tips) d = Math.min(d, (t.x - x) ** 2 + (t.y - y) ** 2 + (t.z - z) ** 2);
    aA[i * 4] = clamp(1 - Math.sqrt(d) / 0.22, 0, 1);
    aA[i * 4 + 1] = y;
    aA[i * 4 + 2] = 3;
    aA[i * 4 + 3] = m.ao[i];
  }
  return build(Array.from(m.pos), Array.from(m.nor), Array.from(aA), Array.from(m.idx));
}
// iA: hue, seed, excite, squash · iB: –, attention (0 at rest, 1 when you have come to it)
export const mushroomMaterial = () =>
  mat(
    /* glsl */ `
  attribute vec4 aA, iA, iB;
  varying vec3 vP, vN, vR, vO; varying vec4 vA, vI; varying float vG, vW;${relief ? 'uniform sampler2D uFloor;' + LITTER : ''}
  void main(){
    vec3 p=position; float s=iA.w;
    float k=smoothstep(.0,.9,p.y);
    { float t=aA.z<.5?aA.x*step(.01,aA.w):(aA.z>4.3?aA.w:0.), q=sin(3.1416*t); p.xz+=(vec2(sin(iA.y*61.),cos(iA.y*61.))*(.035+.05*fract(iA.y*17.))+vec2(cos(iA.y*23.),sin(iA.y*23.))*.028*sin(6.2832*t))*q; }   // no stem grows straight
    if(aA.z>.5&&aA.z<2.5){ float sh=(.45-.35*min(iA.z,1.))*aA.x*aA.x, R=length(p.xz); p.xz*=1.-.20*sh; p.y-=R*.30*sh; }   // a cap keeps its shape as you come near; it opens a little when touched
    p.y*=1.-s*.30; p.xz*=1.+s*.34*k;                         // it gives under the hand, and comes back
    float br=1.+.014*sin(uTime*.7+iA.y*40.)+uTrip*.10*(heart(instanceMatrix[3].xyz)-.3);
#ifdef REAL
    br+=uKick*${SONG.kick.grow.toFixed(3)}; p.y*=1.+uKick*${(SONG.kick.grow / 3).toFixed(3)};
#endif
    p.xz*=mix(1.,br,k); vec2 ln=vec2(sin(iA.y*30.),cos(iA.y*30.))*(.05+.13*fract(iA.y*7.));
    p.xz+=ln*p.y*p.y*(1.-.3*p.y); if(aA.z>3.5) p.xz+=vec2(sin(uTime*.6+position.y*5.+iA.y*9.),cos(uTime*.5+position.y*4.))*.012*aA.x;
    vec4 w=instanceMatrix*vec4(p,1.);${relief ? ' { vec3 o=instanceMatrix[3].xyz; vec4 H=textureLod(uHgt,wuv(o.xz),0.); if(o.y-H.r<.25) w.y+=lay(o.xz,H); }      // it stands on the leaves; those on trees do not' : ''}
    for(int i=0;i<2;i++){ vec3 d=uHandP[i].xyz-w.xyz; float q=dot(d,d); w.xz+=d.xz*.05*k*exp(-q*3.); }   // they lean towards your hands
    vP=w.xyz; vO=position; vN=normalize(mat3(instanceMatrix)*normal); vA=aA; vI=iA; vR=rip(w.xyz); vW=iB.y;
    vG=min(length(instanceMatrix[1].xyz),2.);
    gl_Position=projectionMatrix*viewMatrix*w;
  }`,
    /* glsl */ `
  uniform sampler2D uSkin;
  varying vec3 vP, vN, vR, vO; varying vec4 vA, vI; varying float vG, vW;
  ${COSMOS}
  void main(){
    vec3 V=cameraPosition-vP; float L=length(V); V/=L; vec3 N=normalize(vN);
    if(!gl_FrontFacing) N=-N;
    float hue=vI.x, ex=vI.z, wake=.16+.60*vW+uDream*.25+uTrip*(.10+.75*heart(vP)), re=dot(vR,vec3(.33)); vec3 c, T=normalize(cross(vec3(0.,1.,0.),N)+vec3(1e-4,0.,0.)), B=cross(N,T);
#ifdef REAL
    wake=NEON*3.3*(.30+.16*vW+rouse(vP,min(ex,1.))); gW=wave(vP);                    // as much as lit() in main.js throws on the ground; 3.3 makes up for the pattern, which is dark for the most part
    ex*=NEON*1.7;                                            // and the same scale for what has been touched
#endif
    float fine=1.-smoothstep(2.,13.,L), fm=form(vP,N,V); vec4 t=texture2D(uNoise,vec2(vA.y*2.,vA.x*1.4)+vI.y*7.);
    float beat=.9+.1*sin(uTime*.6+vI.y*50.);
    float pk=fract(vI.y*5.3)*4.; vec3 warm=mix(vec3(.30,.255,.19),vec3(.25,.145,.062),smoothstep(.6,1.1,pk)); warm=mix(warm,vec3(.165,.060,.036),smoothstep(1.7,2.2,pk)); warm=mix(warm,vec3(.135,.112,.100),smoothstep(2.8,3.2,pk));   // cream, ochre, russet, ash
    vec3 flesh=mix(warm,pal(hue)*.14+warm*.5,.10+.22*fract(vI.y*13.7))*.74;
    float gm=vA.z>3.5?1.:0.;
    if(gm>.5&&vA.z<4.3){                                    // lace veil: a net with real holes in it
      vec2 w2=vec2(texture2D(uNoise,vec2(vA.y*2.,vA.x*.7)+vI.y).r-.5,texture2D(uNoise,vec2(vA.y*2.,vA.x*.7)+vI.y+.41).r-.5)*1.6, q=vec2(vA.y*40.,vA.x*15.)+w2; q.x+=.5*mod(floor(q.y),2.); vec2 id=floor(q), f=fract(q)-.5; float h=h21(vec2(mod(id.x,40.),id.y)), hole=length(f*vec2(1.,.9+.4*h)); float rm=(.33+.13*h)*smoothstep(0.,.16,vA.x), cord=smoothstep(rm,rm+.16,hole); if(hole<rm) discard;
      vec3 M=normalize(N+T*(f.x)*1.5*(1.-cord*.5)-B*(f.y)*1.5*(1.-cord*.5)); c=mix(vec3(.23,.21,.17),flesh,.3)*(.45+.55*cord)*(nightS(vP,M,1.,form(vP,M,V))*2.2+night(vP,-M)*.8+lamps(vP,M)*2.)*(gl_FrontFacing?1.:.35)+hued(hue+.05)*(.002+.030*wake)*(1.-vA.x*.6)*beat; c*=.55+.45*smoothstep(0.,.3,vA.x);
    } else if(vA.z>2.5&&gm<.5){                             // coral
      vec4 s=texture2D(uSkin,vO.xz*3.+vO.y*2.); vec3 M=bend3(N,T,B,s.rg,.8*fine); float tip=vA.x*vA.x; vec3 a=fair(mix(flesh*.55,flesh*1.5,tip),2.4);
      vec3 lf_, lb_; night2(vP,M,lf_,lb_); c=over(a*(lf_*2.4+lamps(vP,M)*2.4+lb_*tip*1.2)*vA.w,glossK(vP,M,V,.38,.04,gSh),.6*vA.w);
      c+=hued(hue+.08)*(tip*tip*1.25+.006)*wake*beat*(.5+.5*vA.w)+pal(hue)*ex*(.08+1.1*tip)+vec3(1.,.97,.95)*ex*vI.z*tip*tip*.40;
    } else if(vA.z<.5||gm>.5){                              // stem and skirt: fibrous, a little translucent
      vec4 s=texture2D(uSkin,vec2(vA.y*3.,vO.y*1.6+vI.y)), fb=texture2D(uNoise,vec2(vA.y*9.,vO.y*.35+vI.y*3.)); vec3 M=bend3(N,T,B,s.rg,1.3*fine); M=normalize(M+T*(fb.b-.5)*1.3*fine); float cre=fb.b; float up=smoothstep(.45,1.,vA.x);
      // the cap's own shadow slides down the stem as the moon moves; close under the gills no sky gets in at all
      float dy=max((vO.y+.04)/max(vA.x,.02)-.04-vO.y,0.), off=dy*length(uMoon.xz)/max(uMoon.y,.05), R=vA.w, ms=gm>.5?1.:smoothstep(R*.80,R*1.12+.02,off), sky=gm>.5?.8:mix(.20,1.,smoothstep(0.,R*1.5+.02,dy));
      sky*=mix(.45,1.,smoothstep(0.,.10,vO.y)); fm=form(vP,M,V);
      vec3 a=mix(vec3(.15,.13,.12),warm*.5+vec3(.10,.09,.075),.55)*(.40+.75*s.b)*mix(1.,.30+1.25*smoothstep(.2,.75,cre),.75*fine+.25); a=mix(a,warm*.42,smoothstep(.52,.80,texture2D(uNoise,vec2(vA.y*2.,vO.y*1.7+vI.y*5.)).r)*.7); a=mix(a,a*vec3(.55,.48,.42),smoothstep(.16,0.,vO.y)*.8);
      if(gm<.5&&R<.01){ a=mix(a,flesh*.42,up); sky=mix(sky,.75,up); }      // a chanterelle has no joint: stem becomes gill
      a=fair(a,3.4); float rd=gm>.5?1.:mix(.05,1.25,pow(max(dot(N,V),0.),1.8)); c=over(a*rd*(nightS(vP,M,ms,sky*fm*1.25)*2.9+lamps(vP,M)*2.6*sky+night(vP,-M)*.18*sky)*s.a,gloss(vP,M,V,.45,.035),.5*mix(sky,1.,ms*.5));
      c+=hued(hue+.05)*up*up*(.05*wake+.75*ex)*(.5+.5*s.b)*(1.-gm*.6);   // lit from the gills above
    } else if(vA.z>1.5){                                    // gills: light pools between the blades
      float deep=1.-vA.w; float in_=1.-smoothstep(.0,1.,vA.x);
      float ga=(.16+.84*vA.x*vA.x)*(.30+.70*vA.w); vec3 li, bk; nightF(vP,N,.4+.6*fm,li,bk); c=flesh*ga*(li*2.+lamps(vP,N)*2.)+flesh*(flesh*2.6+.22)*vec3(1.25,.95,.70)*bk*(.10+.62*vA.x*vA.x)*(.35+.65*deep);     // what fell on the cap comes through to here
      c+=hued(hue+.05)*(.04+.85*deep*deep)*(.30+.70*in_)*wake*beat*.8+pal(hue+.10)*ex*(.10+1.15*deep*(.35+.65*in_))+vec3(1.,.97,.95)*ex*vI.z*deep*deep*in_*.45;
    } else {                                                // cap: damp skin over dim flesh
      vec2 sq=vO.xz*2.6+vI.y*5.; vec4 s=texture2D(uSkin,sq), s2=texture2D(uSkin,sq*3.3); vec3 X=normalize(cross(N,vec3(0.,0.,1.))), Z=cross(X,N);
      float wart=smoothstep(.08,.35,vA.w), rim=smoothstep(.72,1.,vA.x); vec3 M=bend3(N,-X,Z,s.rg,(.95+wart)*mix(.45,1.,fine)); M=bend3(M,-X,Z,s2.rg,.8*fine); fm=form(vP,M,V);
      // colour drains and gathers in rings, as a drying cap does
      float zone=smoothstep(.35,.65,t.r+.35*sin(vA.x*6.+vI.y*20.)); vec3 a=flesh*mix(.55,1.25,zone)*(.75+.45*s.b); a=mix(a,a*.55,smoothstep(.35,0.,vA.x)*.7); a=fair(mix(a,vec3(.27,.245,.22)*(.6+.6*s2.b),wart*.85),2.8);
      float thin=rim*.8+.12; vec3 li, bk; nightF(vP,M,fm*1.2,li,bk);
      c=a*(li*2.8+lamps(vP,M)*2.8)*mix(1.,s.a,.9)*mix(1.,.6+.4*s2.a,fine)+a*(a*1.8+.62)*vec3(1.22,.96,.74)*(bk*thin*1.5+wander(normalize(mix(N,M,.35)),V,thin)*(.55+.75*thin))*(1.-wart*.75)*(.7+.3*s.b);
#ifdef REAL
      c*=share(a*2.8,a*(a*1.8+.62)*vec3(1.22,.96,.74)*(.55+2.25*thin));
#endif
                                  // moon and neon through the thin margin
      c=over(c,glossK(vP,M,V,mix(.24,.75,wart)+.12*s2.b,.040,gSh),1.-wart*.7);
      float vn=smoothstep(.62,.98,texture2D(uNoise,vec2(vA.y*3.,vA.x*2.0)+vI.y).a)*smoothstep(.15,.6,vA.x);
      c+=hued(hue+.03)*(rim*rim*rim*.42+vn*vn*.40+.002)*wake*beat*(1.-wart*.8);
      if(vG>.95){ float w=smoothstep(.95,1.5,vG)*pow(max(dot(N,V),0.),.6)*(1.-rim)*(1.-wart)*.75; c=mix(c,c*.6+cosmos(vP*1.1+vI.y*9.,-V,hue)*(.20+.5*vW+ex*.6),w); } // the great caps hold a little sky
      { float fr=pow(1.-max(dot(N,V),0.),2.5), vv=smoothstep(.45,.95,texture2D(uNoise,vec2(vA.y*3.,vA.x*2.0)+vI.y).a)*smoothstep(.05,.45,vA.x); vec3 r=reflect(-V,M); c+=pal(hue+.05)*ex*(.045+.70*rim*rim+.55*vv*vv+.30*fr)+vec3(1.,.97,.95)*ex*vI.z*(vv*vv*vv*.30+rim*rim*rim*.28)+mix(pal(hue+.12),vec3(1.),.35)*ex*pow(max(r.y*.5+.5,0.),9.)*.22*(1.-wart); }   // neon under a wet skin: veins and rim burn, the crown catches the shine
    }
    c+=vR*(.06+.10*max(dot(N,V),0.)); c*=mix(1.,.0+smoothstep(-.02,.10,vP.y-textureLod(uHgt,wuv(vP.xz),0.).r+.05),.35);
    finish(mist(c,vP),1.);
  }`,
    { side: THREE.DoubleSide },
    { uSkin: U.uSkin, ...(relief ? { uFloor: U.uFloor } : {}) },
  );

// ---------- ferns: fronds are true spirals; most are open, a few young ones stay coiled. They stand still ----------
export function fernGeo(lod) {
  const pos = [],
    aA = [],
    idx = [],
    F = [9, 8, 5, 5][lod],
    L = [26, 15, 7, 4][lod],
    P = [5, 2, 1, 1][lod];
  for (let f = 0; f < F; f++) {
    const a = f / F + (f % 2) * 0.03;
    for (let j = 0; j < L; j++)
      for (const sd of [-1, 1]) {
        const s = (j + 0.7) / L,
          len = 0.34 * Math.sin(Math.PI * Math.pow(s, 0.55)) * (1 - s * 0.35) + 0.02,
          wd = (lod >= 2 ? 1.0 : 0.74) / L,
          b = pos.length / 3;
        // each leaflet is a row of lobes that shorten to a point
        for (let k = 0; k <= P * 2; k++) {
          const v = k / (P * 2),
            cut = P > 1 ? 0.66 + 0.34 * Math.abs(Math.sin(v * Math.PI * P)) : 1,
            w = wd * Math.pow(1 - v * v, 0.75) * cut * (0.55 + 0.9 * Math.min(1, v * 6));
          for (const q of [-1, 1]) {
            pos.push(s + v * 0.045 + q * w * 0.5, len * v * sd, 0);
            aA.push(a, v, f * 0.137 + j * 0.01, s);
          }
          if (k) {
            const t = b + k * 2;
            idx.push(t - 2, t - 1, t, t, t - 1, t + 1);
          }
        }
      }
    const b = pos.length / 3;
    for (let j = 0; j <= L; j++) {
      const s = j / L;
      pos.push(s, -0.01 * (1 - s), 0, s, 0.01 * (1 - s), 0);
      aA.push(a, 0, 0, s, a, 0, 0, s);
      if (j) {
        const k = b + j * 2;
        idx.push(k - 2, k - 1, k, k, k - 1, k + 1);
      }
    }
  }
  return build(
    pos,
    pos.map(() => 0),
    aA,
    idx,
  );
}
export const fernMaterial = () =>
  mat(
    /* glsl */ `
  attribute vec4 aA, iA, iB;
  varying vec3 vP, vN, vR; varying vec4 vA, vI; varying float vO;
  void main(){
    vec3 root=instanceMatrix[3].xyz;
    float yf=h11(floor(aA.x*37.+.5)+iA.y*91.), open=yf<.13?.04+yf*3.:.90+.10*yf;
    float s=position.x, off=position.y; vec2 q=vec2(0.); float th=1.38, ds=s/9.; vec2 dir=vec2(0.,1.);
    for(int i=0;i<9;i++){ float u=(float(i)+.5)*ds;
      float k=mix(.5+15.*u*u*u*1.7,1.15+.5*u,open)+.045*sin(uTime*.8+iA.y*30.+aA.x*9.)*u;
      th-=k*ds; q+=vec2(cos(th),sin(th))*ds; }
    dir=vec2(cos(th),sin(th));
    float wd=mix(.25,1.,open);
    vec3 p=vec3(q.x*mix(.55,1.,open), q.y, off*wd);
    vec2 nn=vec2(-dir.y,dir.x); p.xy+=nn*(-abs(off)*.35*wd);
    float a=aA.x*6.28318+iA.y*6.; p.xz=rot(a)*p.xz; vec3 n=vec3(nn.x,nn.y,0.)+vec3(0.,0.,sign(off)*.3); n.xz=rot(a)*n.xz;
    vec4 w=instanceMatrix*vec4(p,1.);
    // fronds give way to your legs and hands, and rise again behind you
    { float lf=smoothstep(.02,.45,w.y-root.y); vec2 e=w.xz-uHead.xz; float g=exp(-dot(e,e)*5.); w.xz+=e/(length(e)+.08)*g*.26*lf; w.y-=g*.10*lf; vec2 fd=vec2(cos(a),-sin(a)); vec3 td=trod(root.xz+fd*.3*length(instanceMatrix[1].xyz)); w.xz+=td.xy*.26*lf; w.y-=td.z*.20*lf;
      for(int i=0;i<2;i++){ vec3 h=w.xyz-uHandP[i].xyz; w.xyz+=h*exp(-dot(h,h)*24.)*1.1*lf; }
#ifdef REAL
      w.xz+=bent(root)*.14*lf;
#endif
    }
    vP=w.xyz; vN=normalize(mat3(instanceMatrix)*n); vA=aA; vI=iA; vO=open; vR=rip(w.xyz);
    gl_Position=projectionMatrix*viewMatrix*w;
  }`,
    /* glsl */ `
  varying vec3 vP, vN, vR; varying vec4 vA, vI; varying float vO;
  void main(){
    SWAYS
    vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N;
    float hue=vI.x+vA.w*.10;
    vec3 V=normalize(cameraPosition-vP); float ve=.65+.35*smoothstep(0.,.25,vA.y); vec3 al=mix(vec3(.026,.046,.022),vec3(.058,.082,.036),vA.w)*(.75+.5*fract(vI.y*7.7))*ve*(1.-.35*smoothstep(.05,.0,abs(fract(vA.y*5.)-.5)))*(.55+.45*vA.w); al=fair(al,2.4);
    vec3 lf_, lb_; night2(vP,N,lf_,lb_); vec3 c=over(al*((lf_+lamps(vP,N))*2.4+lb_*1.5),glossK(vP,N,V,.45,.035,gSh),.35);
    float tip=smoothstep(.55,1.,vA.y), spine=1.-smoothstep(0.,.10,vA.y);
    float run=pow(.5+.5*sin(vA.w*5.-uTime*.5+vI.y*20.),4.);
    c+=vR*(.04+.10*tip);
    
#ifdef REAL
    gW=wave(vP);
#endif
    if(uTrip>.01){ float hb=throb(vP); c+=(hued(hue+.12+.2*hb)*(spine*(.02+.16*hb)+tip*.07*hb)+pal(hue+.4)*pow(1.-abs(dot(N,V)),3.)*.02)*uTrip*uTripG; }
    finish(mist(c,vP),1.);
  }`,
    { side: THREE.DoubleSide },
    {},
    { STIR: '(gGo>0.?.3*gGo:a)' },
  );

// ---------- fallen leaves, lying where the baked litter ends: these ones cast their own outline ----------
export function makeLitter(count) {
  const g0 = leafBlade(7, 2, leafShapes.oval),
    g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', g0.attributes.position);
  g.setAttribute('uv', g0.attributes.uv);
  g.setIndex(g0.index);
  const r = rng(77),
    o = new Float32Array(count * 4),
    q = new Float32Array(count * 4);
  for (let i = 0; i < count * 4; i++) {
    o[i] = r();
    q[i] = r();
  }
  g.setAttribute('iO', new THREE.InstancedBufferAttribute(o, 4));
  g.setAttribute('iQ', new THREE.InstancedBufferAttribute(q, 4));
  g.instanceCount = count;
  const m = new THREE.Mesh(
    g,
    mat(
      /* glsl */ `attribute vec4 iO,iQ; varying vec3 vP,vN,vR; varying vec2 vU; varying vec4 vQ;
    void main(){ const float R=5.5; vec2 f=uFwd.xz/max(length(uFwd.xz),.001), c=uHead.xz+f*R*.6, x=iO.xy*2.*R; x=c+mod(x-c+R,2.*R)-R; vec4 H=textureLod(uHgt,wuv(x),0.); float fo=smoothstep(9.,13.,H.b), fade=1.-smoothstep(R*.6,R*.97,length(x-c)); float s=(.034+.040*iO.z*iO.z)*fade*fo;
      vec3 p=position; float curl=.2+.75*iO.w*iO.w; p.y+=curl*p.z*p.z*2.2+curl*.35*(p.x-.45)*(p.x-.45); vec3 n=normalize(vec3(-curl*.7*(p.x-.45),1.,-curl*4.4*p.z)); if(iQ.w>.5){ p.y=-p.y+.10; n.y=-n.y; }
      p-=vec3(.5,0.,0.); float a=iQ.x*6.283, b=(iQ.y-.5)*.8; p.xy=rot(b)*p.xy; n.xy=rot(b)*n.xy; p.xz=rot(a)*p.xz; n.xz=rot(a)*n.xz;
      vec2 dh=x-uHead.xz; float st=exp(-dot(dh,dh)*9.); vec3 w=vec3(x.x,H.r+.022+.03*iQ.z,x.y)+p*s*(1.-.4*st); if(s<.004) w.y=-50.; vP=w; vN=n; vU=uv; vQ=iQ; vR=rip(w); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      /* glsl */ `varying vec3 vP,vN,vR; varying vec2 vU; varying vec4 vQ;
    void main(){ vec3 V=normalize(cameraPosition-vP), N=normalize(vN); if(!gl_FrontFacing) N=-N; if(dot(N,V)<0.) N=-N; vec4 t=texture2D(uNoise,vU*vec2(.45,.14)+vQ.xy); float mid=1.-smoothstep(.02,.09,abs(vU.y)), q=abs(fract(vU.x*9.-abs(vU.y)*1.5)-.5), sd=(1.-smoothstep(.0,.12,.5-q))*(1.-mid); vec3 a=mix(vec3(.050,.034,.026),vec3(.125,.080,.048),vQ.z*vQ.z)*(.55+.8*t.r); a*=1.-.35*sd; a=mix(a,a*1.5,mid); if(t.g<.07&&vQ.y>.6) discard;
      vec3 lf_, lb_; night2(vP,N,lf_,lb_); vec3 c=over(a*(lf_*2.8+lb_*.9+lamps(vP,N)*2.8),glossK(vP,N,V,.5,.035,gSh),.5)+vR*.05; finish(mist(c,vP),1.); }`,
      { side: THREE.DoubleSide },
    ),
  );
  m.frustumCulled = false;
  m.renderOrder = 2;
  m.userData.ring = new Ring(g, 5.5, 0.35, (x, z) => seaward(x, z) < -8.8);
  return m;
}

// ---------- what else lies on a forest floor: twigs, cones, seedling ferns. They wrap around you like the leaves do, and rest on the same relief ----------
const tube = (P, R, m, a0, out) => {
  const { pos, nor, aA, idx } = out,
    V3 = THREE.Vector3;
  let u = new V3(0, 1, 0);
  P.forEach((p, i) => {
    const t = P[Math.min(i + 1, P.length - 1)]
        .clone()
        .sub(P[Math.max(i - 1, 0)])
        .normalize(),
      s = new V3().crossVectors(t, u).normalize();
    u = new V3().crossVectors(s, t).normalize();
    const b = pos.length / 3;
    for (let j = 0; j <= m; j++) {
      const a = (j / m) * TAU,
        n = s.clone().multiplyScalar(Math.cos(a)).addScaledVector(u, Math.sin(a)),
        q = p.clone().addScaledVector(n, R[i]);
      pos.push(q.x, q.y, q.z);
      nor.push(n.x, n.y, n.z);
      aA.push(a0 + i / (P.length - 1), j / m, 0, R[i]);
      if (i && j) idx.push(b + j - m - 2, b + j - 1, b + j - m - 1, b + j - m - 1, b + j - 1, b + j);
    }
  });
};
const V3 = (x, y, z) => new THREE.Vector3(x, y, z),
  fresh = () => ({ pos: [], nor: [], aA: [], idx: [] }),
  made = (o) => build(o.pos, o.nor, o.aA, o.idx);
function twigGeo() {
  const r = rng(5),
    o = fresh(),
    go = (p, a, l, w, lv) => {
      const P = [],
        R = [],
        n = lv ? 4 : 8;
      let q = p.clone();
      for (let i = 0; i <= n; i++) {
        P.push(q.clone());
        R.push(w * (1 - (0.72 * i) / n) * (1 + 0.18 * (i % 2)));
        a += (r() - 0.5) * 0.5;
        q.add(V3((Math.cos(a) * l) / n, (r() - 0.5) * 0.05 * l + (lv ? 0.03 * l : 0), (Math.sin(a) * l) / n));
      }
      tube(P, R, 4, lv, o);
      if (!lv)
        for (const [i, s] of [
          [2, 1],
          [4, -1],
          [6, 1],
        ])
          go(P[i], a + s * (0.6 + r() * 0.4), l * (0.42 - i * 0.035), w * 0.5, 1);
    };
  go(V3(-0.5, 0, 0), 0, 1, 0.021, 0);
  return made(o);
}
function coneGeo() {
  const o = fresh(),
    { pos, nor, aA, idx } = o;
  tube(
    [0, 1, 2, 3, 4].map((i) => V3(i / 4 - 0.5, 0, 0)),
    [0.1, 0.2, 0.2, 0.13, 0.02],
    7,
    0,
    o,
  );
  for (let i = 0; i < aA.length; i += 4) {
    aA[i + 1] = 0.1;
    aA[i + 2] = 1;
  } // the core belongs to its cone

  for (let k = 0; k < 74; k++) {
    const t = k / 74,
      a = k * 2.39996,
      R = 0.3 * Math.pow(Math.sin(Math.PI * Math.pow(0.1 + 0.88 * t, 0.72)), 0.7),
      w = 0.06 + (0.1 * R) / 0.3,
      x = t * 0.94 - 0.47,
      c = Math.cos(a),
      s = Math.sin(a),
      at = (u, rr, v) => [x + u, c * rr - s * v, s * rr + c * v],
      b = pos.length / 3;
    const pts = [
      at(-0.02, R * 0.35, 0),
      at(0.05, R * 0.82, -w),
      at(0.05, R * 0.82, w),
      at(0.105, R * 1.1, 0),
      at(0.075, R * 0.74, 0),
    ];
    pts.forEach((p, i) => {
      pos.push(...p);
      const l = i === 3 ? 0.9 : 0.55;
      nor.push(
        -l,
        c * 0.8 + (i === 1 ? s : i === 2 ? -s : 0) * 0.45,
        s * 0.8 + (i === 1 ? -c : i === 2 ? c : 0) * 0.45,
      );
      aA.push(t, i === 3 ? 1 : i === 0 || i === 4 ? 0 : 0.6, 1, 0.02);
    });
    idx.push(b, b + 1, b + 3, b, b + 3, b + 2, b + 1, b + 4, b + 3, b + 4, b + 2, b + 3);
  }
  return made(o);
}
function sproutGeo() {
  const r = rng(8),
    pos = [],
    nor = [],
    aA = [],
    idx = [];
  for (let f = 0; f < 6; f++) {
    const a = (f / 6) * TAU + r() * 0.6,
      L = 0.75 + r() * 0.45,
      c = Math.cos(a),
      s = Math.sin(a),
      n = 6,
      at = (t) => [L * 0.62 * t * (1 + 0.25 * t), L * (1.05 * t - 0.72 * t * t)],
      put = (u, y, v, nx, ny, t, e) => {
        pos.push(c * u - s * v, y, s * u + c * v);
        nor.push(c * nx, ny, s * nx);
        aA.push(t, e, 2, 0.01);
      };
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        [u, y] = at(t);
      put(u, y, -0.008, -0.4, 0.9, t, 0);
      put(u, y, 0.008, -0.4, 0.9, t, 0);
      if (i) {
        const b = pos.length / 3;
        idx.push(b - 4, b - 3, b - 2, b - 2, b - 3, b - 1);
      }
    }
    for (let i = 1; i <= n + 2; i++)
      for (const sd of [-1, 1]) {
        const t = (i + 0.2 * sd) / (n + 3),
          [u, y] = at(t),
          l = 0.26 * L * Math.sin(Math.PI * Math.pow(t, 0.6)) + 0.02,
          b = pos.length / 3,
          w = 0.054;
        put(u - w * 0.5, y, 0, -0.4, 0.9, t, 0.1);
        put(u + w * 0.3, y - 0.01, sd * l * 0.5, -0.5, 0.85, t, 0.6);
        put(u + w * 1.4, y + 0.012, sd * l * 0.45, -0.2, 0.97, t, 0.6);
        put(u + w * 1.3, y - l * 0.22, sd * l, -0.4, 0.9, t, 1);
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
  }
  return build(pos, nor, aA, idx);
}
const REST = relief
  ? /* glsl */ `uniform sampler2D uFloor;${LITTER} float restY(vec2 x,vec4 H){ return H.r+lay(x,H); }`
  : /* glsl */ `uniform sampler2D uFloor; float restY(vec2 x,vec4 H){ vec2 d=abs(x-floor(uHead.xz/.0625+.5)*.0625); float ed=1.-smoothstep(3.0,3.6,max(d.x,d.y)); if(ed<=0.) return H.r; vec4 n1=textureLod(uNoise,x*.21,0.), a=textureLod(uFloor,x*.5,4.6), b=textureLod(uFloor,rot(1.13)*x*.41+.37,4.6); float k=smoothstep(-.10,.10,(b.b-a.b)*.8+(n1.r-.5)*1.4); return H.r+(mix(a.b,b.b,k)-.42)*.115*smoothstep(7.,12.,H.b)*ed; }`;
export function makeFloor(scene) {
  const M = mat(
    /* glsl */ `attribute vec4 aA,iO,iQ; uniform float uRR; ${REST} varying vec3 vP,vN,vR; varying vec4 vA,vQ;
    void main(){ float R=aA.z<.5?6.:aA.z<1.5?5.5:7.; vec2 f=uFwd.xz/max(length(uFwd.xz),.001), c=uHead.xz+f*R*.6, x=iO.xy*2.*R; x=c+mod(x-c+R,2.*R)-R; vec4 H=textureLod(uHgt,wuv(x),0.), n=textureLod(uNoise,x*.09+aA.z*.31,1.);
      float grow=aA.z<.5?smoothstep(.40,.58,n.r):aA.z<1.5?smoothstep(.50,.60,n.r):smoothstep(.46,.60,n.r*.6+H.a*.30)*(1.-smoothstep(.5,.8,H.g));       // each keeps to its own places
      float s=(aA.z<.5?.16+.42*iO.z*iO.z:aA.z<1.5?.075+.050*iO.z:.10+.17*iO.z)*smoothstep(10.,14.,H.b)*(1.-smoothstep(R*.62,R*.97,length(x-c)))*step(iO.w,grow*1.02);
      if(s<.012){ gl_Position=vec4(0.,0.,2.,1.); vP=vN=vR=vec3(0.); vA=vQ=vec4(0.); return; }
      vec3 p=position, q=normal; if(aA.z<.5){ p.y*=1.+iQ.y; } else if(aA.z<1.5){ float r=iQ.y*6.283, t=(iQ.z-.5)*.7; p.yz=rot(r)*p.yz; q.yz=rot(r)*q.yz; p.xy=rot(t)*p.xy; q.xy=rot(t)*q.xy; p.y+=.17; } else { p.xz+=vec2(sin(uTime*.7+iQ.y*40.),cos(uTime*.6+iQ.z*40.))*.02*p.y; p.y*=.75+.5*iQ.w; }
      float a=iQ.x*6.283; p.xz=rot(a)*p.xz; q.xz=rot(a)*q.xz; vec3 w=vec3(x.x,0.,x.y)+p*s; vec2 at=aA.z<.5?w.xz:x; w.y=restY(at,aA.z<.5?textureLod(uHgt,wuv(at),0.):H)+p.y*s+(aA.z<.5?.012:0.);
      if(aA.z>1.5){ float lf=smoothstep(0.,.12,w.y-H.r); vec2 e=w.xz-uHead.xz; w.xz+=e*exp(-dot(e,e)*8.)*.7*lf; vec3 td=trod(x); w.xz+=td.xy*.12*lf; w.y-=td.z*.07*lf; }
      vP=w; vN=q; vA=aA; vQ=iQ; vR=rip(w); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
    /* glsl */ `uniform sampler2D uBark; varying vec3 vP,vN,vR; varying vec4 vA,vQ;
    void main(){ vec3 V=cameraPosition-vP; float L=length(V); V/=L; vec3 N=normalize(vN); if(!gl_FrontFacing&&vA.z>.5) N=-N; vec3 a, c, li, bk; float ao=1.;
      if(vA.z>1.5){ float mid=1.-smoothstep(.0,.12,vA.y); a=mix(vec3(.022,.046,.018),vec3(.055,.088,.030),vQ.z*.6+vA.x*.4)*(.8+.3*mid); ao=.35+.65*smoothstep(0.,.35,vA.x); night2(vP,N,li,bk); c=over((a*((li+lamps(vP,N))*2.5)+a*(a*7.+.45)*bk*2.4)*ao,glossK(vP,N,V,.45,.035,gSh),.30); }
      else if(vA.z>.5){ a=mix(vec3(.030,.018,.012),vec3(.150,.098,.058),vA.y*vA.y)*(.7+.6*vQ.z); ao=.22+.78*vA.y; night2(vP,N,li,bk); c=over(a*(li*2.8+lamps(vP,N)*2.8)*ao,glossK(vP,N,V,.55,.035,gSh),.4*ao); }
      else { vec4 t=texture2D(uBark,vec2(vA.y*.35+vQ.y,vA.x*.9+vQ.z)); a=mix(vec3(.030,.024,.020),vec3(.120,.098,.080),t.b)*(.65+.7*vQ.w); a=mix(a,vec3(.095,.108,.085),step(.55,vQ.z)*smoothstep(.52,.7,texture2D(uNoise,vP.xz*2.3).r)*.7); N=normalize(N+(t.r-.5)*vec3(.6,0.,.6)); ao=.45+.55*smoothstep(-.8,.5,N.y); night2(vP,N,li,bk); c=over(a*(li*2.9+lamps(vP,N)*2.8)*ao,glossK(vP,N,V,.55,.035,gSh),.35*ao); }
      finish(mist(c+vR*.04,vP),1.); }`,
    { side: THREE.DoubleSide },
    { uFloor: U.uFloor, uBark: U.uBark },
  );
  const L = [
    [twigGeo(), 230],
    [coneGeo(), 64],
    [sproutGeo(), 180],
  ].map(([g0, n], k) => {
    const g = new THREE.InstancedBufferGeometry(),
      r = rng(311 + k),
      o = new Float32Array(n * 4).map(r),
      q = new Float32Array(n * 4).map(r);
    for (const a of ['position', 'normal', 'aA']) g.setAttribute(a, g0.attributes[a]);
    if (!k) for (let i = 2; i < g0.attributes.aA.array.length; i += 4) g0.attributes.aA.array[i] = 0;
    g.setIndex(g0.index);
    g.setAttribute('iO', new THREE.InstancedBufferAttribute(o, 4));
    g.setAttribute('iQ', new THREE.InstancedBufferAttribute(q, 4));
    g.instanceCount = n;
    const m = new THREE.Mesh(g, M);
    m.frustumCulled = false;
    m.renderOrder = 2;
    scene.add(m);
    // the same rule as `grow` in the shader, a little more generous
    const grows = [
        (x, z) => sstep(0.4, 0.58, noiseAt(x * 0.09, z * 0.09) + 0.03),
        (x, z) => sstep(0.5, 0.6, noiseAt(x * 0.09 + 0.31, z * 0.09 + 0.31) + 0.03),
        (x, z) => sstep(0.46, 0.6, noiseAt(x * 0.09 + 0.62, z * 0.09 + 0.62) * 0.6 + 0.35),
      ][k],
      ring = new Ring(
        g,
        [6, 5.5, 7][k],
        [1.1, 0.45, 0.8][k],
        (x, z, rare) => seaward(x, z) < -9.8 && rare <= 1.02 * grows(x, z),
      );
    return { m, ring, n };
  });
  return {
    L,
    update(h, f, k) {
      for (const l of L) l.ring.update(h, f, Math.round(l.n * k));
    },
  };
}
// roots that leave the foot of a tree, dip under the litter and come up again further out
export function rootGeo(lod) {
  const r = rng(23),
    o = fresh(),
    go = (a, d, l, w, lv, ph) => {
      const n = [18, 7][lod],
        P = [],
        R = [];
      let x = Math.cos(a) * d,
        z = Math.sin(a) * d,
        b = a;
      for (let i = 0; i <= n; i++) {
        const t = i / n,
          rr = w * (1 - 0.86 * t);
        P.push(
          V3(x, rr * (0.3 + (lv ? 0.2 : 0.75) * Math.sin(ph + t * (5 + lv * 2)) - 1.1 * t * t - (i === n ? 1 : 0)), z),
        );
        R.push(rr);
        b += (Math.sin(ph * 3 + t * 11) * 4.2 + Math.sin(ph * 5 + t * 23) * 3.0) / n + ((r() - 0.5) * 3) / n;
        b += ((a - b) * 1.5) / n;
        x += (Math.cos(b) * l) / n;
        z += (Math.sin(b) * l) / n;
        if (!lv && (i === ((n * 0.4) | 0) || i === ((n * 0.62) | 0))) {
          const s = i & 1 ? 1 : -1;
          go(b + s * 0.75, Math.hypot(x, z), l * 0.42, rr * 0.62, 1, ph + i);
        }
      }
      if (lv) {
        const dx = P[0].x,
          dz = P[0].z;
      }
      tube(P, R, [7, 4][lod], 0, o);
    };
  for (let i = 0; i < 7; i++)
    go((i / 7) * TAU + (r() - 0.5) * 0.7, 0.42, 1.3 + r() * 1.1, 0.052 + r() * 0.04, 0, r() * 6);
  return made(o);
}
export const rootMaterial = () =>
  mat(
    /* glsl */ `attribute vec4 aA,iA,iB; varying vec3 vP,vN,vR; varying vec4 vA; ${REST}
  void main(){ vec4 w=instanceMatrix*vec4(position,1.); float y=w.y-instanceMatrix[3].y; vec4 H=textureLod(uHgt,wuv(w.xz),0.); w.y=mix(H.r,restY(w.xz,H),.7)+y; vP=w.xyz; vN=normalize(mat3(instanceMatrix)*normal); vA=vec4(aA.xy,iA.y,aA.w*length(instanceMatrix[1].xyz)); vR=rip(vP); gl_Position=projectionMatrix*viewMatrix*w; }`,
    /* glsl */ `uniform sampler2D uBark,uSkin; varying vec3 vP,vN,vR; varying vec4 vA;
  void main(){ vec3 V=cameraPosition-vP; float L=length(V); V/=L; vec3 N=normalize(vN), T=normalize(cross(N,vec3(.3,.1,1.))), B=cross(N,T); float fine=1.-smoothstep(3.,10.,L); vec4 t=texture2D(uBark,vec2(vA.y*vA.w*7.+vA.z*3.,vA.x*1.7+vA.z)), s=texture2D(uSkin,vP.xz*2.6); vec4 n=texture2D(uNoise,vP.xz*.5); vec3 M=bend3(N,T,B,t.rg,1.1*fine);
    float g=textureLod(uHgt,wuv(vP.xz),0.).r, lift=smoothstep(-.03,.07,vP.y-g), moss=smoothstep(.40,.62,n.r+.18*(s.b-.5))*smoothstep(.1,.8,N.y); vec3 a=mix(vec3(.040,.031,.026),vec3(.110,.088,.072),t.b)*(.7+.6*n.g); a=mix(a,mix(vec3(.012,.026,.012),vec3(.050,.082,.030),s.b),moss*.85); float ao=mix(.30,1.,lift)*mix(1.,t.a,.6);
    vec3 c=over(a*(night(vP,M)*3.+lamps(vP,M)*3.)*ao,glossK(vP,M,V,mix(.55,.85,moss),.035,gSh),.45*ao); finish(mist(c+vR*.03,vP),1.); }`,
    {},
    { uFloor: U.uFloor, uBark: U.uBark, uSkin: U.uSkin },
  );

// ---------- grass: one square metre of blades, laid down again and again, only where grass grows and only where you look ----------
// near    every blade, five triangles each · middle  60 % of them, three triangles · far  35 %, one triangle, a little wider
// All three are the front part of the same list, and blades sink away one by one with distance, so no step between them shows.
const GR = 16,
  SHARE = [1, 0.62, 0.36];
export class Grass {
  constructor(scene, count = 420) {
    const r = rng(9),
      B = [],
      tufts = Array.from({ length: 44 }, () => [r(), r(), r()]);
    for (let i = 0; i < count; i++) {
      const t = tufts[i % 44],
        a = r() * 6.283,
        d = Math.pow(r(), 0.7) * 0.085,
        lone = r() < 0.22;
      B.push([
        lone ? r() : t[0] + Math.cos(a) * d,
        lone ? r() : t[1] + Math.sin(a) * d,
        a + 1.57 + (r() - 0.5) * 1.4,
        0.55 + 0.55 * r() + 0.3 * t[2],
        i / count,
        r(),
        t[2],
        0,
      ]);
    }
    const rows = [[0, 0.42, 0.76], [0, 0.55], [0]];
    this.t = [];
    const fr = `varying vec3 vP,vC; void main(){ finish(mist(vC,vP),1.); }`,
      U1 = (this.u = { uGd: { value: 1 }, uGlade: GLADE });
    const M = mat(
      /* glsl */ `
    attribute vec4 aB,aC; attribute vec4 iT; uniform vec4 uGlade; uniform float uGd; varying vec3 vP, vC;
    void main(){
      vec2 q0=aB.xy-.5; float sd=floor(iT.z*4.); vec2 q1=sd<.5?q0:sd<1.5?vec2(-q0.y,q0.x):sd<2.5?-q0:vec2(q0.y,-q0.x);      // four ways round, so the metre never shows
      vec2 rootxz=iT.xy+.5+q1; vec3 iO=vec3(fract(aC.y+iT.z*7.3),fract(aC.y*5.7+iT.z*3.1),fract(aC.y*11.3+iT.z*13.7)); float rank=aC.x;
      vec4 H=textureLod(uHgt,wuv(rootxz),0.); float L0=distance(rootxz,uHead.xz), dl=L0/uGd;
      float keep=mix(1.,.60,smoothstep(1.6,2.9,dl))*mix(1.,.57,smoothstep(4.6,7.3,dl))*mix(1.,.55,smoothstep(9.,14.,dl));
      vec2 nz=textureLod(uNoise,rootxz*.05,0.).rg; float dense=smoothstep(rank*.50,rank*.50+.22,H.g);                     // a meadow frays at its edge
      float hh=aB.w*(.15+.25*iO.z*iO.z)*(.72+.75*nz.r)*dense*smoothstep(0.,.09,keep-rank)*(1.-smoothstep(11.5,15.4,L0));
      if(hh<.015){ gl_Position=vec4(0.,0.,2.,1.); vP=vC=vec3(0.); return; }
      float v=position.y, a=aB.z+sd*1.5708; vec2 side=vec2(cos(a),sin(a)), fr=vec2(-side.y,side.x);
      vec3 p=vec3(rootxz.x,H.r-.03,rootxz.y);
      float gust=textureLod(uNoise,rootxz*.03+uTime*vec2(.012,.03),0.).r;
      vec2 b=fr*(.22+.42*iO.z)+vec2(.2,.6)*(gust-.38)*1.7+vec2(sin(uTime*2.1+iO.x*50.))*.05;
#ifdef REAL
      b+=bent(p)*.7; gW=wave(p);
#endif
      // feet and hands push the blades aside
      vec2 dh=rootxz-uHead.xz; float q=dot(dh,dh); float push=exp(-q*5.); b+=dh*push*5.;
      vec3 td=trod(rootxz); b+=td.xy*1.5*(1.-push);            // and stay bent for a while
      float touch=push;
      if(q<4.) for(int i=0;i<2;i++){ vec3 e=p+vec3(0.,hh*.6,0.)-uHandP[i].xyz; float k=exp(-dot(e,e)*14.); b+=e.xz*k*9.; touch+=k; }
      b/=max(1.,length(b)/.95);
      float wd=max(.0052*(1.+.55*(1.-keep)),L0*.00062);         // never thinner than the headset can draw, or it would glitter
      p.xz+=side*position.x*wd*(1.-v*.6)+b*hh*v*v; p.y+=hh*v*(1.-.28*dot(b,b)*v)*(1.-.5*max(push,td.z*.75));
      vec3 rp=rip(p); vec3 n=normalize(vec3(fr.x,.8,fr.y));
      vec3 lg=textureLod(uGlow,wuv(rootxz),1.).rgb;
      float hue=.42+.14*sin(rootxz.x*.11)+.10*sin(rootxz.y*.13+1.);
      vec3 dry=mix(vec3(.022,.052,.030),vec3(.085,.070,.040),smoothstep(.55,.9,iO.x+.3*iO.z-.1)); vec3 nf, nb; night2(p,n,nf,nb); vec3 col=dry*(nf*2.8+nb*1.2*v+lamps(p,n)*2.4)*(.36+1.05*v)*(.80+.40*aC.z);   // dark at the foot, where blades stand close
      col+=lg*v*.012;
      float tip=v*v*v; float lucky=step(.93,iO.z); if(uGlade.w>.004){ float gd=length(rootxz-uGlade.xy)/uGlade.z+(nz.r-.5)*.5; col+=pal(hue+.12+.16*gd)*(tip*.8+.10*v)*step(.45,iO.x)*max(0.,1.-gd)*(.55+.45*sin(gd*7.-uTime*.5+iO.y*3.))*uGlade.w*smoothstep(gd*.8,gd*.8+.25,uGlade.w)*.85; }
      col+=pal(hue)*tip*(lucky*.05*(.6+.4*sin(uTime*.6+iO.x*90.))+touch*.10);
      col+=rp*(tip*.22+.04*v);
      if(uTrip>.01){ float hb=throb(p); col+=hued(hue+.14+.25*hb+.1*iO.x)*(tip*(.02+.24*hb)*step(.35,iO.z)+v*.012*hb)*uTrip*uTripG; }
      vP=p; vC=col; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
      fr,
      { side: THREE.DoubleSide },
      U1,
      { STIR: '.2' },
    );
    rows.forEach((V, l) => {
      const pos = [],
        b = [],
        c = [],
        idx = [],
        n = Math.round(count * SHARE[l]);
      for (let i = 0; i < n; i++) {
        const k = pos.length / 3,
          e = B[i];
        V.forEach((v, j) => {
          pos.push(-1, v, 0, 1, v, 0);
          if (j) idx.push(k + j * 2 - 2, k + j * 2 - 1, k + j * 2, k + j * 2, k + j * 2 - 1, k + j * 2 + 1);
        });
        const t = V.length * 2;
        pos.push(0, 1, 0);
        idx.push(k + t - 2, k + t - 1, k + t);
        for (let j = 0; j <= t; j++) {
          b.push(e[0], e[1], e[2], e[3]);
          c.push(e[4], e[5], e[6], 0);
        }
      }
      const g = new THREE.InstancedBufferGeometry(),
        cap = [40, 170, 620][l],
        at = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
      at.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('aB', new THREE.Float32BufferAttribute(b, 4));
      g.setAttribute('aC', new THREE.Float32BufferAttribute(c, 4));
      g.setAttribute('iT', at);
      g.setIndex(idx);
      g.instanceCount = 0;
      const m = new THREE.Mesh(g, M);
      m.frustumCulled = false;
      m.renderOrder = 2;
      scene.add(m);
      this.t.push({ m, g, at, cap, n: 0 });
    });
    // which square metres have any grass at all
    const N = U.uHgt.value.image.width,
      d = U.uHgt.value.image.data,
      F = THREE.DataUtils.fromHalfFloat;
    this.on = new Uint8Array(MAP * MAP);
    let sum = 0;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++)
        if (F(d[(j * N + i) * 4 + 1]) > 0.04)
          this.on[Math.floor(((j + 0.5) / N) * MAP) * MAP + Math.floor(((i + 0.5) / N) * MAP)] = 1;
    for (const v of this.on) sum += v;
    this.area = sum;
  }
  update(h, f, q) {
    const gd = (this.u.uGd.value = lerp(0.62, 1, clamp((q - 0.4) / 0.6, 0, 1))),
      l = Math.hypot(f.x, f.z),
      flat = l > 0.55,
      fx = f.x / l,
      fz = f.z / l,
      cx = Math.floor(h.x),
      cz = Math.floor(h.z),
      T = this.t;
    for (const t of T) t.n = 0;
    for (let j = -GR; j <= GR; j++)
      for (let i = -GR; i <= GR; i++) {
        const x = cx + i,
          z = cz + j,
          u = x + HALF,
          w = z + HALF;
        if (u < 0 || w < 0 || u >= MAP || w >= MAP || !this.on[w * MAP + u]) continue;
        const dx = x + 0.5 - h.x,
          dz = z + 0.5 - h.z,
          d = Math.hypot(dx, dz);
        if (d > GR) continue;
        if (flat && d > 1.6 && dx * fx + dz * fz < d * 0.4 - 0.75) continue;
        if (d > 1.6 && !metreInView(u, w, x, z)) continue;
        const near = (d - 0.72) / gd,
          t = T[near < 2.9 ? 0 : near < 7.3 ? 1 : 2];
        if (t.n >= t.cap) continue;
        const o = t.n++ * 4,
          A = t.at.array;
        A[o] = x;
        A[o + 1] = z;
        A[o + 2] = ((Math.imul(x * 374761393 + z * 668265263, 1274126177) >>> 8) & 65535) / 65536;
        A[o + 3] = 0;
      }
    for (const t of T) {
      t.g.instanceCount = t.n;
      t.m.visible = t.n > 0;
      t.at.clearUpdateRanges();
      t.at.addUpdateRange(0, t.n * 4);
      t.at.needsUpdate = true;
    }
  }
}

// ---------- rocks: split along their bedding, then rounded by water ----------
export function rockGeo(detail, seed = 3) {
  const g = new THREE.IcosahedronGeometry(1, detail),
    p = g.attributes.position,
    pos = [],
    aA = [],
    idx = [],
    map = new Map(),
    r = rng(seed),
    cuts = Array.from({ length: 11 }, () => {
      const v = new THREE.Vector3(r() * 2 - 1, (r() * 2 - 1) * 0.8, r() * 2 - 1).normalize();
      return [v.x, v.y, v.z, 0.66 + r() * 0.3];
    });
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      key = `${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`;
    if (!map.has(key)) {
      map.set(key, pos.length / 3);
      let R = 1.05;
      for (const [a, b, c, d] of cuts) {
        const q = x * a + y * b + z * c;
        if (q > 0.05) {
          const e = d / q,
            k = 0.1,
            h = Math.max(k - Math.abs(R - e), 0) / k;
          R = Math.min(R, e) - h * h * k * 0.25;
        }
      }
      const bed = noise3(x * 0.8, y * 6 + noise3(x, y, z) * 1.5, z * 0.8),
        crack = Math.abs(noise3(x * 1.7 + 8, y * 1.7, z * 1.7));
      R +=
        0.055 * bed +
        0.1 * noise3(x * 2.2, y * 2.2, z * 2.2) +
        0.035 * noise3(x * 6, y * 6, z * 6) +
        0.013 * noise3(x * 15, y * 15, z * 15) -
        0.09 * Math.exp(-crack * crack * 900);
      pos.push(x * R, y * R, z * R);
      aA.push(Math.exp(-crack * crack * 500), y, 0, 0);
    }
    idx.push(map.get(key));
  }
  return build(pos, null, aA, idx);
}
// defs: BEDS for the bedrock (beds, joints and grain come from the same table the shape was cut with), LOOSE for a block of it that lies about, BASALT for columns.
// aA: [how hidden, tone or which column, height in the pile of beds, moon kept away]
const dykeAt = () => {
  const d = LAND.dyke || { x: 9e3, z: 9e3, dx: 0, dz: 1, w: 1, len: 0 };
  return {
    uDyke: { value: new THREE.Vector4(d.x, d.z, d.dx, d.dz) },
    uDyke2: { value: new THREE.Vector2(d.w, d.len) },
  };
};
export const rockMaterial = (defs = {}, extra = {}) =>
  mat(
    /* glsl */ `
  attribute vec4 aA, iA, iB; varying vec3 vP, vN, vR; varying vec4 vI; varying float vC,vM;
#ifdef FOSSIL
  varying vec3 vO;
#endif
#if defined(BEDS) || defined(BASALT)
  varying float vB, vY;
#endif
  void main(){
#ifdef ONE
    vec4 w=vec4(position,1.); vN=normal; vI=vec4(.5,ONE,0.,0.);
#else
    vec4 w=instanceMatrix*vec4(position,1.); mat3 m=mat3(instanceMatrix); vN=normalize(m*(normal/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2])))); vI=iA;
#endif
    vP=w.xyz; vC=aA.x; vM=1.-aA.w; vR=rip(w.xyz); gl_Position=projectionMatrix*viewMatrix*w;
#if defined(BEDS) || defined(BASALT)
    vB=aA.y; vY=aA.z;
#endif
#if defined(LOOSE) && defined(BEDS)
    vI=vec4(iA.x,iA.y,iA.w,0.); vY=iA.z+position.y*length(m[1])*.6;
#endif
#ifdef FOSSIL
    vO=position;
#endif
  }`,
    /* glsl */ `
  uniform sampler2D uRock, uSkin; varying vec3 vP, vN, vR; varying vec4 vI; varying float vC,vM;
#ifdef FOSSIL
  varying vec3 vO;
#endif
#if defined(BEDS) || defined(BASALT)
  varying float vB, vY; uniform vec4 uFall, uDyke; uniform vec2 uDyke2;
#endif
#if defined(BEDS) || defined(DYKE)
  ${STRATA}
  #define CAPFOOT ${(CAP - 2.3).toFixed(2)}
#endif
  void main(){
    vec3 V=cameraPosition-vP; float L=length(V); V/=L; vec3 N=normalize(vN), w=pow(abs(N),vec3(5.)); w/=w.x+w.y+w.z; vec3 q=vP*.62+vI.y*3.; float k=2.1/(1.+L*.06), crack=0.;
#ifdef LEDGE
#define FOOT .22
#else
#define FOOT .9
#endif
#ifdef BEDS
    vec4 bd, kd; vec3 dj; strata(vP,vY,bd,kd,dj);
    float up=abs(N.y), side=1.-smoothstep(.45,.85,up), hard=smoothstep(.3,.6,kd.x);
    // the grain runs along the beds: long thin layers in clay, slanting ones in sand that a river once laid down; every block has its own piece of it
    float in_=(vY-bd.x), slant=hard*(fract(kd.z*.37)-.5)*1.1; vec2 off=vec2(kd.w*7.3,kd.z*.61);
    // seen along either set of joints, never along the bumps of the surface, or it would swirl like wood
    vec2 rn=vec2(dot(vP.xz,J2),dot(vP.xz,J1)); float pk=smoothstep(.35,.65,abs(dot(N.xz,J2))/(abs(dot(N.xz,J1))+abs(dot(N.xz,J2))+1e-4)), run=mix(rn.x,rn.y,pk), hs=mix(.30,.46,hard), vs=mix(1.9,.80,hard); vec2 qt=vP.xz*.55+off;
    vec4 ta=texture2D(uRock,vec2(rn.x*hs,(in_+rn.x*slant*.35)*vs)+off), tc=texture2D(uRock,vec2(rn.y*hs,(in_+rn.y*slant*.35)*vs)+off.yx), ts=mix(ta,tc,pk), tt=texture2D(uRock,qt), t=mix(tt,ts,side);
    float lam=mix(texture2D(uNoise,vec2(rn.x*.05+kd.w,(in_+rn.x*slant*.35)*mix(2.4,1.3,hard)+kd.z*.31)).r,texture2D(uNoise,vec2(rn.y*.05+kd.w,(in_+rn.y*slant*.35)*mix(2.4,1.3,hard)+kd.z*.31)).r,pk);
    vec3 T=normalize(vec3(-N.z,0.,N.x)+1e-4), M=normalize(N+(T*(ts.r-.5)+vec3(0.,1.,0.)*(ts.g-.5)*1.3)*k*side+vec3(tt.r-.5,0.,tt.g-.5)*k*(1.-side)*.8);
#ifndef LOOSE
    // some bed tops still show the bottom of the river that laid them down: its ripples, all running one way
    float rip_=(1.-side)*hard*step(.45,fract(kd.z*.618))*smoothstep(.40,.58,texture2D(uNoise,vP.xz*.10+kd.z*.3).g)*(1.-smoothstep(9.,22.,L)); if(rip_>.02){ float ph=dot(vP.xz,vec2(.62,.78))*58.+(texture2D(uNoise,vP.xz*.16).r-.5)*16.; M=normalize(M+vec3(.62,0.,.78)*(cos(ph)+.35*cos(ph*2.+.6))*.38*rip_); lam=mix(lam,lam*.75+.3*(.5+.5*sin(ph)),rip_); }
    // and it has cracked where it is really jointed: thin upright lines through one bed at a time, open seams between the beds
    float ww=.005+L*.0009, a1=1.-smoothstep(.75,.97,abs(dot(N.xz,J1))), a2=1.-smoothstep(.75,.97,abs(dot(N.xz,J2))), fd=1.-smoothstep(14.,42.,L);
    float jag=(ts.b-.5)*.07, open_=smoothstep(.40,.60,texture2D(uNoise,vP.xz*.13+vec2(vY*.21,kd.z*.17)).g+(kd.w-.5)*.35); crack=max((1.-smoothstep(ww*.4,ww*1.7,abs(dj.x+jag)))*a1,(1.-smoothstep(ww*.4,ww*1.7,abs(dj.y+jag)))*a2)*mix(.35,.9,hard)*open_;
    crack=max(crack,(1.-smoothstep(ww*.6,ww*2.6,abs(dj.z+jag*.5)))*side*(.35+.5*open_))*fd;
#endif
#else
#ifdef BASALT
    q=vP*vec3(.95,mix(.95,.42,1.-w.y),.95)+vB*7.;    // drawn out along the column, and nothing runs on into the next one
#endif
    if(uTrip>.01) q+=(textureLod(uNoise,vP.xz*.21+vP.y*.27+uTime*.0035,0.).rgb-.5)*.30*uTrip;
    vec4 a=texture2D(uRock,q.zy), b=texture2D(uRock,q.xz), d=texture2D(uRock,q.xy), t=a*w.x+b*w.y+d*w.z;
    vec3 M=normalize(N+(vec3(0.,a.g-.5,a.r-.5)*w.x+vec3(b.r-.5,0.,b.g-.5)*w.y+vec3(d.r-.5,d.g-.5,0.)*w.z)*k);
#endif
    vec4 gh=textureLod(uHgt,wuv(vP.xz),0.); float ground=gh.r, wet=1.-smoothstep(.10,.75,vP.y-uTide), ao=t.a*(1.-.6*vC)*mix(.35,1.,smoothstep(-.05,.30,vP.y-ground)); float n=texture2D(uNoise,vP.xz*.35+vP.y*.2).r, n2=texture2D(uNoise,vP.zx*1.3+vP.y).r;
    vec3 al=mix(vec3(.045,.044,.050),vec3(.165,.155,.155),smoothstep(.2,.9,t.b))*(.65+.7*n);
#ifdef BEDS
    // sand is warm and pale, clay cold and dark; inside a bed thin layers take turns, and each block has weathered a little differently
    al=mix(vec3(.040,.041,.047),vec3(.135,.113,.094),kd.y)*(.55+.9*lam)*(.62+.62*t.b)*(.80+.40*kd.w)*(.8+.4*n); 
    // iron has wandered through the wet sand and stayed behind in rims, block by block, each a little further from the last
    float rim=min(min(abs(dj.x),abs(dj.y)),abs(dj.z)*1.4)+(ts.b-.5)*.05+(n-.5)*.10, rust=hard*step(.72,fract(kd.w*7.3+kd.z*.31))*smoothstep(.02,.07,rim), rb=fract(log2(rim+.045)*3.1+kd.w*5.); al=mix(al,al*mix(vec3(1.22,1.,.80),vec3(1.02,.60,.40),smoothstep(.45,.72,rb)*(1.-smoothstep(.86,1.,rb))),rust*.8*(1.-smoothstep(16.,40.,L)));
#ifndef LOOSE
    // beside the dyke the sand is baked: brick red and splintered at the contact, bleached a step further away
    vec2 fd2=vP.xz-uDyke.xy; float de=abs(fd2.x*uDyke.w-fd2.y*uDyke.z)-uDyke2.x*.5+(n-.5)*.7, dt=dot(fd2,uDyke.zw); if(de<5.&&dt<uDyke2.y+4.){ float in2=hard*(.6+.8*lam), hot=exp(-max(de,0.)*(2.1-1.1*in2)), pale=exp(-(de-1.7-.9*in2)*(de-1.7-.9*in2)*1.6)*in2; al=mix(al,al*mix(vec3(1.05,.70,.56),vec3(.62,.44,.40),smoothstep(.5,.7,t.b)*.7),sat(hot*1.1)*.85); al=mix(al,vec3(dot(al,vec3(.36,.38,.26)))*1.14,pale*.55); }
#ifdef SALT
    // salt: spray dries in the sand and pushes it apart grain by grain, into combs of small hollows. They keep above the waves and out of the clay
    float sz=hard*smoothstep(.9,1.6,vP.y)*(1.-smoothstep(3.6,5.,vP.y))*side*smoothstep(.47,.60,texture2D(uNoise,vec2(run*.09+kd.z*.2,vP.y*.13)).r)*(1.-smoothstep(9.,20.,L)); if(sz>.02){ vec2 cb=comb(vec2(run,vP.y*1.25)*2.1,kd.z+9.); float pit=smoothstep(.012,.05,cb.x)*sz*(.5+.5*step(.25,cb.y)); al*=1.-.55*pit; ao*=1.-.45*pit; }
    // and just over the tide a black band of lichen, as level as the water itself
    float bl=smoothstep(.12,.35,vP.y-uTide+(n2-.5)*.2)*(1.-smoothstep(.7,1.25,vP.y-uTide+(n-.5)*.7)); al*=1.-.68*bl;
    // over the black an orange one, as high as the spray is felt, thickest where birds sit; over that a grey, on whatever stays dry. Each in round patches that have been growing for a century
    float hi_=vP.y-uTide+(n-.5)*1.1, sat_=smoothstep(.62,.86,N.y), pch=textureLod(uLace,vec2(run*.42+vP.x*.2*sat_,vP.y*.42+vP.z*.42*sat_),1.).b, bird=sat_*smoothstep(1.2,2.4,hi_), day=smoothstep(-.12,.25,N.y)*smoothstep(.25,.7,1.-vC);   // they live on daylight: none under a roof
    float orange=max(smoothstep(.95,1.3,hi_)*(1.-smoothstep(1.9,3.1,hi_)),bird*.9)*smoothstep(.50,.62,n2*.55+pch*.35+.18*bird+.06), grey=smoothstep(2.2,3.4,hi_)*smoothstep(.52,.64,n*.5+pch*.5)*(1.-orange);
    al=mix(al,vec3(.235,.112,.026)*(.6+.8*t.b)*(.7+.5*pch),orange*day*.72); al=mix(al,vec3(.150,.160,.142)*(.6+.7*t.b),grey*day*.5);
#endif
#endif
    al*=1.-.62*crack; ao*=1.-.30*crack;
#ifdef LOOSE
    al=mix(al,vec3(.028,.030,.035)*(.7+.6*t.b)*(.8+.5*vI.y),vI.z);            // some of them are lava
#endif
    // water comes out where a hard bed lies on a tight one and runs down from there; the spray keeps everything near the fall wet
    float spray=exp(-length(vP.xz-uFall.xy)*.34)*(1.-.5*smoothstep(uFall.z+2.,uFall.w,vP.y));
    float seep=smoothstep(.54,.70,texture2D(uNoise,vec2(run*.13,vP.y*.012+.3)).r+.10*n2)*side; 
#ifndef LOOSE
    // the cap drinks the rain, the clay under it does not: all along that one level the water comes out again, wherever you look
    float spring=exp(-pow((vY-CAPFOOT+.35)/.42,2.))*smoothstep(.30,.62,texture2D(uNoise,vec2(run*.06+.7,.4)).r+.12)+.55*smoothstep(-1.9,-.1,vY-CAPFOOT)*(1.-smoothstep(-.1,.0,vY-CAPFOOT))*smoothstep(.52,.62,texture2D(uNoise,vec2(run*.19,vP.y*.015+.6)).r); spring*=side; seep=max(seep,spring);
#endif
    wet=max(wet*.8,max(seep*.75,spray*.95)); al=mix(al,al*vec3(.55,.50,.50),smoothstep(.50,.62,texture2D(uNoise,vec2(run*.31+.4,vP.y*.02)).r)*side*.6);
    // moss sits on shelves and in the seams, grows up out of the earth, and what falls from the trees collects on top
    float shelf=smoothstep(.35,.85,N.y+(tt.b-.5)*.4), foot=1.-smoothstep(.0,FOOT,vP.y-ground+(n2-.5)*FOOT*.8), land=smoothstep(.4,1.6,vP.y-uTide);
    float moss=(max(smoothstep(.34,.56,n+.15*n2+.16*spray+.10*seep)*shelf,max(foot*.85*smoothstep(.3,.6,n2+.2*n),crack*.5*smoothstep(.45,.6,n)))+.35*foot*shelf)*land*(1.-.35*wet);
#ifdef LEDGE
    moss*=.25+.95*smoothstep(.35,.95,gh.a+(n-.5)*.7+(n2-.5)*.25);     // out in the open it dries: bare stone there, green only where the ground keeps it damp
#endif
    moss=min(moss,1.);
#elif defined(FOSSIL)
    t=mix(texture2D(uRock,vec2(atan(vO.z,vO.x)*.55,vO.y*.10+vI.y*7.)),texture2D(uRock,vO.xz*.22+vI.y*5.),smoothstep(.90,.99,abs(vO.y))); M=normalize(N+(t.r-.5)*.5*vec3(N.z,.3,-N.x)); ao=t.a*mix(.45,1.,smoothstep(-.02,.16,vP.y-ground));
    // quartz where there was wood: rings across the break, stained by iron and a little manganese, and polished by the weather; bark along the side
    float end_=smoothstep(.90,.99,abs(vO.y)), rr=length(vO.xz)*(1.+.10*(texture2D(uNoise,vO.xz*.35+vI.y).r-.5)), ring=.5+.5*sin(rr*38.+4.*texture2D(uNoise,vO.xz*.6+vI.y*3.).g), tint=texture2D(uNoise,vO.xz*.30+vI.y*5.+vO.y*.05).r; vec3 agate=mix(mix(vec3(.135,.062,.044),vec3(.170,.122,.072),smoothstep(.36,.52,tint)),vec3(.20,.19,.18),smoothstep(.54,.66,tint)); agate=mix(agate,vec3(.055,.045,.060),smoothstep(.62,.70,texture2D(uNoise,vO.xz*.7+.3+vI.y).b)*.8)*(.72+.34*ring);
    float split=smoothstep(.93,1.,abs(cos(atan(vO.z,vO.x)*2.5+vI.y*6.)))*smoothstep(.25,.8,rr); agate*=1.-.5*split; vec3 bark=mix(vec3(.060,.045,.038),vec3(.150,.105,.075),t.b)*(.6+.7*n); al=mix(bark,agate,end_); wet=max(wet,end_*.55);
    float moss=smoothstep(.45,.62,n+.15*n2)*smoothstep(.35,.85,N.y)*(1.-end_)*.8;
#elif defined(BASALT)
    // nearly black. It split a hand's breadth at a time as the cold went in: bands across every face, a seventh of its width, and now and then a joint right through
    float by=vP.y/.082+vB*31., bb=abs(fract(by)-.5), band=smoothstep(.36,.5,bb), upr=1.-smoothstep(.3,.7,abs(N.y)), fb=1.-smoothstep(5.,16.,L), tile=step(.5,texture2D(uNoise,vec2(floor(by)*.173,vB)).r);
    al=vec3(.036,.038,.044)*(.86+.25*t.b)*(.75+.6*vB)*(.75+.5*n)*(1.-(.26*band+.16*tile-.08)*upr*fb); al=mix(al,vec3(.060,.046,.036),smoothstep(.52,.70,n2)*smoothstep(.45,.65,n)*.55); M=normalize(mix(N,M,.40)); ao*=mix(1./max(t.a,.3),1.,.35); float jy=vP.y*(.38+.4*vB)+vB*9., jd=abs(fract(jy)-.5), joint=smoothstep(.482,.497,jd)*upr*step(.35,fract(vB*17.3)); al*=1.-.6*joint; ao*=1.-.4*joint; M=normalize(M+vec3(0.,(fract(by)-.5)*.40*fb+(fract(jy)-.5)*.12,0.)*upr);
#ifdef DYKE
    // its columns lie across it: from the side you look at their ends
    vec2 kq=vP.xz-uDyke.xy; float acr=smoothstep(.35,.7,abs(N.x*uDyke.w-N.z*uDyke.z)); vec2 cm=comb(vec2(dot(kq,uDyke.zw),vP.y),5.); float seam=(1.-smoothstep(.0+L*.0004,.006+L*.0008,cm.x+(t.g-.5)*.012))*acr*smoothstep(.44,.60,texture2D(uNoise,vec2(dot(kq,uDyke.zw)*.11,vP.y*.14)).r)*(1.-smoothstep(14.,34.,L)); al=vec3(.060,.062,.068)*(.62+.8*t.b)*(.7+.6*mix(.5,cm.y,acr*.6))*(1.-.38*seam)*(.8+.45*n); ao=mix(1.,t.a,.7)*(1.-.6*vC)*(1.-.2*seam); al=mix(al,al*vec3(1.5,1.12,.86),smoothstep(.55,.7,n2)*.6);
#endif
    float moss=smoothstep(.50,.66,n+.15*n2)*smoothstep(.45,.9,N.y)*(1.-wet)*smoothstep(1.4,3.4,vP.y);
#else
    float moss=smoothstep(.45,.62,n+.15*n2)*smoothstep(.05,.7,N.y)*(1.-wet);
#endif
    vec4 s=texture2D(uSkin,vP.xz*2.4); 
#if defined(BEDS) || defined(BASALT)
    moss*=.35+.65*smoothstep(.25,.6,s.b+n2*.4-.1); al=mix(al,mix(vec3(.018,.036,.018),vec3(.034,.044,.018),n2)*(.3+1.3*s.b),moss*.9);
#else
    al=mix(al,vec3(.024,.056,.026)*(.4+1.4*s.b),moss*.92);
#endif
    float li=smoothstep(.55,.62,n2)*(1.-moss)*(1.-wet);
#if defined(BASALT) || defined(BEDS)
    li*=.22;
#endif
    al=mix(al,vec3(.13,.145,.125),li*.6); al*=1.-.55*wet;
    vec3 c=over(al*(nightS(vP,M,vM,1.)*2.9+lamps(vP,M)*2.8)*ao,glossK(vP,M,V,mix(.62,.20,wet),mix(.03,.045,wet),gSh*vM),ao*(1.-moss*.7));
#ifdef REAL
    gB=al*ao*2.9;
#endif
    c+=pal(.47)*wet*smoothstep(.6,.9,n2)*(1.-smoothstep(.0,.35,abs(vP.y-uTide-.08)))*.05;
    c+=vR*(.03+.08*pow(1.-max(dot(M,V),0.),2.)); finish(mistR(c,vP),1.);
  }`,
    {},
    {
      uRock: U.uRock,
      uSkin: U.uSkin,
      ...('BEDS' in defs || 'DYKE' in defs ? strataMaps() : {}),
      ...dykeAt(),
      ...extra,
    },
    defs,
  );
