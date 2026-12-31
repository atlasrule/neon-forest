import { ask } from './load.js';
// ?real=1 on a computer: one piece of music for the trip, from the first note to the last. Eat a trip mushroom and it plays; how strong the trip is, its heartbeat
// and its colours are read off the music's own clock, never off the game's, which is held back whenever a frame takes long.   ?music=0 : trips without it, as in the default mode
// ?song=44 : it begins at 44 s as soon as you walk in. With ?bench=1 there is no sound, and its clock follows the frames
// 120 beats a minute: a beat is .5 s, a bar 2 s, a chord 4 s. Every time below lies on that grid; nothing listens to the sound itself.
export const SONG = {
  file: 'music/mushroom_full.flac',
  // the sound
  gain: 0.4,
  parts: [
    [0, 147],
    [144, 32],
    [176, 32],
  ], // starts at, how much of the file from its beginning: the whole piece, then its opening twice more to come home
  join: 0.02, // how long one part takes to hand over to the next
  out: [200, 208], // fades away; the second is the end of everything
  leave: 1, // Q or Esc: gone in this time
  lead: 0.1, // all is laid out this far ahead
  wait: 2, // not ready so long after the bite: a trip without music
  calm: 3, // the file is fetched once no frame has taken longer than .04 s for so long
  limit: { threshold: -3, knee: 0, ratio: 20, attack: 0.003, release: 0.25 },
  makeup: 1.2176, // what a browser's compressor with these numbers adds of its own accord. It is taken out again
  duck: [-18, 1, 2], // everything else in the wood: dB, eased in and out (time constants, s)
  // how strong the trip is, by the second
  level: [
    [0, 0],
    [16, 0.25],
    [32, 0.45],
    [47, 0.85],
    [48, 0.75], // a breath
    [48.5, 1],
    [112, 1],
    [144, 0.4],
    [160, 0.25],
    [200, 0.15],
    [208, 0],
  ],
  // start, strength, m/s, how far (m), how long it takes to fade (s)
  waves: [
    [48, 1, 12, 70, 3],
    ...[52, 56, 60, 64, 68, 72, 76].map((t) => [t, 0.7, 10, 60, 2]),
    ...[80, 88, 96, 104].map((t) => [t, 0.6, 7, 60, 3]),
    ...[112, 120].map((t) => [t, 0.35, 5, 40, 4]),
    [128, 0.2, 3, 30, 6],
  ],
  rise: 0.5, // how long the light of a wave takes to come
  hold: [47, 146, 8], // the camera's exposure stays as it is from .. to, or it would dim what the waves brighten; and takes so long to be itself again
  // how much of the wood the patterns cover once the trip lets go. By its strength alone they would be gone before the last part begins
  cover: [
    [112, 1],
    [144, 0.7],
    [200, 0.4],
    [208, 0],
  ],
  slow: [144, 176, 0.25], // the patterns slow down from .. to, and this much of their pace is left
  peak: 0.2, // what a wave of strength 1 adds to a full trip
  // the heartbeat: from when on, one every so many seconds
  beats: [
    [0, 8],
    [48, 4],
    [80, 8],
  ],
  // the soft thump at the start of every bar, on plants near you: from, to, every, how strong (1: like the heartbeat), how near (m)
  thump: { from: 16, to: 48, every: 2, k: 0.35, near: 4 },
  // the mushrooms take every kick of the drum: they swell, and glow brighter. From, to, how far into the bar, how strong
  kicks: [
    [16, 48, 0, 0.6],
    [48, 112, 0, 1],
    [48, 112, 5 / 6, 0.85], // the second one is swung
    [112, 144, 0, 0.8],
    [160, 176, 0, 0.35],
    [192, 208, 0, 0.35],
  ],
  // brightest on the kick itself; glow, grow: how much more light, how much wider. bloom: where amount and width in the menu go at a full kick, if they are not further already
  kick: { rise: 0.07, fall: 0.5, glow: 0.9, grow: 0.12, bloom: [0.285, 0.75] },
  spores: { from: 7, each: 8, near: 12, size: 0.05, life: 4, rise: 0.12 }, // and so many mushrooms before you, no further than that (m), let go of so many spores; how big (m), how long they last (s), how fast they are drawn up (m/s²)
  // one hue for each chord, in those of pal(): Dmaj7 amber, Bmaj7 magenta, Gmaj7 green, F#maj7 blue. lean: how far the colours go there
  chords: { hues: [0.83, 0.17, 0.67, 0.33], every: 4, blend: 1, lean: 0.4 },
};

const ease = (a, b, x) => {
    x = Math.min(Math.max((x - a) / (b - a), 0), 1);
    return x * x * (3 - 2 * x);
  },
  // straight from point to point
  along = (P, t) => {
    const i = P.findIndex((p) => p[0] > t);
    if (i < 1) return P[i ? P.length - 1 : 0][1];
    const [a, b] = [P[i - 1], P[i]];
    return a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]);
  };
// The same without corners, and never higher or lower than the points themselves (Fritsch and Carlson): it is level wherever they turn, and at both ends
function curve(P) {
  const d = P.slice(1).map((p, i) => (p[1] - P[i][1]) / (p[0] - P[i][0])),
    m = P.map((p, i) => {
      if (!i || i === d.length || d[i - 1] * d[i] <= 0) return 0;
      const a = p[0] - P[i - 1][0],
        b = P[i + 1][0] - p[0];
      return (3 * (a + b)) / ((2 * b + a) / d[i - 1] + (b + 2 * a) / d[i]);
    });
  return (t) => {
    const i = P.findIndex((p) => p[0] > t);
    if (i < 1) return P[i ? P.length - 1 : 0][1];
    const [x0, y0] = P[i - 1],
      [x1, y1] = P[i],
      h = x1 - x0,
      s = (t - x0) / h,
      r = 1 - s;
    return y0 * (1 + 2 * s) * r * r + y1 * (1 + 2 * r) * s * s + h * s * r * (m[i - 1] * r - m[i] * s);
  };
}
const level = curve(SONG.level),
  cover = curve(SONG.cover);

export class Song {
  // mute: only the clock, see bench.js
  constructor(sound, trip, mute) {
    Object.assign(this, { sound, trip, mute, want: true, here: false, bad: false, smooth: 0, t: 0 });
    this.volume = SONG.gain;
    this.full = sound.level; // as loud as the key M lets it be
    this.t0 = this.gone = this.wait = null; // when it began and when it was broken off, on the clock of the sound; a bite that waits for the music
    this.playing = [];
    this.sent = []; // which wave each of the four places holds
  }
  get on() {
    return this.t0 !== null;
  }
  get busy() {
    return this.on || !!this.wait;
  }
  // ---------- the file ----------
  fetch() {
    return (this.file ||= ask(SONG.file).then((r) => {
      if (!r.ok) throw Error(SONG.file + ' ' + r.status);
      return r.arrayBuffer();
    }));
  }
  // 55 MB once unpacked, so not before you come near a mushroom, and only once
  load() {
    this.loading ||= this.fetch()
      .then((b) => this.sound.ctx.decodeAudioData(b))
      .then((b) => (this.buf = b))
      .catch((e) => {
        this.bad = true;
        console.warn('No music for the trips:', e.message);
      })
      .finally(() => (this.file = true));
  }
  // ---------- playing ----------
  // the switch in the menu
  turn(on) {
    this.want = on;
    if (!on) this.leave();
  }
  // true: the music takes care of this bite
  eat(p) {
    if (this.busy) return true;
    if (!this.want || !this.here || this.bad || this.trip.on) return false; // a trip without music already runs: it goes on as it began
    this.wait = { p: p.clone(), till: performance.now() + SONG.wait * 1000 };
    this.load();
    return true;
  }
  // not eaten but asked for in the address: from there, once it can be heard
  ask(from) {
    if (!this.want || this.busy || !(from >= 0 && from < SONG.out[1])) return;
    this.wait = { from, till: Infinity };
    if (!this.mute) this.load();
  }
  // for the benchmark
  again(from) {
    if (this.on) this.t0 = null;
    this.ask(from);
  }
  // from: where in the piece
  start(p, from = 0) {
    this.wait = null;
    this.sent = [];
    this.trip.age = 1e9; // a new trip, whatever was before
    this.trip.bite(p);
    this.t = from;
    if (this.mute) return (this.t0 = 0);
    const S = this.sound,
      C = S.ctx,
      at = C.currentTime + SONG.lead,
      line = (g, P) => {
        g.gain.setValueAtTime(along(P, from), at);
        for (const [t, v] of P) if (t > from) g.gain.linearRampToValueAtTime(v, this.t0 + t);
      };
    this.t0 = at - from;
    if (!this.vol) {
      // its own way out: through the compressor of the other sounds the music would make sea and wind pump
      const lim = C.createDynamicsCompressor();
      for (const k in SONG.limit) lim[k].value = SONG.limit[k];
      this.vol = S.gain((this.v = this.loud));
      this.mask = S.filt('lowpass', 20000, 0.5);
      this.vol.connect(this.mask).connect(lim).connect(C.destination);
    }
    this.fade = S.gain(1);
    this.fade.connect(this.vol);
    line(this.fade, [
      [SONG.out[0], 1],
      [SONG.out[1], 0],
    ]);
    for (const [a, len] of SONG.parts) {
      const b = Math.max(a, from),
        end = a + len;
      if (b + SONG.join > end) continue;
      const g = S.gain(0),
        s = C.createBufferSource();
      s.buffer = this.buf;
      s.connect(g).connect(this.fade);
      line(g, [
        [b, 0],
        [b + SONG.join, 1],
        [end, 1],
        [end + SONG.join, 0],
      ]);
      s.start(this.t0 + b, b - a);
      s.stop(this.t0 + end + SONG.join);
      this.playing.push(s);
    }
  }
  leave() {
    this.wait = null;
    if (!this.on || this.gone !== null) return;
    const T = this.sound.ctx.currentTime,
      g = this.fade.gain;
    this.gone = T - this.t0;
    g.cancelScheduledValues(T);
    g.setValueAtTime(
      along(
        [
          [SONG.out[0], 1],
          [SONG.out[1], 0],
        ],
        this.gone,
      ),
      T,
    );
    g.linearRampToValueAtTime(0, T + SONG.leave);
  }
  stop() {
    for (const s of this.playing) {
      s.stop();
      s.disconnect();
    }
    this.playing = [];
    this.fade?.disconnect();
    this.fade = null;
    this.t0 = this.gone = this.wait = null;
    this.hush(false);
  }
  get loud() {
    return (this.volume * this.sound.level) / this.full / SONG.makeup;
  }
  // the rest of the wood steps back a little
  hush(on) {
    if (on === !!this.hushed || this.mute) return;
    this.hushed = on;
    const [dB, a, b] = SONG.duck;
    this.sound.duck.gain.setTargetAtTime(on ? 10 ** (dB / 20) : 1, this.sound.ctx.currentTime, on ? a : b);
  }
  // Once a frame, before the trip. here: walking at a computer, near: a trip mushroom is close, head: where you are
  frame(raw, here, near, head) {
    const S = this.sound,
      C = S.ctx;
    this.here = here && (S.ready || this.mute);
    if (!this.here) return this.busy && this.stop();
    this.head = head;
    if (this.mute) {
      if (this.wait) this.start(head, this.wait.from);
      else if (this.on && (this.t += raw) >= SONG.out[1]) this.stop();
      return;
    }
    this.smooth = raw < 0.04 ? this.smooth + raw : 0;
    if (this.want && !this.file && this.smooth > SONG.calm) this.fetch().catch(() => {}); // load() tells
    if (this.want && this.file && near) this.load();
    if (this.wait) {
      const { p = head, from, till } = this.wait;
      if (this.buf && C.state === 'running') this.start(p, from);
      else if (this.bad || performance.now() > till) {
        this.wait = null;
        this.trip.bite(p);
      }
    }
    if (!this.on) return;
    this.t = C.currentTime - this.t0 - (C.outputLatency || 0); // what is heard now, also with slow headphones
    if (this.t >= SONG.out[1] || (this.gone !== null && this.t >= this.gone + SONG.leave)) return this.stop();
    this.hush(this.gone === null && this.t < SONG.out[0]);
    // the key M and the water, as for all other sounds
    if (this.v !== this.loud) this.vol.gain.setTargetAtTime((this.v = this.loud), C.currentTime, 0.15);
    if (this.deep !== !!S.under) {
      this.deep = !!S.under;
      this.mask.frequency.setTargetAtTime(this.deep ? 380 : 20000, C.currentTime, this.deep ? 0.05 : 0.12);
    }
  }
  // ---------- what the trip reads ----------
  get level() {
    return level(this.t);
  }
  // 1, and down to 0 once it is broken off
  get stay() {
    return this.gone === null ? 1 : 1 - ease(this.gone, this.gone + SONG.leave, this.t);
  }
  get peak() {
    let k = 0;
    for (const [at, strong, , , fall] of SONG.waves) {
      const s = this.t - at;
      if (s > 0) k = Math.max(k, strong * ease(0, SONG.rise, s) * (1 - ease(SONG.rise, SONG.rise + fall, s)));
    }
    return k * SONG.peak;
  }
  // the waves on their way, into the four places the shaders look at. Never more than three at once, so neighbours never want the same
  sweep(at, from, strong, k) {
    strong.set(0, 0, 0, 0);
    SONG.waves.forEach(([t, s, speed, far, fall], i) => {
      const a = this.t - t;
      if (a <= 0 || a > far / speed + SONG.rise + fall) return;
      if (this.sent[i % 4] !== i) {
        this.sent[i % 4] = i;
        from[i % 4].set(this.head.x, this.head.z);
      }
      at[i % 4].set(a, speed, far, fall);
      strong.setComponent(i % 4, s * k);
    });
  }
  get cover() {
    return this.t < SONG.cover[0][0] ? 0 : cover(this.t);
  }
  // how many seconds the patterns are behind by now
  get lag() {
    const [a, b, left] = SONG.slow,
      x = Math.min(Math.max((this.t - a) / (b - a), 0), 1);
    return (1 - left) * ((b - a) * x * x * x * (1 - x / 2) + Math.max(this.t - b, 0)); // ease(), summed up
  }
  // 1 while the exposure has to stay as it is
  get hold() {
    const [a, b, back] = SONG.hold;
    return this.on ? ease(a - 0.5, a, this.t) * (1 - ease(b, b + back, this.t)) * this.stay : 0;
  }
  // whole numbers fall exactly on the first note of a chord
  get beat() {
    const B = SONG.beats;
    return B.reduce((n, [at, every], i) => {
      return i && this.t < at ? n : n + (Math.min(this.t, B[i + 1]?.[0] ?? Infinity) - at) / every;
    }, 0);
  }
  get thump() {
    const { from, to, every, k } = SONG.thump,
      x = 0.5 + 0.5 * Math.cos((6.28318531 * this.t) / every);
    return k * x * x * x * ease(from - every / 2, from, this.t) * (1 - ease(to - every / 2, to, this.t));
  }
  get kick() {
    const { rise, fall } = SONG.kick;
    let k = 0;
    for (const [from, to, into, strong] of SONG.kicks)
      for (const next of [0, 2]) {
        const at = Math.floor((this.t - into) / 2) * 2 + into + next,
          s = this.t - at;
        if (at >= from && at < to) k = Math.max(k, strong * (s < 0 ? ease(-rise, 0, s) : 1 - ease(0, fall, s)));
      }
    return k;
  }
  // true once for every kick, as it falls
  struck() {
    let last = -1;
    for (const [from, to, into] of SONG.kicks) {
      const at = Math.floor((this.t - into) / 2) * 2 + into;
      if (at >= from && at < to) last = Math.max(last, at);
    }
    if (last === this.hit) return false;
    this.hit = last;
    return last >= 0 && this.t - last < 0.1;
  }
  // the hue it comes from, the hue it goes to, and how far it has got
  get chord() {
    const { hues, every, blend } = SONG.chords,
      i = Math.max(Math.floor(this.t / every), 0);
    return [hues[(i + 3) % 4], hues[i % 4], ease(0, blend, this.t - i * every)];
  }
}
