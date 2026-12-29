// ?stats=1 (P hides it and brings it back): what the machine really does, on a small card. In the headset the same card hangs low in view.
// frame   time from one picture to the next. The screen's own rhythm is its floor, so a faster game may not show here: ?bench=1 measures without that floor
// code    our own work on the processor · gpu   the graphics chip's time, where the browser tells (Chrome mostly does, Safari does not)
import * as THREE from '../vendor/three.module.js';
const q = new URLSearchParams(location.search);
export const benching = q.has('bench');
// a measurement must see the same forest every time, down to the last firefly
if (benching) {
  let s = 20261228;
  Math.random = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// ---------- what the page holds in the graphics chip, counted as it is asked for and given back. The browser adds its own on top ----------
export const memory = { tex: 0, geo: 0, bake: 0, on: false };
export function tally(gl) {
  if (!benching && !q.has('stats')) return;
  memory.on = true;
  const size = new WeakMap(),
    B = {};
  for (const [n, ks] of Object.entries({
    1: ['R8', 'LUMINANCE', 'ALPHA', 'RED'],
    2: ['RG8', 'R16F', 'DEPTH_COMPONENT16', 'RG'],
    3: ['RGB8', 'SRGB8'],
    6: ['RGB16F'],
    8: ['RGBA16F', 'RG32F', 'DEPTH32F_STENCIL8'],
    12: ['RGB32F'],
    16: ['RGBA32F'],
  }))
    for (const k of ks) B[gl[k]] = +n; // everything else takes four bytes
  const set = (k, o, n) => {
      if (!o) return;
      memory[k] += n - (size.get(o) || 0);
      size.set(o, n);
    },
    hook = (name, f) => {
      const real = gl[name];
      gl[name] = function (...a) {
        const r = real.apply(this, a);
        f(...a);
        return r;
      };
    },
    tex = (t) =>
      gl.getParameter(
        { [gl.TEXTURE_2D]: gl.TEXTURE_BINDING_2D, [gl.TEXTURE_3D]: gl.TEXTURE_BINDING_3D }[t] || gl.TEXTURE_BINDING_2D,
      ),
    rb = () => gl.getParameter(gl.RENDERBUFFER_BINDING),
    flat = (t) => t === gl.TEXTURE_2D;
  hook('texStorage2D', (t, l, f, w, h) => {
    if (!flat(t)) return;
    let n = 0;
    for (let i = 0; i < l; i++) n += Math.max(1, w >> i) * Math.max(1, h >> i);
    set('tex', tex(t), n * (B[f] || 4));
  });
  hook('texImage2D', (t, l, f, ...a) => {
    if (!flat(t) || l) return;
    const [w, h] = a.length > 3 ? a : [a[2].width, a[2].height];
    set('tex', tex(t), w * h * (B[f] || 4));
  });
  const whole = new WeakSet();
  hook('generateMipmap', (t) => {
    const o = flat(t) && tex(t);
    if (!o || whole.has(o) || gl.getTexParameter(t, gl.TEXTURE_IMMUTABLE_FORMAT)) return;
    whole.add(o);
    set('tex', o, Math.round(((size.get(o) || 0) * 4) / 3));
  });
  hook('bufferData', (t, d) => {
    const o = gl.getParameter(
      { [gl.ELEMENT_ARRAY_BUFFER]: gl.ELEMENT_ARRAY_BUFFER_BINDING, [gl.UNIFORM_BUFFER]: gl.UNIFORM_BUFFER_BINDING }[
        t
      ] || gl.ARRAY_BUFFER_BINDING,
    );
    set('geo', o, typeof d === 'number' ? d : d.byteLength);
  });
  hook('renderbufferStorage', (t, f, w, h) => set('bake', rb(), w * h * (B[f] || 4)));
  hook('renderbufferStorageMultisample', (t, n, f, w, h) => set('bake', rb(), w * h * (B[f] || 4) * Math.max(1, n)));
  for (const [name, k] of [
    ['deleteTexture', 'tex'],
    ['deleteBuffer', 'geo'],
    ['deleteRenderbuffer', 'bake'],
  ])
    hook(name, (o) => {
      set(k, o, 0);
    });
}
const MB = (n) => Math.round(n / 1048576);
export const held = () => ({
  tex: MB(memory.tex),
  geo: MB(memory.geo),
  buffers: MB(memory.bake),
  heap: MB(performance.memory?.usedJSHeapSize || 0),
});

// ---------- the graphics chip's own clock ----------
export class Clock {
  constructor(gl) {
    this.gl = gl;
    this.x = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.wait = [];
    this.ms = 0;
  }
  begin() {
    if (!this.x || this.wait.length > 5) return;
    this.q = this.gl.createQuery();
    this.gl.beginQuery(this.x.TIME_ELAPSED_EXT, this.q);
  }
  end() {
    const { gl, x } = this;
    if (this.q) {
      gl.endQuery(x.TIME_ELAPSED_EXT);
      this.wait.push(this.q);
      this.q = null;
    }
    while (this.wait.length && gl.getQueryParameter(this.wait[0], gl.QUERY_RESULT_AVAILABLE)) {
      const o = this.wait.shift(),
        v = gl.getQueryParameter(o, gl.QUERY_RESULT) / 1e6;
      gl.deleteQuery(o);
      if (v > 0 && v < 1000 && !gl.getParameter(x.GPU_DISJOINT_EXT)) this.ms = this.ms ? this.ms * 0.9 + v * 0.1 : v;
    }
  }
}

// ---------- the card ----------
const W = 720,
  H = 372,
  N = 240,
  INK = '#dbe8fb',
  DIM = '#8ea2bf',
  OK = '#5ff2e2',
  WARN = '#ffc86b',
  BAD = '#ff7a8a';
export class Hud {
  constructor(renderer, camera, look) {
    this.r = renderer;
    this.look = look;
    this.clock = new Clock(renderer.getContext());
    this.ms = new Float32Array(N);
    this.i = this.n = this.cpu = this.at = 0;
    this.version = '';
    const c = (this.c = document.createElement('canvas'));
    c.width = W;
    c.height = H;
    Object.assign(c.style, {
      position: 'fixed',
      zIndex: 4,
      left: '12px',
      top: '12px',
      width: W / 2 + 'px',
      pointerEvents: 'none',
      borderRadius: '10px',
    });
    this.g = c.getContext('2d');
    document.body.append(c);
    this.t = new THREE.CanvasTexture(c);
    const m = (this.m = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, (0.42 * H) / W),
      new THREE.MeshBasicMaterial({ map: this.t, transparent: true, depthTest: false }),
    ));
    m.position.set(0, -0.3, -1);
    m.renderOrder = 100;
    m.visible = false;
    camera.add(m);
    this.show(true);
  }
  show(on) {
    this.on = on;
    this.c.style.display = on ? 'block' : 'none';
    this.m.visible = false;
    this.n = 0;
  }
  frame(raw, cpu, goal) {
    if (!this.on || raw > 1000) return;
    this.ms[this.i] = raw;
    this.i = (this.i + 1) % N;
    this.n = Math.min(N, this.n + 1);
    this.cpu += (cpu - this.cpu) * 0.05;
    this.m.visible = this.r.xr.isPresenting;
    const now = performance.now();
    if (now - this.at < 250 || this.n < 5) return;
    this.at = now;
    this.draw(goal);
  }
  draw(goal) {
    const { g, n } = this,
      last = Array.from({ length: n }, (_, k) => this.ms[(this.i - n + k + N) % N]),
      s = [...last].sort((a, b) => a - b),
      avg = s.reduce((a, b) => a + b, 0) / n,
      p95 = s[Math.floor(n * 0.95)],
      col = (v) => (v < goal * 1.15 ? OK : v < goal * 1.6 ? WARN : BAD),
      say = (t, x, y, c = INK, f = 24, a = 'left') => {
        g.font = `${f}px ui-monospace, Menlo, Consolas, monospace`;
        g.textAlign = a;
        g.fillStyle = c;
        g.fillText(t, x, y);
      },
      L = this.look(),
      i = this.r.info.render,
      z = this.r.domElement,
      M = held(),
      gpu = this.clock.ms;
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(3,7,16,.86)';
    g.fillRect(0, 0, W, H);
    say((1000 / avg).toFixed(0), 20, 62, col(avg), 58);
    say('fps', 20 + (avg <= 10 ? 112 : 78), 62, DIM);
    say(`${avg.toFixed(1)} ms`, 230, 36);
    say(`slow ${p95.toFixed(1)}`, 380, 36, col(p95));
    say(`worst ${s[n - 1].toFixed(0)}`, 548, 36, col(s[n - 1]));
    say(`code ${this.cpu.toFixed(1)} ms`, 230, 68);
    say(gpu ? `gpu ${gpu.toFixed(1)} ms` : 'gpu not told', 420, 68, gpu ? col(gpu) : DIM);
    // the last few seconds; the line is what a frame may take
    const top = 88,
      h = 92,
      y = (v) => top + h - Math.min(1, v / (goal * 2.5)) * h;
    g.fillStyle = 'rgba(255,255,255,.05)';
    g.fillRect(20, top, W - 40, h);
    last.forEach((v, k) => {
      g.fillStyle = col(v);
      g.fillRect(20 + ((k + N - n) * (W - 40)) / N, y(v), 2.2, top + h - y(v));
    });
    g.fillStyle = 'rgba(255,255,255,.45)';
    g.fillRect(20, y(goal), W - 40, 1);
    say(`${goal.toFixed(1)}`, 26, y(goal) - 5, DIM, 18);
    say(
      `${(i.triangles / 1e6).toFixed(2)} M triangles   ${i.calls} calls   ${this.r.info.programs.length} programs`,
      20,
      216,
    );
    say(
      this.r.xr.isPresenting
        ? `sharp ${L.sharp}   detail ${L.detail}   foveation ${(this.r.xr.getFoveation() ?? 0).toFixed(2)}`
        : `${z.width} x ${z.height}   scale ${L.sharp}   detail ${L.detail}`,
      20,
      250,
    );
    say(
      memory.on
        ? `memory  gpu ${M.tex + M.geo + M.buffers} MB${M.heap ? `   page ${M.heap} MB` : ''}`
        : 'memory  open with ?stats=1',
      20,
      284,
      memory.on ? INK : DIM,
    );
    say(`at ${L.x}, ${L.z}   ${L.lite ? 'lite' : 'full'} surfaces`, 20, 318, DIM);
    say((this.version || 'version unknown').slice(0, 56), 20, 352, DIM, 20);
    this.t.needsUpdate = true;
  }
}
// which version this is, where the server can tell (serve.mjs)
export const version = () =>
  fetch('/version')
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
