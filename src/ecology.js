// The wood places itself. Water gathers in hollows, salt wind comes off the sea, seeds fall near their parents,
// saplings race for light, the shaded die, the old come down and leave a gap. What you walk through is what was left after a few centuries.
import {
  rng,
  clamp,
  lerp,
  sstep,
  noise2,
  height,
  seaward,
  CIRCLE,
  onPath,
  bank,
  WALK,
  MAP,
  Grid,
  LAND,
} from './world.js';
import { lieIn, firm, CAP } from './pile.js';
import { rain, lines } from './life.js';

// cr crown radius at scale 1 · wet, w: the dampness it likes and how fussy it is · from: metres inland where it can stand · tol: patience in shade · seed: how far seeds travel
export const KIND = [
  { cr: 4.0, wet: 0.55, w: 0.23, from: [16, 24], tol: 0.72, seed: 4.5, rate: 0.062, max: 1.55 }, // elder: deep soil, the late ruler of level ground
  { cr: 2.8, wet: 0.44, w: 0.24, from: [14, 20], tol: 0.12, seed: 7.0, rate: 0.08, max: 1.2, brief: 1 }, // fiddle: first into every gap
  { cr: 3.8, wet: 0.24, w: 0.24, from: [10.5, 13], tol: 0.15, seed: 5.0, rate: 0.06, max: 1.35, coast: 1 }, // parasol: salt, wind and thin soil
  { cr: 2.7, wet: 0.9, w: 0.2, from: [12, 16], tol: 0.4, seed: 3.0, rate: 0.07, max: 1.35 }, // veil: hollows and the water's edge
  { cr: 2.4, wet: 0.32, w: 0.25, from: [22, 32], tol: 0.78, seed: 5.0, rate: 0.064, max: 1.55, high: 1 }, // antenna: dry slopes, in dark stands
];
// Which fungus a root lives with decides how a mother treats her own. Parasol and antenna wear theirs like a glove, and it shields the seedlings that touch it:
// they come up under their mothers and end in stands of one kind. In the soil under the other three the enemies of their own seed gather year after year,
// so a child does better under a stranger, and those three stay mixed (Bennett and others, Science 2017)
export const KIN = [0, 0, 1, 0, 1];
const R = WALK + 18,
  CZ = 6,
  G = MAP,
  H = G / 2; // the living wood is a disc of radius R; the map is G x G metres

export function ecology(seed) {
  const taken = [],
    AREA = (R / 102) ** 2; // how many times larger than the wood these numbers were first tuned in
  const r = rng(seed),
    at = (a, x, z) => {
      const i = clamp(x + H - 0.5, 0, G - 1.001),
        j = clamp(z + H - 0.5, 0, G - 1.001),
        u = i | 0,
        v = j | 0,
        f = i - u,
        g = j - v,
        k = v * G + u;
      return lerp(lerp(a[k], a[k + 1], f), lerp(a[k + G], a[k + G + 1], f), g);
    };
  // ---- ground: height, slope, and where rain ends up ----
  const hg = new Float32Array(G * G),
    wet = new Float32Array(G * G),
    slope = new Float32Array(G * G),
    raw = [];
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) hg[j * G + i] = height(i + 0.5 - H, j + 0.5 - H);
  const ring = (i, j, q) => {
    let s = 0;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      s += hg[clamp(Math.round(j + Math.sin(a) * q), 0, G - 1) * G + clamp(Math.round(i + Math.cos(a) * q), 0, G - 1)];
    }
    return s / 8;
  };
  // the rock below decides how the ground drinks: sandstone lets the rain through, clay holds it, and what sinks into the cap comes out again at its foot,
  // where it meets the clay: a line of springs all along the scarp
  const soil = (x, h, z) => {
    const Y = lieIn(LAND.story, x, h, z);
    return (0.62 - firm(Y)) * 0.6 + 0.42 * Math.exp(-(((Y - (CAP - 3)) / 0.7) ** 2));
  };
  const seam = lines(LAND);
  for (let j = 0; j < G; j++)
    for (let i = 0; i < G; i++) {
      const k = j * G + i,
        x = i + 0.5 - H,
        z = j + 0.5 - H,
        h = hg[k],
        a = hg[j * G + Math.min(i + 1, G - 1)] - hg[j * G + Math.max(i - 1, 0)],
        b = hg[Math.min(j + 1, G - 1) * G + i] - hg[Math.max(j - 1, 0) * G + i];
      slope[k] = Math.hypot(a, b) / 2;
      const pond = 1 - sstep(5, 13, Math.hypot(x - CIRCLE.x, z - CIRCLE.z));
      wet[k] =
        (ring(i, j, 4) - h) * 1.1 +
        (ring(i, j, 10) - h) * 0.75 -
        slope[k] * 0.5 +
        pond * 0.45 +
        0.55 * Math.exp(-Math.max(0, bank(x, z)) * 0.3) +
        noise2(x * 0.07 + 51, z * 0.07) * 0.16 -
        soil(x, h, z) +
        0.62 *
          seam(x, z, [ring(i - 8, j, 3) - ring(i + 8, j, 3), ring(i, j - 8, 3) - ring(i, j + 8, 3)]) *
          sstep(14, 26, -seaward(x, z)) -
        0.42 * (1 - sstep(13, 27, -seaward(x, z))); // sand lets the rain straight through
      if (seaward(x, z) < -10 && Math.hypot(x, z - CZ) < R + 6) raw.push(wet[k]);
    }
  raw.sort((a, b) => a - b);
  for (let k = 0; k < G * G; k++) {
    let a = 0,
      b = raw.length;
    while (a < b) {
      const m = (a + b) >> 1;
      raw[m] < wet[k] ? (a = m + 1) : (b = m);
    }
    wet[k] = a / raw.length;
  } // 0 the driest metre of the wood, 1 the wettest
  const W = (x, z) => at(wet, x, z),
    S = (x, z) => at(slope, x, z);
  // ---- quarters of the wood. None has an edge: each is only a leaning of the odds, from the lie of the land and slow drifts of soil ----
  const rise = (x, z) => height(x, z) - LAND.lift(x, z) - 0.02 * clamp(-seaward(x, z) - 46, 0, 78); // how high a place stands above the land around it; that the whole coast climbs inland does not count
  const zone = (x, z) => {
    const u = -seaward(x, z),
      w = W(x, z),
      deep = sstep(20, 34, u);
    return {
      marsh: sstep(0.66, 0.92, w) * (1 - sstep(0.1, 0.26, S(x, z))) * sstep(11, 17, u), // level and wet: willows
      dark:
        sstep(0.02, 0.34, noise2(x * 0.021 + 11, z * 0.021 + 5) + 0.1 * (rise(x, z) - 2)) *
        deep *
        (1 - sstep(0.7, 0.95, w)), // cold slopes: conifers stand close, little grows below
      grove: sstep(0.1, 0.4, noise2(x * 0.026 + 81, z * 0.026 + 23)) * sstep(14, 22, u) * sstep(0.25, 0.6, w),
    };
  }; // old, rich, damp soil: here the mushrooms grow great
  const fit = (s, x, z) => {
    const K = KIND[s],
      u = -seaward(x, z),
      d = (W(x, z) - K.wet) / K.w;
    let f = Math.exp(-d * d) * sstep(K.from[0], K.from[1], u);
    if (K.coast) f *= 1 - 0.88 * sstep(20, 36, u);
    if (K.high) f *= 0.55 + 0.75 * sstep(0.6, 3.6, rise(x, z));
    const q = zone(x, z);
    f *= s === 4 ? lerp(0.62, 1.75, q.dark) : lerp(1.08, 0.42, q.dark);
    if (s === 3) f *= lerp(0.8, 1.5, q.marsh);
    return f * (1 - 0.35 * q.grove);
  };
  const wind = (x, z) => 1 - sstep(12, 27, -seaward(x, z)); // 1 on the last dune, 0 once the wood shelters itself
  const open = (x, z, m) =>
    -seaward(x, z) > 11 &&
    Math.hypot(x - LAND.cave.x, z - LAND.cave.z) > 6.5 + m * 0.6 &&
    Math.hypot(x, z) > 5.4 + m * 0.4 &&
    Math.hypot(x - CIRCLE.x, z - CIRCLE.z) > CIRCLE.r + 1.3 + m * 0.4 &&
    onPath(x, z) > 1.45 + m * 0.35 &&
    bank(x, z) > 0.35 + m * 0.45 &&
    !taken.some((t) => Math.hypot(t[0] - x, t[1] - z) < 0.9 + t[2] * 0.45);

  // the great mushrooms were here first; the wood grew up around them. Most in the grove, now and then one elsewhere
  {
    for (let i = 0; i < 70000 && taken.length < 42; i++) {
      const a = r() * 6.28318,
        d = (i < 8000 ? 62 : WALK - 4) * Math.sqrt(r()),
        x = Math.cos(a) * d,
        z = 10 + Math.sin(a) * d;
      if (!open(x, z, 2.4) || onPath(x, z) < 2.2) continue;
      const q = zone(x, z),
        w = W(x, z),
        p = (0.012 + 0.55 * q.grove) * sstep(0.2, 0.5, w) * (1 - 0.6 * q.dark);
      if (r() > p * 0.5 || taken.some((t) => Math.hypot(t[0] - x, t[1] - z) < 5)) continue;
      const sc = 1.45 + r() * 0.75 + 0.35 * q.grove;
      taken.push([x, z, sc, 0.12 + r() * 0.55, w > 0.8 ? 5 : q.grove > 0.4 ? (r() < 0.6 ? 4 : 0) : r() < 0.5 ? 1 : 0]);
    }
  }

  // ---- a few centuries ----
  let T = [],
    TG = new Grid(4);
  const regrid = () => {
    TG = new Grid(4);
    for (const t of T) TG.add(t.x, t.z, t);
  };
  const dead = [],
    YEARS = 72;
  const sow = (s, x, z) => {
    if (Math.hypot(x, z - CZ) > R || !open(x, z, 1)) return;
    const f = fit(s, x, z);
    let own = 0;
    for (const t of TG.near(x, z, 7))
      if (t.sp === s && t.s > 0.55) own = Math.max(own, t.s * (1 - sstep(2.5, 7, Math.hypot(t.x - x, t.z - z))));
    if (r() > f * 1.3 * (KIN[s] ? 0.75 + 0.9 * own : 1.08 - 0.85 * Math.min(1, own))) return;
    if (TG.some(x, z, 3.4, (t) => Math.hypot(t.x - x, t.z - z) < 0.8 + t.s * 1.35)) return;
    const t = {
      x,
      z,
      sp: s,
      s: 0.1 + r() * 0.06,
      f,
      top: KIND[s].max * (0.72 + 0.36 * r()) * lerp(1, 0.62, wind(x, z)) * (0.72 + 0.28 * f),
      bad: 0,
      age: 0,
      L: 1,
      gx: 0,
      gz: 0,
    };
    T.push(t);
    TG.add(x, z, t);
  };
  const scatter = (n) => {
    for (let i = 0; i < n; i++) {
      const a = r() * 6.28318,
        d = R * Math.sqrt(r());
      sow((r() * 5) | 0, Math.cos(a) * d, CZ + Math.sin(a) * d);
    }
  };
  const shadeAll = () => {
    regrid();
    for (const t of T) {
      let c = 0,
        gx = 0,
        gz = 0;
      const ct = KIND[t.sp].cr * t.s;
      for (const o of TG.near(t.x, t.z, 8)) {
        if (o === t) continue;
        const dx = t.x - o.x,
          dz = t.z - o.z;
        if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue;
        const d = Math.hypot(dx, dz),
          co = KIND[o.sp].cr * o.s,
          reach = co + ct * 0.7;
        if (d > reach) continue;
        const q = (1 - d / reach) * clamp(o.s / t.s, 0.15, 1.8);
        c += q * 1.7;
        gx += (dx / (d + 0.1)) * q;
        gz += (dz / (d + 0.1)) * q;
      }
      t.L = Math.exp(-c * 0.95);
      t.gx = gx;
      t.gz = gz;
    }
  };
  scatter(980 * AREA);
  for (let y = 0; y < YEARS; y++) {
    shadeAll();
    const next = [];
    for (const t of T) {
      const K = KIND[t.sp],
        v = t.f * Math.pow(t.L, 1 - K.tol * 0.75);
      t.age++;
      t.s += K.rate * t.s * (1 - t.s / t.top) * (0.25 + 1.6 * v) * 1.9;
      t.bad = v < 0.16 ? t.bad + 1 : Math.max(0, t.bad - 0.5);
      const old = t.age > 34 && t.s > t.top * 0.86 && r() < (0.009 + 0.012 * wind(t.x, t.z)) * (K.brief ? 4 : 1),
        starved = t.bad > 3 + K.tol * 5 && r() < 0.35;
      if (old || starved) {
        if (t.s > 0.42) dead.push({ x: t.x, z: t.z, s: t.s, sp: t.sp, y });
      } else next.push(t);
    }
    T = next;
    regrid();
    if (y < YEARS - 7) {
      const M = T.filter((t) => t.s > 0.5);
      for (let i = 0; i < 165 * AREA && M.length; i++) {
        const p = M[(r() * M.length) | 0],
          a = r() * 6.28318,
          d = KIND[p.sp].cr * p.s * 0.55 + KIND[p.sp].seed * -Math.log(1 - r() * 0.95) * 0.7;
        sow(p.sp, p.x + Math.cos(a) * d, p.z + Math.sin(a) * d + 0.5);
      }
      scatter(33 * AREA);
    }
  }
  shadeAll();
  // the smallest are bushes, not trees: only those that made it into the light, or nearly, are drawn
  T = T.filter((t) => t.s > 0.3);
  // the last dry summer: whichever tree stands most crowded goes first, until each has room to be itself
  {
    const crowd = (t) => {
      let c = 0;
      for (const o of TG.near(t.x, t.z, 15)) {
        if (o === t || o.gone) continue;
        const d = Math.hypot(t.x - o.x, t.z - o.z),
          R = (KIND[t.sp].cr * t.s + KIND[o.sp].cr * o.s) * 1.15;
        if (d < R) c += (1 - d / R) * clamp(o.s / t.s, 0.4, 1.6);
      }
      return c;
    };
    regrid();
    for (const t of T) t.c = crowd(t);
    while (T.length > 385 * AREA) {
      let w = 0;
      for (let i = 1; i < T.length; i++) if (T[i].c > T[w].c) w = i;
      const g = T[w];
      if (T.length < 450 * AREA && g.c < 0.55) break;
      T.splice(w, 1);
      g.gone = true;
      for (const o of TG.near(g.x, g.z, 12)) if (!o.gone && Math.hypot(o.x - g.x, o.z - g.z) < 12) o.c = crowd(o);
    }
  }
  for (const t of T) {
    const w = wind(t.x, t.z),
      g = Math.hypot(t.gx, t.gz),
      k = (Math.min(g, 1) * 0.085) / (g + 1e-3),
      n = noise2(t.x * 0.05, 7) * 0.3;
    t.lx = t.gx * k + w * n * 0.12 + (r() - 0.5) * 0.03;
    t.lz = t.gz * k + w * 0.11 + (r() - 0.5) * 0.03;
  } // away from neighbours, away from the sea

  // a few very old elders have rotted from within, and live on as rings of wood with room inside. The first stands where you can come across it early, the others far apart
  const hollows = [];
  for (let q = 0; q < 5; q++) {
    let hollow = null;
    let b = 0;
    for (const t of T) {
      const d = Math.hypot(t.x, t.z),
        v = t.sp
          ? 0
          : t.s *
            (0.6 + 0.4 * Math.min(t.age / 60, 1)) *
            (q
              ? sstep(60, 70, d) *
                (1 - sstep(WALK - 14, WALK - 6, Math.hypot(t.x, t.z - 4))) *
                (hollows.every((o) => Math.hypot(o.x - t.x, o.z - t.z) > 72) ? 1 : 0)
              : sstep(13, 20, d) * (1 - sstep(52, 70, d))) *
            sstep(1.8, 3, onPath(t.x, t.z)) *
            sstep(1.5, 3, bank(t.x, t.z)) *
            (1 - 2 * Math.min(0.45, S(t.x, t.z)));
      if (v > b) {
        b = v;
        hollow = t;
      }
    }
    if (hollow) {
      hollows.push(hollow);
      hollow.s = clamp(hollow.s, 1, 1.2);
      hollow.lx = hollow.lz = 0;
      T = T.filter((t) => t === hollow || Math.hypot(t.x - hollow.x, t.z - hollow.z) > 2.6 + t.s * 0.8);
    }
  }
  // the shape a tree has follows from its life: 0 grown, 1 young and still narrow, 2 old, broken by storms, 3 the hollow one
  for (const t of T)
    t.v = hollows.includes(t)
      ? 3
      : t.s < 0.3 + 0.36 * r() || t.age < 20
        ? 1
        : (t.age > 50 && r() < 0.55) || r() < 0.3 * wind(t.x, t.z) + 0.08
          ? 2
          : 0;

  // ---- light on the floor ----
  const can = new Float32Array(G * G);
  for (const t of T) {
    const c = KIND[t.sp].cr * t.s,
      e = Math.ceil(c * 1.25),
      a = Math.floor(t.x + H),
      b = Math.floor(t.z + H),
      den = [1, 0.6, 0.8, 0.75, 1.05][t.sp];
    for (let j = b - e; j <= b + e; j++)
      for (let i = a - e; i <= a + e; i++) {
        if (i < 0 || j < 0 || i >= G || j >= G) continue;
        const d = Math.hypot(i + 0.5 - H - t.x, j + 0.5 - H - t.z) / c;
        can[j * G + i] += den * (1 - sstep(0.45, 1.25, d));
      }
  }
  const light = (x, z) => Math.exp(-at(can, x, z) * 1.15);
  const green = rain(G, hg, wet, seed + 5);
  // rejection sampling: draw spots until n of them are liked
  const seek = (n, rad, like, cz = CZ) => {
    const out = [];
    for (let i = 0; i < n * 160 && out.length < n; i++) {
      const a = r() * 6.28318,
        d = rad * Math.sqrt(r()),
        x = Math.cos(a) * d,
        z = cz + Math.sin(a) * d;
      if (r() < like(x, z)) out.push([x, z]);
    }
    return out;
  };
  // the widest gap the old trees have left, away from the path: a glade
  regrid();
  const glades = [];
  for (let q = 0; q < 7; q++) {
    let glade = null,
      b = q ? 2.6 : -1;
    for (let i = 0; i < 2600; i++) {
      const a = r() * 6.28318,
        d = q ? 60 + (WALK - 72) * Math.sqrt(r()) : 14 + 44 * Math.sqrt(r()),
        x = Math.cos(a) * d,
        z = 6 + Math.sin(a) * d;
      if (
        -seaward(x, z) < 17 ||
        bank(x, z) < 5.5 ||
        onPath(x, z) < 6 ||
        Math.hypot(x - CIRCLE.x, z - CIRCLE.z) < 15 ||
        taken.some((t) => Math.hypot(t[0] - x, t[1] - z) < 4) ||
        glades.some((g) => Math.hypot(g.x - x, g.z - z) < 62)
      )
        continue;
      let m = 9;
      for (const t of TG.near(x, z, 10)) m = Math.min(m, Math.hypot(t.x - x, t.z - z) - t.s * 0.5);
      const v = m - 8 * S(x, z) - (q ? 0 : 0.02 * d);
      if (v > b) {
        b = v;
        glade = { x, z, r: clamp(m * 1.05, 3.6, 6.5) };
      }
    }
    if (glade) glades.push(glade);
  }

  // ---- the undergrowth, in its own order: moss on what is damp and shaded, ferns where moss has made soil, meadow where the light gets in ----
  const moss = new Float32Array(G * G),
    fern = new Float32Array(G * G);
  {
    const mf = new Float32Array(G * G),
      ff = new Float32Array(G * G),
      rot = new Float32Array(G * G);
    for (const d of dead) {
      const i = Math.round(d.x + H - 0.5),
        j = Math.round(d.z + H - 0.5);
      for (let b = -1; b < 2; b++)
        for (let a = -1; a < 2; a++) {
          const I = i + a,
            J = j + b;
          if (I >= 0 && J >= 0 && I < G && J < G) rot[J * G + I] += 0.45 * Math.min(1, (YEARS - d.y) / 25);
        }
    }
    for (let j = 0; j < G; j++)
      for (let i = 0; i < G; i++) {
        const k = j * G + i,
          x = i + 0.5 - H,
          z = j + 0.5 - H,
          L = light(x, z),
          w = wet[k],
          on = sstep(9, 13, -seaward(x, z));
        mf[k] = clamp(sstep(0.22, 0.72, w) * (1 - 0.75 * sstep(0.45, 0.9, L)) + rot[k] * 0.5, 0, 1) * on;
        ff[k] =
          sstep(0.35, 0.8, w) *
          sstep(0.08, 0.3, L) *
          (1 - 0.7 * sstep(0.6, 0.95, L)) *
          on *
          sstep(0.1, 0.8, bank(x, z));
        moss[k] = mf[k] > 0.1 && r() < 0.05 + rot[k] * 0.5 ? 0.5 : 0.01;
        fern[k] = r() < 0.012 ? 0.5 : 0;
      }
    for (let y = 0; y < 34; y++)
      for (const [A, F, g, sp] of [
        [moss, mf, 0.34, 0.16],
        [fern, ff, 0.3, 0.07],
      ]) {
        let up = new Float32Array(G);
        for (let j = 1; j < G - 1; j++) {
          let left = A[j * G];
          for (let i = 1; i < G - 1; i++) {
            const k = j * G + i,
              a = A[k],
              around = (left + A[k + 1] + up[i] + A[k + G]) * 0.25,
              room = F[k] * (A === fern ? 0.35 + 0.65 * sstep(0.15, 0.5, moss[k]) : 1),
              v = a + (around - a) * sp;
            left = up[i] = a;
            A[k] = clamp(v + g * v * (room - v), 0, 1);
          }
        }
      }
  }

  return {
    glades,
    hollows,
    giants: taken,
    zone,
    years: YEARS,
    moss: (x, z) => at(moss, x, z),
    fern: (x, z) => at(fern, x, z),
    green, // how closely the ground is covered, by where the rain went: 0 bare, 1 full
    trees: T,
    dead: dead.sort((a, b) => b.y - a.y),
    wet: W,
    slope: S,
    light,
    fit,
    wind,
    seek,
    r,
  };
}
