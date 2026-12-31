// ?real=1 on a computer: a menu (O, or the button) that turns how the wood looks while you stand in it.
// Everything there is to turn is one line in MODS; the menu, what is remembered, the presets and the flags in the address all read it from there.
// The address wins over what is remembered, and ?bench=1 looks only at the address. In the headset the menu and all it has turned rest.
import { SONG } from './song.js';
const on = (k) => (q) => (q.get(k) === '0' ? false : q.has(k) ? true : undefined), // ?taa=0
  num = (k) => (q) => (q.get(k) ? +q.get(k) : undefined), // ?neon=1.5
  night = (f) => (q) => (q.get('night') ? f(Math.min(Math.max(+q.get('night'), 0), 1)) : undefined),
  dial =
    (k, x = 1) =>
    (g, v) =>
      (g.post.dials[k].value = v * x),
  turn = (k) => (g, v) => g.post.turn(k, v),
  size = (g, v, a) => g.size({ taa: a.taa, auto: a.autosize, share: a.internal }),
  pct = (v) => Math.round(v * 100) + ' %',
  x = (v) => v.toFixed(2) + ' x',
  sign = (v, n = 2) => (v > 0 ? '+' : '') + v.toFixed(n);
// id, name, part of the menu, range [least, most, step] (none: a switch), what it is untouched, how the address says it, how it is done, how it is written.
// low: how far down the address may go · needs: the switch without which it does nothing · reload: only a new start can change it
export const MODS = [
  // as a share of what they are in the default mode, see NIGHT in lean.js. The sky's own look stays
  {
    id: 'moon',
    label: 'Moonlight',
    part: 'Light',
    range: [0, 1.5, 0.01],
    def: 0.25,
    put: (g, v) => (g.NIGHT.moon = v),
    say: pct,
    url: night((d) => d),
  },
  {
    id: 'sky',
    label: 'Sky light',
    part: 'Light',
    range: [0, 1.5, 0.01],
    def: 0.5,
    put: (g, v) => (g.U.uDusk.value = v),
    say: pct,
    url: night((d) => (1 + 2 * d) / 3),
  },
  {
    id: 'neon',
    label: 'Neon strength',
    part: 'Light',
    range: [0, 3, 0.05],
    def: 1,
    put: (g, v) => (g.U.uNeon.value = v * 4),
    say: x,
    url: num('neon'),
  },
  { id: 'bloom', label: 'Bloom', part: 'Lens', def: true, put: turn('bloom'), url: on('bloom') },
  {
    id: 'glow',
    label: 'Bloom amount',
    part: 'Lens',
    range: [0, 0.3, 0.005],
    def: 0.04,
    put: dial('bloom'),
    say: (v) => (v * 100).toFixed(1) + ' %',
    url: num('glow'),
    needs: 'bloom',
  },
  {
    id: 'wide',
    label: 'Bloom width',
    part: 'Lens',
    range: [0, 0.95, 0.01],
    def: 0.6,
    put: dial('wide'),
    say: pct,
    url: num('wide'),
    needs: 'bloom',
  },
  {
    id: 'exposure',
    label: 'Auto exposure',
    part: 'Lens',
    def: true,
    put: turn('auto'),
    url: (q) => (q.has('exposure') ? q.get('exposure') !== 'fixed' : undefined),
  },
  {
    id: 'speed',
    label: 'Adaptation speed',
    part: 'Lens',
    range: [0.25, 4, 0.05],
    def: 1,
    put: (g, v) => (g.post.speed = v),
    say: x,
    url: num('speed'),
    needs: 'exposure',
  },
  {
    id: 'ev',
    label: 'Exposure compensation',
    part: 'Lens',
    range: [-3, 3, 0.1],
    def: 0,
    put: (g, v) => (g.post.dials.gain.value = 2 ** v),
    say: (v) => sign(v, 1) + ' EV',
    url: num('ev'),
  },
  {
    id: 'contrast',
    label: 'Contrast',
    part: 'Lens',
    range: [0.5, 1.5, 0.01],
    def: 1,
    put: (g, v) => (g.post.dials.grade.value.x = v),
    say: x,
    url: num('contrast'),
  },
  {
    id: 'colour',
    label: 'Saturation',
    part: 'Lens',
    range: [0, 2, 0.01],
    def: 1,
    put: (g, v) => (g.post.dials.grade.value.y = v),
    say: x,
    url: num('colour'),
  },
  {
    id: 'warmth',
    label: 'Temperature',
    part: 'Lens',
    range: [-1, 1, 0.01],
    def: 0,
    put: (g, v) => (g.post.dials.grade.value.z = v),
    say: sign,
    url: num('warmth'),
  },
  {
    id: 'vignette',
    label: 'Vignette',
    part: 'Lens',
    range: [0, 1, 0.01],
    def: 0,
    put: (g, v) => (g.post.dials.rim.value.x = v),
    say: pct,
    url: num('vignette'),
  },
  {
    id: 'grain',
    label: 'Film grain',
    part: 'Lens',
    range: [0, 1, 0.01],
    def: 0,
    put: (g, v) => (g.post.dials.rim.value.y = v),
    say: pct,
    url: num('grain'),
  },
  { id: 'shafts', label: 'Moonlight shafts', part: 'Atmosphere', def: true, put: turn('shafts'), url: on('shafts') },
  {
    id: 'shine',
    label: 'Shaft strength',
    part: 'Atmosphere',
    range: [0, 4, 0.05],
    def: 1,
    put: dial('shine', 0.3),
    say: x,
    url: num('shine'),
    needs: 'shafts',
  },
  {
    id: 'mist',
    label: 'Mist amount',
    part: 'Atmosphere',
    range: [0, 3, 0.05],
    def: 1,
    put: (g, v) => (g.U.uHaze.value = v),
    say: x,
    url: num('mist'),
  },
  { id: 'contact', label: 'Contact shadows', part: 'Detail', def: true, put: turn('contact'), url: on('contact') },
  {
    id: 'close',
    label: 'Contact strength',
    part: 'Detail',
    range: [0, 1.5, 0.05],
    def: 1,
    put: (g, v) => (g.U.uContact.value = v),
    say: x,
    url: num('close'),
    needs: 'contact',
  },
  { id: 'relief', label: 'Ground relief', part: 'Detail', def: true, reload: true, url: on('relief') },
  {
    id: 'taa',
    label: 'TAA',
    part: 'Performance',
    def: true,
    put: (g, v, a) => (g.post.turn('taa', v), size(g, v, a)),
    url: on('taa'),
  },
  {
    id: 'autosize',
    label: 'Auto resolution',
    part: 'Performance',
    def: true,
    put: size,
    url: (q) => (+q.get('internal') > 0 ? false : undefined),
  },
  {
    id: 'internal',
    label: 'Fixed resolution',
    part: 'Performance',
    range: [0.5, 1, 0.01],
    low: 0.25,
    def: 0.75,
    put: size,
    say: pct,
    url: (q) => (+q.get('internal') > 0 ? +q.get('internal') : undefined),
    needs: '!autosize',
  },
  { id: 'music', label: 'Music on a trip', part: 'Music', def: true, put: (g, v) => g.song.turn(v), url: on('music') },
  {
    id: 'volume',
    label: 'Music volume',
    part: 'Music',
    range: [0, 1, 0.01],
    def: SONG.gain,
    put: (g, v) => (g.song.volume = v),
    say: pct,
    url: num('volume'),
    needs: 'music',
  },
];
const PARTS = [...new Set(MODS.map((m) => m.part))],
  DEF = Object.fromEntries(MODS.map((m) => [m.id, m.def])),
  FAST = MODS.filter((m) => /Performance|Music/.test(m.part) || m.reload).map((m) => m.id);
// what comes with the game. The looks leave the parts Performance and Music and the relief as they are: those belong to your machine or to you, and not to a look
const SETS = {
  Default: {},
  Natural: { moon: 0.38, sky: 0.65, neon: 0.7, glow: 0.025, colour: 0.88, vignette: 0.12, shine: 0.8 },
  'Neon Dream': { moon: 0.18, sky: 0.4, neon: 1.8, glow: 0.1, wide: 0.72, colour: 1.2, mist: 1.4, shine: 1.4 },
  'Deep Night': { moon: 0.15, sky: 0.3, neon: 0.9, ev: -0.3, warmth: -0.12, vignette: 0.25 },
  Cinematic: { glow: 0.065, contrast: 1.15, colour: 0.92, warmth: 0.12, vignette: 0.45, grain: 0.3, shine: 1.5 },
  Performance: { bloom: false, shafts: false, contact: false, relief: false, autosize: false, internal: 0.55 },
};
// Only what is known and makes sense gets in, wherever it comes from
function clean(o, low) {
  const r = {};
  if (o && typeof o === 'object')
    for (const { id, range, low: l } of MODS) {
      const v = Object.hasOwn(o, id) ? o[id] : undefined;
      if (range ? Number.isFinite(v) : typeof v === 'boolean')
        r[id] = range ? Math.min(Math.max(v, (low && l) || range[0]), range[1]) : v;
    }
  return r;
}
const named = (s) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, 40) : ''),
  KEY = 'mods';
// now: what you have changed · sets: your own presets, [name, values]
function load() {
  try {
    const o = JSON.parse(localStorage.getItem(KEY)) || {},
      sets = (Array.isArray(o.sets) ? o.sets : [])
        .slice(0, 100)
        .map((s) => (Array.isArray(s) ? [named(s[0]), clean(s[1])] : ['']))
        .filter(([n]) => n && !Object.hasOwn(SETS, n));
    return { now: clean(o.now), sets };
  } catch {
    return { now: {}, sets: [] };
  }
}
const q = new URLSearchParams(location.search),
  said = clean(Object.fromEntries(MODS.map((m) => [m.id, m.url(q)])), true),
  kept = q.has('real') && !q.has('bench') ? load() : { now: {}, sets: [] };
// PLAIN: with nothing but the address · START: what this visit begins with
export const PLAIN = { ...DEF, ...said },
  START = { ...DEF, ...kept.now, ...said };
// Brings the picture to these values. Only what differs from last time is touched
const done = {};
export function put(g, to) {
  for (const m of MODS)
    if (m.put && done[m.id] !== to[m.id]) {
      m.put(g, to[m.id], to);
      done[m.id] = to[m.id];
    }
}

const CSS = `
#mods{position:fixed;z-index:3;right:0;top:0;bottom:0;width:min(350px,92vw);display:none;flex-direction:column;background:rgba(3,7,16,.84);border-left:1px solid #24344f;color:#dbe8fb;font-size:14px;line-height:1.35}
#mods.on{display:flex}
#mods header,#mods footer{padding:12px 16px;border-bottom:1px solid #24344f}
#mods footer{border:0;border-top:1px solid #24344f;display:flex;flex-wrap:wrap;gap:8px}
#mods header{display:flex;align-items:center;gap:10px}
#mods header b{font-size:17px}
#mods output{font-variant-numeric:tabular-nums;color:#8ea2bf}
#mods header output{flex:1;font-size:13px}
#mods .all{flex:1;overflow-y:auto;padding:0 16px 16px;overscroll-behavior:contain}
#mods h2{font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#7fd9d0;margin:18px 0 6px}
#mods h2:lang(ar),#mods h2:lang(hi),#mods h2:lang(bn){letter-spacing:0}
#mods .mod{display:grid;grid-template-columns:1fr auto 28px;align-items:center;gap:2px 8px;min-height:30px}
#mods .mod.off{opacity:.4}
#mods .mod small{color:#8ea2bf}
#mods .mod [type=range]{grid-column:1/-1;width:100%;margin:0 0 6px}
#mods input{accent-color:#5ff2e2}
#mods [type=checkbox]{width:18px;height:18px;margin:0}
#mods button,#mod-on{min-height:32px;padding:0 12px;border-radius:16px;font-size:14px}
#mods button.x{min-height:26px;padding:0;width:28px;border:0;background:none;color:#8ea2bf}
#mods button.x:disabled{visibility:hidden}
#mods button.sel{background:#5ff2e2;border-color:#5ff2e2;color:#021316}
#mods .row,#mods .set{display:flex;flex-wrap:wrap;gap:6px;opacity:1;margin:6px 0}
#mods .set>:first-child{flex:1;text-align:start;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#mods input.txt,#mods textarea{flex:1;min-width:0;min-height:32px;padding:6px 10px;border-radius:8px;border:1px solid #33415a;background:#060c1c;color:inherit;font:13px/1.4 ui-monospace,Menlo,Consolas,monospace;-webkit-user-select:text;user-select:text}
#mods textarea{width:100%;flex:none;height:76px;resize:vertical}
#mods .say{min-height:1.4em;margin:4px 0;color:#ffc86b;max-width:none}
#mod-on{position:fixed;z-index:3;right:16px;top:16px;display:none}
#mod-on.on{display:block}`;
const el = (tag, o = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), o);
  e.append(...kids);
  return e;
};

// the menu in the visitor's language (mods.words.js); what is not known there stays English. n: the name that goes where {} stands
let WORDS = null;
export async function speak() {
  const lang = window.words?.lang;
  if (!lang || lang === 'en') return;
  try {
    const { K, L } = await import('./mods.words.js'),
      own = L[lang]?.split('|');
    if (own) WORDS = new Map(K.map((k, i) => [k, own[i]]));
  } catch {} // then it is an English menu, but a menu
}
const t = (s, n) => (WORDS?.get(s) ?? s).replace('{}', () => n);

export class Mods {
  // g: what the lines above turn · free: lets go of the mouse and of all that is held · back: takes the mouse again · can: whether you are walking here
  constructor(g, { free, back, can }) {
    Object.assign(this, { g, free, back, can, open: false, away: false, n: 0, sum: 0 });
    this.now = { ...START }; // what the menu shows
    this.mine = kept.now; // what is remembered: only what was changed here, never what the address said
    this.sets = kept.sets;
    put(g, this.now);
    this.build();
    addEventListener('pagehide', () => this.later && this.save());
  }
  // ---------- changing things ----------
  set(o) {
    for (const [k, v] of Object.entries(o)) {
      this.now[k] = v;
      if (v === DEF[k]) delete this.mine[k];
      else this.mine[k] = v;
    }
    this.draw();
    put(this.g, this.now);
    clearTimeout(this.later);
    this.later = setTimeout(() => this.save(), 300);
  }
  // a whole look at once: the camera does not have to get used to it
  look(to) {
    put(this.g, to);
    this.g.post.fresh = true;
  }
  take(name, v) {
    const own = !Object.hasOwn(SETS, name),
      all = own || name === 'Default' || name === 'Performance';
    this.set({ ...DEF, ...(all ? {} : Object.fromEntries(FAST.map((k) => [k, this.now[k]]))), ...v });
    this.g.post.fresh = true;
  }
  compare(on) {
    if (this.held === on) return;
    this.held = on;
    this.look(on ? DEF : this.now);
  }
  save() {
    clearTimeout(this.later);
    this.later = 0;
    try {
      localStorage.setItem(KEY, JSON.stringify({ now: this.mine, sets: this.sets }));
      return true;
    } catch {
      return false; // private windows may refuse: then it lasts for this visit
    }
  }
  // what only a new start can change. The address would win again, so there it goes
  apply() {
    if (!this.save())
      return this.tell(t('This browser does not let the page remember anything, so it cannot be applied.'));
    const u = new URL(location.href);
    for (const m of MODS) if (m.reload) u.searchParams.delete(m.id);
    u.href === location.href ? location.reload() : location.replace(u);
  }
  // ---------- your own presets ----------
  fits(name, but) {
    if (!name) return this.tell(t('Give it a name first.'));
    if (Object.keys(SETS).some((n) => name === n || name === t(n)))
      return this.tell(t('{} comes with the game. Choose another name.', name));
    if (but && this.sets.some((s) => s !== but && s[0] === name)) return this.tell(t('There already is a {}.', name));
    return true;
  }
  keep(name, v) {
    if (!this.fits(name)) return false;
    const s = this.sets.find(([n]) => n === name);
    if (s) s[1] = v;
    else this.sets.push([name, v]);
    this.kept(t('Saved as {}.', name));
    return true;
  }
  kept(line) {
    this.list();
    this.draw();
    this.tell(this.save() ? line : t('This browser does not let the page remember anything: it lasts for this visit.'));
  }
  copy() {
    const all = JSON.stringify({ name: this.which() || t('My look'), values: this.now }, null, 1);
    this.text.value = all;
    const no = () => {
      this.text.select();
      this.tell(t('Copy the text above.'));
    };
    navigator.clipboard ? navigator.clipboard.writeText(all).then(() => this.tell(t('Copied.')), no) : no();
  }
  paste() {
    let o;
    try {
      o = JSON.parse(this.text.value);
    } catch {
      return this.tell(t('That is not a preset: the text cannot be read as JSON.'));
    }
    const v = clean(o?.values);
    if (!Object.keys(v).length) return this.tell(t('That is not a preset: nothing in it is known here.'));
    this.take('', v);
    const n = named(o.name);
    if (n && !Object.hasOwn(SETS, n)) this.name.value = n;
    this.tell(t('In use. Save it to keep it.'));
  }
  which() {
    const same = (v, but = []) => MODS.every(({ id }) => but.includes(id) || this.now[id] === (v[id] ?? DEF[id]));
    return (
      this.sets.find(([, v]) => same(v))?.[0] ||
      Object.keys(SETS).find((n) => same(SETS[n], n === 'Default' || n === 'Performance' ? [] : FAST))
    );
  }
  // ---------- the panel ----------
  build() {
    // a style element would be stopped by the page's own policy (docker/build.mjs)
    const css = new CSSStyleSheet();
    css.replaceSync(CSS);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, css];
    const all = el('div', { className: 'all' }),
      hold = el('button', { textContent: t('Hold to compare'), title: t('Shows the default settings while held') });
    this.rows = MODS.map((m) => this.row(m));
    this.builtin = el('div', { className: 'row' });
    for (const [n, v] of Object.entries(SETS)) {
      const b = el('button', { textContent: t(n), onclick: () => this.take(n, v) });
      b.dataset.set = n;
      this.builtin.append(b);
    }
    this.own = el('div');
    this.name = el('input', {
      className: 'txt',
      placeholder: t('Name'),
      maxLength: 40,
      ariaLabel: t('Name of the preset'),
    });
    this.text = el('textarea', { maxLength: 20000, spellcheck: false, ariaLabel: t('Preset as JSON') });
    this.text.placeholder = t('Paste a preset here');
    this.line = el('p', { className: 'say', role: 'status' });
    all.append(
      el('h2', { textContent: t('Presets') }),
      this.builtin,
      this.own,
      el(
        'div',
        { className: 'row' },
        this.name,
        el('button', {
          textContent: t('Save'),
          onclick: () => this.keep(named(this.name.value), { ...this.now }) && (this.name.value = ''),
        }),
      ),
      this.text,
      el(
        'div',
        { className: 'row' },
        el('button', { textContent: t('Copy as JSON'), onclick: () => this.copy() }),
        el('button', { textContent: t('Use pasted'), onclick: () => this.paste() }),
      ),
      this.line,
    );
    for (const p of PARTS)
      all.append(el('h2', { textContent: t(p) }), ...this.rows.filter((r) => r.m.part === p).map((r) => r.e));
    this.needs = el('button', { textContent: t('Apply (reloads the page)'), onclick: () => this.apply() });
    this.rate = el('output', { dir: 'ltr' });
    this.e = el(
      'aside',
      { id: 'mods', ariaLabel: t('Mods') },
      el(
        'header',
        {},
        el('b', { textContent: t('Mods') }),
        this.rate,
        el('button', {
          className: 'x',
          textContent: '✕',
          title: t('Close') + ' (O)',
          onclick: () => this.toggle(false),
        }),
      ),
      all,
      el(
        'footer',
        {},
        this.needs,
        el('button', { textContent: t('Reset all'), onclick: () => this.take('Default', {}) }),
        hold,
      ),
    );
    hold.onpointerdown = (e) => {
      hold.setPointerCapture(e.pointerId);
      this.compare(true);
    };
    hold.onpointerup = hold.onpointercancel = hold.onlostpointercapture = hold.onblur = () => this.compare(false);
    hold.onkeydown = (e) => /Space|Enter/.test(e.code) && this.compare(true);
    hold.onkeyup = () => this.compare(false);
    addEventListener('blur', () => this.compare(false));
    this.button = el('button', { id: 'mod-on', textContent: t('Mods') + ' (O)', onclick: () => this.toggle(true) });
    if (!WORDS) this.e.lang = 'en'; // or Turkish capitals would get into English headings
    document.body.append(this.e, this.button);
    this.list();
    this.draw();
  }
  row(m) {
    const from = said[m.id] !== undefined,
      id = 'mod-' + m.id,
      name = el('label', { htmlFor: id, textContent: t(m.label) }),
      out = el('output', { dir: m.range ? 'ltr' : '' }),
      to = (v) => this.set({ [m.id]: v }),
      back = el('button', {
        className: 'x',
        textContent: '↺',
        title: t('Reset {}', t(m.label)),
        onclick: () => to(m.def),
      }),
      e = el('div', { className: 'mod' }, name),
      i = el('input', { id, type: m.range ? 'range' : 'checkbox' });
    back.ariaLabel = back.title;
    if (from)
      name.append(
        el('small', {
          textContent: ' · ' + t('from the address'),
          title: t('The address wins each time the page opens'),
        }),
      );
    if (m.reload) name.append(el('small', { textContent: ' · ' + t('needs reload') }));
    if (m.range) {
      [i.min, i.max, i.step] = m.range;
      i.oninput = () => to(+i.value);
      e.append(out, back, i);
    } else {
      i.onchange = () => to(i.checked);
      e.append(el('span', {}, out, ' ', i), back);
    }
    return { m, e, i, out, back };
  }
  draw() {
    const a = this.now;
    for (const { m, e, i, out, back } of this.rows) {
      const v = a[m.id],
        idle = m.needs && (m.needs[0] === '!' ? a[m.needs.slice(1)] : !a[m.needs]);
      if (m.range) i.value = v;
      else i.checked = v;
      out.textContent = m.range ? m.say(v) : t(v ? 'on' : 'off');
      back.disabled = v === m.def;
      i.disabled = !!idle;
      e.classList.toggle('off', !!idle);
    }
    const w = this.which();
    for (const b of this.e.querySelectorAll('[data-set]')) b.classList.toggle('sel', b.dataset.set === w);
    this.needs.style.display = MODS.some((m) => m.reload && a[m.id] !== START[m.id]) ? '' : 'none';
  }
  list() {
    this.own.replaceChildren(
      ...this.sets.map((s) => {
        const use = el('button', { textContent: s[0], onclick: () => this.take('', s[1]) });
        use.dataset.set = s[0];
        return el(
          'div',
          { className: 'set' },
          use,
          el('button', {
            textContent: t('Rename'),
            title: t('Gives it the name written below'),
            onclick: () => {
              const n = named(this.name.value);
              if (!this.fits(n, s)) return this.name.focus();
              s[0] = n;
              this.name.value = '';
              this.kept(t('Now called {}.', n));
            },
          }),
          el('button', {
            textContent: t('Delete'),
            onclick: () => {
              this.sets.splice(this.sets.indexOf(s), 1);
              this.kept(t('{} is gone.', s[0]));
            },
          }),
        );
      }),
    );
  }
  tell(line) {
    this.line.textContent = line;
  }
  // ---------- coming and going ----------
  show(on) {
    this.button.classList.toggle('on', on && !this.open);
  }
  toggle(on, quiet) {
    if (on === this.open || (on && !this.can())) return;
    this.open = on;
    this.e.classList.toggle('on', on);
    this.show(!this.away);
    this.compare(false);
    if (on) {
      this.n = this.sum = 0;
      this.button.blur();
      this.free();
    } else {
      document.activeElement?.blur?.();
      if (!quiet) this.back();
    }
  }
  // the headset: there everything is as if this menu did not exist
  rest(on) {
    this.away = on;
    this.toggle(false, true);
    this.show(!on);
    this.look(on ? PLAIN : this.now);
  }
  // true: the key was for the menu, and the wood must not hear of it
  key(e) {
    const writing = /^(text|textarea)$/.test(e.target.type || ''),
      plain = !e.metaKey && !e.ctrlKey && !e.altKey;
    if (e.code === 'KeyO' && plain && !e.repeat && !writing && (this.open || this.can())) {
      this.toggle(!this.open);
      return true;
    }
    if (!this.open) return false;
    if (e.code === 'Escape') this.toggle(false, true); // a browser gives the mouse back only on a click after Esc
    return true;
  }
  frame(raw) {
    if (!this.open || raw > 1) return;
    this.sum += raw;
    if (++this.n < 5 || this.sum < 0.4) return;
    const ms = (this.sum / this.n) * 1000,
      { width: w, height: h } = this.g.post.hdr;
    this.rate.textContent = `${(1000 / ms).toFixed(0)} fps · ${ms.toFixed(1)} ms · ${w} x ${h}`;
    this.n = this.sum = 0;
  }
}
