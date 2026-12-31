// ?bench=1 : one fair measurement of this version, on a computer. A minute or so, by itself: do not touch anything meanwhile. Then: node perf.mjs bench
// The same five places, the same moment, the same size of picture (1920 x 1080), and no waiting for the screen: each frame is started
// as soon as the graphics chip has truly finished the one before, so what is measured is the work and not the screen's rhythm.
// Then once more with one kind of thing left out at a time. What that saves is what it costs; as it also uncovers what stood behind, the parts do not add up to the whole.
import { held, version } from './hud.js';
const q = new URLSearchParams(location.search),
  brief = q.get('bench') === 'quick'; // only to see that it works; its numbers mean nothing and are left out of the report
const PLACES = [
  ['shore', 0, 0, 0],
  ['clearing', 0, 10, Math.PI],
  ['pods', 6.6, 13, Math.PI],
  ['grove', -50, 75, Math.PI],
  ['deep wood', 15, 100, 0],
].slice(0, brief ? 1 : 5);
export const SIZE = [1920, 1080];
const [WARM, HOLD, PART, TURNS] = brief ? [1, 2, 1, 1] : [70, 90, 10, 3],
  r2 = (v) => +v.toFixed(2),
  // the average without the slowest tenth. Not the middle one: Safari's clock only tells whole milliseconds, and only an average sees between them
  mid = (a) => {
    const s = [...a].sort((x, y) => x - y).slice(0, Math.max(1, Math.ceil(a.length * 0.9)));
    return s.reduce((x, y) => x + y, 0) / s.length;
  },
  // the middle one, for a handful of numbers: too few to leave a tenth out, and one hiccup would spoil their average
  middle = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
// w: the page's handles (window.__w) · frame: its loop · parts: finds the kinds of things that can be left out · away: what is left out now
export async function bench({ w, frame, parts, away, lite }) {
  const gl = w.renderer.getContext(),
    px = new Uint8Array(4),
    load = performance.now() / 1000,
    card = document.createElement('pre');
  Object.assign(card.style, {
    position: 'fixed',
    zIndex: 5,
    left: '20px',
    top: '20px',
    margin: 0,
    padding: '16px 20px',
    maxHeight: '90vh',
    overflow: 'auto',
    borderRadius: '10px',
    background: 'rgba(3,7,16,.9)',
    color: '#dbe8fb',
    font: '14px/1.5 ui-monospace, Menlo, Consolas, monospace',
    userSelect: 'text',
  });
  document.body.append(card);
  let now = 0;
  // n frames, one by one. Every so often the browser gets a moment to show the picture; the frame after that is not counted
  const run = async (n) => {
    const ms = [],
      cpu = [];
    for (let i = 0; ms.length < n; i++) {
      const rest = i % 12 === 0;
      if (rest) await new Promise((r) => setTimeout(r, 0));
      const a = performance.now();
      frame((now += 1000 / 60));
      const b = performance.now();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // comes back only when everything has been drawn
      if (rest) continue;
      ms.push(performance.now() - a);
      cpu.push(b - a);
    }
    return { ms, cpu };
  };
  const stand = async ([, x, z, y]) => {
    w.go(x, z);
    w.look(y, -0.05);
    if (q.has('song')) w.song?.again(+q.get('song')); // ?real=1&song=50 : every place hears the same bars, and has the same waves running through it
    await run(WARM);
  };
  w.begin(false);
  const names = Object.keys(parts()),
    steps = PLACES.length * 3;
  let step = 0;
  const tell = (what) => {
    card.textContent = `Measuring ${Math.round((100 * step++) / steps)} %   ${what}\nPlease leave the page alone and in front.`;
  };
  // the whole round twice: how far the two differ says how far the numbers can be trusted
  const views = PLACES.map(([name]) => ({ name, ms: [], cpu: [], runs: [] }));
  for (let k = 0; k < 2; k++)
    for (const [i, p] of PLACES.entries()) {
      const v = views[i];
      tell(p[0]);
      await stand(p);
      const o = await run(HOLD);
      v.ms.push(...o.ms);
      v.cpu.push(...o.cpu);
      v.runs.push(mid(o.ms));
      v.ktri = Math.round(w.renderer.info.render.triangles / 1e3);
      v.calls = w.renderer.info.render.calls;
    }
  for (const [i, p] of PLACES.entries()) {
    tell(p[0] + ', part by part');
    await stand(p);
    const cost = Object.fromEntries(names.map((n) => [n, []]));
    // whole and without, turn about, so a chip that slows down as it warms favours neither
    for (let k = 0; k < TURNS; k++)
      for (const n of names) {
        const whole = mid((await run(PART)).ms);
        for (const o of parts()[n]) away.add(o);
        cost[n].push(whole - mid((await run(PART)).ms));
        away.clear();
      }
    views[i].parts = Object.fromEntries(names.map((n) => [n, r2(middle(cost[n]))]));
  }
  const x = gl.getExtension('WEBGL_debug_renderer_info'),
    out = {
      brief,
      flags: [...q]
        .filter(([k]) => !['bench', 'log', 'stats', 't'].includes(k))
        .map(([k, v]) => (v ? `${k}=${v}` : k))
        .join(' '),
      lite,
      width: w.renderer.domElement.width,
      height: w.renderer.domElement.height,
      gpu: x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : '',
      browser:
        navigator.userAgent.match(/(Edg|OPR|Firefox|Chrome|Version)\/\d+/)?.[0].replace('Version', 'Safari') || '',
      load: r2(load),
      memory: held(),
      views: views.map((v) => {
        const s = [...v.ms].sort((a, b) => a - b);
        return {
          name: v.name,
          ms: r2(mid(v.ms)),
          p95: r2(s[Math.floor(s.length * 0.95)]),
          cpu: r2(mid(v.cpu)),
          noise: r2(Math.abs(v.runs[0] - v.runs[1]) / 2),
          ktri: v.ktri,
          calls: v.calls,
          parts: v.parts,
        };
      }),
    };
  const sent = await fetch('/bench', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(out),
    })
      .then((r) => r.ok)
      .catch(() => false),
    v = await version(),
    all = out.views.reduce((a, b) => a + b.ms, 0) / out.views.length,
    row = (a) => a.map((t) => (typeof t === 'number' ? t.toFixed(2) : t).padStart(8)).join('');
  card.textContent = [
    `${v?.name || 'version unknown'}   ${out.flags}`,
    `${out.width} x ${out.height}   ${out.gpu}`,
    '',
    `average ${all.toFixed(2)} ms a frame, room for ${(1000 / all).toFixed(0)} fps`,
    '',
    'place'.padEnd(11) + row(['ms', '+-', 'code', ...names]),
    ...out.views.map((o) => o.name.padEnd(11) + row([o.ms, o.noise, o.cpu, ...names.map((n) => o.parts[n])])),
    '',
    `gpu memory ${out.memory.tex + out.memory.geo + out.memory.buffers} MB   loaded in ${out.load.toFixed(1)} s`,
    sent ? 'Saved. Compare versions with: node perf.mjs bench' : 'Not saved: this needs serve.mjs on this computer.',
  ].join('\n');
  window.__bench = out;
}
