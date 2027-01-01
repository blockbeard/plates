// Pictures: the front (search, categories, collections), the results, and a page for each picture.
// One page; the address holds the state (?q=troll&c=kittelsen, ?t=dragon, ?all=1, ?i=C1010000333),
// so every view can be linked to and the back button works.
import { words } from './search.js';
import { lookOff, setLookOff } from './look.js';
import { ask } from './ask.js';
import { SHOWS, LABELS, SETTINGS, SETTING_LABELS, MIN, groupOf, buildShows } from './shows.js';
import { buildTags, findTags, spread, tagKey } from './tags.js';
import { placesFrom, nearby, alike } from '../../plans/places.js';
import { C as D, loadCatalogue, wantLook, imgUrl, shard, hostName, creditLine, needsCredit, creditNotice, dragFile, pictureDrag, printSize, fileName, tokenLink, downloads, saveFile } from '../../js/catalogue.js';
import { thumbProps, rowWidth, boxWidth, watchPictures } from '../../js/thumbs.js';
import { cameFrom, backLink } from './back.js';
import { chosen, only, toggle, matches, matchesAll } from '../../js/filters.js';
import { onTouch, putAway, tapped, settled } from '../../js/touch.js';

const $ = s => document.querySelector(s);
const PAGE = 150;
const nf = new Intl.NumberFormat('en-GB');

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.setAttribute('style', v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null) el.append(k);
  return el;
}
let statusTimer;
function say(msg) {
  const s = $('#status'); s.textContent = msg; s.classList.add('on');
  clearTimeout(statusTimer); statusTimer = setTimeout(() => s.classList.remove('on'), 2600);
}

let shows = null;       // each category's pictures and tile (shows.js)
let tagged = null;      // every picture's tags (tags.js), worked out when first wanted
const T = () => tagged ||= buildTags(D.docs);

// --- data ----------------------------------------------------------------------------------
async function load() {
  await loadCatalogue('../data/');
  shows = buildShows(D.docs, D.vocabJson);
  $('#built').textContent = `${nf.format(D.docs.length)} pictures; rights checked for ${D.cfg.rightsYear}.`;
}

// --- state in the address ------------------------------------------------------------------
const FACETS = [
  { key: 't', title: 'Shows', of: d => shows.of[d.order], many: true, label: v => LABELS[v] || v, order: 'count', top: 10,
    skip: v => SETTINGS.includes(v) },                                  // listed under Setting instead; ?t=castle still works
  { key: 'e', title: 'Setting', of: d => shows.setting[d.order], many: true, label: v => SETTING_LABELS[v] || v, order: 'fixed', fixed: SETTINGS },
  // several tags narrow: the pictures that have them all
  { key: 'g', title: 'Tags', of: d => T().of[d.order], many: true, every: true, label: v => T().label.get(v) || v, order: 'count', top: 12, find: 'Find a tag' },
  { key: 'c', title: 'Collection', of: d => d.slug, label: v => D.bySlug.get(v)?.name || v, order: 'count' },
  { key: 'a', title: 'Artist', of: d => d.artist || '', label: v => v || 'Unknown', order: 'count', top: 12 },
  { key: 'b', title: 'Book or series', of: d => d.book || '', label: v => v || 'Loose plates', order: 'count', top: 10, only: st => !!st.c },
  { key: 'y', title: 'Century', of: d => String(d.century), label: v => v === '0' ? 'Undated' : v + 's', order: 'value' },
  { key: 'k', title: 'Kind', of: d => d.kind, label: v => v ? v[0].toUpperCase() + v.slice(1) : 'Other', order: 'count' },
  { key: 'o', title: 'Shape', of: d => d.shape, label: v => ({ portrait: 'Portrait', landscape: 'Landscape', square: 'Square' })[v], order: 'fixed', fixed: ['portrait', 'landscape', 'square'] },
  { key: 's', title: 'Prints at 300 dpi', of: d => d.size, label: v => ({ A4: 'A4 or larger', A5: 'A5', small: 'Smaller' })[v], order: 'fixed', fixed: ['A4', 'A5', 'small'] },
];
function readState() {
  const p = new URLSearchParams(location.search), st = { q: p.get('q') || '', sort: p.get('sort') || '', all: p.get('all') || '', i: p.get('i') || '' };
  for (const f of FACETS) st[f.key] = p.get(f.key) || '';
  return st;
}
// anything that narrows the pictures; without one (or ?all=1, or an order) the page is the front
const narrowed = st => !!st.q || FACETS.some(f => st[f.key]);
const isFront = st => !st.i && !st.all && !st.sort && !narrowed(st);
const unfiltered = st => ({ ...st, ...Object.fromEntries(FACETS.map(f => [f.key, ''])), i: '' });
// a filter taken off leaves the visitor in the results, not back at the front
const orAll = st => (narrowed(st) ? st : { ...st, all: '1' });
function urlFor(st) {
  const p = new URLSearchParams(), plain = !narrowed(st);
  for (const [k, v] of Object.entries(st)) if (v && (k !== 'all' || plain)) p.set(k, v);
  const s = p.toString();
  return location.pathname + (s ? '?' + s : '');
}
function go(st, { replace = false } = {}) {
  const url = urlFor(st);
  cameFromFront = isFront(readState());
  if (url === location.pathname + location.search) return render();
  if (!replace) saveScroll();
  // opening a picture from a list remembers so, and "Back to the results" then goes back for real
  const was = readState(), state = replace ? history.state : { fromList: !!st.i && !was.i };
  // from picture to picture: still remember the Tokens or Plans page the first one was opened from
  const o = history.state?.origin;
  if (!replace && o && st.i && was.i) state.origin = { ...o, steps: o.steps && o.steps + 1 };
  history[replace ? 'replaceState' : 'pushState'](state, '', url);
  render();
}
let cameFromFront = false;
const scrolls = new Map();
function saveScroll() { scrolls.set(location.search, scrollY); }

// --- browse --------------------------------------------------------------------------------
const PICKED = 0, WORD = 1, LOOK = 2;
let shown = [], showing = 0, byWord = 0, picks = 0, lastQueryKey = null, cached = null, autoLoads = 0;

function results(st) {
  // search, then the facets; each facet's counts ignore its own choice
  const key = st.q + (D.look && !lookOff() ? '\u0000look' : '');       // again once the look tables arrive
  if (key !== lastQueryKey) {
    // each: [picture, score, how it was found]: PICKED for a token, by WORD, or by LOOK
    const r = ask(D, lookOff() ? null : D.look, st.q);
    cached = { ...r, list: r.hits ? [...r.chosen.map(id => [D.byId.get(id), 0, PICKED]), ...r.hits.map(([i, s]) => [D.docs[i], s, WORD]), ...r.looked.map(([i, s]) => [D.docs[i], s, LOOK])]
      : D.docs.map(d => [d, 0, WORD]) };
    lastQueryKey = key;
  }
  const has = (f, d) => (f.every ? matchesAll : matches)(st[f.key], f.many ? f.of(d) : [f.of(d)]);
  const pass = (d, skip) => FACETS.every(f => f.key === skip || !st[f.key] || has(f, d));
  const all = cached.list.filter(([d]) => pass(d));
  const kind = only(st.t) || (st.t ? '' : only(st.e)), best = st.q || kind;   // "Best match" means something
  const sort = (st.sort === 'rel' && !best ? '' : st.sort) || (best ? 'rel' : 'mix');
  // the ones chosen for a token, then word matches, then the ones that only look like it, each sorted among themselves
  const list = [PICKED, WORD, LOOK].flatMap(how => {
    const part = all.filter(x => x[2] === how);
    if (sort === 'rel' && !st.q) { const at = placeIn(kind); return part.sort((a, b) => at.get(a[0].order) - at.get(b[0].order)); }
    if (sort === 'mix') return mixed(part);
    if (sort === 'col') return part.sort((a, b) => colRank(a[0]) - colRank(b[0]) || a[0].order - b[0].order);
    if (sort === 'old') return part.sort((a, b) => (a[0].when || 9999) - (b[0].when || 9999) || a[0].order - b[0].order);
    return part;
  });
  const counts = {};
  for (const f of FACETS) {
    const m = new Map();
    // a filter that narrows counts what each further choice would leave
    for (const [d] of cached.list) if (pass(d, f.every ? '' : f.key)) for (const v of f.many ? f.of(d) : [f.of(d)]) m.set(v, (m.get(v) || 0) + 1);
    counts[f.key] = m;
  }
  return { list: list.map(x => x[0]), picks: list.filter(x => x[2] === PICKED).length, byWord: list.filter(x => x[2] !== LOOK).length, counts, widened: cached.widened, artist: cached.artist, text: cached.text, without: cached.without, maybe: cached.maybe, anywhere: cached.list.length, sort };
}

// A category's own order: the plainest matches first, and wide pictures first for places.
function placeIn(term) { return new Map((shows.lists.get(term) || []).map((i, n) => [i, n])); }

// Collections in the sidebar's order (most pictures first), so "By collection" agrees with it.
let ranks = null;
function colRank(d) {
  if (!ranks) {
    const n = new Map();
    for (const x of D.docs) n.set(x.slug, (n.get(x.slug) || 0) + 1);
    ranks = new Map([...n.keys()].sort((a, b) => n.get(b) - n.get(a) || a.localeCompare(b)).map((s, i) => [s, i]));
  }
  return ranks.get(d.slug) ?? 999;
}
// The opening view: one picture from each collection in turn, in the sidebar's order, and each
// collection's pictures in a fixed shuffle, so the first screen isn't one book's cover and
// title page. The same order on every visit (a hash, not Math.random), so links and "back" hold.
function hashKey(k) { let x = 2166136261; for (let i = 0; i < k.length; i++) x = Math.imul(x ^ k.charCodeAt(i), 16777619); return x >>> 0; }
function mixed(list) {
  const by = new Map();
  for (const x of list) { const s = x[0].slug; if (!by.has(s)) by.set(s, []); by.get(s).push(x); }
  const groups = [...by.values()].sort((a, b) => colRank(a[0][0]) - colRank(b[0][0]));
  for (const g of groups) g.sort((a, b) => hashKey(a[0].key) - hashKey(b[0].key));
  const out = [];
  for (let i = 0; out.length < list.length; i++) for (const g of groups) if (i < g.length) out.push(g[i]);
  return out;
}

function renderFacets(st, counts) {
  const box = $('#facets');
  // Rebuilding the list would drop keyboard focus to the page: note which button had it, and
  // give focus back to the same button (or its facet's first one, after a chip goes) afterwards.
  const had = box.contains(document.activeElement) ? document.activeElement : null;
  const want = had && (had.dataset.fk ? [had.dataset.fk, had.dataset.fv] : had.dataset.chip ? [had.dataset.chip, null] : null);
  // on a phone the lists start closed; one the visitor opened stays open across the rebuild
  const opened = new Set([...box.querySelectorAll('details[open]')].map(d => d.dataset.k));
  box.textContent = '';
  const narrow = matchMedia('(max-width:860px)').matches;
  const on = FACETS.flatMap(f => chosen(st[f.key]).map(v => [f, v]));
  if (on.length) {
    box.append(h('div', { class: 'chips' }, on.map(([f, v]) => h('button', { class: 'chip', type: 'button', 'data-chip': f.key,
      'aria-label': `Remove filter: ${f.title}, ${f.label(v)}`,
      onclick: () => go(orAll({ ...st, [f.key]: toggle(st[f.key], v), i: '' })) }, f.label(v) + ' ×')),
    on.length > 1 ? h('button', { class: 'quiet', type: 'button', text: 'Clear all filters', onclick: () => go(orAll(unfiltered(st))) }) : null));
  }
  for (const f of FACETS) {
    if (f.only && !f.only(st) && !st[f.key]) continue;
    const m = counts[f.key];
    const total = f.every ? shown.length : 0;              // a tag every result has wouldn't narrow anything
    let vals = [...m.keys()].filter(v => !f.skip?.(v) && !(total && m.get(v) === total));
    if (f.order === 'count') vals.sort((a, b) => m.get(b) - m.get(a) || String(f.label(a)).localeCompare(f.label(b)));
    else if (f.order === 'value') vals.sort((a, b) => (+a || 9999) - (+b || 9999));
    else vals = f.fixed.filter(v => m.has(v));
    const mine = chosen(st[f.key]);
    vals.unshift(...mine.filter(v => !vals.includes(v)));
    if (vals.length < 2 && !st[f.key]) continue;
    const many = f.top && vals.length > f.top && !box.dataset['all' + f.key];
    const list = many ? vals.slice(0, f.top) : vals;
    list.unshift(...mine.filter(v => !list.includes(v)));      // a chosen one is never hidden
    const pick = v => go(orAll({ ...st, [f.key]: toggle(st[f.key], v), i: '' }));
    const item = v => h('li', {}, h('button', { type: 'button', 'aria-pressed': String(mine.includes(v)), 'data-fk': f.key, 'data-fv': v, onclick: () => pick(v) },
      h('span', { text: f.label(v) }), h('span', { class: 'n', text: nf.format(m.get(v) || 0) })));
    const ul = h('ul', {}, list.map(item));
    const det = h('details', { class: 'facet', 'data-k': f.key, open: !narrow || opened.has(f.key) || null },
      h('summary', {}, h('h2', { text: f.title })),
      f.find && many ? finder(f.find, text => {
        const found = text ? findTags(T(), text, m).slice(0, 30) : list;
        ul.replaceChildren(...(found.length ? found.map(item) : [h('li', { class: 'none', text: 'None of these pictures has a tag like that.' })]));
        return found[0];
      }, v => pick(v)) : null,
      ul,
      many && !f.find ? h('button', { class: 'all', type: 'button', onclick: () => { box.dataset['all' + f.key] = '1'; renderFacets(st, counts); } },
        `All ${vals.length}`) : null);
    box.append(det);
  }
  if (want) {
    const [k, v] = want, btns = [...box.querySelectorAll('button[data-fk]')];
    const to = btns.find(b => b.dataset.fk === k && b.dataset.fv === v) || btns.find(b => b.dataset.fk === k)
      || box.querySelector('.chip') || btns[0];
    to?.focus({ preventScroll: true });
  }
}

/** A box that finds a tag as you type. look(text) redraws the list and returns the first one found,
    which Enter chooses. */
function finder(name, look, choose) {
  let first;
  return h('input', { type: 'search', class: 'finder', placeholder: name, 'aria-label': name, autocomplete: 'off', autocorrect: 'off', autocapitalize: 'none', spellcheck: 'false', enterkeyhint: 'search',
    oninput: e => { first = look(e.target.value.trim()); },
    onkeydown: e => { if (e.key !== 'Enter') return; e.preventDefault(); putAway(e.target); if (e.target.value.trim() && first) choose(first); } });
}

function card(d, st, small = false) {
  const href = urlFor({ ...st, i: d.key });
  const a = (d.tw && d.th) ? d.tw / d.th : 0.75;
  return h('li', { class: d.blur ? (d.blur === 2 ? 'blur sensitive' : 'blur') : null, style: `--a:${a.toFixed(3)}` },
    h('a', { href, 'data-key': d.key, onclick: e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); tapped(e.currentTarget); go({ ...st, i: d.key }); } },
      h('img', { alt: d.title, loading: 'lazy', decoding: 'async', ...thumbProps(D.cfg, d, rowWidth(d, { small })) })),
    h('span', { class: 'cap', text: d.title + (d.artist ? ' · ' + d.artist : '') }));
}

function showMore(st) {
  const grid = $('#grid'), next = shown.slice(showing, showing + PAGE);
  next.forEach((d, n) => {
    if (picks && showing + n === 0) grid.append(h('li', { class: 'bylook' }, h('h2', { text: 'Chosen for tokens' }),
      h('p', {}, 'The pictures on ', h('a', { href: '../tokens/', text: 'the Tokens page' }), ' for this creature, or the nearest to it.')));
    if (picks && showing + n === picks && byWord > picks) grid.append(h('li', { class: 'bylook' }, h('h2', { text: 'By title and tag' })));
    if (st.q && showing + n === byWord) grid.append(h('li', { class: 'bylook' }, h('h2', { text: byWord ? 'These look like it' : `Pictures that look like “${st.q}”` }),
      h('p', { text: 'Matched by what the picture looks like, not by its title, so expect a few surprises. ' },
        h('button', { type: 'button', class: 'quiet', text: 'Hide these', onclick: () => chooseLook(true) }))));
    grid.append(card(d, st));
  });
  showing += next.length;
  $('#more-wrap').hidden = showing >= shown.length;
}

/** "Did you mean hyena?" */
const meant = (st, q) => h('span', {}, 'Did you mean ', h('button', { type: 'button', class: 'quiet', text: q, onclick: () => go({ ...st, q }) }), '?');

function renderBrowse(st) {
  const r = results(st);
  shown = r.list;
  renderFacets(st, r.counts);
  $('#sort').value = r.sort;
  $('#sort').querySelector('[value=rel]').disabled = !st.q && !only(st.t) && !only(st.e);
  byWord = r.byWord; picks = r.picks; showing = 0; autoLoads = 0;
  $('#grid').textContent = '';
  const n = shown.length, sum = $('#summary'); sum.textContent = '';
  if (st.q) {
    const looked = n - byWord, asked = r.without?.length ? r.text : st.q;
    if (r.without?.length) sum.append(`Nothing for “${st.q}”, so this leaves out “${r.without.join(' ')}”. `);
    if (byWord || !looked) {
      sum.append(h('b', { text: nf.format(byWord) }), ` ${byWord === 1 ? 'picture' : 'pictures'} for “${asked}”`);
      if (r.widened.length) {
        const q = words(st.q);
        const also = [...new Set(r.widened.flatMap(g => g.names))].filter(n => !q.includes(words(n).join(' '))).slice(0, 6);
        sum.append(h('span', { class: 'also', text: `, also searching for ${also.join(', ')}…` }));
      }
      if (looked) sum.append(`. Then ${nf.format(looked)} more that ${looked === 1 ? 'looks' : 'look'} like it.`);
    } else sum.append(`No titles or tags match “${asked}”, but `, h('b', { text: nf.format(looked) }), ` ${looked === 1 ? 'picture looks' : 'pictures look'} like it`);
    if (r.artist && r.text) sum.append(`${/[.]$/.test(sum.textContent) ? '' : '.'} Only ${r.artist}’s pictures.`);
    if (lookOff()) sum.append(' ', h('button', { type: 'button', class: 'quiet', text: 'Also search by look', onclick: () => chooseLook(false) }));
    // a filter left on from before is easy to miss: say what it hides
    if (n && r.anywhere > n) sum.append(' ', h('button', { type: 'button', class: 'quiet', text: `Without the filters: ${nf.format(r.anywhere)}`, onclick: () => go(unfiltered(st)) }));
    if (n && r.maybe) sum.append(' ', meant(st, r.maybe));
  } else sum.append(h('b', { text: nf.format(n) }), n === D.docs.length ? ' public-domain pictures' : ` of ${nf.format(D.docs.length)} pictures`);

  const intro = $('#intro'), col = only(st.c) && D.bySlug.get(st.c), t = only(st.t), g = t && groupOf(t);
  intro.textContent = ''; intro.hidden = !col && !t;
  if (t) intro.append(h('h1', { tabindex: '-1', text: g ? LABELS[t] : 'No such category' }),
    h('p', { text: g ? 'Sorted from the pictures’ own titles and tags' + (g.wide ? ', wide ones first.' : '.') : `There’s no category called “${t}”.` }));
  if (col) intro.append(h(t ? 'h2' : 'h1', { tabindex: t ? null : '-1', text: col.name }), h('p', { text: col.intro }));
  $('#r-title').hidden = !intro.hidden; $('#nudity-note').hidden = !n;

  if (!n) {
    const several = FACETS.flatMap(f => chosen(st[f.key])).length > 1;
    $('#grid').append(h('li', { class: 'empty', style: 'height:auto;width:100%' },
      ...(!st.q ? ['Nothing matches these filters. ', h('button', { type: 'button', class: 'quiet', text: 'Clear all filters', onclick: () => go(orAll(unfiltered(st))) })]
        : r.anywhere ? [`Nothing matches “${st.q}” with ${several ? 'these filters' : 'this filter'}. `,
          h('button', { type: 'button', class: 'tool', text: `See ${nf.format(r.anywhere)} without ${several ? 'them' : 'it'}`, onclick: () => go(unfiltered(st)) })]
          : r.maybe ? [`Nothing matches “${st.q}”. `, meant(st, r.maybe)]
            : [`Nothing matches “${st.q}”. If that’s how it’s spelled, Plates hasn’t got one. Try a broader word (dragon rather than wyrmling), or the artist’s name.`])));
    $('#more-wrap').hidden = true;
    return;
  }
  showMore(st);
}

// --- the front ----------------------------------------------------------------------------
const FIRST = 24;      // collections listed before "All collections"
const TAGS = 48;       // tags listed at first, and the most added at a time after that
// Tiles are about 170 px wide (44% of a phone). Asking for a little less lets upright pictures use
// their small copy too: the front has some 50 of them, and a tile is only a signpost.
function renderFront() {
  document.title = 'Pictures · Plates';
  const box = $('#tiles');
  if (box.childElementCount) return;             // built once
  $('#f-count').textContent = nf.format(D.docs.length);
  for (const g of SHOWS) {
    const terms = g.terms.filter(t => shows.lists.get(t).length >= MIN);
    if (!terms.length) continue;
    const id = 'g-' + g.name.split(' ')[0].toLowerCase();
    box.append(h('section', { 'aria-labelledby': id }, h('h2', { id, text: g.name }), h('ul', { class: 'tiles' }, terms.map(t => {
      const d = D.docs[shows.covers.get(t)];
      return h('li', {}, follow({ t }, h('a', {}, h('span', { class: 'pic' }, d ? h('img', { alt: '', loading: 'lazy', decoding: 'async', ...thumbProps(D.cfg, d, boxWidth(d, { vw: 25, px: 140, cover: true })) }) : null),
        h('span', { class: 'label' }, h('span', { text: LABELS[t] }), ' ', h('span', { class: 'n', text: nf.format(shows.lists.get(t).length) })))));
    }))));
  }
  renderTags();
  const n = new Map();
  for (const d of D.docs) n.set(d.slug, (n.get(d.slug) || 0) + 1);
  const cols = [...n.keys()].sort((a, b) => n.get(b) - n.get(a) || a.localeCompare(b));
  const items = list => list.map(s => h('li', {}, follow({ c: s }, h('a', { text: D.bySlug.get(s).name })), ' ', h('span', { class: 'n', text: nf.format(n.get(s)) })));
  $('#cols').append(...items(cols.slice(0, FIRST)));
  const more = $('#cols-more');
  more.hidden = cols.length <= FIRST; more.textContent = `All ${cols.length} collections`;
  more.onclick = () => {
    const rest = items(cols.slice(FIRST));
    $('#cols').append(...rest); more.hidden = true; rest[0].querySelector('a').focus();
  };
}
/** The front's tags: those used across the most collections, and a box that finds any of them. */
function renderTags() {
  const tiles = new Set(SHOWS.flatMap(g => g.terms).map(tagKey));
  const all = spread(T(), D.docs, { skip: k => tiles.has(k) }), ul = $('#tag-list'), more = $('#tags-more');
  let upTo = TAGS;
  const link = k => h('li', {}, follow({ g: k }, h('a', {}, T().label.get(k), ' ', h('span', { class: 'n', text: nf.format(T().n.get(k)) }))));
  const draw = (keys = all.slice(0, upTo)) => ul.replaceChildren(...keys.map(link));
  const rest = () => { more.hidden = upTo >= all.length; };
  draw(); rest();
  more.onclick = () => { const at = upTo; upTo += TAGS * 2; draw(); rest(); ul.children[at]?.querySelector('a').focus(); };
  $('#tag-find').replaceWith(finder('Find a tag', text => {
    if (!text) { draw(); rest(); return undefined; }
    const found = findTags(T(), text).slice(0, 60);
    draw(found); more.hidden = true;
    if (!found.length) ul.append(h('li', { class: 'none', text: 'No tag like that. The search box at the top looks at titles too.' }));
    return found[0];
  }, k => go({ g: k })));
}
/** A real link that also works without leaving the page. */
function follow(st, a) {
  a.href = urlFor(st);
  a.addEventListener('click', e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); tapped(a); go(st); });
  return a;
}

// Previous and next through the results the picture was opened from (or that its address names).
let ring = { key: null, list: [] };
function stepLinks(st, d) {
  const nav = $('#d-steps'), from = { ...st, i: '' };
  if (!narrowed(from) && !from.all) { nav.hidden = true; return; }
  const key = urlFor(from) + (D.look && !lookOff() ? ' look' : '');
  if (key !== ring.key) ring = { key, list: results(from).list };
  const at = ring.list.indexOf(d);
  nav.hidden = at < 0;
  if (at < 0) return;
  $('#d-pos').textContent = `${nf.format(at + 1)} of ${nf.format(ring.list.length)}`;
  for (const [sel, to] of [['#d-prev', ring.list[at - 1]], ['#d-next', ring.list[at + 1]]]) {
    const a = $(sel), way = to && { ...st, i: to.key };
    a.classList.toggle('off', !to);
    if (to) { a.href = urlFor(way); a.removeAttribute('aria-disabled'); } else { a.removeAttribute('href'); a.setAttribute('aria-disabled', 'true'); }
    // replace, so Back still goes to the results however many pictures were looked at
    a.onclick = e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); if (way) go(way, { replace: true }); };
  }
}

// --- one picture ---------------------------------------------------------------------------
/** Where the back link goes: the results if there are any, or the page or collection it came from. */
function backWay(st, d) {
  const back = { ...st, i: '' }, origin = history.state?.origin, name = d && D.bySlug.get(d.slug)?.name;
  const w = backLink({ results: !isFront(back), origin, collection: name });
  const to = w.how === 'results' ? back : w.how === 'collection' ? { c: d.slug } : {};
  return { ...w, to, origin, href: w.how === 'origin' ? origin.url : urlFor(to) };
}
async function renderDetail(st) {
  const d = D.byId.get(+st.i.slice(1));
  const back = { ...st, i: '' };
  const way = backWay(st, d);
  $('#back').href = way.href; $('#back').textContent = way.text;
  $('#detail').classList.toggle('missing', !d);
  if (!d) {
    document.title = 'Not found · Pictures · Plates';
    $('#d-title').textContent = 'That picture isn’t here';
    $('#d-who').textContent = 'It may have been withdrawn, or the address is mistyped. ';
    $('#d-who').append(h('a', { href: urlFor({}), text: 'Search the pictures', onclick: e => { e.preventDefault(); go({}); } }));
    return;
  }
  document.title = d.title + ' · Plates';
  const j = await shard(d.slug), it = j.byId.get(d.id);
  const src = imgUrl(d);

  stepLinks(st, d);
  const frame = $('#d-img').parentElement, blurred = d.blur && document.body.classList.contains('blurring');
  frame.classList.toggle('blurred', blurred); $('#d-unblur').hidden = !blurred;
  $('#d-img').src = src; $('#d-img').alt = d.title;
  dragFile($('#d-img'), '');        // until this picture's own files are known
  if (d.tw) { $('#d-img').width = d.tw; $('#d-img').height = d.th; }

  $('#d-title').textContent = d.title;
  $('#d-who').textContent = [it.artist, it.dates && `(${it.dates})`].filter(Boolean).join(' ');
  const dl = $('#d-list'); dl.textContent = '';
  const row = (k, v) => v && dl.append(h('dt', { text: k }), h('dd', {}, v));
  row(j.group_label || 'Book', it.book ? h('a', { href: urlFor({ c: d.slug, b: it.book }), text: it.book,
    onclick: e => { e.preventDefault(); go({ c: d.slug, b: it.book }); } }) : null);
  row('Year', it.year ? it.date || String(it.year)
    : [it.date, it.est && (it.est.includes('–') ? `about ${it.est}, from the artist's life (the picture isn't dated)`
      : `the ${it.est}, assumed for a recent pack (the picture isn't dated)`)].filter(Boolean).join('; '));
  row('Medium', it.medium);
  row('Collection', h('a', { href: urlFor({ c: d.slug }), text: j.name, onclick: e => { e.preventDefault(); go({ c: d.slug }); } }));

  const lic = it.licence;
  $('#d-rights').textContent = '';
  if (lic && !needsCredit(it)) {
    $('#d-rights').append(`New art that its artist gave away: `,
      h('a', { href: lic.url, text: lic.name, rel: 'license' }),
      '.');
  } else if (lic) {
    $('#d-rights').append(`Not public domain: the artist released it under `,
      h('a', { href: lic.url, text: lic.name, rel: 'license' }),
      ', which requires the credit below.');
  } else {
    $('#d-rights').textContent = `Public domain in the UK and the US: ${it.rights}. Scan: ${it.scan}.`;
  }
  $('#d-rights-note').hidden = !!lic;
  $('#d-credit-note').textContent = needsCredit(it) ? 'The licence requires a credit. Copy this one (a change you make keeps the same credit):' : '';
  $('#d-credit-note').hidden = !needsCredit(it);
  const credit = creditLine(d, it);
  $('#d-credit').textContent = credit;
  creditNotice($('#d-needs'), needsCredit(it) && { credit, licence: lic.name }, say);
  $('#d-copy').onclick = async () => {
    try { await navigator.clipboard.writeText(credit); say('Credit line copied.'); } catch { say('Couldn’t copy: select the text instead.'); }
  };

  // the phone's own share sheet; on a desk, the link on the clipboard
  const url = new URL('?i=' + d.key, location.origin + location.pathname).href, sheet = onTouch() && !!navigator.share;
  $('#d-share').textContent = sheet ? 'Share' : 'Copy link';
  $('#d-share').onclick = async () => {
    if (sheet) { try { await navigator.share({ title: d.title, url }); } catch (e) { if (e.name !== 'AbortError') say('Couldn’t open the share menu: copy the address instead.'); } return; }
    try { await navigator.clipboard.writeText(url); say('Link copied.'); } catch { say('Couldn’t copy: use the address at the top of the browser.'); }
  };

  const ps = printSize(it.w, it.h);
  $('#d-size').textContent = it.w ? `At least ${nf.format(it.w)} × ${nf.format(it.h)} px at the source: ` +
    (ps.name.startsWith('smaller') ? `${ps.name} at 300 dpi` : `about ${ps.name} at 300 dpi`) +
    ` (${ps.cm[0].toFixed(1)} × ${ps.cm[1].toFixed(1)} cm).` + (it.source ? ' The source may hold a larger file.' : '') : 'Size not recorded.';
  const files = downloads(d, it);
  if (files.length && !files[0].full) $('#d-size').textContent += ' Downloads here are A6 and A5 print sizes at 300 dpi' +
    (it.source ? '.' : ', the largest offered for this picture.');
  // a bought scan pack has no page to link to: name it instead
  $('#d-from').hidden = !!it.source || !j.credit; $('#d-from').textContent = it.source ? '' : j.credit;
  const sl = $('#d-source'); sl.href = it.source; sl.hidden = !it.source; sl.textContent = it.licence ? `The pack at ${hostName(it.source)} ↗` : `Full size at ${hostName(it.source)} ↗`;
  // The hosted sizes, A6 then A5; without them (a development export), the preview.
  const label = f => f.full ? `Download, full size (${nf.format(f.w)} × ${nf.format(f.h)} px)`
    : `Download ${f.name} (${nf.format(f.w)} × ${nf.format(f.h)} px)`;
  const pick = [files[0] || { url: new URL(src, location.href).href, ext: '.webp', preview: true }, files[1]];
  [['#d-download', pick[0]], ['#d-download-a5', pick[1]]].forEach(([sel, f]) => {
    const a = $(sel); a.hidden = !f;
    if (!f) return;
    a.href = f.url; a.download = fileName(d.title, d.key, f.preview ? f.ext : ` (${f.name})${f.ext}`);
    a.textContent = f.preview ? `Download preview (${d.tw} px)` : label(f);
    a.onclick = e => { e.preventDefault(); saveFile(a.href, a.download).then(() => { if (needsCredit(it)) say('Saved. Remember: this one needs a credit.'); }); };
  });
  const dlink = $('#d-download');
  // Dragged to the desktop (Chrome, Edge) the picture saves under its title, not a bare number;
  // the browser's own link and image still go too, for VTTs that fetch a dropped URL.
  dragFile($('#d-img'), pick[0].preview ? '' : pick[0].url);
  $('#d-img').ondragstart = e => {
    if (pictureDrag(e, $('#d-img'), dlink.download)) return;
    const type = pick[0].ext === '.png' ? 'image/png' : pick[0].ext === '.jpg' ? 'image/jpeg' : 'image/webp';
    e.dataTransfer.setData('DownloadURL', `${type}:${dlink.download.replace(/:/g, ' ')}:${pick[0].url}`);
  };
  $('#d-token').href = tokenLink('../tokens/make/', d);

  const desc = $('#d-desc'); desc.hidden = !it.description; desc.textContent = it.description || '';
  const tags = $('#d-tags'); tags.textContent = '';
  // to everything else with the tag; if nothing else has it, a search for its words
  for (const t of it.tags.slice(0, 16)) { const k = tagKey(t); tags.append(follow(T().n.get(k) > 1 ? { g: k } : { q: t }, h('a', { text: t }))); }

  // A picture of a place we hold plans of: everything else of that place, from any collection.
  const pl = it.place && (await drawer())?.bySlug.get(it.place), isPlan = pl && pl.plans.some(x => x.id === d.id);
  const placeUrl = p => '../plans/?p=' + p.slug;
  const rel = pl ? [...pl.plans, ...pl.others].map(x => D.byId.get(x.id)).filter(x => x && x !== d)
    : D.docs.filter(x => x.slug === d.slug && x.book === d.book && x.id !== d.id);
  const near = pl ? rel.slice(0, 24) : rel.sort((a, b) => Math.abs(a.order - d.order) - Math.abs(b.order - d.order)).slice(0, 18).sort((a, b) => a.order - b.order);
  $('#rel-h').textContent = pl ? `More of ${pl.name}` : d.book ? `More from ${d.book}` : `More from ${j.name}`;
  const rg = $('#d-related'); rg.textContent = '';
  rg.append(...near.map(x => card(x, { ...back }, true)));
  rg.closest('section').hidden = !near.length;
  const pp = $('#d-place'); pp.hidden = !pl; pp.textContent = '';
  if (pl) pp.append(h('a', { href: placeUrl(pl), text: pl.plans.length > 1 ? `All ${pl.plans.length} plans of ${pl.name}` : `${pl.name} on the Plans page` }));

  // Plans all look alike to an image model, so a plan's neighbours are places: the same region
  // first, then the same kind of building elsewhere.
  const like = isPlan ? [] : (it.similar || []).map(i => D.byId.get(i)).filter(Boolean);
  const kin = isPlan ? [...nearby(plansData, pl, 6), ...alike(plansData, pl, 6)] : [];
  const sg = $('#d-similar'); sg.textContent = '';
  $('#sim-h').textContent = isPlan ? 'Other plans' : 'Similar pictures'; $('#sim-note').hidden = isPlan;
  sg.append(...like.map(x => card(x, { ...back }, true)), ...kin.map(p => {
    const x = p.plans[0], at = [p.region, p.country].filter(Boolean).join(', ');
    return h('li', { style: `--a:${((x.tw / x.th) || .75).toFixed(3)}` }, h('a', { href: placeUrl(p) }, h('img', { alt: `${p.name}${at ? ', ' + at : ''}`, loading: 'lazy', decoding: 'async', ...thumbProps(D.cfg, x, rowWidth(x, { small: true })) })),
      h('span', { class: 'cap', text: [p.name, at].filter(Boolean).join(' · ') }));
  }));
  sg.closest('section').hidden = !like.length && !kin.length;
}
/** The places behind the Plans page, fetched the first time a picture of one is opened. Without
    them the page falls back to the picture's own book. */
let plansData = null;
async function drawer() {
  if (!plansData) try {
    const r = await fetch(D.base + 'plans.json'); if (!r.ok) throw new Error(String(r.status));
    plansData = placesFrom(await r.json());
  } catch (e) { console.warn('No plans:', e.message); }
  return plansData;
}

// --- the page ------------------------------------------------------------------------------
let lastBrowse = null, lastDetail = null, wired = false;
async function render() {
  const st = readState();
  // the address holds the search without its last space: leave the box alone, or "round tower" can't be typed
  if ($('#q').value.trim() !== st.q) $('#q').value = st.q;
  const detail = !!st.i, front = isFront(st);
  $('#front').hidden = !front; $('#browse').hidden = detail || front; $('#detail').hidden = !detail;
  document.body.classList.toggle('fronting', front);
  if (detail) {
    await renderDetail(st); settled(); scrollTo(0, 0);
    if (wired) $('#d-title').focus({ preventScroll: true });   // not on first load: the page itself is the start
    lastDetail = st.i; return;
  }
  const names = (v, of) => chosen(v).map(of).filter(Boolean).join(', ');
  document.title = [st.q, names(st.t, v => LABELS[v]), names(st.e, v => SETTING_LABELS[v]), names(st.g, v => T().label.get(v)), names(st.c, v => D.bySlug.get(v)?.name), 'Pictures', 'Plates'].filter(Boolean).join(' · ');
  settled();
  if (front) {
    renderFront(); lastDetail = null;
    const y = scrolls.get(location.search); requestAnimationFrame(() => scrollTo(0, y ?? 0));
    return;
  }
  if (st.q && !lookOff()) wantLook(lookArrived);
  const was = lastBrowse, key = urlFor({ ...st, i: '' });
  if (key !== lastBrowse) { renderBrowse(st); lastBrowse = key; }
  const y = scrolls.get(location.search), fresh = key !== was && !lastDetail;
  if (y != null || fresh) requestAnimationFrame(() => scrollTo(0, y ?? 0));
  // opened from a tile or a collection on the front: start at the heading
  if (wired && cameFromFront && document.activeElement !== $('#q')) ($('#intro h1') || $('#r-title')).focus({ preventScroll: true });
  cameFromFront = false;
  // back from a picture: focus its card again, so a keyboard user carries on where they were
  if (lastDetail) {
    const a = document.querySelector(`#grid a[data-key="${CSS.escape(lastDetail)}"]`);
    if (a) requestAnimationFrame(() => a.focus({ preventScroll: true }));
    lastDetail = null;
  }
}

function chooseLook(off) {
  setLookOff(off);
  lastQueryKey = null; lastBrowse = null; render();
  if (!off) wantLook(lookArrived);
  if (!onTouch()) $('#q').focus({ preventScroll: true });      // there, it would bring the keyboard up
}
// The look tables came after the results were drawn: draw them again, but not under someone who
// has already scrolled down them or moved into them (their next search has the lot). Only the
// results: the search box may hold letters typed since.
function lookArrived() {
  const st = readState();
  if (!st.i && st.q && scrollY < 300 && !$('#grid').contains(document.activeElement)) renderBrowse(st);
}

function wire() {
  watchPictures();
  let t;
  // about to search: get the word index ready (after the click has shown), and the look tables
  $('#q').addEventListener('focus', () => { if (!D.docs.length) return; setTimeout(() => D.index, 50); if (!lookOff()) wantLook(lookArrived); });
  $('#q').addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => go({ ...readState(), q: $('#q').value.trim(), i: '' }, { replace: !!readState().q && !readState().i }), 160);
  });
  $('#find').addEventListener('submit', e => { e.preventDefault(); clearTimeout(t); putAway($('#q')); go({ ...readState(), q: $('#q').value.trim(), i: '' }); });
  // the skip link: focus the results (or the picture) without touching the address
  $('#skip')?.addEventListener('click', e => {
    e.preventDefault();
    const t = !$('#detail').hidden ? $('#detail') : !$('#front').hidden ? $('#front') : $('#results');
    t.focus({ preventScroll: true }); t.scrollIntoView({ block: 'start' });
  });
  $('#sort').addEventListener('change', () => go({ ...readState(), sort: $('#sort').value }, { replace: true }));
  follow({ all: '1' }, $('#f-all'));
  $('#more').addEventListener('click', () => showMore(readState()));
  // Two more pages load by themselves as you scroll; after that it's the button, so the footer
  // (Rights, AI, Takedown) can be reached.
  new IntersectionObserver(es => { if (es.some(e => e.isIntersecting) && !$('#browse').hidden && autoLoads < 2) { autoLoads++; showMore(readState()); } },
    { rootMargin: '600px' }).observe($('#more-wrap'));
  addEventListener('popstate', () => { cameFromFront = false; render(); });

  let on = true;
  try { on = localStorage.getItem('plates-blur') !== 'off'; } catch { /* storage blocked: blur stays on */ }
  $('#blur-on').checked = on; document.body.classList.toggle('blurring', on);
  $('#blur-on').addEventListener('change', () => {
    const v = $('#blur-on').checked; document.body.classList.toggle('blurring', v);
    try { localStorage.setItem('plates-blur', v ? 'on' : 'off'); } catch { /* private window */ }
    if (!$('#detail').hidden) render();
  });
  $('#back').addEventListener('click', e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    const st = readState(), way = backWay(st, D.byId.get(+st.i.slice(1)));
    if (way.how === 'origin' && !way.origin.steps) return;     // opened in a tab of its own: follow the link
    e.preventDefault();
    if (way.how === 'origin') history.go(-way.origin.steps);   // really back, to the same place on that page
    else if (history.state?.fromList) history.back(); else go(way.to);
  });
  $('#d-unblur').addEventListener('click', () => { $('#d-img').parentElement.classList.remove('blurred'); $('#d-unblur').hidden = true; });
}

(async () => {
  // opened by a link on Tokens or Plans: the back link goes there
  const origin = !history.state && readState().i && cameFrom(location.href, document.referrer);
  if (origin) history.replaceState({ origin: { ...origin, steps: history.length > 1 ? 1 : 0 } }, '');
  wire();
  try { await load(); } catch (e) {
    console.error(e);
    $('#summary').textContent = 'The catalogue didn’t load. Check your connection and reload the page.';
    $('#browse').hidden = false; $('#front').hidden = true;
    return;
  }
  await render(); wired = true;
})();

