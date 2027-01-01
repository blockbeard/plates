// Plans: floor plans by place. The front (kinds of building, countries), the results, and a page
// for each place with its plans, its pictures and its neighbours. Each plan opens on the Pictures
// page, which has the rights, the credit and the downloads. The address holds the state
// (?q=inn&w=England, ?p=harlech-castle-wales), as there.
import { placesFrom, results, nearby, alike, hash, FACETS } from './places.js';
import { thumbProps, rowWidth, boxWidth, watchPictures } from '../js/thumbs.js';
import { chosen, toggle } from '../js/filters.js';
import { putAway, tapped, settled } from '../js/touch.js';

const $ = s => document.querySelector(s), PAGE = 60, nf = new Intl.NumberFormat('en-GB');
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null) el.append(k);
  return el;
}
let D = null, cfg = null;
const many = (n, one, more) => `${nf.format(n)} ${n === 1 ? one : more}`;
const cap = s => s && s[0].toUpperCase() + s.slice(1);
const label = {
  t: v => D.label.get(v) || 'Other buildings', w: v => v || 'Not known', r: v => v || 'Not known', f: cap,
  h: v => ({ pictures: 'Pictures of the building', plans: 'More than one plan' })[v], y: v => (v === '0' ? 'Undated' : v + 's'),
};
const whereIs = p => [p.region, p.country].filter(Boolean).join(', ');
const counted = p => many(p.plans.length, 'plan', 'plans') + (p.others.length ? ` · ${many(p.others.length, 'picture', 'pictures')}` : '');

// --- state in the address ------------------------------------------------------------------
const KEYS = ['q', ...FACETS.map(f => f.key), 'sort', 'all', 'p'];
function readState() { const u = new URLSearchParams(location.search); return Object.fromEntries(KEYS.map(k => [k, u.get(k) || ''])); }
const narrowed = st => !!st.q || FACETS.some(f => st[f.key]);
const isFront = st => !st.p && !st.all && !st.sort && !narrowed(st);
const unfiltered = st => ({ ...st, ...Object.fromEntries(FACETS.map(f => [f.key, ''])), p: '' });
const orAll = st => (narrowed(st) ? st : { ...st, all: '1' });
function urlFor(st) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(st)) if (v && (k !== 'all' || !narrowed(st))) u.set(k, v);
  const s = u.toString(); return location.pathname + (s ? '?' + s : '');
}
const scrolls = new Map();
let byLink = false;       // came here by a link on the page: start at the heading
function go(st, { replace = false } = {}) {
  const url = urlFor(st);
  if (url === location.pathname + location.search) return render();
  if (!replace) scrolls.set(location.search, scrollY);
  history[replace ? 'replaceState' : 'pushState'](replace ? history.state : { fromList: !!st.p && !readState().p }, '', url);
  byLink = !replace; render();
}
/** A real link that also works without leaving the page. */
function follow(st, a) {
  a.href = urlFor(st);
  a.addEventListener('click', e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); tapped(a); go(st); });
  return a;
}

// --- pieces --------------------------------------------------------------------------------
function thumb(d, width, alt = '') { return h('img', { alt, loading: 'lazy', decoding: 'async', ...thumbProps(cfg, d, width) }); }
const SHEET = { vw: 44, px: 230, pad: 10 }, LARGE = { vw: 92, px: 400, pad: 10 }, TILE = { vw: 44, px: 170, pad: 8 };
function placeCard(p, st) {
  return h('li', {}, follow({ ...st, p: p.slug }, h('a', { 'data-p': p.slug },
    h('span', { class: 'sheet' }, thumb(p.plans[0], boxWidth(p.plans[0], SHEET))),
    h('span', { class: 'name', text: p.name }),
    h('span', { class: 'at', text: [D.group.has(p.type) ? cap(p.type) : '', whereIs(p)].filter(Boolean).join(' · ') }),
    h('span', { class: 'n', text: counted(p) }))));
}

// --- the front -----------------------------------------------------------------------------
function renderFront() {
  document.title = 'Plans · Plates';
  const box = $('#tiles');
  if (box.childElementCount) return;
  $('#f-count').textContent = nf.format(D.places.length);
  const n = new Map(), lands = new Map();
  for (const p of D.places) { n.set(p.type, (n.get(p.type) || 0) + 1); if (p.country) lands.set(p.country, (lands.get(p.country) || 0) + 1); }
  for (const [g, ts] of D.types) {
    const have = ts.filter(([t]) => n.get(t));
    if (!have.length) continue;
    const id = 'g-' + g.split(' ')[0].toLowerCase();
    box.append(h('section', { 'aria-labelledby': id }, h('h2', { id, text: g }), h('ul', { class: 'tiles' }, have.map(([t, l, , slug]) => {
      const p = D.bySlug.get(slug) || cover(t);
      return h('li', {}, follow({ t }, h('a', {}, h('span', { class: 'pic' }, thumb(p.plans[0], boxWidth(p.plans[0], TILE))),
        h('span', { class: 'label' }, h('span', { text: l }), ' ', h('span', { class: 'n', text: nf.format(n.get(t)) })))));
    }))));
  }
  $('#lands').append(...[...lands].sort((a, b) => a[0].localeCompare(b[0])).map(([w, c]) =>
    h('li', {}, follow({ w }, h('a', { text: w })), ' ', h('span', { class: 'n', text: nf.format(c) }))));
}
// a kind with no hand-picked tile (catalogue/places.json): a plan whose shape suits it, always the same one
function cover(t) {
  const list = D.places.filter(p => p.type === t);
  const fit = p => { const d = p.plans[0], a = d.tw / d.th; return Math.abs(Math.log(a / 1.33)); };
  return list.sort((a, b) => Math.floor(fit(a) * 4) - Math.floor(fit(b) * 4) || hash(a.slug) - hash(b.slug))[0];
}

// --- the results ---------------------------------------------------------------------------
let shown = [], showing = 0, autoLoads = 0, drawn = null;
function renderFacets(st, counts) {
  const box = $('#facets'), had = box.contains(document.activeElement) ? document.activeElement : null;
  const want = had && (had.dataset.fk ? [had.dataset.fk, had.dataset.fv] : had.dataset.chip ? [had.dataset.chip, null] : null);
  const opened = new Set([...box.querySelectorAll('details[open]')].map(d => d.dataset.k)), narrow = matchMedia('(max-width:860px)').matches;
  box.textContent = '';
  const on = FACETS.flatMap(f => chosen(st[f.key]).map(v => [f, v]));
  // changing the countries takes the region off: it belongs to one of them
  const flip = (f, v) => orAll({ ...st, [f.key]: toggle(st[f.key], v), ...(f.key === 'w' ? { r: '' } : {}), p: '' });
  if (on.length) box.append(h('div', { class: 'chips' }, on.map(([f, v]) => h('button', { class: 'chip', type: 'button', 'data-chip': f.key,
    'aria-label': `Remove filter: ${f.title}, ${label[f.key](v)}`, onclick: () => go(flip(f, v)) }, label[f.key](v) + ' ×')),
  on.length > 1 ? h('button', { class: 'quiet', type: 'button', text: 'Clear all filters', onclick: () => go(orAll(unfiltered(st))) }) : null));
  for (const f of FACETS) {
    if (f.only && !f.only(st) && !st[f.key]) continue;
    const m = counts[f.key]; let vals = [...m.keys()];
    if (f.fixed) vals = f.fixed.filter(v => m.has(v));
    else if (f.order === 'value') vals.sort((a, b) => (+a || 9999) - (+b || 9999));
    else vals.sort((a, b) => (a === '') - (b === '') || m.get(b) - m.get(a) || label[f.key](a).localeCompare(label[f.key](b)));
    if (f.key !== 't') vals = vals.filter(v => v !== '');
    const mine = chosen(st[f.key]);
    vals.unshift(...mine.filter(v => !vals.includes(v)));
    if (vals.length < 2 && !st[f.key] && f.key !== 'h') continue;
    if (!vals.length) continue;
    const cut = f.top && vals.length > f.top && !box.dataset['all' + f.key], list = cut ? vals.slice(0, f.top) : vals;
    list.unshift(...mine.filter(v => !list.includes(v)));
    box.append(h('details', { class: 'facet', 'data-k': f.key, open: !narrow || opened.has(f.key) || null }, h('summary', {}, h('h2', { text: f.title })),
      h('ul', {}, list.map(v => h('li', {}, h('button', { type: 'button', 'aria-pressed': String(mine.includes(v)), 'data-fk': f.key, 'data-fv': v,
        onclick: () => go(flip(f, v)) },
      h('span', { text: label[f.key](v) }), h('span', { class: 'n', text: nf.format(m.get(v) || 0) }))))),
      cut ? h('button', { class: 'all', type: 'button', onclick: () => { box.dataset['all' + f.key] = '1'; renderFacets(st, counts); box.querySelector(`details[data-k=${f.key}] li:nth-child(${f.top + 1}) button`)?.focus(); } }, `All ${vals.length}`) : null));
  }
  if (want) {
    const btns = [...box.querySelectorAll('button[data-fk]')];
    (btns.find(b => b.dataset.fk === want[0] && b.dataset.fv === want[1]) || btns.find(b => b.dataset.fk === want[0]) || box.querySelector('.chip') || btns[0])?.focus({ preventScroll: true });
  }
}
function showMore(st) {
  const next = shown.slice(showing, showing + PAGE);
  $('#grid').append(...next.map(p => placeCard(p, st)));
  showing += next.length; $('#more-wrap').hidden = showing >= shown.length;
}
function heading(st) {
  const all = (k, name) => chosen(st[k]).map(name).join(' or ');
  const what = st.t ? all('t', label.t) : 'Plans', at = [all('r', label.r), all('w', label.w)].filter(Boolean).join(', ');
  return what + (at ? ` in ${at}` : '') + (st.q ? ` matching “${st.q}”` : '');
}
function renderBrowse(st) {
  const r = results(D, st);
  renderFacets(st, r.counts);
  $('#sort').value = r.sort; $('#sort').querySelector('[value=rel]').disabled = !st.q;
  shown = r.list; showing = 0; autoLoads = 0; $('#grid').textContent = '';
  $('#r-title').textContent = heading(st);
  const plans = shown.reduce((n, p) => n + p.plans.length, 0), sum = $('#summary');
  sum.textContent = ''; sum.append(h('b', { text: many(shown.length, 'place', 'places') }), `, ${many(plans, 'plan', 'plans')}`);
  const more = st.q && shown.length && r.found > shown.length;      // a filter left on from before is easy to miss
  if (more) sum.append('. ', h('button', { type: 'button', class: 'quiet', text: `Without the filters: ${nf.format(r.found)}`, onclick: () => go(unfiltered(st)) }));
  if (!shown.length) {
    sum.textContent = 'No places';
    const filters = FACETS.flatMap(f => chosen(st[f.key])).length, them = filters > 1;
    if (filters && r.found) {
      $('#grid').append(h('li', { class: 'empty' }, st.q ? `Nothing matches “${st.q}” with ${them ? 'these filters' : 'this filter'}. ` : 'Nothing matches these filters. ',
        h('button', { type: 'button', class: 'tool', text: st.q ? `See ${nf.format(r.found)} without ${them ? 'them' : 'it'}` : 'Clear all filters', onclick: () => go(orAll(unfiltered(st))) })));
      $('#more-wrap').hidden = true; return;
    }
    if (r.maybe) {
      $('#grid').append(h('li', { class: 'empty' }, `Nothing matches “${st.q}”. Did you mean `, h('button', { type: 'button', class: 'quiet', text: r.maybe, onclick: () => go({ ...st, q: r.maybe }) }), '?'));
      $('#more-wrap').hidden = true; return;
    }
    $('#grid').append(h('li', { class: 'empty' }, st.q ? `Nothing matches “${st.q}”${FACETS.some(f => st[f.key]) ? ' with these filters' : ''}. Try a kind of building (inn, mill, temple) or a country${st.q ? ', or ' : '.'}` : 'Nothing matches these filters.',
      st.q ? h('a', { href: '../pictures/?q=' + encodeURIComponent(st.q), text: 'look for it in the pictures' }) : null, st.q ? '.' : null));
    $('#more-wrap').hidden = true; return;
  }
  showMore(st);
}

// --- one place -----------------------------------------------------------------------------
const picUrl = d => '../pictures/?i=' + d.key;
function renderPlace(st) {
  const p = D.bySlug.get(st.p), back = { ...st, p: '' };
  $('#back').href = urlFor(isFront(back) ? {} : back); $('#back').textContent = isFront(back) ? '← All plans' : '← Back to the results';
  $('#place').classList.toggle('missing', !p);
  document.title = (p ? p.name : 'Not found') + ' · Plans · Plates';
  $('#p-title').textContent = p ? p.name : 'That place isn’t here';
  const who = $('#p-who'); who.textContent = '';
  if (!p) { who.append('It may have been renamed, or the address is mistyped. ', follow({}, h('a', { text: 'See all the plans' }))); return; }
  const bits = [D.label.has(p.type) && follow({ t: p.type }, h('a', { text: label.t(p.type) })),
    p.region && follow({ w: p.country, r: p.region }, h('a', { text: p.region })), p.country && follow({ w: p.country }, h('a', { text: p.country }))].filter(Boolean);
  bits.forEach((b, i) => who.append(i ? ' · ' : '', b));
  if (p.from) who.append(` · ${p.from === p.to ? 'from ' + p.from : `drawn ${p.from} to ${p.to}`}`);
  $('#p-note').textContent = `Open ${p.plans.length === 1 ? 'the' : 'a'} plan to zoom in, download it or make a token.`;
  $('#p-plans').textContent = '';
  // "Harlech Castle: ground plan" under the heading Harlech Castle needs only "Ground plan"
  const short = d => cap(d.title.startsWith(p.name + ': ') ? d.title.slice(p.name.length + 2) : d.title);
  $('#p-plans').append(...p.plans.map(d => h('li', {}, h('a', { href: picUrl(d) }, h('span', { class: 'sheet' }, thumb(d, boxWidth(d, LARGE))), h('span', { class: 'name', text: short(d) })))));
  const others = $('#p-others'); others.textContent = '';
  others.append(...p.others.slice(0, 24).map(d => h('li', { style: `--a:${((d.tw / d.th) || .75).toFixed(3)}`, class: d.blur ? 'blur' : null },
    h('a', { href: picUrl(d) }, thumb(d, rowWidth(d, { small: true }), d.title)), h('span', { class: 'cap', text: d.title }))));
  others.closest('section').hidden = !p.others.length;
  for (const [sel, list, title] of [['#p-near', nearby(D, p), `Also in ${p.region}`], ['#p-like', alike(D, p), `${label.t(p.type)} elsewhere`]]) {
    const ul = $(sel), sec = ul.closest('section'); ul.textContent = ''; sec.hidden = !list.length;
    sec.querySelector('h2').textContent = title; ul.append(...list.map(x => placeCard(x, {})));
  }
}

// --- the page ------------------------------------------------------------------------------
let lastPlace = null, wired = false;
function render() {
  const st = readState(), front = isFront(st), place = !!st.p;
  settled();
  // the address holds the search without its last space: leave the box alone, or "round tower" can't be typed
  if ($('#q').value.trim() !== st.q) $('#q').value = st.q;
  $('#front').hidden = !front; $('#browse').hidden = front || place; $('#place').hidden = !place;
  document.body.classList.toggle('fronting', front);
  if (place) {
    renderPlace(st); scrollTo(0, 0); if (wired) $('#p-title').focus({ preventScroll: true });
    lastPlace = st.p; byLink = false; return;
  }
  const y = scrolls.get(location.search);
  if (front) renderFront();
  else {
    document.title = heading(st) + ' · Plates';
    const key = urlFor(st);
    if (key !== drawn) { renderBrowse(st); drawn = key; }
    if (byLink && !lastPlace && document.activeElement !== $('#q') && !$('#facets').contains(document.activeElement)) $('#r-title').focus({ preventScroll: true });
  }
  if (y != null || byLink) requestAnimationFrame(() => scrollTo(0, y ?? 0));
  // back from a place: its card has the focus again
  if (lastPlace) { const a = document.querySelector(`#grid a[data-p="${CSS.escape(lastPlace)}"]`); if (a && !front) requestAnimationFrame(() => a.focus({ preventScroll: true })); lastPlace = null; }
  byLink = false;
}
function wire() {
  watchPictures();
  let t;
  const typed = () => { const st = readState(), q = $('#q').value.trim(); return { ...st, q, p: '', all: q || narrowed({ ...st, q: '' }) ? '' : st.all, sort: st.sort === 'rel' ? '' : st.sort }; };
  $('#q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => go(typed(), { replace: !!readState().q && !readState().p }), 160); });
  $('#find').addEventListener('submit', e => { e.preventDefault(); clearTimeout(t); putAway($('#q')); go(typed()); });
  $('#skip').addEventListener('click', e => { e.preventDefault(); const m = [$('#place'), $('#front'), $('#results')].find(x => !x.hidden && !x.closest('[hidden]')); m.focus({ preventScroll: true }); m.scrollIntoView({ block: 'start' }); });
  $('#sort').addEventListener('change', () => go({ ...readState(), sort: $('#sort').value }, { replace: true }));
  follow({ all: '1' }, $('#f-all'));
  $('#more').addEventListener('click', () => { const n = showing; showMore(readState()); $('#grid').children[n]?.querySelector('a').focus({ preventScroll: true }); });
  new IntersectionObserver(es => { if (es.some(e => e.isIntersecting) && !$('#browse').hidden && autoLoads < 2) { autoLoads++; showMore(readState()); } }, { rootMargin: '600px' }).observe($('#more-wrap'));
  $('#back').addEventListener('click', e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); if (history.state?.fromList) history.back(); else go({ ...readState(), p: '' }); });
  addEventListener('popstate', () => { byLink = false; render(); });
  let on = true; try { on = localStorage.getItem('plates-blur') !== 'off'; } catch { /* storage blocked: blur stays on */ }
  document.body.classList.toggle('blurring', on);
}
(async () => {
  wire();
  try {
    const get = p => fetch('../data/' + p).then(r => { if (!r.ok) throw new Error(p + ': ' + r.status); return r.json(); });
    const [c, j] = await Promise.all([get('config.json'), get('plans.json')]);
    cfg = c; D = placesFrom(j);
    $('#built').textContent = `Rights checked for ${cfg.rightsYear}.`;
  } catch (e) {
    console.error(e); $('#summary').textContent = 'The plans didn’t load. Check your connection and reload the page.';
    $('#browse').hidden = false; $('#front').hidden = true; return;
  }
  render(); wired = true;
})();
