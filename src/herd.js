// Drawing much with few words. A headset can paint a million triangles, but every separate order to draw costs it time, twice, once for each eye.
// Herd: all that is made of the same stuff (every tree, every mushroom) goes out as one order. Pieces: a large sheet in parts, and only those in view. Hills: what the land hides is not drawn.
import * as THREE from '../vendor/three.module.js';
import { keep } from './lean.js';
import { height, shoreZ, seaward, MAP } from './world.js';

// three.js draws whatever says it is a batch with one call for many stretches of the index
const pose = (mesh, most, many) =>
  Object.assign(mesh, {
    isBatchedMesh: true,
    _colorsTexture: null,
    colorTexture: null,
    _matricesTexture: null,
    _indirectTexture: null,
    _multiDrawInstances: many ? new Int32Array(most) : null,
    _multiDrawStarts: new Int32Array(most),
    _multiDrawCounts: new Int32Array(most),
    _multiDrawCount: 0,
    frustumCulled: false,
  });

// ================= what the eyes take in =================
// The four sides of the view, wide enough for both eyes. Everything is asked against these before it is drawn; `slack` is how far a thing may lean, sway or breathe out of its place
const SIDES = Array.from({ length: 4 }, () => new THREE.Plane()),
  WIDE = new THREE.Frustum(),
  WAY = new THREE.Matrix4();
export function look(renderer, camera) {
  let cam = camera;
  camera.parent?.updateWorldMatrix(true, false);
  if (renderer.xr.isPresenting) {
    renderer.xr.updateCamera(camera); // where the head is in this very frame, not where it was in the last
    cam = renderer.xr.getCamera();
  } else camera.updateWorldMatrix(false, false);
  WIDE.setFromProjectionMatrix(
    WAY.copy(cam.matrixWorld).invert().premultiply(cam.projectionMatrix),
    cam.coordinateSystem,
  );
  for (let i = 0; i < 4; i++) SIDES[i].copy(WIDE.planes[i]);
}
export function inView(x, y, z, r) {
  for (const { normal: n, constant: c } of SIDES) if (n.x * x + n.y * y + n.z * z + c < -r) return false;
  return true;
}
export function boxInView({ min: a, max: b }, slack) {
  for (const { normal: n, constant: c } of SIDES)
    if ((n.x > 0 ? b.x : a.x) * n.x + (n.y > 0 ? b.y : a.y) * n.y + (n.z > 0 ? b.z : a.z) * n.z + c < -slack)
      return false;
  return true;
}
// a tree beside you is thirty thousand triangles, and mostly you see its foot, or a few of its limbs: the nearest are drawn limb by limb.
// Sorts a stretch of the index into boxes, four storeys of four quarters. Returns [first, how many, middle, half its size] of each
const LEAN = 0.9; // metres: wind, a breath, and the worst of a trip
function limbs(P, ix, start, count) {
  const B = new THREE.Box3(),
    v = new THREE.Vector3(),
    bins = Array.from({ length: 16 }, () => []);
  for (let i = start; i < start + count; i++) B.expandByPoint(v.fromBufferAttribute(P, ix[i]));
  const H = B.max.y - B.min.y || 1;
  for (let i = start; i < start + count; i += 3) {
    let x = 0,
      y = 0,
      z = 0;
    for (let c = 0; c < 3; c++) ((x += P.getX(ix[i + c])), (y += P.getY(ix[i + c])), (z += P.getZ(ix[i + c])));
    const storey = Math.min(3, (((y / 3 - B.min.y) / H) * 4) | 0),
      quarter = x > 0 ? (z > 0 ? 0 : 1) : z > 0 ? 3 : 2;
    bins[storey * 4 + quarter].push(ix[i], ix[i + 1], ix[i + 2]);
  }
  const out = [];
  let e = start;
  for (const l of bins) {
    if (!l.length) continue;
    B.makeEmpty();
    for (const i of l) B.expandByPoint(v.fromBufferAttribute(P, i));
    ix.set(l, e);
    out.push([e, l.length, B.getCenter(new THREE.Vector3()), B.getSize(new THREE.Vector3()).multiplyScalar(0.5)]);
    e += l.length;
  }
  return out;
}
const limbInView = (M, k, c, h) => {
  const x = M[k] * c.x + M[k + 4] * c.y + M[k + 8] * c.z + M[k + 12],
    y = M[k + 1] * c.x + M[k + 5] * c.y + M[k + 9] * c.z + M[k + 13],
    z = M[k + 2] * c.x + M[k + 6] * c.y + M[k + 10] * c.z + M[k + 14];
  for (const { normal: n, constant: d } of SIDES)
    if (
      n.x * x +
        n.y * y +
        n.z * z +
        d +
        Math.abs(n.x * M[k] + n.y * M[k + 1] + n.z * M[k + 2]) * h.x +
        Math.abs(n.x * M[k + 4] + n.y * M[k + 5] + n.z * M[k + 6]) * h.y +
        Math.abs(n.x * M[k + 8] + n.y * M[k + 9] + n.z * M[k + 10]) * h.z <
      -LEAN
    )
      return false;
  return true;
};

// ================= herds =================
const ROW = 340, // plants per row of the table: a few rows hold all that is ever seen at once, and rows are what is sent
  MORE = 96, // stretches that single limbs may take up
  PER = 6; // texels each: where it stands (3 and a bit), its two sets of numbers, how far it has dissolved
const LOAD = /* glsl */ `
#define HERD
uniform highp sampler2D uHerd; uniform ivec4 uFrom[HERDS];
mat4 instanceMatrix; vec4 iA, iB; float iF;
void meet(){ int i=uFrom[gl_DrawID/4][gl_DrawID%4]+gl_InstanceID; ivec2 q=ivec2((i%${ROW})*${PER},i/${ROW});
  vec4 a=texelFetch(uHerd,q,0), b=texelFetch(uHerd,q+ivec2(1,0),0), c=texelFetch(uHerd,q+ivec2(2,0),0), d=texelFetch(uHerd,q+ivec2(3,0),0);
  instanceMatrix=mat4(vec4(a.xyz,0.),vec4(b.xyz,0.),vec4(c.xyz,0.),vec4(d.xyz,1.)); iF=a.w; iA=texelFetch(uHerd,q+ivec2(4,0),0); iB=texelFetch(uHerd,q+ivec2(5,0),0); }
`;
class Herd {
  // sets: the levels of all the fields that share this material
  constructor(scene, material, sets) {
    this.sets = sets;
    const all = Array.isArray(material) ? material : [material],
      room = Math.ceil(sets.reduce((n, s) => n + s.cap, 0) / ROW);
    this.data = new Float32Array(room * ROW * PER * 4);
    this.tex = new THREE.DataTexture(this.data, ROW * PER, room, THREE.RGBAFormat, THREE.FloatType);
    // ---- one long shape out of all of them ----
    let nv = 0,
      ni = 0;
    for (const { m } of sets) ((nv += m.geometry.attributes.position.count), (ni += m.geometry.index.count));
    const G = new THREE.BufferGeometry(),
      I = new Uint32Array(ni),
      names = Object.keys(sets[0].m.geometry.attributes).filter((k) => !/^i[A-Z]/.test(k));
    for (const k of names) {
      // some shapes come packed small, some do not: directions are packed if any of them is, everything else is kept exact
      const A = sets.map(({ m }) => m.geometry.attributes[k]);
      if (A.some((a) => !a)) throw Error('herd: a shape without ' + k);
      const same = A.every(
          (a) =>
            a.array.constructor === A[0].array.constructor &&
            a.normalized === A[0].normalized &&
            a.itemSize === A[0].itemSize,
        ),
        a = same ? A[0] : (k === 'normal' && A.find((a) => a.normalized)) || null,
        n = Math.max(...A.map((a) => a.itemSize));
      G.setAttribute(
        k,
        a
          ? new THREE.BufferAttribute(new a.array.constructor(nv * a.itemSize), a.itemSize, a.normalized)
          : new THREE.BufferAttribute(new Float32Array(nv * n), n),
      );
    }
    const orders = all.map(() => []);
    let v = 0,
      e = 0;
    for (const s of sets) {
      const g = s.m.geometry,
        ix = g.index.array;
      for (const k of names) {
        const a = g.attributes[k],
          b = G.attributes[k];
        if (a.array.constructor === b.array.constructor && a.itemSize === b.itemSize)
          b.array.set(a.array, v * a.itemSize);
        else
          for (let i = 0; i < a.count; i++)
            for (let c = 0; c < a.itemSize; c++) b.setComponent(v + i, c, a.getComponent(i, c));
      }
      for (let i = 0; i < ix.length; i++) I[e + i] = ix[i] + v;
      const order = (k, start, count) =>
        orders[k].push([s, (e + start) * 4, count, s.apart && limbs(G.attributes.position, I, e + start, count)]);
      if (Array.isArray(s.m.material)) for (const p of g.groups) order(p.materialIndex, p.start, p.count);
      else order(Math.max(0, all.indexOf(s.m.material)), 0, ix.length);
      v += g.attributes.position.count;
      e += ix.length;
      scene.remove(s.m); // from here on it only keeps the list of who stands where
      g.boundingSphere ||= new THREE.Sphere();
      if (!keep)
        for (const a of [g.index, ...names.map((k) => g.attributes[k])]) {
          a.array = new a.array.constructor(0);
          a.up = a.version;
        }
    }
    G.setIndex(new THREE.BufferAttribute(I, 1));
    this.meshes = all
      .map((M, k) => {
        const L = orders[k].sort((a, b) => a[0].m.renderOrder - b[0].m.renderOrder); // near before far
        if (!L.length) return null;
        const most = L.length + (L.some((o) => o[3]) ? MORE : 0),
          from = new Int32Array(Math.ceil(most / 4) * 4);
        M.vertexShader = M.vertexShader
          .replace(/attribute vec4 ([^;]*);/g, (t, l) => {
            const left = l.split(',').filter((n) => !/^\s*i[AB]\s*$/.test(n));
            return left.length ? `attribute vec4 ${left.join(',')};` : '';
          })
          .replace('attribute float iF;', '')
          .replace(/void main0\(\)\s*\{/, '$& meet();');
        M.vertexShader = LOAD.replace('HERDS', from.length / 4) + M.vertexShader;
        M.uniforms.uHerd = { value: this.tex };
        M.uniforms.uFrom = { value: from };
        const m = pose(new THREE.Mesh(G, M), most, true);
        m.renderOrder = sets[0].m.renderOrder + k * 0.01; // a crown's outlines come before its colours
        m.onBeforeRender = () => {
          let n = 0;
          const add = (at, count, many, first) => {
            m._multiDrawStarts[n] = at;
            m._multiDrawCounts[n] = count;
            m._multiDrawInstances[n] = many;
            from[n++] = first;
          };
          let left = most - L.length;
          for (const [s, at, count, cut] of L) {
            if (!s.n || !s.m.visible) continue;
            if (!cut || left < s.n * 8) {
              add(at, count, s.n, s.at);
              continue;
            }
            const n0 = n;
            for (let i = 0; i < s.n; i++) {
              let a = 0,
                c = 0; // neighbours that are both in view go out together
              for (const [e, l, mid, half] of cut) {
                if (!limbInView(s.m.instanceMatrix.array, i * 16, mid, half)) continue;
                if (c && a + c === e) c += l;
                else {
                  if (c) add(a * 4, c, 1, s.at + i);
                  a = e;
                  c = l;
                }
              }
              if (c) add(a * 4, c, 1, s.at + i);
            }
            left -= Math.max(0, n - n0 - 1);
          }
          m._multiDrawCount = n;
          M.uniformsNeedUpdate = true;
        };
        scene.add(m);
        return m;
      })
      .filter(Boolean);
  }
  // after the fields have decided who is seen
  update() {
    const D = this.data;
    let n = 0;
    for (const s of this.sets) {
      s.at = n;
      const M = s.m.instanceMatrix.array,
        A = s.a.array,
        B = s.b.array,
        F = s.f?.array;
      for (let i = 0; i < s.n; i++, n++) {
        const o = n * PER * 4,
          k = i * 16,
          j = i * 4;
        for (let c = 0; c < 4; c++) {
          D[o + c * 4] = M[k + c * 4];
          D[o + c * 4 + 1] = M[k + c * 4 + 1];
          D[o + c * 4 + 2] = M[k + c * 4 + 2];
        }
        D[o + 3] = F ? F[i] : 0;
        for (let c = 0; c < 4; c++) {
          D[o + 16 + c] = A[j + c];
          D[o + 20 + c] = B[j + c];
        }
      }
    }
    if (!n) return;
    this.tex.clearUpdateRanges();
    for (let i = 0; i < n; i += ROW) this.tex.addUpdateRange(i * PER * 4, Math.min(ROW, n - i) * PER * 4);
    this.tex.needsUpdate = true;
  }
}
// gathers all fields that share a material. Browsers that cannot draw this way go on as before
export function herds(scene, fields, renderer) {
  if (!renderer.extensions.has('WEBGL_multi_draw') || new URLSearchParams(location.search).get('herd') === '0')
    return [];
  const by = new Map(),
    other = new Set(),
    mine = new Set(fields.flatMap((f) => (f.mesh ? [] : f.sets.map((s) => s.m))));
  scene.traverse((o) => {
    if (o.material && !mine.has(o)) for (const m of [o.material].flat()) other.add(m);
  });
  for (const f of fields) {
    if (f.mesh) continue;
    for (const s of f.sets) {
      const key = f.stuff;
      if (!by.has(key)) by.set(key, new Set());
      by.get(key).add(s);
    }
  }
  const out = [];
  for (const [stuff, S] of by) {
    const all = stuff.all || [stuff];
    if (S.size < 2 || all.some((m) => other.has(m))) continue;
    out.push(new Herd(scene, stuff.all || stuff, [...S]));
  }
  return out;
}

// ================= sheets in pieces =================
const EYE = new THREE.Frustum(),
  PV = new THREE.Matrix4(),
  BALL = new THREE.Sphere();
// cells: { idx: [index lists, finest first], c: Vector3, r } · moved: where the sheet is now (its shader moves it, not three.js)
export function pieces(mesh, cells) {
  const total = cells.reduce((n, c) => n + c.idx.reduce((a, l) => a + l.length, 0), 0),
    I = new Uint32Array(total);
  let e = 0;
  for (const c of cells)
    c.run = c.idx.map((l) => {
      I.set(l, e);
      const r = [e * 4, l.length];
      e += l.length;
      return r;
    });
  for (const c of cells) ((c.idx = null), (c.q = 0));
  mesh.geometry.setIndex(new THREE.BufferAttribute(I, 1));
  pose(mesh, cells.length, false);
  mesh.onBeforeRender = (_, __, cam) => {
    EYE.setFromProjectionMatrix(PV.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    let n = 0;
    if (!mesh.userData.hid)
      for (const c of cells) {
        BALL.center.copy(c.c);
        BALL.radius = c.r;
        if (c.off || !EYE.intersectsSphere(BALL)) continue;
        mesh._multiDrawStarts[n] = c.run[c.q][0];
        mesh._multiDrawCounts[n++] = c.run[c.q][1];
      }
    mesh._multiDrawCount = n;
  };
  return cells;
}
// cuts a sheet of nx by nz squares, two triangles each, into blocks
export function blocks(index, nx, nz, bx, bz) {
  const L = Array.from({ length: bx * bz }, () => []);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const b = Math.min(bz - 1, ((j / nz) * bz) | 0) * bx + Math.min(bx - 1, ((i / nx) * bx) | 0),
        k = (j * nx + i) * 6;
      for (let q = 0; q < 6; q++) L[b].push(index[k + q]);
    }
  return L;
}

// ================= what the land hides =================
// The lowest ground within a step and a half of every metre: a hill made of this is always a little smaller than the real one, so nothing vanishes that could be seen
let low = null,
  land = null;
// Rock hides too, wherever it is solid from the ground up: under an arch or a ledge you see through, so those do not count.
// Nine soundings in every square metre; the lowest of them is how high the stone stands there
const FINE = 3,
  stones = [];
export const stand = (geometry, x, z) => stones.push([geometry, x, z]);
function sound(geometry, x0, z0, stone) {
  const p = geometry.attributes.position.array,
    q = geometry.attributes.normal,
    ix = geometry.index.array,
    first = new Map(); // of every sounding the lowest surface above the ground, and whether it looks up
  for (let i = 0; i < ix.length; i += 3) {
    const [a, b, c] = [ix[i], ix[i + 1], ix[i + 2]],
      ax = (p[a * 3] + x0 + MAP / 2) * FINE - 0.5,
      az = (p[a * 3 + 2] + z0 + MAP / 2) * FINE - 0.5,
      bx = (p[b * 3] + x0 + MAP / 2) * FINE - 0.5,
      bz = (p[b * 3 + 2] + z0 + MAP / 2) * FINE - 0.5,
      cx = (p[c * 3] + x0 + MAP / 2) * FINE - 0.5,
      cz = (p[c * 3 + 2] + z0 + MAP / 2) * FINE - 0.5,
      area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(area) < 1e-7) continue;
    const up = q.getY(a) + q.getY(b) + q.getY(c) > 0;
    for (let k = Math.ceil(Math.min(az, bz, cz)); k <= Math.max(az, bz, cz); k++)
      for (let j = Math.ceil(Math.min(ax, bx, cx)); j <= Math.max(ax, bx, cx); j++) {
        const u = ((j - ax) * (cz - az) - (cx - ax) * (k - az)) / area,
          v = ((bx - ax) * (k - az) - (j - ax) * (bz - az)) / area;
        if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
        const y = p[a * 3 + 1] + u * (p[b * 3 + 1] - p[a * 3 + 1]) + v * (p[c * 3 + 1] - p[a * 3 + 1]),
          key = k * MAP * FINE + j;
        let o = first.get(key);
        if (!o) first.set(key, (o = [lying((j + 0.5) / FINE - MAP / 2, (k + 0.5) / FINE - MAP / 2) + 0.1, 1e9, false]));
        if (y > o[0] && y < o[1]) {
          o[1] = y;
          o[2] = up;
        }
      }
  }
  const cell = new Map();
  for (const [key, [, y, up]] of first) {
    if (!up || y > 1e8) continue;
    const j = key % (MAP * FINE),
      k = (key / (MAP * FINE)) | 0,
      at = ((k / FINE) | 0) * MAP + ((j / FINE) | 0),
      o = cell.get(at);
    if (o) ((o[0] = Math.min(o[0], y)), o[1]++);
    else cell.set(at, [y, 1]);
  }
  for (const [at, [y, n]] of cell) if (n === FINE * FINE) stone.set(at, Math.max(stone.get(at) ?? -99, y - 0.45));
}
export function survey() {
  const h = new Float32Array(MAP * MAP),
    at = (i, j) => h[Math.min(MAP - 1, Math.max(0, j)) * MAP + Math.min(MAP - 1, Math.max(0, i))];
  for (let j = 0; j < MAP; j++)
    for (let i = 0; i < MAP; i++) h[j * MAP + i] = height(i + 0.5 - MAP / 2, j + 0.5 - MAP / 2);
  land = h.slice();
  const stone = new Map();
  for (const o of stones.splice(0)) sound(...o, stone);
  for (const [at, y] of stone) h[at] = Math.max(h[at], y);
  low = new Float32Array(MAP * MAP);
  for (let j = 0; j < MAP; j++)
    for (let i = 0; i < MAP; i++) {
      let m = 1e9;
      for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) m = Math.min(m, at(i + a, j + b));
      low[j * MAP + i] = m;
    }
}
const ground = (x, z) => {
  const i = (x + MAP / 2) | 0,
    j = (z + MAP / 2) | 0;
  return i < 0 || j < 0 || i >= MAP || j >= MAP ? -99 : low[j * MAP + i];
};
// small things that lie on the ground: how high it is there
export function lying(x, z) {
  const u = Math.min(MAP - 2, Math.max(0, x + MAP / 2 - 0.5)),
    v = Math.min(MAP - 2, Math.max(0, z + MAP / 2 - 0.5)),
    i = u | 0,
    j = v | 0,
    k = j * MAP + i,
    a = u - i,
    b = v - j;
  return (land[k] * (1 - a) + land[k + 1] * a) * (1 - b) + (land[k + MAP] * (1 - a) + land[k + MAP + 1] * a) * b;
}
// What lies around your feet comes along with you: each piece has its place in a square that repeats, 2R wide, a little ahead of you.
// The shader works out where that is; the same is done here first, so that only those in view are sent. may: could it grow there at all?
export class Ring {
  constructor(geometry, R, size, may) {
    this.g = geometry;
    this.R = R;
    this.size = size;
    this.may = may;
    this.A = ['iO', 'iQ'].map((k) => {
      const a = geometry.attributes[k];
      a.setUsage(THREE.DynamicDrawUsage);
      return [a, a.array.slice()];
    });
  }
  update(h, f, many) {
    const { R } = this,
      [[a, O], [b, Q]] = this.A,
      l = Math.max(Math.hypot(f.x, f.z), 0.001),
      cx = h.x + (f.x / l) * R * 0.6,
      cz = h.z + (f.z / l) * R * 0.6,
      wrap = (v, c) => {
        const t = (v - c + R) / (2 * R);
        return c + (t - Math.floor(t)) * 2 * R - R;
      };
    let n = 0;
    for (let i = 0; i < many; i++) {
      const o = i * 4,
        x = wrap(O[o] * 2 * R, cx),
        z = wrap(O[o + 1] * 2 * R, cz);
      if ((x - cx) ** 2 + (z - cz) ** 2 > R * R * 0.95 || !this.may(x, z, O[o + 3])) continue;
      if (!inView(x, lying(x, z), z, this.size)) continue;
      for (let c = 0; c < 4; c++) {
        a.array[n * 4 + c] = O[o + c];
        b.array[n * 4 + c] = Q[o + c];
      }
      n++;
    }
    this.g.instanceCount = n;
    for (const q of [a, b]) {
      q.clearUpdateRanges();
      q.addUpdateRange(0, n * 4);
      q.needsUpdate = true;
    }
  }
}
// one square metre of meadow
export const metreInView = (i, j, x, z) => !land || inView(x + 0.5, land[j * MAP + i] + 0.3, z + 0.5, 1.4);
const LIFT = 0.35; // you may stretch, or take a step before this is asked again
const blocked = (h, x, y, z, skip) => {
  const dx = x - h.x,
    dz = z - h.z,
    d = Math.hypot(dx, dz),
    e = h.y + LIFT;
  for (let t = 1.5; t < d - skip; t += 1.1) {
    const k = t / d;
    if (ground(h.x + dx * k, h.z + dz * k) > e + (y - e) * k) return true;
  }
  return false;
};
// a thing R wide whose top is at y
export function hidden(h, x, y, z, R) {
  if (!low) return false;
  const d = Math.hypot(x - h.x, z - h.z);
  if (d < R + 4) return false;
  const top = y + 0.25 + (R * Math.max(0, y - h.y)) / d; // its near side stands higher against the sky than its middle
  if (!blocked(h, x, top, z, R + 1)) return false;
  if (R < 0.6) return true;
  // all along its width: between two rocks there may be a gap
  const a = (z - h.z) / d,
    b = -(x - h.x) / d,
    n = Math.ceil(R / 1.5);
  for (let i = n; i > 0; i--) {
    const r = (i / n) * R;
    if (!blocked(h, x + a * r, top, z + b * r, R + 1) || !blocked(h, x - a * r, top, z - b * r, R + 1)) return false;
  }
  return true;
}
// can the sea be seen at all from here? Its horizon is its highest line, exactly level with the eye
export function seaHidden(h) {
  if (!low || seaward(h.x, h.z) > -12) return false;
  const e = h.y + LIFT;
  for (let q = 0; q <= 160; q++) {
    const a = (q / 160) * Math.PI * 1.1 - Math.PI * 0.05,
      dx = Math.cos(a),
      dz = -Math.sin(a);
    let shut = false;
    for (let t = 1.5; t < 260; t += 1.3) {
      const x = h.x + dx * t,
        z = h.z + dz * t;
      if (Math.abs(x) > MAP / 2 - 2 || z < shoreZ(x)) break;
      if (ground(x, z) > e) {
        shut = true;
        break;
      }
    }
    if (!shut) return false;
  }
  return true;
}
