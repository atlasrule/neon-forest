import { benching, tally, Hud, version } from './hud.js';
import { bench, SIZE } from './bench.js';
import * as THREE from '../vendor/three.module.js';
import { U, pal, mat, soften } from './glsl.js';
import { ahead, forget, share } from './load.js';
import { Credit } from './credit.js';
import { headset, phone, real, sharpen, shed, NIGHT } from './lean.js';
import { groupLights, loadBake, Glow } from './light.js';
import {
  rng,
  clamp,
  lerp,
  sstep,
  noise2,
  bakeNoise,
  bakeHeight,
  splat,
  height,
  seaward,
  shoreZ,
  WALK,
  MAP,
  HALF,
  CIRCLE,
  onPath,
  LAND,
  bank,
  PULSE,
  GLADE,
  makeGround,
  bakeMycelium,
  Grid,
  settle,
  bakeSky,
  Field,
} from './world.js';
import { ecology, KIND, KIN } from './ecology.js';
import { ghostGeo, ghostMaterial, ghosts, Worms, roofs } from './life.js';
import { makeFar } from './far.js';
import { herds, survey, look } from './herd.js';
import { girth, treeGeos, treeMaterials, photograph, fallen, shapeOf, pack } from './trees.js';
import { makeWater } from './water.js';
import { caveGeo, caveSite } from './cave.js';
import { quarry, makeRock, makeFalls, foot as ground0, onColumns, stoneOf, cobbles } from './geology.js';
import { weave, neighbours } from './net.js';
import {
  mushroomGeo,
  KINDS,
  mushroomMaterial,
  fernGeo,
  fernMaterial,
  Grass,
  makeLitter,
  makeFloor,
  rootGeo,
  rootMaterial,
  rockGeo,
  rockMaterial,
  shelfGeo,
  coralGeo,
} from './flora.js';
import { bake } from './bakery.js';
import { bakeFractal } from './fractal.js';
import { podGeo, podMaterial, COSMOS } from './pods.js';
import { makeSky } from './sky.js';
import { Sea, seaHeight } from './sea.js';
import { Gnomes } from './gnomes.js';
import { Swim, Below } from './swim.js';
import { Birds } from './birds.js';
import { Fx, PX } from './fx.js';
import { Sound, DEG_HUE, degOf } from './audio.js';
import { Night } from './night.js';
import { Post } from './post.js';
import { Mods, PLAIN, put, speak } from './mods.js';
import { Perf } from './perf.js';
import { dress, lite } from './glsl.js';
import { Trial } from './trial.js';
import { Trip, Visions, Magic, magicSpots } from './trip.js';
import { Song, SONG } from './song.js';
import { Trail, Prints, Calm, Lander, Feel } from './touch.js';

const $ = (id) => document.getElementById(id),
  V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const renderer = new THREE.WebGLRenderer({
  canvas: $('view'),
  antialias: true,
  powerPreference: 'high-performance',
  stencil: false,
});
tally(renderer.getContext());
sharpen(renderer.getContext());
renderer.setClearColor(0x010208);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFoveation(0.55); // sharpness: ?scale= wins; otherwise what the last visit could hold steadily
const q0 = new URLSearchParams(location.search),
  asked = +q0.get('scale') || (benching ? 1 : 0),
  kept = () => {
    try {
      return +localStorage.getItem('sharp2') || 0.7;
    } catch {
      return 0.7;
    }
  },
  keep = (v) => {
    try {
      localStorage.setItem('sharp2', v.toFixed(2));
    } catch {}
  };
let light = clamp(
    +q0.get('light') ||
      (() => {
        try {
          return +localStorage.getItem('light');
        } catch {
          return 0;
        }
      })() ||
      1,
    0.5,
    2.5,
  ),
  lightSaved = light;
U.uLight.value = light;
const sharp0 = () => clamp(asked || kept(), 0.5, 1.4);
renderer.info.autoReset = false;
renderer.sortObjects = true;
// a headset gets the lite surfaces; ?full=1 asks for the others, ?lite=1 shows the lite ones on a computer
const modest = (() => {
  try {
    return !!localStorage.getItem('modest');
  } catch {
    return false;
  }
})();
if (!q0.has('full') && (headset || phone || (modest && !benching) || q0.has('lite') || q0.has('test')))
  dress(q0.has('pre') ? { LITE: '', PRE: '' } : { LITE: '' });
const scene = new THREE.Scene(),
  camera = new THREE.PerspectiveCamera(72, 1, 0.06, 1400),
  rig = new THREE.Group();
rig.add(camera);
scene.add(rig);
scene.matrixWorldAutoUpdate = true;
// on a screen the picture's own size follows what the machine can do
const RES = asked || Math.min(devicePixelRatio, phone ? 1.5 : 1.75),
  RMIN = Math.min(RES, phone ? 0.75 : 0.7);
let res = phone ? Math.min(RES, 1.15) : RES;
const resize = () => {
  const [w, h] = benching ? SIZE : [innerWidth, innerHeight];
  renderer.setPixelRatio(res);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w < h ? 86 : 72;
  camera.updateProjectionMatrix();
};
addEventListener('resize', () => {
  if (!renderer.xr.isPresenting) resize();
});
resize();

// ================= grow the world =================
const { t: tr = (s) => s, percent = (k) => Math.floor(k * 100) + '%' } = window.words || {}; // src/lang.js
let step = '';
const tick = () => new Promise((r) => setTimeout(r, 0)),
  say = (s) => {
    step = tr(s);
    count();
  },
  count = () => {
    const k = step && share();
    $('status').textContent = step + (k ? ' · ' + percent(k) : '');
  };
let eco,
  tg,
  cave,
  trees = [],
  mush = [],
  stones = [],
  rocks = [],
  solids = [],
  walls = [],
  falls = [],
  fields = [],
  sky,
  sea,
  gnomes,
  fx,
  grass,
  ground,
  treeFields,
  mushFields,
  shade,
  litter,
  fresh, // stream and pools
  worms,
  floor,
  night,
  trail,
  prints,
  feel,
  visions,
  magic,
  groups,
  glows,
  below,
  birds;
const swim = new Swim();
const lamps = [];
const trip = new Trip(),
  calm = new Calm(),
  lander = new Lander(),
  sound = new Sound(),
  song = real ? (trip.song = new Song(sound, trip, benching)) : null; // ?music=0 : see song.js
const hueAt = (x, z) => 0.35 + 0.44 * noise2(x * 0.05 + 3, z * 0.05 + 8);

// Of thousands of things only those around you matter from one moment to the next. The full lists stay as they are; trees, mush, solids and walls are always the near part of them
let all = null,
  myc;
const NEARBY = 66,
  from = new THREE.Vector3(1e9, 0, 0);
function gather(h) {
  if (all && Math.hypot(h.x - from.x, h.z - from.z) < 6) return;
  all ||= { trees, mush, solids, walls };
  from.copy(h);
  const by = (L) => L.filter((o) => Math.hypot(o.pos.x - h.x, o.pos.z - h.z) < NEARBY),
    was = mush;
  trees = by(all.trees);
  mush = by(all.mush);
  solids = by(all.solids);
  walls = by(all.walls);
  gnomes.mush = mush;
  if (was !== all.mush) {
    const on = new Set(mush);
    for (const m of was)
      if (!on.has(m)) {
        m.glow = m.v = m.a[2] = m.a[3] = 0;
        if (m.b) m.b[1] = 0;
      }
  }
  // the glade whose light answers you is always the nearest one
  const g = GLADE.value;
  if (g.w < 0.01) {
    let b = 1e9,
      n = null;
    for (const q of eco.glades) {
      const d = Math.hypot(q.x - h.x, q.z - h.z);
      if (d < b) {
        b = d;
        n = q;
      }
    }
    if (n && (n.x !== g.x || n.z !== g.y)) g.set(n.x, n.z, n.r, 0);
  }
}

let packs = [];
async function grow() {
  quarry(U.uMoon.value); // the rock is shaped beside everything else
  const r = rng(2026),
    TG = new Grid(5),
    MG = new Grid(4),
    WG = new Grid(5),
    RG = new Grid(5),
    PG = new Grid(2),
    FG = new Grid(4); // what stands where, so that a neighbour is found without asking the whole wood
  if (!q0.has('nobake')) ahead(count);
  say('Mixing noise');
  await tick();
  bakeNoise();
  bakeHeight();
  say('Pressing leaves, breaking bark');
  await tick();
  bake(renderer);
  bakeFractal(renderer);
  say('Growing trees, limb by limb');
  await tick();
  tg = await treeGeos(q0.has('nobake'));
  const tm = treeMaterials();
  tm.all.forEach(soften);
  photograph(renderer, tg);
  const kin = [];
  treeFields = tg.map((g) => new Field(scene, tm, g.geos, [8, 24, 46, 90, 1000], [8.5, 18, 32, 62], 150, kin).solid(2));
  fields.push(...treeFields);
  const addTree = (x, z, sp, sc, hue, always, lx = 0, lz = 0, v = 0, age = 0) => {
    const kin = sp;
    sp = shapeOf(sp, v);
    const y = always ? -1 : height(x, z),
      h = tg[sp].h * sc;
    const yw = r() * 6.28,
      cy = Math.cos(yw),
      sy = Math.sin(yw),
      t = treeFields[sp].add({
        kind: 'tree',
        pos: V(x, y - 0.05, z),
        scale: sc,
        yaw: yw,
        tx: lx * sy + lz * cy,
        tz: lz * sy - lx * cy,
        big: clamp(0.35 + sc * 0.65, 0.5, 1),
        rad: h * 0.62,
        cy: h * 0.55,
        tr: tg[sp].rad * sc * 1.25,
        h,
        sp: kin,
        shape: sp,
        age,
        hollow: tg[sp].hollow,
        always,
        reach: tg[sp].reach,
        a: [hue, r(), -100, 0],
        b: [0.7 + r() * 0.6, sc, sp, tg[sp].tile],
      });
    trees.push(t);
    if (!always) TG.add(x, z, t);
    if (!always) splat(x, z, 1.7 * sc, hue, 0.1);
    return t;
  };
  eco = ecology(2026);
  settle(eco);
  const giants = eco.giants;
  for (const t of eco.trees)
    addTree(t.x, t.z, t.sp, t.s, hueAt(t.x, t.z) + (r() - 0.5) * 0.08, false, t.lx, t.lz, t.v, t.age);
  // the wood goes on past where you can walk: these are only ever seen from afar
  {
    const F = [];
    for (let i = 0; i < 34000 && F.length < 850; i++) {
      const a = r() * 6.28318,
        d = WALK + 14 + Math.sqrt(r()) * 44,
        x = Math.cos(a) * d,
        z = Math.sin(a) * d + 6,
        sp = (r() * 5) | 0;
      if (-seaward(x, z) < 12 || r() > eco.fit(sp, x, z) * 1.2) continue;
      const sc = (0.65 + r() * 0.8) * (1 - 0.35 * eco.wind(x, z)),
        S = shapeOf(sp, sc < 0.85 ? 1 : r() < 0.25 ? 2 : 0),
        h = tg[S].h * sc;
      if (
        FG.some(x, z, 4, (f) => Math.hypot(f[0] - x, f[1] - z) < 1.6 + 1.3 * sc) ||
        TG.some(x, z, 2.5, (t) => Math.hypot(t.pos.x - x, t.pos.z - z) < 2.5)
      )
        continue;
      F.push([x, z]);
      FG.add(x, z, [x, z]);
      treeFields[S].add({
        kind: 'far',
        pos: V(x, height(x, z) - 0.1, z),
        scale: sc,
        yaw: r() * 6.28,
        rad: h * 0.62,
        cy: h * 0.55,
        big: 0.01,
        a: [hueAt(x, z), r(), -100, 0],
        b: [1, sc, S, tg[S].tile],
      });
    }
  }
  const logs = [0, 1].map((k) => new Field(scene, tm, fallen(k), [6, 40], [4.4], 34));
  fields.push(...logs);
  const wood = [],
    lay = (x, z, sc, y, log, age = 0) => {
      const q = log ? 1.9 : 0.9,
        dx = Math.cos(y) * q * sc * 0.8,
        dz = -Math.sin(y) * q * sc * 0.8;
      if (
        -seaward(x, z) < 10.5 ||
        Math.hypot(x, z - 8) > WALK + 6 ||
        [-1, 0, 1].some((e) => {
          const X = x + dx * e,
            Z = z + dz * e;
          return (
            onPath(X, Z) < 0.9 ||
            Math.hypot(X, Z) < 3.4 ||
            Math.hypot(X - CIRCLE.x, Z - CIRCLE.z) < CIRCLE.r + 0.3 ||
            TG.some(X, Z, 3, (t) => Math.hypot(t.pos.x - X, t.pos.z - Z) < t.tr + (log ? 0.45 : 0.2)) ||
            (log && WG.some(X, Z, 2.5, (w) => w.log && Math.hypot(w.x - X, w.z - Z) < 2.5))
          );
        })
      )
        return false;
      const tilt = Math.atan2(height(x + dx, z + dz) - height(x - dx, z - dz), 2 * q * sc * 0.8);
      logs[log ? 0 : 1].add({
        kind: 'log',
        pos: V(x, height(x, z) - 0.03, z),
        scale: sc,
        yaw: y,
        tz: tilt,
        rad: 2.2 * sc,
        cy: 0.2,
        // old enough to be eaten, damp enough for the eaters: such wood glows
        a: [
          hueAt(x, z),
          r(),
          -100,
          log ? sstep(7, 14, age) * (1 - sstep(34, 48, age)) * sstep(0.35, 0.65, eco.wet(x, z)) : 0,
        ],
        b: [0.6, sc, 0, 0],
      });
      wood.push(
        WG.add(x, z, {
          x,
          z,
          dx,
          dz,
          sc,
          log,
          yaw: y,
          age,
          y0: height(x, z) - 0.03,
          dy: (height(x + dx, z + dz) - height(x - dx, z - dz)) / 2,
        }),
      );
      return true;
    };
  {
    let k = 0;
    for (const d of eco.dead) {
      if (k >= 235) break;
      const lain = eco.years - d.y;
      if (r() > 0.135 * Math.exp(-lain / 26) * (1 + d.s)) continue;
      const w = eco.wind(d.x, d.z),
        y = -Math.PI / 2 + (r() - 0.5) * lerp(3.6, 1.0, w),
        sc = clamp(d.s * 0.95, 0.5, 1.35);
      if (lay(d.x + Math.cos(y) * sc * 1.2, d.z - Math.sin(y) * sc * 1.2, sc, y, true, eco.years - d.y)) k++;
    }
  }
  {
    let k = 0;
    const B = trees.filter((t) => t.scale > 0.85);
    for (let i = 0; i < 6800 && k < 545; i++) {
      const t = B[(r() * B.length) | 0],
        a = r() * 6.28,
        d = t.tr + 0.5 + r() * 2.8 * t.scale;
      if (lay(t.pos.x + Math.cos(a) * d, t.pos.z + Math.sin(a) * d, 0.6 + r() * 0.6, r() * 6.28, false)) k++;
    }
  }
  say('Sowing mushrooms');
  await tick();
  const mm = soften(mushroomMaterial());
  mushFields = Array.from(
    { length: KINDS },
    (_, k) =>
      new Field(
        scene,
        mm,
        [0, 1, 2, 3].map((l) => mushroomGeo(k, l)),
        [14, 60, 150, 200],
        [1.9, 6.5, 17],
        42,
      ),
  );
  fields.push(...mushFields);
  const grown = (m) => {
    mush.push(m);
    MG.add(m.pos.x, m.pos.z, m);
  };
  const addM = (x, z, sc, hue, kind) => {
    if (
      seaward(x, z) > -8.5 ||
      bank(x, z) < 0.12 ||
      Math.hypot(x - LAND.cave.x, z - LAND.cave.z) < 5.5 ||
      Math.hypot(x - CIRCLE.x, z - CIRCLE.z) < 3.2 ||
      TG.some(x, z, 3, (t) => Math.hypot(t.pos.x - x, t.pos.z - z) < t.tr * 0.9 + sc * 0.1)
    )
      return;
    const m = mushFields[kind].add({
      kind: 'mush',
      pos: V(x, height(x, z) - 0.03, z),
      scl: V(sc, sc * (0.8 + r() * 0.45), sc),
      scale: sc,
      yaw: r() * 6.28,
      tx: (r() - 0.5) * 0.2,
      tz: (r() - 0.5) * 0.2,
      rad: sc,
      cy: sc * 0.6,
      a: [hue, r(), 0, 0],
      v: 0,
      touch: 0,
      big: clamp(0.35 + sc * 1.7, 0.5, 4),
    });
    m.top = V(x, m.pos.y + m.scl.y * 0.95, z);
    m.oct = sc > 1 ? 0 : sc > 0.45 ? 1 : 2;
    grown(m);
    lamp(m, 0.35 + sc * 1.15, 0.04, 0.1 + sc * 0.42);
  };
  const lamp = (m, R, dh, p) =>
    lamps.push({
      kind: 'mush',
      x: m.top.x,
      z: m.top.z,
      s: m.scale,
      hue: m.a[0] + dh,
      R,
      p,
      lit: () => m.a[2] * 1.15 + m.b[1] * 0.16,
      m,
    });
  const patch = (
    x,
    z,
    k,
    n,
    rad,
    big = 1,
    hue = r() < 0.1 ? 0.85 : DEG_HUE[(r() * 5) | 0] * 0.6 + hueAt(x, z) * 0.4,
  ) => {
    for (let j = 0; j < n; j++) {
      const a = r() * 6.28,
        d = j ? rad * (0.25 + 0.75 * Math.sqrt(r())) : 0;
      addM(
        x + Math.cos(a) * d,
        z + Math.sin(a) * d,
        (j ? 0.09 + r() * r() * 0.24 : 0.26 + r() * 0.32) * big,
        hue + (r() - 0.5) * 0.05,
        k,
      );
    }
    return hue;
  };
  const old = trees.filter((t) => t.scale > 0.8 && Math.hypot(t.pos.x, t.pos.z - 8) < WALK + 6),
    fallenLogs = wood.filter((w) => w.log),
    any = (L) => L[(r() * L.length) | 0];
  const net = weave(trees, fallenLogs, eco);
  for (const P of LAND.paths)
    for (let i = 0, n = P === LAND.path ? 24 : (P.length * 0.15) | 0; i < n; i++) {
      const k = (2 + r() * (P.length - 12)) | 0,
        [ax, az] = P[k],
        [bx, bz] = P[k + 1],
        l = Math.hypot(bx - ax, bz - az) || 1,
        o = (r() < 0.5 ? 1 : -1) * (1.25 + r() * 0.7);
      patch(
        ax - ((bz - az) / l) * o,
        az + ((bx - ax) / l) * o,
        [0, 1, 1, 2, 3, 4][(r() * 6) | 0],
        (2 + r() * 4) | 0,
        0.5,
      );
    } // the lit edge of the path
  // wood eaters: crowded along rotting logs, on the shaded side, and at the feet of old trees
  for (const w of fallenLogs) {
    const m = Math.round(sstep(0, 26, w.age) * (0.6 + 1.9 * r()));
    for (let j = 0; j < m; j++) {
      const e = (r() - 0.5) * 1.7,
        s = r() < 0.75 ? 1 : -1,
        L = Math.hypot(w.dx, w.dz),
        o = (0.24 + r() * 0.16) * w.sc * s;
      patch(
        w.x + w.dx * e + (-w.dz / L) * o,
        w.z + w.dz * e + (w.dx / L) * o,
        r() < 0.65 ? 1 : 3,
        (3 + r() * 4) | 0,
        0.34,
        0.8,
      );
    }
  }
  // where the threads of the net cross wet ground
  for (const [x, z, w] of net.knots)
    patch(x, z, w > 0.82 ? 5 : r() < 0.5 ? 0 : 2, (2 + r() * 3.4) | 0, 0.55, 0.8 + r() * 0.7);
  for (let i = 0; i < 155; i++) {
    const t = any(old),
      a = r() * 6.28,
      d = t.tr + 0.15 + r() * 0.25;
    patch(t.pos.x + Math.cos(a) * d, t.pos.z + Math.sin(a) * d, r() < 0.6 ? 1 : 3, (4 + r() * 5) | 0, 0.38, 0.85);
  }
  // root partners: broken arcs around one tree, where its youngest roots are
  for (let i = 0; i < 137; i++) {
    const t = any(old),
      k = t.sp === 4 || t.sp === 2 ? 0 : eco.wet(t.pos.x, t.pos.z) > 0.5 ? 2 : r() < 0.6 ? 0 : 2,
      R = t.tr + (0.9 + r() * 1.5) * t.scale,
      a0 = r() * 6.28,
      n = (3 + r() * 4) | 0;
    let hue;
    for (let j = 0; j < n; j++) {
      const a = a0 + j * (0.34 + r() * 0.22),
        q = R * (0.93 + r() * 0.14);
      hue = patch(
        t.pos.x + Math.cos(a) * q,
        t.pos.z + Math.sin(a) * q,
        k,
        1 + (r() < 0.4 ? 1 : 0),
        0.22,
        0.55 + r() * 0.6,
        hue,
      );
    }
  }
  // fairy rings in the open grass; veiled ladies alone in the wettest dark
  // a ring grows a hand's breadth a year from one spore: the older, the wider and the more broken
  for (const [x, z] of eco.seek(87, WALK + 2, (x, z) =>
    -seaward(x, z) > 11 &&
    onPath(x, z) > 2.2 &&
    bank(x, z) > 1.5 &&
    Math.hypot(x, z) > 5 &&
    Math.hypot(x - CIRCLE.x, z - CIRCLE.z) > 8
      ? sstep(0.45, 0.8, eco.light(x, z))
      : 0,
  )) {
    const age = 2 + 26 * r() * r(),
      R = 0.42 + age * 0.085,
      n = Math.min(17, Math.round((R * 6.28) / (0.42 + 0.012 * age))),
      o = r() * 6.28;
    let hue;
    for (let j = 0; j < n; j++) {
      const a = o + (j / n) * 6.28 + (r() - 0.5) * 0.25,
        q = R * (0.94 + r() * 0.12),
        X = x + Math.cos(a) * q,
        Z = z + Math.sin(a) * q;
      if (r() < 0.1 + 0.014 * age || noise2(X * 0.7 + 3, Z * 0.7) > 0.3 || bank(X, Z) < 0.2) continue;
      hue = patch(X, Z, 4, 1, 0, 0.7 + r() * 0.5, hue);
    }
  }
  for (const [x, z] of eco.seek(210, WALK + 4, (x, z) =>
    -seaward(x, z) > 12 && onPath(x, z) > 1
      ? sstep(0.6, 0.95, eco.wet(x, z)) * (1 - sstep(0.5, 0.9, eco.light(x, z)))
      : 0,
  ))
    patch(x, z, 5, (1 + r() * 3) | 0, 0.9, 1.1);
  const shelf = new Field(scene, mm, [0, 1, 2, 3].map(shelfGeo), [14, 40, 110, 110], [2.6, 9, 20], 34),
    coral = new Field(scene, mm, [0, 1, 2].map(coralGeo), [8, 30, 90], [2, 6.5], 34);
  fields.push(shelf, coral);
  // shelf fungi: on bare bark of old wood, rather on the damp side away from the moon, one above the other, never among leaves of this tree or the next
  {
    const q = V(),
      inv = new Map(),
      leafy = (p, sc) =>
        TG.some(p.x, p.z, 9, (o) => {
          if (o.always || Math.hypot(o.pos.x - p.x, o.pos.z - p.z) > 5.5 * o.scale) return false;
          let m = inv.get(o);
          if (!m) inv.set(o, (m = o.mat.clone().invert()));
          for (const [a, b, c] of [
            [0, 0, 0],
            [sc, 0, 0],
            [-sc, 0, 0],
            [0, 0, sc],
            [0, 0, -sc],
          ]) {
            q.set(p.x + a, p.y + b, p.z + c).applyMatrix4(m);
            if (tg[o.shape].near(q.x, q.y, q.z)) return true;
          }
          return false;
        });
    for (const t of trees) {
      const ill =
          sstep(0.55, 1.15, t.scale) *
          (0.35 + 0.55 * eco.wet(t.pos.x, t.pos.z)) *
          (t.sp === 4 ? 0.6 : 1) *
          (1 + 0.5 * sstep(30, 60, t.age)),
        B = tg[t.shape].bark;
      if (!B.length || (!t.hollow && r() > ill * 1.35) || Math.hypot(t.pos.x, t.pos.z) > WALK + 6) continue;
      const n = t.hollow ? 7 : 1 + (r() < 0.55 ? 1 : 0) + (r() < 0.3 ? 1 : 0);
      let last = null,
        done = 0;
      for (let i = 0; i < 90 && done < n; i++) {
        const [bx, by, bz, nx, nz] = B[(r() * B.length) | 0],
          p = V(bx, by, bz).applyMatrix4(t.mat),
          d = V(nx, 0, nz).transformDirection(t.mat),
          y = p.y - height(p.x, p.z);
        if (y < 0.35 || y > 2.1) continue;
        if (last && !t.hollow) {
          const g = Math.hypot(p.x - last.x, p.z - last.z),
            v = Math.abs(p.y - last.y);
          if (i < 70 && (g > 0.34 || v < 0.2 || v > 0.6)) continue;
        }
        if (r() < 0.7 * sstep(-0.2, 0.6, d.x * U.uMoon.value.x + d.z * U.uMoon.value.z)) continue;
        const sc = 0.2 + r() * 0.26;
        if (
          leafy(V(p.x + d.x * sc * 0.4, p.y, p.z + d.z * sc * 0.4), sc * 0.8) ||
          TG.some(p.x, p.z, 3, (o) => o !== t && Math.hypot(o.pos.x - p.x, o.pos.z - p.z) < o.tr + sc)
        )
          continue;
        const hue = hueAt(t.pos.x, t.pos.z) + (r() - 0.5) * 0.35,
          m = shelf.add({
            kind: 'mush',
            host: t,
            pos: V(p.x - d.x * 0.045, p.y, p.z - d.z * 0.045),
            scale: sc,
            yaw: Math.atan2(d.x, d.z),
            rad: sc,
            cy: 0,
            a: [hue, r(), 0, 0],
            v: 0,
            touch: 0,
            oct: 1,
          });
        m.top = V(p.x + d.x * sc * 0.4, p.y, p.z + d.z * sc * 0.4);
        grown(m);
        lamp(m, 0.7, 0, 0.1);
        last = p;
        done++;
      }
    }
  }
  for (const [x, z] of eco.seek(1050, WALK + 4, (x, z) => {
    const u = -seaward(x, z);
    if (
      u < 11 ||
      bank(x, z) < 0.15 ||
      onPath(x, z) < 0.9 ||
      Math.hypot(x, z) < 2.8 ||
      Math.hypot(x - CIRCLE.x, z - CIRCLE.z) < 5.6 ||
      TG.some(x, z, 3, (t) => Math.hypot(t.pos.x - x, t.pos.z - z) < t.tr + 0.2)
    )
      return 0;
    const w = Math.min(9, ...WG.near(x, z, 4.5).map((w) => Math.hypot(w.x - x, w.z - z)));
    return (0.1 + 0.9 * Math.exp(-w * w * 0.35)) * (1 - 0.8 * sstep(0.45, 0.9, eco.light(x, z)));
  })) {
    const sc = 0.22 + r() * r() * 0.55;
    const hue = hueAt(x, z) + (r() - 0.5) * 0.3,
      m = coral.add({
        kind: 'mush',
        pos: V(x, height(x, z), z),
        scale: sc,
        yaw: r() * 6,
        rad: sc,
        cy: sc * 0.4,
        a: [hue, r(), 0, 0],
        v: 0,
        touch: 0,
        oct: 2,
      });
    m.top = V(x, m.pos.y + sc * 0.75, z);
    grown(m);
    lamp(m, 0.4 + sc, 0, 0.16);
  }
  for (const g of giants) addM(...g);
  // the half grown: along the edge of the wood, near the great ones, and a little likelier where you arrive
  for (const [x, z] of eco.seek(118, WALK, (x, z) => {
    const u = -seaward(x, z),
      d = Math.hypot(x, z);
    if (
      u < 10 ||
      d < 2.6 ||
      onPath(x, z) < 1 ||
      bank(x, z) < 0.5 ||
      Math.hypot(x - CIRCLE.x, z - CIRCLE.z) < 6 ||
      MG.some(x, z, 4, (m) => m.scale > 0.4 && Math.hypot(m.pos.x - x, m.pos.z - z) < 1 + m.scale)
    )
      return 0;
    return (
      (0.1 + 0.7 * eco.zone(x, z).grove + 0.45 * Math.exp(-((u - 13) ** 2) / 14)) *
      sstep(0.12, 0.5, eco.wet(x, z)) *
      (0.55 + 0.9 * Math.exp(-d / 9)) *
      0.6
    );
  }))
    addM(
      x,
      z,
      0.45 + 0.85 * r() * r() + 0.2 * r(),
      hueAt(x, z) + (r() - 0.5) * 0.3,
      eco.wet(x, z) > 0.8 ? 5 : [0, 0, 1, 2, 4][(r() * 5) | 0],
    );
  // nurse logs: on wood that has lain long enough the next generation of trees begins
  {
    let n = 0;
    for (const w of fallenLogs)
      if (w.age > 14 && n < 155 && eco.light(w.x, w.z) > 0.12)
        for (let j = 0, k = (0.5 + r() * 3.4 * sstep(10, 32, w.age)) | 0; j < k; j++) {
          const e = (r() - 0.5) * 1.5,
            x = w.x + w.dx * e,
            z = w.z + w.dz * e,
            sp = [0, 0, 4, 4, 1][(r() * 5) | 0],
            S = shapeOf(sp, 1),
            sc = 0.055 + 0.085 * r();
          n++;
          treeFields[S].add({
            kind: 'seedling',
            pos: V(x, w.y0 + 0.2 * w.sc + e * (w.dy || 0), z),
            scale: sc,
            yaw: r() * 6.28,
            rad: tg[S].h * sc * 0.6,
            cy: tg[S].h * sc * 0.5,
            big: 0.1,
            far: 16,
            a: [hueAt(x, z), r(), -100, 0],
            b: [0.8, sc, S, tg[S].tile],
          });
        }
  }

  say('Unrolling ferns');
  await tick();
  const fern = new Field(
    scene,
    soften(fernMaterial()),
    [0, 1, 2, 3].map(fernGeo),
    [10, 45, 130, 130],
    [3.2, 10, 22],
    34,
  );
  fern.sets.forEach((s) => (s.m.renderOrder = 2));
  fields.push(fern);
  const fernOk = (x, z) =>
      seaward(x, z) < -11 &&
      bank(x, z) > 0.15 &&
      onPath(x, z) > 1.1 &&
      Math.hypot(x, z) > 3.6 &&
      Math.hypot(x - CIRCLE.x, z - CIRCLE.z) > CIRCLE.r &&
      !TG.some(x, z, 3, (t) => Math.hypot(t.pos.x - x, t.pos.z - z) < t.tr + 0.15),
    ferns = [];
  for (const [cx, cz] of eco.seek(
    592,
    WALK + 4,
    (x, z) => {
      return fernOk(x, z) ? sstep(0.06, 0.55, eco.fern(x, z)) * lerp(0.15, 1, eco.green(x, z)) : 0;
    },
    8,
  )) {
    const n = (2 + r() * 6) | 0,
      S = 0.7 + r() * 0.55;
    for (let j = 0; j < n && ferns.length < 2550; j++) {
      const a = r() * 6.28,
        d = j ? 0.55 + Math.sqrt(j) * (0.42 + r() * 0.3) : 0,
        x = cx + Math.cos(a) * d,
        z = cz + Math.sin(a) * d,
        sc = clamp(S * (1 - d * 0.17) * (0.8 + r() * 0.35), 0.35, 1.3);
      if (!fernOk(x, z) || PG.some(x, z, 1.2, (f) => Math.hypot(f[0] - x, f[1] - z) < 0.32 * (f[2] + sc))) continue;
      ferns.push(PG.add(x, z, [x, z, sc]));
      fern.add({
        pos: V(x, height(x, z) - 0.02, z),
        scale: sc,
        rad: sc,
        cy: 0.4,
        a: [hueAt(x, z) + 0.1 + (r() - 0.5) * 0.1, r(), 0, 0],
      });
    }
  }

  // the ones without green, in the dark where even ferns give up
  {
    const f = new Field(scene, soften(ghostMaterial()), [0, 1, 2].map(ghostGeo), [8, 30, 150], [2.2, 7], 30);
    fields.push(f);
    for (const o of ghosts(
      eco,
      trees,
      (x, z) =>
        TG.some(x, z, 3, (t) => Math.hypot(t.pos.x - x, t.pos.z - z) < t.tr + 0.12) ||
        PG.some(x, z, 1.2, (f) => Math.hypot(f[0] - x, f[1] - z) < 0.55 * f[2]) ||
        WG.some(x, z, 2.5, (w) => w.log && Math.hypot(w.x - x, w.z - z) < 0.6),
      KIN,
    ))
      f.add({
        kind: 'ghost',
        pos: V(o.x, o.y - 0.01, o.z),
        scale: o.s,
        yaw: o.yaw,
        rad: o.s,
        cy: o.s * 0.5,
        a: [o.hue, o.id, 0, 0],
      });
  }

  say('Splitting the rock');
  await tick();
  const rock_ = await makeRock(scene, U.uMoon.value, tick);
  fields.push(...rock_.fields);
  {
    for (const l of rock_.ledges)
      fern.add({
        pos: V(l.x, l.y - 0.02, l.z),
        scale: l.s,
        rad: l.s,
        cy: 0.3,
        yaw: r() * 6.28,
        tx: l.nz * 0.55,
        tz: -l.nx * 0.55,
        a: [hueAt(l.x, l.z) + 0.1, r(), 0, 0],
      });
  }

  say('Laying star-pods');
  await tick();
  const sf = new Field(scene, podMaterial(), [podGeo(true), podGeo(false)], 8, [16], 80),
    rf = new Field(
      scene,
      soften(rockMaterial({ BEDS: '', LOOSE: '' }, { uFall: { value: new THREE.Vector4(9e3, 9e3, 0, 1) } })),
      [rockGeo(19), rockGeo(9), rockGeo(4), rockGeo(2)],
      [10, 30, 90, 200],
      [3.5, 12, 30],
      80,
    );
  fields.push(sf, rf);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * 6.28318 + 0.5,
      x = CIRCLE.x + Math.sin(a) * 4.7,
      z = CIRCLE.z + Math.cos(a) * 4.7,
      hue = DEG_HUE[i % 5],
      h = 0.52 + r() * 0.26;
    const s = sf.add({
      kind: 'stone',
      id: i,
      on: false,
      pos: V(x, height(x, z), z),
      scale: h,
      yaw: a,
      tx: (r() - 0.5) * 0.14,
      tz: (r() - 0.5) * 0.14,
      rad: 1.8,
      cy: 0.8,
      tr: 0.42,
      c: V(x, height(x, z) + h * 0.85, z),
      a: [hue, r(), 0, 0],
      oct: i < 2 ? 0 : i < 5 ? 0 : 1,
      hue,
    });
    s.b[0] = 0;
    stones.push(s);
    lamps.push({ kind: 'pod', x, z, s: 0.5, hue, R: 1.1, p: 0.06, lit: () => s.a[3] * 0.85 + s.a[2] * 0.4 });
  }
  cave = caveSite();
  const inCave = (x, z, q) => {
    const dx = x - cave.x,
      dz = z - cave.z,
      c = Math.cos(cave.yaw),
      s = Math.sin(cave.yaw),
      a = dx * c - dz * s,
      b = dx * s + dz * c;
    return Math.abs(a) < 2 + q && b > -4 && b < 4.5 + q;
  };
  const rock = (x, z, sc, shore, bed) => {
    if (
      rocks.length > 1500 ||
      inCave(x, z, sc) ||
      (!bed && bank(x, z) < sc * 0.8) ||
      (shore
        ? Math.abs(x) < 3.2
        : -seaward(x, z) < (bed ? 2 : 9) ||
          Math.hypot(x, z) < 4 + sc ||
          onPath(x, z) < 1 + sc ||
          Math.hypot(x - CIRCLE.x, z - CIRCLE.z) < 7) ||
      TG.some(x, z, 5, (t) => Math.hypot(t.pos.x - x, t.pos.z - z) < t.tr * 1.6 + sc * 1.3) ||
      RG.some(x, z, 5, (o) => Math.hypot(o.pos.x - x, o.pos.z - z) < (o.scale + sc) * 0.85) ||
      MG.some(x, z, 4, (m) => m.scale > 0.15 && Math.hypot(m.pos.x - x, m.pos.z - z) < sc * 1.3 + m.scale * 0.15) ||
      WG.some(x, z, 4, (w) => w.log && Math.hypot(w.x - x, w.z - z) < 1.8 + sc)
    )
      return;
    const o = rf.add({
      kind: 'rock',
      pos: V(x, height(x, z) + sc * 0.06, z),
      scl: V(sc * (1 + r() * 0.6), sc * (0.55 + r() * 0.4), sc),
      scale: sc,
      yaw: r() * 6.28,
      rad: sc * 1.6,
      cy: 0,
      big: clamp(sc * 1.6, 0.5, 2),
      tr: sc * 0.95,
      a: [hueAt(x, z), r(), ...stoneOf(x, z, r)], // which bed it comes from, and whether it is lava
    });
    rocks.push(o);
    RG.add(x, z, o);
  };
  const outcrop = (x, z, S, n, shore) => {
    rock(x, z, S, shore);
    const dir = r() * 6.28;
    for (let j = 0; j < n; j++) {
      const a = dir + (r() - 0.5) * 2.6,
        d = S * (1.2 + r() * 1.1) + j * 0.28;
      rock(x + Math.cos(a) * d, z + Math.sin(a) * d * (shore ? 0.6 : 1), S * (0.16 + 0.42 * r() * r()) + 0.07, shore);
    }
  };
  // along the shore the odds follow the hard rock; in the stream, the places where it falls
  {
    let k = 0;
    for (let i = 0; i < 2100 && k < 55; i++) {
      const x = (r() - 0.5) * 410;
      if (r() > 0.1 + 0.9 * LAND.hard(x) || rocks.some((o) => Math.abs(o.pos.x - x) < 2.4)) continue;
      k++;
      outcrop(x, shoreZ(x) + (r() - 0.62) * 7, 0.45 + r() * r() * 0.95, (2 + r() * 5) | 0, true);
    }
  }
  // what has broken off the headland lies around its foot, small pieces further out than large
  for (let i = 0, k = 0; i < 400 && k < 17; i++) {
    const a = (r() - 0.5) * 17,
      b = -3.4 + r() * 6,
      e = Math.max(0, Math.abs(a) - 3.4) + Math.max(0, -b - 1);
    if (Math.abs(a) < 2.4 || r() > Math.exp(-e * 0.42)) continue;
    const n = rocks.length,
      [x, z] = cave.out(a, b);
    rock(x, z, (0.1 + 0.75 * r() * r()) * Math.exp(-e * 0.13), true);
    if (rocks.length > n) k++;
  }
  for (const p of LAND.pools)
    for (let i = 0, n = (5 + p.r * 7) | 0; i < n; i++) {
      const a = r() * 6.28,
        d = p.r * 1.12 + r() * 0.35;
      if (r() < 0.75) rock(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, 0.07 + r() * r() * 0.26, true);
    }
  for (const o of cobbles(r))
    rf.add({
      kind: 'rock',
      pos: V(o.x, height(o.x, o.z) + o.s * 0.12, o.z),
      scl: V(o.s * (1.05 + 0.35 * r()), o.s * (0.42 + 0.25 * r()), o.s * (0.75 + 0.2 * r())),
      scale: o.s,
      yaw: o.yaw,
      tx: -0.3 - 0.25 * r(),
      tz: (r() - 0.5) * 0.3,
      rad: o.s * 1.5,
      cy: 0,
      a: [0.5, r(), ...stoneOf(o.x, o.z, r)],
    });
  for (const p of LAND.stream) {
    if (r() > 0.1 + 6 * Math.max(0, p.fall)) continue;
    const n = (1 + r() * 3) | 0;
    for (let i = 0; i < n; i++) {
      const e = (r() < 0.5 ? -1 : 1) * p.w * (0.45 + 0.75 * r());
      rock(p.x + e, p.z + (r() - 0.5) * 0.8, 0.07 + r() * r() * 0.3, false, true);
    }
  }
  for (const [x, z] of eco.seek(
    165,
    WALK + 4,
    (x, z) =>
      -seaward(x, z) > 11 ? sstep(0.1, 0.3, eco.slope(x, z)) * (1 - sstep(0.45, 0.8, eco.wet(x, z))) + 0.01 : 0,
    10,
  ))
    outcrop(x, z, 0.45 + r() * 0.75, (1 + r() * 4) | 0, false);
  {
    const f = new Field(
      scene,
      mm,
      [0, 1, 2].map((l) => mushroomGeo(3, l)),
      [10, 16, 30],
      [2.5, 7],
      40,
    );
    fields.push(f);
    magic = new Magic(f, magicSpots(trees, rocks, [...mush, ...stones], eco));
    for (const m of magic.list)
      if (m.full > 0.18)
        lamps.push({
          kind: 'magic',
          x: m.pos.x,
          z: m.pos.z,
          s: 0.22,
          hue: m.a[0],
          R: 0.7,
          p: 0.1,
          lit: () => (m.h || m.g < 0.3 ? 0 : 0.3 + 0.5 * (m.call || 0)),
        });
  }
  // in the dark of the cave, where it is always damp, a few pale corals
  for (let i = 0, k = 0; i < 60 && k < 5; i++) {
    const a = (r() - 0.5) * 2.2,
      b = 1 + r() * 2.4,
      [x, z] = cave.out(a, b);
    if (mush.some((m) => Math.hypot(m.pos.x - x, m.pos.z - z) < 0.5) || Math.abs(a) < 0.55) continue;
    const sc = 0.16 + r() * 0.22,
      hue = 0.46 + (r() - 0.5) * 0.2,
      m = coral.add({
        kind: 'mush',
        pos: V(x, height(x, z), z),
        scale: sc,
        yaw: r() * 6,
        rad: sc,
        cy: sc * 0.4,
        a: [hue, r(), 0, 0],
        v: 0,
        touch: 0,
        oct: 2,
      });
    m.top = V(x, m.pos.y + sc * 0.75, z);
    grown(m);
    lamp(m, 0.5 + sc, 0, 0.16);
    k++;
  }
  for (const t of eco.hollows) {
    const o = trees.find((q) => q.hollow && Math.hypot(q.pos.x - t.x, q.pos.z - t.z) < 0.1);
    for (let i = 0; i < 3; i++) {
      const a = 2.6 + i * 0.9 + r() * 0.4,
        yw = o.yaw,
        X = Math.cos(a - yw) * 0.62,
        Z = Math.sin(a - yw) * 0.62;
      const x = t.x + X,
        z = t.z + Z,
        sc = 0.1 + r() * 0.1,
        m = coral.add({
          kind: 'mush',
          pos: V(x, height(x, z), z),
          scale: sc,
          yaw: r() * 6,
          rad: sc,
          cy: sc * 0.4,
          a: [hueAt(x, z), r(), 0, 0],
          v: 0,
          touch: 0,
          oct: 2,
        });
      m.top = V(x, m.pos.y + sc * 0.75, z);
      grown(m);
      lamp(m, 0.4 + sc, 0, 0.12);
    }
  }
  {
    const shell = [caveGeo(0.15, cave.yaw, U.uMoon.value), caveGeo(0.31, cave.yaw, U.uMoon.value)],
      spots = rock_.roofs;
    for (const [a, y, b] of roofs([shell[1]], (a, b) => height(...cave.out(a, b)) - cave.y, 41, 260, 0.16)) {
      const [x, z] = cave.out(a, b);
      if (Math.abs(a) < 2.2 && b > -1.6) spots.push([x, y + cave.y, z, sstep(-1.6, 2.6, b)]);
    }
    worms = new Worms(scene, spots);
    const f = new Field(scene, rock_.salt, shell, [1, 1], [16], 120);
    fields.push(f);
    f.add({
      kind: 'rock',
      pos: V(cave.x, cave.y, cave.z),
      scale: 1,
      yaw: cave.yaw,
      rad: 5,
      cy: 1,
      a: [0.5, 0.3, 0, 0],
    });
  }
  {
    const g = eco.glades[0];
    GLADE.value.set(g.x, g.z, g.r, 0);
  }
  say('Letting the light settle');
  await tick();
  groups = groupLights(lamps);
  const baked = q0.has('nobake') ? null : await loadBake(trees, groups);
  forget();
  if (!baked)
    bakeSky(trees, eco, KIND, [
      ...trees.map((t) => [t.pos.x, t.pos.z, t.tr, 0.62]),
      ...rocks.map((o) => [o.pos.x, o.pos.z, o.scale * 0.8, 0.55]),
      ...mush.filter((m) => m.scale > 0.3 && m.top).map((m) => [m.pos.x, m.pos.z, m.scale * 0.22, 0.45]),
      ...rock_.walls.map((o) => [o.pos.x, o.pos.z, 0.5, 0.3]),
      ...wood
        .filter((w) => w.log)
        .flatMap((w) => [-0.8, -0.3, 0.3, 0.8].map((e) => [w.x + w.dx * e, w.z + w.dz * e, 0.28 * w.sc, 0.45])),
    ]);
  glows = new Glow(renderer, groups, baked);
  walls = [...stones, ...rocks.filter((o) => o.tr > 0.45), ...cave.walls, ...rock_.walls];
  solids = [
    ...trees.filter((t) => !t.always && !t.hollow),
    ...stones,
    ...rocks.filter((o) => o.tr > 0.45),
    ...cave.walls,
    ...rock_.walls,
  ];
  // a trunk stops you at its bark: one circle at the height of your chest and one at your eyes, each as wide as the wood is there and where its bend and lean have taken it by then. Saplings thinner than a wrist give way
  for (const t of trees)
    if (!t.always && !t.hollow)
      for (const y of [0.95, 1.6]) {
        const [cx, cz, tr] = girth(tg[t.shape], t.scale, y);
        if (tr * t.scale < 0.04) continue;
        const p = V(cx, y / t.scale, cz).applyMatrix4(t.mat);
        walls.push({ kind: 'trunk', pos: V(p.x, t.pos.y, p.z), tr: tr * t.scale, h: 3 });
      }
  for (const t of trees)
    if (t.hollow)
      for (let i = 0; i < 10; i++) {
        const a = Math.PI / 2 + ((i + 2) / 13) * 6.28318,
          p = V(Math.cos(a) * 1.36, 0, Math.sin(a) * 1.36).applyMatrix4(t.mat);
        solids.push({ kind: 'bark', pos: V(p.x, t.pos.y, p.z), tr: 0.27 * t.scale, h: 3 });
        walls.push(solids[solids.length - 1]);
      }

  say('Filling the sea');
  await tick();
  const link = stones.flatMap((s) => [
    [CIRCLE.x, CIRCLE.z, s.pos.x, s.pos.z],
    [s.pos.x, s.pos.z, s.pos.x * 1.6 - CIRCLE.x * 0.6, s.pos.z * 1.6 - CIRCLE.z * 0.6],
  ]);
  for (const P of LAND.paths) for (let i = 0; i + 5 < P.length; i += 5) link.push([...P[i], ...P[i + 5]]);
  link.push(...net.paths);
  myc = bakeMycelium(mush, trees, link);
  feel = new Feel(myc);
  trail = new Trail();
  ground = makeGround(myc, COSMOS);
  scene.add(ground);
  grass = new Grass(scene);
  litter = makeLitter(1500);
  scene.add(litter);
  floor = makeFloor(scene);
  fresh = makeWater(scene);
  falls = makeFalls(scene);
  {
    const f = new Field(scene, soften(rootMaterial()), [rootGeo(0), rootGeo(1)], [7, 26], [6], 20);
    for (const t of trees)
      if (!t.always && t.scale > 0.5 && t.pos.z - shoreZ(t.pos.x) > 9 && !t.hollow)
        f.add({
          pos: t.pos.clone(),
          scale: 0.55 + 0.55 * t.scale,
          yaw: t.yaw * 2.7 + 1,
          rad: 2.6,
          cy: 0,
          a: [t.a[0], t.a[1], 0, 0],
        });
    fields.push(f);
  }
  prints = new Prints(scene);
  sky = makeSky(scene, renderer);
  night = new Night();
  sea = new Sea(scene);
  gnomes = new Gnomes(scene);
  gnomes.mush = mush;
  birds = new Birds(scene, trees);
  below = new Below(scene, rf);
  fx = new Fx(scene);
  visions = new Visions(scene, trees);
  makeFar(scene);
  makeVeil();
  credit = new Credit(scene, renderer);
  if (q0.has('stats') && !benching) showHud();
  visions.m.visible = sky.web.visible = true;
  survey();
  packs = herds(scene, fields, renderer);
  say('Waking the light');
  await tick();
  sky.paint();
  if (real) {
    post = new Post(renderer);
    const g = { U, NIGHT, post, song, size: sized };
    if (benching) put(g, PLAIN);
    else {
      await speak();
      mods = new Mods(g, { free: letGo, back: lockUp, can: () => desk && !renderer.xr.isPresenting });
    }
    post.warm(scene, camera);
  } else renderer.compile(scene, camera);
}

// a line every 5 s into logs/ on the serving computer (read it with: node perf.mjs), only on your own network, never on the public site. ?log=0 turns it off.
const perf = new Perf(),
  logging =
    q0.get('log') !== '0' && /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname),
  seen = () => {
    const i = renderer.info.render,
      h = U.uHead.value;
    return {
      ktri: Math.round(i.triangles / 1e3),
      calls: i.calls,
      detail: +Q.toFixed(2),
      x: +h.x.toFixed(1),
      z: +h.z.toFixed(1),
      acid: +acid.toFixed(2),
      trip: +trip.level.toFixed(2),
      mist: +U.uMist.value.toFixed(2),
      hz: Math.round(renderer.xr.getSession()?.frameRate || 0),
    };
  };
// a small card low in view, for the test to talk through
let meter,
  post = null, // ?real=1 : see post.js
  mods = null; // and its menu, see mods.js
function makeMeter() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const t = new THREE.CanvasTexture(c),
    m = new THREE.Mesh(
      new THREE.PlaneGeometry(0.36, 0.09),
      new THREE.MeshBasicMaterial({ map: t, transparent: true, depthTest: false }),
    );
  m.position.set(0, -0.28, -1);
  m.renderOrder = 100;
  camera.add(m);
  meter = { c: c.getContext('2d'), t, m };
}
// ?stats=1 (P hides it and brings it back) : see hud.js
let hud = null;
function showHud() {
  if (hud) return hud.show(!hud.on);
  hud = new Hud(renderer, camera, () => {
    const h = U.uHead.value;
    return {
      sharp: renderer.xr.isPresenting ? sharp0().toFixed(2) : (post?.taa ? post.scale : res).toFixed(2),
      detail: Q.toFixed(2),
      x: h.x.toFixed(0),
      z: h.z.toFixed(0),
      lite: lite.on,
    };
  });
  if (logging) version().then((v) => (hud.version = v?.name || ''));
}
// one frame, timed from outside
function timed(now) {
  const raw = now - last;
  if (!hud?.on) return frame(now);
  const a = performance.now();
  hud.clock.begin();
  frame(now);
  hud.clock.end();
  hud.frame(raw, performance.now() - a, (renderer.xr.isPresenting ? target : 1 / 60) * 1000);
}
// ?test=1 : see trial.js
let trial = null,
  repaint = true;
const away = new Set();
// the kinds of things that can be left out, to see what each costs
function kinds() {
  const water = [],
    skies = [],
    known = new Set(),
    G = {
      trees: treeFields,
      grass: grass.t.map((t) => t.m || t).filter((o) => o.isObject3D),
      ground: [ground],
      small: [],
      water,
      sky: skies,
    };
  for (const f of fields) for (const s of f.sets) if (!treeFields.includes(f)) G.small.push(s.m);
  scene.traverse((o) => {
    const r = o.renderOrder;
    if (o.isInstancedMesh || !o.geometry) return;
    if (r === 7 || r === 14 || (r >= 8 && r < 9)) skies.push(o);
    else if (r === 5.7 || r === 10) water.push(o);
  });
  G.small.push(...floor.L.map((l) => l.m).filter(Boolean), litter);
  G.trees = treeFields.flatMap((f) => f.sets.map((s) => s.m));
  return G;
}
function makeTrial() {
  makeMeter();
  const G = kinds();
  const spots = [
    [0, 0, 0],
    [15, 38, 0],
  ].map(([x, z]) => [...collide(x, z), Math.atan2(-(LAND.circle.x - x), -(LAND.circle.z - z))]);
  trial = new Trial({
    renderer,
    scene,
    camera,
    fields,
    places: spots,
    tell(a, b) {
      const g = meter.c;
      g.clearRect(0, 0, 512, 128);
      g.fillStyle = '#000c';
      g.fillRect(0, 0, 512, 128);
      g.fillStyle = '#9bd';
      g.font = '36px sans-serif';
      g.fillText(a, 18, 52);
      g.font = '28px sans-serif';
      g.fillText(b, 18, 98);
      meter.t.needsUpdate = true;
    },
    place(i) {
      if (trial.at === i) return;
      trial.at = i;
      veil.material.uniforms.uF.value = 1;
      const [x, z, y] = spots[i],
        hd = U.uHead.value,
        f = U.uFwd.value,
        now = Math.atan2(-f.x, -f.z),
        a = y - now,
        c = Math.cos(a),
        s = Math.sin(a),
        ox = rig.position.x - hd.x,
        oz = rig.position.z - hd.z;
      rig.position.x = x + ox * c + oz * s;
      rig.position.z = z - ox * s + oz * c;
      rig.rotation.y += a;
    },
    hide(k) {
      away.clear();
      for (const o of G[k] || []) away.add(o);
      repaint = k !== 'paint';
      Q = k === 'coarse' ? 0.4 : 0.75;
      renderer.xr.setFoveation(k === 'fovea' ? 0 : 1);
    },
  });
}
// under water there is no sky to draw, and far enough out no wood either: the water hides them, so they cost nothing
let dry = null;
function drowned(far) {
  if (!dry) {
    const sky_ = [fx.mist],
      land = [
        litter,
        gnomes.m,
        birds.m,
        ...floor.L.map((l) => l.m).filter(Boolean),
        ...grass.t.map((t) => t.m || t).filter((o) => o.isObject3D),
      ];
    scene.traverse((o) => {
      const r = o.renderOrder;
      if (!o.isInstancedMesh && o.geometry && (r === 7 || r === 14 || (r >= 8 && r < 9))) sky_.push(o);
    });
    for (const F of fields) for (const s of F.sets) if (F !== below.rockField) land.push(s.m);
    dry = [sky_, [...sky_, ...land]];
  }
  return dry[far ? 1 : 0];
}
// on a screen: keep the picture fluid by drawing fewer dots first and simpler shapes next; look now and then whether more is possible
let lag = 1 / 60,
  lagT = 0,
  easyT = 0,
  hold = 8;
function fluid(raw) {
  // with TAA the picture keeps its size, and only what is drawn for it each frame grows and shrinks
  const taa = post?.taa,
    [now, top, low] = taa ? [post.scale, 1, 0.55] : [res, RES, RMIN];
  if (post?.pinned || (!taa && asked) || !started || raw > 0.25 || document.hidden) return;
  lag = lerp(lag, raw, 0.06);
  lagT = lag > 1 / 46 ? lagT + raw : 0;
  easyT = lag < 1 / 57 ? easyT + raw : 0;
  let to = now;
  if (lagT > 0.8) {
    lagT = 0;
    hold = Math.min(hold * 1.6, 90);
    if (now > low + 0.01) to = Math.max(low, now * 0.86);
    else if (Q > 0.5) Q -= 0.12;
    else if (!phone && lag > 1 / 32)
      try {
        localStorage.setItem('modest', '1');
      } catch {}
    lag = 1 / 60;
  } else if (easyT > hold) {
    easyT = 0;
    if (Q < (phone ? 0.75 : 1)) Q += 0.08;
    else if (now < top - 0.01) to = Math.min(top, now * 1.1);
  }
  if (to === now) return;
  if (taa) post.scale = to;
  else {
    res = to;
    resize();
  }
}
// how finely the menu wants it drawn: left to fluid(), or a share that stays. With TAA the picture keeps its size; without it the picture itself is smaller
function sized({ taa, auto, share }) {
  const to = taa || auto || benching ? RES : RES * share;
  if (!auto) post.scale = share;
  else if (benching) post.scale = 0.65;
  else if (post.pinned) post.scale = 0.75;
  post.pinned = !auto || benching;
  post.cut = true;
  if (res === to) return;
  res = to;
  resize();
}
// comfort vignette + fade from black, drawn in view space so it never swims
let credit, veil;
function makeVeil() {
  veil = new THREE.Mesh(
    new THREE.CircleGeometry(4, 48),
    new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: { uV: { value: 0 }, uF: { value: 1 } },
      vertexShader:
        'varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*vec4(position.xy,-1.,1.); }',
      fragmentShader:
        'varying vec2 p; uniform float uV,uF; void main(){ float a=max(uF,uV*smoothstep(.42,.95,length(p))); gl_FragColor=vec4(0.,0.,.003,a); }',
    }),
  );
  veil.frustumCulled = false;
  veil.renderOrder = 99;
  scene.add(veil);
}

// ================= cause and effect =================
let T = q0.has('t') ? +q0.get('t') || 0 : Math.random() * 1500,
  ripN = 0,
  still = 0,
  dream = 0,
  dreamHold = 0,
  quiet = 1;
const orbs = [],
  later = [];
const after = (s, f) => later.push({ t: T + s, f });
function ripple(p, hue, k = 1) {
  const i = ripN++ % 6;
  U.uRip.value[i].set(p.x, p.y, p.z, T);
  const c = pal(hue);
  U.uRipC.value[i].set(c.x, c.y, c.z, k);
  if (k > 0.5) quiet = Math.min(quiet, 0.15);
}
function buzz(h, k, ms) {
  try {
    h?.src?.gamepad?.hapticActuators?.[0]?.pulse(clamp(k, 0, 1), ms);
  } catch {}
}

function hitMush(m, vel, h, quietly) {
  if (T - m.touch < 0.25) return;
  m.touch = T;
  m.glow = Math.max(m.glow || 0, 0.35 + 0.5 * vel);
  m.v += 3 + 5 * vel;
  sound.play('cap', m.a[0], m.top, 0.25 + 0.45 * vel, m.oct - (m.scale > 1 ? 1 : 0));
  if (!quietly) {
    tell(m, 0.6 + 0.4 * vel);
    ripple(m.top, m.a[0], 0.1 + 0.16 * vel);
    if (T - (m.puff || -9) > 2.5) {
      m.puff = T;
      fx.burst(m.top, (8 + 16 * vel * Math.min(1, m.scale + 0.3)) | 0, m.a[0] + 0.05, {
        v: 0.22 + m.scale * 0.25,
        size: 0.014,
        g: 0.05,
        life: 4.5,
        r: m.scale * 0.35,
      });
    }
    if (h) feel.swell(h, 0.1 + 0.12 * vel);
  }
}
// a touched cap sends word through the net: the threads carry it at walking pace, and each neighbour answers when it arrives, more faintly the further
let pulseN = 0,
  pulseT = -9;
function tell(m, k = 1) {
  if (T - pulseT < 1.2) return;
  pulseT = T;
  PULSE.value[pulseN++ % 3].set(m.pos.x, m.pos.z, T, m.a[0]);
  neighbours(m, mush).forEach(([d, q], i) =>
    after(d / 1.25 + 0.15, () => {
      q.glow = Math.max(q.glow || 0, 0.5 * k * Math.exp(-d * 0.24));
      q.v += 0.8 * Math.exp(-d * 0.3);
      if (i < 3) sound.play('cap', q.a[0], q.top, 0.07 * Math.exp(-d * 0.2), q.oct || 1);
    }),
  );
}
function hitTree(t, p, vel, h) {
  if (T - (t.touch || -9) < 1.2) return;
  t.touch = T;
  t.a[2] = T;
  t.a[3] = Math.max(0, p.y - t.pos.y) / t.scale;
  ripple(p, t.a[0], 0.12 * vel + 0.06);
  buzz(h, 0.24, 24);
  sound.play('wood', t.a[0], p, 0.3 + 0.5 * vel);
  const c = V(t.pos.x, t.pos.y + t.h * 0.7, t.pos.z);
  after(((t.h * 0.7) / 2 / t.scale) * 0.5, () => {
    sound.play('leaf', t.a[0], c, 0.5 * vel + 0.1);
    fx.burst(c, 14, t.a[0] + 0.06, { v: 0.5, up: -0.1, g: -0.06, size: 0.022, life: 7, r: t.h * 0.22 });
  });
}
function hitStone(s, h) {
  if (T - (s.touch || -9) < 1) return;
  s.touch = T;
  s.on = !s.on;
  s.a[2] = 0.4;
  sound.play('pod', s.hue, s.c, s.on ? 0.6 : 0.35);
  ripple(s.c, s.hue, s.on ? 0.25 : 0.1);
  buzz(h, 0.28, 110);
  if (s.on) after(1.2, () => fx.burst(s.c, 20, s.hue, { v: 0.3, g: 0.08, size: 0.018, life: 4.5, r: 0.3 }));
  if (stones.every((q) => q.on)) awaken();
}
function awaken() {
  // all seven pods open: the wood answers slowly, and mostly far away
  dreamHold = 75;
  ripple(V(CIRCLE.x, 1, CIRCLE.z), 0.2, 0.5);
  for (let i = 0; i < 3; i++)
    after(5 + i * 9, () =>
      fallStar(V(Math.random() * 2 - 1, 0.5 + Math.random() * 0.5, -Math.random()).normalize(), 24),
    );
  sea.jelly.forEach((j, i) =>
    after(3 + i * 1.6, () => {
      j.call = 1;
      j.a[2] = 0.6;
    }),
  );
  after(75, () =>
    stones.forEach((s, i) =>
      after(i * 1.5, () => {
        s.on = false;
      }),
    ),
  );
}
function hitJelly(j, h) {
  if (T - (j.touch || -9) < 1.5) return;
  j.touch = T;
  j.a[2] = 1;
  j.call = 1;
  sound.play('drop', j.a[0], j.pos, 0.3, 0);
  ripple(j.pos, 0.47, 0.05);
  buzz(h, 0.16, 110);
}
function hitWater(p, vel, hue = 0.47, h) {
  sound.play('drop', DEG_HUE[(Math.random() * 5) | 0], p, 0.25 + 0.35 * vel, 1);
  ripple(p, hue, 0.14 + 0.16 * vel);
  fx.burst(p, (8 + 18 * vel) | 0, hue, { v: 0.7 + vel * 0.7, up: 1.4, g: -4.5, size: 0.014, life: 0.9, r: 0.08 });
  sea.bait = V(p.x, 0, p.z);
  sea.baitT = T + 9;
  sea.sch.forEach((s) => {
    if (Math.hypot(s.x - p.x, s.z - p.z) < 5) s.w = 1;
  });
  buzz(h, 0.2, 30);
}
let starT = -99;
function fallStar(dir, min = 14) {
  if (T - starT < 3) return;
  starT = T;
  const H = U.uHead.value,
    a = Math.atan2(dir.x, dir.z) + (Math.random() - 0.5) * 0.5,
    R = min + Math.random() * 16,
    to = V(H.x + Math.sin(a) * R, 0, H.z + Math.cos(a) * R),
    wet = seaward(to.x, to.z) > 0;
  to.y = wet ? seaHeight(to.x, to.z, T) : height(to.x, to.z);
  const from = V(H.x, H.y, H.z).addScaledVector(dir, 210),
    hue = DEG_HUE[(Math.random() * 5) | 0];
  sky.shoot(from, to, hue);
  after(1.12, () => {
    ripple(to, hue, 0.35);
    fx.burst(to, 30, hue, { v: 1.2, up: 1, g: -1.6, size: 0.028, life: 2.4, r: 0.1 });
    if (wet) hitWater(to, 0.7, hue);
    else {
      sound.play('puff', hue, to, 0.6);
      let n = 0;
      for (const m of mush)
        if (n < 4 && Math.hypot(m.pos.x - to.x, m.pos.z - to.z) < 3) {
          n++;
          m.glow = 0.5;
        }
    }
  });
}

// ---- what is this ray looking at? ----
const _a = V(),
  _b = V();
function sphere(o, d, c, r, max) {
  _a.subVectors(c, o);
  const b = _a.dot(d);
  if (b < 0 || b > max) return 0;
  return _a.lengthSq() - b * b < r * r ? b : 0;
}
function pick(o, d) {
  let best = { kind: null, t: 70 };
  const take = (t, kind, obj) => {
    if (t && t < best.t) best = { t, kind, obj };
  };
  for (const m of mush)
    if (m.dist < 40) take(sphere(o, d, m.top, m.scale * 0.46 + 0.05 + m.dist * 0.006, best.t), 'mush', m);
  for (const m of magic.list)
    if (!m.h && m.g > 0.6 && o.distanceTo(m.top) < 4)
      take(sphere(o, d, m.top, 0.16, best.t) && 0.01 + _a.length() * 0.5, 'magic', m);
  for (const s of stones) take(sphere(o, d, s.c, 0.7, best.t), 'stone', s);
  for (const j of sea.jelly) take(sphere(o, d, j.pos, j.sc * 1.15 + 0.25, best.t), 'jelly', j);
  for (const g of gnomes.list)
    if (g.on) take(sphere(o, d, _b.copy(g.pos).setY(g.pos.y + 0.3), 0.4, best.t), 'gnome', g);
  for (const b of birds.list)
    if (b.pos.y > 0) take(sphere(o, d, b.pos, 0.7 + b.pos.distanceTo(o) * 0.012, best.t), 'bird', b);
  const l = Math.hypot(d.x, d.z);
  if (l > 0.05)
    for (const t of trees) {
      if (t.always || t.dist > 34) continue;
      const dx = t.pos.x - o.x,
        dz = t.pos.z - o.z,
        b = (dx * d.x + dz * d.z) / l;
      if (b < 0) continue;
      const q = dx * dx + dz * dz - b * b;
      if (q < t.tr * t.tr * 1.2) {
        const s = b / l,
          y = o.y + d.y * s;
        if (y > t.pos.y && y < t.pos.y + t.h * 0.62) take(s, 'tree', t);
      }
    }
  if (d.y < 0.05) {
    let s = 0.3;
    for (let i = 0; i < 70; i++) {
      const x = o.x + d.x * s,
        y = o.y + d.y * s,
        z = o.z + d.z * s,
        sw = seaward(x, z) > 0,
        g = sw ? Math.max(U.uTide.value, onColumns(x, z) ? ground0(x, z) : -9) : ground0(x, z);
      if (y < g) {
        take(s, sw ? 'water' : 'ground');
        break;
      }
      s += Math.max(0.08, (y - g) * 0.6);
      if (s > best.t) break;
    }
  }
  if (!best.kind && d.y > 0.06) best = { t: 99, kind: 'sky' };
  best.p = V().copy(o).addScaledVector(d, best.t);
  return best;
}
function act(h, o, d) {
  const q = pick(o, d),
    p = q.p;
  h.lit = 1;
  switch (q.kind) {
    case 'mush':
      hitMush(q.obj, 0.8, h);
      break;
    case 'tree':
      hitTree(q.obj, p, 0.8, h);
      break;
    case 'stone':
      hitStone(q.obj, h);
      break;
    case 'jelly':
      hitJelly(q.obj, h);
      break;
    case 'water':
      hitWater(p, 0.5, 0.47, h);
      break;
    case 'sky':
      fallStar(d);
      break;
    case 'gnome':
      q.obj.hit = true;
      break;
    case 'bird':
      birds.startle(q.obj);
      sound.play('wing', 0.5, q.obj.pos, 0.9);
      break;
    case 'magic':
      pluck(q.obj, h);
      q.obj.auto = !!h.mouse;
      break;
    case 'ground': {
      const hue = hueAt(p.x, p.z) + 0.06;
      ripple(p, hue, 0.2);
      sound.play('step', hue, p, 0.5);
      fx.burst(p, 8, hue, { v: 0.3, up: 1, g: -0.1, size: 0.014, life: 3 });
    }
  }
}

// ================= hands, wands and mouse =================
const mk = (i) => ({
  i,
  pos: V(0, -999, 0),
  prev: V(0, -999, 0),
  vel: V(),
  o: V(),
  d: V(0, 0, -1),
  on: false,
  down: false,
  t0: 0,
  orb: null,
  grab: 0,
  hue: i ? 0.2 : 0.5,
  lit: 0,
  src: null,
  wet: false,
});
const H = [mk(0), mk(1)];
const _q = new THREE.Quaternion(),
  J = [
    ['wrist', 'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'],
    ...['index', 'middle', 'ring', 'pinky'].map((f) => [
      'wrist',
      ...['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map(
        (j) => `${f}-finger-${j}`,
      ),
    ]),
  ];
H.forEach((h, i) => {
  h.c = renderer.xr.getController(i);
  h.g = renderer.xr.getControllerGrip(i);
  h.h = renderer.xr.getHand(i);
  rig.add(h.c, h.g, h.h);
  h.c.addEventListener('connected', (e) => {
    h.src = e.data;
    h.on = e.data.targetRayMode === 'tracked-pointer';
    h.left = e.data.handedness === 'left';
    h.hue = h.left ? 0.5 : 0.19;
  });
  h.c.addEventListener('disconnected', () => {
    h.on = false;
    h.src = null;
    h.orb = null;
    h.down = false;
    h.pos.set(0, -999, 0);
  });
  h.c.addEventListener('selectstart', () => press(h));
  h.c.addEventListener('selectend', () => release(h));
  h.c.addEventListener('squeezestart', () => {
    h.sq = true;
    const m = magic.near(h.pos, 0.22);
    if (m) pluck(m, h);
  });
  h.c.addEventListener('squeezeend', () => {
    h.sq = false;
    if (h.eat && !h.down) magic.drop(h.eat, 0.7);
  });
});
// the mushroom that lets you see: pick it, bring it to your mouth. B or Y, Escape, or both hands over your eyes: straight back.
function pluck(m, h) {
  magic.take(m, h);
  sound.play('pick', m.a[0], m.top, 0.5);
  buzz(h, 0.3, 40);
}
function eaten(m) {
  const f = U.uFwd.value;
  if (!song?.eat(U.uHead.value)) trip.bite(U.uHead.value);
  sound.play('eat', m.a[0], V().copy(U.uHead.value).addScaledVector(f, 0.1), 0.5);
  H.forEach((h) => buzz(h, 0.18, 160));
  after(2.5, () => {
    ripple(V(U.uHead.value.x, height(U.uHead.value.x, U.uHead.value.z), U.uHead.value.z), m.a[0], 0.16);
  });
}
function soberUp() {
  if (trip.level > 0.004 || trip.on) {
    trip.leave();
    H.forEach((h) => buzz(h, 0.35, 60));
  }
}
const wires = [];
let eyesT = 0,
  visit = 0;
const pad = {};
function journey(dt) {
  const hd = U.uHead.value,
    xr = renderer.xr.isPresenting,
    k = trip.update(dt * (started ? 1 : 0));
  visions.update(k);
  if (song?.on && song.struck()) {
    const { from, each, near, size, life, rise } = SONG.spores,
      f = U.uFwd.value,
      c = mush.filter(
        (m) => m.dist < near && m.scale > 0.08 && (m.pos.x - hd.x) * f.x + (m.pos.z - hd.z) * f.z > m.dist * 0.5,
      );
    for (let i = 0; i < from && c.length; i++) {
      const m = c.splice((Math.random() * c.length) | 0, 1)[0];
      fx.burst(m.top, Math.round(each * U.uKick.value), m.a[0] + 0.05, {
        v: 0.2 + m.scale * 0.2,
        up: 1,
        g: rise,
        size,
        life,
        r: m.scale * 0.35,
      });
    }
  }
  $('back').style.display = !xr && phone && started && (k > 0.02 || trip.on) && !trip.leaving ? 'block' : 'none';
  sky.web.visible = k > 0.2;
  U.uReach.value = lerp(8, 17, clamp((Q - 0.4) / 0.6, 0, 1));
  U.uAud.value.x = k > 0.01 ? (sound.loud || 0) * k : 0;
  magic.update(
    dt,
    T,
    hd,
    _b
      .copy(hd)
      .addScaledVector(U.uFwd.value, 0.06)
      .setY(hd.y + U.uFwd.value.y * 0.06 - 0.08),
    eaten,
  );
  // buttons: B or Y leaves; A deeper, X lighter
  if (xr) {
    for (const h of H) {
      const b = h.src?.gamepad?.buttons;
      if (!b || h.src.hand) continue;
      const id = h.left ? 'l' : 'r';
      for (const n of [4, 5]) {
        const dn = !!b[n]?.pressed;
        if (dn && !pad[id + n]) {
          if (n === 5) soberUp();
          else if (trip.on) {
            trip.adjust(h.left ? -0.15 : 0.15);
            buzz(h, 0.2, 30);
          }
        }
        pad[id + n] = dn;
      }
    }
    const both = H[0].on && H[1].on && H.every((h) => h.pos.y > -100 && !h.eat && h.pos.distanceTo(hd) < 0.24);
    eyesT = both ? eyesT + dt : 0;
    if (eyesT > 0.8) {
      eyesT = -99;
      soberUp();
    }
  }
  for (let i = wires.length - 1; i >= 0; i--) {
    const w = wires[i],
      a = T - w.at,
      v = sstep(0, 13, a) * (1 - sstep(24, 36, a));
    w.t.b[0] = lerp(w.b0, 3.9, v);
    if (a > 36 || !k) {
      w.t.b[0] = w.b0;
      wires.splice(i, 1);
    }
  }
  if (k > 0.12) {
    for (const j of sea.jelly)
      j.a[2] = Math.max(
        j.a[2],
        0.15 *
          k *
          Math.pow(
            0.5 +
              0.5 *
                Math.cos(
                  6.28318 * (trip.beat - Math.hypot(j.pos.x - U.uTripO.value.x, j.pos.z - U.uTripO.value.z) * 0.02),
                ),
            3,
          ),
      );
    // one tree after another answers: a pulse climbs the trunk you are near, then the next one's
    if (T > visit) {
      visit = T + lerp(13, 7, k);
      const l = trees.filter((t) => !t.always && t.dist < 16 && t.dist > 2 && T - (t.touch || -99) > 10);
      let t = l[(Math.random() * l.length) | 0];
      for (let i = 0; t && i < 4; i++) {
        const u = t;
        after(i * 2.4, () => {
          if (!trip.on) return;
          u.touch = T;
          u.a[2] = T;
          u.a[3] = 0;
        });
        t = trees
          .filter((o) => o !== u && !o.always && T - (o.touch || -99) > 10)
          .sort((a, b) => a.pos.distanceToSquared(u.pos) - b.pos.distanceToSquared(u.pos))[i ? 0 : 1];
      }
    }
    // and now and then a surprise, always somewhere you were not quite looking
    if (trip.age > trip.next && k > 0.3 && trip.on) {
      trip.next = trip.age + 24 + Math.random() * 26;
      if (Math.random() < 0.68) {
        const f = U.uFwd.value,
          l = trees
            .filter((t) => !t.always && t.dist > 3 && t.dist < 15 && t.scale > 0.7 && !wires.some((w) => w.t === t))
            .map((t) => {
              const dx = t.pos.x - hd.x,
                dz = t.pos.z - hd.z,
                c = (dx * f.x + dz * f.z) / Math.hypot(dx, dz);
              return [Math.abs(c - 0.72) + t.dist * 0.02, t];
            })
            .sort((a, b) => a[0] - b[0]);
        const t = l[0]?.[1];
        if (t && wires.length < 2) {
          wires.push({ t, b0: t.b[0], at: T });
          sound.play('pod', t.a[0], V(t.pos.x, t.pos.y + 1, t.pos.z), 0.35);
        }
      } else {
        const c = mush.filter((m) => m.dist > 3 && m.dist < 12 && m.scale > 0.15),
          m0 = c[(Math.random() * c.length) | 0];
        if (m0)
          for (const m of mush) {
            const d = m.pos.distanceTo(m0.pos);
            if (d < 9)
              after(d * 0.55, () => {
                if (trip.on) m.glow = Math.max(m.glow || 0, 0.55);
              });
          }
      }
    }
  }
}
function press(h) {
  h.down = true;
  h.t0 = T;
  {
    const m = !h.mouse && magic.near(h.pos, 0.22);
    if (m) {
      pluck(m, h);
      return;
    }
  }
  h.hit = pick(h.o, h.d);
  if (h.hit.kind === 'magic' && !h.mouse) {
    pluck(h.hit.obj, h);
    return;
  }
}
function release(h) {
  if (!h.down) return;
  h.down = false;
  if (h.eat) {
    if (!h.eat.auto) magic.drop(h.eat, 0.7);
    return;
  }
  if (h.tele) {
    const p = h.tele;
    h.tele = null;
    dash = {
      p,
      t: 0,
      from: V(rig.position.x, 0, rig.position.z),
      off: V(U.uHead.value.x - rig.position.x, 0, U.uHead.value.z - rig.position.z),
    };
    return;
  }
  if (h.orb) {
    const o = h.orb;
    h.orb = null;
    o.held = false;
    o.v.copy(
      h.mouse
        ? _a
            .copy(h.d)
            .multiplyScalar(6.5)
            .setY(h.d.y * 6.5 + 1.6)
        : _a.copy(h.vel).multiplyScalar(1.7),
    );
    if (!h.mouse && o.v.length() < 0.5) o.v.set(0, 0.25, 0);
    sound.play('leaf', o.hue, o.p, 0.3);
    buzz(h, 0.4, 40);
  } else act(h, h.o, h.d);
}
let dash = null,
  stick = { x: 0, y: 0 },
  snap = false,
  vigT = 0,
  keys = {},
  yaw = 0,
  pitch = 0.02,
  drag = null,
  desk = false;

// at a computer: click once and the mouse is your head; without that (or where a browser forbids it) drag to look.
// on a phone: left thumb walks, right thumb looks, a tap touches, a still finger gathers light
const cv = $('view'),
  locked = () => document.pointerLockElement === cv,
  lockUp = () => {
    try {
      cv.requestPointerLock?.()?.catch?.(() => {});
    } catch {}
  };
const aimAt = (x, y) => {
    _b.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2, 0.5).unproject(camera);
    const h = H[0];
    h.o.setFromMatrixPosition(camera.matrixWorld);
    h.d.copy(_b).sub(h.o).normalize();
  },
  mouseRay = (e) => (locked() ? aimAt(innerWidth / 2, innerHeight / 2) : aimAt(e.clientX, e.clientY));
const turnBy = (dx, dy, k) => {
  yaw += dx * k;
  pitch = clamp(pitch + dy * k, -1.5, 1.5);
};
const thumb = { id: null, x: 0, y: 0, dx: 0, dy: 0, at: 0, far: 0 },
  ring = $('ring'),
  nub = $('nub'),
  showThumb = (on) => {
    ring.style.display = on ? 'block' : 'none';
    if (on) {
      ring.style.left = thumb.x + 'px';
      ring.style.top = thumb.y + 'px';
      nub.style.transform = `translate(${thumb.dx * 46}px,${thumb.dy * 46}px)`;
    }
  };
// the menu opens: the mouse is a mouse again, and whatever you were doing ends without a touch
function letGo() {
  document.exitPointerLock?.();
  for (const h of H) {
    if (h.orb || h.eat) release(h);
    h.down = false;
  }
  drag = null;
  keys = {};
}
cv.addEventListener('pointerdown', (e) => {
  if (!desk || mods?.open) return;
  const finger = e.pointerType === 'touch';
  if (!finger && e.button) return;
  if (finger && thumb.id === null && e.clientX < innerWidth * 0.42) {
    Object.assign(thumb, { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, at: performance.now(), far: 0 });
    try {
      cv.setPointerCapture(e.pointerId);
    } catch {}
    showThumb(true);
    return;
  }
  if (drag) return;
  if (!finger && !locked() && !noLock) {
    lockUp();
    if (lockLost) return;
  }
  try {
    cv.setPointerCapture(e.pointerId);
  } catch {}
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, m: 0, finger };
  H[0].mouse = true;
  mouseRay(e);
  press(H[0]);
});
cv.addEventListener('pointermove', (e) => {
  if (!desk || mods?.open) return;
  if (e.pointerId === thumb.id) {
    const dx = (e.clientX - thumb.x) / 46,
      dy = (e.clientY - thumb.y) / 46,
      l = Math.hypot(dx, dy);
    thumb.far = Math.max(thumb.far, l * 46);
    thumb.push = l;
    const k = l > 1 ? 1 / l : 1;
    thumb.dx = dx * k;
    thumb.dy = dy * k;
    showThumb(true);
    return;
  }
  if (locked()) {
    if (Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) turnBy(-e.movementX, -e.movementY, 0.0021);
    aimAt(innerWidth / 2, innerHeight / 2);
    return;
  }
  if (e.pointerType !== 'touch' || (drag && e.pointerId === drag.id)) mouseRay(e);
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y;
  drag.x = e.clientX;
  drag.y = e.clientY;
  drag.m += Math.abs(dx) + Math.abs(dy);
  if (drag.m > (drag.finger ? 12 : 6) && !H[0].orb) H[0].down = false;
  if (!H[0].orb) turnBy(dx, dy, drag.finger ? -0.0052 : 0.0035); // a thumb steers like a stick: you look where it goes. A dragged mouse pulls the picture along
});
const up = (e) => {
  if (e.pointerId === thumb.id) {
    const tap = e.type === 'pointerup' && performance.now() - thumb.at < 260 && thumb.far < 10;
    thumb.id = null;
    thumb.dx = thumb.dy = thumb.push = 0;
    showThumb(false);
    if (tap && desk && !drag) {
      H[0].mouse = true;
      aimAt(e.clientX, e.clientY);
      press(H[0]);
      release(H[0]);
    }
    return;
  }
  if (drag && e.pointerId !== drag.id) return;
  if (desk && drag) release(H[0]);
  drag = null;
};
cv.addEventListener('pointerup', up);
cv.addEventListener('pointercancel', up);
cv.addEventListener('contextmenu', (e) => e.preventDefault());
let lockLost = false,
  noLock = phone;
document.addEventListener('pointerlockchange', () => {
  $('dot').style.display = locked() ? 'block' : 'none';
  if (locked()) {
    lockLost = false;
    refused = 0;
    if (drag && !H[0].orb) {
      drag = null;
      H[0].down = false;
    }
  } else if (desk) {
    lockLost = true;
    keys = {};
  }
});
let refused = 0;
document.addEventListener('pointerlockerror', () => {
  if (++refused > 3) noLock = true;
}); // one refusal means little: browsers also refuse for a second after Esc
// not addEventListener: key-command extensions (Vimkey, for one) replace it and swallow every letter. And once you walk, plain letters are ours alone, so that none of them closes or reloads the page
const root = document.documentElement,
  ours = (e) => {
    if (desk && !e.metaKey && !e.ctrlKey && !e.altKey) e.stopPropagation();
  };
root.onkeydown = (e) => {
  ours(e);
  if (mods?.key(e)) return;
  keys[e.code] = true;
  if (desk && /Arrow|Space/.test(e.code)) e.preventDefault();
  if (e.code === 'Escape' || e.code === 'KeyQ') soberUp();
  if (e.code === 'KeyM' && desk && !e.repeat) sound.toggle();
  if (e.code === 'KeyP' && hud && desk && !e.repeat) showHud(); // only with ?stats=1
  if (e.code === 'Period') trip.adjust(0.15);
  if (e.code === 'Comma') trip.adjust(-0.15);
};
root.onkeyup = (e) => {
  ours(e);
  keys[e.code] = false;
};
addEventListener('blur', () => (keys = {}));

function updateHands(dt) {
  const xr = renderer.xr.isPresenting;
  H.forEach((h, i) => {
    h.lit *= Math.exp(-dt * 4);
    const track = xr && h.on;
    let attract = 0;
    if (track) {
      h.o.setFromMatrixPosition(h.c.matrixWorld);
      h.d.set(0, 0, -1).applyQuaternion(h.c.getWorldQuaternion(_q)).normalize();
      const jt = h.src?.hand && h.h.joints;
      h.prev.copy(h.pos);
      if (jt && jt['index-finger-tip']?.visible) {
        const P = (n) => (_p[n] ||= V());
        for (const f of J) f.forEach((n) => P(n).setFromMatrixPosition(jt[n].matrixWorld));
        h.pos.copy(P('index-finger-tip'));
        for (const f of J)
          for (let k = 1; k < f.length; k++) {
            if (f[0] === 'wrist' && k === 1 && f !== J[0] && f !== J[1] && f !== J[4] && f !== J[2] && f !== J[3])
              continue;
            fx.boneAB(
              P(f[k - 1]),
              P(f[k]),
              k === 1 ? 0.0105 : 0.0098 - k * 0.0011,
              h.hue + k * 0.02,
              h.lit + (h.down ? 0.5 : 0),
            );
          }
        fx.halo(h.pos.x, h.pos.y, h.pos.z, 0.07, h.hue, 0.25 + h.lit); // open palm turned to the sky calls fireflies
        const w = P('wrist'),
          a = _a.subVectors(P('index-finger-metacarpal'), w),
          b = _b.subVectors(P('pinky-finger-metacarpal'), w),
          n = a.cross(b).normalize();
        const palm = h.left ? -n.y : n.y;
        h.palm = V().copy(P('middle-finger-metacarpal')).lerp(P('middle-finger-phalanx-proximal'), 0.7);
        attract = palm > 0.55 && h.vel.length() < 0.45 && !h.down ? 1 : 0;
        h.center = h.palm;
      } else {
        h.pos.setFromMatrixPosition(h.g.matrixWorld);
        if (h.pos.lengthSq() < 1e-6) h.pos.copy(h.o);
        h.pos.addScaledVector(h.d, 0.1);
        h.center = h.pos;
        attract = h.sq ? 1 : 0;
        fx.orb(h.pos, 0.013 + 0.008 * h.lit, h.hue, 0.8);
      }
      if (h.prev.y < -100) h.prev.copy(h.pos);
      h.vel.lerp(_a.subVectors(h.pos, h.prev).divideScalar(Math.max(dt, 0.004)), 0.35);
    } else if (desk && i === 0) {
      h.pos.copy(h.o).addScaledVector(h.d, 0.75);
      h.center = h.pos;
      h.vel.set(0, 0, 0);
      attract = keys.KeyF ? 1 : 0;
    } else h.pos.set(0, -999, 0);
    h.grab = lerp(h.grab, attract, 1 - Math.exp(-dt * 1.6));
    const c = h.center && h.pos.y > -100 ? h.center : h.pos,
      showP = track || (desk && i === 0 && (h.grab > 0.02 || h.down));
    U.uHandP.value[i].set(showP ? c.x : 0, showP ? c.y : -999, showP ? c.z : 0, h.grab);
    const pt = sky.starU.uPoint.value[i],
      active = track || (desk && i === 0);
    pt.set(h.d.x, h.d.y, h.d.z, lerp(pt.w, active && h.d.y > 0.1 ? 1 : 0, 1 - Math.exp(-dt * 5)));
    if (!active) return;
    // touch, directly, with skin
    if (track && h.vel.length() < 9) {
      const sp = clamp(h.vel.length() / 2.2, 0.12, 1),
        p = h.pos;
      for (const m of mush)
        if (m.dist < 3) {
          const d = Math.hypot(p.x - m.top.x, (p.y - m.top.y) * 1.5, p.z - m.top.z) < m.scale * 0.46 + 0.025;
          if (d && !m['in' + i]) hitMush(m, sp, h);
          m['in' + i] = d;
        }
      for (const t of trees)
        if (t.dist < t.h) {
          const d = Math.hypot(p.x - t.pos.x, p.z - t.pos.z) < t.tr * 1.02 + 0.05 && p.y < t.pos.y + t.h * 0.5;
          if (d && !t['in' + i]) hitTree(t, p, sp, h);
          t['in' + i] = d;
        }
      for (const s of stones) {
        const d = p.distanceTo(s.c) < 0.42;
        if (d && !s['in' + i]) hitStone(s, h);
        s['in' + i] = d;
      }
      for (const j of sea.jelly) if (j.pos.distanceTo(p) < j.sc + 0.06) hitJelly(j, h);
      const wet = seaward(p.x, p.z) > -4 && p.y < seaHeight(p.x, p.z, T) && p.y > height(p.x, p.z) - 0.1;
      if (wet !== h.wet) {
        h.wet = wet;
        hitWater(p, sp, 0.5, h);
      }
      let on = null;
      for (const t of trees) if (t.dist < t.h && t['in' + i]) on = 'bark';
      if (!h.down) feel.update(h, dt, T, on, buzz);
      const gy = p.y - height(p.x, p.z);
      if (gy < 0.45 && h.vel.length() > 0.15) {
        const l = h.vel.length();
        trail.press(p.x, p.z, 0.2, h.vel.x / l, h.vel.z / l, 0.7, T);
      }
    }
    // hold to gather light
    else if (h.down && !h.eat && T - h.t0 > 0.28) {
      if (track && h.src?.hand && h.left) {
        const q = pick(h.o, h.d);
        h.tele = q.kind === 'ground' || (q.kind === 'water' && seaward(q.p.x, q.p.z) < 22) ? q.p : null;
        if (h.tele) {
          fx.halo(q.p.x, q.p.y + 0.1, q.p.z, 0.55, 0.5, 0.5);
          fx.orb(_a.copy(q.p).setY(q.p.y + 0.25 + 0.05 * Math.sin(T * 4)), 0.035, 0.5);
        }
      } else if (!h.orb && orbs.length < 6) {
        h.orb = {
          p: V().copy(h.pos),
          v: V(),
          r: 0.01,
          hue: DEG_HUE[(Math.random() * 5) | 0],
          held: true,
          t: T,
          k: 1,
          b: 0,
        };
        orbs.push(h.orb);
        sound.play('breath', h.orb.hue, h.pos, 0.6);
      }
      if (h.orb) {
        h.orb.r = Math.min(0.075, h.orb.r + dt * 0.05);
        h.orb.p.lerp(_a.copy(h.pos).addScaledVector(h.d, 0.05), 1 - Math.exp(-dt * 22));
        if (Math.random() < 0.25) buzz(h, 0.1 + h.orb.r * 3, 15);
      }
    }
    if (track) {
      const e = h.d.y > 0.1 ? 1.6 : 0.7;
      for (let k = 1; k < 7; k++) {
        const q = _a.copy(h.o).addScaledVector(h.d, 0.16 + k * k * 0.035 * e);
        fx.halo(q.x, q.y, q.z, 0.02, h.hue, 0.16 * (1 - k / 7) + h.lit * 0.5);
      }
    }
  });
  if (H[0].on && H[1].on && xr) {
    const d = H[0].pos.distanceTo(H[1].pos),
      cl = _a.subVectors(H[0].vel, H[1].vel).length();
    if (d < 0.13 && cl > 1.3 && T - (H.clap || -9) > 0.7) {
      H.clap = T;
      const p = V().copy(H[0].pos).lerp(H[1].pos, 0.5);
      ripple(p, 0.4, 0.45);
      sound.play('wood', 0.5, p, 0.6);
      fx.burst(p, 24, 0.3, { v: 1.2, size: 0.016, spread: 0.5, life: 2 });
      gnomes.list.forEach((g) => (g.hit = g.on));
      H.forEach((h) => buzz(h, 1, 80));
    }
  }
}
const _p = {};

function updateOrbs(dt) {
  for (let i = orbs.length - 1; i >= 0; i--) {
    const o = orbs[i],
      age = T - o.t;
    if (!o.held) {
      const sea_ = seaward(o.p.x, o.p.z) > 0,
        lvl = sea_ ? seaHeight(o.p.x, o.p.z, T) : -9,
        under = o.p.y < lvl;
      if (under && !o.wet) {
        o.wet = true;
        hitWater(o.p, 0.9, o.hue);
        sound.play('splash', o.hue, o.p, 0.12);
      }
      if (under) {
        o.v.multiplyScalar(Math.exp(-dt * 2.6));
        o.v.y += dt * 0.25;
        o.p.x += Math.sin(T + i) * dt * 0.1;
        sea.bait = V(o.p.x, 0, o.p.z);
        sea.baitT = T + 1;
      } else o.v.y -= 3.6 * dt;
      o.p.addScaledVector(o.v, dt);
      const g = height(o.p.x, o.p.z) + o.r;
      if (o.p.y < g) {
        o.p.y = g;
        const im = -o.v.y;
        if (im > 0.35 && !under) {
          o.v.y = im * 0.74;
          o.v.x *= 0.86;
          o.v.z *= 0.86;
          ripple(o.p, o.hue, clamp(im * 0.08, 0.04, 0.25));
          sound.play('cap', o.hue, o.p, clamp(im * 0.12, 0.05, 0.4), 0);
          fx.burst(o.p, 5, o.hue, { v: 0.4 + im * 0.15, up: 1.2, g: -1.5, size: 0.012, life: 1.2 });
        } else {
          o.v.y = 0;
          o.v.multiplyScalar(Math.exp(-dt * 2));
        }
      }
      for (const t of solids) {
        const dx = o.p.x - t.pos.x,
          dz = o.p.z - t.pos.z,
          d = Math.hypot(dx, dz),
          R = t.tr * 0.92 + o.r;
        if (d < R && o.p.y < t.pos.y + (t.h || 1.1) * 0.7) {
          const nx = dx / d,
            nz = dz / d,
            vn = o.v.x * nx + o.v.z * nz;
          o.p.x = t.pos.x + nx * R;
          o.p.z = t.pos.z + nz * R;
          if (vn < 0) {
            o.v.x -= 1.75 * vn * nx;
            o.v.z -= 1.75 * vn * nz;
            if (vn < -0.6) {
              if (t.kind === 'tree') hitTree(t, o.p, 0.7);
              else if (t.kind === 'stone') hitStone(t);
              else ripple(o.p, o.hue, 0.12);
            }
          }
        }
      }
      for (const m of mush)
        if (m.dist < 30 && o.p.distanceTo(m.top) < m.scale * 0.45 + o.r) {
          if (o.v.y < 0) o.v.y = Math.abs(o.v.y) * 0.9 + 1.6 * Math.min(1.4, m.scale + 0.5);
          hitMush(m, 0.8);
        }
      for (const j of sea.jelly) if (o.p.distanceTo(j.pos) < j.sc + 0.15) hitJelly(j);
      for (const g of gnomes.list) if (g.on && o.p.distanceTo(g.pos) < 0.8) g.hit = true;
    }
    o.k = o.held ? 1 : clamp((22 - age) / 4, 0, 1);
    if (o.k <= 0) {
      orbs.splice(i, 1);
      fx.burst(o.p, 10, o.hue, { v: 0.25, g: 0.1, size: 0.014, life: 3 });
      continue;
    }
    fx.orb(o.p, o.r * (0.9 + 0.1 * Math.sin(T * 5 + i)), o.hue, o.k);
  }
}

// ================= walking =================
let strokeT = 0,
  lastStep = V(),
  bodyAt = V(),
  landed = false,
  foot = 0,
  fr = 0;
const vel = V(),
  pv = V();
function locomote(dt) {
  const xr = renderer.xr.isPresenting;
  stick.x = stick.y = 0;
  let turn = 0,
    lift = 0;
  if (xr) {
    for (const h of H) {
      const a = h.src?.gamepad?.axes;
      if (!a || a.length < 4) continue;
      if (h.left) {
        stick.x = a[2];
        stick.y = a[3];
      } else {
        turn = a[2];
        lift = Math.abs(a[3]) > 0.5 && Math.abs(a[2]) < 0.4 ? -a[3] : 0;
      }
    }
  } else {
    stick.x = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    stick.y = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    if (thumb.id !== null) {
      stick.x = thumb.dx;
      stick.y = thumb.dy;
    }
    camera.position.set(0, 1.62, 0);
    lift = (keys.BracketRight ? 1 : 0) - (keys.BracketLeft ? 1 : 0);
  }
  // in deep water the right stick no longer dims the light: it takes you up and down
  const sw_ = swim.afloat;
  let rise = 0;
  if (sw_) {
    rise = xr ? lift : (keys.Space ? 1 : 0) - (keys.KeyC || keys.ControlLeft ? 1 : 0);
    if (xr) lift = 0;
  }
  if (lift) {
    light = clamp(light * Math.exp(lift * dt * 0.6), 0.5, 2.5);
    U.uLight.value = light;
  } else if (light !== lightSaved) {
    lightSaved = light;
    try {
      localStorage.setItem('light', light.toFixed(2));
    } catch {}
  }
  const hd = U.uHead.value,
    f = U.uFwd.value,
    m = Math.hypot(stick.x, stick.y);
  let moving = 0;
  swim.want.set(0, 0, 0);
  if (sw_) {
    const l = Math.hypot(f.x, f.z) || 1,
      q = m > 0.15 ? ((1.35 * Math.min(1, m)) / m) * (keys.ShiftLeft ? 1.5 : 1) : 0,
      dive = swim.deep < -0.25 || f.y < -0.42 ? f.y : 0,
      flat = dive ? l : 1;
    swim.want.set(
      ((-f.x / l) * flat * stick.y - (f.z / l) * stick.x) * q,
      -dive * stick.y * q + rise * 0.9,
      ((-f.z / l) * flat * stick.y + (f.x / l) * stick.x) * q,
    );
    swim.arms(H, dt, f);
  }
  if (sw_ || swim.v.lengthSq() > 0.0004) {
    const [nx, nz] = slide(hd.x, hd.z, hd.x + swim.v.x * dt, hd.z + swim.v.z * dt);
    rig.position.x += nx - hd.x;
    rig.position.z += nz - hd.z;
    moving = clamp(Math.hypot(swim.v.x, swim.v.z) * 0.6, 0, 0.7);
    if ((sw_ && m > 0.15) || swim.pull > 0.35) {
      strokeT -= dt * (1 + (swim.pull > 0.35 ? 2 : 0));
      if (strokeT < 0) {
        strokeT = 1.25;
        sound.play(
          'stroke',
          0.5,
          _a
            .copy(hd)
            .addScaledVector(f, 0.5)
            .setY(hd.y - 0.3)
            .clone(),
          swim.under ? 0.5 : 0.32,
        );
        if (!swim.under) ripple(V(hd.x, swim.top, hd.z), 0.47, 0.05);
      }
    }
  }
  if (m > 0.15 && !sw_) {
    const l = Math.hypot(f.x, f.z) || 1,
      fx_ = f.x / l,
      fz = f.z / l,
      s =
        ((2.1 *
          Math.min(1, m) *
          (keys.ShiftLeft || thumb.push > 1.7 ? 1.9 : 1) *
          (1 - 0.45 * sstep(1, 12, seaward(hd.x, hd.z)))) /
          m) *
        dt;
    let nx = hd.x + (-fx_ * stick.y - fz * stick.x) * s,
      nz = hd.z + (-fz * stick.y + fx_ * stick.x) * s;
    [nx, nz] = slide(hd.x, hd.z, nx, nz);
    rig.position.x += nx - hd.x;
    rig.position.z += nz - hd.z;
    moving = 1;
  }
  if (Math.abs(turn) > 0.65) {
    if (!snap) {
      snap = true;
      const a = (-Math.sign(turn) * Math.PI) / 6,
        c = Math.cos(a),
        s = Math.sin(a),
        ox = rig.position.x - hd.x,
        oz = rig.position.z - hd.z;
      rig.position.x = hd.x + ox * c + oz * s;
      rig.position.z = hd.z - ox * s + oz * c;
      rig.rotation.y += a;
      vigT = 0.5;
    }
  } else if (Math.abs(turn) < 0.35) snap = false;
  if (dash) {
    dash.t += dt / 0.38;
    const k = sstep(0, 1, dash.t);
    let [x, z] = collide(dash.p.x, dash.p.z);
    rig.position.x = lerp(dash.from.x, x - dash.off.x, k);
    rig.position.z = lerp(dash.from.z, z - dash.off.z, k);
    vigT = 1;
    if (dash.t >= 1) dash = null;
  }
  vigT = Math.max(0, vigT - dt * 3);
  veil.material.uniforms.uV.value = lerp(
    veil.material.uniforms.uV.value,
    xr ? Math.max(moving * 0.85, vigT) : 0,
    1 - Math.exp(-dt * 9),
  );
  const gy = swim.step(dt, T, hd, hd.y - rig.position.y);
  rig.position.y = lerp(rig.position.y, gy, 1 - Math.exp(-dt * 10));
  // plants give way around the body, all along the way
  if (!dash && Math.hypot(hd.x - bodyAt.x, hd.z - bodyAt.z) > 0.1) {
    const mx = hd.x - bodyAt.x,
      mz = hd.z - bodyAt.z,
      l = Math.hypot(mx, mz),
      go = l < 1 ? 1 : 0;
    trail.press(hd.x, hd.z, 0.36, (mx / l) * go, (mz / l) * go, 1, T);
    bodyAt.copy(hd);
  }
  const stride = Math.hypot(hd.x - lastStep.x, hd.z - lastStep.z);
  if (swim.afloat) {
    lastStep.copy(hd);
    landed = true;
  } else if (dash) landed = true;
  else if (stride > 0.62) {
    const l = Math.hypot(f.x, f.z) || 1,
      hop = landed || stride > 1.5;
    landed = false;
    let dx = f.x / l,
      dz = f.z / l;
    if (!hop) {
      dx = (hd.x - lastStep.x) / stride;
      dz = (hd.z - lastStep.z) / stride;
      if (dx * f.x + dz * f.z < -0.2 * l) {
        dx = -dx;
        dz = -dz;
      }
      if (Math.abs(dx * f.x + dz * f.z) < 0.45 * l) {
        dx = f.x / l;
        dz = f.z / l;
      }
    }
    const yaw_ = Math.atan2(dx, dz);
    if ((bank(hd.x, hd.z) > 0.05 || seaward(hd.x, hd.z) > -1.5) && !onColumns(hd.x, hd.z))
      for (const q of hop ? [1, -1] : [foot % 2 ? 1 : -1])
        prints.add(hd.x - dz * q * 0.095, hd.z + dx * q * 0.095, yaw_ + q * -0.1, q, hueAt(hd.x, hd.z) + 0.1, T);
    foot++;
    lastStep.copy(hd);
    const wet = seaward(hd.x, hd.z) > -0.5 || (bank(hd.x, hd.z) < -0.12 && seaward(hd.x, hd.z) < -1.5);
    const p = V(hd.x, gy, hd.z);
    if (wet) {
      sound.play('drop', DEG_HUE[(Math.random() * 5) | 0], p, 0.22, -1);
      fx.burst(p, 8, 0.47, { v: 0.7, up: 1, g: -4, size: 0.012, life: 0.8, r: 0.15 });
    } else {
      const inl = -seaward(hd.x, hd.z);
      sound.play(inl < 3 ? 'wet' : inl < 8 ? 'sand' : 'step', 0.5, p, 0.4 + Math.random() * 0.15);
    }
  }
}
function collide(x, z) {
  for (let k = 0; k < 3; k++)
    for (const t of solids) {
      const dx = x - t.pos.x,
        dz = z - t.pos.z,
        d = Math.hypot(dx, dz),
        R = t.tr + 0.24;
      if (d < R && d > 0) {
        x = t.pos.x + (dx / d) * R;
        z = t.pos.z + (dz / d) * R;
      }
    }
  const q = Math.hypot(x, z - 4);
  if (q > WALK) {
    x *= WALK / q;
    z = 4 + ((z - 4) * WALK) / q;
  }
  return [x, z];
}

// one step on foot: branches and leaves let you through; trunks and stone are solid. Along what is in the way, never thrown back by it. Two things that push against each other simply stop you,
// and whoever leaned into a stone with their own body may walk out of it, but is not cast out
function slide(x0, z0, x, z) {
  const wx = x - x0,
    wz = z - z0,
    w = Math.hypot(wx, wz);
  if (w < 1e-6) return [x0, z0];
  // a column as high as your knee is a step, a higher one a wall
  if (Math.abs(ground0(x, z) - ground0(x0, z0)) > 0.62) {
    const ok = (a, b) => Math.abs(ground0(a, b) - ground0(x0, z0)) <= 0.62;
    if (ok(x, z0)) z = z0;
    else if (ok(x0, z)) x = x0;
    else return [x0, z0];
  }
  let hit = !walls.some((t) => Math.hypot(x0 - t.pos.x, z0 - t.pos.z) < t.tr + 0.19); // already inside stone: nothing holds you until you are out

  for (let k = 0; k < 5 && hit; k++) {
    hit = false;
    for (const t of walls) {
      const dx = x - t.pos.x,
        dz = z - t.pos.z,
        d = Math.hypot(dx, dz);
      if (d >= t.tr + 0.24) continue;
      const d0 = Math.hypot(x0 - t.pos.x, z0 - t.pos.z),
        full = t.tr + 0.24,
        R = d0 > full - 0.03 ? full : d0;
      if (d < R - 1e-4) {
        hit = true;
        const g = d > 1e-5 ? R / d : 0;
        x = t.pos.x + dx * g;
        z = t.pos.z + dz * g;
      }
    }
  }
  if (hit) return [x0, z0];
  const q = Math.hypot(x, z - 4),
    q1 = Math.max(WALK, Math.hypot(x0, z0 - 4));
  if (q > q1) {
    x *= q1 / q;
    z = 4 + ((z - 4) * q1) / q;
  }
  const mx = x - x0,
    mz = z - z0,
    m = Math.hypot(mx, mz);
  return m < w * 0.08 || m > w * 1.6 || mx * wx + mz * wz <= 0 ? [x0, z0] : [x, z];
}
// the headset was off, or its idea of the room moved: under closed eyes you are set down where you were, and only then does the wood come back
let wake = null,
  calmT = 0;
const seenAt = V();
function rouse(turn) {
  if (!started || !renderer.xr.isPresenting) return;
  const f = U.uFwd.value;
  if (wake) {
    wake.t = 0;
    if (turn) wake.yaw ??= Math.atan2(-f.x, -f.z);
    return;
  }
  const [x, z] = collide(seenAt.x, seenAt.z);
  wake = { t: 0, n: 0, x, z, yaw: turn ? Math.atan2(-f.x, -f.z) : null };
  dash = null;
  for (const h of H)
    if (h.down && !h.eat) {
      h.down = false;
      h.tele = null;
    }
  pace?.();
}
function waking(raw) {
  const hd = U.uHead.value,
    f = U.uFwd.value,
    w = wake;
  w.n++;
  w.t += Math.min(raw, 0.1);
  veil.material.uniforms.uF.value = 1;
  if (w.n === 3 && w.yaw !== null) rig.rotation.y += w.yaw - Math.atan2(-f.x, -f.z);
  else if (w.n > 1) {
    rig.position.x += w.x - hd.x;
    rig.position.z += w.z - hd.z;
  }
  if (!swim.afloat) rig.position.y = Math.max(height(w.x, w.z), -0.55);
  vel.set(0, 0, 0);
  bodyAt.set(w.x, 0, w.z);
  lastStep.set(w.x, 0, w.z);
  slow = fast = 0;
  calmT = 3;
  if (w.t > 0.6 && w.n > 8) wake = null;
}
let pace = null;

// ================= frame =================
const dial = q0.has('acid') ? clamp(+q0.get('acid') || 0, 0, 2) : 1;
let spore = 0,
  acid = 0.3,
  eye = 0.3,
  strain = 0,
  last = 0,
  Q = 1,
  gTime = 0,
  slow = 0,
  fast = 0,
  target = 1 / 72,
  started = false;
const stats = { ms: 0 };
const lightCand = [],
  brook = { x: 0, y: 0, z: 0, f: 0, d: 99 };
function frame(now) {
  const cpu0 = performance.now(),
    raw = (now - last) / 1000;
  last = now;
  const dt = clamp(raw, 0.001, 0.05);
  T += dt;
  U.uTime.value = T;
  fr++;
  const xr = renderer.xr.isPresenting;
  if (!xr) fluid(raw);
  camera.updateWorldMatrix(true, false);
  const hd = U.uHead.value,
    f = U.uFwd.value;
  pv.copy(hd);
  hd.setFromMatrixPosition(camera.matrixWorld);
  f.set(0, 0, -1).transformDirection(camera.matrixWorld);
  vel.lerp(_a.subVectors(hd, pv).divideScalar(dt), 0.2);
  if (vel.length() > 12) vel.set(0, 0, 0);
  if (xr && raw > 1 && started) rouse(false);
  const awake = !xr || renderer.xr.getSession()?.visibilityState === 'visible';
  if (!wake && awake) seenAt.copy(hd);
  gather(hd);
  myc.follow(renderer, hd);
  ground.userData.step(hd);
  for (let i = later.length - 1; i >= 0; i--) if (later[i].t <= T) later.splice(i, 1)[0].f();
  const sp = Math.hypot(vel.x, vel.z);
  still = clamp(still + dt * (sp < 0.22 ? 0.09 : -1.1 * Math.min(1, sp)), 0, 1);
  quiet = lerp(quiet, sp > 0.6 ? 0 : 1, 1 - Math.exp(-dt * (sp > 0.6 ? 4 : 0.22)));
  dreamHold -= dt;
  dream = lerp(dream, dreamHold > 0 ? 1 : stones.filter((s) => s.on).length * 0.07, 1 - Math.exp(-dt * 0.35));
  U.uDream.value = dream;
  night.update(started ? dt : 0);
  if (started) prints.update(T);
  U.uTide.value = lerp(U.uTide.value, clamp((U.uMoon.value.y - 0.46) * 0.75, -0.28, 0.3), 1 - Math.exp(-dt * 0.5));
  U.uAud.value.set(0, 0, 0, 0);
  song?.frame(raw, started && !xr, magic.woke?.call > 0.02, hd);
  if (song && post) post.hold = song.hold;
  journey(dt);
  if (wake) {
    if (awake) waking(raw);
  } else if (started && awake && !(trial && xr)) locomote(dt);
  rig.updateMatrixWorld(true);
  fx.begin();
  fx.dim = post?.bloom && !xr ? 0.34 : 1;
  updateHands(dt);
  if (started) {
    updateOrbs(dt);
  }
  if (sea.bait && T > sea.baitT) sea.bait = null;
  // attention: a thing wakes slowly when you come to it or rest your eyes on it, and sleeps again when you go
  for (const m of mush) {
    if (!(m.dist < 14) && !m.b[1]) continue;
    const dx = m.top.x - hd.x,
      dy = m.top.y - hd.y,
      dz = m.top.z - hd.z,
      d = Math.hypot(dx, dy, dz) || 1,
      look = sstep(0.9, 0.985, (dx * f.x + dy * f.y + dz * f.z) / d) * (1 - sstep(6, 13, d)),
      want = Math.max((1 - sstep(1.4, 4.5, d)) * 0.55, look, calm.v * 0.95 * (1 - sstep(2.5, 8, d)));
    m.b[1] += (want - m.b[1]) * (1 - Math.exp(-dt * (want > m.b[1] ? 0.9 : 0.35)));
    if (m.b[1] < 0.002) m.b[1] = 0;
  }
  for (const m of mush)
    if (m.glow) {
      m.a[2] += (m.glow - m.a[2]) * (1 - Math.exp(-dt * 7));
      m.glow *= Math.exp(-dt * 0.2);
      if (m.glow < 0.01) m.glow = 0;
    }
  for (const m of mush) {
    if (m.a[2] < 0.001 && Math.abs(m.v) < 0.01 && Math.abs(m.a[3]) < 0.002) continue;
    if (!m.glow) m.a[2] *= Math.exp(-dt * 0.9);
    m.v += (-190 * m.a[3] - 7.5 * m.v) * dt;
    m.a[3] = clamp(m.a[3] + m.v * dt, -0.6, 0.8);
  }
  for (const s of stones) {
    s.a[2] *= Math.exp(-dt * 1.4);
    s.a[3] = lerp(s.a[3], s.on ? 1 : 0, 1 - Math.exp(-dt * 1.5));
    s.b[0] = s.a[3] * (0.1 + 0.05 * Math.sin(T * 0.8 + s.id)) + dream * 0.22;
  }
  // keep still, and things come to you
  if (started) {
    const hv = Math.max(...H.map((h) => (xr && h.on && h.pos.y > -100 ? h.vel.length() : 0)));
    if (calm.update(dt, T, hd, sp, hv)) sea.scare();
    const c = calm.v,
      s0 = seaward(hd.x, hd.z),
      l = Math.hypot(f.x, f.z) || 1;
    if (c > 0.15 && T - calm.lost > 7 && s0 > -4.5) {
      const x = clamp(hd.x + (f.x / l) * 0.5, -WALK, WALK),
        s = clamp(s0 + 0.4, (0.17 - U.uTide.value) / 0.085, 6.5);
      sea.feet = sea.feet || V();
      sea.feet.set(x, 0, shoreZ(x) - s);
    } else if (c < 0.1 || T - calm.lost < 7) sea.feet = null;
    if (c > 0.7 && T > spore) {
      spore = T + 9 + Math.random() * 14;
      const l = mush.filter((m) => m.vis && m.dist < 6 && m.b[1] > 0.4),
        m = l[(Math.random() * l.length) | 0];
      if (m) fx.burst(m.top, 5, m.a[0] + 0.05, { v: 0.1, up: 0.8, g: 0.02, size: 0.01, life: 6, r: m.scale * 0.3 });
    }
  }
  lander.update(dt, T, calm.v, H, buzz);
  {
    const g = GLADE.value,
      near = 1 - sstep(g.z * 0.75, g.z * 1.05, Math.hypot(hd.x - g.x, hd.z - g.y)),
      to = started ? near * sstep(0.1, 0.8, calm.v) : 0;
    g.w += (to - g.w) * (1 - Math.exp(-dt * (to > g.w ? 0.5 : 0.9)));
    if (g.w < 0.002) g.w = 0;
  }
  for (const f of falls) f.step(hd);
  if (fr % 20 === 0) {
    let b = 1e9;
    for (const p of LAND.stream) {
      const d = (p.x - hd.x) ** 2 + (p.z - hd.z) ** 2 - p.fall * 60;
      if (d < b) {
        b = d;
        brook.x = p.x;
        brook.y = p.y;
        brook.z = p.z;
        brook.f = clamp(p.fall * 14, 0, 1);
        brook.d = Math.hypot(p.x - hd.x, p.z - hd.z);
      }
    }
  }
  {
    const ch = swim.look(hd);
    if (ch) {
      sound.sink(swim.under);
      if (started) {
        sound.play('plunge', 0.5, V(hd.x, swim.top, hd.z), swim.under ? 0.8 : 0.45);
        if (!swim.under)
          fx.burst(V(hd.x, swim.top, hd.z), 10, 0.47, { v: 0.8, up: 1, g: -4, size: 0.01, life: 0.7, r: 0.2 });
      }
    }
  }
  sea.swim = swim.afloat;
  sea.update(T, dt, hd);
  birds.update(T, dt, hd, f, trip.level, (b, k) => sound.play('wing', 0.5, b.pos, 0.22 + 0.5 * k));
  for (const b of birds.list)
    if (b.glow > 0.05 && b.pos.y > 0) fx.halo(b.pos.x, b.pos.y, b.pos.z, 0.9, b.hue + 0.06, 0.012 * b.glow);
  gnomes.update(T, dt, hd, f, vel, still, solids, (g) => sound.play('step', 0.5, g.pos, 0.34));
  glows.update(hd);
  // in the headset nothing changes its distances while you are there: shapes are cheap, pixels are not, so only the edges of view are ever softened
  const lod = xr && !trial ? 0.75 : Q,
    detail = lod * (xr ? 0.8 : 1.3) * (1 - 0.16 * trip.level);
  look(renderer, camera);
  fresh.userData.step(hd);
  for (const F of fields) F.update(hd, f, detail, dt);
  for (const o of packs) o.update();
  // from far out at sea the whole edge of the wood is in view
  for (const F of treeFields) F.far = 150 + 0.6 * clamp(seaward(hd.x, hd.z) - 10, 0, 180);
  below.update(dt, hd, f, detail, swim, H, xr, swim.v.length() > 0.3);
  grass.update(hd, f, lod);
  litter.userData.ring.update(hd, f, Math.round((xr ? 800 : 1500) * clamp(lod, 0.4, 1)));
  floor.update(hd, f, (xr ? 0.75 : 1) * clamp(lod, 0.4, 1));
  // halos
  for (const m of mush)
    if (m.vis && m.dist < 26 && (m.scale > 0.2 || m.a[2] > 0.15))
      fx.halo(
        m.top.x,
        m.top.y - m.scale * 0.08,
        m.top.z,
        m.scale * (1.7 + 0.6 * m.a[2]) + 0.1,
        m.a[0] + 0.04,
        0.009 + 0.015 * m.b[1] + 0.1 * m.a[2],
      );
  for (const s of stones) if (s.vis) fx.halo(s.c.x, s.c.y, s.c.z, 1.7, s.hue, 0.011 + 0.06 * s.a[3] + 0.1 * s.a[2]);
  {
    const m = magic.woke;
    if (m && m.call > 0.6 && !m.h && T > (m.sp || 0)) {
      m.sp = T + 11 + Math.random() * 9;
      fx.burst(m.top, 4, m.a[0] + 0.05, { v: 0.05, up: 0.7, g: 0.015, size: 0.008, life: 7, r: 0.1 });
    }
  }
  for (const m of magic.list)
    if (m.full > 0.18 && m.vis && m.dist < 16 && m.g > 0.5 && !m.h)
      fx.halo(m.top.x, m.top.y, m.top.z, 0.42, m.a[0], 0.055 + 0.025 * Math.sin(T * 0.7 + m.a[1] * 40));
  // the four most important moving lights
  lightCand.length = 0;
  for (const o of orbs) lightCand.push([o.p, o.hue, 0.5 * o.k * Math.min(1, o.r * 16), 1.1]);
  for (const h of H)
    if (h.pos.y > -100 && (xr || h.down)) lightCand.push([h.pos, h.hue, 0.1 + 0.5 * h.lit + 0.22 * h.grab, 3.5]);
  if (lander.w > 0.3)
    lightCand.push([lander.p, 0.8, 0.07 * lander.w * (0.4 + 0.6 * Math.pow(0.5 + 0.5 * Math.sin(T * 1.5), 2)), 9]);
  lightCand.sort((a, b) => a[0].distanceToSquared(hd) / a[2] - b[0].distanceToSquared(hd) / b[2]);
  for (let i = 0; i < 4; i++) {
    const c = lightCand[i];
    if (c) {
      U.uLit.value[i].set(c[0].x, c[0].y, c[0].z, c[3]);
      pal(c[1], U.uLitC.value[i]).multiplyScalar(c[2]);
    } else U.uLitC.value[i].set(0, 0, 0);
  }
  fx.end();
  if (xr && awake && !wake) credit.update(dt, hd, f);
  veil.material.uniforms.uF.value = Math.max(0, veil.material.uniforms.uF.value - dt * 0.4);
  sound.frame(T, dt, hd, f, _b.set(0, 1, 0).transformDirection(camera.matrixWorld), {
    quiet,
    still,
    dream,
    brook,
    falls,
    trip: song?.on ? 0 : trip.level, // what rings of its own would clash with the chords
    leaving: trip.leaving,
    heart: (d) => Math.pow(0.5 + 0.5 * Math.cos(6.28318 * (trip.beat - d * 0.02)), 3),
  });
  if (xr) {
    const bl = renderer.xr.getBaseLayer();
    PX.value = bl?.framebufferHeight || bl?.textureHeight || 1760;
  } else PX.value = renderer.domElement.height;
  sky.starU.uPx.value = PX.value / 1500;
  // eyes open slowly to the dark, and a long look at the moon costs a little of it
  const glare = sstep(0.9, 0.995, f.dot(U.uMoon.value)) * sky.lit;
  eye = lerp(eye, 1 - 0.16 * glare, 1 - Math.exp(-dt * (eye > 1 - 0.16 * glare ? 0.5 : 0.12)));
  U.uEye.value = eye;
  // stand still and the wood loosens over half a minute; walk and it gathers itself again
  {
    const to = trip.leaving ? 0.3 : Math.max(0.3 + 0.7 * still, dream, trip.level * 0.62);
    acid = lerp(acid, to, 1 - Math.exp(-dt / (trip.leaving ? 0.8 : to > acid ? 16 : 6)));
    U.uAcid.value = Math.min(acid * dial, 1.6);
  }
  if (started) sky.wander(dt);
  renderer.info.reset();
  if (repaint && fr % (xr ? 4 : 2) === 0) sky.paint();
  const shown = [];
  for (const o of away)
    if (o.visible) {
      o.visible = false;
      shown.push(o);
    }
  if (swim.under)
    for (const o of drowned(seaward(hd.x, hd.z) > 23))
      if (o.visible) {
        o.visible = false;
        shown.push(o);
      }
  if (post && !xr) post.frame(scene, camera, dt, [veil, meter?.m, hud?.m, credit.m]);
  else {
    post?.free();
    renderer.render(scene, camera);
  }
  for (const o of shown) o.visible = true;
  // steady frame rate comes before everything else
  if (!awake || wake) return;
  if (calmT > 0) {
    calmT -= raw;
    slow = fast = 0;
  }
  if (trial && xr) {
    trial.frame(raw * 1000, performance.now() - cpu0, seen);
    return;
  }
  if (xr && started) {
    slow = raw > target * 1.25 ? slow + 1 : Math.max(0, slow - 0.25);
    fast = raw < target * 1.1 ? fast + 1 : 0;
    if (Q <= 0.45 && raw > target * 1.25) strain++;
    if (slow > 40 && Q > 0.45) {
      Q -= 0.12;
      slow = 0;
      fast = 0;
      renderer.xr.setFoveation(fovea());
    }
    if (fast > 1500 && Q < 1) {
      Q += 0.06;
      fast = 0;
      renderer.xr.setFoveation(fovea());
    }
  }
  stats.ms = lerp(stats.ms, raw * 1000, 0.05);
  mods?.frame(raw);
  perf.frame(raw * 1000, performance.now() - cpu0, (xr ? target : 1 / 60) * 1000, seen);
}

// how much coarser the rim of each lens is drawn: more while the headset struggles, less again once it recovers
const fovea = () => clamp(0.55 + (1 - Q) * 0.8, 0.55, 1);

// ================= doors =================
async function enterVR() {
  const s = await navigator.xr.requestSession('immersive-vr', {
    optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking', 'layers'],
  });
  renderer.xr.setFramebufferScaleFactor(sharp0());
  if (!trial) renderer.xr.setFoveation(fovea());
  s.addEventListener('end', () => {
    if (!asked) keep(clamp(kept() + (strain > 200 ? -0.1 : strain < 5 && Q >= 1 ? 0.05 : 0), 0.7, 1));
  });
  s.addEventListener('end', () => {
    const w = perf.stop(target * 1000, seen);
    if (w) $('note').textContent = w;
  });
  strain = 0;
  sound.start();
  desk = false;
  H[0].mouse = false;
  mods?.rest(true);
  begin();
  veil.material.uniforms.uF.value = 1;
  rig.rotation.y = 0;
  rig.position.x = rig.position.z = 0;
  camera.position.set(0, 0, 0);
  const sharp = +sharp0().toFixed(2);
  await renderer.xr.setSession(s);
  if (!trial) credit.begin();
  s.addEventListener('end', () => credit.end());
  if (trial) trial.start(Date.now(), sharp);
  else if (logging) perf.start({ vr: 1, sharp });
  // asked for again each time you come back: the headset forgets it
  pace = () => {
    renderer.xr.setFoveation(renderer.xr.getFoveation() ?? 1);
    const rates = s.supportedFrameRates;
    if (rates?.length && s.updateTargetFrameRate) {
      const hz = +q0.get('hz') || 72,
        want = [...rates].includes(hz) ? hz : Math.min(...rates);
      s.updateTargetFrameRate(want)
        .then(() => (target = 1 / want))
        .catch(() => {});
    }
  };
  pace();
  s.addEventListener('end', () => {
    pace = null;
    wake = null;
  });
  s.addEventListener('visibilitychange', () => {
    if (s.visibilityState === 'visible') rouse(false);
  });
  renderer.xr.getReferenceSpace()?.addEventListener?.('reset', () => rouse(true));
  s.addEventListener('visibilitychange', () => {
    if (sound.ctx) s.visibilityState === 'hidden' ? sound.ctx.suspend() : sound.ctx.resume();
  });
  s.addEventListener('end', () => {
    desk = true;
    lockLost = true;
    H.forEach((h) => {
      h.down = false;
      h.orb = null;
    });
    $('ui').classList.remove('gone');
    $('hint').classList.remove('on');
    resize();
    mods?.rest(false);
  });
}
function begin() {
  if (!started) {
    eye = 0.55;
    if (+q0.get('trip')) {
      trip.bite(U.uHead.value);
      trip.dose = clamp(+q0.get('trip'), 0.15, 1);
      trip.age = 80;
    }
    if (q0.has('song')) song?.ask(+q0.get('song'));
  } // ?trip=0.8 : arrive with it already rising
  started = true;
  $('ui').classList.add('gone');
}
$('back').onclick = () => soberUp();
$('walk').onclick = () => {
  sound.light = phone;
  sound.start();
  desk = true;
  begin();
  mods?.show(true);
  if (!phone) lockUp();
  else {
    document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch?.(() => {});
    navigator.wakeLock?.request('screen').catch(() => {});
  }
  if (logging && (phone || q0.has('stats'))) perf.start({ vr: 0, sharp: +renderer.getPixelRatio().toFixed(2) });
  $('hint').classList.add('on');
  setTimeout(() => $('hint').classList.remove('on'), 14000);
};
$('vr').onclick = () =>
  enterVR().catch((e) => {
    $('note').textContent = tr('The headset refused to start VR:') + ' ' + e.message;
  });
document.addEventListener('visibilitychange', () => {
  if (!sound.ctx || renderer.xr.isPresenting) return;
  document.hidden ? sound.ctx.suspend() : sound.ctx.resume();
});

(async () => {
  try {
    await grow();
    if (q0.has('test')) {
      makeTrial();
      await trial.warm(say);
    }
  } catch (e) {
    console.error(e);
    say(tr('This browser could not grow the forest:') + ' ' + e.message);
    return;
  }
  shed(tg.flatMap((t) => t.geos));
  gather(new THREE.Vector3(0, 0, 0));
  yaw = 0;
  camera.position.set(0, 1.62, 0);
  rig.position.y = height(0, 0);
  if (benching) {
    cv.classList.add('lit');
    say('');
    bench({ w: window.__w, frame, parts: kinds, away, lite: lite.on }).catch((e) => {
      console.error(e);
      $('ui').classList.remove('gone');
      say('The measurement stopped: ' + e.message);
    });
    return;
  }
  renderer.setAnimationLoop(timed);
  $('ui').classList.add('ready');
  cv.classList.add('lit');
  say('');
  let ok = false,
    why = '';
  try {
    ok = !!navigator.xr && (await navigator.xr.isSessionSupported('immersive-vr'));
  } catch (e) {
    why = e.name;
  }
  $('vr').disabled = !ok;
  if (!ok) {
    $('vr').style.display = 'none';
    $('walk').classList.add('main');
    $('walk').textContent = tr('Walk in');
  }
  if (!ok)
    $('note').textContent = tr(
      phone
        ? 'Sound on, screen dark, headphones if you have them.'
        : !window.isSecureContext
          ? 'VR needs a secure address (https or localhost).'
          : 'Best with headphones in a dark room. To enter in VR, open this page in the Quest 3 browser.',
    );
})();
window.__w = {
  get credit() {
    return credit;
  },
  get post() {
    return post;
  },
  U,
  slide, // one step on foot, for tests
  swim,
  gather,
  get below() {
    return below;
  },
  get birds() {
    return birds;
  },
  get res() {
    return res;
  },
  get Q() {
    return Q;
  },
  set Q(v) {
    Q = v;
  },
  thumb,
  sound,
  collide,
  slide,
  get solids() {
    return all ? all.solids : solids;
  },
  get walls() {
    return all ? all.walls : walls;
  },
  rouse,
  get wake() {
    return wake;
  },
  dress,
  get trial() {
    return trial;
  },
  LAND,
  pack: () => pack(tg),
  get tg() {
    return tg;
  },
  get cave() {
    return cave;
  },
  GLADE,
  PULSE,
  get treeFields() {
    return treeFields;
  },
  tell,
  trip,
  song,
  wires,
  soberUp,
  eaten,
  journey,
  get magic() {
    return magic;
  },
  get grass() {
    return grass;
  },
  lamps,
  get groups() {
    return groups;
  },
  get glows() {
    return glows;
  },
  get visions() {
    return visions;
  },
  get eco() {
    return eco;
  },
  get rocks() {
    return rocks;
  },
  calm,
  lander,
  get night() {
    return night;
  },
  get prints() {
    return prints;
  },
  get trail() {
    return trail;
  },
  get feel() {
    return feel;
  },
  rig,
  camera,
  renderer,
  scene,
  stats,
  H,
  get trees() {
    return all ? all.trees : trees;
  },
  get mush() {
    return all ? all.mush : mush;
  },
  get near() {
    return { trees, mush, solids, walls };
  },
  get myc() {
    return myc;
  },
  get ground() {
    return ground;
  },
  stones,
  orbs,
  get sea() {
    return sea;
  },
  get gnomes() {
    return gnomes;
  },
  get fx() {
    return fx;
  },
  get T() {
    return T;
  },
  get fields() {
    return fields;
  },
  get shade() {
    return shade;
  },
  set Q(v) {
    Q = v;
  },
  set eye(v) {
    eye = v;
  },
  set acid(v) {
    acid = v;
    still = v;
  },
  get sky() {
    return sky;
  },
  look(y, p) {
    yaw = y;
    pitch = p;
    camera.rotation.set(p, y, 0, 'YXZ');
  },
  go(x, z) {
    rig.position.set(x, ground0(x, z), z);
  },
  act,
  pick,
  hitStone,
  hitTree,
  hitMush,
  hitWater,
  fallStar,
  awaken,
  press,
  release,
  sound,
  get mods() {
    return mods;
  },
  begin(d) {
    desk = d;
    begin();
  },
  set still(v) {
    still = v;
  },
  get Q() {
    return Q;
  },
};
