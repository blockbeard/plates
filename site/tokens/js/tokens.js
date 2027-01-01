// Tokens: the ready-made sets. Each creature is a square of art (tools/tokens.py) drawn in the
// chosen look by the token maker's own code, so a downloaded token is the same as one made there.
// The address holds the set, name and type (?set=old&q=wolf); ticks last for the visit, and the
// look, its custom colours, the size and swapped pictures are kept in this browser.
import { putAway } from '../../js/touch.js';
import { readTokens, findCreatures, byType, makerCrop, credit, needsCredit, creditsText, creditNotice } from './sets.js';
import { normaliseStyle, SHIPPED, shippedStyle, PALETTES, customStyle, isColour } from '../make/js/presets.js';
import { renderToken, makeCanvas } from '../make/js/render.js';
import { tokenText } from '../make/js/pngmeta.js';
import { makeZip } from '../make/js/zip.js';
import { safeName, hashSeed, pngNow, pngBlob, dataUrl, download, dragPng } from '../make/js/files.js';
import * as db from '../make/js/store.js';

const $ = s => document.querySelector(s);
const DATA = '../data/', GRID = 224;
const S = { sets: [], creatures: [], byId: new Map(), cfg: null, style: shippedStyle(SHIPPED[0]), frame: null, look: SHIPPED[0].id, colours: { ...PALETTES[0] }, size: 400,
  own: [], frames: new Map(), swaps: {}, chosen: new Set() };

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null) el.append(k);
  return el;
}
let statusTimer;
function say(msg) {
  const s = $('#status'); s.textContent = msg; s.classList.add('on');
  clearTimeout(statusTimer); statusTimer = setTimeout(() => s.classList.remove('on'), 3500);
}
const remember = (k, v) => { try { localStorage.setItem('plates-token-' + k, v); } catch { /* storage blocked: only for this visit */ } };
const recall = k => { try { return localStorage.getItem('plates-token-' + k); } catch { return null; } };
const nTokens = n => `${n} ${n === 1 ? 'token' : 'tokens'}`;

// --- the art ---------------------------------------------------------------------------------
const picOf = c => c.pics.find(p => p.f === S.swaps[c.id]) || c.pics[0];
const art = new Map();      // small squares, once loaded
function load(file) {
  const im = new Image(); im.src = `${DATA}tok/${file}.webp`;
  return im.decode().then(() => im);
}
function small(p) {
  if (!art.has(p.f)) art.set(p.f, load('s-' + p.f).catch(e => { art.delete(p.f); throw e; }));
  return art.get(p.f);
}
const CENTRE = { x: 0.5, y: 0.5, zoom: 1, rot: 0 };
const drawIn = ({ style, frame }, im, size, c) => renderToken({ size, src: im, crop: CENTRE, style, frame, seed: hashSeed(c.id) });
const draw = (im, size, c) => drawIn(S, im, size, c);

async function paint(canvas, c, p, size = GRID) {
  const want = canvas.dataset.want = p.f + '|' + S.look + JSON.stringify(S.look === CUSTOM ? S.colours : '');
  const im = await small(p);
  if (canvas.dataset.want !== want) return;
  canvas.width = canvas.height = size;
  canvas.getContext('2d').drawImage(draw(im, size, c), 0, 0);
}
// what goes into the PNG: the same facts the token maker writes
const pageOf = p => new URL('../pictures/?i=' + p.key, location.href).href;
const textOf = (c, p) => tokenText({ name: `${c.name} (${p.title})`, author: p.it.artist, credit: credit(p), licence: needsCredit(p.it) ? p.it.licence.name : '', from: pageOf(p) });

// --- state in the address --------------------------------------------------------------------
function readState() {
  const p = new URLSearchParams(location.search), set = p.get('set');
  return { set: S.sets.some(s => s.key === set) ? set : S.sets[0].key, q: p.get('q') || '', type: S.types.includes(p.get('type')) ? p.get('type') : '', sort: p.get('sort') === 'type' ? 'type' : '' };
}
function urlFor(st) {
  const p = new URLSearchParams();
  if (st.set !== S.sets[0].key) p.set('set', st.set);
  if (st.q) p.set('q', st.q);
  if (st.type) p.set('type', st.type);
  if (st.sort) p.set('sort', st.sort);
  const s = p.toString();
  return location.pathname + (s ? '?' + s : '');
}
function go(st, { replace = true } = {}) {
  history[replace ? 'replaceState' : 'pushState'](null, '', urlFor(st));
  render();
}

// --- the grid --------------------------------------------------------------------------------
const seen = new IntersectionObserver(es => {
  for (const e of es) if (e.isIntersecting) { seen.unobserve(e.target); e.target._paint(); }
}, { rootMargin: '400px' });

function card(c) {
  const cv = h('canvas', { width: GRID, height: GRID }), rim = h('span', { class: 'rim' }, cv);
  const li = h('li', { 'data-id': c.id },
    h('button', { class: 'card', type: 'button', onclick: () => openCard(c) }, rim, h('span', { text: c.name })),
    h('label', { class: 'tick' }, h('input', { type: 'checkbox', 'aria-label': `Choose ${c.name}`, onchange: e => choose(c, e.target.checked) })));
  li._paint = () => paint(cv, c, picOf(c)).then(() => rim.classList.remove('didnt'), () => rim.classList.add('didnt'));
  return li;
}
const cards = new Map();       // kept, so typing doesn't redraw
function render() {
  const st = readState(), set = S.sets.find(s => s.key === st.set);
  if (document.activeElement !== $('#q')) $('#q').value = st.q;
  $('#type').value = st.type; $('#sort').value = st.sort;
  for (const a of $('#sets').children) {
    if (a.dataset.set === st.set) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    a.href = urlFor({ ...st, set: a.dataset.set });
  }
  const inSet = S.creatures.filter(c => c.sets.includes(st.set)).length;
  $('#blurb').textContent = set.blurb;
  $('#srd').textContent = set.credit || '';
  const { list, elsewhere } = findCreatures(S.creatures, st);
  $('#all').hidden = false; $('#all').textContent = `Download all ${inSet}`;
  const grid = $('#grid'); grid.textContent = '';
  for (const [kind, some] of st.sort ? byType(list, S.types) : [[null, list]]) {
    if (kind) grid.append(h('li', { class: 'kind' }, h('h2', { text: kind }), h('span', { text: String(some.length) })));
    for (const c of some) {
      if (!cards.has(c.id)) cards.set(c.id, card(c));
      const li = cards.get(c.id);
      grid.append(li); seen.observe(li);
    }
  }
  if (!list.length) {
    const other = S.sets.find(s => s.key !== st.set);
    grid.append(h('li', { class: 'empty' }, `No ${st.type ? st.type.toLowerCase() + ' ' : ''}creature here is called “${st.q}”. `,
      elsewhere ? h('button', { class: 'tool', type: 'button', text: `See ${elsewhere} in ${other.name}`, onclick: () => go({ ...st, set: other.key }, { replace: false }) })
        : h('a', { href: '../pictures/?q=' + encodeURIComponent(st.q), text: 'Search the pictures for one' })));
  }
  syncTicks();
  // said once typing has stopped, not at every letter
  clearTimeout(countTimer);
  const words = st.q || st.type ? `${list.length} of ${inSet} creatures` : `${inSet} creatures`;
  countTimer = setTimeout(() => { if ($('#count').textContent !== words) $('#count').textContent = words; }, st.q ? 400 : 0);
}
let countTimer;
function redraw() {
  const sq = S.style.shape === 'square';
  for (const li of cards.values()) { li.querySelector('.rim').classList.toggle('square', sq); seen.unobserve(li); seen.observe(li); }
}

// --- choosing and downloading ----------------------------------------------------------------
function choose(c, on) { if (on) S.chosen.add(c.id); else S.chosen.delete(c.id); syncTicks(); }
function syncTicks() {
  for (const li of $('#grid').children) {
    if (!li.dataset.id) continue;
    const on = S.chosen.has(li.dataset.id);
    li.classList.toggle('on', on); li.querySelector('input').checked = on;
  }
  tray();
}
let job = null;
function tray() {
  const n = S.chosen.size, busy = !!job;
  $('#tray').hidden = !n && !busy; document.body.classList.toggle('choosing', !!n || busy);
  if (!busy) $('#chosen').textContent = `${n} chosen`;
  $('#prog').hidden = !busy; $('#cancel').hidden = !busy;
  $('#clear').hidden = busy; $('#get').hidden = busy;
  $('#get').textContent = `Download ${nTokens(n)}`;
  $('#all').disabled = busy;
}
async function zip(list, name, from) {
  if (job || !list.length) return;
  const me = job = { stop: false }, style = S.style, files = [], chosen = list.map(c => ({ creature: c, pic: picOf(c) }));
  $('#prog').value = 0; $('#chosen').textContent = `Making ${nTokens(list.length)}…`; tray();
  $('#cancel').focus({ preventScroll: true });
  say(`Making ${nTokens(list.length)}.`);
  let done = false, bad = null;
  try {
    // a few pictures at a time, so 286 don't all wait in memory
    for (let i = 0; i < chosen.length && !me.stop; i += 6) {
      const part = chosen.slice(i, i + 6);
      const ims = await Promise.all(part.map(x => load(x.pic.f)));
      for (const [k, x] of part.entries()) {
        const blob = await pngBlob(renderToken({ size: S.size, src: ims[k], crop: CENTRE, style, frame: S.frame, seed: hashSeed(x.creature.id) }), textOf(x.creature, x.pic));
        files.push({ name: safeName(x.creature.name) + '.png', data: new Uint8Array(await blob.arrayBuffer()) });
      }
      $('#prog').value = files.length / chosen.length;
    }
    if (!me.stop) {
      files.push({ name: 'Credits.txt', data: new TextEncoder().encode('\ufeff' + creditsText(chosen, S.sets, location.origin + location.pathname)) });
      download(new Blob([makeZip(files)], { type: 'application/zip' }), safeName(name) + '.zip');
      done = true;
    }
  } catch (e) { bad = e; }
  job = null; tray();
  const owed = chosen.filter(x => needsCredit(x.pic.it)).length;
  say(done ? `${nTokens(list.length)} saved, with their credits.${owed ? ` ${owed} ${owed === 1 ? 'needs' : 'need'} a credit: see Credits.txt.` : ''}` : bad ? 'The download failed. Check your connection and try again.' : 'Stopped. Nothing was saved.');
  (from.hidden || !from.isConnected || $('#tray').hidden && from.closest('#tray') ? $('#all') : from).focus({ preventScroll: true });
}

// --- one creature ----------------------------------------------------------------------------
let open = null;
function openCard(c) {
  open = c;
  $('#t-name').textContent = c.name; $('#t-type').textContent = c.type;
  $('#t-stand').hidden = !c.standIn;
  const box = $('#t-swaps'); box.textContent = '';
  $('#t-swap').hidden = c.pics.length < 2;
  if (c.pics.length > 1) for (const p of c.pics) {
    const cv = h('canvas', { width: 144, height: 144 });
    box.append(h('label', {}, h('input', { type: 'radio', name: 'swap', 'aria-label': p.title, checked: p === picOf(c), onchange: () => swap(c, p) }),
      h('span', { class: 'rim' + (S.style.shape === 'square' ? ' square' : '') }, cv)));
    paint(cv, c, p, 144).catch(() => {});
  }
  show(c);
  if (!$('#dlg').open) { $('#dlg').showModal(); $('#t-name').focus({ preventScroll: true }); }
}
function swap(c, p) {
  if (p === c.pics[0]) delete S.swaps[c.id]; else S.swaps[c.id] = p.f;
  remember('swaps', JSON.stringify(S.swaps));
  show(c); cards.get(c.id)?._paint();
}
let showing = 0;
async function show(c) {
  const p = picOf(c), me = ++showing, img = $('#t-img');
  $('#t-credit').textContent = (needsCredit(p.it) ? `Credit required (${p.it.licence.name}): ` : 'Picture: ') + credit(p);
  creditNotice($('#t-needs'), needsCredit(p.it) && { credit: credit(p), licence: p.it.licence.name }, say);
  $('#t-page').href = pageOf(p);
  const dl = p.it.dl, src = dl ? `${S.cfg.downloadBase}a6/${p.key}.${dl.f}${dl.v ? '?v=' + dl.v : ''}` : `${S.cfg.imageBase}${p.key}.webp`;
  $('#t-make').href = 'make/?' + new URLSearchParams({ src: new URL(src, location.href).href, name: c.name, crop: makerCrop(p.c) });
  img._png = null; img.alt = `${c.name} token: ${p.title}`; img.classList.toggle('square', S.style.shape === 'square');
  for (const b of ['#t-get', '#t-copy']) $(b).disabled = true;
  try {
    const im = await load(p.f);
    if (me !== showing) return;
    const bytes = pngNow(draw(im, S.size, c), textOf(c, p)), url = dataUrl(bytes);
    img._png = { bytes, url, name: safeName(c.name) + '.png' }; img.src = url;
    for (const b of ['#t-get', '#t-copy']) $(b).disabled = false;
  } catch { if (me === showing) say('That picture didn’t load. Check your connection.'); }
}

// --- looks -----------------------------------------------------------------------------------
// Each look is a button showing the same three creatures: a painting, a line drawing and a brown
// engraving, so it's plain which looks make them match.
const CUSTOM = 'custom', TRIO = ['bandit', 'goblin', 'assassin'];
const TONES = [['dark', 'Shadows'], ['mid', 'Middle tones'], ['light', 'Highlights'], ['ring', 'Ring']];
const styleOf = id => {
  const own = S.own.find(p => p.id === id), shipped = SHIPPED.find(p => p.id === id && p.note);
  const style = own ? own.style : id === CUSTOM ? shippedStyle({ style: customStyle(S.colours) }) : shipped ? shippedStyle(shipped) : null;
  return style && { style, frame: (style.frame.id && S.frames.get(style.frame.id)) || null };
};
function setLook(id) {
  const found = styleOf(id);
  S.look = found ? id : SHIPPED[0].id;
  Object.assign(S, found || styleOf(S.look));
  $(`#looks input[value="${CSS.escape(S.look)}"]`).checked = true;
  $('#custom').hidden = S.look !== CUSTOM;
}
function lookButton({ id, name, note }) {
  const trio = h('span', { class: 'trio' }, TRIO.map(() => h('canvas', { width: 128, height: 128 })));
  const el = h('label', { class: 'look' }, h('input', { type: 'radio', name: 'look', value: id }), trio, h('strong', { text: name }), h('span', { class: 'small', text: note }));
  el._paint = async () => {
    const look = styleOf(id), few = TRIO.map(k => S.byId.get(k)).filter(Boolean);
    const three = few.length === 3 ? few : S.creatures.slice(0, 3);
    const ims = await Promise.all(three.map(c => small(c.pics[0])));
    ims.forEach((im, i) => { const cv = trio.children[i].getContext('2d'); cv.clearRect(0, 0, 128, 128); cv.drawImage(drawIn(look, im, 128, three[i]), 0, 0); });
    trio.classList.toggle('square', look.style.shape === 'square');
  };
  el._paint().catch(() => {});
  return el;
}
function buildLooks() {
  $('#looks').append(...SHIPPED.filter(p => p.note).map(lookButton),
    lookButton({ id: CUSTOM, name: 'Custom', note: 'A matching set in colours you choose' }),
    ...S.own.map(p => lookButton({ id: p.id, name: p.name, note: 'Yours, from the token maker' })));
  let t;
  const recolour = c => {
    S.colours = { ...S.colours, ...c }; syncColours(); setLook(CUSTOM); remember('custom', JSON.stringify(S.colours));
    clearTimeout(t); t = setTimeout(() => { redraw(); $('#looks input[value=custom]').parentElement._paint().catch(() => {}); }, 60);
  };
  $('#palettes').append(...PALETTES.map(p => h('button', { class: 'palette', type: 'button', 'data-id': p.id, onclick: () => recolour(p) },
    h('span', { class: 'chip', style: `background:linear-gradient(90deg,${p.dark} 33%,${p.mid} 33% 67%,${p.light} 67%);border-color:${p.ring}` }), p.name)));
  $('#pickers').append(...TONES.map(([k, name]) => h('label', {}, h('input', { type: 'color', 'data-tone': k, oninput: e => recolour({ [k]: e.target.value }) }), name)));
  syncColours();
}
function syncColours() {
  for (const i of $('#pickers').querySelectorAll('input')) i.value = S.colours[i.dataset.tone];
  for (const b of $('#palettes').children) { const p = PALETTES.find(x => x.id === b.dataset.id); b.setAttribute('aria-pressed', String(TONES.every(([k]) => p[k] === S.colours[k]))); }
}
async function ownLooks() {
  try {
    for (const f of await db.all('frames')) {
      try { const im = new Image(); im.src = f.image; await im.decode(); S.frames.set(f.id, { ...f, img: im }); } catch { /* a broken frame is skipped */ }
    }
    S.own = (await db.all('presets')).map(p => ({ id: p.id, name: p.name, style: normaliseStyle(p.style) }));
  } catch { /* no storage here (a private window?): the shipped looks still work */ }
}

// --- the page --------------------------------------------------------------------------------
function wire() {
  let t;
  $('#controls').addEventListener('submit', e => { e.preventDefault(); putAway($('#q')); });
  $('#q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => go({ ...readState(), q: $('#q').value.trim() }), 120); });
  $('#type').addEventListener('change', () => go({ ...readState(), type: $('#type').value }));
  $('#sort').addEventListener('change', () => go({ ...readState(), sort: $('#sort').value }));
  $('#looks').addEventListener('change', e => { setLook(e.target.value); remember('look', S.look); redraw(); });
  $('#size').addEventListener('change', () => { S.size = +$('#size').value; remember('size', S.size); });
  $('#skip').addEventListener('click', e => { e.preventDefault(); $('#grid').focus({ preventScroll: true }); $('#grid').scrollIntoView(); });
  addEventListener('popstate', render);
  const setName = () => S.sets.find(s => s.key === readState().set).name;
  $('#all').addEventListener('click', e => zip(S.creatures.filter(c => c.sets.includes(readState().set)), setName() + ' tokens', e.currentTarget));
  $('#get').addEventListener('click', e => zip(S.creatures.filter(c => S.chosen.has(c.id)), S.chosen.size === 1 ? 'Token' : `${S.chosen.size} tokens`, e.currentTarget));
  $('#cancel').addEventListener('click', () => { if (job) job.stop = true; });
  $('#clear').addEventListener('click', () => { const id = [...S.chosen].pop(); S.chosen.clear(); syncTicks(); (cards.get(id)?.isConnected ? cards.get(id).querySelector('input') : $('#q')).focus({ preventScroll: true }); say('Nothing chosen now.'); });

  const dlg = $('#dlg'), img = $('#t-img');
  $('#t-close').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  // off to the picture's page: remember the creature, so coming back finds it open again
  $('#t-page').addEventListener('click', e => { if (!(e.metaKey || e.ctrlKey || e.shiftKey || e.button)) history.replaceState({ open: open.id }, ''); });
  dlg.addEventListener('close', () => { if (history.state?.open) history.replaceState(null, ''); showing++; cards.get(open?.id)?.querySelector('.card').focus({ preventScroll: true }); });
  $('#t-get').addEventListener('click', () => { const p = img._png; if (p) { download(new Blob([p.bytes], { type: 'image/png' }), p.name); say(`${open.name} saved.${$('#t-needs').hidden ? '' : ' It needs a credit.'}`); } });
  $('#t-copy').addEventListener('click', async () => {
    const p = img._png; if (!p) return;
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([p.bytes], { type: 'image/png' }) })]); say('Copied: paste it wherever you need it.'); }
    catch { say('This browser wouldn’t copy the image; use Download PNG instead.'); }
  });
  img.addEventListener('dragstart', e => { const p = img._png; if (p) dragPng(e, p.bytes, p.url, p.name); else e.preventDefault(); });
}

(async () => {
  try {
    const get = f => fetch(DATA + f).then(r => { if (!r.ok) throw new Error(f + ': ' + r.status); return r.json(); });
    const [cfg, tok] = await Promise.all([get('config.json'), get('tokens.json'), ownLooks()]);
    S.cfg = cfg; Object.assign(S, readTokens(tok));
  } catch (e) {
    console.error(e);
    $('#count').textContent = 'The tokens didn’t load. Check your connection and reload the page.';
    return;
  }
  for (const c of S.creatures) S.byId.set(c.id, c);
  try { S.swaps = JSON.parse(recall('swaps')) || {}; } catch { S.swaps = {}; }
  try { const c = JSON.parse(recall('custom')); if (c && TONES.every(([k]) => isColour(c[k]))) S.colours = c; } catch { /* the first palette, then */ }
  // looks this page used to offer: the old Crystal haze is Vivid now, and Old brass is a palette
  const was = recall('look');
  if (was === 'old-brass') S.colours = { ...PALETTES[1] };
  buildLooks(); setLook({ 'crystal-haze': 'vivid', 'old-brass': CUSTOM }[was] || was);
  const size = recall('size'); if (size && $(`#size option[value="${CSS.escape(size)}"]`)) { $('#size').value = size; S.size = +size; }
  $('#type').append(...S.types.map(t => h('option', { value: t, text: t })));
  $('#sets').append(...S.sets.map(s => h('a', { 'data-set': s.key, href: '?set=' + s.key, onclick: e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault(); go({ ...readState(), set: s.key }, { replace: false });
  } }, s.name, ' ', h('span', { class: 'n', text: String(S.creatures.filter(c => c.sets.includes(s.key)).length) }))));
  wire(); render(); redraw();
  const left = S.byId.get(history.state?.open);      // back from its picture's page
  if (left) { cards.get(left.id)?.scrollIntoView({ block: 'center' }); openCard(left); }
})();
