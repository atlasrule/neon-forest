// Sound. No music in here (the one piece there is, with ?real=1, has its own way out: song.js): the sea, the air, and small natural sounds that answer what you do.
// Colour still decides pitch, but as the note of a drop or a tapped cap, never as a tune.
import { swashJS, surfJS, shoreZ, clamp, lerp, h11 } from './world.js';
const ROOT = 146.83,
  SCALE = [0, 2, 4, 7, 9];
export const DEG_HUE = [0.5, 0.41, 0.27, 0.17, 0.62];
export function degOf(h) {
  h = ((h % 1) + 1) % 1;
  let b = 0,
    bd = 9;
  DEG_HUE.forEach((q, i) => {
    let d = Math.abs(q - h);
    d = Math.min(d, 1 - d);
    if (d < bd) {
      bd = d;
      b = i;
    }
  });
  return b;
}
export const freqOf = (hue, oct = 0) => ROOT * Math.pow(2, SCALE[degOf(hue)] / 12 + oct);
// shortest time between two sounds of a kind, and how many may overlap
const GAP = {
    cap: 0.09,
    wood: 0.35,
    drop: 0.08,
    leaf: 0.4,
    step: 0.22,
    splash: 0.5,
    puff: 0.4,
    pick: 0.3,
    eat: 0.5,
    breath: 1,
    pod: 0.4,
    wing: 0.2,
    stroke: 0.7,
    plunge: 0.6,
    chirp: 6,
    owl: 5,
    creak: 5,
    sand: 0.22,
    wet: 0.22,
  },
  VOICES = 9;

export class Sound {
  constructor() {
    this.ctx = null;
    this.amp = [0, 0, 0];
    this.live = 0;
    this.last = {};
    this.level = 1.3;
    this.nextCall = 20;
  }
  start() {
    if (this.ctx) {
      this.ctx.resume();
      return;
    }
    const C = (this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' })),
      sr = C.sampleRate;
    const gain = (v) => {
        const g = C.createGain();
        g.gain.value = v;
        return g;
      },
      filt = (t, f, q = 0.7) => {
        const b = C.createBiquadFilter();
        b.type = t;
        b.frequency.value = f;
        b.Q.value = q;
        return b;
      };
    this.gain = gain;
    this.filt = filt;
    this.out = gain(0);
    const cp = C.createDynamicsCompressor();
    cp.threshold.value = -14;
    cp.ratio.value = 4;
    cp.attack.value = 0.004;
    this.mask = filt('lowpass', 20000, 0.5);
    this.out.connect(this.mask);
    this.mask.connect(cp);
    this.duck = gain(1); // steps back while music plays, see song.js
    cp.connect(this.duck).connect(C.destination);
    this.out.gain.setTargetAtTime(this.level, C.currentTime, 2.5);
    // open air between trunks: short, dark, sparse
    const L = (sr * 1.7) | 0,
      ir = C.createBuffer(2, L, sr);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < L; i++) {
        const t = i / L;
        lp += (Math.random() * 2 - 1 - lp) * lerp(0.55, 0.05, Math.sqrt(t));
        d[i] = lp * Math.pow(1 - t, 3.2) * (i < sr * 0.018 ? 0 : 1);
      }
    }
    this.rev = C.createConvolver();
    this.rev.buffer = ir;
    const rg = gain(0.5);
    this.rev.connect(rg);
    rg.connect(this.out);
    const nb = (this.noise = C.createBuffer(1, sr * 7, sr)),
      nd = nb.getChannelData(0);
    let b0 = 0,
      b1 = 0,
      b2 = 0;
    for (let i = 0; i < nd.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.03;
      b1 = 0.96 * b1 + w * 0.09;
      b2 = 0.6 * b2 + w * 0.3;
      nd[i] = (b0 + b1 + b2 + w * 0.15) * 0.5;
    }
    for (let i = 0; i < 9000; i++) nd[i] = lerp(nd[nd.length - 9000 + i], nd[i], i / 9000);
    const loop = (rate) => {
      const s = C.createBufferSource();
      s.buffer = nb;
      s.loop = true;
      s.loopEnd = (nd.length - 9000) / sr;
      s.playbackRate.value = rate;
      s.start(0, Math.random() * 5);
      return s;
    };
    // The sea, built from what makes it sound: tumbling water (deep, turbulent), torn water (bright) and bubbles, thousands of them,
    // each a tiny ringing drop. Four stretches of shore, each driven by the very wave you see breaking there.
    const bake = (sec, fn) => {
      const n = (sr * sec) | 0,
        x = (sr * 0.4) | 0,
        raw = new Float32Array(n + x);
      fn(raw, n + x);
      let pk = 0;
      const b = C.createBuffer(1, n, sr),
        d = b.getChannelData(0);
      for (let i = 0; i < n; i++) {
        d[i] = i < x ? raw[i] * Math.sqrt(i / x) + raw[n + i] * Math.sqrt(1 - i / x) : raw[i];
        pk += d[i] * d[i];
      }
      pk = 0.16 / Math.sqrt(pk / n);
      for (let i = 0; i < n; i++) d[i] *= pk;
      return b;
    };
    const fizz = bake(9, (d, n) => {
      for (let k = 0; k < 15000; k++) {
        const at = (Math.random() * n) | 0,
          r = Math.random(),
          f = 420 * Math.pow(18, r * r * 0.55 + Math.random() * 0.45),
          len = Math.min((sr * 9) / f, sr * 0.02) | 0,
          a = (0.15 + Math.random() ** 4) * Math.pow(600 / f, 0.35),
          w = (6.28318 * f) / sr,
          up = 1 + (Math.random() * 0.12) / len;
        let ph = Math.random() * 6;
        for (let i = 0; i < len && at + i < n; i++) {
          ph += w * Math.pow(up, i);
          d[at + i] += Math.sin(ph) * a * Math.exp((-5 * i) / len) * Math.min(1, i / 12);
        }
      }
    });
    const roar = bake(13, (d, n) => {
      let b = 0,
        c = 0,
        m = 1,
        mt = 1;
      for (let i = 0; i < n; i++) {
        if (i % ((sr * 0.045) | 0) === 0) mt = 0.45 + Math.random() * 1.1;
        m += (mt - m) * 0.0009;
        const w = Math.random() * 2 - 1;
        b += (w - b) * 0.035;
        c += (b - c) * 0.1;
        d[i] = (c * 2.2 + b * 0.5 + w * 0.035) * m;
      }
    });
    const loopOf = (b, rate) => {
      const s = C.createBufferSource();
      s.buffer = b;
      s.loop = true;
      s.playbackRate.value = rate;
      s.start(0, Math.random() * b.duration);
      return s;
    };
    this.surf = [-24, -8, 7, 21].map((ox, k) => {
      const v = [1, 0.93, 1.06, 0.88][k],
        p = this.pan(true, 6, 1.1),
        air = filt('lowpass', 9000),
        body = gain(0),
        lp = filt('lowpass', 300, 0.4),
        tear = gain(0),
        bp = filt('bandpass', 1500, 0.35),
        fz = gain(0),
        fl = filt('highpass', 500, 0.4),
        run = gain(0),
        rf = filt('bandpass', 3800, 0.4);
      loopOf(roar, v).connect(lp).connect(body).connect(air);
      loopOf(roar, v * 1.9)
        .connect(bp)
        .connect(tear)
        .connect(air);
      const fs = loopOf(fizz, v);
      fs.connect(fl).connect(fz).connect(air);
      loop(1.2 * v)
        .connect(rf)
        .connect(run)
        .connect(air);
      air.connect(p.n);
      p.n.connect(this.out);
      return { ox, p, air, body, lp, tear, bp, fz, fs, fl, run, rf, e: 0, w: 0, i: null, armed: true, v };
    });
    // the brook: heard from wherever it is nearest, fuller where it falls over stones
    {
      const p = this.pan(true, 1.6, 1.25),
        g = gain(0),
        lo = filt('bandpass', 420, 0.7),
        hi = filt('bandpass', 1500, 0.8),
        a = gain(0.55),
        b = gain(0.35),
        c = gain(0.5),
        hp = filt('highpass', 900, 0.5);
      loop(0.7).connect(lo).connect(a).connect(g);
      loop(1.1).connect(hi).connect(b).connect(g);
      loopOf(fizz, 0.62).connect(hp).connect(c).connect(g);
      g.connect(p.n);
      p.n.connect(this.out);
      this.brook = { p, g, hi, b, x: 0, z: 0, f: 0 };
    }
    // the falls: a deep body you feel first, the tearing of the veil, and fizz where it lands. Always the same place; the canyon carries it far
    {
      const p = this.pan(true, 3.2, 1.25),
        g = gain(0),
        lo = filt('lowpass', 260, 0.4),
        mid = filt('bandpass', 950, 0.35),
        hp = filt('highpass', 1800, 0.4),
        a = gain(0.95),
        b = gain(0.42),
        c = gain(0.3);
      loopOf(roar, 0.8).connect(lo).connect(a).connect(g);
      loop(0.9).connect(mid).connect(b).connect(g);
      loopOf(fizz, 1.05).connect(hp).connect(c).connect(g);
      g.connect(p.n);
      p.n.connect(this.out);
      this.falls = { p, g };
    }
    // under water: a low hush, and the crackle of small things
    {
      const lo = filt('lowpass', 210, 0.5),
        hi = filt('bandpass', 700, 0.5),
        a = gain(0.55),
        b = gain(0.1);
      this.deepG = gain(0);
      loopOf(roar, 0.42).connect(lo).connect(a).connect(this.deepG);
      loopOf(fizz, 0.38).connect(hi).connect(b).connect(this.deepG);
      this.deepG.connect(cp);
    }
    // the whole coast, far off and never silent
    this.farG = gain(0);
    const far = filt('lowpass', 420, 0.3);
    loopOf(roar, 0.55).connect(far).connect(this.farG).connect(this.out);
    // the air: one breath of wind in the crowns, mostly absent
    const wd = loop(0.5);
    this.wf = filt('bandpass', 360, 0.8);
    this.wg = gain(0);
    wd.connect(this.wf).connect(this.wg).connect(this.out);
    // insects: a thin, far shimmer from the wood behind the beach; it stops when you move or touch something
    const len = (sr * 5) | 0,
      ib = C.createBuffer(1, len, sr),
      id = ib.getChannelData(0);
    for (let v = 0; v < 5; v++) {
      const f = 3900 + v * 230,
        rate = [11, 13, 9, 14, 12][v],
        sing = 0.25 + v * 0.13;
      for (let i = 0; i < len; i++) {
        const t = i / sr,
          k = Math.max(0, Math.sin(6.28318 * rate * t)),
          ph = ((t / 5) * ((v % 2) + 1) + sing) % 1,
          on = Math.max(0, Math.sin(ph * 6.28318));
        id[i] += Math.sin(((6.28318 * Math.round(f * 5)) / 5) * t) * k * k * on * 0.2;
      }
    }
    const is = C.createBufferSource();
    is.buffer = ib;
    is.loop = true;
    this.ig = gain(0);
    this.ip = this.pan(true, 8, 1);
    is.connect(this.ig).connect(this.ip.n);
    this.ip.n.connect(this.out);
    is.start();
    // the other hearing (see trip.js). Nothing here plays a tune: it is moving air, ringing in hollow things that stand around you,
    // plus a much larger room and a long echo for every sound that was already in the wood
    const L2 = (sr * 5.5) | 0,
      big = C.createBuffer(2, L2, sr);
    for (let c = 0; c < 2; c++) {
      const d = big.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < L2; i++) {
        const t = i / L2;
        lp += (Math.random() * 2 - 1 - lp) * lerp(0.42, 0.025, Math.sqrt(t));
        d[i] = lp * Math.pow(1 - t, 2.4) * Math.min(1, i / (sr * 0.09));
      }
    }
    this.hall = C.createConvolver();
    this.hall.buffer = big;
    this.hallIn = gain(0);
    this.hallOut = gain(0.8);
    this.hall.connect(this.hallOut);
    this.dl = C.createDelay(2);
    this.dl.delayTime.value = 0.74;
    this.fbk = gain(0);
    const dlp = filt('lowpass', 1500, 0.3);
    this.dl.connect(dlp);
    dlp.connect(this.fbk);
    this.fbk.connect(this.dl);
    dlp.connect(this.hallIn);
    this.surfOut = gain(0);
    for (const s of this.surf) s.air.connect(this.surfOut);
    this.surfOut.connect(this.hallIn);
    this.igHall = gain(0);
    this.ig.connect(this.igHall);
    this.igHall.connect(this.hallIn);
    this.igHall.connect(this.dl);
    this.insects = is;
    this.hollow = [55, 82.4, 110.6, 138.9, 193.2, 247.7].map((f, i) => {
      const n = loop(0.45 + 0.13 * i),
        p = this.pan(true, 5, 0.7),
        g = gain(0),
        bs = [1, 2.003, 3.01].map((k, j) => {
          const b = filt('bandpass', f * k, 38 + 22 * j),
            a = gain([1, 0.42, 0.16][j] * 5);
          n.connect(b);
          b.connect(a);
          a.connect(g);
          return b;
        });
      g.connect(p.n);
      p.n.connect(this.out);
      const w = gain(0.5);
      g.connect(w);
      w.connect(this.hallIn);
      return { f, p, g, bs, a: (i / 6) * 6.283 + 0.4, d: 5 + ((i * 2.7) % 6) };
    });
    this.an = C.createAnalyser();
    this.an.fftSize = 512;
    this.anb = new Float32Array(512);
    this.out.connect(this.an);
    this.loud = 0;
    this.hallOn = false;
    this.ready = true;
  }
  // your ears go under: the world above is only a murmur
  sink(on) {
    this.under = on;
    if (!this.ready) return;
    const T = this.ctx.currentTime;
    this.mask.frequency.setTargetAtTime(on ? 380 : 20000, T, on ? 0.05 : 0.12);
    this.deepG.gain.setTargetAtTime(on ? 0.5 : 0, T, 0.25);
  }
  toggle() {
    this.level = this.level > 0.7 ? 0.5 : this.level > 0.1 ? 0 : 1.3;
    if (this.ctx) this.out.gain.setTargetAtTime(this.level, this.ctx.currentTime, 0.15);
  }
  pan(hrtf, ref = 1.6, roll = 1.2) {
    const n = this.ctx.createPanner();
    n.panningModel = hrtf && !this.light ? 'HRTF' : 'equalpower';
    n.distanceModel = 'inverse';
    n.refDistance = ref;
    n.rolloffFactor = roll;
    return { n };
  }
  setPan(p, x, y, z) {
    const n = p.n;
    if (n.positionX) {
      n.positionX.value = x;
      n.positionY.value = y;
      n.positionZ.value = z;
    } else n.setPosition(x, y, z);
  }
  frame(t, dt, head, f, u, st) {
    if (!this.ready) return;
    const C = this.ctx,
      l = C.listener,
      T = C.currentTime;
    if (l.positionX) {
      l.positionX.value = head.x;
      l.positionY.value = head.y;
      l.positionZ.value = head.z;
      l.forwardX.value = f.x;
      l.forwardY.value = f.y;
      l.forwardZ.value = f.z;
      l.upX.value = u.x;
      l.upY.value = u.y;
      l.upZ.value = u.z;
    } else {
      l.setPosition(head.x, head.y, head.z);
      l.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z);
    }
    const inland = Math.max(0, head.z - shoreZ(clamp(head.x, -40, 40)));
    this.farG.gain.setTargetAtTime(0.035 + 0.012 * Math.sin(t * 0.11) + 0.01 * Math.sin(t * 0.047 + 1), T, 1);
    if (st.brook) {
      const q = st.brook,
        w = this.brook,
        k = 1 - Math.exp(-dt * 1.5);
      w.x = Math.abs(w.x - q.x) > 12 ? q.x : lerp(w.x, q.x, k);
      w.z = Math.abs(w.z - q.z) > 12 ? q.z : lerp(w.z, q.z, k);
      w.f = lerp(w.f, q.f, k);
      this.setPan(w.p, w.x, q.y, w.z);
      w.g.gain.setTargetAtTime(
        q.d > 30 ? 0 : (0.16 + 0.2 * w.f) * (1 + 0.12 * Math.sin(t * 0.7) + 0.1 * Math.sin(t * 1.9 + 2)),
        T,
        0.5,
      );
      w.hi.frequency.setTargetAtTime(1300 + 700 * w.f + 180 * Math.sin(t * 0.43), T, 0.4);
      w.b.gain.setTargetAtTime(0.2 + 0.5 * w.f, T, 0.5);
    }
    // the nearest of them
    if (st.falls?.length) {
      const far = (o) => Math.hypot(o.x - head.x, o.z - head.z),
        q = st.falls.reduce((a, b) => (far(b) < far(a) ? b : a));
      this.setPan(this.falls.p, q.x, q.y + 1, q.z);
      this.falls.g.gain.setTargetAtTime(
        far(q) > 75 ? 0 : (0.2 + 0.035 * q.big) * (1 + 0.06 * Math.sin(t * 0.9) + 0.05 * Math.sin(t * 2.3)),
        T,
        0.8,
      );
    }
    for (const s of this.surf) {
      const x = clamp(head.x, -40, 40) + s.ox;
      let e = 0,
        at = 6;
      for (const d of [2.5, 4, 5.5, 7.5, 10, 13]) {
        const q = surfJS(x, d, t).foam;
        if (q > e) {
          e = q;
          at = d;
        }
      }
      e = Math.min(1.1, e);
      const w = swashJS(x, t),
        rise = w.y - s.w;
      s.w = w.y;
      s.e = e > s.e ? lerp(s.e, e, 1 - Math.exp(-dt * 11)) : lerp(s.e, e, 1 - Math.exp(-dt * 2.2));
      const b = s.e,
        h = h11(w.i * 3.1 + s.ox),
        up = clamp((rise / Math.max(dt, 0.004)) * 2.6, 0, 1),
        dn = clamp((-rise / Math.max(dt, 0.004)) * 9, 0, 1) * clamp(w.y * 7, 0, 1);
      this.setPan(s.p, x, 0, shoreZ(x) - at * 0.8);
      s.air.frequency.setTargetAtTime(1200 + 9000 / (1 + inland * 0.1), T, 0.3);
      const to = (g, v, k) => g.setTargetAtTime(v, T, k);
      to(s.body.gain, 0.03 + 1.15 * b * b, 0.07);
      to(s.lp.frequency, 190 + (900 + 700 * h) * b, 0.1); // weight of the falling water
      to(s.tear.gain, 2.6 * Math.pow(b, 1.9), 0.05);
      to(s.bp.frequency, 700 + 1500 * b * (0.7 + 0.6 * h), 0.12); // the crest tearing open
      to(s.fz.gain, 0.012 + 1.25 * Math.pow(b, 1.25) + 0.75 * up + 0.42 * dn, b > 0.5 ? 0.12 : 0.55);
      to(s.fl.frequency, 350 + 900 * dn + 500 * (1 - b), 0.3); // foam settling, longer than the crash
      to(s.run.gain, 1.0 * up * (0.45 + w.y * 3) + 0.12 * dn, 0.14);
      to(s.rf.frequency, 2600 + 2200 * up - 900 * dn, 0.25); // the sheet climbing the sand, then drawing back
      if (s.i !== w.i) {
        s.i = w.i;
        const r = s.v * (0.9 + 0.22 * h11(w.i * 5.7 + s.ox));
        s.fs.playbackRate.setTargetAtTime(r, T, 1.2);
      }
      if (b > 0.62 && s.armed) {
        s.armed = false;
        const o = C.createOscillator(),
          g = C.createGain(),
          f0 = 62 + 26 * h;
        o.frequency.setValueAtTime(f0, T);
        o.frequency.exponentialRampToValueAtTime(f0 * 0.55, T + 0.5);
        g.gain.setValueAtTime(0, T);
        g.gain.linearRampToValueAtTime(0.2 * b, T + 0.05);
        g.gain.exponentialRampToValueAtTime(1e-4, T + 0.7);
        o.connect(g).connect(s.air);
        o.start(T);
        o.stop(T + 0.75);
        o.onended = () => g.disconnect();
      } // the thud when a lip lands
      if (b < 0.25) s.armed = true;
    }
    const k = st.trip || 0,
      on = k > 0.002;
    if (on !== this.hallOn) {
      this.hallOn = on;
      on
        ? (this.hallIn.connect(this.hall), this.hallOut.connect(this.out))
        : (this.hallIn.disconnect(), this.hallOut.disconnect());
    }
    if (on || this.wasOn) {
      this.wasOn = on;
      const q = st.leaving ? 0.25 : 1.2;
      this.hallIn.gain.setTargetAtTime(on ? 0.75 * Math.sqrt(k) : 0, T, q);
      this.fbk.gain.setTargetAtTime(on ? 0.58 * k : 0, T, q);
      this.surfOut.gain.setTargetAtTime(0.2 * k, T, q);
      this.igHall.gain.setTargetAtTime(0.5 * k, T, q);
      this.insects.playbackRate.setTargetAtTime(1 - 0.62 * k, T, st.leaving ? 0.5 : 6);
      this.hollow.forEach((h, i) => {
        const sw = Math.pow(0.5 + 0.5 * Math.sin(t * (0.043 + 0.011 * i) + i * 2.1), 2),
          hb = st.heart(h.d);
        h.g.gain.setTargetAtTime(on ? (k * (0.022 + 0.075 * sw) * (0.45 + 0.75 * hb)) / (1 + i * 0.18) : 0, T, q * 0.8);
        const dr = 1 + 0.014 * Math.sin(t * 0.031 + i * 1.9);
        h.bs.forEach((b, j) => b.frequency.setTargetAtTime(h.f * [1, 2.003, 3.01][j] * dr, T, 2));
        const a = h.a + t * 0.006;
        this.setPan(h.p, head.x + Math.cos(a) * h.d, 1.2 + (i % 3) * 2.2, head.z + Math.sin(a) * h.d);
      });
      this.an.getFloatTimeDomainData(this.anb);
      let e = 0;
      for (const v of this.anb) e += v * v;
      e = clamp((Math.sqrt(e / 512) * 5) / Math.max(this.level, 0.2), 0, 1);
      this.loud += (e - this.loud) * (1 - Math.exp(-dt / (e > this.loud ? 0.35 : 1.1)));
    } else this.loud = 0;
    const br = k * 0.5 + Math.max(0, Math.sin(t * 0.071) + 0.5 * Math.sin(t * 0.19 + 2) - 0.55);
    this.wg.gain.setTargetAtTime(br * 0.05, T, 1);
    this.wf.frequency.setTargetAtTime(300 + br * 220, T, 1);
    this.setPan(this.ip, head.x * 0.6 + 9, 1, Math.max(head.z, 0) + 16);
    this.ig.gain.setTargetAtTime(0.035 * st.quiet, T, st.quiet < 0.5 ? 0.3 : 4);
    // once in a while, far off, something small calls, and only if you have been still
    this.nextCall -= dt * (st.still > 0.5 ? 1 : 0.15);
    if (this.nextCall < 0) {
      this.nextCall = 26 + Math.random() * 50;
      const a = Math.random() * 6.28,
        d = 14 + Math.random() * 12,
        x = head.x + Math.cos(a) * d,
        w = Math.random(),
        k = w < 0.34 ? 'owl' : w < 0.62 ? 'creak' : w < 0.84 ? 'leaf' : 'chirp';
      this.play(
        k,
        0.5,
        { x, y: 1 + Math.random() * 4, z: Math.max(head.z + Math.abs(Math.sin(a)) * d, shoreZ(x) + 14) }, // it lives in the wood: from far out at sea you hear it far off
        k === 'owl' ? 1.3 : k === 'creak' ? 0.8 : 0.5,
      );
    }
  }
  // one cause, one sound. at: seconds from now on the audio clock
  play(kind, hue, pos, vel = 0.5, oct = 0, at = 0) {
    if (!this.ready || this.level < 0.01 || this.live >= VOICES) return;
    const C = this.ctx,
      T = C.currentTime + 0.005 + at;
    if (T - (this.last[kind] ?? -99) < (GAP[kind] ?? 0.1)) return;
    this.last[kind] = T;
    const g = this.gain(vel * (kind === 'splash' ? 1.2 : 2.2)),
      p = this.pan(this.live < 4),
      wet = this.gain(0.35);
    this.setPan(p, pos.x, pos.y, pos.z);
    g.connect(p.n);
    p.n.connect(this.out);
    p.n.connect(wet);
    wet.connect(this.rev);
    if (this.hallOn) {
      wet.connect(this.dl);
      wet.connect(this.hallIn);
    }
    let end = 0.5;
    const vary = 1 + (Math.random() - 0.5) * 0.025,
      f = freqOf(hue, oct) * vary;
    const env = (a, at_, d) => {
      const e = C.createGain();
      e.gain.setValueAtTime(0, T);
      e.gain.linearRampToValueAtTime(a, T + at_);
      e.gain.exponentialRampToValueAtTime(1e-4, T + at_ + d);
      e.connect(g);
      end = Math.max(end, at_ + d);
      return e;
    };
    const tone = (fr, a, at_, d, type = 'sine') => {
      const o = C.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(fr, T);
      o.connect(env(a, at_, d));
      o.start(T);
      o.stop(T + at_ + d + 0.05);
      return o;
    };
    const hush = (type, fr, q, a, at_, d, to) => {
      const n = C.createBufferSource();
      n.buffer = this.noise;
      const b = this.filt(type, fr, q);
      if (to) {
        b.frequency.setValueAtTime(fr, T);
        b.frequency.exponentialRampToValueAtTime(to, T + at_ + d);
      }
      n.connect(b).connect(env(a, at_, d));
      n.start(T, Math.random() * 3, at_ + d + 0.1);
    };
    const after_ = (d) => {
      for (let i = 1; i < 4; i++) {
        const n = C.createBufferSource(),
          e = C.createGain(),
          b = this.filt('bandpass', 700 - i * 90, 0.8),
          s = T + d * i;
        n.buffer = this.noise;
        e.gain.setValueAtTime(0, s);
        e.gain.linearRampToValueAtTime(0.16 - i * 0.03, s + 0.012);
        e.gain.exponentialRampToValueAtTime(1e-4, s + 0.09);
        n.connect(b);
        b.connect(e);
        e.connect(g);
        n.start(s, Math.random() * 3, 0.12);
      }
      end = 1;
    };
    switch (kind) {
      case 'cap':
        tone(f, 0.2, 0.006, 0.42).frequency.exponentialRampToValueAtTime(f * 0.97, T + 0.3);
        tone(f * 2.71, 0.035, 0.003, 0.1);
        hush('lowpass', 700, 0.5, 0.1, 0.003, 0.05);
        break; // a fingertip on wet flesh
      case 'wood':
        tone(82 * vary, 0.34, 0.004, 0.16).frequency.exponentialRampToValueAtTime(58, T + 0.15);
        tone(231 * vary, 0.1, 0.002, 0.07);
        hush('bandpass', 900, 1.2, 0.22, 0.002, 0.045);
        break; // a palm on a trunk
      case 'leaf':
        hush('bandpass', 2300, 0.5, 0.16, 0.25, 1.3, 1300);
        hush('highpass', 4200, 0.5, 0.03, 0.35, 1.0);
        break; // the crown stirs
      case 'drop': {
        const o = tone(f * 0.8, 0.22, 0.004, 0.16);
        o.frequency.exponentialRampToValueAtTime(f * 1.7, T + 0.09);
        hush('bandpass', 1500, 0.8, 0.06, 0.003, 0.06);
        break;
      }
      case 'step':
        hush('lowpass', 420, 0.6, 0.34, 0.012, 0.1);
        hush('bandpass', 1900, 0.6, 0.06, 0.03, 0.11);
        break; // moss, and a few dry leaves
      case 'sand':
        hush('lowpass', 900, 0.5, 0.22, 0.02, 0.16, 380);
        hush('highpass', 3500, 0.5, 0.02, 0.03, 0.12);
        break;
      case 'wet':
        hush('lowpass', 700, 0.6, 0.22, 0.02, 0.14, 260);
        tone(300 * vary, 0.05, 0.005, 0.07).frequency.exponentialRampToValueAtTime(520, T + 0.06);
        break;
      case 'owl':
        for (const [d, l, q] of [
          [0, 0.28, 0.9],
          [0.62, 0.16, 0.6],
          [0.86, 0.16, 0.65],
          [1.12, 0.55, 1],
        ]) {
          const o = C.createOscillator(),
            e = C.createGain(),
            b = 340 * vary;
          o.frequency.setValueAtTime(b * 0.94, T + d);
          o.frequency.linearRampToValueAtTime(b, T + d + 0.06);
          o.frequency.linearRampToValueAtTime(b * 0.92, T + d + l);
          e.gain.setValueAtTime(0, T + d);
          e.gain.linearRampToValueAtTime(0.3 * q, T + d + 0.06);
          e.gain.linearRampToValueAtTime(0.24 * q, T + d + l * 0.6);
          e.gain.linearRampToValueAtTime(0, T + d + l);
          o.connect(e).connect(g);
          o.start(T + d);
          o.stop(T + d + l + 0.02);
        }
        wet.gain.value = 1.1;
        end = 2.2;
        break;
      case 'creak': {
        const o = tone(74 * vary, 0.1, 0.25, 0.9, 'sawtooth'),
          b = 74 * vary;
        for (let i = 1; i < 12; i++)
          o.frequency.linearRampToValueAtTime(b * (1 + 0.22 * Math.sin(i * 1.7) + Math.random() * 0.12), T + i * 0.1);
        p.n.disconnect();
        const f1 = this.filt('bandpass', 620, 4);
        p.n.connect(f1);
        f1.connect(this.out);
        f1.connect(wet);
        break;
      } // a limb leaning on its neighbour
      case 'splash':
        hush('lowpass', 2600, 0.5, 0.8, 0.06, 2.2, 300);
        hush('highpass', 3000, 0.5, 0.08, 0.12, 1.2);
        break;
      case 'wing':
        hush('lowpass', 640, 0.5, 0.15, 0.05, 0.13, 300);
        hush('bandpass', 1700, 0.6, 0.02, 0.04, 0.08);
        break; // air pushed aside by feathers
      case 'stroke':
        hush('lowpass', 900, 0.5, 0.26, 0.16, 0.55, 260);
        break;
      case 'plunge':
        hush('lowpass', 1500, 0.5, 0.5, 0.03, 0.7, 240);
        hush('highpass', 2600, 0.5, 0.05, 0.02, 0.35);
        break;
      case 'puff':
        hush('bandpass', 620, 0.7, 0.3, 0.05, 0.45, 260);
        break;
      case 'pick':
        hush('lowpass', 1100, 0.7, 0.2, 0.004, 0.05);
        tone(190 * vary, 0.1, 0.004, 0.08).frequency.exponentialRampToValueAtTime(120, T + 0.08);
        break;
      case 'eat':
        hush('bandpass', 820, 0.7, 0.2, 0.01, 0.07);
        after_(0.22);
        break;
      case 'breath':
        hush('bandpass', 480, 1.1, 0.26, 0.7, 1.5, 300);
        break; // light gathering in the hand
      case 'pod':
        hush('bandpass', 340, 0.8, 0.3, 0.5, 1.6, 760);
        tone(f * 0.5, 0.07, 0.5, 1.6);
        break; // petals loosen
      case 'chirp': {
        const o = tone(1900, 0.035, 0.02, 0.16);
        o.frequency.linearRampToValueAtTime(1500, T + 0.16);
        break;
      }
    }
    this.live++;
    setTimeout(
      () => {
        this.live--;
        g.disconnect();
        p.n.disconnect();
        wet.disconnect();
      },
      (end + at + 0.4) * 1000,
    );
  }
}
