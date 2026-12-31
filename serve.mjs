// Tiny static server, no dependencies.  node serve.mjs
//   http://localhost:8080   — this computer, and a USB-connected Quest via `adb reverse`
//   https://<lan-ip>:8443   — Quest over Wi-Fi (self-signed: accept the warning once)
import http from 'node:http';
import https from 'node:https';
import { appendFile, mkdir, stat } from 'node:fs/promises';
import { existsSync, readFileSync, readdirSync, mkdirSync, createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { join, extname, dirname } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
const root = dirname(fileURLToPath(import.meta.url)),
  types = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.json': 'application/json',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.flac': 'audio/flac',
  };
// which version is being served: the last commit, and a short print of the code itself, so that two runs with different edits are never taken for the same
const version = () => {
  const git = (...a) =>
      execFileSync('git', ['--no-optional-locks', ...a], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] })
        .toString()
        .trim(),
    h = createHash('sha1').update(readFileSync(join(root, 'index.html')));
  for (const f of readdirSync(join(root, 'src')).sort())
    if (/^\w[\w.-]*\.m?js$/.test(f)) h.update(readFileSync(join(root, 'src', f)));
  const v = { commit: '', subject: '', edited: false, code: h.digest('hex').slice(0, 7) };
  try {
    [v.commit, v.subject] = git('log', '-1', '--format=%h%n%s').split('\n');
    v.edited = !!git('status', '--porcelain', '--', 'src', 'index.html');
  } catch {
    // no git here (in Docker, say): its own diary still tells the last commit, though not whether anything was edited since
    try {
      const l = readFileSync(join(root, '.git/logs/HEAD'), 'utf8').trim().split('\n').pop();
      v.commit = l.split(' ')[1].slice(0, 7);
      v.subject = l.split('\t')[1]?.replace(/^commit[^:]*: /, '') || '';
    } catch {}
  }
  v.name = v.commit
    ? `${v.commit}${v.edited ? ' + edits ' + v.code : ''} ${v.subject}`.slice(0, 120)
    : 'code ' + v.code;
  return v;
};
// one run of ?bench=1: known fields, numbers and short words, one line each in logs/bench.jsonl, with the version it belongs to
const bench = async (q, s) => {
  const end = (c) => {
    s.writeHead(c);
    s.end();
  };
  if (!/^application\/json/.test(q.headers['content-type'] || '')) return end(415);
  try {
    let b = '';
    for await (const c of q) {
      b += c;
      if (b.length > 65536) return end(413);
    }
    const r = JSON.parse(b),
      num = (v) => (Number.isFinite(v) ? v : 0),
      word = (v, n = 120) =>
        String(v ?? '')
          .replace(/[^\x20-\x7e]/g, '')
          .slice(0, n),
      nums = (o) =>
        Object.fromEntries(
          Object.entries(o || {})
            .slice(0, 12)
            .map(([k, v]) => [word(k, 20), num(v)]),
        );
    if (!Array.isArray(r.views) || !r.views.length) return end(400);
    const f = join(root, 'logs', 'bench.jsonl'),
      { commit, subject, edited, code } = version(),
      line = {
        at: new Date().toISOString(),
        commit,
        subject,
        edited,
        code,
        brief: !!r.brief,
        flags: word(r.flags),
        lite: !!r.lite,
        width: num(r.width),
        height: num(r.height),
        gpu: word(r.gpu),
        browser: word(r.browser, 30),
        load: num(r.load),
        memory: nums(r.memory),
        views: r.views
          .slice(0, 12)
          .map(({ name, parts, ...v }) => ({ name: word(name, 20), ...nums(v), parts: nums(parts) })),
      };
    await mkdir(join(root, 'logs'), { recursive: true });
    if ((await stat(f).catch(() => ({ size: 0 }))).size > 2e7) return end(507);
    await appendFile(f, JSON.stringify(line) + '\n');
    end(204);
  } catch {
    end(400);
  }
};
// the headset's own measurements: numbers only, known names only, at most 20 MB a day, into logs/
const KEYS = [
  'visit',
  't',
  'vr',
  'sharp',
  'goal',
  'fps',
  'ms',
  'p95',
  'worst',
  'late',
  'cpu',
  'cpuMax',
  'pause',
  'ktri',
  'calls',
  'detail',
  'x',
  'z',
  'acid',
  'night',
  'mist',
  'test',
  'place',
  'frames',
  'hz',
];
const perf = async (q, s) => {
  const end = (c) => {
    s.writeHead(c);
    s.end();
  };
  if (!/^application\/json/.test(q.headers['content-type'] || '')) return end(415);
  try {
    let b = '';
    for await (const c of q) {
      b += c;
      if (b.length > 65536) return end(413);
    }
    const rows = JSON.parse(b);
    if (!Array.isArray(rows)) return end(400);
    const d = new Date(),
      day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      f = join(root, 'logs', `perf-${day}.jsonl`);
    await mkdir(join(root, 'logs'), { recursive: true });
    if ((await stat(f).catch(() => ({ size: 0 }))).size > 2e7) return end(507);
    const out = rows
      .slice(0, 200)
      .map((r) => {
        const o = {};
        for (const k of KEYS) if (Number.isFinite(r?.[k])) o[k] = r[k];
        return o;
      })
      .filter((o) => o.visit && o.fps !== undefined);
    if (out.length) await appendFile(f, out.map((o) => JSON.stringify(o) + '\n').join(''));
    end(204);
  } catch {
    end(400);
  }
};
// only what the page needs, spelled exactly: no logs, keys, tools or this file
const OPEN = /^\/(index\.html|(src|vendor|bake)\/\w[\w.-]*\.(js|mjs|json|webp|bin)|music\/\w[\w.-]*\.flac)$/;
const h = async (q, s) => {
  s.setHeader('x-content-type-options', 'nosniff');
  if (q.method === 'POST' && q.url === '/perf') return perf(q, s);
  const no = (c) => {
    s.writeHead(c);
    s.end();
  };
  if (q.method === 'POST' && q.url === '/bench') return bench(q, s);
  if (q.method !== 'GET' && q.method !== 'HEAD') return no(405);
  if (q.url === '/version') {
    s.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    return s.end(q.method === 'HEAD' ? '' : JSON.stringify(version()));
  }
  let p = q.url.split('?')[0];
  if (p === '/') p = '/index.html';
  if (!OPEN.test(p)) return no(404);
  const f = join(root, p),
    i = await stat(f).catch(() => null);
  if (!i?.isFile()) return no(404);
  s.writeHead(200, {
    'content-type': (types[extname(f)] || 'application/octet-stream') + '; charset=utf-8',
    'cache-control': 'no-cache',
    'content-length': i.size,
  });
  if (q.method === 'HEAD') return s.end();
  pipeline(createReadStream(f), s).catch(() => {});
};
const port = +(process.env.PORT || 8080),
  sport = port + 363,
  ip = Object.values(os.networkInterfaces())
    .flat()
    .find((i) => i.family === 'IPv4' && !i.internal)?.address;
http
  .createServer(h)
  .listen(port, process.env.BIND || '127.0.0.1', () => console.log(`This computer      http://localhost:${port}`));
try {
  const d = join(root, '.cert');
  if (!existsSync(join(d, 'key.pem'))) {
    mkdirSync(d, { recursive: true, mode: 0o700 });
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '365',
        '-keyout',
        join(d, 'key.pem'),
        '-out',
        join(d, 'cert.pem'),
        '-subj',
        '/CN=wood.local',
        '-addext',
        `subjectAltName=DNS:localhost${ip ? ',IP:' + ip : ''}`,
      ],
      { stdio: 'ignore' },
    );
  }
  https
    .createServer({ key: readFileSync(join(d, 'key.pem')), cert: readFileSync(join(d, 'cert.pem')) }, h)
    .listen(sport, () => console.log(`Quest over Wi-Fi   https://${ip || '<this-computer>'}:${sport}`));
} catch (e) {
  console.log('No https (openssl missing); use the USB route.');
}
const a = spawnSync('adb', ['reverse', `tcp:${port}`, `tcp:${port}`]);
console.log(
  a.status === 0
    ? `Quest over USB     http://localhost:${port}  (connected)`
    : 'Quest over USB     plug in, allow debugging, then run this again',
);
