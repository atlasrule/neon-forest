import { lieIn, firm, emerge, CAP } from './pile.js';

// The land, shaped by water. Rain falls on every square metre, finds its way down to the sea and takes a little soil along;
// after enough of it there are valleys, and the largest of them has a stream. Everything else asks the land where it belongs:
// the clearing lies where it is most level, the path goes where walking is easiest, pools and the cave where the shore is hard rock.
// No coordinates are written down here, only what each thing likes.
export function carve({ rng, noise2, raw, shoreZ, clamp, lerp, sstep }, seed) {
  const G = 480,
    H = 240,
    r = rng(seed),
    n = G * G,
    inl = (x, z) => z - shoreZ(x),
    px = (i) => i + 0.5 - H;
  const h = new Float64Array(n),
    u = new Float32Array(n),
    r0 = new Float32Array(n);
  for (let j = 0; j < G; j++)
    for (let i = 0; i < G; i++) {
      const k = j * G + i,
        x = px(i),
        z = px(j);
      u[k] = inl(x, z);
      r0[k] = raw(x, z);
      h[k] =
        r0[k] +
        0.02 * Math.min(110, Math.max(0, u[k] - 14)) +
        noise2(x * 0.021 + 60, z * 0.021) * 1.5 * sstep(14, 40, u[k]) +
        noise2(x * 0.01 + 20, z * 0.01 + 7) * 2.6 * sstep(50, 120, u[k]);
    }
  // ---- water always finds a way down: cells are visited from the sea upwards, each remembers whom it drains to ----
  const to = new Int32Array(n),
    ord = new Int32Array(n),
    acc = new Float32Array(n),
    hf = new Float64Array(n),
    seen = new Uint8Array(n),
    hq = new Int32Array(n + 8);
  let N = 0;
  const flow = () => {
    let m = 0;
    N = 0;
    seen.fill(0);
    const push = (k) => {
        let c = m++;
        while (c) {
          const p = (c - 1) >> 1;
          if (hf[hq[p]] <= hf[k]) break;
          hq[c] = hq[p];
          c = p;
        }
        hq[c] = k;
      },
      pop = () => {
        const o = hq[0],
          k = hq[--m];
        let c = 0;
        for (;;) {
          let q = c * 2 + 1;
          if (q >= m) break;
          if (q + 1 < m && hf[hq[q + 1]] < hf[hq[q]]) q++;
          if (hf[hq[q]] >= hf[k]) break;
          hq[c] = hq[q];
          c = q;
        }
        hq[c] = k;
        return o;
      };
    for (let k = 0; k < n; k++)
      if (u[k] > 2 && u[k] <= 3.6) {
        hf[k] = h[k];
        to[k] = -1;
        seen[k] = 1;
        push(k);
      }
    while (m) {
      const k = pop(),
        i = k % G,
        j = (k / G) | 0;
      ord[N++] = k;
      for (let b = -1; b < 2; b++)
        for (let a = -1; a < 2; a++) {
          const I = i + a,
            J = j + b,
            q = J * G + I;
          if (I < 0 || J < 0 || I >= G || J >= G || seen[q] || u[q] < 3) continue;
          seen[q] = 1;
          hf[q] = Math.max(h[q], hf[k] + 2e-4 * (a && b ? 1.4 : 1));
          to[q] = k;
          push(q);
        }
    }
    for (let i = 0; i < N; i++) acc[ord[i]] = 1;
    for (let i = N - 1; i >= 0; i--) {
      const k = ord[i];
      if (to[k] >= 0) acc[to[k]] += acc[k];
    }
  };
  for (let it = 0; it < 12; it++) {
    flow();
    for (let i = 0; i < N; i++) {
      const k = ord[i],
        t = to[k];
      if (t < 0) continue;
      h[k] += (hf[k] - h[k]) * 0.35;
      const F = 0.0065 * Math.sqrt(Math.min(acc[k], 4000)) * sstep(4, 12, u[k]);
      if (h[k] > h[t]) h[k] = (h[k] + F * h[t]) / (1 + F);
    }
    for (let j = 1; j < G - 1; j++)
      for (let i = 1; i < G - 1; i++) {
        const k = j * G + i;
        if (u[k] > 6) h[k] += ((h[k - 1] + h[k + 1] + h[k - G] + h[k + G]) * 0.25 - h[k]) * 0.1;
      } // soil creeps
  }
  flow();
  const at = (A, x, z) => {
    const i = clamp(x + H - 0.5, 0, G - 1.001),
      j = clamp(z + H - 0.5, 0, G - 1.001),
      a = i | 0,
      b = j | 0,
      f = i - a,
      g = j - b,
      k = b * G + a;
    return lerp(lerp(A[k], A[k + 1], f), lerp(A[k + G], A[k + G + 1], f), g);
  };

  // ---- the stream: the largest water that reaches the shore within walking distance, followed back to its spring ----
  // the first is the one you meet; the others are the largest waters further along the coast
  const mouths = [];
  for (let q = 0; q < 3; q++) {
    let mouth = -1,
      best = 0;
    for (let k = 0; k < n; k++)
      if (to[k] === -1 && seen[k]) {
        const X = px(k % G),
          x = Math.abs(X),
          w =
            acc[k] *
            (q
              ? (1 - sstep(150, 175, x)) * (mouths.every((m) => Math.abs(px(m % G) - X) > 75) ? 1 : 0)
              : sstep(8, 16, x) * (1 - 0.9 * sstep(18, 40, x)) * (1 - sstep(45, 68, x)));
        if (w > best) {
          best = w;
          mouth = k;
        }
      }
    if (mouth >= 0) mouths.push(mouth);
  }
  const kids = new Map();
  for (let i = 0; i < N; i++) {
    const k = ord[i],
      t = to[k];
    if (t >= 0 && acc[k] > (acc[kids.get(t)] || 0)) kids.set(t, k);
  }
  const soft = (L) => {
    const o = [L[0]];
    for (let i = 0; i < L.length - 1; i++) {
      const a = L[i],
        b = L[i + 1];
      o.push(
        a.map((v, k) => lerp(v, b[k], 0.25)),
        a.map((v, k) => lerp(v, b[k], 0.75)),
      );
    }
    o.push(L[L.length - 1]);
    return o;
  };
  const even = (L, d) => {
    const o = [L[0]];
    let q = L[0].slice(),
      i = 1;
    while (i < L.length) {
      const l = Math.hypot(L[i][0] - q[0], L[i][1] - q[1]);
      if (l < d) {
        i++;
        continue;
      }
      q = q.map((v, k) => lerp(v, L[i][k], d / l));
      o.push(q);
    }
    return o;
  };
  const trace = (mouth) => {
    let P = [];
    for (let k = mouth; k !== undefined && acc[k] > 170 && P.length < 230; k = kids.get(k))
      P.push([px(k % G), px((k / G) | 0), acc[k]]);
    if (P.length < 24) return null;
    {
      const m = P[0];
      P.unshift([m[0], shoreZ(m[0]) - 0.5, m[2]]);
    }
    P = P.filter((p, i) => i % 3 === 0 || i === P.length - 1);
    P = even(soft(soft(soft(P))), 0.6);
    P = P.map((p, i) => {
      const a = P[Math.max(0, i - 1)],
        b = P[Math.min(P.length - 1, i + 1)],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        s = noise2(i * 0.085, 31) * 1.5 * sstep(4, 14, i);
      return [p[0] - ((b[1] - a[1]) / l) * s, p[1] + ((b[0] - a[0]) / l) * s, p[2]];
    });
    // riffles and pools take turns; the surface never rises on its way to the sea
    let wl = P.map((p) => {
      let m = 1e9;
      for (let a = 0; a < 6.28; a += 0.785) m = Math.min(m, at(h, p[0] + Math.cos(a), p[1] + Math.sin(a)));
      return Math.min(m, at(h, p[0], p[1])) - 0.12;
    });
    for (let i = wl.length - 2; i >= 0; i--) wl[i] = Math.min(wl[i], wl[i + 1]);
    for (let q = 0; q < 14; q++)
      wl = wl.map((v, i) => (wl[Math.max(0, i - 1)] + v * 2 + wl[Math.min(wl.length - 1, i + 1)]) / 4);
    const stream = P.map((p, i) => {
      const U = inl(p[0], p[1]),
        beach = 1 - sstep(4, 12, U),
        pool = sstep(0.02, 0.42, noise2(i * 0.062 + 9, 4)) * (1 - beach),
        end = sstep(0, 9, P.length - 1 - i),
        w = clamp(0.24 + 0.0125 * Math.sqrt(p[2]), 0.38, 1.0) * (0.35 + 0.65 * end) * (1 + 0.55 * pool + 0.5 * beach);
      const sand = raw(p[0], p[1]) - 0.035;
      return {
        x: p[0],
        z: p[1],
        w,
        d: lerp(0.13 + 0.24 * pool, 0.06, beach),
        y: lerp(wl[i], sand, beach),
        pool,
        s: i * 0.6,
        a: p[2],
      };
    });
    for (let i = 1; i < stream.length; i++) stream[i].y = Math.max(stream[i].y, stream[i - 1].y + 5e-4);
    stream.forEach((p, i) => {
      const a = stream[Math.max(0, i - 2)],
        b = stream[Math.min(stream.length - 1, i + 2)];
      p.fall = (b.y - a.y) / Math.max(0.6, b.s - a.s);
    });
    return stream;
  };
  const streams = mouths.map(trace).filter(Boolean),
    stream = streams.flat();

  // ---- the land was lifted once, and a thick hard bed holds what is left of it: a high plain that ends in one long scarp. Every stream falls
  // over it, and each has cut its way back into it, metre by metre: a canyon, and at its head a waterfall ----
  const r2 = rng(seed + 1), // its own dice, so that the rock does not reshuffle the wood
    lifted = new Float32Array(n),
    canyons = [],
    UP = 7.4,
    cuts = [];
  for (const S of streams) {
    let b = -1e9,
      I = 0;
    // where: not too far up, where the stream runs fairly straight and the land beside it is high already
    for (let i = Math.round(92 / 0.6); i < Math.min(S.length - 65, Math.round(150 / 0.6)); i++) {
      const p = S[i],
        q = S[i - 50],
        m = S[i - 25];
      let high = 0;
      for (let a = 0; a < 6.28; a += 0.785) high += at(h, m.x + Math.cos(a) * 9, m.z + Math.sin(a) * 9) / 8;
      const v =
        Math.hypot(p.x - q.x, p.z - q.z) * 0.1 +
        (high - m.y) * 0.5 -
        Math.abs(i * 0.6 - 104) * 0.03 -
        (inl(q.x, q.z) < 30 ? 9 : 0);
      if (v > b) {
        b = v;
        I = i;
      }
    }
    if (!I) continue; // too short: there is nothing above it that could fall
    cuts.push({ S, I });
  }
  // the scarp: it stands furthest forward where a stream has not yet undone it, and swings back in bays between them
  const front = (x) => {
    let a = 0.1 * (68 + noise2(x * 0.021 + 5, 8) * 16),
      w = 0.1;
    for (const { S, I } of cuts) {
      const m = S[I - 88],
        g = Math.exp(-(((x - m.x) / 30) ** 2));
      a += g * (m.z + 3);
      w += g;
    }
    return a / w + noise2(x * 0.09, 2) * 3;
  };
  for (let k = 0; k < n; k++) {
    const x = px(k % G);
    lifted[k] = UP * sstep(-7, 6, px((k / G) | 0) - front(x));
  }
  for (const { S, I } of cuts) {
    const spine = S.filter((p, i) => i > I - 50 && i % 5 === 0),
      mouth = spine[0],
      far = (L, x, z) => {
        let d = 1e9;
        for (const p of L) d = Math.min(d, (p.x - x) ** 2 + (p.z - z) ** 2);
        return Math.sqrt(d);
      };
    // close to a canyon there is always enough of the high ground left to hold its walls
    for (let k = 0; k < n; k++) {
      const x = px(k % G),
        z = px((k / G) | 0),
        d = far(spine, x, z) + noise2(x * 0.05 + 33, z * 0.05) * 5,
        R = lerp(34, 24, 1 - sstep(-4, 26, z - mouth.z));
      if (d < R) lifted[k] = Math.max(lifted[k], UP * (1 - sstep(10, R, d)));
    }
    for (let i = I; i < S.length; i++) S[i].y += UP;
    // how wide it is along the way: a narrow slot in the middle, a round basin where the water lands
    const end = I - 7,
      pts = [],
      o = r2() * 50;
    for (let i = I - 92; i <= end; i++) {
      const t = (end - i) * 0.6,
        slot = noise2(i * 0.045 + o, 12.5) * 0.9 + noise2(i * 0.13, o) * 0.45,
        w = 2.75 + slot + 1.9 * (1 - sstep(0, 5.5, t)) + 2.4 * sstep(26, 48, t),
        b = 1 - sstep(0.5, 6, t);
      pts.push([S[i].x, S[i].z, w]);
      S[i].w = Math.min(lerp(S[i].w, 3.3, b), w - 0.9);
      S[i].d = lerp(S[i].d, 0.62, b);
      S[i].fall = Math.max(S[i].fall, 0.09 * b);
    }
    for (let i = end + 1; i < I; i++) {
      S[i].w = lerp(3.1, 0.9, (i - end) / 7);
      S[i].d = 0.5;
      S[i].fall = 0.1;
    }
    // level water in the basin, and above the edge it quickens
    for (let i = end - 8; i < I; i++) S[i].y = S[end - 8].y + (i - end + 8) * 5e-4;
    for (let i = I; i < I + 5; i++) S[i].fall = 0.07;
    const a = S[I],
      c = S[I - 4],
      l = Math.hypot(c.x - a.x, c.z - a.z),
      lip = { x: a.x, z: a.z, y: a.y, w: a.w, dx: (c.x - a.x) / l, dz: (c.z - a.z) / l },
      pool = { x: S[end].x, z: S[end].z, y: S[end].y, r: pts[pts.length - 1][2] };
    canyons.push({ S, i: I, up: UP, pts, lip, pool });
  }
  // ---- the pile of beds under it all, hung from the edges of the falls. The first canyon follows a fault: broken rock is quickly carried away,
  // and the beds on its two sides no longer meet ----
  const story = { lips: canyons.map((c) => ({ x: c.lip.x, z: c.lip.z, y: c.lip.y })), faults: [] };
  if (canyons.length) {
    const { lip, pts } = canyons[0],
      m = pts[0],
      l = Math.hypot(lip.x - m[0], lip.z - m[1]);
    story.faults.push({ x: m[0], z: m[1], dx: (lip.x - m[0]) / l, dz: (lip.z - m[1]) / l, off: 2.4, throw: 0.95 });
  }
  // every hard bed makes a low step in the ground where it comes out, every clay a hollow
  {
    const add = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      const x = px(k % G),
        z = px((k / G) | 0);
      if (u[k] < 14) continue;
      add[k] = (firm(lieIn(story, x, h[k] + lifted[k], z)) - 0.62) * 1.5 * sstep(14, 26, u[k]);
    }
    const near = streams.flatMap((o) => o.filter((p, i) => i % 4 === 0));
    for (let k = 0; k < n; k++) {
      h[k] += lifted[k];
      if (!add[k]) continue;
      let d = 1e9;
      const x = px(k % G),
        z = px((k / G) | 0);
      for (const p of near) d = Math.min(d, (p.x - x) ** 2 + (p.z - z) ** 2);
      h[k] += add[k] * sstep(3, 11, Math.sqrt(d));
    }
  }

  // ---- what is carved is kept as a difference to the plain land, on half-metre squares ----
  const M = 960,
    D = new Float32Array(M * M),
    GD = new Float32Array(M * M).fill(60), // metres from the nearest canyon's wall, below 0 inside
    ST = new Float32Array(M * M).fill(99), // metres from bare rock, 0 on it
    SD = new Float32Array(M * M).fill(30),
    SY = new Float32Array(M * M),
    qx = (i) => (i + 0.5) * 0.5 - H;
  for (let j = 0; j < M; j++)
    for (let i = 0; i < M; i++) {
      const x = qx(i),
        z = qx(j),
        U = inl(x, z);
      D[j * M + i] = U < 3 ? 0 : (at(h, x, z) - at(r0, x, z)) * sstep(3, 9, U);
    }
  const now = (x, z) => {
    const i = clamp((x + H) * 2 - 0.5, 0, M - 1.001),
      j = clamp((z + H) * 2 - 0.5, 0, M - 1.001),
      a = i | 0,
      b = j | 0,
      f = i - a,
      g = j - b,
      k = b * M + a;
    return raw(x, z) + lerp(lerp(D[k], D[k + 1], f), lerp(D[k + M], D[k + M + 1], f), g);
  };
  const each = (x, z, R, f) => {
    for (let j = Math.max(0, Math.floor((z - R + H) * 2)); j <= Math.min(M - 1, (z + R + H) * 2); j++)
      for (let i = Math.max(0, Math.floor((x - R + H) * 2)); i <= Math.min(M - 1, (x + R + H) * 2); i++) {
        const X = qx(i),
          Z = qx(j),
          d = Math.hypot(X - x, Z - z);
        if (d < R) f(j * M + i, d, X, Z);
      }
  };

  // ---- the canyons' outlines ----
  for (const [x, z, w] of canyons.flatMap((c) => c.pts))
    each(x, z, w + 9, (k, d) => {
      const k2 = 0.7,
        e = d - w,
        h2 = Math.max(k2 - Math.abs(GD[k] - e), 0) / k2;
      GD[k] = Math.min(GD[k], e) - h2 * h2 * k2 * 0.05;
    });
  const wall = (x, z) => {
    const i = clamp((x + H) * 2 - 0.5, 0, M - 1.001),
      j = clamp((z + H) * 2 - 0.5, 0, M - 1.001),
      a = i | 0,
      b = j | 0,
      k = b * M + a;
    return lerp(lerp(GD[k], GD[k + 1], i - a), lerp(GD[k + M], GD[k + M + 1], i - a), j - b);
  };

  // ---- hard rock comes to the surface in places along the shore; the hardest of them makes a headland, and the sea has hollowed it ----
  const off = (x) => Math.min(...streams.map((s) => Math.abs(x - s[0].x))),
    hard = (x) =>
      sstep(-0.1, 0.42, noise2(x * 0.043 + 70, 3.3) + 0.25 * noise2(x * 0.13, 9)) *
      sstep(5, 12, off(x)) *
      sstep(3.5, 9, Math.abs(x));
  // where it is hard the waves have planed it down to a shelf, just above the water: it dips under the beach on one side and breaks off on the other
  const shelfAt = (x, z) => {
    const U = z - shoreZ(x),
      w = noise2(x * 0.11 + 20, z * 0.11) * 0.35;
    return sstep(0.5, 0.72, hard(x) + w) * sstep(-8.5, -6, U + w * 7) * (1 - sstep(5, 7.5, U + w * 5));
  };
  const shelf = (x, z) => {
    if (Math.abs(z - shoreZ(x)) > 11) return -99;
    const m = shelfAt(x, z);
    if (m < 0.03) return -99;
    let y = 0.2 + 0.03 * (z - shoreZ(x)) - 1.3 * (1 - m);
    for (const p of pools) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d > p.r * 1.5) continue;
      const e = d / p.r + noise2(x * 1.7 + p.x, z * 1.7) * 0.22;
      if (e < 1) y = Math.min(y, p.y + 0.03 - p.d * (1 - e * e * e));
    }
    return y;
  };
  const pools = [];
  let cave = null;
  {
    let b = -1;
    for (let x = -66; x <= 66; x += 0.5) {
      const v =
        (hard(x) + 0.22 * r()) * sstep(18, 26, Math.abs(x)) * (1 - sstep(50, 64, Math.abs(x))) * sstep(12, 20, off(x));
      if (v > b) {
        b = v;
        cave = { x, z: shoreZ(x) + 6.2 };
      }
    }
  }
  {
    const e = 0.5,
      t = (shoreZ(cave.x + e) - shoreZ(cave.x - e)) / (2 * e);
    cave.yaw = Math.atan2(-t, 1) + (r() - 0.5) * 0.5;
    const fx = Math.sin(cave.yaw),
      fz = Math.cos(cave.yaw);
    each(cave.x + fx * 3.4, cave.z + fz * 3.4, 9, (k, d, X, Z) => {
      const back = (X - cave.x) * fx + (Z - cave.z) * fz,
        side = Math.abs((X - cave.x) * fz - (Z - cave.z) * fx);
      D[k] +=
        2.5 *
        Math.pow(1 - sstep(0, 9, d), 1.2) *
        Math.max(sstep(3.9, 5.8, back), 0.8 * sstep(2.1, 3.6, side) * sstep(-0.8, 1.8, back));
    });
  }

  // ---- the lava came up in one place and ran along the shore. There it lies thickest and has cooled slowest: tall, wide columns; further off it is thin and
  // finely split. What the sea has left of it: the first piece, where it came up, is near enough to be seen from where you arrive ----
  const lava = [];
  for (let q = 0; q < 4; q++) {
    let b = 0.42,
      X = null;
    for (let x = -186; x <= 186; x += 0.5) {
      const X0 = Math.abs(x),
        v =
          (hard(x) + 0.15 * r2()) *
          (q ? sstep(62, 74, X0) : sstep(13, 19, X0) * (1 - sstep(30, 50, X0))) *
          sstep(20, 28, Math.abs(x - cave.x)) *
          sstep(11, 15, off(x)) *
          (lava.every((o) => Math.abs(o.x - x) > 48) ? 1 : 0);
      if (v > b) {
        b = v;
        X = x;
      }
    }
    if (X === null) continue;
    const a = q ? 6 + 4 * r2() : 8.6,
      far = q ? Math.abs(X - lava[0].x) : 0;
    lava.push({
      x: X,
      z: shoreZ(X) + 1.5,
      yaw: Math.atan2(-(shoreZ(X + 1) - shoreZ(X - 1)) / 2, 1),
      a,
      b: q ? 6.5 + 2.5 * r2() : 9.2,
      h: 4.7 - 1.9 * sstep(20, 220, far),
      step: 0.6 - 0.17 * sstep(20, 220, far),
      seed: (r2() * 1e6) | 0,
    });
  }
  // nothing grows on rock and nothing is strewn there
  const bare = (x, z, R) =>
    each(x, z, R + 8, (k, d) => {
      ST[k] = Math.min(ST[k], Math.max(0, d - R));
    });
  for (let k = 0; k < M * M; k++) if (GD[k] < 12) ST[k] = GD[k] < -0.3 ? -0.3 - GD[k] : Math.max(0, GD[k] - 2.4);
  for (const o of lava)
    each(o.x, o.z, Math.max(o.a, o.b) + 8, (k, d, X, Z) => {
      const c = Math.cos(o.yaw),
        s = Math.sin(o.yaw),
        q = Math.hypot(((X - o.x) * c - (Z - o.z) * s) / o.a, ((X - o.x) * s + (Z - o.z) * c) / o.b);
      ST[k] = Math.min(ST[k], Math.max(0, q - 1.04) * Math.min(o.a, o.b));
    });

  // the flow goes on under the hill: on the land side earth lies over it, and only the sea's side is laid bare
  for (const o of lava)
    each(o.x, o.z, o.a + 15, (k, d, X, Z) => {
      const c = Math.cos(o.yaw),
        s = Math.sin(o.yaw),
        a = (X - o.x) * c - (Z - o.z) * s,
        b = (X - o.x) * s + (Z - o.z) * c,
        w =
          sstep(o.b * 0.1, o.b * 0.75, b) *
          (1 - sstep(o.b + 1, o.b + 14, b)) *
          (1 - sstep(o.a * 0.35, o.a + 7, Math.abs(a)));
      D[k] += Math.max(0, o.h * 0.72 - now(X, Z)) * w * sstep(4, 12, inl(X, Z));
    });

  // ---- the clearing: level, dry enough to sit, a short walk inland ----
  const circle = { x: 0, z: 0 };
  {
    let b = 1e9;
    for (let i = 0; i < 1500; i++) {
      const a = (r() - 0.5) * 2.4,
        d = 17 + r() * 18,
        x = Math.sin(a) * d,
        z = Math.cos(a) * d;
      if (stream.some((p) => Math.hypot(p.x - x, p.z - z) < 9.5) || inl(x, z) < 24) continue;
      let lo = 1e9,
        hi = -1e9;
      for (let q = 0; q < 12; q++) {
        const v = now(x + Math.cos(q * 0.524) * 6, z + Math.sin(q * 0.524) * 6);
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
      const c = hi - lo + Math.abs(d - 26) * 0.03 + r() * 0.1;
      if (c < b) {
        b = c;
        circle.x = x;
        circle.z = z;
      }
    }
    let m = 0;
    for (let q = 0; q < 16; q++)
      m += now(circle.x + Math.cos(q * 0.3927) * 5, circle.z + Math.sin(q * 0.3927) * 5) / 16;
    each(circle.x, circle.z, 11.2, (k, d, X, Z) => {
      D[k] += (m - now(X, Z)) * 0.88 * (1 - sstep(6.2, 11.2, d));
    });
  }

  // ---- places to rest, far apart: level ground deep in the wood. Paths will find them ----
  const rests = [];
  for (let q = 0; q < 7; q++) {
    let b = 1e9,
      s = null;
    for (let i = 0; i < 1600; i++) {
      const a = r() * 6.28318,
        d = 60 + r() * 118,
        x = Math.cos(a) * d,
        z = 4 + Math.sin(a) * d;
      if (
        inl(x, z) < 26 ||
        Math.hypot(x - circle.x, z - circle.z) < 55 ||
        rests.some((p) => Math.hypot(p.x - x, p.z - z) < 58) ||
        stream.some((p) => Math.hypot(p.x - x, p.z - z) < 8.5) ||
        wall(x, z) < 9
      )
        continue;
      let lo = 1e9,
        hi = -1e9;
      for (let k = 0; k < 8; k++) {
        const v = now(x + Math.cos(k * 0.785) * 5, z + Math.sin(k * 0.785) * 5);
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
      const c = hi - lo + r() * 0.25;
      if (c < b) {
        b = c;
        s = { x, z, r: 4.6 + r() * 1.6 };
      }
    }
    if (s) {
      rests.push(s);
      const m = now(s.x, s.z);
      each(s.x, s.z, 9, (k, d, X, Z) => {
        D[k] += (m - now(X, Z)) * 0.7 * (1 - sstep(4, 9, d));
      });
    }
  }

  // ---- the streams' beds and banks ----
  const SOIL = 2.2; // the earth begins this far behind the wall, so that no hollow in the rock ever reaches it
  const TOP = new Float32Array(D); // the land as it was before the canyon: what its rim still looks like
  const beds = (S, lo, hi, out, mine) => {
    const B = new Int32Array(M * M).fill(-1),
      Q = new Float32Array(M * M).fill(30);
    for (let i = lo; i <= hi; i++)
      each(S[i].x, S[i].z, S[i].w + 4, (k, d) => {
        if (d < Q[k] || B[k] < 0) {
          Q[k] = d;
          B[k] = i;
        }
      });
    for (let k = 0; k < M * M; k++) {
      if (B[k] < 0) continue;
      const i = B[k],
        X = qx(k % M),
        Z = qx((k / M) | 0),
        a = S[Math.max(lo, i - 1)],
        b = S[Math.min(hi, i + 1)],
        l2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2 || 1,
        t = clamp(((X - a.x) * (b.x - a.x) + (Z - a.z) * (b.z - a.z)) / l2, 0, 1),
        d = Math.hypot(X - lerp(a.x, b.x, t), Z - lerp(a.z, b.z, t)),
        w = lerp(a.w, b.w, t),
        y = lerp(a.y, b.y, t),
        dp = lerp(a.d, b.d, t);
      if (d - w < SD[k] && mine(k)) {
        SD[k] = d - w;
        SY[k] = y;
      }
      const U = inl(X, Z);
      if (U < 1) continue;
      const land = raw(X, Z) + out[k],
        q = d / w,
        bed = q < 1 ? y - dp * (1 - q * q) : y + (d - w) * 0.35;
      let v = lerp(bed, land, sstep(w * 0.9, w + 2.4, d));
      if (d > w && d < w + 3) v = Math.max(v, y + 0.1 * sstep(w, w + 0.7, d));
      out[k] = v - raw(X, Z);
    }
  };
  const inside = (k) => GD[k] < SOIL;
  for (const S of streams) if (!canyons.some((c) => c.S === S)) beds(S, 0, S.length - 1, D, () => true);
  // above the falls a stream has its bed on the block; below them in the canyon, whose floor is what the water has left lying
  TOP.set(D);
  for (const { S, i: I } of canyons) beds(S, I, S.length - 1, TOP, (k) => !inside(k));
  D.set(TOP);
  for (let k = 0; k < M * M; k++)
    if (inside(k)) {
      const X = qx(k % M),
        Z = qx((k / M) | 0);
      let y = 0,
        d = 1e9;
      for (const { S, i: I } of canyons)
        for (let i = I - 92; i < I; i += 2) {
          const e = (S[i].x - X) ** 2 + (S[i].z - Z) ** 2;
          if (e < d) {
            d = e;
            y = S[i].y;
          }
        }
      D[k] = Math.min(TOP[k] + raw(X, Z), y + 0.32 + noise2(X * 0.6, Z * 0.6 + 8) * 0.22) - raw(X, Z);
    }
  {
    const keep = new Float32Array(D);
    for (const { S, i: I } of canyons) beds(S, 0, I - 1, D, (k) => inside(k) || GD[k] > 20);
    for (let k = 0; k < M * M; k++) if (GD[k] >= SOIL && GD[k] < 12) D[k] = keep[k];
  }

  // ---- the dyke the lava came up through: a wall of basalt, a good metre thick, from under the first flow inland and on into the scarp. It fills the
  // second fault. In the sand of the shore it stands out, elsewhere the soil hides most of it ----
  let dyke = null;
  if (lava.length) {
    const o = lava[0];
    let b = -1e9;
    for (let t = -0.7; t <= 0.7; t += 0.05) {
      const dx = Math.sin(t),
        dz = Math.cos(t);
      let d = 1e9;
      for (let s = 8; s < 78; s += 2) {
        const x = o.x + dx * s,
          z = o.z + dz * s;
        d = Math.min(d, Math.hypot(x - circle.x, z - circle.z) - 11);
        for (const p of stream) if (Math.abs(p.x - x) < 24) d = Math.min(d, Math.hypot(p.x - x, p.z - z) - 5);
      }
      const v = Math.min(d, 9) - Math.abs(t) * 3;
      if (v > b) {
        b = v;
        dyke = { x: o.x, z: o.z, dx, dz };
      }
    }
    let L = 30;
    while (L < 110 && dyke.z + dyke.dz * L < front(dyke.x + dyke.dx * L) + 9) L++;
    dyke.len = L;
    dyke.w = 1.35;
    dyke.from = -(o.b + 13);
    // how far it stands out of the ground, t metres along. Long stretches lie under the soil; where it shows, it rises and ends abruptly
    dyke.out = (t) => {
      const v =
        noise2(t * 0.09 + 40, 7) +
        0.4 * Math.exp(-(((t - 13) / 8) ** 2)) +
        0.34 * sstep(L - 26, L - 14, t) +
        (t < -o.b ? 0.4 : 0);
      return v < 0.12 ? -0.6 : 0.3 + 1.15 * sstep(0.12, 0.5, v) * (0.55 + 0.9 * Math.abs(noise2(t * 0.23, 3)) * 2);
    };
    story.faults.push({ x: dyke.x, z: dyke.z, dx: dyke.dx, dz: dyke.dz, off: 0, throw: -0.65 });
    for (let t = dyke.from; t < L; t += 0.5)
      if (dyke.out(t) > 0)
        each(
          dyke.x + dyke.dx * t,
          dyke.z + dyke.dz * t,
          6,
          (k, d) => (ST[k] = Math.min(ST[k], Math.max(0, d - 0.7) * 1.9)),
        );
  }

  // earth has crept down against it, more on the uphill side
  if (dyke) {
    const add = new Float32Array(M * M);
    for (let t = dyke.from; t < dyke.len - 12; t += 0.5) {
      const y = dyke.out(t);
      if (y < 0) continue;
      each(dyke.x + dyke.dx * t, dyke.z + dyke.dz * t, 4.5, (k, d, X, Z) => {
        if (inl(X, Z) < 7) return;
        const e = (X - dyke.x) * dyke.dz - (Z - dyke.z) * dyke.dx;
        add[k] = Math.max(add[k], y * (1 - sstep(0.4, 4.3, d)) * (0.34 + 0.22 * noise2(t * 0.2, e > 0 ? 5 : 11) * 2));
      });
    }
    for (let k = 0; k < M * M; k++) if (add[k]) D[k] += add[k];
  }

  // ---- where the bedrock comes out of the ground. Nothing stands there on its own: at the shore a ridge of hard rock runs on into the sea, and the
  // further out, the less the waves have left of it: cliff, arch, stack, reef. Inland a slope has worn back until the rock behind it shows ----
  const crops = [];
  {
    const J = 0.47, // the land's joints: ridges follow them (strata.js)
      put = (o) => {
        const c = Math.cos(o.yaw),
          s = Math.sin(o.yaw);
        crops.push(o);
        each(o.x, o.z, Math.hypot(o.a, o.b) + 9, (k, d, X, Z) => {
          const a = (X - o.x) * c + (Z - o.z) * s,
            b = -(X - o.x) * s + (Z - o.z) * c,
            // the back of a face lies under earth, and the wood goes on over it
            q = Math.hypot(
              Math.max(0, Math.abs(a) - o.a) * (o.sea || o.stack ? 1 : 2.2),
              Math.max(0, (o.sea || o.stack ? Math.abs(b) : b > 0 ? b + o.b * 0.65 : -b) - o.b),
            );
          ST[k] = Math.min(ST[k], o.sea || o.stack || b < -o.b * 0.4 ? q : q * 2.6);
        });
      };
    // ridges at the shore: the first within sight of where you arrive
    for (let q = 0; q < 4; q++) {
      let b = 0.12,
        X = null;
      for (let x = -170; x <= 170; x += 0.5) {
        const e = Math.abs(x),
          v =
            (hard(x) + 0.3 * r2()) *
            (q ? sstep(55, 68, e) : sstep(20, 27, e) * (1 - sstep(48, 74, e))) *
            sstep(9, 14, off(x)) *
            sstep(12, 18, Math.abs(x - cave.x)) *
            (lava.every((o) => Math.abs(o.x - x) > o.a + 8) ? 1 : 0) *
            (crops.every((o) => Math.abs(o.x - x) > 46) ? 1 : 0);
        if (v > b) {
          b = v;
          X = x;
        }
      }
      if (X === null) continue;
      const a = 15 + 5 * r2(),
        // out to sea along whichever set of joints runs that way
        yaw = J + 1.46 - Math.PI + (r2() - 0.5) * 0.16,
        z = shoreZ(X) - a * 0.52;
      put({
        x: X + Math.cos(yaw) * a * 0.52,
        z,
        yaw,
        a,
        b: 4 + 1.6 * r2(),
        top: 5.2 + 2.6 * r2(),
        sea: true,
        seed: (r2() * 1e6) | 0,
      });
    }
    // inland: where the land falls away most steeply within a few steps, first of all at the brow of the block the streams have cut
    for (let q = 0; q < 12; q++) {
      let b = 1.1,
        t = null;
      for (let i = 0; i < 1500; i++) {
        const w = r2() * 6.28318,
          d = 38 + r2() * 145,
          // most of them along the scarp; the first where the dyke goes into it, so that you can see what the heat has done
          at =
            q || !dyke
              ? null
              : [
                  dyke.x + dyke.dx * (dyke.len - 9) + (r2() - 0.5) * 5,
                  dyke.z + dyke.dz * (dyke.len - 9) + (r2() - 0.5) * 8,
                ],
          X0 = (r2() - 0.5) * 350,
          x = at ? at[0] : q < 10 ? X0 : Math.cos(w) * d,
          z = at ? at[1] : q < 10 ? front(X0) + (r2() - 0.5) * 9 : 6 + Math.sin(w) * d,
          a = 6.5 + 4.5 * r2();
        if (
          inl(x, z) < 22 ||
          Math.hypot(x - circle.x, z - circle.z) < 13 + a ||
          rests.some((p) => Math.hypot(p.x - x, p.z - z) < 8 + a) ||
          stream.some((p) => Math.hypot(p.x - x, p.z - z) < 3 + a * 0.8) ||
          wall(x, z) < a + 3 ||
          crops.some((o) => Math.hypot(o.x - x, o.z - z) < 27)
        )
          continue;
        const gx = (now(x + 5, z) - now(x - 5, z)) / 10,
          gz = (now(x, z + 5) - now(x, z - 5)) / 10,
          g = Math.hypot(gx, gz),
          v = g * 10 + 0.6 * r2();
        if (v > b) {
          b = v;
          // along the slope; +b looks uphill
          t = { x, z, a, yaw: Math.atan2(gz, gx) - Math.PI / 2, g };
        }
      }
      if (!t) continue;
      const half = 4.2 + 1.6 * r2(),
        up = now(t.x - Math.sin(t.yaw) * half, t.z + Math.cos(t.yaw) * half);
      put({ ...t, b: half, top: up + 0.5 + 1.1 * r2(), up, sea: false, seed: (r2() * 1e6) | 0 });
    }
    // as the scarp wore back it left pieces of itself standing: in front of it lone stacks that still carry a slab of the cap on a neck of clay, up on the
    // plain, near the edge, heaps of what lay over the cap
    for (let q = 0; q < 5; q++) {
      const low = q < 3;
      let b = -1,
        t = null;
      for (let i = 0; i < 900; i++) {
        const x = (r2() - 0.5) * 320,
          z = front(x) + (low ? -9 - 13 * r2() : 9 + 34 * r2()),
          a = low ? 3.6 + 3 * r2() : 3 + 3.4 * r2();
        if (
          inl(x, z) < 24 ||
          Math.hypot(x - circle.x, z - circle.z) < 15 ||
          rests.some((p) => Math.hypot(p.x - x, p.z - z) < 10) ||
          stream.some((p) => Math.hypot(p.x - x, p.z - z) < a + 5) ||
          wall(x, z) < a + 5 ||
          crops.some((o) => Math.hypot(o.x - x, o.z - z) < o.a + a + 6) ||
          (dyke && Math.abs((x - dyke.x) * dyke.dz - (z - dyke.z) * dyke.dx) < a + 4)
        )
          continue;
        const y = now(x, z),
          up = y + CAP - lieIn(story, x, y, z), // where the top of the cap lay here
          v = r2() + (low ? sstep(4, 6, up - y) * (1 - sstep(7.4, 8.6, up - y)) * 2 : 0);
        if (low && (up - y < 3.6 || up - y > 8)) continue;
        if (v > b) {
          b = v;
          t = {
            x,
            z,
            a,
            b: 1.9 + 1.3 * r2(),
            yaw: J + (r2() < 0.5 ? 0 : 1.46),
            top: low ? up + 0.25 : y + 2.6 + 1.5 * r2(),
            y,
          };
        }
      }
      if (t) put({ ...t, stack: low ? 1 : 2, sea: false, seed: (r2() * 1e6) | 0 });
    }
    // the ground takes part in it: behind a ridge or a brow it is held up by the rock, before it lies what has come down
    for (const o of crops) {
      const c = Math.cos(o.yaw),
        s = Math.sin(o.yaw),
        add = [];
      each(o.x, o.z, o.a + 14, (k, d, X, Z) => {
        const a = (X - o.x) * c + (Z - o.z) * s,
          b = -(X - o.x) * s + (Z - o.z) * c,
          y = now(X, Z);
        if (o.stack) return;
        if (o.sea) {
          const U = inl(X, Z),
            w = (1 - sstep(o.b * 0.5, o.b + 6, Math.abs(b))) * sstep(3, 9, U) * (1 - sstep(10, 26, U));
          if (w > 0) add.push(k, Math.max(0, lerp(1.1, o.top * 0.62, sstep(5, 13, U)) - y) * w * 0.7);
          return;
        }
        const end = 1 - sstep(o.a * 0.55, o.a + 5, Math.abs(a)),
          back = end * sstep(-o.b * 0.35, o.b * 0.5, b) * (1 - sstep(o.b + 3, o.b + 15, b)),
          scree = end * (1 - sstep(0, 5.5, -b - o.b + 1.2)) * (1 - sstep(-o.b, -o.b * 0.3, b));
        add.push(k, Math.max(0, o.top - 0.25 - y) * back * 0.92 + 0.75 * scree * scree);
      });
      for (let i = 0; i < add.length; i += 2) D[add[i]] += add[i + 1] * sstep(5, 11, GD[add[i]]); // but it never slides into a canyon
      o.y = now(o.x, o.z);
    }
  }

  // ---- the path: the easiest walk from the sea to the clearing ----
  const cost = new Float32Array(n);
  const at2 = (A, x, z) => A[clamp(Math.floor((z + H) * 2), 0, M - 1) * M + clamp(Math.floor((x + H) * 2), 0, M - 1)];
  const stone = (x, z) => ST[clamp(Math.floor((z + H) * 2), 0, M - 1) * M + clamp(Math.floor((x + H) * 2), 0, M - 1)];
  const sd = (x, z) => SD[clamp(Math.floor((z + H) * 2), 0, M - 1) * M + clamp(Math.floor((x + H) * 2), 0, M - 1)];
  const path = [],
    paths = [path];
  {
    const K = (x, z) => clamp(Math.floor(z + H), 0, G - 1) * G + clamp(Math.floor(x + H), 0, G - 1);
    for (let j = 1; j < G - 1; j++)
      for (let i = 1; i < G - 1; i++) {
        const x = px(i),
          z = px(j),
          s = Math.hypot(now(x + 1, z) - now(x - 1, z), now(x, z + 1) - now(x, z - 1)) / 2;
        cost[j * G + i] =
          1 +
          s * s * 45 +
          (noise2(x * 0.13 + 5, z * 0.13) + 0.5) * 1.3 +
          (sd(x, z) < 0.5 ? 5 : 0) +
          (inl(x, z) < 9 ? 6 : 0) +
          (wall(x, z) > 12 && stone(x, z) < 1.2 ? 40 : 0);
        if (dyke && Math.abs((x - dyke.x) * dyke.dz - (z - dyke.z) * dyke.dx) < 1.6) {
          const t = (x - dyke.x) * dyke.dx + (z - dyke.z) * dyke.dz;
          if (t > dyke.from && t < dyke.len && dyke.out(t) > 0.3) cost[j * G + i] = 0;
        }
        // nor through a face or over its back
        for (const o of crops) {
          const c = Math.cos(o.yaw),
            e = Math.sin(o.yaw);
          if (
            Math.abs((x - o.x) * c + (z - o.z) * e) < o.a + 1.5 &&
            Math.abs(-(x - o.x) * e + (z - o.z) * c) < o.b + 1.5
          )
            cost[j * G + i] = 0;
        }
        if (wall(x, z) > -0.5 && wall(x, z) < 3 && at2(TOP, x, z) - at2(D, x, z) + (wall(x, z) > 1 ? 1 : 0) > 1.2)
          cost[j * G + i] = 0; // no way up a cliff
      }
    // the cheapest way from any of these cells to the goal
    const route = (from, goal) => {
      const dist = new Float32Array(n).fill(1e9),
        prev = new Int32Array(n).fill(-1),
        hq = [];
      const push = (d, k) => {
          let c = hq.push([d, k]) - 1;
          while (c) {
            const p = (c - 1) >> 1;
            if (hq[p][0] <= hq[c][0]) break;
            [hq[p], hq[c]] = [hq[c], hq[p]];
            c = p;
          }
        },
        pop = () => {
          const o = hq[0],
            e = hq.pop();
          if (hq.length) {
            hq[0] = e;
            let c = 0;
            for (;;) {
              let q = c * 2 + 1;
              if (q >= hq.length) break;
              if (q + 1 < hq.length && hq[q + 1][0] < hq[q][0]) q++;
              if (hq[q][0] >= hq[c][0]) break;
              [hq[q], hq[c]] = [hq[c], hq[q]];
              c = q;
            }
          }
          return o;
        };
      for (const k of from) {
        dist[k] = 0;
        push(0, k);
      }
      while (hq.length) {
        const [m, k] = pop();
        if (m > dist[k]) continue;
        if (k === goal) break;
        for (let b = -1; b < 2; b++)
          for (let a = -1; a < 2; a++) {
            if (!a && !b) continue;
            const q = k + b * G + a;
            if (!cost[q]) continue;
            const e = Math.fround(m + (cost[k] + cost[q]) * 0.5 * (a && b ? 1.414 : 1));
            if (e < dist[q]) {
              dist[q] = e;
              prev[q] = k;
              push(e, q);
            }
          }
      }
      const L = [];
      for (let k = goal; k >= 0; k = prev[k]) L.push([px(k % G), px((k / G) | 0)]);
      return L.reverse();
    };
    const ease = (L) => even(soft(soft(L.filter((p, i) => i % 3 === 0 || i === L.length - 1))), 0.5);
    {
      const L = route([K(0, 1)], K(circle.x, circle.z));
      L[0] = [0, 1];
      L[L.length - 1] = [circle.x, circle.z];
      path.push(...ease(L));
    }
    // two go to every canyon: one up through it to the basin under the falls, one round and up to where the water goes over the edge
    const views = canyons.flatMap(({ lip, pool }) => [
      { x: pool.x + lip.dz * (pool.r - 1.5) + lip.dx * 1.5, z: pool.z - lip.dx * (pool.r - 1.5) + lip.dz * 1.5 },
      // on whichever bank is further from the canyon's next bend
      [4.8, -4.8]
        .map((e) => ({ x: lip.x - lip.dx * 1.6 + lip.dz * e, z: lip.z - lip.dz * 1.6 - lip.dx * e }))
        .sort((a, b) => wall(b.x, b.z) - wall(a.x, a.z))[0],
    ]);
    // from there others branch off to the places to rest, each leaving the ways that are already there where it is easiest
    const trodden = new Set(path.filter((p) => Math.hypot(p[0], p[1]) > 9).map((p) => K(p[0], p[1])));
    for (const s of [...views, ...rests].sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))) {
      const L = route(trodden, K(s.x, s.z));
      if (L.length < 6) continue;
      L[L.length - 1] = [s.x, s.z];
      const E = ease(L);
      paths.push(E);
      for (const p of E) trodden.add(K(p[0], p[1]));
    }
  }
  const PD = new Float32Array(M * M).fill(99);
  for (const p of paths.flat())
    if (Math.hypot(p[0] - circle.x, p[1] - circle.z) > 1)
      each(p[0], p[1], 7, (k, d) => {
        if (d < PD[k]) PD[k] = d;
      });

  // ---- tide pools: basins that stones, turned by the waves, have ground into the shelf; most of them where two joints cross ----
  for (let i = 0; i < 9000 && pools.length < 34; i++) {
    const x = (r() - 0.5) * 390,
      U = -0.6 + r() * 4.8,
      z = shoreZ(x) + U,
      R = 0.4 + r() * r() * 0.8;
    if (
      shelfAt(x, z) < 0.97 ||
      shelf(x, z) < raw(x, z) + 0.05 ||
      Math.hypot(x - cave.x, z - cave.z) < 6 ||
      lava.some((o) => Math.abs(o.x - x) < o.a + 1.5) ||
      pools.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + R + 0.7)
    )
      continue;
    pools.push({ x, z, r: R, y: shelf(x, z) - 0.035, d: 0.16 + R * 0.24, seed: r() });
  }
  // under the shelf the ground lies a little lower than its stone, so that only the stone is seen
  for (let k = 0; k < M * M; k++) {
    const X = qx(k % M),
      Z = qx((k / M) | 0),
      U = inl(X, Z);
    if (U < -2.5 || U > 9) continue;
    const y = shelf(X, Z);
    if (y > -9 && y > raw(X, Z) + D[k] - 0.1) D[k] = y - 0.14 - raw(X, Z);
    if (y > raw(X, Z) + D[k]) ST[k] = 0;
  }

  // ---- and everywhere else: the beds come out of the ground by themselves wherever the earth over them is thin (pile.js) ----
  const EM = new Float32Array(M * M).fill(-1),
    clearOf = (x, z, k) => {
      let c = Math.min(sstep(1.8, 3.6, PD[k]), sstep(1.5, 4, SD[k]), sstep(5, 8, GD[k]), sstep(12, 18, inl(x, z)));
      c = Math.min(c, sstep(9, 12, Math.hypot(x - circle.x, z - circle.z)));
      for (const p of rests) c = Math.min(c, sstep(5, 8, Math.hypot(x - p.x, z - p.z)));
      for (const o of crops) {
        const e = Math.max(
          Math.abs((x - o.x) * Math.cos(o.yaw) + (z - o.z) * Math.sin(o.yaw)) - o.a,
          Math.abs(-(x - o.x) * Math.sin(o.yaw) + (z - o.z) * Math.cos(o.yaw)) - o.b,
        );
        c = Math.min(c, sstep(1, 2.5, e));
      }
      if (dyke) c = Math.min(c, sstep(1.2, 2.5, Math.abs((x - dyke.x) * dyke.dz - (z - dyke.z) * dyke.dx)));
      return c;
    };
  for (let k = 0; k < M * M; k++) {
    const x = qx(k % M),
      z = qx((k / M) | 0);
    if (inl(x, z) < 12 || Math.hypot(x, z) > 196) continue;
    const thin = noise2(x * 0.045 + 60, z * 0.045 + 3) * 0.9 + noise2(x * 0.17, z * 0.17 + 9) * 0.3;
    if (thin < -0.3) continue;
    const y = now(x, z),
      g = Math.hypot(now(x + 1.5, z) - now(x - 1.5, z), now(x, z + 1.5) - now(x, z - 1.5)) / 3,
      c = clearOf(x, z, k);
    EM[k] = c > 0 ? thin - (1 - c) * 1.2 + Math.min(0.42, g * 1.15) : -1;
    if (EM[k] < 0.1) continue;
    const e = emerge(lieIn(story, x, y, z), 0, EM[k]);
    if (e > -0.2) ST[k] = Math.min(ST[k], e > 0 ? 0.6 : 0.6 - e * 9);
  }
  const thinAt = (x, z) => {
    const X = clamp((x + H) * 2 - 0.5, 0, M - 1.001),
      Z = clamp((z + H) * 2 - 0.5, 0, M - 1.001),
      i = X | 0,
      j = Z | 0,
      k = j * M + i;
    return lerp(lerp(EM[k], EM[k + 1], X - i), lerp(EM[k + M], EM[k + M + 1], X - i), Z - j);
  };

  // smooth between the squares: a quadratic B-spline, so slopes have no creases
  const bs = (A, x, z) => {
    const X = clamp((x + H) * 2 - 0.5, 1, M - 2.001),
      Z = clamp((z + H) * 2 - 0.5, 1, M - 2.001),
      i = Math.round(X),
      j = Math.round(Z),
      f = X - i,
      g = Z - j,
      a0 = 0.5 * (0.5 - f) ** 2,
      a1 = 0.75 - f * f,
      a2 = 0.5 * (0.5 + f) ** 2,
      b0 = 0.5 * (0.5 - g) ** 2,
      b1 = 0.75 - g * g,
      b2 = 0.5 * (0.5 + g) ** 2,
      k = j * M + i;
    return (
      b0 * (a0 * A[k - M - 1] + a1 * A[k - M] + a2 * A[k - M + 1]) +
      b1 * (a0 * A[k - 1] + a1 * A[k] + a2 * A[k + 1]) +
      b2 * (a0 * A[k + M - 1] + a1 * A[k + M] + a2 * A[k + M + 1])
    );
  };
  const near = (A, x, z) => A[clamp(Math.floor((z + H) * 2), 0, M - 1) * M + clamp(Math.floor((x + H) * 2), 0, M - 1)];
  return {
    D: (x, z) => bs(D, x, z),
    bank: (x, z) => near(SD, x, z),
    level: (x, z) => near(SY, x, z),
    onPath: (x, z) => near(PD, x, z),
    drain: (x, z) => at(acc, x, z),
    lift: (x, z) => at(lifted, x, z),
    top: (x, z) => bs(TOP, x, z),
    wall,
    stone,
    canyons,
    lava,
    crops,
    story,
    dyke,
    front,
    shelf,
    thinAt,
    hard,
    stream,
    streams,
    cave,
    circle,
    rests,
    path,
    paths,
    pools,
  };
}
