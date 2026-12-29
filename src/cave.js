// A small cave the sea has worked out of the headland: a body of bedded rock with a hollow taken from it, skinned like the trees are.
import * as THREE from '../vendor/three.module.js';
import { noise3 } from './sculpt.js';
import { clamp, LAND, height } from './world.js';
import { lie, relief, rock } from './strata.js';

// round on top, upright below: rock goes on down into the ground
const dome = (x, y, z, a, b, c) => ell(x, Math.max(y, -0.15 * b), z, a, b, c);
const ell = (x, y, z, a, b, c) => {
  const p = Math.hypot(x / a, y / b, z / c);
  return (p - 1) * Math.min(a, b, c);
};
let site = null;
const world = (x, y, z) => {
  site ||= {
    ...LAND.cave,
    c: Math.cos(LAND.cave.yaw),
    s: Math.sin(LAND.cave.yaw),
    y: height(LAND.cave.x, LAND.cave.z) - 0.05,
  };
  return [site.x + x * site.c + z * site.s, site.y + y, site.z - x * site.s + z * site.c];
};
export const rockAt = (x, y, z) => {
  const o = 11.7,
    w = noise3(x * 0.5 + o, y * 0.5, z * 0.5) * 0.55,
    bed = clamp(0.1 - relief(...world(x, y, z), 0.6) * 0.42, -0.15, 0.4); // the beds of the land run on through it (strata.js)
  const lump = (a, b) => {
      const h = Math.max(0.8 - Math.abs(a - b), 0) / 0.8;
      return Math.min(a, b) - h * h * 0.2;
    },
    g = noise3(x * 0.22 + 3, y * 0.3, z * 0.22) * 1.1;
  const body =
      lump(
        lump(dome(x + w * 0.5, y - 0.45, z - 1.9, 3.3, 3.3, 3.7), dome(x + 3.7, y + 0.1, z - 1.7, 2.1, 1.7, 2.8)),
        lump(dome(x - 3.6, y + 0.3, z - 2.6, 2.3, 1.4, 3.1), dome(x - 0.7, y - 0.9, z - 5.0, 3.7, 2.3, 2.9)),
      ) +
      w * 0.6 +
      g * (0.2 + 0.35 * clamp((Math.abs(x) - 1.6) / 1.8, 0, 1)) +
      bed * 1.3 -
      0.07 +
      noise3(x * 1.7, y * 2.4, z * 1.7 + o) * 0.13,
    hole =
      ell(
        x - 0.25 * Math.sin(z * 0.9),
        y - 0.75 - 0.05 * z,
        z - 0.5,
        1.65 + 0.25 * noise3(z * 0.6, 4.2, y),
        1.62,
        3.35,
      ) +
      noise3(x * 1.3 + 5, y * 1.8, z * 1.3) * 0.2 -
      bed * 0.5,
    k = 0.22,
    h = Math.max(k - Math.abs(body + hole), 0) / k;
  return Math.max(body, -hole) + h * h * k * 0.25;
};
export function caveGeo(s, yaw, moon) {
  const lo = [-6.6, -1.2, -2.8],
    n = [(13.2 / s) | 0, (5.8 / s) | 0, (11.4 / s) | 0],
    N = (n[0] + 1) * (n[1] + 1) * (n[2] + 1),
    D = new Float32Array(N),
    id = new Int32Array(N).fill(-1),
    sy = n[0] + 1,
    sz = sy * (n[1] + 1),
    pos = [],
    idx = [],
    aA = [];
  for (let k = 0, q = 0; k <= n[2]; k++)
    for (let j = 0; j <= n[1]; j++)
      for (let i = 0; i <= n[0]; i++, q++) D[q] = rockAt(lo[0] + i * s, lo[1] + j * s, lo[2] + k * s);
  const C = [0, 1, sy, sy + 1, sz, sz + 1, sz + sy, sz + sy + 1],
    ED = [
      [0, 1],
      [2, 3],
      [4, 5],
      [6, 7],
      [0, 2],
      [1, 3],
      [4, 6],
      [5, 7],
      [0, 4],
      [1, 5],
      [2, 6],
      [3, 7],
    ];
  for (let k = 0; k < n[2]; k++)
    for (let j = 0; j < n[1]; j++)
      for (let i = 0; i < n[0]; i++) {
        const q = k * sz + j * sy + i;
        let X = 0,
          Y = 0,
          Z = 0,
          c = 0;
        for (const [a, b] of ED) {
          const u = D[q + C[a]],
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
        const x = lo[0] + (i + X / c) * s,
          y = lo[1] + (j + Y / c) * s,
          z = lo[2] + (k + Z / c) * s,
          cr = Math.abs(noise3(x * 0.9 + 8, y * 0.9, z * 0.9));
        pos.push(x, y, z);
        const w = world(x, y, z);
        aA.push(Math.exp(-cr * cr * 700), rock(...w).tone, lie(...w), 0);
      }
  const quad = (a, b, c, d, f) => {
    if (Math.min(a, b, c, d) < 0) return;
    f ? idx.push(a, b, c, a, c, d) : idx.push(a, c, b, a, d, c);
  };
  for (let k = 1; k < n[2]; k++)
    for (let j = 1; j < n[1]; j++)
      for (let i = 1; i < n[0]; i++) {
        const q = k * sz + j * sy + i,
          f = D[q] < 0;
        if (f !== D[q + 1] < 0) quad(id[q - sy - sz], id[q - sz], id[q], id[q - sy], f);
        if (f !== D[q + sy] < 0) quad(id[q - 1 - sz], id[q - 1], id[q], id[q - sz], f);
        if (f !== D[q + sz] < 0) quad(id[q - 1 - sy], id[q - sy], id[q], id[q - 1], f);
      }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aA', new THREE.Float32BufferAttribute(aA, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  // the moon stands still, so what the rock keeps from itself can be followed once and kept
  const c = Math.cos(yaw),
    q = Math.sin(yaw),
    mx = moon.x * c - moon.z * q,
    my = moon.y,
    mz = moon.x * q + moon.z * c,
    N3 = g.attributes.normal.array,
    A = g.attributes.aA;
  for (let i = 0; i < N3.length; i += 3) {
    let open = 1;
    if (N3[i] * mx + N3[i + 1] * my + N3[i + 2] * mz < -0.3) continue;
    const x = pos[i] + N3[i] * 0.16,
      y = pos[i + 1] + N3[i + 1] * 0.16,
      z = pos[i + 2] + N3[i + 2] * 0.16;
    for (let t = 0.12; t < 7 && open > 0; t += 0.16 + t * 0.1) {
      const Y = y + my * t;
      if (Y > 4.6) break;
      open = Math.min(open, 0.5 + (rockAt(x + mx * t, Y, z + mz * t) * 3.2) / (0.35 + t * 0.5));
    }
    A.setW(i / 3, 1 - Math.max(0, Math.min(1, open)));
  }
  return g;
}
// where it stands, and its walls as something to bump into
export function caveSite() {
  const { x, z, yaw } = LAND.cave,
    c = Math.cos(yaw),
    s = Math.sin(yaw),
    y = height(x, z) - 0.05,
    out = (a, b) => [x + a * c + b * s, z - a * s + b * c],
    walls = [];
  for (let b = -2.4; b < 8.4; b += 0.42)
    for (let a = -6.2; a < 6.3; a += 0.42) {
      const [X, Z] = out(a, b),
        d = rockAt(a, height(X, Z) - y + 1, b);
      if (d < 0.02 && d > -0.75) walls.push({ kind: 'rock', pos: new THREE.Vector3(X, y, Z), tr: 0.24, h: 2.6 });
    }
  return { x, y, z, yaw, walls, out };
}
