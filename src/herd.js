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

// ================= herds =================
const ROW = 340, // plants per row of the table: a few rows hold all that is ever seen at once, and rows are what is sent
  PER = 6; // texels each: where it stands (3 and a bit), its two sets of numbers, how far it has dissolved
const LOAD = /* glsl */ `
#define HERD
uniform highp sampler2D uHerd; uniform int uFrom[HERDS];
mat4 instanceMatrix; vec4 iA, iB; float iF;
void meet(){ int i=uFrom[gl_DrawID]+gl_InstanceID; ivec2 q=ivec2((i%${ROW})*${PER},i/${ROW});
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
      if (Array.isArray(s.m.material))
        for (const p of g.groups) orders[p.materialIndex].push([s, (e + p.start) * 4, p.count]);
      else orders[Math.max(0, all.indexOf(s.m.material))].push([s, e * 4, ix.length]);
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
        const from = new Int32Array(L.length);
        M.vertexShader = M.vertexShader
          .replace(/attribute vec4 ([^;]*);/g, (t, l) => {
            const left = l.split(',').filter((n) => !/^\s*i[AB]\s*$/.test(n));
            return left.length ? `attribute vec4 ${left.join(',')};` : '';
          })
          .replace('attribute float iF;', '')
          .replace(/void main0\(\)\s*\{/, '$& meet();');
        M.vertexShader = LOAD.replace('HERDS', L.length) + M.vertexShader;
        M.uniforms.uHerd = { value: this.tex };
        M.uniforms.uFrom = { value: from };
        const m = pose(new THREE.Mesh(G, M), L.length, true);
        m.renderOrder = sets[0].m.renderOrder + k * 0.01; // a crown's outlines come before its colours
        m.onBeforeRender = () => {
          let n = 0;
          for (const [s, at, count] of L) {
            if (!s.n || !s.m.visible) continue;
            m._multiDrawStarts[n] = at;
            m._multiDrawCounts[n] = count;
            m._multiDrawInstances[n] = s.n;
            from[n++] = s.at;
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
let low = null;
export function survey() {
  const h = new Float32Array(MAP * MAP),
    at = (i, j) => h[Math.min(MAP - 1, Math.max(0, j)) * MAP + Math.min(MAP - 1, Math.max(0, i))];
  for (let j = 0; j < MAP; j++)
    for (let i = 0; i < MAP; i++) h[j * MAP + i] = height(i + 0.5 - MAP / 2, j + 0.5 - MAP / 2);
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
  const top = y + 0.2;
  if (!blocked(h, x, top, z, R + 1)) return false;
  if (R < 0.6) return true;
  const a = ((z - h.z) / d) * R,
    b = (-(x - h.x) / d) * R;
  return blocked(h, x + a, top, z + b, R + 1) && blocked(h, x - a, top, z - b, R + 1);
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
