// Life that shows what you cannot see: where the rain ran, what rock lies below, which fungus holds which roots.
// Nothing here is set by hand. Each asks the wood and the rock for the few places where it could live, and takes those.
import * as THREE from '../vendor/three.module.js';
import { mat, U } from './glsl.js';
import { rng, clamp, lerp, sstep, noise2, height, seaward, onPath, bank, CIRCLE, WALK } from './world.js';

// ================= rain =================
// Klausmeier 1999: water runs downhill, plants drink it, and where plants stand more of it sinks in. That alone, from seeds thrown at random, draws
// bands across every slope, a maze where the ground is level, and lonely tufts where there is hardly enough. Wet ground fills up and shows nothing.
// h: metres above the sea on a grid of n x n cells of one metre, wet: 0 to 1. Gives back how green each place is, 1 for a closed cover
export function rain(n, h, wet, seed) {
  const C = 2,
    N = (n / C) | 0,
    r = rng(seed),
    A = new Float32Array(N * N),
    vx = new Float32Array(N * N),
    vz = new Float32Array(N * N),
    DP = 0.055,
    DW = 2.2,
    M = 0.45,
    dt = 0.14,
    D = 1 + dt * (M + 4 * DP);
  let p = new Float32Array(N * N),
    w = new Float32Array(N * N),
    p2 = new Float32Array(N * N),
    w2 = new Float32Array(N * N);
  for (let j = 1; j < N - 1; j++)
    for (let i = 1; i < N - 1; i++) {
      const q = j * N + i,
        k = j * C * n + i * C;
      A[q] = lerp(0.72, 1.6, sstep(0.12, 1, wet[k]));
      // the way down, at the scale of a hillside rather than of a hump
      const gx = (h[k - 2] - h[k + 2]) / 4,
        gz = (h[k - 2 * n] - h[k + 2 * n]) / 4,
        s = Math.hypot(gx, gz) + 1e-6,
        v = 11 * sstep(0.04, 0.3, s);
      vx[q] = (gx / s) * v;
      vz[q] = (gz / s) * v;
      p[q] = r() < 0.25 ? 2 * r() : 0.6 * r();
      w[q] = A[q];
    }
  for (let t = 0; t < 420; t++) {
    for (let j = 1; j < N - 1; j++)
      for (let i = 1, q = j * N + 1; i < N - 1; i++, q++) {
        const a = vx[q],
          b = vz[q],
          P = p[q] * p[q],
          v = Math.abs(a) + Math.abs(b),
          from = (a > 0 ? a * w[q - 1] : -a * w[q + 1]) + (b > 0 ? b * w[q - N] : -b * w[q + N]);
        w2[q] =
          (w[q] + dt * (A[q] + DW * (w[q - 1] + w[q + 1] + w[q - N] + w[q + N]) + from)) /
          (1 + dt * (1 + P + 4 * DW + v));
        p2[q] = Math.min(6, (p[q] + dt * (w2[q] * P + DP * (p[q - 1] + p[q + 1] + p[q - N] + p[q + N]))) / D);
      }
    [p, p2] = [p2, p];
    [w, w2] = [w2, w];
  }
  return (x, z) => {
    const u = clamp((x + n / 2) / C, 1, N - 2.001),
      v = clamp((z + n / 2) / C, 1, N - 2.001),
      i = u | 0,
      j = v | 0,
      q = j * N + i,
      f = u - i,
      g = v - j;
    return sstep(0.25, 1.5, lerp(lerp(p[q], p[q + 1], f), lerp(p[q + N], p[q + N + 1], f), g));
  };
}

// ================= what lies below =================
// A dyke is a wall in the ground, and the clay ground up in a fault is nearly as tight: the water that comes down the slope stands behind it.
// So a line of green, and trees in a row, where there is nothing to be seen on the ground. Prospectors and well diggers go by it
export const lines = (LAND) => {
  const L = LAND.story.faults.map((f) => ({
    x: f.x,
    z: f.z,
    dx: f.dx,
    dz: f.dz,
    k: LAND.dyke && f.x === LAND.dyke.x ? 1 : 0.6,
  }));
  return (x, z, down) => {
    let m = 0;
    for (const f of L) {
      const e = (x - f.x) * f.dz - (z - f.z) * f.dx,
        up = e * (f.dz * down[0] - f.dx * down[1]) < 0, // the side the water comes from
        w = up ? 3.4 : 1.5;
      m = Math.max(m, f.k * Math.exp(-((e / w) ** 2)) * (0.75 + 0.5 * noise2(x * 0.06 + 7, z * 0.06)));
    }
    return m;
  };
};

// ================= ghosts =================
// A plant without any green. It lives on a fungus that lives on a tree, and so needs no light at all: it stands where nothing else can, in the darkest
// places, and only by the kinds of tree whose fungus it can cheat. White as wax, each stem with its one flower bent to the ground
export function ghostGeo(lod) {
  const pos = [],
    nor = [],
    aA = [],
    idx = [],
    r = rng(515),
    S = [14, 8, 4][lod],
    K = [12, 7, 4][lod];
  for (let s = 0; s < 6; s++) {
    const a = s * 2.4 + r() * 0.5,
      d = 0.05 + 0.075 * Math.sqrt(s) * (0.8 + 0.4 * r()),
      H = 0.62 + 0.38 * r(),
      young = s === 5 ? 1 : 0,
      id = r(),
      cx = Math.cos(a),
      cz = Math.sin(a),
      B = pos.length / 3,
      // up, over, and down again: the neck bends within its last quarter
      at = (t) => {
        const q = sstep(0.68, 1, t),
          b = q * (young ? 1.2 : 2.7);
        return [
          0.1 * t * t + 0.085 * (1 - Math.cos(b)),
          H * (Math.min(t, 0.72) + (t > 0.72 ? 0.11 * Math.sin(b) : 0)),
          b,
        ];
      };
    for (let j = 0; j <= S; j++) {
      const t = j / S,
        [o, y, b] = at(t),
        // stem, then the bell with its flared mouth
        bell = sstep(0.8, 0.88, t),
        R = lerp(0.017 * (1.15 - 0.35 * t), 0.043 + 0.012 * sstep(0.93, 1, t), bell) * (0.8 + 0.3 * id);
      for (let i = 0; i <= K; i++) {
        const u = (i / K) * 6.28318,
          c = Math.cos(u),
          e = Math.sin(u),
          lobe = 1 + bell * 0.1 * Math.cos(u * 5),
          ox = c * Math.cos(b),
          oy = -c * Math.sin(b);
        const X = d + o + ox * R * lobe,
          Z = e * R * lobe;
        pos.push(cx * X - cz * Z, y + oy * R, cz * X + cx * Z);
        nor.push(cx * ox - cz * e, oy, cz * ox + cx * e);
        aA.push(t, i / K, id, bell);
        if (i && j) {
          const k = B + j * (K + 1) + i;
          idx.push(k, k - 1, k - K - 1, k - 1, k - K - 2, k - K - 1);
        }
      }
    }
    // scales where leaves would be: it has no use for them any more
    if (lod < 2)
      for (let j = 0; j < 7; j++) {
        const t = 0.08 + j * 0.095,
          [o, y] = at(t),
          u = j * 2.4,
          c = Math.cos(u),
          e = Math.sin(u),
          k = pos.length / 3,
          R = 0.015,
          put = (q, h, w) => {
            const X = d + o + c * q - e * w,
              Z = e * q + c * w;
            pos.push(cx * X - cz * Z, y + h, cz * X + cx * Z);
            nor.push(cx * c - cz * e, 0.3, cz * c + cx * e);
            aA.push(t, 0.5, id, 0);
          };
        put(R, 0, -0.013);
        put(R, 0, 0.013);
        put(R + 0.013, 0.034, -0.009);
        put(R + 0.013, 0.034, 0.009);
        put(R + 0.01, 0.062, 0);
        idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3, k + 2, k + 3, k + 4);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aA', new THREE.Float32BufferAttribute(aA, 4));
  g.setIndex(idx);
  return g;
}
export const ghostMaterial = () =>
  mat(
    /* glsl */ `
  attribute vec4 aA, iA, iB;
  varying vec3 vP, vN, vR; varying vec4 vA, vI;
  void main(){ vec4 w=instanceMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(instanceMatrix)*normal); vA=aA; vI=iA; vR=rip(w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }`,
    /* glsl */ `
  varying vec3 vP, vN, vR; varying vec4 vA, vI;
  void main(){
    vec3 N=normalize(vN), V=normalize(cameraPosition-vP); if(!gl_FrontFacing) N=-N;
    vec4 t=texture2D(uNoise,vec2(vA.y*.6+vA.z*3.,vA.x*.5+vI.y)); float edge=1.-max(dot(N,V),0.);
    // wax: light goes in on one side and comes out on the other, a breath of rose in the stem, black where it has been bruised or grown old
    vec3 al=mix(vec3(.40,.36,.37),vec3(.42,.42,.40),vA.w)*(.72+.5*t.r); al=mix(al,vec3(.34,.20,.22),(1.-vA.w)*smoothstep(.45,.65,t.g)*.45); al=mix(al,vec3(.035,.030,.034),smoothstep(.60,.72,t.b+.12*(1.-smoothstep(.0,.12,vA.x)))*.8);
    vec3 li,bk; night2(vP,N,li,bk); vec3 c=over(al*(li*1.9+bk*1.5+lamps(vP,N)*2.+lamps(vP,-N)*1.2)*mix(.35,1.,smoothstep(.0,.2,vA.x)),glossK(vP,N,V,.34,.035,gSh),.5);
    c+=al*vec3(.030,.036,.042)*(.35+.9*edge*edge);      // what little sky there is, it keeps
    c+=vR*(.10+.35*vA.w);                               // and what runs through the net runs through it as well
    if(uTrip>.01) c+=pal(vI.x+.3*vA.x)*heart(vP)*uTrip*uTripG*.16*(.3+vA.w);
    finish(mist(c,vP),1.);
  }`,
    { side: THREE.DoubleSide },
  );
// the kinds of tree whose roots wear a fungus like a glove (see KIN in ecology.js): by these, in the dark, a little off the trunk where the fine roots are
export function ghosts(eco, trees, near, kin) {
  const r = rng(909),
    host = trees.filter((t) => kin[t.sp] && t.scale > 0.75 && !t.always && Math.hypot(t.pos.x, t.pos.z) < WALK),
    out = [];
  for (let i = 0; i < host.length * 5 && out.length < 230; i++) {
    const t = host[(r() * host.length) | 0],
      a = r() * 6.28318,
      d = t.tr + 0.5 + r() * 2.6 * t.scale,
      x = t.pos.x + Math.cos(a) * d,
      z = t.pos.z + Math.sin(a) * d,
      dark = 1 - sstep(0.06, 0.3, eco.light(x, z));
    if (r() > dark * sstep(0.12, 0.4, eco.wet(x, z)) || out.some((o) => Math.hypot(o.x - x, o.z - z) < 4.5)) continue;
    // a clump, and its daughters around it
    const hue = r();
    for (let j = 0, n = 1 + ((r() * r() * 7) | 0); j < n; j++) {
      const b = r() * 6.28318,
        e = j ? 0.22 + 0.75 * Math.sqrt(r()) : 0,
        X = x + Math.cos(b) * e,
        Z = z + Math.sin(b) * e;
      if (
        onPath(X, Z) < 0.5 ||
        bank(X, Z) < 0.4 ||
        Math.hypot(X - CIRCLE.x, Z - CIRCLE.z) < CIRCLE.r + 0.4 ||
        near(X, Z)
      )
        continue;
      out.push({
        x: X,
        z: Z,
        y: height(X, Z),
        s: (0.17 + 0.13 * r()) * (j ? 0.85 : 1.1),
        yaw: r() * 6.28318,
        id: r(),
        hue,
      });
    }
  }
  return out;
}

// ================= glow-worms =================
// Under roofs of rock that stay damp and out of the wind. Each keeps its own patch, a hand from the next, and lets down threads with drops of glue on them:
// short near the mouth, where the air moves and tangles them, long further in. Those that can see each other breathe together.
export class Worms {
  // spots: [x, y, z, shelter 0 to 1]
  constructor(scene, spots) {
    const n = (this.n = spots.length),
      r = rng(616),
      g = new THREE.InstancedBufferGeometry(),
      a = new Float32Array(n * 4),
      b = new Float32Array(n * 4);
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    for (let i = 0; i < n; i++) {
      a.set([...spots[i].slice(0, 3), (0.05 + 0.3 * spots[i][3]) * (0.6 + 0.8 * r())], i * 4);
      b.set([r(), r(), r(), 0.35 + 0.65 * r() * r()], i * 4);
    }
    g.setAttribute('iO', new THREE.InstancedBufferAttribute(a, 4));
    g.setAttribute('iQ', new THREE.InstancedBufferAttribute(b, 4));
    g.instanceCount = n;
    const m = (this.m = new THREE.Mesh(
      g,
      mat(
        /* glsl */ `attribute vec4 iO, iQ; varying vec2 vU; varying vec3 vC; varying float vT, vL, vQ;
    void main(){ vec3 o=iO.xyz, d=cameraPosition-o; float L=length(d), far=1.-smoothstep(34.,52.,L); vec3 S=normalize(vec3(d.z,0.,-d.x)+1e-5);
      // near you see the threads; from further off only the light, never smaller than the eye can hold
      float R=max(.022,L*.0042), top=R*1.2, len=mix(iO.w,0.,smoothstep(5.,8.,L)); vec3 w=o+S*position.x*R+vec3(0.,mix(-len,top,position.y),0.);
      vU=vec2(position.x,(w.y-o.y)/R); vT=(o.y-w.y); vL=R; vQ=iQ.y;
      // the colony breathes slowly, as one within sight of itself; a hand or a splash close by and they go dark for a while
      float br=.62+.38*sin(uTime*.21+(o.x+o.z)*.05+iQ.x*.7), shy=1.; for(int i=0;i<2;i++){ vec3 h=uHandP[i].xyz-o; shy*=1.-.92*exp(-dot(h,h)*7.); } shy*=1.-.8*min(dot(rip(o),vec3(.33))*3.,1.);
      vC=vec3(.045,.50,.58)*iQ.w*br*shy*(.8+.35*uCalm)*far; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); if(L>54.) gl_Position=vec4(2.,2.,2.,1.); }`,
        /* glsl */ `varying vec2 vU; varying vec3 vC; varying float vT, vL, vQ;
    void main(){ float q=dot(vU,vU), k=max(1.-q,0.); vec3 c=vC*(k*k*.35+pow(k,7.)*2.4);
      if(vT>0.){ float x=abs(vU.x*vL), line=exp(-x*x/2.2e-7), bead=fract(vT*52.+vQ), dy=(bead-.5)/52., drop=exp(-(x*x+dy*dy)/2.6e-6); c+=(vC*.10+.0035)*line+(vC*.5+.012)*drop; }
      finish(c,1.); }`,
        { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide },
      ),
    ));
    m.frustumCulled = false;
    m.renderOrder = 16;
    m.name = 'worms';
    m.visible = n > 0;
    scene.add(m);
  }
}
// roofs: triangles that face down, with room beneath. geos in world space, floor(x, z): the height of the ground there
export function roofs(geos, floor, seed, most, gap = 0.2) {
  const r = rng(seed),
    seen = new Map(),
    out = [],
    key = (x, y, z) => `${Math.floor(x / gap)},${Math.floor(y / gap)},${Math.floor(z / gap)}`,
    T = [];
  let area = 0;
  for (const g of geos) {
    const P = g.getAttribute('position'),
      I = g.index;
    for (let i = 0; i < I.count; i += 3) {
      const a = I.getX(i),
        b = I.getX(i + 1),
        c = I.getX(i + 2),
        ax = P.getX(a),
        ay = P.getY(a),
        az = P.getZ(a),
        ux = P.getX(b) - ax,
        uy = P.getY(b) - ay,
        uz = P.getZ(b) - az,
        vx = P.getX(c) - ax,
        vy = P.getY(c) - ay,
        vz = P.getZ(c) - az,
        nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx,
        l = Math.hypot(nx, ny, nz);
      if (l < 1e-6 || ny / l > -0.45) continue;
      const f = ay - floor(ax, az);
      if (f < 1.35 || f > 9) continue;
      area += l / 2;
      T.push([area, ax, ay, az, ux, uy, uz, vx, vy, vz]);
    }
  }
  const tries = Math.min(most * 8, (area / (gap * gap)) * 3);
  for (let i = 0; i < tries && out.length < most; i++) {
    const q = r() * area;
    let a = 0,
      b = T.length - 1;
    while (a < b) {
      const m = (a + b) >> 1;
      T[m][0] < q ? (a = m + 1) : (b = m);
    }
    const t = T[a];
    let u = r(),
      v = r();
    if (u + v > 1) {
      u = 1 - u;
      v = 1 - v;
    }
    const x = t[1] + t[4] * u + t[7] * v,
      y = t[2] + t[5] * u + t[8] * v,
      z = t[3] + t[6] * u + t[9] * v;
    // a colony has a heart and thins out from it
    if (r() > sstep(-0.15, 0.35, noise2(x * 0.45 + y, z * 0.45 + 31))) continue;
    let ok = true;
    for (let e = -1; e < 2 && ok; e++)
      for (let f = -1; f < 2 && ok; f++)
        for (let g = -1; g < 2 && ok; g++) {
          const o = seen.get(key(x + e * gap, y + f * gap, z + g * gap));
          if (o && Math.hypot(o[0] - x, o[1] - y, o[2] - z) < gap) ok = false;
        }
    if (!ok) continue;
    const o = [x, y - 0.012, z];
    seen.set(key(x, y, z), o);
    out.push(o);
  }
  return out;
}
