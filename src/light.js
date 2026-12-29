// Light that was worked out beforehand by path tracing (Blender Cycles, see tools/bake.py), one layer for each kind of light:
//   sky    how much open sky reaches a point, at .1, 2.2, 5 and 10 m above the ground, with light passed on by leaves, bark and earth
//   moon   the moon stands still, so both halves of its light are here: what arrives straight from it, on four sheets .05, 1.5, 5 and 8.5 m
//          above the land, and what it does after its first touch, in the colour of whatever it touched
//   neon   every group of glowing things by itself, with the shadows it throws, so each can be lit and put out on its own
// Neighbouring groups are baked into different colour channels (six in all), which is how hundreds of separate lights fit into two pictures.
import { info as about, light } from './load.js';
import { once, relief } from './lean.js';
import * as THREE from '../vendor/three.module.js';
import { U, pal } from './glsl.js';
import { MAP, HALF, clamp, lerp, sstep, splat, glowMap, bakeGlow, onPath } from './world.js';

const CH = 6;
// E: {x, z, s size, hue, lit() 0..1 how strongly it is lit just now}
export function groupLights(E) {
  const G = [],
    left = [...E].sort((a, b) => b.s - a.s);
  let id = 0;
  while (left.length) {
    const e = left[0],
      g = { m: [], x: 0, z: 0, w: 0, s: e.s, c: new THREE.Vector3(), at: 0, v: 0, id: id++ };
    for (let i = 0; i < left.length;) {
      const o = left[i];
      if (o === e || (Math.hypot(o.x - e.x, o.z - e.z) < 1.1 + e.s * 0.8 && o.kind === e.kind)) {
        g.m.push(o);
        left.splice(i, 1);
      } else i++;
    }
    for (const o of g.m) {
      const w = (o.w = Math.max(0.02, o.s * o.s));
      g.w += w;
      g.x += o.x * w;
      g.z += o.z * w;
      g.c.addScaledVector(pal(o.hue), w);
      o.g = g;
    }
    g.x /= g.w;
    g.z /= g.w;
    g.c.divideScalar(g.w);
    G.push(g);
  }
  for (const g of G) {
    let best = 0,
      far = -1;
    for (let c = 0; c < CH; c++) {
      let d = 1e9;
      for (const o of G) {
        if (o === g) break;
        if (o.ch === c) d = Math.min(d, Math.hypot(o.x - g.x, o.z - g.z));
      }
      if (d > far) {
        far = d;
        best = c;
      }
    }
    g.ch = best;
  }
  for (const g of G) {
    let d = 40;
    for (const o of G) if (o !== g && o.ch === g.ch) d = Math.min(d, Math.hypot(o.x - g.x, o.z - g.z));
    g.R = clamp(d * 0.52, 2, 13);
  }
  return G;
}

const pic = async (f) => {
  const b = await createImageBitmap(await f, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }),
    c = document.createElement('canvas');
  c.width = b.width;
  c.height = b.height;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(b, 0, 0);
  const o = { n: b.width, d: x.getImageData(0, 0, b.width, b.height).data };
  b.close();
  c.width = c.height = 0;
  return o;
};
const sq = (max) => {
  const t = new Float32Array(256);
  for (let i = 0; i < 256; i++) t[i] = (i / 255) ** 2 * max;
  return t;
};
// the bake belongs to one forest only: if this one stands differently, say so and let the page work its light out itself
const same = (info, trees, G) =>
  info.groups === G.length &&
  info.trees.every(([i, x, z]) => trees[i] && Math.hypot(trees[i].pos.x - x, trees[i].pos.z - z) < 0.06) &&
  G.every(
    (g, i) =>
      i % 9 || (Math.hypot(info.at[i / 9][0] - g.x, info.at[i / 9][1] - g.z) < 0.06 && info.at[i / 9][2] === g.ch),
  );

export async function loadBake(trees, G) {
  try {
    const info = await about();
    if (!same(info, trees, G)) {
      console.info('the baked light belongs to another forest');
      return null;
    }
    const [s0, s1, mo, na, nb, md] = await Promise.all([
        ...['sky', 'sky10', 'moon', 'neonA', 'neonB'].map((f) => pic(light(f, info.id))),
        light('direct', info.id).then((b) =>
          createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }),
        ),
      ]),
      n = s0.n,
      H = THREE.DataUtils.toHalfFloat,
      one = H(1);
    const half = (max) => {
      const q = sq(max),
        t = new Uint16Array(256);
      for (let i = 0; i < 256; i++) t[i] = H(q[i]);
      return t;
    };
    const tex = (d) => {
      const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.generateMipmaps = true;
      t.needsUpdate = true;
      return once(t);
    };
    const hs = half(info.max.sky),
      hm = half(info.max.moon),
      S = new Uint16Array(n * n * 4),
      M = new Uint16Array(n * n * 4);
    for (let i = 0; i < n * n * 4; i += 4) {
      S[i] = hs[s0.d[i]];
      S[i + 1] = hs[s0.d[i + 1]];
      S[i + 2] = hs[s0.d[i + 2]];
      S[i + 3] = hs[s1.d[i]];
      M[i] = hm[mo.d[i]];
      M[i + 1] = hm[mo.d[i + 1]];
      M[i + 2] = hm[mo.d[i + 2]];
      M[i + 3] = one;
      // the one place left in these maps says how loose the leaves lie: trodden flat on the paths, see LITTER in world.js
      if (relief) {
        const k = i / 4,
          x = (((k % n) + 0.5) / n) * MAP - HALF,
          z = ((((k / n) | 0) + 0.5) / n) * MAP - HALF;
        M[i + 3] = H(sstep(0.5, 1.1, onPath(x, z)));
      }
    }
    U.uOpen.value = tex(S);
    U.uBounce.value = tex(M);
    {
      const t = new THREE.Texture(md);
      t.flipY = false;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.colorSpace = THREE.NoColorSpace;
      t.needsUpdate = true;
      U.uMoonD.value = once(t);
    }
    U.uBaked.value = 1;
    return { n, na: na.d, nb: nb.d, qa: sq(info.max.neon), info };
  } catch (e) {
    console.info('no baked light: ' + e.message);
    return null;
  }
}

// ---------- the neon map, put together again whenever something lights up or goes out ----------
const REST = 0.3; // how much of its light a thing gives while nobody touches it
export class Glow {
  constructor(renderer, G, B) {
    this.r = renderer;
    this.G = G;
    this.B = B;
    this.n = 0;
    this.k = 0;
    const [map, N] = glowMap();
    if (B) {
      // at rest: every group's own baked light, dim
      const { n, na, nb, qa } = B,
        f = N / n;
      for (const g of G) {
        const e = (g.R / MAP) * n,
          cx = (g.x / MAP + 0.5) * n,
          cz = (g.z / MAP + 0.5) * n,
          D = g.ch < 3 ? na : nb,
          c = g.ch % 3;
        for (let j = Math.max(0, Math.ceil(cz - e)); j < Math.min(n, cz + e); j++)
          for (let i = Math.max(0, Math.ceil(cx - e)); i < Math.min(n, cx + e); i++) {
            const d = Math.hypot(i + 0.5 - cx, j + 0.5 - cz) / e;
            if (d >= 1) continue;
            const w = qa[D[(j * n + i) * 4 + c]] * (1 - sstep(0.55, 1, d)) * REST,
              k = (((j * f) | 0) * N + ((i * f) | 0)) * 3;
            map[k] += g.c.x * w;
            map[k + 1] += g.c.y * w;
            map[k + 2] += g.c.z * w;
          }
      }
    } else for (const g of G) for (const e of g.m) splat(e.x, e.z, e.R, e.hue, e.p);
    bakeGlow();
    if (!B) return;
    this.base = U.uGlow.value;
    const mk = (d) => {
      const t = new THREE.DataTexture(new Uint8Array(d.buffer), B.n, B.n);
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.needsUpdate = true;
      return once(t);
    };
    this.rt = new THREE.WebGLRenderTarget(N, N, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    });
    this.cam = new THREE.Camera();
    this.S = new THREE.Scene();
    const VS = 'varying vec2 vU; void main(){ vU=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';
    const copy = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: { t: { value: this.base } },
        vertexShader: VS,
        fragmentShader:
          'varying vec2 vU; uniform sampler2D t; void main(){ gl_FragColor=vec4(texture2D(t,vU).rgb,0.); }',
      }),
    );
    copy.frustumCulled = false;
    this.S.add(copy);
    const K = (this.K = 40),
      g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(K * 4), 4);
    this.b = new THREE.InstancedBufferAttribute(new Float32Array(K * 4), 4);
    g.setAttribute('iA', this.a);
    g.setAttribute('iB', this.b);
    g.instanceCount = 0;
    this.g = g;
    const q = (this.q = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        uniforms: { A: { value: mk(B.na) }, B: { value: mk(B.nb) }, mx: { value: B.info.max.neon } },
        vertexShader: `attribute vec4 iA,iB; varying vec2 vU,vQ; varying vec4 vC; void main(){ vQ=position.xy; vec2 w=iA.xy+position.xy*iA.z; vU=w/${MAP}.+.5; vC=vec4(iB.rgb,iA.w); gl_Position=vec4(vU*2.-1.,0.,1.); }`,
        fragmentShader:
          'uniform sampler2D A,B; uniform float mx; varying vec2 vU,vQ; varying vec4 vC; void main(){ float ch=floor(vC.a+.5); vec3 t=ch<2.5?texture2D(A,vU).rgb:texture2D(B,vU).rgb; float c=mod(ch,3.), v=c<.5?t.r:c<1.5?t.g:t.b; v=v*v*mx*(1.-smoothstep(.55,1.,length(vQ))); gl_FragColor=vec4(vC.rgb*v,v*max(vC.r,max(vC.g,vC.b))); }',
      }),
    ));
    q.frustumCulled = false;
    q.renderOrder = 1;
    this.S.add(q);
    B.na = B.nb = null;
    this.draw();
    U.uGlow.value = this.rt.texture;
  }
  draw() {
    const r = this.r,
      xr = r.xr.enabled,
      t = r.getRenderTarget();
    r.xr.enabled = false;
    r.setRenderTarget(this.rt);
    r.render(this.S, this.cam);
    r.setRenderTarget(t);
    r.xr.enabled = xr;
  }
  // looked at every third frame, redrawn only when some light has really changed
  update(head) {
    if (!this.B || this.n++ % 3) return;
    let moved = false;
    const on = [];
    for (const g of this.G) {
      let v = 0;
      if (Math.hypot(g.x - head.x, g.z - head.z) < 55) for (const e of g.m) v += e.lit() * e.w;
      v /= g.w;
      if (Math.abs(v - g.v) > 0.012 || (v < 0.004 && g.v > 0)) {
        g.v = v < 0.004 ? 0 : v;
        moved = true;
      }
      if (g.v > 0) on.push(g);
    }
    if (!moved) return;
    if (on.length > this.K) {
      on.sort((a, b) => b.v * b.s - a.v * a.s);
      on.length = this.K;
    }
    on.forEach((g, i) => {
      this.a.setXYZW(i, g.x, g.z, g.R, g.ch);
      this.b.setXYZW(i, g.c.x * g.v, g.c.y * g.v, g.c.z * g.v, 1);
    });
    this.a.needsUpdate = this.b.needsUpdate = true;
    this.g.instanceCount = on.length;
    this.q.visible = on.length > 0;
    this.draw();
    this.k++;
  }
}
