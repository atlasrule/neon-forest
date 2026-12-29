// A phone gives a page far less memory than a computer or a headset does, and Safari closes a page that asks for too much. On phones the light maps are half as wide.
// Everywhere, nothing is kept twice: what the graphics chip already holds is let go here.   ?phone tries it on a computer, ?phone&rich leaves it out
import { START } from './mods.js';
const q = new URLSearchParams(location.search);
export const headset = /OculusBrowser|Quest/i.test(navigator.userAgent);
export const phone =
  !headset &&
  (q.has('phone') ||
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1));
export const real = q.has('real') && !headset && !phone; // ?real=1 : the same forest, only light behaves as it really does. Computers only
// what can be turned there while you walk (?taa=0, ?shafts=0, ?contact=0 and more) stands in mods.js
export const relief = real && START.relief; // ?relief=0 : the ground underfoot without its leaves standing up, and bark as shallow as in the default mode
// ?real=1 : how much of the night's own light is left, so that neon is what lights the wood. moon: all it throws on things and into the mist, sky: what the open sky adds.
// What is seen up there stays as bright as it is.   ?night=0..1 tries others, 1 as in the default mode
export const NIGHT = real ? { moon: START.moon, sky: START.sky } : { moon: 1, sky: 1 };
export const lean = phone && !q.has('rich'),
  keep = q.has('keep'), // tools/export.cjs reads the page's own copies, so there nothing is let go
  AA = lean ? 2 : 4; // AA: samples per point while the pictures are taken at load
// a picture that is painted once: its brushes (smoothing and depth buffers) can go, the picture stays. It must not be painted again
export function dry(renderer, rt) {
  const gl = renderer.getContext(),
    p = renderer.properties.get(rt);
  for (const k of ['__webglColorRenderbuffer', '__webglDepthRenderbuffer', '__webglDepthbuffer'])
    if (p[k]) {
      for (const b of [p[k]].flat()) if (b) gl.deleteRenderbuffer(b);
      p[k] = null;
    }
  if (p.__webglMultisampledFramebuffer) {
    gl.deleteFramebuffer(p.__webglMultisampledFramebuffer);
    p.__webglMultisampledFramebuffer = null;
  }
}
// a picture made by hand: once the graphics chip has it, the page's own copy goes
export function once(t) {
  if (keep) return t;
  t.onUpdate = () => {
    const i = t.image,
      w = i.width,
      h = i.height;
    i.close?.();
    t.image = { data: null, width: w, height: h };
    t.onUpdate = null;
  };
  return t;
}
// and the same for shapes nobody will measure again. note() first, when they are made; shed() when the measuring is over
const parts = (geos) =>
  new Set(
    geos
      .flatMap((g) => [g.index, ...Object.values(g.attributes)])
      .filter((a) => a && !a.isInstancedBufferAttribute && a.usage === 35044),
  ); // what never changes; where each tree stands is written anew all the time
export function note(geos) {
  for (const a of parts(geos))
    a.onUpload(() => {
      a.up = a.version;
    });
}
export function shed(geos) {
  if (keep) return;
  for (const g of geos) g.boundingSphere || g.computeBoundingSphere();
  for (const a of parts(geos)) {
    const go = () => {
      a.array = new a.array.constructor(0);
    };
    a.up === a.version ? go() : a.onUpload(go);
  }
}
// maps half as wide are already half as fine: every look into them asks for one step less blur
const HALVED = /textureLod\((uGlow|uOpen|uBounce|uMoonD),/g;
export function sharpen(gl) {
  if (!lean) return;
  const put = gl.shaderSource;
  gl.shaderSource = function (s, t) {
    let o = '',
      at = 0;
    for (const m of t.matchAll(HALVED)) {
      if (m.index < at) continue;
      let i = m.index + m[0].length,
        d = 0,
        c = 0;
      for (; ; i++) {
        const x = t[i];
        if (x === undefined) return put.call(this, s, t);
        if (x === '(') d++;
        else if (x === ')') {
          if (!d) break;
          d--;
        } else if (x === ',' && !d) c = i;
      }
      o += t.slice(at, c + 1) + 'max(' + t.slice(c + 1, i) + '-1.,0.)';
      at = i;
    }
    return put.call(this, s, o + t.slice(at));
  };
}
