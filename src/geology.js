// What shows of the bedrock (strata.js): canyons with their falls, headlands the sea is taking apart, faces that break out of a hillside, and lava that
// has split into columns. All of it is cut from the same rock, and below every face lies what has come off it.
// Nothing here is placed by hand: where each of them lies, the land decides (land.js), and how it looks, the weather.
import * as THREE from '../vendor/three.module.js';
import { noise3 } from './sculpt.js';
import { hidden, boxInView, stand } from './herd.js';
import { mat, soften } from './glsl.js';
import { rockMaterial } from './flora.js';
import { roofs } from './life.js';
import { emerge } from './pile.js';
import { lie, rock, relief, buttress, weather, beds, beside, comb, master } from './strata.js';
import { rng, clamp, lerp, sstep, noise2, height, rimAt, shoreZ, LAND, Field } from './world.js';

const hash = (i) => {
    const s = Math.sin(i * 127.1 + 11.7) * 43758.5453;
    return s - Math.floor(s);
  },
  smax = (a, b, k) => {
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.max(a, b) + h * h * k * 0.25;
  },
  smin = (a, b, k) => -smax(-a, -b, k);

// All rock of one kind in a single mesh, drawn in a single call: every piece at every level of detail lies in the same buffers, and each frame says which
// stretches of them are wanted. Behaves like a Field (world.js): what is out of sight costs nothing, and one level dissolves into the next
class Quarry {
  constructor(scene, material, w) {
    this.items = [];
    this.scene = scene;
    this.material = material;
    this.w = w;
    this.sets = [];
  }
  add(p, near, mid, far) {
    this.items.push({
      kind: 'rock',
      pos: new THREE.Vector3(p.x, 0, p.z),
      scale: 1,
      rad: p.rad,
      cy: p.y ?? 3,
      a: [0.5, this.w, 0, 0],
      b: [0, 0, 0, 0],
      geos: p.geos,
      dist: [near, mid],
      far,
      lod: 9,
      mix: 1,
    });
  }
  build() {
    let nv = 0,
      ni = 0;
    for (const it of this.items) for (const g of it.geos) ((nv += g.attributes.position.count), (ni += g.index.count));
    const P = new Float32Array(nv * 3),
      N = new Int8Array(nv * 4),
      A = new Float32Array(nv * 4),
      id = new Uint16Array(nv),
      I = new Uint32Array(ni);
    let v = 0,
      e = 0;
    this.items.forEach((it, k) => {
      it.top = it.geos[0].attributes.position.array.reduce((m, y, i) => (i % 3 === 1 && y > m ? y : m), -9);
      it.run = it.geos.map((g, q) => {
        const { position, normal, aA } = g.attributes,
          run = [e * 4, g.index.count];
        for (let i = 0; i < position.count; i++) {
          P[(v + i) * 3] = position.array[i * 3] + it.pos.x;
          P[(v + i) * 3 + 1] = position.array[i * 3 + 1];
          P[(v + i) * 3 + 2] = position.array[i * 3 + 2] + it.pos.z;
          for (let c = 0; c < 3; c++) N[(v + i) * 4 + c] = Math.round(clamp(normal.array[i * 3 + c], -1, 1) * 127);
          id[v + i] = k * 3 + q;
        }
        A.set(aA.array, v * 4);
        for (let i = 0; i < g.index.count; i++) I[e + i] = g.index.array[i] + v;
        v += position.count;
        e += g.index.count;
        return run;
      });
      it.box = new THREE.Box3();
      for (const g of it.geos) {
        g.computeBoundingBox();
        it.box.union(g.boundingBox);
      }
      it.box.translate(it.pos);
      stand(it.geos[2], it.pos.x, it.pos.z);
      it.shape = it.geos[2]; // what tools/export.cjs takes along
      it.geos = null;
      it.mat = new THREE.Matrix4().setPosition(it.pos);
    });
    const g = new THREE.BufferGeometry(),
      most = this.items.length * 2,
      fade = Array.from({ length: Math.ceil((this.items.length * 3) / 4) }, () => new THREE.Vector4());
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true));
    g.setAttribute('aA', new THREE.BufferAttribute(A, 4));
    g.setAttribute('aP', new THREE.BufferAttribute(id, 1));
    g.setIndex(new THREE.BufferAttribute(I, 1));
    const m = this.material;
    m.vertexShader = m.vertexShader
      .replace('attribute float iF;', `attribute float aP; uniform vec4 uFd[${fade.length}];`)
      .replace('vFd=iF;', 'int fd=int(aP+.5); vFd=uFd[fd/4][fd%4];');
    m.uniforms.uFd = { value: fade };
    this.fade = fade;
    const mesh = new THREE.Mesh(g, m);
    // three.js draws whatever says it is a batch with one call for many stretches of the index
    Object.assign(mesh, {
      isBatchedMesh: true,
      _colorsTexture: null,
      colorTexture: null,
      _matricesTexture: null,
      _indirectTexture: null,
      _multiDrawInstances: null,
      _multiDrawStarts: new Int32Array(most),
      _multiDrawCounts: new Int32Array(most),
      _multiDrawCount: 0,
      frustumCulled: false,
      renderOrder: 1,
    });
    this.mesh = mesh;
    this.sets = [{ m: mesh, n: 0 }];
    this.scene.add(mesh);
    return this;
  }
  update(h, f, detail = 1, dt = 1) {
    const jump = !this.last || this.last.distanceToSquared(h) > 4,
      M = this.mesh;
    (this.last ||= h.clone()).copy(h);
    if ((this.turn = (this.turn || 0) + 1) % 15 === 1) {
      (this.order ||= this.items.map((it, k) => [it, k])).sort((a, b) => (a[0].d || 0) - (b[0].d || 0));
    }
    let n = 0;
    const put = (it, k, q, v) => {
      M._multiDrawStarts[n] = it.run[q][0];
      M._multiDrawCounts[n++] = it.run[q][1];
      this.fade[((k * 3 + q) / 4) | 0].setComponent((k * 3 + q) % 4, v);
    };
    for (const [it, k] of this.order) {
      const was = it.vis,
        dx = it.pos.x - h.x,
        dy = it.cy - h.y,
        dz = it.pos.z - h.z,
        d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      it.d = it.dist_ = d;
      it.vis = false;
      if (d > it.far || (d > it.rad + 1 && dx * f.x + dy * f.y + dz * f.z < d * 0.42 - it.rad * 1.25)) continue;
      if (!was || jump || (this.turn + k) % 12 === 0) it.hid = hidden(h, it.pos.x, it.top, it.pos.z, it.rad);
      if (it.hid) continue;
      it.vis = true;
      let q = 0;
      while (q < 2 && d > it.dist[q] * detail * (it.lod <= q ? 1.12 : 1)) q++;
      if (!was || jump) {
        it.lod = q;
        it.mix = 1;
      } else if (it.mix < 1) it.mix = Math.min(1, it.mix + dt / 1.4);
      else if (q !== it.lod) {
        it.from = it.lod;
        it.lod = q;
        it.mix = 0.001;
      }
      if (!boxInView(it.box, 0.4)) continue;
      if (it.mix < 1) {
        put(it, k, it.from, -it.mix);
        put(it, k, it.lod, it.mix);
      } else put(it, k, it.lod, 0);
    }
    M._multiDrawCount = this.sets[0].n = n;
    M.visible = n > 0;
  }
}

// ================= from a field to a shape =================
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
          land = height(x, z);
        pos.push(x, y, z);
        // how deep it sits between what stands out around it: there it stays dark
        const e = s < 0.3 ? 2 : 1,
          at = (p) => clamp(D[p] ?? 0, -1, 1),
          hid = at(q + e) + at(q - e) + at(q + e * sy) + at(q - e * sy) + at(q + e * sz) + at(q - e * sz);
        aA.push(clamp(-hid / 1.5, 0, 1), rock(x, y, z).tone, lie(x, y, z), 0);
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
const FINE = [0.24, 0.48, 1]; // cells of the three levels of detail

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
      if (g > 2 && y < rimAt(x, z) - 1.2) return Math.max(-1, g - 4.7);
      if (g < -1.9 && (!W || Math.hypot(x - W.x, z - W.z) > 4.5)) return 1;
      const top = rimAt(x, z),
        h = y - FLOOR,
        tall = sstep(0.8, 4, top - FLOOR),
        lip = Math.hypot(x - G.lip.x, z - G.lip.z),
        calm = sstep(0.8, 2.6, lip),
        low = 1 - sstep(1.4, 3, h);
      let out = relief(x, y, z, 1.15) * tall * (1 - 0.55 * low) * (0.3 + 0.7 * calm);
      out += buttress(x, z) * 0.62 * tall * (0.35 + 0.65 * calm); // whole columns of it have come away, that keeps the walls upright
      out += 0.35 * Math.pow(clamp(h / H, 0, 1.2), 1.6) * tall * calm + noise3(x * 1.9, y * 2.6, z * 1.9) * 0.05;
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
  return { parts, walls, f, ledges: ledges(f, try_, 6000, 130, r) };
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

// ================= headlands and faces =================
// A block of the bedrock, left out in the weather until only this much of it stands. The sea eats at the height of its waves, so notches, then holes, then
// lonely stacks come of it by themselves; on land the damp foot goes fastest and hard beds stay behind as shelves.
export function crop(T, moon) {
  const r = rng(T.seed),
    c = Math.cos(T.yaw),
    s = Math.sin(T.yaw),
    n0 = r() * 50,
    ab = (x, z) => [(x - T.x) * c + (z - T.z) * s, -(x - T.x) * s + (z - T.z) * c],
    // the block as it was: a ridge that sinks and narrows out to sea, or a step in the slope whose back stays in the hill
    crest = (a, b, x, z) => {
      const t = clamp(a / T.a / 2 + 0.5, 0, 1),
        n = noise2(x * 0.16 + n0, z * 0.16) * 1.5 + noise2(x * 0.5, z * 0.5 + n0) * 0.45;
      if (T.stack)
        return (
          T.top + n * (T.stack > 1 ? 0.7 : 0.25) - (T.stack > 1 ? 1.6 * sstep(0.3, 1, Math.hypot(a / T.a, b / T.b)) : 0)
        );
      if (T.sea) return T.top * (1 - 0.42 * t * t) + n - 2.2 * (1 - sstep(0.02, 0.16, t));
      return T.top + n * 0.6 - 4.6 * sstep(0.35, 1, Math.abs(a) / T.a);
    },
    edge = (a, b, x, z) => {
      const t = clamp(a / T.a / 2 + 0.5, 0, 1),
        n = noise2(x * 0.21 + n0, z * 0.21 + 3) * 1.5,
        w = T.sea ? T.b * (1 - 0.35 * t) : T.b * Math.sqrt(Math.max(0, 1 - (a / T.a) ** 4));
      if (T.stack)
        return (
          Math.max(Math.abs(a) - T.a, Math.abs(b) - T.b * (1 - 0.3 * (a / T.a) * ((T.seed & 1) * 2 - 1))) -
          n * 0.9 -
          buttress(x, z) * 0.7
        );
      return Math.max(Math.abs(b) - w - n, Math.abs(a) - T.a - n);
    },
    room = T.stack ? 4 : 1.8, // nothing wears away at the rim of the box, so the block must not reach it
    R = Math.abs(T.a * c) + Math.abs(T.b * s) + room,
    Q = Math.abs(T.a * s) + Math.abs(T.b * c) + room;
  let low = 1e9;
  for (let q = 0; q < 6.28; q += 0.2)
    low = Math.min(low, height(T.x + Math.cos(q) * R * 0.8, T.z + Math.sin(q) * Q * 0.8));
  low = Math.max(low, -3.2) - 0.8;
  const box = [T.x - R, low, T.z - Q, T.x + R, T.top + 2.8, T.z + Q],
    worn = weather({
      box,
      s: T.stack ? 0.32 : 0.4,
      keep: T.stack ? 0.7 : T.sea ? 0.6 : 0.62,
      whole: (x, y, z) => {
        const [a, b] = ab(x, z);
        return edge(a, b, x, z) < 0 && y < crest(a, b, x, z);
      },
      attack: (x, y, z) => {
        const g = height(x, z);
        if (y < g - 0.2) return 0;
        const [a] = ab(x, z);
        return T.sea
          ? // waves break into it where it is weakest: between two such places a pier is left
            (0.07 + 1.1 * Math.exp(-(((y - 0.5) / 1.15) ** 2)) * sstep(-0.12, 0.3, noise2(a * 0.17 + n0, 5) + 0.12)) *
              lerp(0.3, 1.4, clamp(a / T.a / 2 + 0.5, 0, 1))
          : (T.stack ? 0.3 + 0.5 * sstep(-0.1, 0.3, noise2(x * 0.3 + n0, z * 0.3 + y * 0.12)) : 0.34) +
              0.3 * Math.exp(-(((y - g - 0.7) / 0.9) ** 2));
      },
    }),
    f = (x, y, z) => {
      const d = worn.f(x, y, z);
      return d > 0.62 || d < -0.72 ? d : d - relief(x, y, z, 0.62) - noise3(x * 1.9, y * 2.6, z * 1.9) * 0.05;
    },
    body = { f, box, bulk: worn.f, low: (x, z) => height(x, z) - 1, skip: (x, z) => edge(...ab(x, z), x, z) > 0.8 },
    walls = [],
    m = 0.4;
  {
    const nx = Math.ceil((box[3] - box[0]) / m),
      nz = Math.ceil((box[5] - box[2]) / m),
      D = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const x = box[0] + i * m,
          z = box[2] + j * m,
          g = height(x, z);
        // knee, chest and head: a hollow at one height is no door
        D[j * nx + i] =
          T.sea && g < -0.9 ? f(x, 0.1, z) : Math.min(f(x, g + 0.75, z), f(x, g + 1.15, z), f(x, g + 1.6, z));
      }
    const open = (i, j) => i < 0 || j < 0 || i >= nx || j >= nz || D[j * nx + i] >= 0.05;
    // the skin of it, and wherever stone stands right beside air, however steep
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const d = D[j * nx + i];
        if (d >= 0.05 || (d < -0.75 && !open(i - 1, j) && !open(i + 1, j) && !open(i, j - 1) && !open(i, j + 1)))
          continue;
        const x = box[0] + i * m,
          z = box[2] + j * m;
        walls.push({ kind: 'rock', pos: new THREE.Vector3(x, height(x, z), z), tr: 0.24, h: 3 });
      }
  }
  const try_ = () => {
    const x = lerp(box[0], box[3], r()),
      z = lerp(box[2], box[5], r());
    return { x, z, lo: height(x, z) + 0.7, hi: box[4], damp: 0.3 };
  };
  // in two halves, so that no one of them is large
  const skins = FINE.map((q) => skin(body, q, moon)),
    parts = [-1, 1].map((e) => ({
      x: T.x + e * c * T.a * 0.5,
      z: T.z + e * s * T.a * 0.5,
      rad: T.a * 0.5 + T.b + 2,
      geos: skins.map((k) =>
        piece(k, T.x + e * c * T.a * 0.5, T.z + e * s * T.a * 0.5, (x, z) => ab(x, z)[0] * e >= 0),
      ),
    }));
  return { parts, walls, f, tall: T.top - low, ledges: T.sea ? [] : ledges(f, try_, 900, 26, r) };
}

// ================= the shelf =================
// Where hard rock meets the waves they have planed it off, bed by bed: flat, split along its joints, with low steps where one bed ends and the next begins
export function pave(x, z) {
  const y = LAND.shelf(x, z);
  if (y < -9) return -99;
  const o = rock(x, y, z),
    d = Math.min(o.da, o.db),
    step = (o.id - 0.5) * 0.11 + noise2(x * 0.16 + 4, z * 0.16) * 0.12;
  return (
    y +
    step +
    0.07 -
    0.1 * Math.exp(-d / 0.035) -
    0.03 * Math.exp(-d / 0.12) -
    0.2 * Math.exp(-master(x, z) / 0.1) +
    noise2(x * 2.3, z * 2.3) * 0.02
  );
}
function shelves() {
  const list = [],
    W = 13;
  for (let x0 = -198; x0 < 198; x0 += W) {
    const xm = x0 + W / 2,
      zm = shoreZ(xm) - 0.5,
      D = 20;
    let some = 0;
    for (let i = 0; i < 40; i++) some += LAND.shelf(x0 + hash(i) * W, zm + (hash(i + 50) - 0.5) * 14) > -1;
    if (some < 4) continue;
    const geos = sheet(x0, zm - D / 2, W, D, [0.13, 0.28, 0.65], pave, 0.55);
    if (geos[0].index.count > 300) list.push({ x: xm, z: zm, rad: 12, geos });
  }
  return list;
}

// ================= ledges =================
// The rest of the bedrock, wherever the soil is too thin to hide it: the edges of the beds, one above the other across a slope, and bare floors of stone on the plain
export function ledge(x, z) {
  let y = slab(x, z);
  if (y < -9) return y;
  for (const p of pans()) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d > p.r * 1.6) continue;
    const e = d / p.r + noise2(x * 1.9 + p.x, z * 1.9) * 0.3;
    if (e < 1.12) y = Math.min(y, p.y + 0.02 - p.d * (1 - (e / 1.12) ** 4)); // flat bottom, steep sides
  }
  return y;
}
// hollows in bare flat stone: rain stands in them, and where it stands the stone goes a little faster, so they only ever get larger
let hollows = null;
export function pans() {
  if (hollows) return hollows;
  hollows = [];
  const r = rng(515),
    L = [];
  for (let i = 0; i < 14000 && L.length < 26; i++) {
    const x = (r() - 0.5) * 330,
      z = 20 + r() * 150,
      R = 0.35 + 0.75 * r() * r();
    if (
      LAND.thinAt(x, z) < 0.42 ||
      Math.hypot(x, z) > 176 ||
      L.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + R + 0.9)
    )
      continue;
    let lo = 1e9,
      hi = -1e9;
    for (let q = 0; q < 10; q++) {
      const X = x + Math.cos(q * 0.628) * R * 1.25,
        Z = z + Math.sin(q * 0.628) * R * 1.25,
        y = slab(X, Z) - height(X, Z) < 0.12 ? -99 : slab(X, Z);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    if (lo < -9 || hi - lo > 0.34) continue;
    L.push({ x, z, r: R, y: lo - 0.02, d: 0.09 + 0.1 * R, seed: r() });
  }
  return (hollows = L);
}
function slab(x, z) {
  const thin = LAND.thinAt(x, z);
  if (thin < 0.12) return -99;
  const g = height(x, z),
    e = emerge(lie(x, g, z), 0, thin);
  if (e < -0.4) return g - 0.45; // it breaks off here, straight down into the ground
  const o = rock(x, g + 0.02, z),
    d = Math.min(o.da, o.db),
    big = clamp(e / 0.4, 0.15, 1),
    skew = (die2(o.id, 1) - 0.5) * (o.da - o.db) * 0.16; // no two blocks have settled alike
  if (o.id < 0.16 && e > 0.2) return g + e * 0.3 - 0.06 + noise2(x * 1.7, z * 1.7) * 0.06; // this one has gone
  return (
    g +
    e +
    ((die2(o.id, 2) - 0.5) * 0.3 + skew) * big -
    (0.5 * Math.exp(-((d / 0.055) ** 2)) + 0.05 * Math.exp(-d / 0.1)) * big +
    noise2(x * 0.9, z * 0.9) * 0.05 * big +
    noise2(x * 3.1, z * 3.1) * 0.016
  );
}
const die2 = (id, n) => hash(id * 977 + n * 31);
// a piece of country as a grid of points, kept only where top(x, z) comes out of the ground
function sheet(x0, z0, W, D, cells, top, deep) {
  return cells.map((s) => {
    const nx = Math.round(W / s),
      nz = Math.round(D / s),
      P = [],
      A = [],
      I = [],
      id = new Int32Array((nx + 1) * (nz + 1)).fill(-1),
      on = new Uint8Array(id.length);
    for (let j = 0, q = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++, q++) {
        const x = x0 + (i / nx) * W,
          z = z0 + (j / nz) * D,
          y = top(x, z);
        if (y < -9) continue;
        const g = height(x, z);
        if (y < g - deep) continue;
        on[q] = y > g - 0.02 ? 1 : 0;
        id[q] = P.length / 3;
        P.push(x - x0 - W / 2, y, z - z0 - D / 2);
        A.push(0, rock(x, y, z).tone, lie(x, y, z), 0);
      }
    for (let j = 1; j <= nz; j++)
      for (let i = 1; i <= nx; i++) {
        const q = j * (nx + 1) + i,
          a = id[q - nx - 2],
          b = id[q - nx - 1],
          c = id[q],
          d = id[q - 1];
        if (Math.min(a, b, c, d) >= 0 && on[q] + on[q - 1] + on[q - nx - 1] + on[q - nx - 2]) I.push(a, d, b, b, d, c);
      }
    const g = shape(P, new Array(P.length).fill(0), A, I);
    g.computeVertexNormals();
    return g;
  });
}
// part k of n: strips of the country, so that several can work on it
function ledgeSheets(k = 0, n = 1) {
  const list = [],
    W = 20;
  for (let z0 = 0; z0 < 190; z0 += W)
    for (let x0 = -192; x0 < 192; x0 += W) {
      if (((x0 + 192) / W + z0 / W) % n !== k) continue;
      let some = 0;
      for (let j = 0.5; j < W; j++)
        for (let i = 0.5; i < W; i++)
          if (LAND.thinAt(x0 + i, z0 + j) > 0.2 && ledge(x0 + i, z0 + j) > height(x0 + i, z0 + j)) some++;
      if (some < 5) continue;
      const geos = sheet(x0, z0, W, W, [0.16, 0.32, 0.7], ledge, 0.5);
      if (geos[0].index && geos[0].index.count > 150)
        list.push({ x: x0 + W / 2, z: z0 + W / 2, rad: 14.2, y: height(x0 + W / 2, z0 + W / 2), geos });
    }
  return list;
}

// ================= the older forest =================
// Once a river buried a wood in its sand. Stone has taken the place of the trunks, grain by grain, and they lie as the current left them, all one way, in a
// single bed. Where that bed comes to light so do they, broken straight across into drums, as stone breaks and wood never would
const drum = (n, k) => {
  const P = [],
    N = [],
    A = [],
    I = [],
    at = (a, R, y) => {
      const w = 1 + 0.07 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 7) + 0.02 * Math.sin(a * 17);
      return [Math.cos(a) * R * w, y, Math.sin(a) * R * w];
    };
  for (let j = 0; j <= k; j++)
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * 6.28318,
        y = (j / k) * 2 - 1;
      P.push(...at(a, j && j < k ? 1 : 0.965, y));
      N.push(Math.cos(a), 0, Math.sin(a));
      A.push(0, 1, y, 0);
      if (i && j) {
        const q = P.length / 3 - 1;
        I.push(q, q - n - 2, q - 1, q, q - n - 1, q - n - 2);
      }
    }
  for (const e of [-1, 1]) {
    const c = P.length / 3;
    P.push(0, e, 0);
    N.push(0, e, 0);
    A.push(0, 0, e, 0);
    for (let i = 0; i <= n; i++) {
      P.push(...at((i / n) * 6.28318, 0.965, e));
      N.push(0, e, 0);
      A.push(0, 1, e, 0);
      if (i) e > 0 ? I.push(c, c + i + 1, c + i) : I.push(c, c + i, c + i + 1);
    }
  }
  return shape(P, N, A, I);
};
function trunks() {
  const r = rng(99),
    // the bed: a hard one that the high plain cuts often
    L = [],
    many = beds.map(() => 0),
    spots = [];
  for (let i = 0; i < 20000; i++) {
    const x = (r() - 0.5) * 320,
      z = 14 + r() * 150;
    if (LAND.thinAt(x, z) < 0.3 || Math.hypot(x, z) > 172) continue;
    const y = ledge(x, z);
    if (y < height(x, z) + 0.02) continue;
    const o = rock(x, height(x, z), z);
    many[o.i]++;
    spots.push([x, z, o.i]);
  }
  const bed = many.indexOf(Math.max(...many.map((n, i) => (beds[i].t < 1.5 ? n : 0)))),
    way = 0.9;
  let logs = 0;
  for (const [x, z, i] of spots) {
    if (i !== bed || logs > 13 || L.some((o) => Math.hypot(o.x - x, o.z - z) < 7)) continue;
    logs++;
    const yaw = way + (r() - 0.5) * 0.5,
      dx = Math.sin(yaw),
      dz = Math.cos(yaw),
      R = 0.11 + 0.14 * r(),
      id = r(),
      n = (4 + r() * 6) | 0;
    let t = 0;
    for (let q = 0; q < n; q++) {
      const h = R * (1.2 + 2.2 * r()),
        k = 1 - (q / n) * 0.35;
      t += h;
      const X = x + dx * t + dz * (r() - 0.5) * 0.05,
        Z = z + dz * t - dx * (r() - 0.5) * 0.05,
        y = Math.max(ledge(X, Z), height(X, Z));
      t += h + 0.015 + 0.1 * r() * r();
      if (LAND.onPath(X, Z) < 1 && LAND.stone(X, Z) > 3) continue;
      L.push({ x: X, y: y + R * k * (0.55 * hash(logs) - 0.1), z: Z, h, R: R * k, id, yaw: yaw + (r() - 0.5) * 0.07 });
    }
  }
  return L;
}

// ================= the dyke =================
// The crack through which the lava came. Harder than the sand it filled, so it is left standing as a wall that nobody built
function dyke(moon) {
  const d = LAND.dyke;
  if (!d) return {};
  const { x: X, z: Z, dx, dz, w } = d,
    inner = LAND.crops.filter((o) => !o.sea && Math.abs(beside(o.x, o.z)[0]) < o.a && beside(o.x, o.z)[1] < d.len + 6),
    list = [],
    SEG = 9,
    crown = (x, z, t) => {
      let y = height(x, z) + d.out(t);
      // where it goes through a face it stands out of that too
      for (const o of inner) {
        const c = Math.cos(o.yaw),
          s = Math.sin(o.yaw),
          a = (x - o.x) * c + (z - o.z) * s,
          b = -(x - o.x) * s + (z - o.z) * c;
        if (b > -o.b - 0.6 && b < o.b * 0.6 && Math.abs(a) < o.a)
          y = Math.max(y, lerp(height(x, z) + 1.4, o.top + 0.2, sstep(-o.b - 0.6, -o.b * 0.35, b)));
      }
      return y;
    },
    f = (x, y, z) => {
      const [e, t] = beside(x, z);
      if (Math.abs(e) > w / 2 + 0.6) return 1;
      const [seam, no] = comb(t, y, 5),
        // here and there the crust that froze first against the sand still covers them
        open = sstep(-0.05, 0.12, noise2(t * 0.45 + (e > 0 ? 9 : 0), y * 0.55)),
        id = lerp(0.5, no, open),
        // it comes apart along its columns, a few at a time: the top is a broken stair, and the two sides do not break alike
        k = Math.floor(t / 0.55 + 0.35 * noise2(t * 2, 8)),
        half = e + 0.5 * noise2(t * 0.6, 50) > 0 ? 1 : 0,
        top = crown(x, z, t) - 0.8 * hash(k * 2 + half + 300) ** 1.3 - 0.22 * hash(k * 3 + 7) * half + 0.1 * (id - 0.5),
        side =
          Math.abs(e) -
          w / 2 -
          noise2(t * 0.35, y * 0.4 + (e > 0 ? 30 : 0)) * 0.35 -
          (id - 0.5) * 0.22 -
          (hash(no * 97) < 0.2 ? -0.16 : 0) * open +
          0.03 * open * Math.exp(-seam / 0.02) -
          noise3(x * 1.1, y * 1.1, z * 1.1) * 0.16;
      return Math.max(side, (y - top) * 0.8, t - d.len, d.from - t);
    };
  for (let t0 = d.from; t0 < d.len; t0 += SEG) {
    const t1 = Math.min(d.len, t0 + SEG);
    let hi = -99,
      lo = 99;
    for (let t = t0; t <= t1; t += 0.5) {
      const x = X + dx * t,
        z = Z + dz * t,
        g = height(x, z),
        c = crown(x, z, t);
      if (c - g < 0.12) continue;
      hi = Math.max(hi, c);
      lo = Math.min(lo, g);
    }
    if (hi < lo) continue;
    const xa = X + dx * t0,
      xb = X + dx * t1,
      za = Z + dz * t0,
      zb = Z + dz * t1,
      cx = (xa + xb) / 2,
      cz = (za + zb) / 2,
      body = {
        f,
        bulk: f,
        box: [
          Math.min(xa, xb) - 1.3,
          lo - 0.5,
          Math.min(za, zb) - 1.3,
          Math.max(xa, xb) + 1.3,
          hi + 0.4,
          Math.max(za, zb) + 1.3,
        ],
        skip: (x, z) => {
          const [e, t] = beside(x, z);
          return Math.abs(e) > w / 2 + 0.7 || t < t0 - 0.3 || t > t1 + 0.3 || crown(x, z, t) < height(x, z) - 0.7;
        },
        low: (x, z) => height(x, z) - 0.6,
      };
    const geos = [0.13, 0.26, 0.6].map((s) => piece(skin(body, s, moon), cx, cz));
    if (geos[0].index.count > 60) list.push({ x: cx, z: cz, rad: SEG / 2 + 2, geos });
  }
  const walls = [];
  for (let t = d.from; t < d.len; t += 0.5) {
    const x = X + dx * t,
      z = Z + dz * t,
      g = height(x, z),
      h = crown(x, z, t) - g;
    if (h > 0.55) walls.push({ kind: 'rock', pos: new THREE.Vector3(x, g, z), tr: w / 2 + 0.05, h });
  }
  return { parts: list, walls, f, ledges: [] };
}

// ================= what has come off =================
// Blocks lie below the face they broke from, as large as its beds and joints let them be. The largest roll furthest, the small stuff stays at the foot.
const blockGeo = (n, seed) => {
  const r = rng(seed),
    P = [],
    N = [],
    A = [],
    I = [],
    cut = Array.from({ length: 5 }, () => {
      const v = new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.7, r() - 0.5).normalize();
      return [v, 0.72 + 0.2 * r()];
    }),
    v = new THREE.Vector3(),
    q = new THREE.Vector3();
  for (const [u, w, d] of [
    [0, 1, 2],
    [1, 2, 0],
    [2, 0, 1],
  ])
    for (const e of [-1, 1]) {
      const o = P.length / 3;
      for (let j = 0; j <= n; j++)
        for (let i = 0; i <= n; i++) {
          const p = [0, 0, 0];
          p[u] = (i / n) * 2 - 1;
          p[w] = (j / n) * 2 - 1;
          p[d] = e;
          // a cube with worn edges, some of its corners broken off
          v.fromArray(p);
          q.copy(v).clampScalar(-0.86, 0.86);
          v.sub(q);
          if (v.length() > 0) v.setLength(0.14);
          v.add(q);
          for (const [c, k] of cut) {
            const over = v.dot(c) - k;
            if (over > 0) v.addScaledVector(c, -over);
          }
          v.addScalar(noise3(v.x * 1.7 + seed, v.y * 1.7, v.z * 1.7) * 0.07);
          P.push(v.x, v.y, v.z);
          A.push(0, 0.5, v.y, 0);
          if (i && j) {
            const k = o + j * (n + 1) + i;
            e > 0
              ? I.push(k, k - 1, k - n - 2, k, k - n - 2, k - n - 1)
              : I.push(k, k - n - 2, k - 1, k, k - n - 1, k - n - 2);
          }
        }
    }
  const g = shape(P, new Array(P.length).fill(0), A, I);
  g.computeVertexNormals();
  return g;
};
const strong = beds.filter((b) => b.hard > 0.6 && b.t < 1.3);
// where a loose stone comes from: [its height in the pile of beds, whether it is lava]. Stones only ever go down, so it is a hard bed at this height or a
// little above; lava lies near the dyke and where the flow reached the shore, and from there the waves have carried it along the beach, less and less of it
export function stoneOf(x, z, r) {
  const Y = lie(x, height(x, z), z),
    b = strong.find((o) => o.y > Y - 0.3) || strong[strong.length - 1],
    [e, t] = beside(x, z);
  let p = LAND.dyke && t < LAND.dyke.len ? 0.8 * Math.exp(-Math.max(0, Math.abs(e) - 0.8) / 2.2) : 0;
  for (const o of LAND.lava)
    if (Math.abs(z - o.z) < 16) p = Math.max(p, 0.92 * Math.exp(-Math.max(0, Math.abs(x - o.x) - o.a) / 13));
  return [b.y + b.t / 2, r() < p ? 1 : 0];
}
// what the streams carry: blocks under the falls, cobbles in the canyon, pebbles at the sea, rounder and smaller the further they came. They lie in the
// shallows and heap up on the inner side of every bend, each leaning on the next one downstream, as running water leaves them
export function cobbles(r, many = 900) {
  const L = [];
  for (const S of LAND.streams) {
    const c = LAND.canyons.find((o) => o.S === S),
      from = c ? c.i - 4 : S.length - 6,
      whole = S[from].s;
    for (let i = 6; i < from; i++) {
      const p = S[i],
        a = S[Math.max(0, i - 6)],
        b = S[Math.min(from, i + 6)],
        l = Math.hypot(b.x - a.x, b.z - a.z) || 1,
        ux = (b.x - a.x) / l,
        uz = (b.z - a.z) / l,
        // which way it bends here, and how much
        bend = clamp((((p.x - a.x) * (b.z - p.z) - (p.z - a.z) * (b.x - p.x)) / (l * l)) * 14, -1, 1),
        far = 1 - p.s / whole,
        n = (0.5 + 3.2 * Math.abs(bend) + 9 * Math.max(0, p.fall || 0)) * (0.5 + r());
      for (let q = 0; q < n; q++) {
        const bar = r() < 0.25 + 0.6 * Math.abs(bend),
          e = bar ? Math.sign(bend) * p.w * (0.55 + 0.75 * r()) : (r() * 2 - 1) * p.w * 0.9,
          k = (r() - 0.5) * 0.9,
          x = p.x - uz * e + ux * k,
          z = p.z + ux * e + uz * k,
          s = lerp(0.17, 0.045, sstep(0, 0.8, far)) * (0.45 + 1.1 * r() * r());
        L.push({ x, z, s, yaw: Math.atan2(ux, uz), far });
      }
    }
  }
  while (L.length > many) L.splice((r() * L.length) | 0, 1);
  return L;
}
// from: places at the foot of a face, [x, z] · f: the face itself
function rubble(from, f, many, r, ok) {
  const L = [];
  for (let i = 0; i < many * 6 && L.length < many && from.length; i++) {
    const [x0, z0] = from[(r() * from.length) | 0],
      w = r() * 6.28318,
      far = Math.pow(r(), 1.7) * 4.2,
      x = x0 + Math.cos(w) * far,
      z = z0 + Math.sin(w) * far,
      b = strong[(r() * strong.length) | 0],
      s = (0.05 + 0.34 * r() ** 3 + 0.085 * far * r()) * (0.6 + 0.6 * b.t),
      g = height(x, z);
    if (f(x, g + s + 0.15, z) < s * 0.45 || !ok(x, z, s) || g < -2.4) continue;
    if (L.some((o) => Math.hypot(o.x - x, o.z - z) < (o.s + s) * 0.95)) continue;
    L.push({
      x,
      z,
      y: g + s * (0.12 + 0.3 * r()),
      s,
      b,
      sx: 0.9 + 0.7 * r(),
      sy: 0.45 + 0.35 * r(),
      sz: 0.8 + 0.4 * r(),
    });
  }
  return L;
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
          // each has broken where its own last joint was; on the way up behind they are worn down to low steps
          easy = this.easy(a, b),
          v = this.lie(a, b) + noise2(a * 0.42 + n, b * 0.42) * 0.7 * lerp(1, 0.3, easy),
          y =
            v +
            (k - 0.5) * lerp(0.62, 0.2, easy) -
            (hash(this.cols.length + o.seed) < 0.14 ? lerp(0.8, 0.12, easy) : 0) +
            0.05;
        this.cells.set(i + 64 + (j + 64) * 128, this.cols.length);
        this.cols.push({
          a,
          b,
          y,
          land,
          k,
          on: Math.hypot(a / o.a, b / o.b) < 1 && y > land + 0.06,
          tx: (r() - 0.5) * 0.2,
          tz: (r() - 0.5) * 0.2,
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
  // they grew inwards from where it was cold, and that was not only above and below: they lean and bend, whole groups of them together
  bend(a, b, y) {
    const { a: A, h } = this.o,
      t = clamp(y / h, -0.2, 1.3);
    return [
      ((a / A) * 0.75 + noise2(a * 0.13 + this.n, b * 0.13) * 1.3) * t * t * 0.75,
      (-0.5 + noise2(a * 0.11 + 7, b * 0.11 + this.n) * 1.2) * t * (1 - 0.35 * t) * 0.9,
    ];
  }
  // how high the column stands that this point belongs to; -99 where there is none
  top(x, z) {
    if (Math.abs(x - this.o.x) > this.far || Math.abs(z - this.o.z) > this.far) return -99;
    const [a, b] = this.local(x, z);
    let y = 0;
    // what stands here has leaned over from a little way off: guess, look how high it is there, and look again
    for (let turn = 0; turn < 3; turn++) {
      const [u, v] = this.bend(a, b, Math.max(y, 0));
      let d = 1e9;
      this.around(a - u, b - v, 2, (c) => {
        const e = (c.a - a + u) ** 2 + (c.b - b + v) ** 2;
        if (e < d) {
          d = e;
          y = c.on ? c.y : -99;
        }
      });
    }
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
        const [u, v] = this.bend(a, b, y),
          [x, z] = this.world(a + u, b + v),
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
  const h = Math.max(height(x, z), columnsAt(x, z), pave(x, z), ledge(x, z)),
    g = LAND.wall(x, z);
  return g > 0.85 && g < 3.2 ? Math.max(h, rimAt(x, z)) : h;
}

// ================= all of it =================
// Shaping it takes seconds, so it is cut up into jobs that know nothing of each other, and the spare cores of the machine do them beside the page (quarry.js).
// A job's answer is plain numbers: parts, walls to bump into, ledges for ferns, loose blocks
export const JOBS = [
  ...LAND.crops.map((T, i) => ['crop', i, T.sea ? 5 : 2]),
  ...LAND.canyons.map((_, i) => ['canyon', i, 6]),
  ...LAND.lava.map((_, i) => ['lava', i, 4]),
  ...[0, 1, 2, 3, 4, 5].map((i) => ['ledges', i, 3]),
  ['shelves', 0, 3],
  ['dyke', 0, 3],
].sort((a, b) => b[2] - a[2]);
const raws = (g) => [
    g.attributes.position.array,
    g.attributes.normal.array,
    g.attributes.aA.array,
    new Uint32Array(g.index.array),
  ],
  cooked = ([P, N, A, I]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setAttribute('aA', new THREE.BufferAttribute(A, 4));
    g.setIndex(new THREE.BufferAttribute(I, 1));
    return g;
  };
export function work([kind, i], moon) {
  const clear = (x, z, s) => LAND.onPath(x, z) > s + 0.55 && LAND.bank(x, z) > s * 0.4,
    r = rng(808 + i * 17 + kind.length * 1001);
  let o = {},
    loose = [];
  const drop = (many, ok) =>
    rubble(
      o.walls.map((w) => [w.pos.x, w.pos.z]),
      o.f,
      many,
      r,
      ok,
    );
  if (kind === 'canyon') {
    o = canyon(LAND.canyons[i], moon);
    loose = drop(150, (x, z, s) => clear(x, z, s) && LAND.wall(x, z) < -s * 0.6);
  } else if (kind === 'crop') {
    const T = LAND.crops[i];
    o = crop(T, moon);
    loose = drop(T.sea ? 90 : T.stack ? 45 : 80, clear);
  } else if (kind === 'shelves') o.parts = shelves();
  else if (kind === 'ledges') o.parts = ledgeSheets(i, 6);
  else if (kind === 'dyke') o = dyke(moon);
  else if (kind === 'lava') {
    columnsAt(0, 0);
    const c = flows[i];
    o.parts = [{ x: c.o.x, z: c.o.z, rad: c.far + 1, geos: [0, 1, 2].map((l) => c.geo(l, moon)) }];
  }
  return {
    parts: (o.parts || []).map((p) => ({ ...p, geos: p.geos.map(raws) })),
    walls: (o.walls || []).map((w) => [w.pos.x, w.pos.y, w.pos.z, w.tr, w.h]),
    ledges: o.ledges || [],
    loose: loose.map((b) => ({ ...b, b: b.b.y + b.b.t / 2 })),
  };
}
// asked for as soon as the page opens; makeRock waits for what is still missing. Should the workers fail, the page does the work itself
let answers = null;
export function quarry(moon) {
  if (answers) return answers;
  const at = moon.toArray(),
    todo = JOBS.map((job) => {
      let done;
      const p = new Promise((r) => (done = r));
      return { job, p, done };
    }),
    // two cores stay free: one for the page, one for the trees
    many = clamp((navigator.hardwareConcurrency || 4) - 2, 1, 4);
  let next = 0,
    alive = 0;
  const here = async (t) => {
      await new Promise((r) => setTimeout(r));
      t.done(work(t.job, moon));
    },
    give = (w) => {
      w.now = todo[next++];
      if (w.now) w.postMessage([w.now.job, at]);
      else w.terminate();
    },
    fail = async (w) => {
      w.terminate();
      const mine = w.now;
      w.now = null;
      alive--;
      if (mine) await here(mine);
      while (!alive && next < todo.length) await here(todo[next++]);
    };
  for (let k = 0; k < many; k++) {
    try {
      const w = new Worker(new URL('./quarry.js', import.meta.url), { type: 'module' });
      alive++;
      w.onmessage = ({ data }) => {
        w.now.done(data);
        give(w);
      };
      w.onerror = (e) => {
        e.preventDefault?.();
        if (w.now) fail(w);
      };
      give(w);
    } catch {
      /* no workers here */
    }
  }
  if (!alive)
    (async () => {
      while (next < todo.length) await here(todo[next++]);
    })();
  return (answers = new Map(todo.map((t) => [t.job[0] + t.job[1], t.p])));
}
export async function makeRock(scene, moon, rest) {
  const beds = new Map(),
    fields = [],
    walls = [],
    hold = [],
    loose = [],
    kinds = new Map(),
    r = rng(808),
    nowhere = new THREE.Vector4(9e3, 9e3, 0, 1),
    bump = (x, y, z, tr, h) => walls.push({ kind: 'rock', pos: new THREE.Vector3(x, y, z), tr, h }),
    // F: the canyon whose fall keeps this wall wet
    bed = (name, F) => {
      const defs = { ONE: '.3', BEDS: '' };
      if (name === 'salt') defs.SALT = '';
      if (name === 'ledge') defs.LEDGE = '';
      if (!beds.has(name))
        beds.set(
          name,
          soften(
            rockMaterial(defs, {
              uFall: {
                value: F
                  ? new THREE.Vector4(F.lip.x + F.lip.dx * 1.4, F.lip.z + F.lip.dz * 1.4, F.pool.y, F.lip.y)
                  : nowhere,
              },
            }),
          ),
        );
      return beds.get(name);
    },
    all = quarry(moon),
    under = [],
    take = async (job, m, w = 0.3, far = 170) => {
      const o = await all.get(job);
      if (o.parts.length && !kinds.has(m)) kinds.set(m, new Quarry(scene, m, w));
      for (const p of o.parts) {
        const geos = p.geos.map(cooked);
        if (job.startsWith('canyon'))
          under.push(
            ...roofs([geos[0]], (x, z) => height(x + p.x, z + p.z), 70 + under.length, 90).map(([x, y, z]) => [
              x + p.x,
              y,
              z + p.z,
              0.35,
            ]),
          ); // damp and out of the wind
        kinds.get(m).add({ ...p, geos }, p.rad < 9 ? 12 : 16, p.rad < 9 ? 30 : 38, far);
      }
      for (const b of o.walls) bump(...b);
      hold.push(...o.ledges);
      loose.push(...o.loose);
      await rest();
    };
  for (const [i, G] of LAND.canyons.entries()) await take('canyon' + i, bed('canyon' + i, G));
  for (const [i, T] of LAND.crops.entries()) await take('crop' + i, bed(T.sea ? 'salt' : 'face'));
  await take('shelves0', bed('salt'));
  for (let i = 0; i < 6; i++) await take('ledges' + i, bed('ledge'), 0.3, 75);
  await take('dyke0', soften(rockMaterial({ ONE: '.3', BASALT: '', DYKE: '' })));
  const black = soften(rockMaterial({ ONE: '.6', BASALT: '' }));
  for (let i = 0; i < LAND.lava.length; i++) await take('lava' + i, black, 0.6);
  {
    const f = new Field(
      scene,
      soften(rockMaterial({ BEDS: '', LOOSE: '' }, { uFall: { value: nowhere } })),
      [blockGeo(7, 3), blockGeo(3, 3), blockGeo(1, 3)],
      [40, 90, 260],
      [6, 18],
      70,
    );
    fields.push(f);
    for (const o of loose) {
      f.add({
        kind: 'rock',
        pos: new THREE.Vector3(o.x, o.y, o.z),
        scl: new THREE.Vector3(o.s * o.sx, o.s * o.sy, o.s * o.sz),
        scale: o.s,
        yaw: r() * 6.28,
        tx: (r() - 0.5) * 0.9,
        tz: (r() - 0.5) * 0.9,
        rad: o.s * 1.7,
        cy: 0,
        a: [0.5, r(), o.b, 0],
      });
      if (o.s > 0.3) bump(o.x, o.y - o.s, o.z, o.s * 0.85, o.s * 1.6);
    }
  }
  {
    const f = new Field(
      scene,
      soften(rockMaterial({ FOSSIL: '', LOOSE: '' })),
      [drum(40, 3), drum(14, 1)],
      [60, 120],
      [9],
      60,
    );
    fields.push(f);
    for (const o of trunks()) {
      f.add({
        kind: 'rock',
        pos: new THREE.Vector3(o.x, o.y, o.z),
        scl: new THREE.Vector3(o.R, o.h, o.R),
        scale: o.R,
        yaw: o.yaw,
        tx: Math.PI / 2 + (r() - 0.5) * 0.08,
        rad: o.h + o.R,
        cy: 0,
        a: [0.5, o.id, 0, 0],
      });
      bump(o.x, o.y - o.R, o.z, o.R * 0.9, o.R * 2);
    }
  }
  fields.push(...[...kinds.values()].map((q) => q.build()));
  return {
    fields,
    walls,
    ledges: hold,
    roofs: under,
    salt: soften(rockMaterial({ BEDS: '', SALT: '' }, { uFall: { value: nowhere } })),
  };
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
