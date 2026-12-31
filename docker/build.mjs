// Makes dist/ : only the files a visitor needs, squeezed once, plus the page's security policy.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
const out = process.argv[2] || 'dist',
  sha = (b, e = 'base64') => createHash('sha256').update(b).digest(e);
const put = (f, b) => {
  writeFileSync(join(out, f), b);
  if (/\.(js|mjs|json|html)$/.test(f)) writeFileSync(join(out, f + '.gz'), gzipSync(b, { level: 9 }));
};
const OK = {
  src: /^[\w.-]+\.m?js$/,
  vendor: /^[\w.-]+\.js$/,
  bake: /^(\w+\.(webp|bin)|info\.json)$/,
  music: /^\w+\.flac$/,
};
const song = (f) => sha(readFileSync(f), 'hex').slice(0, 12);
const trees = sha(readFileSync('bake/trees.bin'), 'hex').slice(0, 12);
// Cloudflare tells browsers to keep scripts for hours, so their folder is named after what is in them: a new version is a new address, and all its files belong together
// With STORE set, the big files are kept in Cloudflare R2 under names made from their content (deploy.sh puts them there); the copies in here answer only if that fails
const STORE = (process.env.STORE || '').replace(/\/$/, '');
if (STORE && !/^https:\/\/[\w.-]+(:\d+)?$/.test(STORE)) throw Error('STORE should look like https://files.example.com');
const far = !STORE
  ? {}
  : Object.fromEntries(
      ['bake', 'music'].flatMap((d) =>
        readdirSync(d)
          .filter((f) => /^\w+\.(webp|bin|flac)$/.test(f))
          .map((f) => [
            `${d}/${f}`,
            `${STORE}/${f.replace('.', `-${sha(readFileSync(join(d, f)), 'hex').slice(0, 12)}.`)}`,
          ]),
      ),
    );
const code =
    'src-' +
    sha(
      Buffer.concat(
        readdirSync('src')
          .filter((f) => OK.src.test(f))
          .sort()
          .map((f) => readFileSync(join('src', f)))
          .concat(Buffer.from(JSON.stringify(far))),
      ),
      'hex',
    ).slice(0, 12),
  to = (d) => (d === 'src' ? code : d);
for (const [d, ok] of Object.entries(OK)) {
  mkdirSync(join(out, to(d)), { recursive: true });
  for (const f of readdirSync(d)) {
    if (f.startsWith('.') || !ok.test(f)) continue;
    if (d === 'music' || (d === 'bake' && f !== 'info.json')) {
      copyFileSync(join(d, f), join(out, d, f));
      continue;
    }
    let t = readFileSync(join(d, f), 'utf8');
    if (d === 'src' && f === 'load.js') {
      const n = t.replace("TREES = 'bake/trees.bin'", `TREES = 'bake/trees.bin?${trees}'`);
      if (n === t) throw Error('trees.bin is no longer fetched the way this script expects');
      t = n.replace('const FAR = {};', `const FAR = ${JSON.stringify(far)};`);
      if (STORE && t === n) throw Error('load.js no longer has a place for the far addresses');
    }
    if (d === 'src' && f === 'song.js') {
      const n = t.replace(/'(music\/\w+\.flac)'/, (_, m) => `'${m}?${song(m)}'`);
      if (n === t) throw Error('the song is no longer fetched the way this script expects');
      t = n;
    } // its address changes with its content, so it can be cached for good
    put(`${to(d)}/${f}`, t);
  }
}
// the only addresses the big files answer to; anything else after the ? would slip past Cloudflare's copy and load the Pi's line
const id = JSON.parse(readFileSync('bake/info.json', 'utf8')).id;
if (!/^\w+$/.test(id)) throw Error('odd bake id');
writeFileSync(
  'big.conf',
  readdirSync(join(out, 'bake'))
    .filter((f) => /\.(webp|bin)$/.test(f))
    .map((f) => `"/bake/${f}?${f === 'trees.bin' ? trees : id}" big;\n`)
    .concat(readdirSync(join(out, 'music')).map((f) => `"/music/${f}?${song('music/' + f)}" big;\n`))
    .join(''),
);
const page = readFileSync('index.html', 'utf8'),
  html = page
    .replace('src="src/main.js"', `src="${code}/main.js"`)
    .replace('src="src/lang.js"', `src="${code}/lang.js"`),
  pick = (tag, r) => [...html.matchAll(r)].map((m) => `'sha256-${sha(m[1])}'`).join(' ');
if (html === page || /src="src\//.test(html))
  throw Error('main.js or lang.js is no longer loaded the way this script expects');
if (/\son\w+=|\sstyle=/.test(html)) throw Error('inline handlers or style attributes would be blocked by the policy');
put('index.html', html);
const csp = [
  "default-src 'none'",
  `script-src 'self' ${pick('script', /<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)}`,
  `style-src ${pick('style', /<style[^>]*>([\s\S]*?)<\/style>/g)}`,
  "img-src 'self' data: blob:",
  `connect-src 'self' ${STORE}`.trim(),
  "worker-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');
writeFileSync('csp.conf', `add_header Content-Security-Policy "${csp}" always;\n`);
console.log(csp);
