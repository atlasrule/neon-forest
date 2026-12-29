// writes the forest exactly as it stands to work/: raw meshes, matrices and light groups
// needs a browser to drive: npm i playwright && npx playwright install chromium. CHROME=<path> uses another one
const { chromium } = require('playwright');
const fs = require('fs');
const E = process.env.CHROME || undefined;
fs.mkdirSync('work', { recursive: true });
(async () => {
  const b = await chromium.launch({
    executablePath: E,
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
  });
  const p = await b.newPage({ viewport: { width: 300, height: 200 } });
  p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.goto('http://localhost:' + (process.env.PORT || 8080) + '/?t=0&nobake=1&log=0&keep=1');
  await p.waitForSelector('#ui.ready', { timeout: 60000 });
  const r = await p.evaluate(async () => {
    const T = await import('three');
    const w = __w,
      out = [],
      b64 = (a) => {
        const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
        let s = '';
        for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
        return btoa(s);
      };
    const gi = new Map(w.groups.flatMap((g) => g.m.map((e) => [e.m, g])));
    w.fields.forEach((f, fi) => {
      const L = {};
      f.items.forEach((it) => {
        if (it.kind === 'stone' || it.magic || it.always) return;
        (L[it.shape?.attributes ? 'rock:' + f.items.indexOf(it) : it.kind || '?'] ||= []).push(it); // a piece of the bedrock is a shape of its own
      });
      const tree = fi < w.treeFields.length,
        all = f.sets[tree ? 1 : f.sets.length - 1].m.geometry;
      for (const q in L) {
        const k = q.split(':')[0],
          G = L[q][0].shape?.attributes ? L[q][0].shape : all;
        if (k === '?' || k === 'magic') continue;
        const it = L[q],
          n = G.attributes.position.count,
          part = new Float32Array(n),
          a = G.attributes.aA;
        if (a) for (let i = 0; i < n; i++) part[i] = tree || k === 'log' ? a.getW(i) : a.getZ(i);
        out.push({
          kind: k,
          field: fi,
          pos: b64(new Float32Array(G.attributes.position.array)),
          idx: b64(new Uint32Array(G.index.array)),
          part: b64(part),
          uv: tree
            ? b64(new Float32Array(Array.from({ length: n * 2 }, (_, i) => a.array[(i >> 1) * 4 + (i & 1 ? 3 : 1)])))
            : '',
          tile: it[0].b[3],
          mat: b64(new Float32Array(it.flatMap((i) => Array.from(i.mat.elements)))),
          ch: b64(new Float32Array(it.map((i) => gi.get(i)?.ch ?? -1))),
          n: it.length,
        });
      }
    });
    const H = w.U.uHgt.value.image,
      h = new Float32Array(H.width * H.height),
      F = (v) => {
        const s = v >> 15,
          e = (v >> 10) & 31,
          m = v & 1023;
        return (s ? -1 : 1) * (e ? Math.pow(2, e - 15) * (1 + m / 1024) : (Math.pow(2, -14) * m) / 1024);
      };
    const gr = new Float32Array(h.length),
      wet = new Float32Array(h.length);
    for (let i = 0; i < h.length; i++) {
      h[i] = F(H.data[i * 4]);
      gr[i] = F(H.data[i * 4 + 1]);
      wet[i] = F(H.data[i * 4 + 3]);
    }
    // the shapes of the leaves, so that they cast leaf-shaped shadows
    const AW = 1024,
      AH = 1536,
      rt = new T.WebGLRenderTarget(AW, AH),
      S = new T.Scene();
    S.add(
      new T.Mesh(
        new T.PlaneGeometry(2, 2),
        new T.ShaderMaterial({
          uniforms: { t: w.U.uLeafA },
          vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
          fragmentShader:
            'varying vec2 u;uniform sampler2D t;void main(){gl_FragColor=vec4(vec3(texture2D(t,u).a),1.);}',
        }),
      ),
    );
    S.children[0].frustumCulled = false;
    w.renderer.setRenderTarget(rt);
    w.renderer.render(S, new T.Camera());
    const px = new Uint8Array(AW * AH * 4);
    w.renderer.readRenderTargetPixels(rt, 0, 0, AW, AH, px);
    w.renderer.setRenderTarget(null);
    const al = new Uint8Array(AW * AH);
    for (let i = 0; i < al.length; i++) al[i] = px[i * 4];
    return {
      obj: out,
      hn: H.width,
      h: b64(h),
      grass: b64(gr),
      wet: b64(wet),
      leafW: AW,
      leafH: AH,
      leaf: b64(al),
      moon: w.U.uMoon.value.toArray(),
      pods: w.stones.map((s, i) => [
        s.c.x,
        s.c.y,
        s.c.z,
        w.groups.find((g) => g.m.some((e) => e.kind === 'pod' && e.x === s.pos.x && e.z === s.pos.z)).ch,
      ]),
      magic: w.magic.list
        .filter((m) => m.full > 0.18)
        .map((m) => [
          m.top.x,
          m.top.y,
          m.top.z,
          w.groups.find((g) => g.m.some((e) => e.kind === 'magic' && e.x === m.pos.x && e.z === m.pos.z)).ch,
        ]),
      info: {
        groups: w.groups.length,
        trees: w.trees.map((t, i) => [i, +t.pos.x.toFixed(3), +t.pos.z.toFixed(3)]).filter((a) => a[0] % 11 === 0),
        at: w.groups.filter((g, i) => i % 9 === 0).map((g) => [+g.x.toFixed(3), +g.z.toFixed(3), g.ch]),
      },
    };
  });
  console.log(
    r.obj.map((o) => o.kind + ':' + o.field + ' x' + o.n).join('  '),
    r.pods.length,
    r.magic.length,
    r.info.groups,
  );
  fs.writeFileSync('work/world.json', JSON.stringify(r));
  console.log(
    await p.evaluate(() => {
      const G = __w.groups,
        a = G.map((g) => g.R).sort((x, y) => x - y);
      return 'reach ' + [a[0], a[a.length >> 2], a[a.length >> 1], a[a.length - 1]].map((v) => v.toFixed(1));
    }),
  );
  const t64 = await p.evaluate(async () => {
    const s = new Blob([__w.pack()]).stream().pipeThrough(new CompressionStream('gzip')),
      u = new Uint8Array(await new Response(s).arrayBuffer());
    let o = '';
    for (let i = 0; i < u.length; i += 32768) o += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
    return btoa(o);
  });
  fs.mkdirSync('out', { recursive: true });
  fs.writeFileSync('out/trees.bin', Buffer.from(t64, 'base64'));
  console.log('trees.bin', (fs.statSync('out/trees.bin').size / 1e6).toFixed(1), 'MB');
  await b.close();
})();
