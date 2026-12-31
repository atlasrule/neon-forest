import { lean } from './lean.js';
// Everything heavy comes in here: all of it asked for at once, counted as it arrives, and unfolded without losing a bit.
export const TREES = 'bake/trees.bin',
  LIGHT = ['sky', 'sky10', 'moon', 'neonA', 'neonB', 'direct'];
const FAR = {}; // where the big files live when the world is online (docker/build.mjs fills this in); at home they come from bake/
let got = 0,
  all = 0,
  open = 0,
  tell = () => {};
const asked = new Map();
export const share = () => (open || !all || got >= all ? null : got / all); // how much is here; null while nobody can know, and once it is over
export const ask = (u) => {
  const far = FAR[u.split('?')[0]];
  return far
    ? fetch(far, { credentials: 'omit' })
        .then((r) => {
          if (!r.ok) throw Error(far + ' ' + r.status);
          return r;
        })
        .catch((e) => {
          console.warn('the far copy did not answer, taking the near one', e.message);
          return fetch(u);
        })
    : fetch(u);
};
export function get(u) {
  if (!asked.has(u)) {
    open++;
    let waiting = true;
    const head = () => {
        if (waiting) {
          waiting = false;
          open--;
        }
      },
      p = ask(u)
        .then(async (r) => {
          if (!r.ok) throw Error(u + ' ' + r.status);
          const n = +r.headers.get('content-length') || 0;
          all += n;
          head();
          const parts = [];
          let own = 0;
          for (const R = r.body.getReader(); ;) {
            const { done, value } = await R.read();
            if (done) break;
            parts.push(value);
            own += value.length;
            if (n) {
              got += value.length;
              tell();
            }
          }
          if (n) {
            got += n - own;
            tell();
          }
          return new Blob(parts, { type: r.headers.get('content-type') || '' });
        })
        .finally(head);
    p.catch(() => {});
    asked.set(u, p);
  }
  return asked.get(u);
}
export const info = () =>
    get('bake/info.json')
      .then((b) => b.text())
      .then(JSON.parse),
  light = (f, id) => get(`bake/${f}${lean ? 'S' : ''}.webp?${id}`); // S: half as wide, for phones (tools/small.py)
export const forget = () => asked.clear(); // once everything has been read, the packed files can go
export function ahead(f) {
  tell = f;
  open++;
  get(TREES);
  info()
    .then((i) => LIGHT.forEach((l) => light(l, i.id)))
    .catch(() => {})
    .finally(() => open--);
} // the whole is known only when everything has been asked for

// ---------- folding: neighbours are alike, so only what changes from one to the next is kept, and like bytes lie together. gzip then finds far more to save ----------
const U = { 1: Uint8Array, 2: Uint16Array, 4: Uint32Array };
// k: how many numbers belong to one point. k = 0: the corners of triangles, counted back from the newest point so far
export function fold(a, k) {
  const w = a.BYTES_PER_ELEMENT,
    C = U[w],
    v = new C(a.buffer, a.byteOffset, a.length),
    n = v.length,
    bits = w * 8 - 1,
    s = 32 - w * 8,
    d = new C(n),
    o = new Uint8Array(n * w),
    K = k || 1;
  let hi = 0,
    q = 0;
  for (let i = 0; i < n; i++) {
    let e;
    if (k) e = v[i] - (i >= k ? v[i - k] : 0);
    else {
      e = hi - v[i];
      if (v[i] >= hi) hi = v[i] + 1;
    }
    e = (e << s) >> s;
    d[i] = (e << 1) ^ (e >> bits);
  }
  for (let c = 0; c < K; c++) for (let b = 0; b < w; b++) for (let i = c; i < n; i += K) o[q++] = d[i] >>> (b * 8);
  return o;
}
export function unfold(o, T, k) {
  const w = T.BYTES_PER_ELEMENT,
    n = o.length / w,
    K = k || 1,
    C = U[w],
    r = new T(n),
    v = new C(r.buffer);
  let hi = 0,
    q = 0;
  for (let c = 0; c < K; c++) for (let b = 0; b < w; b++) for (let i = c; i < n; i += K) v[i] |= o[q++] << (b * 8);
  for (let i = 0; i < n; i++) {
    const z = v[i],
      e = (z >>> 1) ^ -(z & 1);
    if (k) v[i] = e + (i >= k ? v[i - k] : 0);
    else {
      v[i] = hi - e;
      if (v[i] >= hi) hi = v[i] + 1;
    }
  }
  return r;
}
