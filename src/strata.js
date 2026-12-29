// The bedrock: one body of rock under the whole land, and what wears it away. Every cliff, stack and ledge is cut from this same body,
// so a bed you see in the canyon runs on, at its own height, through the towers and out into the sea.
//
// Where the rules come from:
//   erosion = attack x weakness of the bed ............ Paris et al. 2019, Terrain Amplification with Implicit 3D Features
//   joints as far apart as the bed is thick ........... Bai & Pollard 2000, fracture spacing in layered rocks
//   blocks bounded by joints, with rounded edges ...... Paris et al. 2020, Modeling Rocky Scenery using Implicit Blocks
//   what carries weight wears slowly ................... Bruthans et al. 2014, Sandstone landforms shaped by negative feedback
import * as THREE from '../vendor/three.module.js';
import { clamp, lerp, noise2, LAND } from './world.js';
import { beds, which, LOW, STEP, lieIn, firm } from './pile.js';

const hash = (a, b = 0, c = 0) => {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};

// height in the pile of beds
export const lie = (x, y, z) => lieIn(LAND.story, x, y, z) + noise2(x * 0.05 + 7, z * 0.05) * 0.25;
// the two directions the whole land is jointed in
const JA = 0.47,
  JB = JA + 1.46,
  ca = Math.cos(JA),
  sa = Math.sin(JA),
  cb = Math.cos(JB),
  sb = Math.sin(JB);
// chance, from a table the graphics card reads too: a crack that is painted lies where the rock is really split
const DICE = Float32Array.from({ length: 256 }, (_, i) => hash(i, 3)),
  die = (q, s) => DICE[(((q + s * 37) % 256) + 256) % 256];
const O = { i: 0, f: 0, t: 1, hard: 0.5, tone: 0.5, edge: 0, da: 0, db: 0, id: 0 };
// joints lie unevenly: the k-th at (k + a little) x gap. Metres to the nearest one, and between which two
const cell = (v, gap, s) => {
  const u = v / gap,
    k = Math.floor(u),
    at = (q) => q + 0.5 * die(q, s) - 0.25,
    a = at(k),
    b = at(k + 1);
  if (u < a) return [k - 1, Math.min(a - u, u - at(k - 1)) * gap];
  if (u > b) return [k + 1, Math.min(u - b, at(k + 2) - u) * gap];
  return [k, Math.min(u - a, b - u) * gap];
};
// how far beside the dyke, and how far along it; and how much its heat has done to the rock here: 1 at the contact, gone after two metres
export const beside = (x, z) => {
  const d = LAND.dyke;
  return d ? [(x - d.x) * d.dz - (z - d.z) * d.dx, (x - d.x) * d.dx + (z - d.z) * d.dz] : [99, 0];
};
export const baked = (x, z) => {
  const [e, t] = beside(x, z);
  if (Math.abs(e) > 4 || t > LAND.dyke.len + 3) return 0;
  return Math.exp(-(Math.max(0, Math.abs(e) - LAND.dyke.w / 2) ** 2) / 1.6);
};
// lava in a crack cools from its two walls, so its columns lie across it, like stacked wood. Seen from the side: [metres to the nearest seam, which one]
export const comb = (u, v, s) => {
  const S = 0.21,
    y = v / (S * 0.866),
    j0 = Math.round(y);
  let a = 9,
    b = 9,
    id = 0;
  for (let j = j0 - 1; j <= j0 + 1; j++) {
    const x = u / S - (j & 1) * 0.5,
      i0 = Math.round(x);
    for (let i = i0 - 1; i <= i0 + 1; i++) {
      const p = die(i * 17 + j * 59, s),
        q = die(i * 31 + j * 23, s + 3),
        d = Math.hypot(x - i - (p - 0.5) * 0.55, (y - j - (q - 0.5) * 0.55) * 0.866);
      if (d < a) {
        b = a;
        a = d;
        id = p;
      } else if (d < b) b = d;
    }
  }
  return [((b - a) * S) / 2, id];
};
// what rock is here: which bed, how hard, how far to its planes and joints. The answer is reused: read it before you ask again
export function rock(x, y, z) {
  const Y = lie(x, y, z),
    i = which[clamp(((Y - LOW) / STEP) | 0, 0, which.length - 1)],
    b = beds[i],
    wob =
      0.12 * Math.sin(x * 0.9 + z * 0.5 + i) +
      0.05 * Math.sin(x * 2.3 - z * 1.7 + i * 3) +
      0.03 * Math.sin(y * 5.1 + i),
    [ka, da] = cell(x * ca + z * sa + wob, b.gap, i),
    [kb, db] = cell(x * cb + z * sb + b.o + wob, b.gap * 1.25, i + 500);
  O.i = i;
  O.bake = baked(x, z);
  O.t = b.t;
  O.f = Y - b.y;
  O.hard = b.hard + (0.94 - b.hard) * O.bake; // what the lava has baked is as hard as brick
  O.tone = b.tone;
  O.da = da;
  O.db = db;
  O.id = die(ka * 7 + kb * 13, i);
  O.edge = Math.min(da, db, O.f, b.t - O.f);
  return O;
}
// master joints cut through every bed; along them the rock comes apart into towers. Metres to the nearest
export const master = (x, z) => {
  const w = noise2(x * 0.09, z * 0.09 + 5) * 0.9;
  return Math.min(cell(x * ca + z * sa + w, 3.4, 901)[1], cell(x * cb + z * sb - w, 4.3, 902)[1]);
};
// between them stand columns of rock, and the front ones topple first: how far back the face has come here, -1..1
export const buttress = (x, z) => {
  const w = noise2(x * 0.09, z * 0.09 + 5) * 0.9,
    [a, da] = cell(x * ca + z * sa + w, 3.4, 901),
    [b, db] = cell(x * cb + z * sb - w, 4.3, 902);
  return (
    (die(a * 11 + b * 5, 77) * 2 - 1) * Math.min(1, Math.min(da, db) / 0.3) - 0.5 * Math.exp(-Math.min(da, db) / 0.16)
  );
};
// the same table for the graphics card. One texel for every two centimetres of height: [foot, thickness, gap, shift], [hard, tone, number, 0]
let table = null;
export function strataMaps() {
  if (table) return table;
  const w = which.length,
    d = new Float32Array(w * 8);
  for (let i = 0; i < w; i++) {
    const b = beds[which[i]];
    d.set([b.y, b.t, b.gap, b.o], i * 4);
    d.set([b.hard, b.tone, which[i], 0], (w + i) * 4);
  }
  const make = (a, W, H, f) => {
    const t = new THREE.DataTexture(a, W, H, f, THREE.FloatType);
    t.needsUpdate = true;
    return t;
  };
  return (table = {
    uBeds: { value: make(d, w, 2, THREE.RGBAFormat) },
    uDice: { value: make(DICE, 256, 1, THREE.RedFormat) },
  });
}
const g = (v) => v.toFixed(5);
export const STRATA = /* glsl */ `
  uniform highp sampler2D uBeds, uDice;
  float die(float q,float s){ return texelFetch(uDice,ivec2(int(mod(q+s*37.,256.)),0),0).r; }
  vec2 joint(float v,float gap,float s){ float u=v/gap,k=floor(u),a=k+.5*die(k,s)-.25,b=k+1.+.5*die(k+1.,s)-.25;
    if(u<a) return vec2(k-1.,min(a-u,u-(k-1.+.5*die(k-1.,s)-.25))*gap); if(u>b) return vec2(k+1.,min(u-b,k+2.+.5*die(k+2.,s)-.25-u)*gap); return vec2(k,min(u-a,b-u)*gap); }
  const vec2 J1=vec2(${g(ca)},${g(sa)}), J2=vec2(${g(cb)},${g(sb)});
  vec2 comb(vec2 p,float s){ const float S=.21; float y=p.y/(S*.866), j0=floor(y+.5), a=9., b=9., id=0.; for(float j=j0-1.;j<=j0+1.;j++){ float x=p.x/S-mod(j,2.)*.5, i0=floor(x+.5); for(float i=i0-1.;i<=i0+1.;i++){ float q=die(i*17.+j*59.,s), r=die(i*31.+j*23.,s+3.), d=length(vec2(x-i-(q-.5)*.55,(y-j-(r-.5)*.55)*.866)); if(d<a){ b=a; a=d; id=q; } else if(d<b) b=d; } } return vec2((b-a)*S*.5,id); }
  // Y: height in the pile of beds. bed: [foot, thickness, gap, shift], kind: [hard, tone, number, chance of this block], d: metres to the joints of either set and to the bed's planes
  void strata(vec3 p,float Y,out vec4 bed,out vec4 kind,out vec3 d){ int i=clamp(int((Y-(${g(LOW)}))/${g(STEP)}),0,${which.length - 1}); bed=texelFetch(uBeds,ivec2(i,0),0); kind=texelFetch(uBeds,ivec2(i,1),0);
    float w=.12*sin(p.x*.9+p.z*.5+kind.z)+.05*sin(p.x*2.3-p.z*1.7+kind.z*3.)+.03*sin(p.y*5.1+kind.z); vec2 a=joint(dot(p.xz,J1)+w,bed.z,kind.z), b=joint(dot(p.xz,J2)+bed.w+w,bed.z*1.25,kind.z+500.); kind.w=die(a.x*7.+b.x*13.,kind.z); d=vec3(a.y,b.y,min(Y-bed.x,bed.x+bed.y-Y)); }
`;
// how much further out than the average the face of the rock stands here: hard beds as ledges, soft ones as slots, block by block, some of them gone
export function relief(x, y, z, much = 1) {
  const o = rock(x, y, z),
    thin = clamp(o.t / 0.5, 0.35, 1),
    gone = o.id < 0.1 && o.hard > 0.5 ? 0.42 * Math.min(1, o.t) : 0,
    round = Math.exp(-o.edge / (0.045 + 0.03 * o.t)) * 0.13 * thin;
  // a thick bed has thinner partings of its own, and where a joint is tight the edge is still sharp
  const part =
    o.t > 0.5
      ? 0.09 *
        Math.exp(-(((((o.f / o.t) * (2 + (o.i % 3)) + 0.5) % 1) - 0.5) ** 2) * 160) *
        (noise2(x * 0.4 + o.i, z * 0.4) > 0 ? 1 : 0.2)
      : 0;
  return (
    ((o.hard - 0.55) * 0.85 + (o.id - 0.5) * 0.3 * thin - gone) * much -
    round * (0.45 + noise2(x * 0.23, z * 0.23 + y * 0.3) * 1.3) -
    part
  );
}

// ================= wearing away =================
// box: [x0, y0, z0, x1, y1, z1] · s: cell · whole(x, y, z): was there rock to begin with · attack(x, y, z): 0..1, how hard weather works there
// keep: how much of it is still standing when you come by. Each step takes from every cell that touches air as much as its bed allows, less where weight rests on it. What nothing holds any more comes down.
export function weather({ box, s, whole, attack, keep, steps = 160, hold = 0.55, beta = 0.1, span = 2.8 }) {
  const [x0, y0, z0, x1, y1, z1] = box,
    nx = Math.ceil((x1 - x0) / s) + 1,
    ny = Math.ceil((y1 - y0) / s) + 1,
    nz = Math.ceil((z1 - z0) / s) + 1,
    X = 1,
    Z = nx,
    Y = nx * nz,
    n = Y * ny,
    m = new Float32Array(n),
    weak = new Float32Array(n),
    load = new Float32Array(n);
  for (let j = 0; j < ny; j++)
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const q = j * Y + k * Z + i,
          x = x0 + i * s,
          y = y0 + j * s,
          z = z0 + k * s;
        if (!whole(x, y, z)) continue;
        m[q] = 1;
        const a = attack(x, y, z);
        if (a <= 0) continue;
        const h = rock(x, y, z).hard * (1 - 0.75 * Math.exp(-master(x, z) / (0.6 * s + 0.12)));
        weak[q] = a * ((1 - h) * (1 - beta) + beta);
      }
  const side = [X, -X, Z, -Z],
    inside = (i, k) => i > 0 && k > 0 && i < nx - 1 && k < nz - 1;
  let fallen = 0,
    first = 0;
  for (let q = 0; q < n; q++) if (weak[q]) first += m[q];
  const stand = () => {
    // rock reaches only so far out from what carries it: over a narrow gap it holds as an arch, over a wide one it comes down
    const far = Math.round(span / s),
      reach = new Uint8Array(n).fill(255);
    let now = [];
    for (let j = 0; j < ny; j++) {
      now.length = 0;
      for (let q = j * Y; q < (j + 1) * Y; q++) {
        if (m[q] <= 0) continue;
        const d = j ? (m[q - Y] > 0 ? reach[q - Y] : 255) : 0;
        reach[q] = d;
        if (d < 255) now.push(q);
      }
      // from those that stand outwards, the best carried first
      for (let d = 0; d < far; d++)
        for (let c = 0; c < now.length; c++) {
          const q = now[c];
          if (reach[q] !== d) continue;
          const i = q % nx,
            k = ((q / nx) | 0) % nz;
          if (!inside(i, k)) continue;
          for (const e of side)
            if (m[q + e] > 0 && reach[q + e] > d + 1) {
              if (reach[q + e] === 255) now.push(q + e);
              reach[q + e] = d + 1;
            }
        }
    }
    for (let q = 0; q < n; q++)
      if (m[q] > 0 && reach[q] > far) {
        fallen += m[q];
        m[q] = 0;
      }
  };
  for (let t = 0; t < steps; t++) {
    // weight goes down through what is solid, and round a hole to its sides
    if (t % 4 === 0) {
      load.fill(0);
      for (let j = ny - 1; j >= 0; j--) {
        for (let q = j * Y; q < (j + 1) * Y; q++) load[q] = m[q] > 0 ? load[q] + m[q] : 0;
        if (!j) break;
        for (let turn = 0; turn < 3; turn++)
          for (let k = 1; k < nz - 1; k++)
            for (let i = 1; i < nx - 1; i++) {
              const q = j * Y + k * Z + i;
              if (load[q] <= 0 || m[q - Y] > 0) continue;
              let c = 0;
              for (const e of side) if (m[q + e] > 0) c++;
              if (!c) continue;
              const part = (load[q] * 0.8) / c;
              for (const e of side) if (m[q + e] > 0) load[q + e] += part;
              load[q] *= 0.2;
            }
        for (let k = 1; k < nz - 1; k++)
          for (let i = 1; i < nx - 1; i++) {
            const q = j * Y + k * Z + i,
              p = q - Y;
            if (load[q] <= 0) continue;
            let c = m[p] > 0 ? 3 : 0;
            for (const e of side) if (m[p + e] > 0) c++;
            if (!c) continue;
            const part = load[q] / c;
            if (m[p] > 0) load[p] += part * 3;
            for (const e of side) if (m[p + e] > 0) load[p + e] += part;
          }
      }
    }
    const was = m.slice();
    for (let j = 1; j < ny; j++)
      for (let k = 1; k < nz - 1; k++)
        for (let i = 1; i < nx - 1; i++) {
          const q = j * Y + k * Z + i;
          if (m[q] <= 0 || !weak[q] || !inside(i, k)) continue;
          let air = j < ny - 1 ? 1 - was[q + Y] : 1;
          for (const e of side) air += 1 - was[q + e];
          air += (1 - was[q - Y]) * 0.6;
          if (air < 0.05) continue;
          m[q] = Math.max(0, m[q] - (weak[q] * Math.min(air, 2.5) * 0.16) / (1 + (load[q] * s * hold) / 3));
        }
    if (t % 6 === 5) {
      stand();
      let left = 0;
      for (let q = 0; q < n; q++) if (weak[q]) left += m[q];
      if (left < first * keep) break;
    }
  }
  stand();
  // cells to the surface, below 0 inside, three deep; then rounded off, so that no step of the grid is left to see
  const o = new Float32Array(n),
    all = [X, -X, Y, -Y, Z, -Z];
  for (let q = 0; q < n; q++) o[q] = m[q] > 0 ? -3 : 3;
  const every = (h) => {
    for (let j = 1; j < ny - 1; j++)
      for (let k = 1; k < nz - 1; k++) for (let i = 1; i < nx - 1; i++) h(j * Y + k * Z + i);
  };
  every((q) => {
    if (m[q] > 0) {
      for (const e of all) if (m[q + e] <= 0) o[q] = Math.max(o[q], 0.35 - m[q]);
    } else for (const e of all) if (m[q + e] > 0) o[q] = Math.min(o[q], 1.35 - m[q + e]);
  });
  for (let t = 0; t < 2; t++)
    every((q) => {
      if (m[q] > 0) for (const e of all) o[q] = Math.max(o[q], o[q + e] - 1);
      else for (const e of all) o[q] = Math.min(o[q], o[q + e] + 1);
    });
  {
    const w = o.slice();
    every((q) => (o[q] = w[q] * 0.4 + (w[q + X] + w[q - X] + w[q + Y] + w[q - Y] + w[q + Z] + w[q - Z]) * 0.1));
  }
  // metres to the surface, below 0 inside
  const f = (x, y, z) => {
    const a = clamp((x - x0) / s, 0, nx - 1.001),
      b = clamp((y - y0) / s, 0, ny - 1.001),
      c = clamp((z - z0) / s, 0, nz - 1.001),
      i = a | 0,
      j = b | 0,
      k = c | 0,
      u = a - i,
      v = b - j,
      w = c - k,
      q = j * Y + k * Z + i,
      L = (p) => lerp(lerp(o[p], o[p + X], u), lerp(o[p + Z], o[p + Z + X], u), w);
    return lerp(L(q), L(q + Y), v) * s;
  };
  return { f, m, nx, ny, nz, fallen: fallen * s * s * s };
}
export { beds, firm };
