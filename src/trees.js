// Trees grown the way trees grow.
//  · crowns by space colonisation: twigs compete for light, so no two forks repeat
//  · thickness by the pipe model: a limb is as thick as all the twigs it feeds
//  · wood is sculpted as one implicit volume (sculpt.js), so forks, collars and roots share one skin
//  · leaves are 3D models photographed into an atlas with their normals (bakery.js)
import { AA, dry, note, relief } from './lean.js';
import { get, TREES, fold, unfold } from './load.js';
import * as THREE from '../vendor/three.module.js';
import { mat, U } from './glsl.js';
import { rng, lerp, clamp, sstep, noise2 } from './world.js';
import { sculpt } from './sculpt.js';

// where a leaf's picture lies: x 0..1 a spray, 2..3 the single leaf of the same kind
export const ATLAS =
  'vec2 atl(vec2 a,float t){ vec2 f=vec2(mod(t,2.),floor(t*.5)); return (a.x>1.5?vec2(0.,2.)+(f+clamp(vec2(a.x-2.,a.y),.008,.992))*.5:f+clamp(a,.004,.996))*vec2(.5,.33333); }';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
  GA = 2.39996;
const node = (p, par) => ({ p, par, kids: [], r: 0, s: 0 });
const link = (N, p, par) => {
  const n = node(p, par);
  N.push(n);
  if (par) par.kids.push(n);
  return n;
};

function trunk(N, r, h, step, lean, wob) {
  let n = link(N, V(0, -0.15, 0), null),
    d = V(lean, 1, lean * 0.4).normalize();
  const a = r() * 6.28;
  for (let y = 0; y < h; y += step) {
    const t = y / h;
    d.add(V(Math.sin(t * 4 + a) * wob, 0.1, Math.cos(t * 3.1 + a * 2) * wob))
      .add(V(r() - 0.5, 0, r() - 0.5).multiplyScalar(wob * 1.6))
      .normalize();
    n = link(N, n.p.clone().addScaledVector(d, step), n);
  }
  return n;
}
function colonise(N, from, r, { n, pick, di, dk, D, trop, jit = 0.18, max = 3200 }) {
  const A = [];
  while (A.length < n) {
    const p = pick(r);
    if (p) A.push({ p, d: 1e9, n: null });
  }
  const near = (m) => {
    for (const a of A) {
      const d = a.p.distanceToSquared(m.p);
      if (d < a.d) {
        a.d = d;
        a.n = m;
      }
    }
  };
  from.forEach(near);
  const v = V();
  for (let it = 0; it < 170 && A.length && N.length < max; it++) {
    const pull = new Map();
    for (const a of A)
      if (a.d < di * di || it < 14) {
        let q = pull.get(a.n);
        if (!q) pull.set(a.n, (q = V()));
        q.add(v.subVectors(a.p, a.n.p).normalize());
      }
    if (!pull.size) break;
    const fresh = [];
    for (const [m, q] of pull) {
      if (m.kids.length > 2) continue;
      q.normalize();
      if (m.par) q.addScaledVector(v.subVectors(m.p, m.par.p).normalize(), 0.55);
      q.add(V(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(jit * 2))
        .add(trop)
        .normalize();
      const p = m.p.clone().addScaledVector(q, D);
      if (m.kids.some((k) => k.p.distanceTo(p) < D * 0.45)) continue;
      fresh.push(link(N, p, m));
    }
    if (!fresh.length) break;
    fresh.forEach(near);
    for (let i = A.length - 1; i >= 0; i--) if (A[i].d < dk * dk) A.splice(i, 1);
  }
}
const ell = (cy, rx, ry, shell, cut, k) => (r) => {
  const p = V(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1),
    l = p.length();
  if (l > 1 || l < shell * r() || p.y < cut) return null;
  if (k.bite !== undefined && Math.cos(Math.atan2(p.z, p.x) - k.bite) > 0.45 && p.y > -0.35 - 0.3 * p.x) return null;
  const lump = 0.8 + 0.3 * noise2(p.x * 2 + 7 + k.sd, p.z * 2 + p.y * 2);
  return V(p.x * rx * k.w * lump, cy * k.h + p.y * ry * lump, p.z * rx * k.w * lump);
};
// the three lives of a tree. w crown width, h where the crown sits, t length of the trunk, n how many twigs, rad girth, c leaves, bite: the side a storm took
const LIFE = [
  { w: 1, h: 1, t: 1, n: 1, rad: 1, c: 1, sd: 0 },
  { w: 0.6, h: 1.06, t: 1.22, n: 0.5, rad: 0.7, c: 0.55, sd: 31 },
  { w: 1.1, h: 0.94, t: 0.92, n: 0.8, rad: 1.2, c: 0.7, sd: 57, bite: 2.1 },
];

const SPECIES = [
  {
    seed: 11,
    rad: 0.34,
    tip: 0.0065,
    tile: 0,
    card: 0.62,
    cards: 1050,
    up: 0.25,
    grow(N, r, k) {
      const t = trunk(N, r, 2.3 * k.t, 0.17, 0.12, 0.1);
      colonise(N, [t, t.par.par.par, t.par.par.par.par.par.par], r, {
        n: (720 * k.n) | 0,
        pick: ell(4.9, 4.3, 2.9, 0.75, -0.75, k),
        di: 2.6,
        dk: 0.46,
        D: 0.2,
        trop: V(0, 0.1, 0),
      });
    },
  }, // elder: broad crown, heavy low limbs
  {
    seed: 29,
    rad: 0.25,
    tip: 0.0075,
    tile: 3,
    card: 0.46,
    cards: 1000,
    up: 0.1,
    grow(N, r, k) {
      // fiddle: limbs that finish their growth as spirals
      const base = trunk(N, r, 4.4 * k.t, 0.16, 0.22, 0.13);
      const spine = [];
      for (let n = base; n; n = n.par) spine.unshift(n);
      const limb = (m, d, len, lv) => {
        const ax = V(-d.z, 0.25 * (r() - 0.5), d.x).normalize();
        if (r() < 0.5) ax.negate();
        let n = m,
          K = Math.round(len / 0.15);
        const out = [];
        for (let i = 0; i < K; i++) {
          const t = i / K;
          d.applyAxisAngle(ax, 0.015 + 0.4 * Math.pow(t, 3));
          d.add(V(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.13 * (1 - t)));
          if (t < 0.5) d.y += 0.05;
          d.normalize();
          n = link(N, n.p.clone().addScaledVector(d, 0.15 * (1 - 0.62 * t * t)), n);
          out.push(n);
        }
        if (lv < 2)
          for (let i = (K * 0.18) | 0; i < K * 0.8; i += 2 + ((r() * 3) | 0)) {
            const f = out[i],
              e = f.p.clone().sub(f.par.p).normalize(),
              a = V(r() - 0.5, r() * 0.7 - 0.1, r() - 0.5).normalize();
            limb(
              f,
              e.multiplyScalar(0.7).add(a).normalize(),
              len * (0.62 - (0.34 * i) / K) * (0.7 + r() * 0.5),
              lv + 1,
            );
          }
      };
      let a = r() * 6;
      for (let i = 9; i < spine.length; i += 2) {
        a += GA;
        const t = i / spine.length;
        if (k.bite !== undefined && Math.cos(a - k.bite) > 0.5 && t > 0.4) continue;
        limb(
          spine[i],
          V(Math.cos(a), 0.35 + t * 0.7, Math.sin(a)).normalize(),
          (2.9 - 1.5 * t) * (0.75 + r() * 0.45) * k.w,
          1,
        );
      }
      if (k.bite === undefined) limb(base, V(0.2, 1, 0.1), 1.7, 1);
    },
  },
  {
    seed: 37,
    rad: 0.27,
    tip: 0.0065,
    tile: 0,
    card: 0.52,
    cards: 1000,
    up: 0.5,
    grow(N, r, k) {
      const t = trunk(N, r, 1.5 * k.t, 0.17, 0.3, 0.14);
      colonise(N, [t], r, {
        n: (620 * k.n) | 0,
        pick: (r) => {
          const a = r() * 6.283,
            q = Math.sqrt(r()) * 4.1 * k.w;
          if (k.bite !== undefined && Math.cos(a - k.bite) > 0.55 && q > 1.2) return null;
          return V(Math.cos(a) * q, 5.0 * k.h + r() * 0.75 - q * q * 0.035 + noise2(q, a * 2) * 0.5, Math.sin(a) * q);
        },
        di: 4.2,
        dk: 0.42,
        D: 0.2,
        trop: V(0, 0.02, 0),
        jit: 0.24,
      });
    },
  }, // parasol
  {
    seed: 53,
    rad: 0.3,
    tip: 0.0055,
    tile: 1,
    card: 0.5,
    cards: 1250,
    up: -0.9,
    grow(N, r, k) {
      const t = trunk(N, r, 2.2 * k.t, 0.17, 0.16, 0.12);
      colonise(N, [t, t.par.par.par], r, {
        n: (230 * k.n) | 0,
        pick: ell(4.5, 2.7, 1.9, 0.5, -0.4, k),
        di: 2.6,
        dk: 0.5,
        D: 0.2,
        trop: V(0, 0.12, 0),
      }); // veil: tips let go and pour downwards
      const src = [];
      for (const m of N.filter((m) => !m.kids.length)) {
        let n = m;
        src.push(m);
        for (let i = 0; i < 5 && n.par?.par; i++) {
          n = n.par;
          if (r() < 0.62 && !n.src) {
            n.src = 1;
            src.push(n);
          }
        }
      }
      for (const m of src) {
        let d = m.p
            .clone()
            .sub(m.par.p)
            .normalize()
            .add(V((r() - 0.5) * 1.4, 0.1, (r() - 0.5) * 1.4))
            .normalize(),
          n = m;
        const drop = Math.max(0.8, m.p.y - 0.7 - r() * r() * 3.2) * (k.n < 1 ? 0.85 : 1),
          K = Math.round(drop / 0.24);
        for (let i = 0; i < K; i++) {
          d.lerp(V((r() - 0.5) * 0.16, -1, (r() - 0.5) * 0.16), 0.34).normalize();
          n = link(N, n.p.clone().addScaledVector(d, 0.24), n);
          n.hang = i + 1;
        }
      }
    },
  },
  {
    seed: 71,
    rad: 0.25,
    tip: 0.006,
    tile: 2,
    card: 0.6,
    cards: 1000,
    up: -0.15,
    grow(N, r, k) {
      // antenna: a leader and tiers of boughs that sag, then lift at the ends
      const base = trunk(N, r, 8.6 * (k.bite === undefined ? k.t * 0.98 : 0.74), 0.2, 0.03, 0.035),
        sp = [];
      for (let n = base; n; n = n.par) sp.unshift(n);
      let a = r() * 6;
      for (let i = 7; i < sp.length - 1; i++) {
        const t = (i / sp.length) * (k.bite === undefined ? 1 : 0.74),
          m = 1 + (r() < 0.75 ? 1 : 0) + (r() < 0.3 ? 1 : 0);
        for (let j = 0; j < m; j++) {
          a += GA + (r() - 0.5) * 0.5;
          const L = (2.75 * Math.pow(1 - t, 0.72) + 0.22) * (0.6 + r() * 0.55) * k.w,
            K = Math.max(3, Math.round(L / 0.21));
          if ((t < 0.3 && r() < 0.35) || (k.bite !== undefined && r() < 0.3)) continue;
          let d = V(Math.cos(a), 0.34 - 0.5 * (1 - t), Math.sin(a)).normalize(),
            n = sp[i],
            sd = 1;
          for (let q = 0; q < K; q++) {
            const u = q / K;
            d.y += (u < 0.55 ? -0.055 : 0.085) * (1.2 - t);
            d.add(V(r() - 0.5, (r() - 0.5) * 0.5, r() - 0.5).multiplyScalar(0.12)).normalize();
            n = link(N, n.p.clone().addScaledVector(d, 0.21), n);
            if (q > 1 && r() < 0.8) {
              sd = -sd;
              let e = V(-d.z * sd, -0.12, d.x * sd)
                  .multiplyScalar(0.9)
                  .add(d)
                  .normalize(),
                w = n;
              for (let z = 0; z < Math.max(1, ((K - q) * 0.5) | 0); z++) {
                e.add(V(0, 0.03, 0)).normalize();
                w = link(N, w.p.clone().addScaledVector(e, 0.2), w);
              }
            }
          }
        }
      }
    },
  },
];
// the hollow elder: heartwood gone, the shell still alive. Ribs of wood stand in a ring, lean together and carry one crown; two are missing, and there you can go in
const SLOTS = 13,
  HOLE = 4,
  HOLLOW = {
    cell: 1.5,
    seed: 97,
    rad: 0.34,
    tip: 0.0065,
    tile: 0,
    card: 0.62,
    cards: 1000,
    up: 0.25,
    hollow: 1,
    girth: 1.45,
    grow(N, r) {
      const root = link(N, V(0, -0.62, 0), null),
        tops = [];
      for (let i = 0; i < SLOTS - HOLE + 1; i++) {
        const a = Math.PI / 2 + ((i + HOLE / 2) / SLOTS) * 6.28318 + (r() - 0.5) * 0.1;
        let n = root;
        const k = 15,
          e = r() * 6;
        for (let j = 0; j <= k; j++) {
          const t = j / k,
            q = lerp(1.42, 0.52, Math.pow(t, 1.2)) + 0.06 * Math.sin(t * 7 + e),
            b = a + 0.12 * Math.sin(t * 4 + e);
          n = link(N, V(Math.cos(b) * q, -0.45 + t * 4.3, Math.sin(b) * q), n);
          n.rib = lerp(0.34, 0.22, t) * (1 + 0.12 * Math.sin(t * 11 + e));
        }
        if (i % 2 === 0) tops.push(n);
      }
      colonise(N, tops, r, {
        n: 640,
        pick: ell(6.3, 4.2, 2.5, 0.72, -0.6, LIFE[0]),
        di: 3.2,
        dk: 0.46,
        D: 0.2,
        trop: V(0, 0.08, 0),
      });
    },
  };
// every shape there is: species x life, and the hollow one last
export const SHAPES = [
    ...SPECIES.flatMap((s) =>
      LIFE.map((k, v) => ({
        ...s,
        seed: s.seed + v * 1000,
        rad: s.rad * k.rad,
        cards: Math.round(s.cards * k.c),
        k,
        v,
      })),
    ),
    { ...HOLLOW, k: LIFE[0], v: 3 },
  ],
  NS = SHAPES.length,
  shapeOf = (sp, v) => (v === 3 ? NS - 1 : sp * LIFE.length + v);

function grow(sp) {
  const N = [],
    r = rng(sp.seed);
  sp.grow(N, r, sp.k);
  const root = N[0];
  // pipe model, tips to root (children always come after parents in N)
  const E = 2.25;
  for (let i = N.length - 1; i >= 0; i--) {
    const n = N[i];
    n.r = n.kids.length
      ? Math.pow(
          n.kids.reduce((s, k) => s + Math.pow(k.r, E), 0),
          1 / E,
        ) * 1.004
      : sp.tip;
    n.kids.sort((a, b) => b.r - a.r);
  }
  const pw = Math.log(sp.rad / sp.tip) / Math.log(root.r / sp.tip);
  for (const n of N) n.r = sp.tip * Math.pow(n.r / sp.tip, pw);
  for (const n of N)
    if (n.par) {
      const l = n.p.distanceTo(n.par.p),
        main = n === n.par.kids[0];
      n.r = Math.max(
        n.r,
        n.par.r * Math.exp(-l * (main ? 0.42 : 0.75) * (1 + 0.055 / (n.par.r + 0.012))) * (main ? 1 : 0.5),
      );
    }
  for (const n of N) {
    const y = Math.max(0, n.p.y);
    n.r *= 1 + 0.55 * Math.exp(-y * 3.4) * (n.r > sp.rad * 0.7 ? 1 : 0);
  } // root flare
  // storms: some heavy limbs of an old tree end in a stump
  if (sp.v === 2) {
    const main = new Set();
    for (let n = root; n && n.r > sp.rad * (sp.tile === 2 ? 0.22 : 0.5); n = n.kids[0]) main.add(n);
    const c = N.filter(
      (n) => n.par && n.kids.length && !main.has(n) && n.r > sp.rad * 0.16 && n.r < sp.rad * 0.55 && n.p.y > 1,
    );
    for (let i = 0; i < 4 && c.length; i++) {
      const n = c[(r() * c.length) | 0];
      n.kids = [];
      n.stub = 1;
    }
    const live = new Set(),
      go = [root];
    while (go.length) {
      const n = go.pop();
      live.add(n);
      go.push(...n.kids);
    }
    for (let i = N.length - 1; i >= 0; i--) if (!live.has(N[i])) N.splice(i, 1);
  }
  for (const n of N) if (n.rib) n.r = Math.max(n.rib, n.r * 0.9);
  if (sp.hollow) root.r = 0.1;
  for (let it = 0; it < 3; it++) {
    const q = N.map((n) =>
      n.par && n.kids.length
        ? n.p.clone().multiplyScalar(0.5).addScaledVector(n.par.p, 0.25).addScaledVector(n.kids[0].p, 0.25)
        : n.p,
    );
    N.forEach((n, i) => (n.p = q[i]));
  }
  // chains: always follow the heaviest child; everything else becomes a side limb
  const ch = [],
    walk = (st, par, pi) => {
      const c = { pts: [], par, pi, tipNode: null };
      if (st.par) c.pts.push({ p: st.par.p, r: st.r, s: st.par.s });
      for (let n = st; n; n = n.kids[0]) {
        n.s = n.par ? n.par.s + n.par.p.distanceTo(n.p) : 0;
        c.pts.push({
          p: n.p,
          r: n.hang ? Math.max(0.0022, n.r * 0.8 * Math.exp(-n.hang * 0.06)) : n.r,
          s: n.s,
          hang: n.hang,
        });
        n.ci = c.pts.length - 1;
        c.tipNode = n;
      }
      ch.push(c);
      for (let n = st; n; n = n.kids[0]) for (let k = 1; k < n.kids.length; k++) walk(n.kids[k], c, n.ci);
    };
  walk(root, null, 0);
  // surface roots
  const R = sp.hollow ? 9 : 6 + ((r() * 2) | 0);
  for (let i = 0; i < R; i++) {
    const a = sp.hollow ? Math.PI / 2 + ((i + 2.6) / 13) * 6.283 : (i / R) * 6.283 + (r() - 0.5) * 0.6,
      L = sp.rad * (4.2 + r() * 4),
      c = { pts: [], par: ch[0], pi: 2, root: 1 },
      w = r() * 6,
      rr = sp.rad * (0.4 + r() * 0.2),
      k = 11;
    let b = a;
    for (let j = 0; j <= k; j++) {
      const t = j / k;
      b += Math.sin(t * 5 + w) * 0.09;
      const q = (sp.hollow ? 1.15 : sp.rad * 0.15) + L * t,
        tx = sp.hollow ? V() : ch[0].pts[1].p;
      c.pts.push({
        p: V(
          tx.x + Math.cos(b) * q,
          0.1 + sp.rad * 1.5 * Math.pow(1 - t, 3.4) - 0.17 * t * t + Math.sin(t * 9 + w) * 0.015,
          tx.z + Math.sin(b) * q,
        ),
        r: rr * Math.pow(1 - t * 0.93, 0.85) + 0.006,
        s: L * t,
      });
    }
    ch.push(c);
  }
  return { N, ch };
}

// ---------- workers: sculpting runs beside the page, a species on each core ----------
let pool = null,
  jobs = new Map(),
  jid = 0;
const ask = (job) =>
  new Promise((ok, no) => {
    if (!pool) {
      pool = Array.from({ length: Math.min(5, Math.max(2, (navigator.hardwareConcurrency || 4) - 2)) }, () => {
        const w = new Worker(new URL('./sculpt.js', import.meta.url), { type: 'module' });
        w.onmessage = (e) => {
          const j = jobs.get(e.data.id);
          jobs.delete(e.data.id);
          e.data.err ? j.no(new Error(e.data.err)) : j.ok(e.data.m);
        };
        w.onerror = (e) => {
          for (const j of jobs.values()) j.no(new Error('sculptor: ' + e.message));
          jobs.clear();
        };
        return w;
      });
    }
    const id = jid++;
    jobs.set(id, { ok, no });
    pool[id % pool.length].postMessage({ id, job });
  });
export const restSculptors = () => {
  pool?.forEach((w) => w.terminate());
  pool = null;
};

// ---------- foliage: where every spray of leaves sits is decided once, so near and far are the same tree ----------
const cr = (P, u) => {
  const i = clamp(Math.floor(u), 0, P.length - 2),
    t = u - i,
    a = P[Math.max(0, i - 1)],
    b = P[i],
    d = P[i + 1],
    e = P[Math.min(P.length - 1, i + 2)],
    h = (k) =>
      0.5 *
      (2 * b.p[k] +
        (-a.p[k] + d.p[k]) * t +
        (2 * a.p[k] - 5 * b.p[k] + 4 * d.p[k] - e.p[k]) * t * t +
        (-a.p[k] + 3 * b.p[k] - 3 * d.p[k] + e.p[k]) * t * t * t);
  return { p: V(h('x'), h('y'), h('z')), r: lerp(b.r, d.r, t), s: lerp(b.s, d.s, t), i };
};
function foliage({ ch }, sp) {
  const r = rng(sp.seed + 5),
    slots = [],
    cards = [],
    strands = [],
    hang = sp.tile === 1;
  let cen = V(),
    top = 0,
    rad = 0;
  for (const c of ch) {
    if (c.root) continue;
    const n = c.pts.length;
    for (let i = n - 1; i > 0; i--)
      if (c.pts[i].r < sp.tip * 3.4 + 0.004) slots.push({ a: c.pts[i], b: c.pts[i - 1], tip: i === n - 1 });
  }
  slots.forEach((s) => {
    cen.add(s.a.p);
    top = Math.max(top, s.a.p.y);
  });
  cen.divideScalar(slots.length);
  slots.forEach((s) => (rad = Math.max(rad, s.a.p.distanceTo(cen))));
  const shade = (o) => {
    const deep = clamp(o.distanceTo(cen) / rad, 0, 1);
    return lerp(0.3, 1, deep * deep) * lerp(0.7, 1, clamp((o.y - cen.y) / rad + 0.6, 0, 1));
  };
  if (hang)
    for (const c of ch) {
      // willow: sprays follow the strand they grow on, one after another, turning around it, down to its very tip
      if (c.root) continue;
      const P = c.pts,
        f = P.findIndex((p) => p.hang);
      if (f < 1) continue;
      const row = [];
      strands.push(row);
      let u = f - 1 + r() * 0.6,
        a = r() * 6.28;
      const end = P.length - 1;
      while (u < end - 0.35) {
        const len = Math.min((sp.card * (0.72 + r() * 0.5)) / 0.24, end - u + 0.25),
          W = sp.card * 0.25 * (0.75 + r() * 0.5);
        a += GA * (0.85 + r() * 0.3);
        const m = cr(P, Math.min(u + len * 0.5, end - 0.001));
        row.push({
          P,
          u,
          len,
          side: V(Math.cos(a), 0, Math.sin(a)),
          W,
          seed: r(),
          fl: r() < 0.5,
          wx: (r() - 0.5) * 0.3,
          shade: shade(m.p),
          s: m.s,
        });
        u += len * (0.52 + r() * 0.16);
      }
    }
  const want = hang ? 260 : sp.cards,
    L = hang ? slots.filter((s) => !s.a.hang) : slots,
    keep = want / L.length;
  for (const s of L) {
    const pr = keep * (s.tip ? 1.7 : 0.85);
    for (let n = r() < pr % 1 ? Math.floor(pr) + 1 : Math.floor(pr); n > 0; n--) {
      const d = s.a.p
          .clone()
          .sub(s.b.p)
          .normalize()
          .add(V(r() - 0.5, r() - 0.5 + sp.up * 0.5, r() - 0.5).multiplyScalar(hang ? 1.3 : 1.0))
          .normalize(),
        o = s.b.p.clone().lerp(s.a.p, r()),
        side = V(r() - 0.5, (r() - 0.5) * 0.4, r() - 0.5)
          .cross(d)
          .normalize(),
        n0 = side.clone().cross(d).normalize();
      if (n0.y < 0 && !hang) {
        n0.negate();
        side.negate();
      }
      const len = sp.card * (0.65 + r() * 0.7);
      cards.push({
        o,
        d,
        side,
        n0,
        len,
        W: len * (hang ? 0.5 : 0.92) * 0.5,
        seed: r(),
        fl: r() < 0.5,
        wx: (r() - 0.5) * 0.5,
        shade: shade(o),
        s: s.a.s,
      });
    }
  }
  // a fixed shuffle: a coarser level simply takes the first so many of the same list
  for (let i = cards.length - 1; i > 0; i--) {
    const j = (r() * (i + 1)) | 0;
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  // far away, neighbouring sprays of a strand become one longer spray, so a strand never falls to pieces
  const join = (k) =>
    strands.flatMap((row) => {
      const o = [];
      for (let i = 0; i < row.length; i += k) {
        const a = row[i],
          b = row[Math.min(row.length, i + k) - 1],
          m = row[Math.min(row.length - 1, i + (k >> 1))];
        o.push(k < 2 ? a : { ...a, len: b.u + b.len - a.u, W: m.W * (1 + 0.12 * k), shade: m.shade });
      }
      return o;
    });
  return {
    pick: (L) => {
      const n = Math.round(cards.length * L.cards),
        big = 1 / Math.sqrt(L.cards);
      return [
        ...join(L.join || 1),
        ...cards.slice(0, n).map((c) => (L.cards === 1 ? c : { ...c, len: c.len * big, W: c.W * big })),
      ];
    },
    cen,
    top,
  };
}

// LOD: h voxel size, thr smallest limb that is sculpted, min smallest twig drawn at all, S tube sides, step links per ring, cards share of the leaf list, seg/across card grid
const LODS = [
  { hero: 3, h: 0.043, thr: 0.052, min: 0, S: 8, step: 1.0, thin: 1.8, cards: 1, seg: 2, across: 2 },
  { h: 0.07, thr: 0.095, min: 0.0045, S: 4, step: 2.2, thin: 3.6, cards: 1, seg: 1, across: 1 },
  { h: 0.135, thr: 0.15, min: 0.012, S: 4, step: 2.6, thin: 3.6, cards: 0.6, join: 2, seg: 1, across: 1 },
  { h: 0.23, thr: 0.21, min: 0.024, S: 3, step: 3.4, thin: 4, cards: 0.3, join: 4, seg: 1, across: 1 },
];

async function mesh({ ch }, sp, L, F) {
  // parallel-transported frame along every limb
  for (const c of ch) {
    const P = c.pts;
    let n = V(1, 0, 0);
    const d0 = P[1].p.clone().sub(P[0].p).normalize();
    if (Math.abs(d0.x) > 0.8) n.set(0, 0, 1);
    c.nr = P.map((p, i) => {
      const d = P[Math.min(P.length - 1, i + 1)].p
        .clone()
        .sub(P[Math.max(0, i - 1)].p)
        .normalize();
      n = n.clone().addScaledVector(d, -n.dot(d)).normalize();
      return n;
    });
  }
  const pos = [],
    nor = [],
    aA = [],
    ao = [],
    idx = [],
    caps = [],
    chain = [],
    blend = [];
  if (L.h)
    ch.forEach((c) => {
      const P = c.pts,
        par = c.par ? c.par.pts[Math.min(c.pi, c.par.pts.length - 1)].r : 0;
      let e = 0;
      while (e < P.length && P[e].r > L.thr) e++;
      if (c.root) e = P.length;
      c.end = e;
      if (e < 2 && !(par > L.thr * 1.6 && P[1].r > L.h * 0.55)) {
        c.end = 0;
        return;
      }
      const id = blend.length;
      blend.push(c.par ? clamp(Math.max(P[1].r * 1.5, par * 0.55), L.h * 1.6, 0.34) : 0.05);
      const last = Math.min(P.length - 1, Math.max(e, 3));
      c.end = Math.max(1, last - 1);
      for (let i = 0; i < last; i++) {
        const A = P[i],
          B = P[i + 1],
          end = i === last - 1 && !c.root;
        if (c.root && B.r < L.h * 0.22) break;
        const lo = c.root ? L.h * 0.52 : 0;
        caps.push(
          A.p.x,
          A.p.y,
          A.p.z,
          Math.max(lo, A.r),
          B.p.x,
          B.p.y,
          B.p.z,
          end ? B.r * 0.55 : Math.max(lo, B.r),
          A.s,
          B.s,
          ...c.nr[i].toArray(),
          ...c.nr[i + 1].toArray(),
        );
        chain.push(id);
      }
    });
  if (L.h) {
    const m = await ask({
      caps: new Float32Array(caps),
      chain: new Int32Array(chain),
      blend: new Float32Array(blend),
      h: L.h,
      lump: 0.3,
    });
    for (const [a, b] of [
      [pos, m.pos],
      [nor, m.nor],
      [aA, m.aA],
      [ao, m.ao],
      [idx, m.idx],
    ])
      for (let i = 0; i < b.length; i++) a.push(b[i]);
  }
  // thin wood: tapering tubes that start inside the sculpted limb
  for (const c of ch) {
    const P = c.pts;
    if (P.length < 2 || (L.h && c.root) || (!L.h && c.root && P[1].r < 0.08)) continue;
    let u = L.h ? c.end || 0 : 0;
    if (P[Math.min(P.length - 1, Math.ceil(u))].r < L.min) continue;
    const rings = [];
    for (
      ;
      u < P.length - 1;
      u += P[Math.floor(u)].r < 0.012 ? L.thin : L.step * (P[Math.floor(u)].r > 0.06 && !L.h ? 0.75 : 1)
    ) {
      const x = cr(P, u);
      if (x.r < L.min * 0.8 && rings.length > 1) break;
      rings.push(x);
    }
    rings.push(cr(P, Math.min(u, P.length - 1.0001)));
    if (rings.length < 2) continue;
    const S = Math.max(3, Math.round(clamp(L.S * (rings[0].r < 0.012 ? 0.3 : rings[0].r < 0.02 ? 0.62 : 1), 3, 12))),
      base = pos.length / 3;
    rings.forEach((x, j) => {
      const A = rings[Math.max(0, j - 1)].p,
        B = rings[Math.min(rings.length - 1, j + 1)].p,
        d = B.clone().sub(A).normalize(),
        n = c.nr[x.i].clone();
      n.addScaledVector(d, -n.dot(d)).normalize();
      const bi = d.clone().cross(n),
        r = j === rings.length - 1 ? x.r * 0.3 : x.r;
      for (let i = 0; i <= S; i++) {
        const a = (i / S) * 6.28318,
          C = Math.cos(a),
          s = Math.sin(a),
          nx = n.x * C + bi.x * s,
          ny = n.y * C + bi.y * s,
          nz = n.z * C + bi.z * s;
        pos.push(x.p.x + nx * r, x.p.y + ny * r, x.p.z + nz * r);
        nor.push(nx, ny, nz);
        aA.push(x.s, C * x.r, s * x.r, 0);
        ao.push(1);
        if (i && j) {
          const k = base + j * (S + 1) + i;
          idx.push(k - S - 2, k - S - 1, k - 1, k - 1, k - S - 1, k);
        }
      }
    });
  }
  // foliage: arched sprays on the thin wood, shaded as one crown and also as themselves
  const nn = V(),
    cen = F.cen,
    C = F.pick(L),
    m = C.length,
    sg = L.seg,
    ac = L.across;
  for (let q = 0; q < m; q++) {
    const c = C[q],
      b = pos.length / 3,
      W = c.W;
    for (let j = 0; j <= sg; j++) {
      const v = j / sg;
      let e,
        n0 = c.n0,
        side = c.side;
      if (c.P) {
        const u = Math.min(c.u + v * c.len, c.P.length - 1.001),
          x = cr(c.P, u),
          over = c.u + v * c.len - u,
          y = cr(c.P, Math.max(0, u - 0.3));
        const d = x.p.clone().sub(y.p).normalize();
        e = x.p.addScaledVector(d, over * 0.24);
        side = c.side.clone().addScaledVector(d, -c.side.dot(d)).normalize();
        n0 = side.clone().cross(d);
      }
      for (let i = 0; i <= ac; i++) {
        const u = (i / ac) * 2 - 1,
          p = c.P ? e.clone() : c.o.clone().addScaledVector(c.d, c.len * (v - 0.1 * v * v));
        p.addScaledVector(side, u * W);
        if (c.P) p.addScaledVector(n0, W * 0.22 * u * u * (c.fl ? 1 : -1));
        else {
          p.addScaledVector(n0, W * 0.28 * (1 - u * u) - v * v * c.len * 0.2 + u * v * c.wx * W);
          p.y -= v * v * c.len * 0.12;
        }
        nn.copy(p)
          .sub(cen)
          .normalize()
          .multiplyScalar(0.55)
          .addScaledVector(n0, 0.6)
          .addScaledVector(side, u * 0.35)
          .normalize();
        pos.push(p.x, p.y, p.z);
        nor.push(nn.x, nn.y, nn.z);
        aA.push(c.s, (c.fl ? -u : u) * 0.5 + 0.5, c.seed, 1 + v);
        ao.push(c.shade);
        if (i && j) {
          const k = b + j * (ac + 1) + i;
          idx.push(k - ac - 2, k - ac - 1, k - 1, k - 1, k - ac - 1, k);
        }
      }
    }
  }
  // close to you, single leaves stand clear of the sprays: folded, curled, hanging as they like
  if (L.hero && (sp.tile === 0 || sp.tile === 3)) {
    const hr = rng(sp.seed + 77),
      X = V(),
      Y = V(),
      Z = V();
    for (const c of C)
      for (let e = 0; e < L.hero; e++) {
        const at = hr(),
          a = hr() * 6.283,
          l = c.len * (0.2 + 0.1 * hr()),
          hw = l * (sp.tile ? 0.3 : 0.34),
          b = pos.length / 3,
          o = c.o
            .clone()
            .addScaledVector(c.d, c.len * at * 0.9)
            .addScaledVector(c.n0, c.W * 0.12 * (1 - at) - at * at * c.len * 0.2);
        o.y -= at * at * c.len * 0.12;
        X.copy(c.d)
          .multiplyScalar(0.55 + hr() * 0.5)
          .addScaledVector(c.side, Math.cos(a))
          .addScaledVector(c.n0, Math.sin(a) * 0.8)
          .addScaledVector(V(0, -1, 0), 0.15 + hr() * 0.5)
          .normalize();
        Z.set(hr() - 0.5, 1.1, hr() - 0.5).addScaledVector(c.n0, 0.5);
        Z.addScaledVector(X, -Z.dot(X)).normalize();
        Y.crossVectors(Z, X);
        const fold = 0.22 + hr() * 0.35,
          curl = 0.15 + hr() * 0.5,
          sd = hr();
        for (let j = 0; j <= 3; j++)
          for (let i = 0; i <= 2; i++) {
            const v = j / 3,
              u = i - 1,
              p = o
                .clone()
                .addScaledVector(X, l * v)
                .addScaledVector(Y, u * hw * (1 - 0.1 * fold))
                .addScaledVector(Z, Math.abs(u) * hw * fold - curl * l * v * v * 0.5);
            nn.copy(Z)
              .addScaledVector(Y, -u * fold)
              .addScaledVector(X, curl * v)
              .normalize()
              .multiplyScalar(0.75)
              .addScaledVector(p.clone().sub(cen).normalize(), 0.3)
              .normalize();
            pos.push(p.x, p.y, p.z);
            nor.push(nn.x, nn.y, nn.z);
            aA.push(c.s, 2 + (u * 0.5 + 0.5), sd, 1 + v);
            ao.push(Math.min(1, c.shade * 1.1));
            if (i && j) {
              const k = b + j * 3 + i;
              idx.push(k - 4, k - 3, k - 1, k - 1, k - 3, k);
            }
          }
      }
  }
  const G = new THREE.BufferGeometry(),
    n8 = new Int8Array(nor.length);
  for (let i = 0; i < nor.length; i++) n8[i] = clamp(Math.round(nor[i] * 127), -127, 127);
  const a8 = new Uint8Array(ao.length);
  for (let i = 0; i < ao.length; i++) a8[i] = clamp(ao[i] * 255, 0, 255);
  G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  G.setAttribute('normal', new THREE.BufferAttribute(n8, 3, true));
  G.setAttribute('aA', new THREE.Float32BufferAttribute(aA, 4));
  G.setAttribute('aO', new THREE.BufferAttribute(a8, 1, true));
  G.setIndex(
    idx.length / 3 && pos.length / 3 > 65535
      ? new THREE.Uint32BufferAttribute(idx, 1)
      : new THREE.Uint16BufferAttribute(idx, 1),
  );
  return { G, top: F.top };
}

// how far out the tree reaches at each height: 0.4 m slices up to 4 m
const outline = (G) => {
  const p = G.attributes.position,
    bins = Array.from({ length: 10 }, () => []);
  for (let i = 0; i < p.count; i++) {
    const k = Math.floor(p.getY(i) / 0.4);
    if (k >= 0 && k < 10) bins[k].push(Math.hypot(p.getX(i), p.getZ(i)));
  }
  return bins.map((b) => (b.length ? b.sort((x, y) => x - y)[Math.floor(b.length * 0.9)] : 0));
};
// where bark lies bare: places on a trunk or heavy limb, at a height you can see, with no leaves near. A shelf fungus grows only there
const leafKey = (x, y, z) => ((Math.floor(x * 3) + 64) * 128 + Math.floor(y * 3) + 8) * 128 + Math.floor(z * 3) + 64;
function skin(G) {
  const p = G.attributes.position,
    q = G.attributes.normal,
    a = G.attributes.aA,
    leaf = new Set(),
    bark = [];
  for (let i = 0; i < p.count; i++)
    if (a.getW(i) > 0.5 && p.getY(i) < 5) leaf.add(leafKey(p.getX(i), p.getY(i), p.getZ(i)));
  const near = (x, y, z) => {
    for (let c = -1; c < 2; c++)
      for (let b = -1; b < 2; b++)
        for (let e = -1; e < 2; e++) if (leaf.has(leafKey(x + c * 0.333, y + e * 0.333, z + b * 0.333))) return true;
    return false;
  };
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (
      a.getW(i) > 0.5 ||
      y < 0.35 ||
      y > 3.2 ||
      Math.abs(q.getY(i)) > 0.42 ||
      Math.hypot(a.getY(i), a.getZ(i)) < 0.15 ||
      a.getW(i) < -0.35
    )
      continue;
    const x = p.getX(i),
      z = p.getZ(i);
    if (near(x + q.getX(i) * 0.2, y, z + q.getZ(i) * 0.2)) continue;
    bark.push([x, y, z, q.getX(i), q.getZ(i)]);
  }
  return { bark, near };
}
// where the trunk is y metres above the ground, and how wide: [x, z, radius] in the tree's own measure
export function girth(t, scale, y0) {
  const k = Math.round(scale * 5) / 5 || 0.2,
    c = (t.girths ||= {}),
    key = k + '/' + y0;
  if (c[key]) return c[key];
  const p = t.geos[1].attributes.position,
    a = t.geos[1].attributes.aA,
    lo = (y0 - 0.28) / k,
    hi = (y0 + 0.28) / k,
    far = t.rad * 2.6 + (y0 / k) * 0.8;
  let x = 0,
    z = 0,
    R = t.rad,
    P = [];
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y > lo && y < hi && a.getW(i) <= 0.5 && Math.hypot(p.getX(i), p.getZ(i)) < far) P.push([p.getX(i), p.getZ(i)]);
  }
  if (P.length > 8)
    for (let n = 0; n < 4; n++) {
      const Q = P.filter((q) => Math.hypot(q[0] - x, q[1] - z) < R * 1.7);
      if (Q.length < 8) break;
      x = Q.reduce((s, q) => s + q[0], 0) / Q.length;
      z = Q.reduce((s, q) => s + q[1], 0) / Q.length;
      const D = Q.map((q) => Math.hypot(q[0] - x, q[1] - z)).sort((u, v) => u - v);
      R = Math.min(t.rad * 1.4, D[(D.length * 0.7) | 0]);
    }
  return (c[key] = [x, z, R]);
}
// The shapes take a while to grow, so they are kept in bake/trees.bin (written by tools/export.cjs). Without that file, or after any change to the numbers below, they grow here.
// The stamp is made from the text of the code that grows them. The kept trees were packed before that code was laid out for reading; it grows the very same trees, so their stamp still counts.
const SAME = { 4068624336: 3970991572 };
const KIN = ['position', 'normal', 'aA', 'aO'],
  stamp = () => {
    let h = 7;
    for (const c of JSON.stringify([SHAPES, LODS]) +
      SHAPES.map((s) => s.grow).join() +
      grow +
      foliage +
      mesh +
      colonise +
      trunk)
      h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
    return SAME[h >>> 0] ?? h >>> 0;
  };
export function pack(tg) {
  // positions to a third of a millimetre, everything else in bytes and halves
  const H = THREE.DataUtils.toHalfFloat,
    parts = [],
    head = {
      stamp: stamp(),
      T: tg.map((t) => ({
        h: t.h,
        reach: t.reach,
        G: t.geos.slice(0, 4).map((g) => {
          const p = g.attributes.position,
            m = Math.max(
              ...[0, 1, 2].map((k) => {
                let v = 0;
                for (let i = k; i < p.array.length; i += 3) v = Math.max(v, Math.abs(p.array[i]));
                return v;
              }),
            );
          const P = new Int16Array(p.array.length).map((_, i) => Math.round((p.array[i] / m) * 32767)),
            A = new Uint16Array(g.attributes.aA.array.length).map((_, i) => H(g.attributes.aA.array[i])),
            I = g.index.array;
          parts.push(
            fold(P, 3),
            fold(g.attributes.normal.array, 3),
            fold(A, 4),
            fold(g.attributes.aO.array, 1),
            fold(I, 0),
          );
          return { m, v: p.count, i: I.length, w: I.BYTES_PER_ELEMENT };
        }),
      })),
    };
  const j = new TextEncoder().encode(JSON.stringify(head)),
    pad = (n) => (n + 3) & ~3,
    n = 4 + pad(j.length) + parts.reduce((s, p) => s + pad(p.byteLength), 0),
    o = new Uint8Array(n);
  new DataView(o.buffer).setUint32(0, j.length, true);
  o.set(j, 4);
  let at = 4 + pad(j.length);
  for (const p of parts) {
    o.set(new Uint8Array(p.buffer, p.byteOffset, p.byteLength), at);
    at += pad(p.byteLength);
  }
  return o;
}
async function kept() {
  try {
    const f = await get(TREES),
      b = await new Response(f.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
      l = new DataView(b).getUint32(0, true),
      head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, l)));
    if (head.stamp !== stamp()) {
      console.info('the kept trees are of an older kind');
      return null;
    }
    let at = 4 + ((l + 3) & ~3);
    const take = (C, n, k) => {
        const a = new Uint8Array(b, at, n * C.BYTES_PER_ELEMENT);
        at += (a.byteLength + 3) & ~3;
        return unfold(a, C, k);
      },
      F = THREE.DataUtils.fromHalfFloat,
      half = new Float32Array(65536);
    for (let i = 0; i < 65536; i++) half[i] = F(i);
    return head.T.map((t) => ({
      h: t.h,
      reach: t.reach,
      geos: t.G.map((g) => {
        const G = new THREE.BufferGeometry(),
          P = take(Int16Array, g.v * 3, 3),
          p = new Float32Array(P.length);
        for (let i = 0; i < P.length; i++) p[i] = (P[i] / 32767) * g.m;
        const n = take(Int8Array, g.v * 3, 3),
          h = take(Uint16Array, g.v * 4, 4),
          a = new Float32Array(h.length);
        for (let i = 0; i < a.length; i++) a[i] = half[h[i]];
        const o = take(Uint8Array, g.v, 1),
          I = take(g.w === 4 ? Uint32Array : Uint16Array, g.i, 0);
        G.setAttribute('position', new THREE.BufferAttribute(p, 3));
        G.setAttribute('normal', new THREE.BufferAttribute(n, 3, true));
        G.setAttribute('aA', new THREE.BufferAttribute(a, 4));
        G.setAttribute('aO', new THREE.BufferAttribute(o, 1, true));
        G.setIndex(new THREE.BufferAttribute(I, 1));
        return G;
      }),
    }));
  } catch (e) {
    console.info('no kept trees: ' + e.message);
    return null;
  }
}
export async function treeGeos(fresh) {
  const K = fresh ? null : await kept(),
    out =
      K ||
      (await Promise.all(
        SHAPES.map(async (sp) => {
          const sk = grow(sp),
            F = foliage(sk, sp),
            m = await Promise.all(
              LODS.map((L) => mesh(sk, sp, sp.cell ? { ...L, h: L.h * sp.cell, step: L.step * 1.15 } : L, F)),
            );
          return { geos: m.map((x) => x.G), h: m[0].top, reach: outline(m[1].G) };
        }),
      ));
  if (!K) restSculptors();
  return out.map((t, i) => {
    const sp = SHAPES[i];
    return { ...t, kept: !!K, rad: sp.girth || sp.rad, hollow: !!sp.hollow, tile: sp.tile, ...skin(t.geos[1]) };
  });
}

// ---------- far trees are photographs, taken from eight sides: normals, shade and outline in one, what the leaves are made of in the other ----------
const DIM = { value: Array.from({ length: NS }, () => new THREE.Vector2(1, 1)) },
  IMP = { value: null },
  IMQ = { value: null },
  VIEWS = 8;
export function photograph(renderer, tg) {
  const N = 208,
    mk = () =>
      new THREE.WebGLRenderTarget(N * NS, N * VIEWS, {
        samples: AA,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
        anisotropy: 4,
      }),
    T = [mk(), mk()],
    S = new THREE.Scene(),
    cam = new THREE.OrthographicCamera(-1, 1, 1, 0, 0.1, 80);
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uLeafA: U.uLeafA, uLeafB: U.uLeafB, uT: { value: 0 }, uK: { value: 0 } },
    vertexShader:
      'attribute vec4 aA; attribute float aO; varying vec4 vA; varying vec3 vN; varying float vO; void main(){ vA=aA; vN=mat3(viewMatrix)*normal; vO=aO; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D uLeafA,uLeafB; uniform float uT,uK; ${ATLAS} varying vec4 vA; varying vec3 vN; varying float vO;
    void main(){ vec3 n=normalize(vN), b=vec3(0.,.5,0.); float lf=step(.5,vA.w); if(lf>.5){ vec2 q=atl(vec2(vA.y,vA.w-1.),uT); vec4 s=texture2D(uLeafA,q,-1.); float a=s.a; if(abs(uT-1.)<.5&&vA.y<1.5){ float v=vA.w-1.,u=abs(vA.y*2.-1.); a*=1.-smoothstep(.0,.42,u-(1.08-v*v)); } if(a<.45) discard; n=normalize(n+vec3(s.rg-.5,0.)); vec3 e=texture2D(uLeafB,q,-1.).rgb; b=vec3(e.r*e.r,e.g,s.b); }
      if(n.z<0.) n.z=-n.z; gl_FragColor=uK<.5?vec4(n.xy*.5+.5,lf*.5+vO*.49,1.):vec4(b,1.); }`,
  });
  const ac = renderer.autoClear;
  renderer.autoClear = false;
  renderer.setClearColor(0x000000, 0);
  note(tg.flatMap((g) => g.geos));
  for (const only of [0, 1]) {
    tg.forEach((g, i) => {
      const G = g.geos[0],
        p = G.attributes.position;
      let W = 0,
        H = 0;
      for (let k = 0; k < p.count; k++) {
        W = Math.max(W, Math.hypot(p.getX(k), p.getZ(k)));
        H = Math.max(H, p.getY(k));
      }
      W *= 1.02;
      H *= 1.02;
      cam.left = -W;
      cam.right = W;
      cam.top = H;
      cam.bottom = -0.1;
      cam.updateProjectionMatrix();
      m.uniforms.uT.value = g.tile;
      const o = new THREE.Mesh(G, m);
      o.frustumCulled = false;
      S.add(o);
      T.forEach((t, k) => {
        if (only === 1 - k) return;
        m.uniforms.uK.value = k;
        t.scissorTest = true;
        for (let v = 0; v < VIEWS; v++) {
          const a = (v / VIEWS) * 6.28318;
          cam.position.set(Math.sin(a) * 40, 0, Math.cos(a) * 40);
          cam.lookAt(0, 0, 0);
          t.viewport.set(i * N, v * N, N, N);
          t.scissor.set(i * N, v * N, N, N);
          renderer.setRenderTarget(t);
          renderer.clear();
          renderer.render(S, cam);
        }
      });
      S.remove(o);
      DIM.value[i].set(W, H);
      if (i) {
        g.geos[4] = tg[0].geos[4];
        return;
      } // one card serves every shape
      const q = new THREE.BufferGeometry();
      q.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
      q.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
      const e = 0.006;
      q.setAttribute(
        'aA',
        new THREE.Float32BufferAttribute([0, e, e, 4, 0, 1 - e, e, 4, 0, e, 1 - e, 4, 0, 1 - e, 1 - e, 4], 4),
      );
      q.setAttribute('aO', new THREE.Float32BufferAttribute([1, 1, 1, 1], 1));
      q.setIndex([0, 1, 2, 2, 1, 3]);
      g.geos[4] = q;
    });
    renderer.setRenderTarget(null);
    dry(renderer, T[only]);
  } // one after the other, so their brushes are never held together
  renderer.setRenderTarget(null);
  renderer.autoClear = ac;
  renderer.setClearColor(0x010208, 1);
  IMP.value = T[0].texture;
  IMQ.value = T[1].texture;
}
// fallen wood: a mossy log and a broken branch, in the same skin as the living trees
export function fallen(kind) {
  const r = rng(300 + kind),
    caps = [],
    chain = [],
    blend = [],
    limb = (p, d, L, r0, r1, n, wob) => {
      const id = blend.length;
      blend.push(Math.max(0.03, r0));
      let q = p.clone(),
        e = d.clone(),
        out = [];
      for (let i = 0; i < n; i++) {
        const a = q.clone();
        e.add(V((r() - 0.5) * wob, (r() - 0.5) * wob * 0.5, (r() - 0.5) * wob)).normalize();
        q = q.clone().addScaledVector(e, L / n);
        const ra = lerp(r0, r1, i / n),
          rb = lerp(r0, r1, (i + 1) / n),
          nx = V(0, 1, 0).addScaledVector(e, -e.y).normalize();
        caps.push(
          a.x,
          a.y,
          a.z,
          ra,
          q.x,
          q.y,
          q.z,
          rb,
          (i * L) / n,
          ((i + 1) * L) / n,
          nx.x,
          nx.y,
          nx.z,
          nx.x,
          nx.y,
          nx.z,
        );
        chain.push(id);
        out.push([q, e.clone(), rb]);
      }
      return out;
    };
  const main = kind
    ? limb(V(-1, 0.05, 0), V(1, 0.02, 0), 2.1, 0.05, 0.012, 9, 0.28)
    : limb(V(-1.6, 0.13, 0), V(1, 0, 0), 3.3, 0.19, 0.13, 9, 0.07);
  (kind ? [2, 3, 5, 6] : [2, 5, 6]).forEach((k, i) => {
    const [p, d, q] = main[k],
      s = i % 2 ? 1 : -1;
    limb(
      p,
      d
        .clone()
        .multiplyScalar(kind ? 0.8 : 0.3)
        .add(V(0, 0.15 + r() * 0.5, s))
        .normalize(),
      kind ? 0.6 + r() * 0.5 : 0.22 + r() * 0.4,
      q * (kind ? 0.65 : 0.42),
      q * (kind ? 0.18 : 0.3),
      4,
      0.3,
    );
  });
  return [kind ? 0.013 : 0.03, kind ? 0.028 : 0.06].map((h) => {
    const m = sculpt({
        caps: new Float32Array(caps),
        chain: new Int32Array(chain),
        blend: new Float32Array(blend),
        h,
        lump: 0.4,
      }),
      G = new THREE.BufferGeometry();
    G.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
    G.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3));
    G.setAttribute('aA', new THREE.BufferAttribute(m.aA, 4));
    G.setAttribute('aO', new THREE.BufferAttribute(m.ao, 1));
    G.setIndex(new THREE.BufferAttribute(m.idx, 1));
    return G;
  });
}

// iA: hue, seed, touchTime, touchDist · iB: glow level, scale, –, foliage tile
// three small programs instead of one large: 1 the photographs, 2 leaves, 3 wood. A headset pays for the largest program on every pixel, even for the parts it skips
const KINDS = /* glsl */ `
#if KIND==1
#define CARD(x) true
#else
#define CARD(x) false
#endif
#if KIND==2
#define LEAF(x) true
#else
#define LEAF(x) false
#endif
#if defined(LITE) && KIND==2
varying vec2 vMs;
#endif
#if defined(PRE) && KIND==2
#define PREDONE
uniform float uFirst;
#endif
`;
// PRE: a crown is many leaves behind each other. First only their outlines are drawn, then each pixel is coloured once, for the one leaf that is seen there
export const treeMaterials = () => {
  const [wood, first, leaf, card] = [3, 2, 2, 1].map(treeMaterial);
  first.colorWrite = false;
  leaf.tag = first.tag = 'leaf';
  wood.tag = 'wood';
  first.uniforms.uFirst = { value: 1 };
  leaf.uniforms.uFirst = { value: 0 }; // the same program twice, or their depths would not agree to the last bit
  const set = (d) => {
    const on = 'PRE' in d;
    first.visible = on;
    leaf.depthFunc = on ? THREE.EqualDepth : THREE.LessEqualDepth;
    leaf.depthWrite = !on;
  };
  leaf.dressed = set;
  set(leaf.defines);
  return { card, leaf, wood, all: [wood, first, leaf, card] };
};
// sorts the triangles of a tree into wood, leaves and photograph, so each is drawn by its own program
export function byKind(g, M) {
  const ix = g.index,
    w = g.attributes.aA.array,
    P = [[], [], [], []];
  for (let i = 0; i < ix.count; i += 3) {
    const k = w[ix.array[i] * 4 + 3];
    P[k > 2.5 ? 3 : k > 0.5 ? 2 : 0].push(ix.array[i], ix.array[i + 1], ix.array[i + 2]);
  }
  const only = P.findIndex((p) => p.length === ix.count);
  if (only >= 0 && only !== 2) return M.all[only];
  let at = 0;
  g.clearGroups();
  P.forEach((p, k) => {
    if (!p.length) return;
    ix.array.set(p, at);
    if (k === 2) g.addGroup(at, p.length, 1);
    g.addGroup(at, p.length, k);
    at += p.length;
  });
  ix.needsUpdate = true;
  return M.all;
}
export const treeMaterial = (kind) =>
  mat(
    KINDS +
      /* glsl */ `
  invariant gl_Position;
  float bow(float h){ return .018*h*clamp(h*.3,0.,1.); }      // how far a wave bends a tree this high up
  attribute vec4 aA, iA, iB; attribute float aO; uniform vec2 uDim[${NS}];
  varying vec3 vP, vN, vR, vO; varying vec4 vA, vI; varying float vS, vH, vT, vAO, vIn;
  void main(){
    if(CARD(aA.w>2.5)){ // a photograph of the tree, turned towards you
      vec3 o=instanceMatrix[3].xyz; vec2 t=normalize(uHead.xz-o.xz); float s=length(instanceMatrix[0].xyz); vec3 rt=vec3(t.y,0.,-t.x);
      vec2 l=vec2(dot(instanceMatrix[0].xz,t),dot(instanceMatrix[2].xz,t)); vH=fract(atan(l.x,l.y)/6.28318)*8.;      // which of the eight photographs shows this side
      vec2 dm=uDim[int(iB.z+.5)]; vec3 q=vec3(position.x*dm.x,position.y>.5?dm.y:-.1,0.); vP=o+rt*q.x*s+instanceMatrix[1].xyz*q.y;
#ifdef REAL
      vP.xz+=bent(o)*bow(q.y*s);
#endif
      vN=vec3(t.x,1.,t.y); vR=rip(vP); vO=q; vA=aA; vI=iA; vT=iB.z; vAO=1.; vS=vIn=0.; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); return; }
    vec4 w=instanceMatrix*vec4(position,1.);
    vec3 root=instanceMatrix[3].xyz; float hgt=max(w.y-root.y,0.), leaf=step(.5,aA.w), rad=length(aA.yz);
    float thin=leaf>.5?1.:1.-smoothstep(.01,.10,rad);
    float ph=uTime*.45+root.x*.23+root.z*.31;                 // whole-tree sway, slow as breathing
    vec2 sway=vec2(sin(ph),cos(ph*.83+1.))*.0016*hgt*hgt;
    sway+=vec2(sin(uTime*.9+aA.x*1.7+iA.y*9.),cos(uTime*.8+aA.x*1.5))*.014*thin*min(hgt*.3,1.);
    w.xz+=sway;
#ifdef REAL
    w.xz+=bent(root)*(bow(hgt)+.05*thin*min(hgt*.3,1.));
#endif
    float at=uTime-iA.z; float hit=exp(-at*1.1)*step(0.,at)*smoothstep(1.,3.5,distance(w.xyz,uHead)); w.xz+=normalize(w.xz-root.xz+1e-3)*.025*hit*sin(at*9.)*min(hgt*.3,1.)*thin;
    float wil=1.-step(.5,abs(iB.w-1.)); if(wil>.5&&thin>.5){ float dn=smoothstep(3.6,8.5,aA.x); w.xz+=(vec2(sin(uTime*.62+root.x+position.x*1.3+position.z*.7),cos(uTime*.53+root.z+position.z*1.2-position.x*.6))*.075+vec2(sin(uTime*1.35+position.x*3.1),sin(uTime*1.2+position.z*3.3))*.016)*dn*dn; for(int i=0;i<2;i++){ vec3 h=w.xyz-uHandP[i].xyz; w.xz+=h.xz*exp(-dot(h,h)*9.)*1.2; } }
    if(leaf>.5){ float fl=(aA.w-1.)*mix(1.,.22,wil); w.xyz+=vec3(sin(uTime*1.3+aA.z*50.),sin(uTime*1.+aA.z*90.)*.7,cos(uTime*1.2+aA.z*70.))*.022*fl; }
    if(uTrip>.01){ float hb=heart(root); // the whole tree draws breath: the crown widens, and a slow swelling climbs the wood
      if(leaf>.5||thin>.5) w.xyz+=vec3(w.xz-root.xz,hgt*.25).xzy*uTrip*.050*(hb-.3)*smoothstep(.8,3.5,hgt); else w.xyz+=normalize(mat3(instanceMatrix)*normal)*min(rad,.5)*uTrip*.075*sin(aA.x*1.9-uBeat*6.283*.75)*smoothstep(.2,1.4,hgt); }
    vP=w.xyz; vO=position; vN=normalize(mat3(instanceMatrix)*normal); vA=aA; vI=iA; vT=iB.w; vH=iB.x; vAO=aO; vIn=0.; if(iB.z>${NS - 1}.-.5&&leaf<.5) vIn=smoothstep(.15,-.25,dot(normalize(normal.xz+1e-4),normalize(position.xz+1e-4)))*(1.-smoothstep(3.0,3.9,position.y));   // within the hollow the trunk shades itself
    float r=abs(aA.x-iA.w)-at*1.7; vS=step(0.,at)*step(at,22.)*(exp(-r*r*1.4)*(1.-min(at/9.,1.))+.62*smoothstep(.3,-1.2,r)*exp(-max(at+min(r,0.)*-.12-1.5,0.)*.16)*(1.-smoothstep(15.,22.,at)));
    vR=rip(vP); gl_Position=projectionMatrix*viewMatrix*w;
#if defined(LITE) && KIND==2
    vMs.x=moonC(vP,max(vP.y-textureLod(uHgt,wuv(vP.xz),0.).r,0.),vMs.y);     // the moon's share, leaf corner by leaf corner
#endif

  }`,
    KINDS +
      /* glsl */ `
  uniform sampler2D uLeafA, uLeafB, uBark, uSkin, uImp, uImq;
  varying vec3 vP, vN, vR, vO; varying vec4 vA, vI; varying float vS, vH, vT, vAO, vIn;
  #define gH min(vH,1.35)
  ${ATLAS}
  // leaf green first, then the wood's own dream of it
  vec3 leafC(float hue,float id,float tone){ vec3 g=mix(vec3(.026,.070,.040),vec3(.078,.112,.026),id); vec3 d=pal(hue); d=d/(dot(d,vec3(.3,.5,.2))+.12); return mix(g,d*vec3(.046,.050,.044),.40)*(.42+1.05*tone); }
  // follow a coordinate across the surface: gives the bark its grain direction without storing one
  vec3 grad(vec3 dx,vec3 dy,vec3 N,float f){ vec3 a=cross(dy,N),b=cross(N,dx); float d=dot(dx,a); return sign(d)*(dFdx(f)*a+dFdy(f)*b)/max(abs(d),1e-9); }
  void main(){
    SWAYS
#ifdef REAL
    gW=wave(vP);
#endif
    if(CARD(vA.w>2.5)){ // the same light and the same leaf colours as the real tree, read from its photographs
      float ig=GRAIN; float view=mod(floor(vH+.5+(ig-.5)*.35),8.); vec2 uv=vec2((vT+vA.y)/${NS}.,(view+vA.z)/8.), ux=dFdx(vec2(vA.y/${NS}.,vA.z/8.)), uy=dFdy(vec2(vA.y/${NS}.,vA.z/8.));
      vec4 t=textureGrad(uImp,uv,ux,uy); float a=clamp((t.a-.40)*3.2+.5,0.,1.); if(a<.05) discard;
#ifdef TAA
      if(uTaa>.5){ if(a<GRAIN) discard; a=1.; }          // one sample a pixel cannot be half covered: the edge is spread over the frames instead
#endif
      vec3 b=textureGrad(uImq,uv,ux,uy).rgb/max(t.a,.05); t.rgb/=max(t.a,.05);
      vec2 n=t.rg*2.-1.; vec3 F=vec3(vN.x,0.,vN.z), N=normalize(vec3(F.z,0.,-F.x)*n.x+vec3(0.,n.y,0.)+F*sqrt(max(1.-dot(n,n),.02))), V=normalize(cameraPosition-vP);
      float lf=smoothstep(.44,.52,t.b), sh=clamp(mix(t.b*2.,t.b*2.-1.,lf),0.,1.), nv=max(dot(N,V),0.); vec3 w=vP*.055; float f1=texture2D(uNoise,w.xz+w.y*.41+uTime*.00055).r, 
#ifdef LITE
 f2=f1,
#else
 f2=texture2D(uNoise,w.zy*1.7-w.x*.6+f1*.45-uTime*.0004).r,
#endif
 flow=f1*.6+f2*.7-.65, hue=vI.x+flow*.34+(1.-sh)*.13+(1.-nv)*.07, ao=sh*sh*.86;
      vec3 li, bk; night2(vP,N,li,bk); float into=max(dot(-V,uMoon),0.); vec3 al=leafC(hue,.5,b.g), lc=al*li*3.0*ao+(al*al*vec3(9.5,10.5,6.)+al*.30)*bk*2.9*b.b*(.55+.9*into*into*into)*ao;
#ifdef REAL
      lc*=share(al*3.,(al*al*vec3(9.5,10.5,6.)+al*.30)*2.9*b.b*(.55+.9*into*into*into));
#endif
      lc+=pal(hue)*b.r*.010*(.25+.75*sh); lc=over(lc,glossK(vP,N,V,.6,.035,gSh),.25*ao);
      vec3 c=mix(vec3(.078,.066,.056)*li*3.6*mix(.65,1.,sh),lc,lf); if(uTrip>.01) c+=hued(hue+.10+.18*heart(vP))*lf*sh*(.004+.040*flare(vP)+.08*gW)*uTrip*uTripG; finish(mist(c+vR*.04,vP),a); return; }
    vec3 V=cameraPosition-vP; float L=length(V); V/=L;
#ifdef PREDONE
    if(uFirst>.5)
#endif
    if(L<.7){ float cl=LEAF(vA.w>.5)?smoothstep(.25,.65,L):smoothstep(.12,.48,L); if(cl<GRAIN) discard; }   // what is right at your eyes parts for you
    vec3 N=normalize(vN), dx=dFdx(vP), dy=dFdy(vP); vec3 c; float al=1.;
    float near=1.-smoothstep(2.,16.,L);                       // presence: far things rest
    if(LEAF(vA.w>.5)){
      vec2 lu=vec2(vA.y,vA.w-1.); float one=step(1.5,vA.y); vec4 t=texture2D(uLeafA,atl(lu,vT)); float hng=step(abs(vT-1.),.5); al=t.a*(1.+min(L*.035,1.1)*(1.-.45*hng)); if(hng>.5){ float v=vA.w-1., u=abs(vA.y*2.-1.), nz=texture2D(uNoise,vec2(vA.y*.9+vA.z*7.,v*.35+vA.z*3.)).r-.5; al*=1.-smoothstep(.0,.42,u-(1.08-1.0*v*v)+nz*.5); }   // hanging sprays thin out to a trailing point
      float b2l=max(log2(max(length(dFdx(vA.yw)),length(dFdy(vA.yw)))*1024.),0.)+.8;
#ifdef PREDONE
      if(uFirst<.5) al=1.; else
#endif
      { vec3 gn=normalize(cross(dx,dy)); float edge=abs(dot(gn,V)); al*=mix(mix(smoothstep(.03,.24,edge),1.,max(one,hng)),1.,smoothstep(6.,20.,L));       // a flat spray seen from its side gives way to the ones behind it
      al=clamp((al-.45)/max(fwidth(al),.02)+.5,0.,1.); if(al<.05) discard;
#ifdef TAA
      if(uTaa>.5){ if(al<GRAIN) discard; al=1.; }          // one sample a pixel cannot be half covered: the edge is spread over the frames instead
#endif
      }
#ifdef PREDONE
      if(uFirst>.5){ gl_FragColor=vec4(0.,0.,0.,al); return; }
#endif

#ifdef PLAIN
      gl_FragColor=vec4(.012,.030,.018,al); return;
#endif
      vec4 b=texture2D(uLeafB,atl(lu,vT)); float id=fract(sat((b.a-.12)/.76)+one*vA.z*7.);                  // every leaf its own small self
      bool top=gl_FrontFacing;
#ifdef LITE
      vec3 N1=top?N:-N; if(L<14.){ vec3 T=normalize(grad(dx,dy,N,vA.y)+1e-6), B=normalize(grad(dx,dy,N,vA.w)+1e-6); N=bend3(N1,T,B,t.rg,mix(1.25,.95,one)*(top?1.:.8)*(1.-smoothstep(7.,14.,L))); } else N=N1;   // past 14 m a leaf is a pixel or two: its own relief is no longer seen
#else
      vec3 T=normalize(grad(dx,dy,N,vA.y)+1e-6), B=normalize(grad(dx,dy,N,vA.w)+1e-6); if(!top) N=-N;
      vec3 N1=N; N=bend3(N,T,B,t.rg,mix(1.25,.95,one)*(top?1.:.8));
#endif
      // colour drifts through the crown like weather: warped slowly through space, minutes long, never flickering
      vec3 w=vP*.055; float f1=texture2D(uNoise,w.xz+w.y*.41+uTime*.00055).r, 
#ifdef LITE
      f2=f1,
#else
      f2=texture2D(uNoise,w.zy*1.7-w.x*.6+f1*.45-uTime*.0004).r,
#endif
      flow=f1*.6+f2*.7-.65;
      float nv=max(dot(N,V),0.), hue=vI.x+(vA.z-.5)*.05+(id-.5)*.07+flow*.34+(1.-vAO)*.13+(1.-nv)*.05;
      // a second layer of veins lies under the skin and slides as you move your head
#ifndef LITE
      vec2 Vt=vec2(dot(V,T),dot(V,B))/(nv+.45); vec3 b2=vec3(0.); if(L<9.) b2=textureLod(uLeafB,atl(vec2(clamp(vA.y-2.*one-Vt.x*.022,0.,1.)+2.*one,vA.w-1.-Vt.y*.022),vT),b2l).rgb*(1.-smoothstep(6.,9.,L));
#else
      vec3 b2=vec3(0.); if(L<3.6){ vec3 T=normalize(grad(dx,dy,N1,vA.y)+1e-6), B=normalize(grad(dx,dy,N1,vA.w)+1e-6); vec2 Vt=vec2(dot(V,T),dot(V,B))/(nv+.45); b2=textureLod(uLeafB,atl(vec2(clamp(vA.y-2.*one-Vt.x*.022,0.,1.)+2.*one,vA.w-1.-Vt.y*.022),vT),b2l).rgb*(1.-smoothstep(2.2,3.6,L)); }
#endif
      float ao=vAO*mix(.42,1.,b.b)*mix(.75,1.,vAO);
      // young leaves yellow, old ones blue; the skin on top darker and waxed, the underside pale and dull
      vec3 lf=leafC(hue,id,b.g); if(!top) lf=mix(lf,vec3(dot(lf,vec3(.35,.45,.2))),.30)*1.25+.004;
      vec3 li, bk;
#if defined(LITE) && KIND==2
#ifdef REAL
      gA=air(vP);
#endif
      { Air a=air(vP); float mw=dot(N,uMoon); gSh=vMs.x*nigh().x; vec3 sg=MOON*vec3(.17,.30,.12)*(vMs.y*uMoonK); li=around(a,N)+moonOn(mw)*gSh+sg; bk=around(a,-N)+moonOn(-mw)*gSh+sg; }
      vec3 lF=L<16.?lamps(vP,N)*(1.-smoothstep(11.,16.,L)):vec3(0.), lB=lF*.7;
#else
      night2(vP,N,li,bk); vec3 lF=lamps(vP,N), lB=lamps(vP,-N);
#endif
      float into=max(dot(-V,uMoon),0.);
      // light that came through the blade: greener and purer than what bounces off it, stopped by the veins, fiercest with the moon behind
      float thr=t.b*(.55+.9*into*into*into); vec3 thru=lf*lf*vec3(9.5,10.5,6.)+lf*.30;
#ifdef REAL
      c=(lf*(li*2.7+lF*2.7)+thru*bk*2.9*thr)*ao*share(lf*2.7,thru*2.9*thr);      // bk has the moving lights in it already
#else
      c=lf*(li*2.7+lF*2.)*ao+thru*(bk*2.9+lB*1.2)*thr*ao;
#endif
      c=over(c,glossK(vP,normalize(mix(N,N1,.25)),V,top?mix(.30,.46,id):.62,top?.045:.028,gSh),(top?.62:.22)*ao*mix(.5,1.,vAO));
      float tide=.5+.5*sin(uTime*.045+flow*7.+vI.y*6.);
      c+=pal(hue)*b.r*b.r*(.010+.085*near)*gH*(.25+.75*vAO)*(.35+.65*tide);
      c+=pal(hue+.15)*b2.r*(1.-.6*b.r)*(.003+.036*near*tide)*gH*(.5+.5*vAO);
      c+=pal(hue)*vS*(.035+1.35*b.r)+vec3(.9,1.,1.)*vS*vS*b.r*b.r*.30+vR*(.08+.7*b.r);
      if(uTrip>.01){ float hb=unlit(flare(vP),vS); c+=(hued(hue+.10+.18*hb)*b.r*(.020+.20*hb+.40*unlit(gW,vS))+pal(hue+.42)*b2.r*(1.-b.r)*.055*hb+pal(hue*1.0+nv*.6+flow)*pow(1.-nv,2.)*.020)*uTrip*uTripG*(.4+.6*vAO)*gH; }
    } else {
      if(!gl_FrontFacing) N=-N;
      float weld=sat(-vA.w), rad=length(vA.yz), thick=smoothstep(.012,.09,rad);
      vec3 gx=grad(dx,dy,N,vA.x), ax_=dFdx(vA.xyz), ay_=dFdy(vA.xyz), A=normalize(gx+vec3(0.,1e-5,0.)), T=cross(A,N);
      vec2 cs=vA.yz/max(rad,1e-4); float wx=smoothstep(.35,.65,abs(cs.y)); float s=vA.x+vI.y*7.-uFlow; if(uTrip>.01){ vec4 fw=textureLod(uNoise,vec2(s*.21,cs.x*.12+cs.y*.09)+vI.y+uTime*.0035,4.); s+=(fw.r-.5)*.60*uTrip; }   // bark that has remembered it is a river
      float k=mix(1.9,1.05,thick);
      // within two metres the bark has true depth: your line of sight is followed down into the furrows, and the moon's line back out of them
      vec4 Q=vA; float ps=1., pn=(1.-smoothstep(${relief ? '1.8,3.' : '1.2,2.3'},L))*thick*(1.-weld)*smoothstep(.05,.10,rad);
      if(pn>.02){ vec3 ga=cross(dy,N), gb=cross(N,dx); float gd=dot(dx,ga); gd=sign(gd)/max(abs(gd),1e-9); vec3 gy=(ax_.y*ga+ay_.y*gb)*gd, gz=(ax_.z*ga+ay_.z*gb)*gd; float D=.026*pn, vn=dot(N,V), kk=k*.62; bool sideY=wx>.5; vec2 b0=sideY?vec2(vA.y*k,s*kk):vec2(vA.z*k+.37,s*kk); vec3 S=(N*vn-V)/max(vn,.42)*D, dq=vec3(dot(gx,S),dot(gy,S),dot(gz,S)); vec2 st=vec2((sideY?dq.y:dq.z)*k,dq.x*kk);
        float d=1., pd=0., ph=1.-textureLod(uBark,b0,1.).b; for(int i=1;i<=${relief ? 12 : 4};i++){ float z=float(i)${relief ? '/12.' : '*.25'}, hh=1.-textureLod(uBark,b0+st*z,1.).b; if(hh<=z){ float e0=ph-pd, e1=z-hh; d=mix(pd,z,e0/max(e0+e1,1e-4)); break; } pd=z; ph=hh; }
        Q.xyz+=dq*d; s+=dq.x*d; float ml=dot(N,uMoon); if(ml>.04){ vec3 S2=(uMoon-N*ml)/max(ml,.30)*D; vec2 s2=vec2((sideY?dot(gy,S2):dot(gz,S2))*k,dot(gx,S2)*kk), b1=b0+st*d; float oc=d*.5-(1.-textureLod(uBark,b1+s2*d*.5,1.).b); ps=1.-.80*pn*smoothstep(.01,.20,oc); } }
#ifndef LITE
      vec4 t=mix(texture2D(uBark,vec2(Q.z*k+.37,s*k*.62)),texture2D(uBark,vec2(Q.y*k,s*k*.62)),wx);
#else
      vec2 bz=vec2(Q.z*k+.37,s*k*.62), by=vec2(Q.y*k,s*k*.62); vec4 t=wx<.01?texture2D(uBark,bz):wx>.99?texture2D(uBark,by):mix(texture2D(uBark,bz),texture2D(uBark,by),wx);
#endif
      float sg=mix(sign(cs.x),-sign(cs.y),wx); t.r=(t.r-.5)*sg+.5;
      if(weld>.01){ vec3 an=abs(N); vec4 to=an.x>an.z?texture2D(uBark,vO.zy*vec2(1.1,.7)):texture2D(uBark,vO.xy*vec2(1.1,.7)); t=mix(t,to,weld*.75); }
      float fine=1.-smoothstep(1.5,6.,L);
#ifdef LITE
      vec4 fi=vec4(.5); if(fine>.01){ vec2 fz=vec2(Q.z*k*3.7,s*k*2.1), fy=vec2(Q.y*k*3.7,s*k*2.1); fi=mix(fi,wx<.01?texture2D(uBark,fz):wx>.99?texture2D(uBark,fy):mix(texture2D(uBark,fz),texture2D(uBark,fy),wx),fine); }
#else
      vec4 fi=mix(texture2D(uBark,vec2(Q.z*k*3.7,s*k*2.1)),texture2D(uBark,vec2(Q.y*k*3.7,s*k*2.1)),wx);
#endif
      float dist=1./(1.+L*.045);
      vec3 M=bend3(N,T,A,t.rg,mix(.6,1.35,thick)*dist); M=bend3(M,T,A,fi.rg,.55*fine);
      float hg=t.b, ao=vAO*mix(1.,t.a,.65)*mix(1.,.6+.4*fi.a,fine*.7);
      vec4 n1=texture2D(uNoise,vO.xz*.5+vO.y*.23+vI.y), 
#ifdef LITE
 n2=n1.brga;
#else
 n2=texture2D(uNoise,vec2(vA.y+vA.z,vA.x)*.9+vI.y);
#endif
      vec3 alb=mix(vec3(.040,.031,.026),vec3(.105,.086,.072),smoothstep(.10,1.,hg))*(.7+.6*n1.r)*(.8+.4*fi.b);
      float up=M.y+.55*(1.-smoothstep(0.,1.6,vA.x));
      vec2 mu=vec2(mix(Q.z,Q.y,wx),s); vec4 ms=texture2D(uSkin,mu*2.3);
#ifdef LITE
      vec4 mf=ms; if(L<5.) mf=mix(texture2D(uSkin,mu*7.1+.3),ms,smoothstep(3.,5.,L));
#else
      vec4 mf=texture2D(uSkin,mu*7.1+.3);
#endif

      float moss=smoothstep(.44,.74,n1.r+n2.b*.10+.30*(.62-hg)+.16*(ms.b-.5))*smoothstep(-.15,.75,up)*thick;
      alb=mix(alb,mix(vec3(.011,.022,.011),vec3(.044,.066,.028),ms.b*mf.b*1.9)*(.55+.9*n2.b),moss*.85); M=normalize(mix(M,N+(T*(ms.r-.5)+A*(ms.g-.5))*1.6+(T*(mf.r-.5)+A*(mf.g-.5))*1.5*fine,moss*.7)); ao*=mix(1.,.45+.55*ms.a*mf.a,moss);
      float lic=smoothstep(.57,.66,n2.r+.06*(hg-.5))*(1.-moss)*thick; alb=mix(alb,vec3(.092,.104,.088)*(.6+.7*fi.b),lic*.5);
      float nv=max(dot(M,V),0.);
      ps*=1.-.96*vIn;
      c=alb*(nightS(vP,M,ps,1.)*3.+lamps(vP,M)*3.2)*ao;
#ifdef REAL
      gB=alb*ao*3.;
#endif
      c=over(c,glossK(vP,M,V,mix(.55,.85,moss),.035,gSh*ps),ao*(.55-.35*moss));
      // sap light: deep in the furrows, and only close to you
      float fur=(1.-smoothstep(.10,.27,hg))*(.35+.65*fi.b)*thick*(1.-moss); float hue=vI.x+.05*sin(vA.x*.5+vI.y*10.);
      float run=.5+.5*sin(vA.x*1.1-uTime*.35+vI.y*20.); run*=run;
      c+=pal(hue)*fur*(.001+.014*near*run*fur)*gH;
      // foxfire: the threads that eat the wood shine by themselves, a cold green, where the bark has split and it is still damp
      if(vI.w>.01){ float ff=smoothstep(.36,.62,n1.r+.22*(n2.g-.5)+.16*(fi.b-.5)), th=pow(1.-abs(n2.r*2.-1.),6.); c+=vec3(.055,.48,.21)*vI.w*ff*(.012+.50*fur*(.3+.7*fi.b)+.42*th*(.3+.9*fi.b*fi.b))*(.8+.2*sin(uTime*.13+vI.y*30.))*(1.-moss*.8); }
      { // touched, the cracks fill with light, hottest at the bottom; and small round spores wake on the bark around them
        float crk=1.-smoothstep(.03,.34,hg+(fi.b-.5)*.30+(n2.r-.5)*.22); crk*=crk*(.25+1.1*fi.b)*mix(.35,1.,thick); c+=(pal(hue-.04+(n1.r-.5)*.16)*crk*1.15+vec3(1.,.96,.9)*crk*crk*crk*.42+pal(hue-.04)*(.014+.10*(1.-smoothstep(.05,.6,hg))*(.4+.6*fi.b)))*vS;
#ifdef LITE
        if(rad>.05&&vS>.02){ vec2 sq=
#else
        if(rad>.05&&L<18.){ vec2 sq=
#endif
         vec2(atan(vA.z,vA.y)*rad,vA.x)*13., id=floor(sq); vec2 h=h22(id+vI.y*31.); float sz=.10+.17*h.y*h.y, cl=smoothstep(.56,.72,texture2D(uNoise,vec2(sq.x*.030,sq.y*.021)+vI.y*3.).r), d=length(fract(sq)-.5-(h-.5)*.5)/sz; float dot_=smoothstep(1.,.25,d)*.7+exp(-d*d*.9)*.3; c+=mix(pal(hue+.10),vec3(.8,.95,1.),.25)*dot_*step(.35,h.x)*cl*(.012*near+.62*vS)*(1.-moss*.6); } }
      c+=vR*(fur*.5+.02+pow(1.-nv,2.)*.08);
      if(uTrip>.01){ float hb=unlit(flare(vP),vS); c+=hued(hue+.25*run)*fur*(.010+.11*hb*hb)*uTrip*uTripG;
        // and now and then one tree lights a living wire around itself, from the root up
        float lit=smoothstep(1.4,3.,vH); if(lit>0.){ float an=atan(vA.z,vA.y)/6.28318, fr=(vH-1.4)*2.6; vec4 ww=textureLod(uNoise,vec2(vA.x*.09,vI.y),4.); float e=0.; for(int i=0;i<3;i++){ float u=an*(i==1?-1.:1.)+vA.x*(i==0?.31:.23)+(ww.r-.5)*1.3+float(i)*.36+.02*sin(vA.x*9.); u=abs(fract(u)-.5); float dd=u*6.28318*rad, pw=max(fwidth(vA.x),.0005); e+=(1.-smoothstep(min(.010,rad*.16),min(.010,rad*.16)+pw*2.,dd))*2.4+exp(-dd*14.)*.22*smoothstep(.02,.10,rad); }
          e*=lit*thick*(1.-smoothstep(fr*2.-.8,fr*2.,vA.x)); c+=pal(hue+.12*sin(vA.x*.7-uTime*.3)+.05)*e*(.55+.45*hb)*uTrip*uTripG; } }
    }
    if(LEAF(vA.w>.5)){
#ifdef LITE
      finish(mist (c,vP),al);      // leaves already drift in colour: no second pattern over them
#else
      finish(mist(c,vP),al);
#endif
    } else finish(mistR(c,vP),al);
  }`,
    // wood is closed all round: its far side is never seen
    { side: kind === 3 ? THREE.FrontSide : THREE.DoubleSide, alphaToCoverage: kind !== 3 },
    { uLeafA: U.uLeafA, uLeafB: U.uLeafB, uBark: U.uBark, uSkin: U.uSkin, uImp: IMP, uImq: IMQ, uDim: DIM },
    kind === 2 ? { KIND: 2, LEAFY: '', STIR: '(.12+.2*gGo)' } : { KIND: kind, STIR: '(gGo>0.?.3*gGo:a)' },
  );
