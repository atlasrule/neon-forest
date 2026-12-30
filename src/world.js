// Terrain, tileable noise atlas, placement and the baked neon bounce-light map.
import { byKind } from './trees.js';
import { hidden, pieces, blocks, inView, boxInView } from './herd.js';
import { lean, once, relief } from './lean.js';
import * as THREE from '../vendor/three.module.js';
import { U, mat, pal } from './glsl.js';
import { carve } from './land.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const MAP = 480,
  HALF = MAP / 2,
  WALK = 202; // metres: the world's maps are MAP wide, and you can go WALK from the first clearing, on foot or swimming
// things found by place: which of them stand within r of a point
export class Grid {
  constructor(c = 4) {
    this.c = c;
    this.m = new Map();
  }
  add(x, z, o) {
    const k = Math.floor(x / this.c) * 4096 + Math.floor(z / this.c),
      l = this.m.get(k);
    l ? l.push(o) : this.m.set(k, [o]);
    return o;
  }
  some(x, z, r, f) {
    const c = this.c,
      i1 = Math.floor((x + r) / c),
      j1 = Math.floor((z + r) / c);
    for (let i = Math.floor((x - r) / c); i <= i1; i++)
      for (let j = Math.floor((z - r) / c); j <= j1; j++) {
        const l = this.m.get(i * 4096 + j);
        if (l) for (const o of l) if (f(o)) return true;
      }
    return false;
  }
  near(x, z, r) {
    const L = [];
    this.some(x, z, r, (o) => {
      L.push(o);
    });
    return L;
  }
}
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---------- gradient noise (optionally tileable) ----------
const P = new Uint8Array(512);
{
  const r = rng(77);
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) {
    const j = (r() * (i + 1)) | 0;
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
}
const GC = new Float64Array(256).map((_, h) => Math.cos(h * 0.02454369)),
  GS = new Float64Array(256).map((_, h) => Math.sin(h * 0.02454369)),
  gr = (h, x, y) => GC[h] * x + GS[h] * y;
export function noise2(x, y, per = 256) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    xf = x - xi,
    yf = y - yi;
  let x0, x1, y0, y1;
  if (per === 256) {
    x0 = xi & 255;
    x1 = (xi + 1) & 255;
    y0 = yi & 255;
    y1 = (yi + 1) & 255;
  } else {
    x0 = ((xi % per) + per) % per;
    x1 = (x0 + 1) % per;
    y0 = ((yi % per) + per) % per;
    y1 = (y0 + 1) % per;
  }
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10),
    v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const a = gr(P[P[x0 & 255] + (y0 & 255)], xf, yf),
    b = gr(P[P[x1 & 255] + (y0 & 255)], xf - 1, yf);
  const c = gr(P[P[x0 & 255] + (y1 & 255)], xf, yf - 1),
    d = gr(P[P[x1 & 255] + (y1 & 255)], xf - 1, yf - 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v) * 1.41;
}

let soft = null; // the red of the noise, as the shaders read it one size down
export const noiseAt = (u, v) => {
  const N = 256,
    x = (u - Math.floor(u)) * N - 0.5,
    y = (v - Math.floor(v)) * N - 0.5,
    i = Math.floor(x),
    j = Math.floor(y),
    a = x - i,
    b = y - j,
    at = (p, q) => soft[((q + N) % N) * N + ((p + N) % N)];
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
};
// R soft fbm · G cellular distance · B fine grain · A ridged veins — all tile seamlessly
export function bakeNoise() {
  const N = 512,
    d = new Uint8Array(N * N * 4),
    r = rng(5);
  const cells = (n) => {
    const p = new Float32Array(n * n * 2);
    for (let i = 0; i < p.length; i++) p[i] = r();
    return p;
  };
  const n1 = 14,
    n2 = 34,
    c1 = cells(n1),
    c2 = cells(n2);
  const wor = (x, y, n, c) => {
    const X = x * n,
      Y = y * n,
      xi = Math.floor(X),
      yi = Math.floor(Y);
    let f1 = 9,
      f2 = 9;
    for (let j = -1; j < 2; j++)
      for (let i = -1; i < 2; i++) {
        const cx = (xi + i + n) % n,
          cy = (yi + j + n) % n,
          k = (cy * n + cx) * 2;
        const dx = xi + i + c[k] - X,
          dy = yi + j + c[k + 1] - Y,
          q = dx * dx + dy * dy;
        if (q < f1) {
          f2 = f1;
          f1 = q;
        } else if (q < f2) f2 = q;
      }
    return Math.sqrt(f2) - Math.sqrt(f1);
  };
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x / N,
        v = y / N,
        k = (y * N + x) * 4;
      let f = 0,
        a = 0.5,
        s = 4;
      for (let o = 0; o < 6; o++) {
        f += a * noise2(u * s + o * 7, v * s + o * 3, s);
        a *= 0.5;
        s *= 2;
      }
      const wx = noise2(u * 6 + 3, v * 6, 6) * 0.035,
        wy = noise2(u * 6, v * 6 + 2, 6) * 0.035;
      let q = 0;
      a = 0.55;
      s = 5;
      for (let o = 0; o < 4; o++) {
        const n = 1 - Math.abs(noise2((u + wx) * s + o * 5, (v + wy) * s + o * 9, s)) * 2.2;
        q += a * n * n * (n > 0 ? 1 : 0);
        a *= 0.5;
        s *= 2;
      }
      d[k] = clamp(f * 0.85 + 0.5, 0, 1) * 255;
      d[k + 1] = clamp(wor(u, v, n1, c1) * 0.75 + wor(u, v, n2, c2) * 0.35, 0, 1) * 255;
      d[k + 2] = clamp(noise2(u * 96, v * 96, 96) * 0.4 + r() * 0.35 + 0.32, 0, 1) * 255;
      d[k + 3] = clamp(q, 0, 1) * 255;
    }
  soft = new Float32Array((N * N) / 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) soft[((y >> 1) * N) / 2 + (x >> 1)] += d[(y * N + x) * 4] / 1020;
  const t = new THREE.DataTexture(d, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  U.uNoise.value = t;
}

// ---------- land & sea ----------
export const BETA = 0.085; // beach slope under water; the wave physics uses it too
export const shoreZ = (x) => -13 + 2.5 * Math.sin(x * 0.045 + 0.6) + 1.2 * Math.sin(x * 0.11 + 2);
export const seaward = (x, z) => shoreZ(x) - z;
export const CIRCLE = { x: 7, z: 25, r: 6.2 }; // where it really lies, the land decides
// past the surf the bed rises and sinks in long swells; towards the end of the map it levels out at the depth the water expects there
function dunes(x, z, s) {
  const k = sstep(30, 62, s) * (1 - sstep(212, 236, Math.max(Math.abs(x), Math.abs(z))));
  return k && k * clamp(noise2(x * 0.021 + 70, z * 0.021) * 2.6 + noise2(x * 0.075, z * 0.075 + 20) * 0.7, -2.4, 2.6);
}
function raw(x, z) {
  const s = seaward(x, z);
  if (s > 0) {
    const d = BETA * s;
    return dunes(x, z, s) - (d < 3 ? d : 3 + 3 * (1 - Math.exp(-(d - 3) / 3)));
  }
  const u = -s;
  const beach = 0.078 * u,
    inland = sstep(6, 16, u);
  let hills =
    0.85 +
    noise2(x * 0.06 + 9, z * 0.06) * 1.5 +
    noise2(x * 0.17, z * 0.17 + 4) * 0.42 +
    noise2(x * 0.5, z * 0.5) * 0.09;
  const flat = 1 - sstep(3, 9, Math.hypot(x, z));
  hills = lerp(hills, 0.9, flat * 0.85);
  const rim = sstep(WALK, WALK + 36, Math.hypot(x, z)) * (5 + 4 * noise2(x * 0.05, z * 0.05 + 40));
  return lerp(beach + noise2(x * 0.3, z * 0.3) * 0.05 * sstep(1, 5, u), hills + rim, inland);
}
export const LAND = carve({ rng, noise2, raw, shoreZ, clamp, lerp, sstep }, 2026);
CIRCLE.x = LAND.circle.x;
CIRCLE.z = LAND.circle.z;
export const height = (x, z) => raw(x, z) + (seaward(x, z) > 1.5 ? 0 : LAND.D(x, z)),
  rimAt = (x, z) => raw(x, z) + LAND.top(x, z), // the land as if no canyon had been cut
  onPath = (x, z) => Math.min(LAND.onPath(x, z), LAND.stone(x, z)), // and bare rock counts as a path: nothing grows on either
  bank = LAND.bank; // bank: metres from the stream's edge, below 0 in the water

export function bakeHeight() {
  const N = 2048,
    d = new Uint16Array(N * N * 4),
    H = THREE.DataUtils.toHalfFloat,
    one = H(1),
    out = H(-40),
    nil = H(0);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = ((i + 0.5) / N - 0.5) * MAP,
        z = ((j + 0.5) / N - 0.5) * MAP,
        k = (j * N + i) * 4,
        u = -seaward(x, z);
      if (u < -1.5) {
        d[k] = H(raw(x, z));
        d[k + 1] = nil;
        d[k + 2] = u < -40 ? out : H(u);
        d[k + 3] = one;
        continue;
      }
      if (Math.hypot(x, z - 4) > WALK + 30) {
        d[k] = H(height(x, z));
        d[k + 1] = nil;
        d[k + 2] = H(Math.min(u, 40));
        d[k + 3] = one;
        continue;
      }
      const h = height(x, z);
      const grass =
        sstep(8, 13, u) *
        sstep(0.5, 1.5, onPath(x, z)) *
        sstep(CIRCLE.r - 2, CIRCLE.r + 0.5, Math.hypot(x - CIRCLE.x, z - CIRCLE.z)) *
        sstep(-0.08, 0.16, noise2(x * 0.12 + 30, z * 0.12) + noise2(x * 0.55, z * 0.55 + 9) * 0.22) *
        sstep(0.05, 0.7, bank(x, z));
      // below 0: how stony it is, near rock. What has crumbled off lies there, and thins out into the wood
      const st = 1 - sstep(0.3, 3.4, LAND.stone(x, z) + noise2(x * 0.7, z * 0.7) * 1.6);
      d[k] = H(h);
      d[k + 1] = H(st > 0.03 ? grass * (1 - st) - st : grass);
      d[k + 2] = H(clamp(u, -40, 40));
      d[k + 3] = H(1);
    }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  U.uHgt.value = t;
}
// once the trees stand: grass thins out in their shade, and the last channel tells the ground how damp it is
export function settle(eco) {
  // damp and moss go together

  const N = 2048,
    t = U.uHgt.value,
    d = t.image.data,
    H = THREE.DataUtils.toHalfFloat,
    F = THREE.DataUtils.fromHalfFloat,
    dry = H(0.3);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = ((i + 0.5) / N - 0.5) * MAP,
        z = ((j + 0.5) / N - 0.5) * MAP,
        k = (j * N + i) * 4;
      if (-seaward(x, z) < 6 || Math.hypot(x, z - 4) > WALK + 30) {
        d[k + 3] = dry;
        continue;
      }
      const L = eco.light(x, z),
        w = eco.wet(x, z),
        v = eco.green(x, z), // between the bands and tufts that the rain has drawn the ground is bare
        s = F(d[k + 1]);
      d[k + 1] = H(
        (s > 0 ? s * lerp(0.05, 1.12, v) : s) *
          clamp(Math.sqrt(sstep(0.08, 0.58, L)) * (1.15 - 0.35 * Math.abs(w - 0.5)), 0, 1),
      );
      d[k + 3] = H(
        Math.max(w * 0.62 + 0.42 * eco.moss(x, z) * lerp(0.35, 1, v), 0.95 * (1 - sstep(-0.2, 0.5, bank(x, z)))),
      );
    }
  t.needsUpdate = true;
  once(t);
}

// ---------- skylight and bounced light, worked out once at load ----------
// For points on four levels, rays go up through every crown nearby: r,g,b,a = how much sky is left at .1, 2.2, 5 and 10 m.
export function bakeSky(trees, eco, KIND, giants) {
  const N = 384,
    C = MAP / N,
    D = new Float32Array(N * N * 4),
    lv = [0.1, 2.2, 5, 10],
    cell = 8,
    bins = new Map(),
    key = (i, j) => i * 64 + j;
  const crowns = trees.map((t) => ({
    x: t.mat.elements[12] + ((t.mat.elements[4] * t.h) / t.scale) * 0.66,
    z: t.mat.elements[14] + ((t.mat.elements[6] * t.h) / t.scale) * 0.66,
    y: t.pos.y + t.h * [0.68, 0.66, 0.82, 0.6, 0.55][t.sp],
    r: KIND[t.sp].cr * t.scale * 1.05,
    v: t.h * [0.3, 0.28, 0.16, 0.4, 0.45][t.sp],
    k: [0.95, 0.62, 0.85, 0.7, 0.85][t.sp],
    g: t.pos.y,
  }));
  for (const c of crowns) {
    const a = c.r + 9;
    for (let j = Math.floor((c.z - a + HALF) / cell); j <= (c.z + a + HALF) / cell; j++)
      for (let i = Math.floor((c.x - a + HALF) / cell); i <= (c.x + a + HALF) / cell; i++) {
        const k = key(i, j);
        bins.has(k) || bins.set(k, []);
        bins.get(k).push(c);
      }
  }
  const dirs = [];
  for (let i = 0; i < 18; i++) {
    const s = Math.sqrt((i + 0.5) / 18) * 0.93,
      a = i * 2.39996;
    dirs.push([Math.cos(a) * s, Math.sqrt(1 - s * s), Math.sin(a) * s]);
  } // cosine weighted
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = (i + 0.5) * C - HALF,
        z = (j + 0.5) * C - HALF,
        k = (j * N + i) * 4,
        L = bins.get(key(((x + HALF) / cell) | 0, ((z + HALF) / cell) | 0));
      if (!L) {
        D[k] = D[k + 1] = D[k + 2] = D[k + 3] = 1;
        continue;
      }
      const g = height(x, z);
      for (let l = 0; l < 4; l++) {
        let sum = 0;
        for (const d of dirs) {
          let T = 1;
          for (const c of L) {
            const ox = (x - c.x) / c.r,
              oy = (g + lv[l] - c.y) / c.v,
              oz = (z - c.z) / c.r,
              dx = d[0] / c.r,
              dy = d[1] / c.v,
              dz = d[2] / c.r,
              A = dx * dx + dy * dy + dz * dz,
              B = ox * dx + oy * dy + oz * dz,
              q = B * B - A * (ox * ox + oy * oy + oz * oz - 1);
            if (q <= 0) continue;
            const s = Math.sqrt(q),
              t1 = (-B + s) / A;
            if (t1 <= 0) continue;
            const len = Math.min((t1 - Math.max((-B - s) / A, 0)) / c.r, 1.6);
            T *= 1 - c.k * Math.min(len * 1.1, 1) * 0.82;
            if (T < 0.02) break;
          }
          sum += T;
        }
        D[k + l] = sum / dirs.length;
      }
    }
  // finer on the ground: the dark that gathers where trunks, stones and stems meet the earth
  const M = 1536,
    P = MAP / M,
    o = new Uint16Array(M * M * 4),
    H = THREE.DataUtils.toHalfFloat,
    G = new Float32Array(M * M).fill(1);
  for (const c of giants) {
    const R = c[2] * 3.2 + 0.35,
      e = Math.ceil(R / P),
      a = Math.floor((c[0] + HALF) / P),
      b = Math.floor((c[1] + HALF) / P);
    for (let j = Math.max(0, b - e); j <= Math.min(M - 1, b + e); j++)
      for (let i = Math.max(0, a - e); i <= Math.min(M - 1, a + e); i++) {
        const d = Math.hypot((i + 0.5) * P - HALF - c[0], (j + 0.5) * P - HALF - c[1]);
        G[j * M + i] *= 1 - c[3] * (1 - sstep(c[2] * 0.7, R, d));
      }
  }
  const at = (u, v, l) => {
    u = clamp(u, 0, N - 1.001);
    v = clamp(v, 0, N - 1.001);
    const i = u | 0,
      j = v | 0,
      f = u - i,
      g = v - j,
      k = (j * N + i) * 4 + l;
    return lerp(lerp(D[k], D[k + 4], f), lerp(D[k + N * 4], D[k + N * 4 + 4], f), g);
  };
  let mean = 0,
    n = 0;
  for (let j = 0; j < M; j++)
    for (let i = 0; i < M; i++) {
      const u = ((i + 0.5) / M) * N - 0.5,
        v = ((j + 0.5) / M) * N - 0.5,
        k = (j * M + i) * 4;
      for (let l = 0; l < 4; l++) o[k + l] = H(at(u, v, l) * (l ? 1 : G[j * M + i]));
      if (
        !(i & 7 || j & 7) &&
        Math.hypot(i * P - HALF, j * P - HALF - 6) < 60 &&
        seaward(i * P - HALF, j * P - HALF) < -14
      ) {
        mean += at(u, v, 1);
        n++;
      }
    }
  const t = new THREE.DataTexture(o, M, M, THREE.RGBAFormat, THREE.HalfFloatType);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  U.uOpen.value = t;
  return mean / n;
}

// ---------- neon bounce light: every emitter is splatted once into a top-down map ----------
const GN = lean ? 1024 : 2048;
let glow = new Float32Array(GN * GN * 3);
export function splat(x, z, radius, hue, power) {
  const c = pal(hue),
    R = (radius * GN) / MAP,
    cx = (x / MAP + 0.5) * GN,
    cz = (z / MAP + 0.5) * GN,
    e = Math.ceil(R * 3);
  for (let j = Math.max(0, (cz - e) | 0); j < Math.min(GN, cz + e); j++)
    for (let i = Math.max(0, (cx - e) | 0); i < Math.min(GN, cx + e); i++) {
      const q = ((i + 0.5 - cx) ** 2 + (j + 0.5 - cz) ** 2) / (R * R);
      if (q > 9) continue;
      const w = power * (1 / (1 + q * 3)) * (1 - q / 9) ** 2,
        k = (j * GN + i) * 3;
      glow[k] += c.x * w;
      glow[k + 1] += c.y * w;
      glow[k + 2] += c.z * w;
    }
}
export const glowMap = () => [glow, GN];
function closer(e, M) {
  const N = M * 4,
    q = GN / N,
    b = new Float32Array(N * N),
    o = new Uint16Array(N * N * 4),
    H = THREE.DataUtils.toHalfFloat,
    F = THREE.DataUtils.fromHalfFloat,
    K = [];
  for (let y = -2; y < 3; y++)
    for (let x = -2; x < 3; x++) if (x || y) K.push([y * N + x, x / Math.hypot(x, y), y / Math.hypot(x, y)]);
  for (let j = 0; j < GN; j++)
    for (let i = 0; i < GN; i++) {
      const k = (j * GN + i) * 3;
      b[((j / q) | 0) * N + ((i / q) | 0)] += (glow[k] + glow[k + 1] + glow[k + 2]) / q / q;
    }
  const far = (i, j, c) => F(e[(clamp(j, 0, M - 1) * M + clamp(i, 0, M - 1)) * 4 + c]);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      let x = 0,
        z = 0,
        m = 1e-3;
      if (i > 1 && j > 1 && i < N - 2 && j < N - 2)
        for (const [d, a, c] of K) {
          const v = b[k + d];
          x += v * a;
          z += v * c;
          m += v;
        }
      x *= 2.6 / m;
      z *= 2.6 / m;
      const l = Math.hypot(x, z),
        u = 1 / Math.max(l, 1),
        w = 1 - Math.min(l * 2, 1),
        s = (i + 0.5) / 4 - 0.5,
        t = (j + 0.5) / 4 - 0.5,
        i0 = Math.floor(s),
        j0 = Math.floor(t);
      const [fx, fz] = [0, 1].map((c) =>
        lerp(
          lerp(far(i0, j0, c), far(i0 + 1, j0, c), s - i0),
          lerp(far(i0, j0 + 1, c), far(i0 + 1, j0 + 1, c), s - i0),
          t - j0,
        ),
      );
      o[k * 4] = H(fx);
      o[k * 4 + 1] = H(fz);
      o[k * 4 + 2] = H(x * u + fx * w);
      o[k * 4 + 3] = H(z * u + fz * w);
    }
  return [o, N];
}
export function bakeGlow() {
  const d = new Uint16Array(GN * GN * 4),
    H = THREE.DataUtils.toHalfFloat;
  for (let i = 0; i < GN * GN; i++) {
    for (let c = 0; c < 3; c++) d[i * 4 + c] = H(glow[i * 3 + c]);
    d[i * 4 + 3] = H(1);
  }
  const t = new THREE.DataTexture(d, GN, GN, THREE.RGBAFormat, THREE.HalfFloatType);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  U.uGlow.value = once(t);
  // direction of the light: the gradient of a blurred copy
  const M = 256,
    q = GN / M,
    b = new Float32Array(M * M),
    e = new Uint16Array(M * M * 4);
  for (let j = 0; j < M; j++)
    for (let i = 0; i < M; i++) {
      let s = 0;
      for (let y = 0; y < q; y++)
        for (let x = 0; x < q; x++) {
          const k = ((j * q + y) * GN + i * q + x) * 3;
          s += glow[k] + glow[k + 1] + glow[k + 2];
        }
      b[j * M + i] = s / q / q;
    }
  const at = (i, j) => b[clamp(j, 0, M - 1) * M + clamp(i, 0, M - 1)];
  for (let j = 0; j < M; j++)
    for (let i = 0; i < M; i++) {
      let gx = 0,
        gz = 0,
        m = 1e-3;
      for (let y = -2; y < 3; y++)
        for (let x = -2; x < 3; x++) {
          const v = at(i + x, j + y),
            l = Math.hypot(x, y) || 1;
          gx += (v * x) / l;
          gz += (v * y) / l;
          m += v;
        }
      const k = (j * M + i) * 4;
      e[k] = H((gx / m) * 2.6);
      e[k + 1] = H((gz / m) * 2.6);
      e[k + 3] = H(1);
    }
  // 1.9 m to a dot says where the neon is from afar, but not on which side of a leaf beside it. For the ground the same is asked again of dots a quarter as wide; where that finds nothing the first answer stands. Trunks and caps keep the first: they stand in the middle of it
  const D = relief ? closer(e, M) : [e, M];
  const t2 = new THREE.DataTexture(D[0], D[1], D[1], THREE.RGBAFormat, THREE.HalfFloatType);
  t2.magFilter = t2.minFilter = THREE.LinearFilter;
  t2.needsUpdate = true;
  U.uGlowD.value = once(t2);
  glow = null; // nothing is splatted after this
}

// ---------- surf shared by water, wet sand, sound and floating things ----------
export const SURF = /* glsl */ `
const float GB=.5;
float shoreZ(float x){ return -13.+2.5*sin(x*.045+.6)+1.2*sin(x*.11+2.); }
float travel(float s){ s=max(s,.01); return s<40. ? 2.*sqrt(s/GB) : 17.889+(s-40.)/4.472; }
float bend(float x){ return 1.1*sin(x*.031+1.)+.55*sin(x*.083+4.)+.2*sin(x*.21); }
// No two waves come alike: the time between them wanders from about 5 to 12 s, they arrive in sets, and each crest is high in some places and low in others
float beat(float u){ return u/7.2+.21*sin(u*.137)+.23*sin(u*.0613+1.)+.06*sin(u*.331+2.); }
float drift(float x,float t){ return bend(x)+.8*sin(x*.052+t*.017)+.45*sin(x*.127-t*.023+1.); }
float waveAmp(float i,float x){ float st=.82+.24*sin(i*.83+1.7*sin(i*.31)), a=h11(i*1.7+3.), b=h11(i*2.3+7.); return (.56+.62*a)*st*(.76+.22*sin(x*(.05+.05*b)+i*2.1)+.16*sin(x*.17+i*4.7)); }
// x: height  y: foam  z: phase after crest
vec3 surf(float x,float s,float t){
  float ph=beat(t+travel(s)+drift(x,t)), i=floor(ph), f=ph-i;
  float D=max(.085*s,.0);
  float sh=1.-smoothstep(.4,3.2,D);
  float a=waveAmp(i,x);
  float A0=.50*a*pow(max(D,.12)/3.,-.25);
  float A=min(A0,.52*D+.015);
  float wf=mix(.42,.10,sh), wb=mix(.5,.36,sh);
  float r=f<.5 ? smoothstep(.5-wf,.5,f) : 1.-smoothstep(.5,.5+wb,f);
  r=mix(r,r*r,.35+.3*sh);
  float brk=smoothstep(.75,1.15,A0/(.52*D+.05))*smoothstep(.0,.35,D);
  float fo=brk*a*(f<.5 ? smoothstep(.5-wf*.38,.5,f) : exp(-(f-.5)*6.5));
  return vec3(A*(r-.28), fo, f-.5);
}
// Sea sparkle, after photographs of Vaadhoo: countless soft blue points on the bed, gathered in the lines where old waves stopped,
// a few bright among many faint. Each point is a small blur, never smaller than a pixel; where they are too far to tell apart, only their mean light is left.
vec3 sparkle(vec2 x,vec2 vd,float vy,float L,float blur,float stir){
  vec4 n=textureLod(uNoise,x*.043+.2,3.), m=textureLod(uNoise,x*vec2(.17,.23)+n.rg*.3,2.); float s=shoreZ(x.x)-x.y;
  float ln=abs(fract(s*.46+n.r*2.6+m.r*.7)*2.-1.), li=smoothstep(.70,1.,ln), pa=smoothstep(.36,.62,n.g*.35+m.r*.75), den=clamp(.022+.07*pa+li*(.14+.52*pa),0.,.75);
  float px=L*.00085, sb=max(.0024,px)+blur, sa=max(.0024,px/max(vy,.10))+blur; vec3 c=vec3(0.); vec2 pd=vec2(-vd.y,vd.x);
  for(int i=0;i<2;i++){ float cs=i==0?.034:.094; vec2 q=x/cs+float(i)*17.3, id=floor(q), h=h22(id+float(i)*7.), g=h22(id+31.); vec2 d=(fract(q)-.5-(g.yx-.5)*.76)*cs; float r0=i==0?.0021:.0036, b=.12+g.x*g.x*g.x*g.x*(i==0?1.5:3.2);
    vec2 e=vec2(dot(d,vd)/sa,dot(d,pd)/sb); float pt=exp(-.5*dot(e,e))*min(r0*r0/(sa*sb)*2.6,1.), slow=.35+.65*pow(.5+.5*sin(uTime*(.25+.5*g.y)+h.x*90.),2.);
    float one=step(h.y,den)*b*slow*pt, mean=den*(i==0?.42:.76)*6.2832*r0*r0*2.6/(cs*cs)*.55; c+=mix(vec3(.04,.24,1.),vec3(.16,.58,1.),g.x*g.x)*mix(one,mean,smoothstep(.20,.42,sa/cs))*(i==0?1.:1.25); }
  return (c*3.4+vec3(.006,.045,.190)*li*pa*.15)*(1.+stir*3.); }
// thin sheet of water running up the sand and draining back
vec2 swash(float x,float t){
  float ph=beat(t+drift(x,t))-.5, i=floor(ph), g=ph-i;
  float up=smoothstep(0.,.26,g)*(1.-smoothstep(.26,1.,g)); 
  return vec2(.27*waveAmp(i,x)*(up*1.15)-.03, g);
}
`;
const fr = (x) => x - Math.floor(x);
export const h11 = (p) => {
  p = fr(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fr(p);
};
const bend = (x) => 1.1 * Math.sin(x * 0.031 + 1) + 0.55 * Math.sin(x * 0.083 + 4) + 0.2 * Math.sin(x * 0.21);
const beat = (u) =>
    u / 7.2 + 0.21 * Math.sin(u * 0.137) + 0.23 * Math.sin(u * 0.0613 + 1) + 0.06 * Math.sin(u * 0.331 + 2),
  drift = (x, t) => bend(x) + 0.8 * Math.sin(x * 0.052 + t * 0.017) + 0.45 * Math.sin(x * 0.127 - t * 0.023 + 1);
const wamp = (i, x) =>
  (0.56 + 0.62 * h11(i * 1.7 + 3)) *
  (0.82 + 0.24 * Math.sin(i * 0.83 + 1.7 * Math.sin(i * 0.31))) *
  (0.76 + 0.22 * Math.sin(x * (0.05 + 0.05 * h11(i * 2.3 + 7)) + i * 2.1) + 0.16 * Math.sin(x * 0.17 + i * 4.7));
const travel = (s) => (s < 40 ? 2 * Math.sqrt(Math.max(s, 0.01) / 0.5) : 17.889 + (s - 40) / 4.472);
export function surfJS(x, s, t) {
  const ph = beat(t + travel(s) + drift(x, t)),
    i = Math.floor(ph),
    f = ph - i,
    D = Math.max(BETA * s, 0),
    sh = 1 - sstep(0.4, 3.2, D),
    a = wamp(i, x);
  const A0 = 0.5 * a * Math.pow(Math.max(D, 0.12) / 3, -0.25),
    A = Math.min(A0, 0.52 * D + 0.015),
    wf = lerp(0.42, 0.1, sh),
    wb = lerp(0.5, 0.36, sh);
  let r = f < 0.5 ? sstep(0.5 - wf, 0.5, f) : 1 - sstep(0.5, 0.5 + wb, f);
  r = lerp(r, r * r, 0.35 + 0.3 * sh);
  const brk = sstep(0.75, 1.15, A0 / (0.52 * D + 0.05)) * sstep(0, 0.35, D);
  return { y: A * (r - 0.28), foam: brk * a * (f < 0.5 ? sstep(0.5 - wf * 0.38, 0.5, f) : Math.exp(-(f - 0.5) * 6.5)) };
}
export function swashJS(x, t) {
  const ph = beat(t + drift(x, t)) - 0.5,
    i = Math.floor(ph),
    g = ph - i;
  return { y: 0.27 * wamp(i, x) * sstep(0, 0.26, g) * (1 - sstep(0.26, 1, g)) * 1.15 - 0.03, g, i };
}

// ---------- mycelium: real threads from mushroom to tree, forking on the way ----------
// R thread · G distance along it (signals travel by this). The whole net is kept as lines; 160 m of it around you are drawn into one
// map that wraps round. As you walk, the squares that come into reach replace those left behind, far off where nobody can see it.
export function bakeMycelium(mush, trees, extra) {
  const r = rng(303),
    S = [],
    CELL = 10,
    NC = 16,
    N = 3072,
    PXM = N / 160,
    cells = new Map(),
    TG = new Grid(8);
  for (const t of trees) if (!t.always) TG.add(t.pos.x, t.pos.z, t);
  const key = (i, j) => (i + 512) * 1024 + j + 512,
    put = (ax, az, bx, bz, v, g, w) => {
      const id = S.length / 8,
        e = (w * 0.5) / PXM + 0.17;
      S.push(ax, az, bx, bz, v / 255, g / 255, w, 0);
      for (let i = Math.floor((Math.min(ax, bx) - e) / CELL); i <= Math.floor((Math.max(ax, bx) + e) / CELL); i++)
        for (let j = Math.floor((Math.min(az, bz) - e) / CELL); j <= Math.floor((Math.max(az, bz) + e) / CELL); j++) {
          const k = key(i, j),
            l = cells.get(k);
          l ? l.push(id) : cells.set(k, [id]);
        }
    };
  const thread = (ax, az, bx, bz, w, br, s0) => {
    const L = Math.hypot(bx - ax, bz - az),
      n = Math.max(4, Math.ceil(L / 0.16)),
      o = r() * 90;
    let px = ax,
      pz = az,
      s = s0;
    for (let i = 1; i <= n; i++) {
      const t = i / n,
        e = Math.sin(t * Math.PI) * Math.min(1.3, L * 0.22),
        qx = lerp(ax, bx, t) + e * noise2(o + t * L * 0.5, 3) * 1.7 + noise2(o + t * L * 2.3, 9) * 0.1,
        qz = lerp(az, bz, t) + e * noise2(o, t * L * 0.5) * 1.7 + noise2(o + 5, t * L * 2.3) * 0.1;
      s += Math.hypot(qx - px, qz - pz);
      const v = 255 * w * (0.7 + 0.3 * r());
      put(px, pz, qx, qz, v, ((s * 0.35) % 1) * v, 0.7 + w * 1.5 * (1 - 0.35 * t));
      if (br > 0 && r() < 0.13) {
        const a = Math.atan2(qz - pz, qx - px) + (r() < 0.5 ? -1 : 1) * (0.45 + r() * 0.8),
          l = (0.4 + r() * 1.3) * (br > 1 ? 1 : 0.55);
        thread(qx, qz, qx + Math.cos(a) * l, qz + Math.sin(a) * l, w * 0.62, br - 1, s);
      }
      px = qx;
      pz = qz;
    }
  };
  for (const m of mush) {
    const near = TG.near(m.pos.x, m.pos.z, 8)
      .map((t) => [Math.hypot(t.pos.x - m.pos.x, t.pos.z - m.pos.z), t])
      .sort((a, b) => a[0] - b[0])
      .slice(0, m.scale > 0.4 ? 2 : 1);
    for (const [d, t] of near)
      if (d < 8 && r() < (m.scale > 0.24 ? 0.85 : 0.3))
        thread(t.pos.x, t.pos.z, m.pos.x, m.pos.z, m.scale > 0.24 ? 0.95 : 0.6, 2, 0);
    for (let i = 0; i < 3; i++) {
      const a = r() * 6.28,
        l = 0.35 + m.scale * 1.6 * r();
      thread(m.pos.x, m.pos.z, m.pos.x + Math.cos(a) * l, m.pos.z + Math.sin(a) * l, 0.6, 1, 0);
    }
  }
  for (const [ax, az, bx, bz] of extra) thread(ax, az, bx, bz, 1, 2, 0);
  return new Net(new Float32Array(S), cells, { CELL, NC, N, PXM, key });
}
class Net {
  constructor(S, cells, k) {
    Object.assign(this, k);
    this.S = S;
    this.cells = cells;
    const N = this.N;
    this.has = new Array(this.NC * this.NC).fill(null);
    this.at = null;
    this.rt = new THREE.WebGLRenderTarget(N, N, {
      format: THREE.RGFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
      anisotropy: 8,
    });
    this.tex = this.rt.texture;
    const q = (this.g = new THREE.InstancedBufferGeometry());
    q.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
    q.setIndex([0, 1, 2, 2, 1, 3]);
    this.cap = 0;
    this.room(24000);
    this.todo = [];
    this.cam = new THREE.Camera();
    this.sc = new THREE.Scene();
    const mk = (vs, fs, o) => {
      const m = new THREE.ShaderMaterial({
        vertexShader: vs,
        fragmentShader: fs,
        depthTest: false,
        depthWrite: false,
        ...o,
      });
      return m;
    };
    // a slot is emptied, then every line that crosses it is laid down; where two meet the brighter one shows
    this.wipe = new THREE.InstancedBufferGeometry();
    this.wipe.setAttribute('position', q.attributes.position);
    this.wipe.setIndex(q.index);
    this.slots = new THREE.InstancedBufferAttribute(new Float32Array(this.NC * this.NC * 4), 4);
    this.wipe.setAttribute('iS', this.slots);
    const a = new THREE.Mesh(
      this.wipe,
      mk(
        `attribute vec4 iS; void main(){ gl_Position=vec4((iS.xy+position.xy*.5+.5)/${this.NC}.*2.-1.,0.,1.); }`,
        'void main(){ gl_FragColor=vec4(0.); }',
        { blending: THREE.NoBlending },
      ),
    );
    const b = new THREE.Mesh(
      q,
      mk(
        /* glsl */ `attribute vec4 iA,iB,iC; varying vec4 vL; varying vec4 vI; varying vec2 vX; varying vec4 vC;
      void main(){ vec2 d=iA.zw-iA.xy; float l=length(d); d=l>1e-5?d/l:vec2(1.,0.); vec2 n=vec2(-d.y,d.x); float e=(iB.z*.5+1.)/${this.PXM}; vec2 x=mix(iA.xy,iA.zw,position.x*.5+.5)+d*position.x*e+n*position.y*e; vX=x; vL=iA; vI=iB; vC=iC; vec2 uv=(iC.xy+(x-iC.zw)/${this.CELL}.)/${this.NC}.; gl_Position=vec4(uv*2.-1.,0.,1.); }`,
        /* glsl */ `varying vec4 vL,vI,vC; varying vec2 vX;
      void main(){ vec2 c=(vX-vC.zw)/${this.CELL}.; if(min(c.x,c.y)<0.||max(c.x,c.y)>=1.) discard; vec2 d=vL.zw-vL.xy, p=vX-vL.xy; float t=clamp(dot(p,d)/max(dot(d,d),1e-8),0.,1.), a=clamp(vI.z*.5+.5-length(p-d*t)*${this.PXM},0.,1.); gl_FragColor=vec4(vI.xy*a,0.,1.); }`,
        {
          transparent: true,
          blending: THREE.CustomBlending,
          blendEquation: THREE.MaxEquation,
          blendSrc: THREE.OneFactor,
          blendDst: THREE.OneFactor,
        },
      ),
    );
    a.renderOrder = 0;
    b.renderOrder = 1;
    a.frustumCulled = b.frustumCulled = false;
    this.sc.add(a, b);
  }
  room(n) {
    if (n <= this.cap) return;
    this.cap = Math.ceil(n * 1.3);
    this.buf = ['iA', 'iB', 'iC'].map((k) => {
      this.g.deleteAttribute(k);
      const a = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      this.g.setAttribute(k, a);
      return a;
    });
  }
  // a few squares at a time, nearest first, so that no single frame has to do it all. The coarser copies are made once, after the last
  follow(renderer, h) {
    const ci = Math.round(h.x / this.CELL),
      cj = Math.round(h.z / this.CELL),
      NC = this.NC,
      md = (v) => ((v % NC) + NC) % NC,
      C0 = this.CELL;
    if (!this.at || this.at[0] !== ci || this.at[1] !== cj) {
      this.at = [ci, cj];
      this.todo = [];
      for (let j = cj - NC / 2; j < cj + NC / 2; j++)
        for (let i = ci - NC / 2; i < ci + NC / 2; i++)
          if (this.has[md(j) * NC + md(i)] !== this.key(i, j))
            this.todo.push([i, j, Math.hypot((i + 0.5) * C0 - h.x, (j + 0.5) * C0 - h.z)]);
      this.todo.sort((a, b) => b[2] - a[2]);
    }
    const L = this.todo;
    if (!L.length) return;
    const t0 = performance.now(),
      S = this.S;
    let q = 0,
      e = 0;
    do {
      const [i, j, d] = L[L.length - 1],
        l = this.cells.get(this.key(i, j)) || [],
        mi = md(i),
        mj = md(j);
      if (q + l.length > this.cap) {
        if (q) break;
        this.g.dispose();
        this.room(l.length);
      }
      const [A, B, C] = this.buf.map((a) => a.array);
      this.slots.setXYZW(e++, mi, mj, 0, 0);
      for (const id of l) {
        const o = id * 8,
          k = q++ * 4;
        A[k] = S[o];
        A[k + 1] = S[o + 1];
        A[k + 2] = S[o + 2];
        A[k + 3] = S[o + 3];
        B[k] = S[o + 4];
        B[k + 1] = S[o + 5];
        B[k + 2] = S[o + 6];
        C[k] = mi;
        C[k + 1] = mj;
        C[k + 2] = i * C0;
        C[k + 3] = j * C0;
      }
      this.has[mj * NC + mi] = this.key(i, j);
      L.pop();
      if (d > 45 && performance.now() - t0 > 0.6) break;
    } while (L.length);
    for (const a of this.buf) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, q * 4);
      a.needsUpdate = true;
    }
    this.slots.needsUpdate = true;
    this.wipe.instanceCount = e;
    this.g.instanceCount = q;
    this.sc.children[1].visible = q > 0;
    this.tex.generateMipmaps = !L.length;
    const xr = renderer.xr.enabled,
      t = renderer.getRenderTarget(),
      ac = renderer.autoClear;
    renderer.xr.enabled = false;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.rt);
    renderer.render(this.sc, this.cam);
    renderer.setRenderTarget(t);
    renderer.xr.enabled = xr;
    renderer.autoClear = ac;
    this.drawn = (this.drawn || 0) + e;
    if (L.length && L[L.length - 1][2] < 45) this.follow(renderer, h);
  }
  // the brightest thread within a hand's width: how strong, and where along it
  touch(x, z) {
    let r = 0,
      g = 0;
    const l = this.cells.get(this.key(Math.floor(x / this.CELL), Math.floor(z / this.CELL))),
      S = this.S;
    if (l)
      for (const id of l) {
        const o = id * 8;
        if (S[o + 4] <= r || Math.abs(S[o] - x) > 0.4 || Math.abs(S[o + 1] - z) > 0.4) continue;
        const dx = S[o + 2] - S[o],
          dz = S[o + 3] - S[o + 1],
          t = clamp(((x - S[o]) * dx + (z - S[o + 1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        if (Math.hypot(S[o] + dx * t - x, S[o + 1] + dz * t - z) < 0.16) {
          r = S[o + 4];
          g = S[o + 5];
        }
      }
    return [r * 255, g * 255];
  }
}

// what travels through the net when a cap is touched: place, moment, hue · the glade that answers only to stillness: place, size, how awake
export const PULSE = { value: [0, 1, 2].map(() => new THREE.Vector4(0, 0, -99, 0)) },
  GLADE = { value: new THREE.Vector4(0, 0, 1, 0) };
// The litter as a shape: what the leaves look like and how high they lie come from the same two turned copies of the baked pile, by the same rule. Whoever draws the ground
// or stands on it asks here. Fine where you stand, only the broad heaps from 2.6 m on, flat from 3.6 m; and flat on sand, on paths, in puddles and, nearly, under a meadow
const PILE = 0.055; // metres from the lowest to the highest the map can say; what it does say is about 3 cm
export const LITTER = /* glsl */ `
  void copies(vec2 x,out vec2 p1,out vec2 p2){ vec2 fx=x; if(uTrip>.01){ vec4 fw=textureLod(uNoise,x*.13+uTime*.0030,4.5); fx+=(fw.rb-.5)*.85*uTrip+uFlow*vec2(.35,.2); } p1=fx*.92; p2=rot(1.13)*fx*.76+.37; }
  float which(float a,float b,float n){ return smoothstep(-.10,.10,(b-a)*.8+(n-.5)*1.4); }
  float heap(vec2 p1,vec2 p2,float n,float l){ float a=textureLod(uFloor,p1,l).b, b=textureLod(uFloor,p2,l).b; return mix(a,b,which(a,b,n))-.43; }
  float loose(vec2 x,vec4 H){ return ${PILE}*smoothstep(7.,12.,H.b)*(1.-.8*smoothstep(.12,.55,H.g))*textureLod(uBounce,wuv(x),0.).a; }
  float soggy(vec2 x,vec4 H){ float w=puddle(x,H,1.); if(w>0.){ const float e=.18; float dx=textureLod(uHgt,wuv(x-vec2(e,0.)),0.).r-textureLod(uHgt,wuv(x+vec2(e,0.)),0.).r, dz=textureLod(uHgt,wuv(x-vec2(0.,e)),0.).r-textureLod(uHgt,wuv(x+vec2(0.,e)),0.).r; w=puddle(x,H,2.*e/sqrt(dx*dx+4.*e*e+dz*dz)); } return w; }
  // metres above the land
  float lay(vec2 x,vec4 H){ vec2 d=abs(x-uHead.xz); float q=max(d.x,d.y), ed=1.-smoothstep(3.0,3.6,q); if(ed<=0.) return 0.;
    vec2 p1,p2; copies(x,p1,p2); return mix(heap(p1,p2,textureLod(uNoise,x*.21,0.).r,mix(3.7,6.,smoothstep(1.6,2.6,q)))*loose(x,H),-.012,soggy(x,H))*ed; }
`;
// What is finer than the mesh is found along the line of sight: 8 steps through the 12 mm around it, and no sharper than 6 mm: a leaf followed to its very rim tears. Only where a leaf is looked up moves, never the depth: what is left between the mesh and the leaf is millimetres
const DELVE = /* glsl */ `
  vec2 delve(vec3 p,vec3 v,vec3 n,float n1,float l){ vec4 H=textureLod(uHgt,wuv(p.xz),0.); float k=loose(p.xz,H)*(1.-puddle(p.xz,H,n.y)); if(k<.002) return vec2(0.);
    const float A=.006; vec2 p1,p2; copies(p.xz,p1,p2); float y=p.y-H.r, c=max(dot(v,n)/n.y,.40), s=-A/c, ds=2.*A/c/8., was=0.; mat2 r=rot(1.13);
    for(int i=0;i<=8;i++){ vec2 x=-v.xz*s; float f=heap(p1+x*.92,p2+r*x*.76,n1,l)*k-(y-s*c); if(f>=0.){ if(i>0) s-=ds*f/max(f-was,1e-5); break; } was=f; if(i<8) s+=ds; }
    return -v.xz*s; }
`;
// ---------- ground: a wide mesh for the land, and a fine one that follows you with every leaf and root in relief ----------
export function makeGround(myc, COSMOS) {
  const n = 288,
    pos = [],
    idx = [];
  const w = (i) => {
    const t = i - n / 2,
      a = Math.abs(t);
    return Math.sign(t) * (a <= 137 ? a * 1.5 : 205.5 + (a - 137) * 1.5 + Math.pow(a - 137, 2) * 0.36);
  }; // 1.5 m cells wherever you can walk
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const x = w(i),
        z = w(j) + 4;
      let y = height(x, z);
      // squares this wide would stick out of the canyon's wall: near it they stay down at its foot, the rock itself hides that
      const g = LAND.wall(x, z);
      if (g > 0 && g < 2.6)
        for (let a = 0; a < 6.28; a += 0.785) y = Math.min(y, height(x + Math.cos(a) * 1.9, z + Math.sin(a) * 1.9));
      pos.push(x, y, z);
    }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i,
        b = a + 1,
        c = a + n + 1,
        d = c + 1;
      if (Math.max(pos[a * 3 + 1], pos[d * 3 + 1]) < -2.6) continue;
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const FR =
    SURF +
    COSMOS +
    /* glsl */ `
    varying vec3 vP, vN;
    uniform sampler2D uMyc, uFloor, uFloorC, uSand, uSkin, uRock; uniform vec2 uCirc; uniform vec4 uPulse[3], uGlade;${relief ? LITTER + DELVE : ''}
    // loose stones, lying apart or heaped up, as many as many says: [colour, height at this point], and which way it slopes
    vec2 pebble(vec2 p,float many,out vec2 t){ vec2 c=floor(p), o=vec2(.5,0.); t=vec2(0.); for(int j=-1;j<2;j++) for(int i=-1;i<2;i++){ vec2 g=c+vec2(i,j), h=fract(sin(vec2(dot(g,vec2(127.1,311.7)),dot(g,vec2(269.5,183.3))))*43758.5453); float k=fract(h.x*17.3+h.y*5.7); if(k>many) continue; vec2 e=p-g-.5-(h-.5)*.9; float a=h.y*6.28; e=vec2(e.x*cos(a)+e.y*sin(a),(e.y*cos(a)-e.x*sin(a))*(1.2+.7*h.x)); float r=.20+.42*h.x*h.x, q=max(length(e),max(abs(e.x)*1.08,abs(e.x*.5+e.y*.86)*1.12))/r; if(q>1.) continue; float y=(1.-q*q*q)*r; if(y>o.y){ o=vec2(fract(k*31.7),y); t=normalize(e+1e-4)*q*q; t=vec2(t.x*cos(a)-t.y*sin(a),t.x*sin(a)+t.y*cos(a)); } } return o; }
    void main(){${relief ? '\n#ifdef REAL\n      gLow=1.;\n#endif' : ''}
      float u=-(shoreZ(vP.x)-vP.z);                 // metres inland
      vec3 V=cameraPosition-vP; float L=length(V); V/=L;
      float forest=smoothstep(6.,11.,u+ (texture2D(uNoise,vP.xz*.04).r-.5)*7.);
      vec4 n1=texture2D(uNoise,vP.xz*.21), n2=texture2D(uNoise,vP.xz*.9+.3); float n3=texture2D(uNoise,vP.xz*2.7).b;
      vec3 N0=normalize(vN), N=N0, X=vec3(1.,0.,0.), Z=vec3(0.,0.,1.);
      float far=smoothstep(4.,22.,L);
      // litter: two turned copies of the baked pile, whichever lies higher wins, so nothing repeats
      vec2 fx=vP.xz; if(uTrip>.01){ vec4 fw=textureLod(uNoise,vP.xz*.13+uTime*.0030,4.5); fx+=(fw.rb-.5)*.85*uTrip+uFlow*vec2(.35,.2); } vec2 p1=fx*.92, p2=rot(1.13)*fx*.76+.37; 
#ifdef LITE
      // the same pile by the same rule; only the colour that shows is read, and none of it out on the sand
      float pick=0.; vec4 fl=vec4(.5,.5,.4,1.), fc=vec4(.3); if(forest>.004){ vec4 f1=texture2D(uFloor,p1,.7), f2=texture2D(uFloor,p2,.7); pick=smoothstep(-.10,.10,(f2.b-f1.b)*.8+(n1.r-.5)*1.4); fl=mix(f1,f2,pick); fc=pick<.01?texture2D(uFloorC,p1,.7):pick>.99?texture2D(uFloorC,p2,.7):mix(texture2D(uFloorC,p1,.7),texture2D(uFloorC,p2,.7),pick); }
#else
${
  relief
    ? `      vec2 ax=dFdx(p1)*1.62, ay=dFdy(p1)*1.62, bx=dFdx(p2)*1.62, by=dFdy(p2)*1.62;      // where one leaf ends and the next begins the place jumps; how blurred it is must not
      if(L<3.&&forest>.01){ vec2 s=delve(vP,V,N0,n1.r,max(log2(max(length(ax),length(ay))*1024.),2.5))*(1.-smoothstep(2.,3.,L)); p1+=s*.92; p2+=rot(1.13)*s*.76; }
      vec4 f1=textureGrad(uFloor,p1,ax,ay), f2=textureGrad(uFloor,p2,bx,by), c1=textureGrad(uFloorC,p1,ax,ay), c2=textureGrad(uFloorC,p2,bx,by);`
    : `      vec4 f1=texture2D(uFloor,p1,.7), f2=texture2D(uFloor,p2,.7), c1=texture2D(uFloorC,p1,.7), c2=texture2D(uFloorC,p2,.7);`
}
      float pick=smoothstep(-.10,.10,(f2.b-f1.b)*.8+(n1.r-.5)*1.4); vec4 fl=mix(f1,f2,pick), fc=mix(c1,c2,pick);
#endif

      vec2 fn=fl.rg*2.-1.; fn.y=-fn.y; if(pick>.5) fn=fn*rot(-1.13);
      vec4 hg=textureLod(uHgt,wuv(vP.xz),0.); float damp=hg.a; float mossy=sat(smoothstep(.44,.62,n1.r*.70+n2.r*.16+damp*.42-.15)); /* moss keeps to damp, shaded ground */  float mo=max(fc.b*.9,mossy*smoothstep(.30,.75,1.-abs(fc.g-.3)*.8+n2.b*.5-.4)); vec4 ms=texture2D(uSkin,vP.xz*2.6); 
      vec3 lit=mix(vec3(.052,.036,.030),vec3(.165,.102,.066),fc.g*fc.g*1.25+.03)*(.65+.7*n2.r); lit=mix(lit,vec3(.085,.070,.055)*(.4+fc.g),.25)*vec3(.80,.78,.74);
      vec3 msc=vec3(.030,.048,.022)*(.35+1.7*fc.g*fc.b+.75*ms.b*(1.-fc.b))*(.7+.6*n2.b);
      vec3 falb=mix(lit,msc,mo); float mead=smoothstep(.12,.55,hg.g+(n2.r-.5)*.25); falb=mix(falb,mix(vec3(.009,.014,.008),vec3(.030,.052,.028),smoothstep(3.,15.,L))*(.45+.9*n2.b+.5*fc.g),mead*.86);   // under a meadow the earth is dark and green, and further off it stands in for the blades
      vec2 fm=mix(fn,(ms.rg-.5)*1.3+fn*.35,mo*(1.-fc.b)); float fao=mix(fl.a,1.,.10);
      if(hg.g<-.01){ // what has crumbled off: grit first, then stones, more and larger towards the rock
        float st=sat(-hg.g*1.15+(n1.r-.5)*.7+(n2.r-.5)*.25), near=1.-smoothstep(7.,16.,L); vec4 g2=texture2D(uRock,rot(.9)*vP.xz*3.1); vec2 t1,t2, a1=vec2(.5,0.), a2=a1;
        if(near>.01&&st>.03){ a1=pebble(vP.xz*4.3+(n1.rb-.5)*.6,st*.75,t1); a2=pebble(vP.xz*11.+3.7,st*1.3,t2); if(a2.y*.45>a1.y){ a1=vec2(a2.x,a2.y*.45); t1=t2; } }
        float on=smoothstep(0.,.05,a1.y)*near, grit=smoothstep(.25,.8,st+(g2.b-.5)*.5)*(1.-.6*mo); vec3 sc=mix(vec3(.036,.035,.038),vec3(.098,.083,.070),a1.x*a1.x)*(.6+.5*n2.r+.35*g2.b); sc=mix(sc,msc,mo*.6*smoothstep(.0,.2,a1.y));
        falb=mix(falb,mix(vec3(.052,.043,.037),vec3(.085,.073,.062),g2.b)*(.6+.7*n2.r),grit*.8); falb=mix(falb,sc,on); fm=mix(mix(fm,(g2.rg-.5)*.7,grit),t1*.9+(g2.rg-.5)*.4,on); fao=mix(mix(fao,g2.a,grit)*(1.-.45*near*st*(1.-on)),.75+.5*a1.y,on); }
      // sand, combed by wind above and water below
#ifdef LITE
      vec4 sd=vec4(.5,.5,.5,1.), sd2=vec4(.5,.5,.5,1.); if(forest<.996){ sd=texture2D(uSand,rot(.12)*vP.xz*vec2(.55,.72)+vec2(n1.r*.2,n2.r*.05)); sd2=texture2D(uSand,vP.zx*1.9); }
#else
      vec4 sd=texture2D(uSand,rot(.12)*vP.xz*vec2(.55,.72)+vec2(n1.r*.2,n2.r*.05)); vec4 sd2=texture2D(uSand,vP.zx*1.9);
#endif
      vec2 sw=swash(vP.x,uTime); float lvl=sw.x+uTide; float wet=(1.-forest)*(1.-smoothstep(.14,.42,vP.y-uTide));
      vec3 sand=mix(vec3(.150,.132,.140),vec3(.040,.040,.050),wet)*(.6+.55*sd.b)*(.75+.5*sd2.b); vec2 sm=((sd.rg-.5)*(.35+1.3*smoothstep(.35,.65,n1.r))*(1.-wet*.75)+(sd2.rg-.5)*.6*(1.-far));
      vec3 alb=mix(sand,falb,forest); vec2 m=mix(sm*vec2(1.,-1.)*.36,fm*.78,forest)*mix(1.25,.55,far); float ao=mix(mix(1.,sd.a,.6),fao,forest);
      float pu=puddle(vP.xz,hg,N0.y), pool=smoothstep(.35,.62,pu-(fl.b-.42)*.55*(1.-far)), soak=smoothstep(0.,.35,pu); alb*=1.-.45*soak*(1.-pool*.3); alb=fair(alb,2.9);
      N=normalize(N0+vec3(m.x,0.,m.y)*(1.-.35*soak));
      vec3 nl=night(vP,N), c=alb*(nl*2.9+lamps(vP+vec3(0.,.02,0.),N)*3.)*ao;
#ifdef REAL
      float rg=mix(.80,.42,soak); gB=alb*ao*2.9;               // a dry pile of leaves hides its own shine; rain brings it out
#else
      float rg=mix(.62,.50,forest*fc.g);
#endif
      float sh=gSh; c=over(c,glossK(vP,N,V,rg,.03,sh),ao*(1.-wet)*mix(.35,.55,forest)*(1.+.8*soak));     // damp leaves catch the moon
      if(pool>.01){ // still water: the bottom seen darkly, and over it the sky, wherever the trees leave any
        vec2 rw=(textureLod(uNoise,vP.xz*.9+uTime*vec2(.011,.008),1.).rg-.5)*.030; vec3 Nw=normalize(vec3(rw.x,1.,rw.y)), r=reflect(-V,Nw); r.y=max(r.y,.04);
        float seen=mix(.32,1.,smoothstep(.12,.75,textureLod(uOpen,wuv(vP.xz+r.xz/max(r.y,.12)*4.),1.2).b)), fr=.03+.97*pow(1.-max(dot(Nw,V),0.),5.); vec3 sk=textureLod(uSky,skyUV(r),1.).rgb;
#ifdef REAL
        vec3 s0=gS; c=mix(c,over(c*vec3(.20,.24,.26),glossK(vP,Nw,V,.14,.03,sh),1.),pool*.96); gS=mix(s0,gS,pool*.96); }
#else
        vec3 mo=glossK(vP,Nw,V,.11,.03,sh)*seen; mo=mo/(1.+dot(mo,vec3(.5)));
        c=mix(c,c*vec3(.20,.24,.26)+sk*(fr*1.7+.16)*seen+mo*.6,pool*.96); }
#endif

      // the mirror a wave leaves behind
      if(wet>.01&&uSub.y<.5){ // just after a wave the sand is a mirror; it drains from the crests of the ripples first
        float film=smoothstep(.13,-.01,vP.y-lvl-.02*(1.-sd.b))*(1.-.45*smoothstep(.55,1.,sw.y)), still=mix(.78,.965,film); vec3 Nw=normalize(mix(N,vec3(0.,1.,0.),still)); c*=1.-.30*film*wet;
#ifdef REAL
        Nw=normalize(mix(N,vec3(0.,1.,0.),still-.22)); c=over(c,glossK(vP,Nw,V,mix(.36,.12,film*smoothstep(.62,.38,sd.b)),.03,sh),wet*mix(.42,1.,film)); }
#else
        vec3 gl=glossK(vP,Nw,V,mix(.30,.13,film),.03,sh)*wet*mix(.42,1.15,film); c+=gl/(1.+dot(gl,vec3(.8))); }
#endif
      float line=vP.y-lvl, strand=exp(-abs(line)*34.)*(1.-forest)*smoothstep(.25,.6,sw.y)*(1.-sw.y); float wsh=(1.-forest)*smoothstep(-.03,.02,line)*(1.-smoothstep(.10,.34,vP.y-uTide)); if(wsh>.01&&L<60.) c+=sparkle(vP.xz,normalize(V.xz+1e-4),abs(V.y),L,.0012,strand*1.5)*wsh*(.35+.65*(1.-sw.y));
      // mycelium: pale threads through the litter; they carry a little light, and more where you stand
      float hue=.36+.2*sin(vP.x*.07+vP.z*.05); vec3 rp=rip(vP); c+=rp*alb*ao*2.2; float me=exp(-dot(vP.xz-uHead.xz,vP.xz-uHead.xz)*.10);
      vec2 mu=vP.xz/160.+fm*.0004; vec2 mt=texture2D(uMyc,mu).rg; float inM=1.-smoothstep(52.,66.,max(abs(vP.x-cameraPosition.x),abs(vP.z-cameraPosition.z)));
      float fil=smoothstep(.40,.85,texture2D(uNoise,vP.xz*1.6+fm*.05).a), fi2=smoothstep(.50,.95,texture2D(uNoise,vP.xz*3.7-fm*.05).a);
      float body=smoothstep(.10,.85,mt.r), th=(body*mix(fil*.8+fi2*.5,.45,far)+smoothstep(.72,1.,mt.r)*.35)*inM*(1.-far*.5)*(.35+.65*ao)*(1.-.55*smoothstep(.45,.7,fl.b));
      float mph=mt.g/max(mt.r,.02), sig=pow(.5+.5*sin(mph*6.283-uTime*.42),5.);
      c+=th*(vec3(.16,.15,.17)*nl*1.4+pal(hue+.06)*(.008+(.075+.24*me)*sig*sig+uDream*.05)+rp*.55); c+=pal(hue)*fc.a*.02*(1.-far)*forest;
      if(uCall.w>.01){ vec2 cq=vP.xz-uCall.xy; float cd=length(cq); c+=pal(uCall.z+.03*cd)*(th*1.1+body*inM*.25)*uCall.w*exp(-cd*cd*.30)*(.20+.16*sin(uTime*.55-cd*1.6)); }   // the threads answer around the ones that open the forest
      for(int i=0;i<3;i++){ float pt=uTime-uPulse[i].z; if(pt<0.||pt>9.) continue; float pd2=distance(vP.xz,uPulse[i].xy), fr=pd2-pt*1.25, pk=(fr<0.?exp(fr*.9):exp(-fr*fr*9.))*exp(-pd2*.20)*(1.-smoothstep(5.,9.,pt)); c+=pal(uPulse[i].w+.02*pd2)*(th*.55+body*inM*.12)*pk*.42; }   // a touch goes on through the threads, at walking pace
      if(uGlade.w>.004){ vec2 gq=vP.xz-uGlade.xy; float gd=length(gq)/uGlade.z+(n1.r-.5)*.5; if(gd<1.){ float gi=(1.-gd)*(1.-gd*.4), wv=.6+.4*sin(gd*7.-uTime*.5+n1.r*6.); float sp=smoothstep(.62,.95,texture2D(uNoise,vP.xz*.83+fm*.03).a), dt=smoothstep(.80,.97,n3); c+=(pal(hue+.10+.14*gd)*(.020+sp*.20+th*.60)+pal(hue+.22)*dt*.12*(1.-far))*2.4*gi*wv*uGlade.w*smoothstep(gd*.8,gd*.8+.25,uGlade.w); } }   // only for those who keep still, from the middle outwards
      if(uTrip>.01){ // the net under everything: each beat runs along the threads, outwards, and the old signal runs back
        float hb=heart(vP), sg2=pow(.5+.5*sin(mph*6.283*.5+uBeat*6.283*1.0),9.); float net=(body*.55+smoothstep(.55,1.,mt.r)*.6)*inM*(1.-far*.35); float core=net*net*(.45+.55*fil); c+=(pal(.21+.55*(hue-.16)+.10*hb)*(net*.35+core)*(.030+.22*hb*hb)+pal(.90+.30*(hue-.36))*core*sg2*.36)*uTrip*uTripG*(1.+uAud.x);
        c+=pal(hue+.2+.3*ms.b)*mo*forest*(.004+.030*hb)*ms.b*uTrip*uTripG*(1.-far*.6); }
      // the still pool where the pods sleep: not water, and not a reflection
      vec2 pd=vP.xz-uCirc; float pr=length(pd)+(n1.r-.5)*1.5+(n2.r-.5)*.35; 
      if(pr<2.7){ float in_=1.-smoothstep(2.25,2.5,pr); vec3 sk2=cosmos(vec3(pd.x,0.,pd.y)*.55,refract(-V,vec3(0.,1.,0.),.8)*1.6,.30+.1*sin(uTime*.05)); float wv=sin(pr*9.-uTime*.7)*.5+.5; c=mix(c,sk2*(.13+uDream*.4)+vec3(.002,.003,.012),in_); c+=pal(.45+pr*.12)*(smoothstep(2.2,2.42,pr)*(1.-smoothstep(2.42,2.7,pr)))*(.012+.02*wv)+rp*in_*.12; }
      if(uSub.y>.5){ // the bed: moonlight comes down in slow bright nets, and thins with depth
        vec2 cq=vP.xz+uMoon.xz/uMoon.y*(uTide-vP.y)*.5; float dp=max(uTide-vP.y,0.), a=textureLod(uNoise,cq*.23+uTime*vec2(.011,.007),1.).g, b=textureLod(uNoise,cq*.31-uTime*vec2(.008,.012),1.).g, pt=smoothstep(.36,.66,textureLod(uNoise,cq*.045+uTime*.002,2.).r), net=pow(1.-smoothstep(.0,.34,min(a,b)),2.)*pt; c*=exp(-dp*vec3(.42,.12,.13))*(.55+1.5*net*exp(-dp*.20)*(1.-smoothstep(3.,11.,L))); }
      else c*=smoothstep(-3.2,-.3,vP.y);
      finish(mistR(c,vP),1.);
    }`;
  const uni = {
    uPulse: PULSE,
    uGlade: GLADE,
    uCirc: { value: new THREE.Vector2(CIRCLE.x, CIRCLE.z) },
    uRock: U.uRock,
    uMyc: { value: myc.tex },
    uFloor: U.uFloor,
    uFloorC: U.uFloorC,
    uSand: U.uSand,
    uSkin: U.uSkin,
  };
  const m = new THREE.Mesh(
    g,
    mat(
      /* glsl */ `varying vec3 vP, vN; void main(){ vec3 p=position; vP=p; vN=normal; vec2 c=floor(uHead.xz/.4+.5)*.4, d=abs(p.xz-c); p.y-=.9*step(max(d.x,d.y),16.8-1.6); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      FR,
      {},
      uni,
    ),
  );
  // drawn in pieces, so what is behind you costs nothing; those far off with a ninth of the triangles
  const CH = 8,
    far = [],
    parts = Array.from({ length: CH * CH }, () => []);
  for (let i = 0; i < idx.length; i += 3) {
    const v = idx[i],
      cx = Math.min(CH - 1, (((v % (n + 1)) / n) * CH) | 0),
      cz = Math.min(CH - 1, ((((v / (n + 1)) | 0) / n) * CH) | 0);
    parts[cz * CH + cx].push(idx[i], idx[i + 1], idx[i + 2]);
  }
  for (let e = 0; e < parts.length; e++) {
    const l = parts[e];
    if (!l.length) continue;
    const b = new THREE.Box3(),
      v = new THREE.Vector3();
    for (const i of l) b.expandByPoint(v.fromBufferAttribute(g.attributes.position, i));
    const s = b.getBoundingSphere(new THREE.Sphere()),
      s3 = 3,
      S = n / CH,
      i0 = (e % CH) * S,
      j0 = ((e / CH) | 0) * S,
      R = [];
    for (let j = 0; j < S; j += s3)
      for (let i = 0; i < S; i += s3) {
        const a = (j0 + j) * (n + 1) + i0 + i,
          b2 = a + s3,
          c2 = a + s3 * (n + 1),
          d2 = c2 + s3;
        if (Math.max(pos[a * 3 + 1], pos[d2 * 3 + 1]) >= -2.6) R.push(a, c2, b2, b2, c2, d2);
      }
    far.push({ idx: [l, R], c: s.center, r: s.radius + 1 });
  }
  pieces(m, far);
  // ?real=1: a finer one yet, 15 mm cells and 5.6 m wide, in tiles, so that what is behind you costs nothing. Each is moved from cell to cell, so its corners always stand on the same places
  const tiles = [],
    TN = 6,
    TW = 60 / 64;
  let was = null;
  m.userData.step = (h) => {
    if (relief) {
      const x = Math.floor(h.x * 64 + 0.5) / 64,
        z = Math.floor(h.z * 64 + 0.5) / 64;
      if (was !== x + ' ' + z) {
        was = x + ' ' + z;
        for (const [t, i, j] of tiles) {
          t.position.set(x + (i + 0.5 - TN / 2) * TW, 0, z + (j + 0.5 - TN / 2) * TW);
          t.position.y = height(t.position.x, t.position.z);
        }
      }
    }
    for (const s of far) s.q = Math.hypot(s.c.x - h.x, s.c.z - h.z) - s.r > (s.q ? 80 : 86) ? 1 : 0;
    // the two sheets that go along with you
    for (const [L, w, k] of round) {
      const X = Math.floor(h.x / k + 0.5) * k,
        Z = Math.floor(h.z / k + 0.5) * k;
      if (L.x === X && L.z === Z) continue;
      L.x = X;
      L.z = Z;
      L.forEach((o, i) => {
        const x = X + (((i % 4) + 0.5) / 4 - 0.5) * w,
          z = Z + ((((i / 4) | 0) + 0.5) / 4 - 0.5) * w;
        o.c.set(x, height(x, z), z);
      });
    }
  };
  m.renderOrder = 5;
  const round = [],
    cut = (o, k, c) => {
      const w = k * c;
      round.push([
        pieces(
          o,
          blocks(o.geometry.index.array, k, k, 4, 4).map((l) => ({
            idx: [l],
            c: new THREE.Vector3(),
            r: w * 0.177 + w * 0.12 + 0.6,
          })),
        ),
        w,
        c,
      ]);
    };
  // the fine patch: 6 cm cells, locked to the world so nothing swims
  const K = 124,
    c = 0.0625,
    q = new THREE.PlaneGeometry(K * c, K * c, K, K).rotateX(-Math.PI / 2),
    f = new THREE.Mesh(
      q,
      mat(
        /* glsl */ `uniform sampler2D uFloor; varying vec3 vP, vN;${relief ? LITTER : ''}
    float hgt(vec2 x){ return textureLod(uHgt,wuv(x),0.).r; }
    void main(){ vec2 x=position.xz+floor(uHead.xz/${c}+.5)*${c}; vec4 H=textureLod(uHgt,wuv(x),0.); float fo=smoothstep(7.,12.,H.b), e=.18; vec2 d=abs(position.xz); float ed=1.-smoothstep(3.0,3.6,max(d.x,d.y));
${
  relief
    ? `      vec3 n=normalize(vec3(hgt(x-vec2(e,0.))-hgt(x+vec2(e,0.)),2.*e,hgt(x-vec2(0.,e))-hgt(x+vec2(0.,e)))); vec2 i=abs(x-floor(uHead.xz*64.+.5)/64.); float r=lay(x,H)-.25*step(max(i.x,i.y),2.6);      // it makes room for the finer one`
    : `      vec4 n1=textureLod(uNoise,x*.21,0.); vec4 a=textureLod(uFloor,x*.5,4.6), b=textureLod(uFloor,rot(1.13)*x*.41+.37,4.6); float k=smoothstep(-.10,.10,(b.b-a.b)*.8+(n1.r-.5)*1.4);
      float r=(mix(a.b,b.b,k)-.42)*.115*fo*ed; vec3 n=normalize(vec3(hgt(x-vec2(e,0.))-hgt(x+vec2(e,0.)),2.*e,hgt(x-vec2(0.,e))-hgt(x+vec2(0.,e)))); r=mix(r,-.012,puddle(x,H,n.y)*ed);`
}
      vP=vec3(x.x,H.r+r-.25*step(3.85,max(d.x,d.y)),x.y); vN=n; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
        FR,
        {},
        uni,
      ),
    );
  cut(f, K, c);
  f.renderOrder = 4;
  m.add(f);
  // between them: 40 cm cells out to 17 m, so what stands on the ground stands on it
  const k2 = 84,
    c2 = 0.4,
    mid = new THREE.Mesh(
      new THREE.PlaneGeometry(k2 * c2, k2 * c2, k2, k2).rotateX(-Math.PI / 2),
      mat(
        /* glsl */ `varying vec3 vP, vN; float hgt(vec2 x){ return textureLod(uHgt,wuv(x),0.).r; }
    void main(){ vec2 c=floor(uHead.xz/.4+.5)*.4, x=position.xz+c; vec2 b=abs(position.xz); float ed=smoothstep(13.,16.4,max(b.x,b.y)), e=mix(.30,.9,ed), h=hgt(x); vec3 n=normalize(vec3(hgt(x-vec2(e,0.))-hgt(x+vec2(e,0.)),2.*e,hgt(x-vec2(0.,e))-hgt(x+vec2(0.,e))));
      vec2 f=floor(uHead.xz/.0625+.5)*.0625, d=abs(x-f); vP=vec3(x.x,h,x.y); vN=n; vec3 p=vP; p.y-=.25*step(max(d.x,d.y),3.2)+.35*step(16.7,max(b.x,b.y)); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
        FR,
        {},
        uni,
      ),
    );
  cut(mid, k2, c2);
  mid.renderOrder = 4.5;
  m.add(mid);
  m.material.tag = f.material.tag = mid.material.tag = 'ground';
  if (relief) {
    const g0 = new THREE.PlaneGeometry(TW, TW, 60, 60).rotateX(-Math.PI / 2),
      M = mat(
        /* glsl */ `uniform sampler2D uFloor; varying vec3 vP, vN;${LITTER}
    float hgt(vec2 x){ return textureLod(uHgt,wuv(x),0.).r; }
    void main(){ vec2 x=floor((position.xz+modelMatrix[3].xz)*64.+.5)/64.; vec4 H=textureLod(uHgt,wuv(x),0.); const float e=.18; vec2 d=abs(x-floor(uHead.xz*64.+.5)/64.);
      vN=normalize(vec3(hgt(x-vec2(e,0.))-hgt(x+vec2(e,0.)),2.*e,hgt(x-vec2(0.,e))-hgt(x+vec2(0.,e)))); vP=vec3(x.x,H.r+lay(x,H)-.25*step(2.8,max(d.x,d.y)),x.y); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
        FR,
        {},
        uni,
      );
    M.tag = 'ground';
    g0.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1); // slopes and leaves reach out of the flat tile
    for (let j = 0; j < TN; j++)
      for (let i = 0; i < TN; i++) {
        const t = new THREE.Mesh(g0, M);
        t.renderOrder = 3.9;
        m.add(t);
        tiles.push([t, i, j]);
      }
  }
  return m;
}

// ---------- instanced field with per-item culling and two levels of detail ----------
const _m = new THREE.Matrix4();
export class Field {
  // geos: finest first · dist: where each level ends
  // kin: a family of fields whose last level is one and the same thing, drawn once for all of them
  constructor(scene, material, geos, cap, dist, far = 90, kin) {
    this.items = [];
    this.hop = (4.5 + ((Field.n = (Field.n || 0) + 1) % 7) * 0.4) ** 2;
    this.dist = dist;
    this.far = far;
    const split = material.all && material;
    this.stuff = material;
    this.soft = split ? !!split.wood.soft : !!material.soft;
    this.kin = kin;
    this.sets = geos.map((g, q) => {
      if (kin && kin.length && q === geos.length - 1) return kin[0].sets[q];
      const n = Array.isArray(cap) ? cap[q] : cap,
        m = new THREE.InstancedMesh(g, split ? byKind(g, split) : material, n);
      m.frustumCulled = false;
      m.count = 0;
      m.renderOrder = 1 + q * 0.1; // near before far: what is hidden is then never painted

      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4),
        b = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      b.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('iA', a);
      g.setAttribute('iB', b);
      let f = null;
      if (this.soft) {
        f = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
        f.setUsage(THREE.DynamicDrawUsage);
        g.setAttribute('iF', f);
      }
      scene.add(m);
      return { m, a, b, f, n: 0, cap: n };
    });
    kin?.push(this);
  }
  // for things that are truly as large as their shape says: they are asked by their own box, and the first few levels are drawn limb by limb
  solid(levels) {
    this.box = new THREE.Box3();
    for (const { m } of this.sets.slice(0, 4)) {
      m.geometry.computeBoundingBox();
      this.box.union(m.geometry.boundingBox);
    }
    for (let i = 0; i < levels; i++) this.sets[i].apart = true;
    return this;
  }
  // item: pos, scale, yaw, tilt, rad (cull radius), cy (centre height), a[4], b[4]
  add(it) {
    const e = new THREE.Euler(it.tx || 0, it.yaw || 0, it.tz || 0, 'YXZ');
    it.mat = new THREE.Matrix4().compose(
      it.pos,
      new THREE.Quaternion().setFromEuler(e),
      it.scl || new THREE.Vector3(it.scale, it.scale, it.scale),
    );
    it.a ||= [0, 0, 0, 0];
    it.b ||= [0, 0, 0, 0];
    it.lod = 9;
    it.mix = 1;
    if (this.box) it.box = this.box.clone().applyMatrix4(it.mat);
    this.items.push(it);
    return it;
  }
  update(h, f, detail = 1, dt = 1) {
    const S = this.sets,
      L = S.length - 1,
      jump = !this.last || this.last.distanceToSquared(h) > 4;
    (this.last ||= h.clone()).copy(h);
    for (const s of S) if (!this.kin || s !== S[L] || this.kin[0] === this) s.n = 0;
    // the world is large, your surroundings are not: only what could come into reach within the next steps is looked at
    if (!this.act || this.count !== this.items.length || this.from.distanceToSquared(h) > this.hop) {
      const old = this.act;
      this.count = this.items.length;
      (this.from ||= h.clone()).copy(h);
      this.act = this.items.filter(
        (it) => it.always || Math.hypot(it.pos.x - h.x, it.pos.z - h.z) < (it.far || this.far) + 14,
      );
      if (old) {
        const on = new Set(this.act);
        for (const it of old)
          if (!on.has(it)) {
            it.vis = false;
            it.dist = 1e9;
          }
      }
    }
    const A = this.act;
    const put = (it, q, k) => {
      while (q < L && S[q].n >= S[q].cap) q++;
      const s = S[q];
      if (s.n >= s.cap) return;
      s.m.instanceMatrix.array.set(it.mat.elements, s.n * 16);
      s.a.array.set(it.a, s.n * 4);
      s.b.array.set(it.b, s.n * 4);
      if (s.f) s.f.array[s.n] = k;
      s.n++;
    };
    if ((this.turn = (this.turn || 0) + 1) % 15 === 0) A.sort((a, b) => (a.dist || 0) - (b.dist || 0));
    let busy = 0;
    if (this.soft) for (const it of A) if (it.vis && it.mix < 1) busy++;
    for (const it of A) {
      const was = it.vis,
        dx = it.pos.x - h.x,
        dy = it.pos.y + it.cy - h.y,
        dz = it.pos.z - h.z,
        d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      it.dist = d;
      it.vis = false;
      if (d > (it.far || this.far) && !it.always) continue;
      if (d > it.rad + 1 && dx * f.x + dy * f.y + dz * f.z < d * 0.42 - it.rad * 1.25) continue;
      // is there a hill in between? asked anew a few times a second, and at once when it comes into view
      if (!was || jump || (this.turn + (it.ask ||= 1 + ((Math.random() * 12) | 0))) % 12 === 0)
        it.hid = !it.always && hidden(h, it.pos.x, it.pos.y + it.cy + it.rad, it.pos.z, it.rad);
      if (it.hid) continue;
      it.vis = true;
      const k = detail * (it.big || 1);
      let q = 0;
      if (it.always) q = Math.min(1, L);
      else while (q < L && d > this.dist[q] * k * (it.lod <= q ? 1.12 : 1)) q++; // a little stickiness, so nothing flickers between levels
      // in view, one level dissolves into the next, a few plants at a time; out of view it may simply change
      if (!this.soft || !was || jump) {
        it.lod = q;
        it.mix = 1;
      } else if (it.mix < 1) it.mix = Math.min(1, it.mix + dt / 1.4);
      else if (q !== it.lod && busy < 4) {
        busy++;
        it.from = it.lod;
        it.lod = q;
        it.mix = 0.001;
      }
      // `vis` means it is about; drawn is only what the eyes take in
      if (
        !it.always &&
        !(it.box ? boxInView(it.box, 0.9) : inView(it.pos.x, it.pos.y + it.cy, it.pos.z, it.rad * 1.25 + 0.4))
      )
        continue;
      if (it.mix < 1) {
        put(it, it.from, -it.mix);
        put(it, it.lod, it.mix);
      } else put(it, it.lod, 0);
    }
    for (const s of S)
      if (!this.kin || s !== S[L] || this.kin[this.kin.length - 1] === this) {
        s.m.count = s.n;
        s.m.visible = s.n > 0;
        for (const [at, k] of [
          [s.m.instanceMatrix, 16],
          [s.a, 4],
          [s.b, 4],
          [s.f, 1],
        ])
          if (at) {
            at.clearUpdateRanges();
            at.addUpdateRange(0, s.n * k);
            at.needsUpdate = true;
          }
      }
  }
}
