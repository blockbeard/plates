// The Library: browse and search the catalogue, and the publisher's page for each picture.
// One page; the address holds the state (?q=troll&c=kittelsen, ?i=C1010000333), so every view
// can be linked to and the back button works.
import { search, words } from './search.js';
import { withLook, lookOff, setLookOff } from './look.js';
import { C as D, loadCatalogue, wantLook, imgUrl, shard, hostName, creditLine, needsCredit, dragFile, pictureDrag, printSize, fileName, tokenLink, downloads, saveFile } from '../../js/catalogue.js';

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

// --- data ----------------------------------------------------------------------------------
async function load() {
  await loadCatalogue('../data/');
  $('#built').textContent = `${nf.format(D.docs.length)} pictures; rights checked for ${D.cfg.rightsYear}.`;
}

// --- state in the address ------------------------------------------------------------------
const FACETS = [
  { key: 'c', title: 'Collection', of: d => d.slug, label: v => D.bySlug.get(v)?.name || v, order: 'count' },
  { key: 'a', title: 'Artist', of: d => d.artist || '', label: v => v || 'Unknown', order: 'count', top: 12 },
  { key: 'b', title: 'Book or series', of: d => d.book || '', label: v => v || 'Loose plates', order: 'count', top: 10, only: st => !!st.c },
  { key: 'y', title: 'Century', of: d => String(d.century), label: v => v === '0' ? 'Undated' : v + 's', order: 'value' },
  { key: 'k', title: 'Kind', of: d => d.kind, label: v => v ? v[0].toUpperCase() + v.slice(1) : 'Other', order: 'count' },
  { key: 'o', title: 'Shape', of: d => d.shape, label: v => ({ portrait: 'Portrait', landscape: 'Landscape', square: 'Square' })[v], order: 'fixed', fixed: ['portrait', 'landscape', 'square'] },
  { key: 's', title: 'Prints at 300 dpi', of: d => d.size, label: v => ({ A4: 'A4 or larger', A5: 'A5', small: 'Smaller' })[v], order: 'fixed', fixed: ['A4', 'A5', 'small'] },
];
function readState() {
  const p = new URLSearchParams(location.search), st = { q: p.get('q') || '', sort: p.get('sort') || '', i: p.get('i') || '' };
  for (const f of FACETS) st[f.key] = p.get(f.key) || '';
  return st;
}
function urlFor(st) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(st)) if (v) p.set(k, v);
  const s = p.toString();
  return location.pathname + (s ? '?' + s : '');
}
function go(st, { replace = false } = {}) {
  const url = urlFor(st);
  if (url === location.pathname + location.search) return render();
  if (!replace) saveScroll();
  // opening a picture from a list remembers so, and "Back to the results" then goes back for real
  const state = replace ? history.state : { fromList: !!st.i && !readState().i };
  history[replace ? 'replaceState' : 'pushState'](state, '', url);
  render();
}
const scrolls = new Map();
function saveScroll() { scrolls.set(location.search, scrollY); }

// --- browse --------------------------------------------------------------------------------
let shown = [], showing = 0, byWord = 0, lastQueryKey = null, cached = null, autoLoads = 0;

function results(st) {
  // search, then the facets; each facet's counts ignore its own choice
  const key = st.q + (D.look && !lookOff() ? '\u0000look' : '');       // again once the look tables arrive
  if (key !== lastQueryKey) {
    const r = search(D.index, D.vocab, st.q);
    if (r.hits) {
      const l = withLook(lookOff() ? null : D.look, st.q, r.hits);
      cached = { list: [...l.hits.map(([i, s]) => [D.docs[i], s, false]), ...l.looked.map(([i, s]) => [D.docs[i], s, true])], widened: r.widened };
    } else cached = { list: D.docs.map(d => [d, 0, false]), widened: [] };
    lastQueryKey = key;
  }
  const pass = (d, skip) => FACETS.every(f => f.key === skip || !st[f.key] || f.of(d) === st[f.key]);
  const all = cached.list.filter(([d]) => pass(d));
  const sort = st.sort || (st.q ? 'rel' : 'mix');
  // word matches first, then the ones that only look like it, each sorted among themselves
  const list = [false, true].flatMap(byLook => {
    const part = all.filter(x => x[2] === byLook);
    if (sort === 'mix') return mixed(part);
    if (sort === 'col') return part.sort((a, b) => colRank(a[0]) - colRank(b[0]) || a[0].order - b[0].order);
    if (sort === 'old') return part.sort((a, b) => (a[0].when || 9999) - (b[0].when || 9999) || a[0].order - b[0].order);
    return part;
  });
  const counts = {};
  for (const f of FACETS) {
    const m = new Map();
    for (const [d] of cached.list) if (pass(d, f.key)) { const v = f.of(d); m.set(v, (m.get(v) || 0) + 1); }
    counts[f.key] = m;
  }
  return { list: list.map(x => x[0]), byWord: list.filter(x => !x[2]).length, counts, widened: cached.widened, sort };
}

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
  const chosen = FACETS.filter(f => st[f.key]);
  if (chosen.length) {
    box.append(h('div', { class: 'chips' }, chosen.map(f => h('button', { class: 'chip', type: 'button', 'data-chip': f.key,
      'aria-label': `Remove filter: ${f.title}, ${f.label(st[f.key])}`,
      onclick: () => go({ ...st, [f.key]: '', i: '' }) }, f.label(st[f.key]) + ' ×'))));
  }
  for (const f of FACETS) {
    if (f.only && !f.only(st) && !st[f.key]) continue;
    const m = counts[f.key];
    let vals = [...m.keys()];
    if (f.order === 'count') vals.sort((a, b) => m.get(b) - m.get(a) || String(f.label(a)).localeCompare(f.label(b)));
    else if (f.order === 'value') vals.sort((a, b) => (+a || 9999) - (+b || 9999));
    else vals = f.fixed.filter(v => m.has(v));
    if (st[f.key] && !vals.includes(st[f.key])) vals.unshift(st[f.key]);
    if (vals.length < 2 && !st[f.key]) continue;
    const many = f.top && vals.length > f.top && !box.dataset['all' + f.key];
    const list = many ? vals.slice(0, f.top) : vals;
    const det = h('details', { class: 'facet', 'data-k': f.key, open: !narrow || opened.has(f.key) || null },
      h('summary', {}, h('h2', { text: f.title })),
      h('ul', {}, list.map(v => h('li', {}, h('button', { type: 'button', 'aria-pressed': String(st[f.key] === v), 'data-fk': f.key, 'data-fv': v,
        onclick: () => go({ ...st, [f.key]: st[f.key] === v ? '' : v, i: '' }) },
      h('span', { text: f.label(v) }), h('span', { class: 'n', text: nf.format(m.get(v) || 0) }))))),
      many ? h('button', { class: 'all', type: 'button', onclick: () => { box.dataset['all' + f.key] = '1'; renderFacets(st, counts); } },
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

function card(d, st) {
  const href = urlFor({ ...st, i: d.key });
  const a = (d.tw && d.th) ? d.tw / d.th : 0.75;
  return h('li', { class: d.blur ? (d.blur === 2 ? 'blur sensitive' : 'blur') : null, style: `--a:${a.toFixed(3)}` },
    h('a', { href, 'data-key': d.key, onclick: e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); go({ ...st, i: d.key }); } },
      h('img', { src: imgUrl(d), alt: d.title, loading: 'lazy', decoding: 'async', width: d.tw || null, height: d.th || null })),
    h('span', { class: 'cap', text: d.title + (d.artist ? ' · ' + d.artist : '') }));
}

function showMore(st) {
  const grid = $('#grid'), next = shown.slice(showing, showing + PAGE);
  next.forEach((d, n) => {
    if (st.q && showing + n === byWord) grid.append(h('li', { class: 'bylook' }, h('h2', { text: byWord ? 'These look like it' : `Pictures that look like “${st.q}”` }),
      h('p', { text: 'Matched by what the picture looks like, not by its title, so expect a few surprises. ' },
        h('button', { type: 'button', class: 'quiet', text: 'Hide these', onclick: () => chooseLook(true) }))));
    grid.append(card(d, st));
  });
  showing += next.length;
  $('#more-wrap').hidden = showing >= shown.length;
}

function renderBrowse(st) {
  const r = results(st);
  renderFacets(st, r.counts);
  $('#sort').value = r.sort;
  shown = r.list; byWord = r.byWord; showing = 0; autoLoads = 0;
  $('#grid').textContent = '';
  const n = shown.length, sum = $('#summary'); sum.textContent = '';
  if (st.q) {
    const looked = n - byWord;
    if (byWord || !looked) {
      sum.append(h('b', { text: nf.format(byWord) }), ` ${byWord === 1 ? 'picture' : 'pictures'} for “${st.q}”`);
      if (r.widened.length) {
        const q = words(st.q);
        const also = [...new Set(r.widened.flatMap(g => g.names))].filter(n => !q.includes(words(n).join(' '))).slice(0, 6);
        sum.append(h('span', { class: 'also', text: `, also searching for ${also.join(', ')}…` }));
      }
      if (looked) sum.append(`. Then ${nf.format(looked)} more that ${looked === 1 ? 'looks' : 'look'} like it.`);
    } else sum.append(`No titles or tags match “${st.q}”, but `, h('b', { text: nf.format(looked) }), ` ${looked === 1 ? 'picture looks' : 'pictures look'} like it`);
    if (lookOff()) sum.append(' ', h('button', { type: 'button', class: 'quiet', text: 'Also search by look', onclick: () => chooseLook(false) }));
  } else sum.append(h('b', { text: nf.format(n) }), n === D.docs.length ? ' public-domain pictures' : ` of ${nf.format(D.docs.length)} pictures`);

  const intro = $('#intro'), col = st.c && D.bySlug.get(st.c);
  intro.hidden = !col;
  if (col) { intro.textContent = ''; intro.append(h('h1', { text: col.name }), h('p', { text: col.intro })); }

  if (!n) {
    $('#grid').append(h('li', { class: 'empty', style: 'height:auto;width:100%' },
      st.q ? `Nothing matches “${st.q}”${FACETS.some(f => st[f.key]) ? ' with these filters' : ''}. Try a broader word (creature rather than owlbear), or the artist’s name.`
        : 'Nothing matches these filters.'));
    $('#more-wrap').hidden = true;
    return;
  }
  showMore(st);
}

// --- one picture ---------------------------------------------------------------------------
async function renderDetail(st) {
  const d = D.byId.get(+st.i.slice(1));
  const back = { ...st, i: '' };
  $('#back').href = urlFor(back);
  $('#detail').classList.toggle('missing', !d);
  if (!d) {
    document.title = 'Not found · The Library · Plates';
    $('#d-title').textContent = 'That picture isn’t in the Library';
    $('#d-who').textContent = 'It may have been withdrawn, or the address is mistyped. ';
    $('#d-who').append(h('a', { href: urlFor({}), text: 'Search the Library', onclick: e => { e.preventDefault(); go({}); } }));
    return;
  }
  document.title = d.title + ' · Plates';
  const j = await shard(d.slug), it = j.byId.get(d.id);
  const src = imgUrl(d);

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
      '. Use it, change it and sell what you make, anywhere. Credit isn’t required.');
  } else if (lic) {
    $('#d-rights').append(`Not public domain: the artist released it under `,
      h('a', { href: lic.url, text: lic.name, rel: 'license' }),
      '. Use it, change it and sell what you make, anywhere, as long as you give the credit below.');
  } else {
    $('#d-rights').textContent = `Public domain in the UK and the US: ${it.rights}. Scan: ${it.scan}. ` +
      'Use it, change it and sell what you make, in the UK and the US.';
  }
  $('#d-rights-note').hidden = !!lic;
  $('#d-credit-note').textContent = needsCredit(it) ? 'The licence requires a credit. Copy this one (a change you make keeps the same credit):' :
    'Credit isn’t required, but here’s one:';
  const credit = creditLine(d, it);
  $('#d-credit').textContent = credit;
  $('#d-copy').onclick = async () => {
    try { await navigator.clipboard.writeText(credit); say('Credit line copied.'); } catch { say('Couldn’t copy: select the text instead.'); }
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
    a.onclick = e => { e.preventDefault(); saveFile(a.href, a.download); };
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
  $('#d-token').href = tokenLink('../table/tokens/', d, it, location.href);

  const desc = $('#d-desc'); desc.hidden = !it.description; desc.textContent = it.description || '';
  const tags = $('#d-tags'); tags.textContent = '';
  for (const t of it.tags.slice(0, 16)) tags.append(h('a', { href: urlFor({ q: t }), text: t, onclick: e => { e.preventDefault(); go({ q: t }); } }));

  const rel = D.docs.filter(x => x.slug === d.slug && x.book === d.book && x.id !== d.id);
  const near = rel.sort((a, b) => Math.abs(a.order - d.order) - Math.abs(b.order - d.order)).slice(0, 18).sort((a, b) => a.order - b.order);
  $('#rel-h').textContent = d.book ? `More from ${d.book}` : `More from ${j.name}`;
  const rg = $('#d-related'); rg.textContent = '';
  rg.append(...near.map(x => card(x, { ...back })));
  $('#d-related').closest('section').hidden = !near.length;

  const like = (it.similar || []).map(i => D.byId.get(i)).filter(Boolean);
  const sg = $('#d-similar'); sg.textContent = '';
  sg.append(...like.map(x => card(x, { ...back })));
  sg.closest('section').hidden = !like.length;
}

// --- the page ------------------------------------------------------------------------------
let lastBrowse = null, lastDetail = null, wired = false;
async function render() {
  const st = readState();
  $('#q').value = st.q;
  const detail = !!st.i;
  $('#browse').hidden = detail; $('#detail').hidden = !detail;
  if (detail) {
    await renderDetail(st); scrollTo(0, 0);
    if (wired) $('#d-title').focus({ preventScroll: true });   // not on first load: the page itself is the start
    lastDetail = st.i; return;
  }
  document.title = st.q ? `${st.q} · The Library · Plates` : 'The Library · Plates';
  if (st.q && !lookOff()) wantLook(lookArrived);
  const key = urlFor({ ...st, i: '' });
  if (key !== lastBrowse) { renderBrowse(st); lastBrowse = key; }
  const y = scrolls.get(location.search);
  if (y != null) requestAnimationFrame(() => scrollTo(0, y));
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
  $('#q').focus({ preventScroll: true });
}
// The look tables came after the results were drawn: draw them again, but not under someone who
// has already scrolled down them or moved into them (their next search has the lot). Only the
// results: the search box may hold letters typed since.
function lookArrived() {
  const st = readState();
  if (!st.i && st.q && scrollY < 300 && !$('#grid').contains(document.activeElement)) renderBrowse(st);
}

function wire() {
  let t;
  $('#q').addEventListener('focus', () => { if (D.docs.length && !lookOff()) wantLook(lookArrived); });
  $('#q').addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => go({ ...readState(), q: $('#q').value.trim(), i: '' }, { replace: !!readState().q && !readState().i }), 160);
  });
  $('#find').addEventListener('submit', e => { e.preventDefault(); clearTimeout(t); go({ ...readState(), q: $('#q').value.trim(), i: '' }); });
  // the skip link: focus the results (or the picture) without touching the address
  $('#skip')?.addEventListener('click', e => {
    e.preventDefault();
    const t = $('#detail').hidden ? $('#results') : $('#detail');
    t.focus({ preventScroll: true }); t.scrollIntoView({ block: 'start' });
  });
  $('#sort').addEventListener('change', () => go({ ...readState(), sort: $('#sort').value }, { replace: true }));
  $('#more').addEventListener('click', () => showMore(readState()));
  // Two more pages load by themselves as you scroll; after that it's the button, so the footer
  // (Rights, AI, Takedown) can be reached.
  new IntersectionObserver(es => { if (es.some(e => e.isIntersecting) && !$('#browse').hidden && autoLoads < 2) { autoLoads++; showMore(readState()); } },
    { rootMargin: '600px' }).observe($('#more-wrap'));
  addEventListener('popstate', render);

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
    e.preventDefault();
    if (history.state?.fromList) history.back(); else go({ ...readState(), i: '' });
  });
  $('#d-unblur').addEventListener('click', () => { $('#d-img').parentElement.classList.remove('blurred'); $('#d-unblur').hidden = true; });
}

(async () => {
  wire();
  try { await load(); } catch (e) {
    console.error(e);
    $('#summary').textContent = 'The catalogue didn’t load. Check your connection and reload the page.';
    return;
  }
  await render(); wired = true;
})();
