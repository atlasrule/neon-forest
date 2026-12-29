// The bones under the forest. One pile of beds, hard and soft, lies under the whole land; what you see of it depends on who has been at work there.
// A stream has sawn canyons into it, waves have left stacks and arches, wind towers with a cap, rain blades; and where lava cooled it has split into columns.
// Nothing here is placed by hand: where each of them lies, the land decides (land.js), and what it looks like follows from its own seed.
import * as THREE from 'three';
import { noise3 } from './sculpt.js';
import { mat, soften } from './glsl.js';
import { rockMaterial } from './flora.js';
import { rng, clamp, lerp, sstep, noise2, height, rimAt, LAND, Field } from './world.js';

const hash = (i) => {
    const s = Math.sin(i * 127.1 + 11.7) * 43758.5453;
    return s - Math.floor(s);
  },
  smax = (a, b, k) => {
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.max(a, b) + h * h * k * 0.25;
  },
  smin = (a, b, k) => -smax(-a, -b, k);

// ================= the beds =================
// How far the rock reaches out at a place: every bed has its own hardness and breaks along its own joints, and in it lie thinner ones. They dip a little, and run on
// through everything: the bed you see in the canyon you will find again in a tower out at sea
function bedding(x, y, z) {
  const Y = y + 0.05 * x - 0.035 * z + noise3(x * 0.1, y * 0.08, z * 0.1) * 0.8,
    q = Y / 0.92,
    i = Math.floor(q),
    f = q - i,
    e = sstep(0, 0.11, f),
    a = hash(i),
    b = hash(i - 1),
    j = noise2(x * 0.43 + i * 3.7, z * 0.43 + i * 1.9) * 3,
    jf = Math.floor(j),
    joint = jf + sstep(0.44, 0.56, j - jf),
    q2 = Y / 0.23,
    i2 = Math.floor(q2),
    h2 = hash(i2 + 400);
  return {
    out: (lerp(b, a, e) - 0.5) * 0.95 + joint * 0.27 + (h2 - 0.5) * 0.17 * sstep(0, 0.25, q2 - i2) - 0.14 * (1 - e),
    tone: lerp(b, a, e) * 0.7 + h2 * 0.3,
    deep: (1 - sstep(0.0, 0.25, f)) * 0.5 + clamp(0.5 - a, 0, 0.5) * 0.7,
  };
}

// ================= a skin for any body of rock =================
// f: metres to the surface, below 0 inside · box: [x0, y0, z0, x1, y1, z1] · s: width of a cell · skip(x, z): nothing to find in this column of cells
// bulk: the same body without its roughness, for shadows. One point in every cell the surface passes through, joined to its neighbours
function skin({ f, box, skip, bulk, low = () => -99 }, s, moon) {
  const [x0, y0, z0, x1, y1, z1] = box,
    n = [Math.ceil((x1 - x0) / s), Math.ceil((y1 - y0) / s), Math.ceil((z1 - z0) / s)],
    sy = n[0] + 1,
    sz = sy * (n[1] + 1),
    D = new Float32Array(sz * (n[2] + 1)).fill(1),
    id = new Int32Array(D.length).fill(-1),
    pos = [],
    aA = [],
    idx = [],
    buried = [];
  for (let k = 0; k <= n[2]; k++)
    for (let i = 0; i <= n[0]; i++) {
      const x = x0 + i * s,
        z = z0 + k * s;
      if (skip?.(x, z)) continue;
      const deep = low(x, z) - s;
      for (let j = 0; j <= n[1]; j++) {
        const y = y0 + j * s;
        D[k * sz + j * sy + i] = y < deep ? -1 : f(x, y, z);
      }
    }
  const C = [0, 1, sy, sy + 1, sz, sz + 1, sz + sy, sz + sy + 1],
    E = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
  for (let k = 0; k < n[2]; k++)
    for (let j = 0; j < n[1]; j++)
      for (let i = 0; i < n[0]; i++) {
        const q = k * sz + j * sy + i;
        let X = 0,
          Y = 0,
          Z = 0,
          c = 0;
        for (let e = 0; e < 24; e += 2) {
          const a = E[e],
            b = E[e + 1],
            u = D[q + C[a]],
            v = D[q + C[b]];
          if (u < 0 === v < 0) continue;
          const t = u / (u - v);
          X += (a & 1) + ((b & 1) - (a & 1)) * t;
          Y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          Z += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
          c++;
        }
        if (!c) continue;
        id[q] = pos.length / 3;
        const x = x0 + (i + X / c) * s,
          y = y0 + (j + Y / c) * s,
          z = z0 + (k + Z / c) * s,
          cr = Math.abs(noise3(x * 0.8 + 8, y * 0.5, z * 0.8)),
          B = bedding(x, y, z),
          land = height(x, z);
        pos.push(x, y, z);
        aA.push(clamp(Math.exp(-cr * cr * 500) + B.deep * sstep(1, 2.4, y - land), 0, 1), B.tone, 0, 0);
        buried.push(y < land - 0.45);
      }
  const quad = (a, b, c, d, w) => {
    if (Math.min(a, b, c, d) < 0 || (buried[a] && buried[b] && buried[c] && buried[d])) return;
    w ? idx.push(a, b, c, a, c, d) : idx.push(a, c, b, a, d, c);
  };
  for (let k = 1; k < n[2]; k++)
    for (let j = 1; j < n[1]; j++)
      for (let i = 1; i < n[0]; i++) {
        const q = k * sz + j * sy + i,
          w = D[q] < 0;
        if (w !== D[q + 1] < 0) quad(id[q - sy - sz], id[q - sz], id[q], id[q - sy], w);
        if (w !== D[q + sy] < 0) quad(id[q - 1 - sz], id[q - 1], id[q], id[q - sz], w);
        if (w !== D[q + sz] < 0) quad(id[q - 1 - sy], id[q - sy], id[q], id[q - 1], w);
      }
  // what hangs together with nothing has long since fallen: only the large bodies stay
  {
    const up = Int32Array.from({ length: pos.length / 3 }, (_, i) => i),
      root = (i) => {
        while (up[i] !== i) i = up[i] = up[up[i]];
        return i;
      },
      count = new Map();
    for (let i = 0; i < idx.length; i += 3) {
      const a = root(idx[i]);
      up[root(idx[i + 1])] = a;
      up[root(idx[i + 2])] = a;
    }
    for (let i = 0; i < idx.length; i += 3) count.set(root(idx[i]), (count.get(root(idx[i])) || 0) + 1);
    const least = Math.max(...count.values()) * 0.06;
    let w = 0;
    for (let i = 0; i < idx.length; i += 3)
      if (count.get(root(idx[i])) >= least) {
        idx[w++] = idx[i];
        idx[w++] = idx[i + 1];
        idx[w++] = idx[i + 2];
      }
    idx.length = w;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const N = g.attributes.normal.array;
  // the moon stands still, so what the rock keeps from itself can be followed once and kept
  for (let i = 0; i < pos.length; i += 3) {
    if (N[i] * moon.x + N[i + 1] * moon.y + N[i + 2] * moon.z < -0.3) continue;
    let open = 1;
    for (let t = 0.9; t < 26 && open > 0; t += 0.35 + t * 0.09) {
      const y = pos[i + 1] + N[i + 1] * 0.3 + moon.y * t;
      if (y > y1) break;
      const d = bulk(pos[i] + N[i] * 0.3 + moon.x * t, y, pos[i + 2] + N[i + 2] * 0.3 + moon.z * t);
      open = Math.min(open, 0.6 + (d * 2.2) / (0.5 + t * 0.35));
    }
    aA[(i / 3) * 4 + 3] = 1 - clamp(open, 0, 1);
  }
  return { pos, N, aA, idx };
}
// the triangles for which part(x, z) is c, as a shape of its own around (ox, oz)
function piece({ pos, N, aA, idx }, ox, oz, part) {
  const P = [],
    Q = [],
    A = [],
    I = [],
    m = new Map();
  for (let i = 0; i < idx.length; i += 3) {
    if (part && !part(pos[idx[i] * 3], pos[idx[i] * 3 + 2])) continue;
    for (let e = 0; e < 3; e++) {
      const w = idx[i + e];
      let k = m.get(w);
      if (k === undefined) {
        m.set(w, (k = P.length / 3));
        P.push(pos[w * 3] - ox, pos[w * 3 + 1], pos[w * 3 + 2] - oz);
        Q.push(N[w * 3], N[w * 3 + 1], N[w * 3 + 2]);
        A.push(aA[w * 4], aA[w * 4 + 1], aA[w * 4 + 2], aA[w * 4 + 3]);
      }
      I.push(k);
    }
  }
  return shape(P, Q, A, I);
}
function shape(P, Q, A, I) {
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  o.setAttribute('normal', new THREE.Float32BufferAttribute(Q, 3));
  o.setAttribute('aA', new THREE.Float32BufferAttribute(A, 4));
  o.setIndex(I);
  return o;
}
const FINE = [0.25, 0.5, 1]; // cells of the three levels of detail

// ================= canyons =================
function canyon(G, moon) {
  const FLOOR = G.pool.y - 0.4, // the floor hardly rises on its way in
    pts = G.pts;
  // a boulder that came down one winter and never reached the ground: it is stuck where the walls stand closest
  let W = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const t = (pts.length - 1 - i) * 0.6;
    if (t < 9 || t > 26) continue;
    const [x, z, w] = pts[i],
      n = pts[i + 1];
    if (!W || w < W.w) W = { x, z, w, y: FLOOR + G.up * 0.6, yaw: Math.atan2(n[0] - x, n[1] - z) };
  }
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9,
    y1 = 0;
  for (const [x, z, w] of pts) {
    x0 = Math.min(x0, x - w - 5);
    x1 = Math.max(x1, x + w + 5);
    z0 = Math.min(z0, z - w - 5);
    z1 = Math.max(z1, z + w + 5);
    y1 = Math.max(y1, rimAt(x, z) + 1);
  }
  const H = G.lip.y - FLOOR,
    f = (x, y, z) => {
      const g = LAND.wall(x, z);
      if (g < -2.6 || g > 4.8) return 1;
      const top = rimAt(x, z),
        h = y - FLOOR,
        tall = sstep(0.8, 4, top - FLOOR),
        lip = Math.hypot(x - G.lip.x, z - G.lip.z),
        calm = sstep(0.8, 2.6, lip),
        low = 1 - sstep(1.4, 3, h);
      let out = bedding(x, y, z).out * tall * (1 - 0.7 * low) * (0.25 + 0.75 * calm);
      out += 0.6 * Math.pow(clamp(h / H, 0, 1.2), 1.6) * tall * calm; // it leans in towards the sky
      out += noise3(x * 0.3 + 4, y * 0.12, z * 0.3) * 0.5 * tall * calm + noise3(x * 1.9, y * 2.6, z * 1.9) * 0.09;
      out -= low * (0.25 + 0.4 * noise3(x * 0.7, y * 0.55 + 9, z * 0.7)) * tall; // smooth hollows where the water has worked
      out -= 0.9 * (1 - sstep(1.4, 3.6, lip)) * (1 - sstep(H * 0.55, H * 0.85, h)) * sstep(-1, 0.6, h); // and behind the fall it has gone deepest
      const crown =
        y -
        top -
        (noise2(x * 0.7, z * 0.7) * 0.3 + noise2(x * 2.1, z * 2.1) * 0.08) * calm +
        0.02 +
        0.9 * sstep(2.8, 4.5, g) +
        0.8 * (1 - sstep(0.5, 1.7, top - FLOOR));
      let d = Math.max(smax(-(g + Math.max(out, -1.5)), crown, 0.3), g - 4.7);
      if (W) {
        const dx = x - W.x,
          dz = z - W.z;
        if (Math.abs(dx) < 4.5 && Math.abs(dz) < 4.5) {
          const c = Math.cos(W.yaw),
            s = Math.sin(W.yaw),
            a = dx * c - dz * s,
            b = dx * s + dz * c,
            e = Math.hypot(a / (W.w + 0.15), (y - W.y - 0.12 * a) / 1.15, b / 1.55);
          d = Math.min(
            d,
            (e - 1) * 1.2 + noise3(x * 0.8, y * 0.8, z * 0.8 + 5) * 0.4 + noise3(x * 2.1, y * 2.1, z * 2.1) * 0.1,
          );
        }
      }
      return d;
    },
    near = (x, z) => {
      for (const p of pts) if (Math.abs(p[0] - x) < 11 && Math.abs(p[1] - z) < 11) return true;
      return false;
    },
    body = {
      f,
      box: [x0, FLOOR - 1.3, z0, x1, y1, z1],
      bulk: (x, y, z) => Math.max(-LAND.wall(x, z), y - rimAt(x, z)),
      skip: (x, z) => {
        const g = LAND.wall(x, z);
        return g > 4.8 || (g < -2.6 && (!W || Math.hypot(x - W.x, z - W.z) > 5)) || !near(x, z);
      },
      low: (x, z) => (LAND.wall(x, z) > 2 ? height(x, z) - 0.9 : -99),
    };
  // in pieces, one behind the other, so what is behind you costs nothing
  const CUT = 4,
    a = pts[0],
    b = pts[pts.length - 1],
    l = Math.hypot(b[0] - a[0], b[1] - a[1]),
    dx = (b[0] - a[0]) / l,
    dz = (b[1] - a[1]) / l,
    skins = FINE.map((s) => skin(body, s, moon)),
    parts = Array.from({ length: CUT }, (_, c) => {
      const t = ((c + 0.5) / CUT) * l,
        x = a[0] + dx * t,
        z = a[1] + dz * t,
        mine = (X, Z) => clamp(Math.floor((((X - a[0]) * dx + (Z - a[1]) * dz) / l) * CUT), 0, CUT - 1) === c;
      return { x, z, rad: 15, geos: skins.map((k) => piece(k, x, z, mine)) };
    });
  // the walls as something to bump into, from below and from above
  const walls = [];
  for (const [x, z, w] of pts)
    for (let q = 0; q < 6.28; q += 0.42 / (w + 0.4)) {
      const X = x + Math.cos(q) * (w + 0.45),
        Z = z + Math.sin(q) * (w + 0.45),
        g = LAND.wall(X, Z);
      if (g < 0.2 || g > 0.7 || rimAt(X, Z) - FLOOR < 1.5) continue;
      if (walls.some((o) => Math.hypot(o.pos.x - X, o.pos.z - Z) < 0.4)) continue;
      walls.push({ kind: 'rock', pos: new THREE.Vector3(X, FLOOR, Z), tr: 0.45, h: 9 });
    }
  // where a fern might hold on: along the walls, the nearer to the falling water the likelier
  const r = rng(4711),
    try_ = () => {
      const p = pts[(r() * pts.length) | 0],
        q = r() * 6.28,
        o = p[2] + 0.5 - r() * 1.3,
        x = p[0] + Math.cos(q) * o,
        z = p[1] + Math.sin(q) * o,
        g = LAND.wall(x, z),
        d = Math.hypot(x - G.lip.x, z - G.lip.z);
      if (g < -1.1 || g > 0.5 || d < 1.7 || r() > 0.25 + 0.75 * Math.exp(-d * 0.09)) return null;
      return { x, z, lo: FLOOR + 1, hi: rimAt(x, z) + 0.3, damp: Math.exp(-d * 0.12) };
    };
  return { parts, walls, ledges: ledges(f, try_, 6000, 130, r) };
}
// rock below, air above
function ledges(f, try_, tries, most, r) {
  const L = [];
  for (let i = 0; i < tries && L.length < most; i++) {
    const t = try_();
    if (!t || t.hi - t.lo < 1.5) continue;
    const { x, z } = t;
    let y = lerp(t.lo + 0.3, t.hi, r());
    if (f(x, y, z) < 0) continue;
    for (; y > t.lo; y -= 0.1)
      if (f(x, y, z) < 0) {
        const e = 0.2,
          nx = f(x + e, y, z) - f(x - e, y, z),
          ny = f(x, y + e, z) - f(x, y - e, z),
          nz = f(x, y, z + e) - f(x, y, z - e),
          l = Math.hypot(nx, ny, nz) || 1;
        if (ny / l > 0.35 && !L.some((o) => Math.hypot(o.x - x, o.y - y, o.z - z) < 0.5))
          L.push({ x, y, z, nx: nx / l, nz: nz / l, s: 0.28 + 0.6 * r() * (0.4 + 0.6 * t.damp) });
        break;
      }
  }
  return L;
}

// ================= stacks, arches, towers and blades =================
// The same thing at different ages. A block is divided by its joints into pillars; how far apart those are, how high each still stands, and where the attack comes from
// (from below, all round, or from above) makes one or the other of it
function tower(T, moon) {
  const r = rng((T.seed * 1e6) | 0),
    base = T.y,
    foot_ = T.sea ? Math.min(base, -0.2) : base,
    R = T.R,
    blades = !T.sea && !T.cap,
    gap = T.arch ? R * 1.5 : blades ? 1.3 : R * 1.05,
    yaw = r() * 3.14,
    cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    P = []; // the pillars
  for (let j = -4; j <= 4; j++)
    for (let i = -4; i <= 4; i++) {
      const a = (i + (j & 1) * 0.5 + (r() - 0.5) * 0.55) * gap,
        b = (j * 0.87 + (r() - 0.5) * 0.55) * gap * (blades ? 1.25 : 0.9),
        k = r(),
        q = Math.hypot(a, b * 1.25) / R;
      if (T.arch ? Math.abs(i) > 1 || j : q > 0.86) continue;
      const h = T.arch
        ? T.h * (i ? 0.8 + 0.2 * k : 1)
        : T.h * (1 - 0.55 * q * q) * (blades ? 0.45 + 0.55 * k : q < 0.35 ? 1 : 0.3 + 0.65 * k);
      P.push({
        x: T.x + a * cy + b * sy,
        z: T.z - a * sy + b * cy,
        h,
        w: gap * (T.arch ? 0.62 : blades ? 0.5 : 0.56) * (0.8 + 0.4 * k),
        l: blades ? 1.9 : 1.15, // longer than wide
        k,
      });
    }
  if (!P.length) P.push({ x: T.x, z: T.z, h: T.h, w: R * 0.55, l: 1.1, k: 0.5 });
  const top = Math.max(...P.map((p) => p.h)) + foot_,
    // the hole the waves have worked through: across the row of pillars, its roof high enough to swim or row under
    hole = T.arch && { w: R * (0.4 + 0.1 * r()), y: 0, h: (T.h + base) * (0.6 + 0.12 * r()), s: (r() - 0.5) * R * 0.3 },
    body = (x, y, z, rough) => {
      const h = y - foot_,
        B = rough ? bedding(x, y, z) : null,
        n = rough ? noise3(x * 0.5, y * 0.25, z * 0.5) * 0.42 + noise3(x * 1.9, y * 2.4, z * 1.9) * 0.1 : 0;
      let d = 9;
      for (const p of P) {
        const dx = x - p.x,
          dz = z - p.z,
          a = dx * cy - dz * sy,
          b = dx * sy + dz * cy,
          t = clamp(h / p.h, 0, 1.2);
        let w = p.w * (blades ? 1.15 - 0.95 * Math.pow(t, 1.2) : 1.22 - 0.42 * t);
        if (T.sea) w -= 0.34 * p.w * Math.exp(-(((y - 0.25) / 0.75) ** 2)); // the notch at the waterline
        if (T.cap) {
          // the wind blows sand no higher than your waist: a thin foot, and on top the hard bed that has kept the rest dry
          const c = p.h - 0.85 - 0.4 * p.k;
          w *=
            1 -
            0.34 * Math.exp(-(((h - 1.1) / 1.1) ** 2)) -
            0.3 * sstep(c - 1.8, c - 0.1, h) * (1 - sstep(c - 0.1, c + 0.05, h));
          w += 0.32 * sstep(c - 0.05, c + 0.12, h);
        }
        const e = Math.hypot(a / p.l, b) - w;
        d = smin(d, smax(e, h - p.h - (rough ? noise2(x * 0.9, z * 0.9) * 0.4 : 0), blades ? 0.5 : 0.3), 0.35);
      }
      if (rough) d -= B.out * (blades ? 0.2 : 0.75) + n * (blades ? 0.7 : 1);
      if (hole) {
        const a = (x - T.x) * cy - (z - T.z) * sy - hole.s,
          q = (Math.hypot(a / hole.w, Math.max(0, y - hole.y) / hole.h) - 1) * hole.w;
        d = smax(d, -(q + (rough ? B.out * 0.3 + n * 0.5 : 0)), 0.35);
      }
      return d;
    },
    m = R * 1.25 + (T.arch ? R * 0.9 : 1.6),
    f = (x, y, z) => body(x, y, z, true),
    B = {
      f,
      box: [T.x - m, base - 0.9, T.z - m, T.x + m, top + 1, T.z + m],
      bulk: (x, y, z) => body(x, y, z, false),
      skip: (x, z) => !P.some((p) => Math.hypot(p.x - x, p.z - z) < p.w * p.l * 1.3 + 1.7),
    },
    walls = [];
  // what you would touch at the height of your chest, on foot or in the water
  const eye = T.sea ? 0.1 : null;
  for (let z = T.z - m; z < T.z + m; z += 0.4)
    for (let x = T.x - m; x < T.x + m; x += 0.4) {
      const y = eye ?? height(x, z) + 1.1,
        d = f(x, y, z);
      if (d < 0.05 && d > -0.75) walls.push({ kind: 'rock', pos: new THREE.Vector3(x, base, z), tr: 0.24, h: 3 });
    }
  const try_ = () => {
    const x = T.x + (r() - 0.5) * 2 * m,
      z = T.z + (r() - 0.5) * 2 * m;
    return { x, z, lo: base + 0.9, hi: top + 0.4, damp: 0.3 };
  };
  return {
    parts: [{ x: T.x, z: T.z, rad: m + top * 0.4, geos: FINE.map((s) => piece(skin(B, s, moon), T.x, T.z)) }],
    walls,
    ledges: T.sea ? [] : ledges(f, try_, 260, 9, r),
  };
}

// ================= columns =================
// Lava shrinks as it cools and splits, from the surface down, into columns with as many sides as they have neighbours
class Columns {
  constructor(o) {
    this.o = o;
    this.c = Math.cos(o.yaw);
    this.s = Math.sin(o.yaw);
    this.far = Math.max(o.a, o.b) + 1.5;
    const r = rng(o.seed),
      S = o.step,
      n = (this.n = noise2(o.seed * 0.013, 3) * 40);
    this.way = r() < 0.5 ? -1 : 1;
    this.cols = [];
    this.cells = new Map();
    const NA = Math.ceil(o.a / S) + 1,
      NB = Math.ceil(o.b / S / 0.866) + 1;
    for (let j = -NB; j <= NB; j++)
      for (let i = -NA; i <= NA; i++) {
        const a = (i + (j & 1) * 0.5) * S + (r() - 0.5) * 0.36 * S,
          b = j * S * 0.866 + (r() - 0.5) * 0.36 * S,
          k = r(),
          [x, z] = this.world(a, b),
          land = height(x, z),
          // neighbours stand level with each other, and then drop by a whole joint: high steps where the sea breaks them, low ones on the way up behind
          rise = lerp(0.95, 0.26, this.easy(a, b)),
          v = this.lie(a, b) + noise2(a * 0.42 + n, b * 0.42) * 0.7 * rise,
          y = Math.round(v / rise) * rise + (k - 0.5) * 0.13 + 0.05;
        this.cells.set(i + 64 + (j + 64) * 128, this.cols.length);
        this.cols.push({
          a,
          b,
          y,
          land,
          k,
          on: Math.hypot(a / o.a, b / o.b) < 1 && y > land + 0.06,
          tx: (r() - 0.5) * 0.08,
          tz: (r() - 0.5) * 0.08,
        });
      }
  }
  local(x, z) {
    const dx = x - this.o.x,
      dz = z - this.o.z;
    return [dx * this.c - dz * this.s, dx * this.s + dz * this.c];
  }
  world(a, b) {
    return [this.o.x + a * this.c + b * this.s, this.o.z - a * this.s + b * this.c];
  }
  // one flank has weathered into low steps: that is the way up
  easy(a, b) {
    return sstep(-0.05, 0.4, (a / this.o.a) * this.way + noise2(a * 0.16 + this.n, b * 0.16 + 9) * 0.4);
  }
  // the lie of the whole outcrop: from the sea a stair, then a wall of standing columns, behind it a back that sinks into the wood
  lie(a, b) {
    const { a: A, b: B, h } = this.o,
      n = this.n,
      w = 1 - sstep(0.6, 1.0, Math.abs(a + noise2(b * 0.3, n) * 1.6) / A),
      edge = -0.02 * B + noise2(a * 0.33 + n, 2) * 2.2 + (Math.abs(a) / A) * 1.6,
      stair = lerp(-0.75, 1.1, sstep(-1.02 * B, edge, b)),
      crest = h + noise2(a * 0.3, n + 9) * 1.5;
    if (b < edge) return lerp(-0.6, stair, 0.35 + 0.65 * w);
    if (b < edge + 0.7) return lerp(stair, crest, (0.35 + 0.5 * hash(Math.round(a * 1.7) + 90)) * w); // some of the first row have broken off half way
    return lerp(0.3, crest, w * (1 - sstep(edge + lerp(0.38, 0.06, this.easy(a, b)) * B, 0.97 * B, b)));
  }
  around(a, b, R, f) {
    const j0 = Math.round(b / (this.o.step * 0.866)),
      i0 = Math.round(a / this.o.step);
    for (let j = j0 - R; j <= j0 + R; j++)
      for (let i = i0 - R; i <= i0 + R; i++) {
        const c = this.cells.get(i + 64 + (j + 64) * 128);
        if (c !== undefined) f(this.cols[c], c);
      }
  }
  // how high the column stands that this point belongs to; -99 where there is none
  top(x, z) {
    if (Math.abs(x - this.o.x) > this.far || Math.abs(z - this.o.z) > this.far) return -99;
    const [a, b] = this.local(x, z);
    let d = 1e9,
      y = -99;
    this.around(a, b, 2, (c) => {
      const e = (c.a - a) ** 2 + (c.b - b) ** 2;
      if (e < d) {
        d = e;
        y = c.on ? c.y : -99;
      }
    });
    return y;
  }
  geo(lod, moon) {
    const pos = [],
      nor = [],
      aA = [],
      idx = [],
      { o, c: BC, s: BS } = this,
      dark = (x, y, z) => {
        let v = 1;
        for (let t = 0.3; t < 14 && v > 0; t += 0.25 + t * 0.12) {
          const Y = y + moon.y * t;
          if (Y > o.h + 2.5) break;
          v = Math.min(v, 0.5 + ((Y - this.top(x + moon.x * t, z + moon.z * t)) * 2.2) / (0.3 + t * 0.4));
        }
        return 1 - clamp(v, 0, 1);
      },
      put = (a, y, b, na, ny, nb, ao, id) => {
        const [x, z] = this.world(a, b),
          nx = na * BC + nb * BS,
          nz = -na * BS + nb * BC;
        pos.push(x - o.x, y, z - o.z);
        nor.push(nx, ny, nz);
        aA.push(ao, id, 0, dark(x + nx * 0.12, y + 0.05 + ny * 0.05, z + nz * 0.12));
        return pos.length / 3 - 1;
      };
    this.cols.forEach((c, me) => {
      if (!c.on) return;
      // its outline: everything nearer to it than to any other
      let P = [
        [c.a - 1, c.b - 1, null],
        [c.a + 1, c.b - 1, null],
        [c.a + 1, c.b + 1, null],
        [c.a - 1, c.b + 1, null],
      ];
      this.around(c.a, c.b, 3, (q, i) => {
        if (i === me) return;
        const mx = (c.a + q.a) / 2,
          mz = (c.b + q.b) / 2,
          nx = q.a - c.a,
          nz = q.b - c.b,
          side = (p) => (p[0] - mx) * nx + (p[1] - mz) * nz,
          Q = [];
        for (let e = 0; e < P.length; e++) {
          const p = P[e],
            v = P[(e + 1) % P.length],
            s0 = side(p),
            s1 = side(v);
          if (s0 <= 0) Q.push(p);
          if (s0 < 0 !== s1 < 0 && s0 !== s1) {
            const t = s0 / (s0 - s1);
            Q.push([lerp(p[0], v[0], t), lerp(p[1], v[1], t), s0 <= 0 ? q : p[2]]);
          }
        }
        P = Q;
      });
      P = P.filter((p, i) => {
        const q = P[(i + 1) % P.length];
        return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.02;
      });
      const n = P.length,
        top = (a, b) => c.y + c.tx * (a - c.a) + c.tz * (b - c.b),
        edge = lod ? 0.012 : 0.034;
      if (lod === 0) {
        // worn round at the edge, a shallow dish in the middle where the rain stands
        const m = put(c.a, c.y - 0.022, c.b, 0, 1, 0, 0.05, c.k),
          I = P.map((p) => {
            const l = Math.hypot(p[0] - c.a, p[1] - c.b),
              a = lerp(p[0], c.a, 0.055 / l),
              b = lerp(p[1], c.b, 0.055 / l);
            return put(a, top(a, b), b, (c.a - a) * 0.18, 1, (c.b - b) * 0.18, 0, c.k);
          }),
          O = P.map(([a, b]) => {
            const l = Math.hypot(a - c.a, b - c.b);
            return put(a, top(a, b) - edge, b, ((a - c.a) / l) * 0.75, 0.66, ((b - c.b) / l) * 0.75, 0.5, c.k);
          });
        for (let e = 0; e < n; e++) {
          const q = (e + 1) % n;
          idx.push(m, I[q], I[e], I[e], I[q], O[q], I[e], O[q], O[e]);
        }
      } else {
        const O = P.map(([a, b]) => put(a, top(a, b) - edge, b, 0, 1, 0, 0.1, c.k));
        for (let e = 1; e < n - 1; e++) idx.push(O[0], O[e + 1], O[e]);
      }
      for (let e = 0; e < n; e++) {
        const p = P[e],
          q = P[(e + 1) % n],
          other = p[2],
          t0 = top(p[0], p[1]) - edge,
          t1 = top(q[0], q[1]) - edge,
          to = other && other.on ? other.y - 0.08 : c.land - 0.35;
        if (to > Math.min(t0, t1) - (lod > 1 ? 0.12 : 0.01)) continue;
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1,
          na = (q[1] - p[1]) / l,
          nb = -(q[0] - p[0]) / l,
          rows = Math.max(1, Math.round((c.y - to) / [0.7, 1.4, 4][lod])),
          k = 1.1 / o.step / 1.8;
        let was = null;
        for (let i = 0; i <= rows; i++) {
          const y0 = lerp(t0, to, i / rows),
            y1 = lerp(t1, to, i / rows),
            ao = 0.1 + 0.8 * Math.exp(-(lerp(c.y, to, i / rows) - to) * 2.2),
            A = put(p[0], y0, p[1], na + (p[0] - c.a) * k, 0.05, nb + (p[1] - c.b) * k, ao, c.k),
            V = put(q[0], y1, q[1], na + (q[0] - c.a) * k, 0.05, nb + (q[1] - c.b) * k, ao, c.k);
          if (was) idx.push(was[0], was[1], A, was[1], V, A);
          was = [A, V];
        }
      }
    });
    return shape(pos, nor, aA, idx);
  }
}
let flows = null;
const columnsAt = (x, z) => {
  let y = -99;
  for (const f of (flows ||= LAND.lava.map((o) => new Columns(o)))) y = Math.max(y, f.top(x, z));
  return y;
};
export const onColumns = (x, z) => columnsAt(x, z) > height(x, z) + 0.02;
// what your feet stand on: the land, the top of a column, or the rim of a canyon, where the rock reaches further out than the earth does
export function foot(x, z) {
  const h = Math.max(height(x, z), columnsAt(x, z)),
    g = LAND.wall(x, z);
  return g > 0.85 && g < 3.2 ? Math.max(h, rimAt(x, z)) : h;
}

// ================= all of it =================
export async function makeRock(scene, moon, rest) {
  const beds = new Map(),
    fields = [],
    walls = [],
    hold = [],
    show = (p, m, w) => {
      const f = new Field(scene, m, p.geos, [2, 2, 2], [p.rad < 9 ? 12 : 16, p.rad < 9 ? 30 : 38], 170);
      fields.push(f);
      f.add({
        kind: 'rock',
        pos: new THREE.Vector3(p.x, 0, p.z),
        scale: 1,
        yaw: 0,
        rad: p.rad,
        cy: 3,
        a: [0.5, w, 0, 0],
      });
    },
    // the wall that a fall keeps wet needs to know where that is
    bed = (F) => {
      if (!beds.has(F))
        beds.set(
          F,
          soften(
            rockMaterial(
              { BEDS: '' },
              {
                uFall: {
                  value: F
                    ? new THREE.Vector4(F.lip.x + F.lip.dx * 1.4, F.lip.z + F.lip.dz * 1.4, F.pool.y, F.lip.y)
                    : new THREE.Vector4(9e3, 9e3, 0, 1),
                },
              },
            ),
          ),
        );
      return beds.get(F);
    };
  const take = (o, m) => {
    for (const p of o.parts) show(p, m, 0.3);
    walls.push(...o.walls);
    hold.push(...o.ledges);
  };
  for (const G of LAND.canyons) {
    take(canyon(G, moon), bed(G));
    await rest();
  }
  for (const T of LAND.towers) {
    take(tower(T, moon), bed(null));
    await rest();
  }
  columnsAt(0, 0);
  const black = soften(rockMaterial({ BASALT: '' }));
  for (const c of flows) {
    show({ x: c.o.x, z: c.o.z, rad: c.far + 1, geos: [0, 1, 2].map((l) => c.geo(l, moon)) }, black, 0.6);
    await rest();
  }
  return { fields, walls, ledges: hold };
}

// ================= falling water =================
// Two veils, one in front of the other. The pattern on them is as old as the water that carries it, so it speeds up as it falls, and tears.
export const makeFalls = (scene) => LAND.canyons.map((G) => makeFall(scene, G));
function makeFall(scene, { lip, pool }) {
  const drop = lip.y - pool.y,
    time = Math.sqrt((2 * drop) / 9.81),
    pos = [],
    aW = [],
    idx = [],
    W = 14,
    R = 34;
  for (let s = 0; s < 2; s++)
    for (let j = 0; j <= R; j++)
      for (let i = 0; i <= W; i++) {
        const u = (i / W) * 2 - 1,
          t = ((j - 3) / (R - 3)) * time,
          v = s ? 0.75 : 1.15,
          f = Math.max(t, 0),
          o = t < 0 ? t * 1.4 : v * f + 0.12 * Math.min(f * 4, 1),
          w = lip.w * (s ? 0.8 : 1.02) * (1 + 0.16 * f - 0.22 * sstep(0, 0.35, f) + 0.25 * f * f),
          y = lip.y + 0.015 - 4.905 * f * f * (1 - 0.03 * f);
        pos.push(lip.x + lip.dx * o - lip.dz * u * w, Math.max(y, pool.y - 0.05), lip.z + lip.dz * o + lip.dx * u * w);
        aW.push(u, f / time, s, t);
        if (i && j) {
          const k = pos.length / 3 - 1;
          idx.push(k, k - 1, k - W - 1, k - 1, k - W - 2, k - W - 1);
        }
      }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aW', new THREE.Float32BufferAttribute(aW, 4));
  g.setIndex(idx);
  const N = `vec3(${lip.dx.toFixed(4)},0.,${lip.dz.toFixed(4)})`,
    m = new THREE.Mesh(
      g,
      mat(
        /* glsl */ `attribute vec4 aW; varying vec3 vP; varying vec4 vW; void main(){ vP=position; vW=aW; float k=aW.y*aW.y; vP.xz+=${N}.xz*(textureLod(uNoise,vec2(aW.x*.13+aW.z*.4,aW.w*.22-uTime*.22),1.).r-.5)*.8*k; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
        /* glsl */ `varying vec3 vP; varying vec4 vW;
    void main(){ float f=vW.y, t=vW.w-uTime, u=vW.x, e=1.-abs(u); vec2 q=vec2(u*.17+vW.z*.41,t*.105); float wob=(texture2D(uNoise,vec2(u*.10+vW.z,t*.16)).r-.5)*.10*f;
      float a1=texture2D(uNoise,q*vec2(3.2,1.)+vec2(wob,0.)).r, a2=texture2D(uNoise,q*vec2(8.,1.9)+vec2(wob*2.,.3)).r, a3=texture2D(uNoise,q*vec2(19.,4.3)+.6).b;
      float d=a1*.62+a2*.48+(a3-.5)*.26, tear=mix(.34,.53,smoothstep(.0,.85,f))+vW.z*.03, a=smoothstep(tear-.10,tear+.17,d+(e-.5)*.16)*smoothstep(0.,.22,e+(a2-.5)*.25); a*=mix(.62,.86,smoothstep(.02,.3,f))*smoothstep(-.16,.02,vW.w);
      vec3 V=normalize(cameraPosition-vP), N=normalize(${N}+vec3(0.,.35,0.)+vec3(-${N}.z,0.,${N}.x)*((a2-.5)*1.6+u*.35)), li, bk; night2(vP,N,li,bk);
      vec3 c=vec3(.30,.33,.36)*(li*1.25+bk*.75)*(.55+.9*smoothstep(tear,tear+.35,d))+textureLod(uSky,skyUV(vec3(0.,1.,0.)),5.).rgb*.30*a;
      c+=vec3(.012,.020,.028)*(.4+d); c+=rip(vP)*.25+lamps(vP,N)*.22; if(uTrip>.01) c+=pal(.45+.2*d+.1*f)*heart(vP)*uTrip*uTripG*.35*d;
      finish(mist(c,vP),a); }`,
        { transparent: true, depthWrite: false, side: THREE.DoubleSide },
      ),
    );
  m.renderOrder = 5.9;
  m.name = 'fall';
  scene.add(m);
  // what the water throws up where it lands: soft breaths of spray that rise, drift out along the canyon and thin away
  const n = 18,
    r = rng(77),
    b = new THREE.InstancedBufferGeometry();
  b.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
  b.setIndex([0, 1, 2, 2, 1, 3]);
  b.instanceCount = n;
  b.setAttribute('iO', new THREE.InstancedBufferAttribute(new Float32Array(n * 4).map(r), 4));
  const x = lip.x + lip.dx * 1.6,
    z = lip.z + lip.dz * 1.6,
    s = new THREE.Mesh(
      b,
      mat(
        /* glsl */ `attribute vec4 iO; varying vec3 vP; varying vec2 vU; varying float vA,vS;
      void main(){ float a=fract(uTime*(.055+.05*iO.x)+iO.y), low=step(iO.w,.45), R=mix(.7+2.0*a,.45+1.0*a,low); vec3 c=vec3(${x.toFixed(3)},${pool.y.toFixed(3)},${z.toFixed(3)})+vec3((iO.x-.5)*1.6,.25+a*mix(2.3,.5,low),(iO.z-.5)*1.6)+${N}*(a*mix(2.6,3.6,low))+vec3(iO.z-.5,0.,iO.x-.5)*a*3.;
        vec3 v=normalize(cameraPosition-c), S=normalize(cross(vec3(0.,1.,0.),v)), T=cross(v,S); vP=c+(S*position.x+T*position.y)*R; vU=position.xy; vS=iO.z; vA=smoothstep(0.,.12,a)*(1.-a)*(1.-a)*smoothstep(.4,1.8,distance(cameraPosition,c)); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
        /* glsl */ `varying vec3 vP; varying vec2 vU; varying float vA,vS;
      void main(){ float r=dot(vU,vU), n=texture2D(uNoise,vU*.16+vS*7.+vec2(0.,-uTime*.012)).r; float a=smoothstep(1.,.0,r+(n-.5)*.9)*vA*.34*smoothstep(-.02,.35,vP.y-${pool.y.toFixed(3)}); if(a<.004) discard;
        vec3 c=vec3(.34,.38,.42)*night(vP,vec3(0.,1.,0.))*.85+vec3(.010,.016,.022); c+=rip(vP)*.12; finish(mist(c,vP),a); }`,
        { transparent: true, depthWrite: false },
      ),
    );
  s.frustumCulled = false;
  s.renderOrder = 13;
  s.name = 'spray';
  scene.add(s);
  return {
    x,
    y: pool.y,
    z,
    big: drop,
    step(h) {
      const d = Math.hypot(h.x - x, h.z - z);
      m.visible = d < 110;
      s.visible = d < 60;
    },
  };
}
