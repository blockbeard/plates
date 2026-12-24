// The Table's front page: Creatures and Scenes, a category's pictures, search, and a quick look at
// one picture with "Make a token" and drag-out. The address holds the state
// (?door=scenes, ?t=dragon, ?q=troll, &i=C1010000333) so every view can be linked and Back works.
import { search } from '../../library/js/search.js';
import { withLook, lookOff, setLookOff } from '../../library/js/look.js';
import { C, loadCatalogue, wantLook, imgUrl, shard, creditLine, needsCredit, dragFile, pictureDrag, estLabel, fileName, tokenLink, downloads, saveFile } from '../../js/catalogue.js';
import { DOORS, LABELS, MIN, doorIndex, category, cover } from './doors.js';

const $ = s => document.querySelector(s);
const PAGE = 120;
const nf = new Intl.NumberFormat('en-GB');
let dIndex = null;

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
  for (const k of kids.flat(Infinity)) if (k != null) el.append(k);
  return el;
}
let statusTimer;
function say(msg) {
  const s = $('#status'); s.textContent = msg; s.classList.add('on');
  clearTimeout(statusTimer); statusTimer = setTimeout(() => s.classList.remove('on'), 2600);
}

// --- state in the address ------------------------------------------------------------------
function readState() {
  const p = new URLSearchParams(location.search);
  return { door: p.get('door') || '', t: p.get('t') || '', q: p.get('q') || '', i: p.get('i') || '' };
}
function urlFor(st) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(st)) if (v) p.set(k, v);
  const s = p.toString();
  return location.pathname + (s ? '?' + s : '');
}
const scrolls = new Map();
function go(st, { replace = false } = {}) {
  const url = urlFor(st);
  if (url === location.pathname + location.search) return render();
  if (!replace) scrolls.set(location.search, scrollY);
  // a closer look remembers that it added a step, so closing it can step back instead
  const look = st.i ? { look: replace ? !!history.state?.look : true } : null;
  history[replace ? 'replaceState' : 'pushState'](look, '', url);
  render();
}
const link = (st, el) => {
  el.href = urlFor(st);
  el.addEventListener('click', e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); go(st); });
  return el;
};
const doorOf = term => DOORS.find(d => d.rows.some(r => r.terms.includes(term)));

// --- the front: two doors, each a set of categories ------------------------------------------
let front = null;     // built once: [{door, rows: [{name, tiles: [{term, n, cover}]}]}]
function buildFront() {
  const used = new Set();
  return DOORS.map(door => ({ door, rows: door.rows.map(row => ({ name: row.name, tiles: row.terms.map(term => {
    const list = category(dIndex, C.vocabJson, C.docs, term, door);
    const c = cover(dIndex, C.vocabJson, C.docs, term, { ...door, exclude: used });
    if (c != null) used.add(c);
    return { term, n: list.length, cover: c };
  }).filter(t => t.n >= MIN) })).filter(r => r.tiles.length) }));
}

function renderFront(st) {
  document.title = 'The Table · Plates';
  front ||= buildFront();
  const box = $('#front'); box.textContent = '';
  const only = DOORS.some(d => d.key === st.door) ? st.door : '';     // an unknown door shows both
  box.append(h('h1', { class: 'sr', text: 'The Table' }));
  for (const { door, rows } of front) {
    if (only && only !== door.key) continue;
    box.append(h('section', { class: 'door ' + door.key, 'aria-labelledby': 'h-' + door.key },
      h('div', { class: 'door-head' }, h('h2', { id: 'h-' + door.key, text: door.name }), h('p', { text: door.blurb })),
      rows.map(r => [h('h3', { text: r.name }), h('ul', { class: 'tiles' }, r.tiles.map(t => {
        const d = t.cover != null ? C.docs[t.cover] : null;
        return h('li', {}, link({ t: t.term }, h('a', {},
          h('span', { class: 'pic' }, d ? h('img', { src: imgUrl(d), alt: '', loading: 'lazy', decoding: 'async' }) : null),
          h('span', { class: 'label' }, h('span', { text: LABELS[t.term] || t.term }), h('span', { class: 'n', text: nf.format(t.n) })))));
      }))])));
  }
}

// --- a list of pictures: a category or a search -------------------------------------------
let shown = [], showing = 0, byWord = Infinity, lastList = null, wired = false;

function card(d, st) {
  const a = (d.tw && d.th) ? d.tw / d.th : 0.75;
  return h('li', { class: d.blur ? (d.blur === 2 ? 'blur sensitive' : 'blur') : null, style: `--a:${a.toFixed(3)}` },
    link({ ...st, i: d.key }, h('a', { 'data-key': d.key },
      h('img', { src: imgUrl(d), alt: d.title, loading: 'lazy', decoding: 'async', width: d.tw || null, height: d.th || null }))),
    h('span', { class: 'cap', text: d.title + (d.artist ? ' · ' + d.artist : '') }));
}
function showMore(st) {
  const next = shown.slice(showing, showing + PAGE);
  next.forEach((d, n) => {
    if (showing + n === byWord) $('#grid').append(h('li', { class: 'bylook' }, h('h2', { text: byWord ? 'These look like it' : `Pictures that look like “${st.q}”` }),
      h('p', { text: 'Matched by what the picture looks like, not by its title, so expect a few surprises. ' },
        h('button', { type: 'button', class: 'quiet', text: 'Hide these', onclick: () => chooseLook(true) }))));
    $('#grid').append(card(d, st));
  });
  showing += next.length;
  $('#more-wrap').hidden = showing >= shown.length;
}

function listFor(st) {
  byWord = Infinity;
  if (st.t) {
    const door = doorOf(st.t) || {};
    return category(dIndex, C.vocabJson, C.docs, st.t, door).map(i => C.docs[i]);
  }
  const r = search(C.index, C.vocab, st.q);
  if (!r.hits) return [];
  const l = withLook(lookOff() ? null : C.look, st.q, r.hits);
  byWord = l.hits.length;
  return [...l.hits, ...l.looked].map(([i]) => C.docs[i]);
}

function renderList(st) {
  const base = { t: st.t, q: st.q };
  const key = urlFor(base);
  if (key === lastList) return;
  lastList = key;
  shown = listFor(st); showing = 0;
  $('#grid').textContent = '';
  const crumbs = $('#crumbs'); crumbs.textContent = '';
  const door = st.t && doorOf(st.t);
  const name = st.t ? (door ? LABELS[st.t] || st.t : 'No such category') : `Search: “${st.q}”`;
  crumbs.append(link({}, h('a', { text: 'The Table' })));
  if (door) crumbs.append(' › ', link({ door: door.key }, h('a', { text: door.name })));
  $('#list-h').textContent = name;
  document.title = (st.t ? name : st.q) + ' · The Table · Plates';
  const n = shown.length, sum = $('#summary'); sum.textContent = '';
  if (st.q && !byWord && n) sum.textContent = `No titles or tags match, but ${nf.format(n)} ${n === 1 ? 'picture looks' : 'pictures look'} like it. Click one for a closer look and to make a token.`;
  else if (n) sum.textContent = `${nf.format(Math.min(n, byWord))} ${Math.min(n, byWord) === 1 ? 'picture' : 'pictures'}` + (n > byWord ? `, and ${nf.format(n - byWord)} more by look` : '') +
    (door?.landscapeFirst ? ', wide ones first' : '') + '. Click one for a closer look and to make a token.';
  else if (st.t && !door) sum.append(`There’s no category called “${st.t}”. `, link({}, h('a', { text: 'Browse the doors' })), ' or search above.');
  else sum.textContent = `Nothing matches “${st.q}”. Try a broader word (creature rather than owlbear), or browse the doors.`;
  if (st.q && lookOff()) sum.append(' ', h('button', { type: 'button', class: 'quiet', text: 'Also search by look', onclick: () => chooseLook(false) }));
  if (n) showMore(base);
}

// --- a closer look -------------------------------------------------------------------------
let lookToken = 0;
async function renderLook(st) {
  const dlg = $('#look'), d = C.byId.get(+st.i.slice(1));
  if (!d) { if (dlg.open) dlg.close(); return; }
  const me = ++lookToken;
  const src = imgUrl(d), blurred = d.blur && document.body.classList.contains('blurring');
  const img = $('#l-img');
  img.src = src; img.alt = d.title;
  img.classList.toggle('blurred', blurred); $('#l-unblur').hidden = !blurred;
  $('#l-title').textContent = d.title;
  $('#l-who').textContent = [d.artist, d.year || estLabel(d.est), d.collection !== d.artist && d.collection].filter(Boolean).join(' · ');
  $('#l-token').removeAttribute('href'); $('#l-credit').textContent = '';
  const page = new URL('../library/?i=' + d.key, location.href).href;
  $('#l-page').href = page;
  const dl = $('#l-download'); dl.href = src; dl.download = fileName(d.title, d.key, '.webp'); dl.onclick = null;
  dl.textContent = 'Download';
  img.ondragstart = e => e.dataTransfer.setData('DownloadURL', `image/webp:${dl.download.replace(/:/g, ' ')}:${src}`);
  dragFile(img, '');

  const pos = shown.indexOf(d);
  $('#l-pos').textContent = pos >= 0 ? `${nf.format(pos + 1)} of ${nf.format(shown.length)}` : '';
  $('#l-prev').disabled = pos <= 0; $('#l-next').disabled = pos < 0 || pos >= shown.length - 1;
  $('#l-prev').onclick = () => pos > 0 && go({ ...st, i: shown[pos - 1].key }, { replace: true });
  $('#l-next').onclick = () => pos >= 0 && pos < shown.length - 1 && go({ ...st, i: shown[pos + 1].key }, { replace: true });
  if (!dlg.open) dlg.showModal();

  const it = (await shard(d.slug)).byId.get(d.id);
  if (me !== lookToken || !it) return;
  $('#l-credit').textContent = (needsCredit(it) ? `Credit required (${it.licence.name}): ` : 'Credit, if you like: ') + creditLine(d, it);
  $('#l-token').href = tokenLink('tokens/', d, it, page);
  // The A6 print size (plan §5) once the picture's details are in: big enough for a VTT scene.
  const f = downloads(d, it)[0];
  if (f) {
    dl.href = f.url; dl.download = fileName(d.title, d.key, f.ext);
    dl.textContent = `Download (${nf.format(f.w)} × ${nf.format(f.h)} px)`;
    dl.onclick = e => { e.preventDefault(); saveFile(dl.href, dl.download); };
    const type = f.ext === '.png' ? 'image/png' : 'image/jpeg';
    img.ondragstart = e => pictureDrag(e, img, dl.download)
      || e.dataTransfer.setData('DownloadURL', `${type}:${dl.download.replace(/:/g, ' ')}:${f.url}`);
    dragFile(img, f.url);
  }
}

// --- the page ------------------------------------------------------------------------------
function render() {
  const st = readState();
  $('#q').value = st.q;
  const listing = !!(st.t || st.q);
  $('#front').hidden = listing; $('#list').hidden = !listing;
  for (const a of document.querySelectorAll('.tabs a')) {
    const cur = !listing && a.dataset.door === st.door;
    if (cur) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  const was = lastList;
  if (st.q && !lookOff()) wantLook(lookArrived);
  if (listing) renderList(st); else { lastList = null; renderFront(st); }
  // a new list opened from a tile or a search: focus its heading, so keyboard users start there
  // (not while typing in the search box, which keeps its focus)
  if (listing && wired && lastList !== was && document.activeElement !== $('#q')) $('#list-h').focus({ preventScroll: true });
  if (st.i) renderLook(st); else if ($('#look').open) $('#look').close();
  if (!st.i) { const y = scrolls.get(location.search); requestAnimationFrame(() => scrollTo(0, y ?? 0)); }
}

function chooseLook(off) {
  setLookOff(off);
  lastList = null; render();
  if (!off) wantLook(lookArrived);
  $('#q').focus({ preventScroll: true });
}
// The look tables came after the results were drawn: draw them again, but not under someone who
// has already scrolled down them, moved into them or opened one (their next search has the lot).
function lookArrived() {
  const st = readState();
  if (st.q && !st.i && scrollY < 300 && !$('#grid').contains(document.activeElement)) { lastList = null; renderList(st); }
}

function wire() {
  let t;
  $('#q').addEventListener('focus', () => { if (C.docs.length && !lookOff()) wantLook(lookArrived); });
  $('#q').addEventListener('input', () => {
    clearTimeout(t);
    const q = $('#q').value.trim();
    t = setTimeout(() => go(q ? { q } : {}, { replace: !!readState().q }), 200);
  });
  $('#find').addEventListener('submit', e => { e.preventDefault(); clearTimeout(t); const q = $('#q').value.trim(); go(q ? { q } : {}); });
  for (const a of document.querySelectorAll('.tabs a')) link(a.dataset.door ? { door: a.dataset.door } : {}, a);
  $('#more').addEventListener('click', () => { const s = readState(); showMore({ t: s.t, q: s.q }); });
  new IntersectionObserver(es => {
    if (es.some(e => e.isIntersecting) && !$('#list').hidden) { const s = readState(); showMore({ t: s.t, q: s.q }); }
  }, { rootMargin: '600px' }).observe($('#more-wrap'));
  addEventListener('popstate', render);

  const dlg = $('#look');
  const closeLook = () => {
    const s = readState();
    if (!s.i) return;
    if (history.state?.look) history.back(); else go({ ...s, i: '' }, { replace: true });
  };
  $('#l-close').addEventListener('click', closeLook);
  dlg.addEventListener('cancel', e => { e.preventDefault(); closeLook(); });
  dlg.addEventListener('click', e => { if (e.target === dlg) closeLook(); });
  dlg.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') $('#l-prev').click();
    if (e.key === 'ArrowRight') $('#l-next').click();
  });
  $('#l-unblur').addEventListener('click', () => { $('#l-img').classList.remove('blurred'); $('#l-unblur').hidden = true; });
  $('#l-token').addEventListener('click', e => { if (!$('#l-token').getAttribute('href')) { e.preventDefault(); say('One moment…'); } });

  let on = true;
  try { on = localStorage.getItem('plates-blur') !== 'off'; } catch { /* storage blocked: blur stays on */ }
  $('#blur-on').checked = on; document.body.classList.toggle('blurring', on);
  $('#blur-on').addEventListener('change', () => {
    const v = $('#blur-on').checked; document.body.classList.toggle('blurring', v);
    try { localStorage.setItem('plates-blur', v ? 'on' : 'off'); } catch { /* private window */ }
    if (readState().i) renderLook(readState());
  });
}

(async () => {
  wire();
  try { await loadCatalogue('../data/'); } catch (e) {
    console.error(e);
    $('#front').textContent = 'The catalogue didn’t load. Check your connection and reload the page.';
    return;
  }
  dIndex = doorIndex(C.docs);
  $('#built').textContent = `${nf.format(C.docs.length)} pictures.`;
  render(); wired = true;
})();
