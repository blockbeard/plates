// The token maker page: a tray of images, one style (from a preset) over all of them, a crop
// per token, and export. Everything is kept in this browser (store.js).

import { normaliseStyle, SHIPPED, shippedStyle, sameStyle, presetFile, readPresetFile } from './presets.js';
import { renderToken, makeCanvas, pixelScale } from './render.js';
import { removePaper } from './pixels.js';
import { findHole, alphaOf } from './frames.js';
import { makeZip, uniqueNames } from './zip.js';
import { tokenText } from './pngmeta.js';
import { safeName, hashSeed, pngNow, pngBlob, dataUrl, download, dragPng } from './files.js';
import * as db from './store.js';
import { pictureNumber, factsFor } from './from.js';
import { creditNotice } from '../../../js/catalogue.js';
import { trayCredits } from './files.js';
import { guardSliders } from '../../../js/touch.js';
import { twoFingers, startTurn, turned } from './turn.js';

const $ = s => document.querySelector(s);
const PREVIEW = 720, THUMB = 112, WORK_MAX = 2048;

const S = {
  tokens: [],            // {id, name, blob, crop, paper, added, work, paperCanvas, paperKey}
  current: null,
  style: normaliseStyle({}),
  presetId: 'plain-black',
  presets: [],           // the visitor's own: {id, name, style}
  frames: new Map(),     // id -> {id, name, image (data URL), hole, img}
};

// --- small helpers -------------------------------------------------------------------------
const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
function setPath(o, p, v) { const ks = p.split('.'), last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; }
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
// A token's PNG, with the picture's credit and source written in when it came from this site.
// The same, synchronously, for a drag (dragstart can't wait for toBlob).
const tokenPngNow = t => pngNow(renderFor(t, S.style.size), tokenText(t));
const tokenPng = t => pngBlob(renderFor(t, S.style.size), tokenText(t));
let statusTimer;
function say(msg, undo = null) {
  const el = $('#status'); el.textContent = msg; el.classList.add('on');
  if (undo) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Undo';
    b.addEventListener('click', () => { el.classList.remove('on'); el.textContent = ''; undo(); }, { once: true });
    el.append(' ', b);
  }
  el.classList.toggle('asks', !!undo);
  clearTimeout(statusTimer); statusTimer = setTimeout(() => el.classList.remove('on', 'asks'), undo ? 9000 : 3500);
}
const loadImage = url => new Promise((res, rej) => {
  const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('That image couldn’t be read.')); im.src = url;
});
const readAsDataURL = file => new Promise((res, rej) => {
  const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(file);
});
// Cancel isn't a submit button, so Enter in the field always means Save.
document.addEventListener('click', e => { if (e.target.id === 'name-cancel') $('#name-dlg').close('cancel'); });
function askName(label, value = '') {
  return new Promise(res => {
    const d = $('#name-dlg'), i = $('#name-in');
    d.querySelector('label').textContent = label; i.value = value; d.returnValue = '';
    d.addEventListener('close', () => res(d.returnValue === 'ok' && i.value.trim() ? i.value.trim().slice(0, 80) : null), { once: true });
    d.showModal(); i.select();
  });
}

// --- frames --------------------------------------------------------------------------------
function frameFor(style) {
  const f = style.frame.id && S.frames.get(style.frame.id);
  return f ? { img: f.img, hole: f.hole } : null;
}
function measureFrame(img) {
  const w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, 1024 / Math.max(w, h));
  const c = makeCanvas(w * k, h * k), x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, c.width, c.height);
  return findHole(alphaOf(x.getImageData(0, 0, c.width, c.height)), c.width, c.height);
}
async function importFrame(name, image) {
  for (const f of S.frames.values()) if (f.image === image) return f.id;
  const img = await loadImage(image), hole = measureFrame(img);
  if (hole === null || hole < 0.2) throw new Error('That frame has no transparent centre for the art to show through.');
  const rec = { id: db.newId(), name: safeName(name), image, hole };
  await db.put('frames', rec);
  S.frames.set(rec.id, { ...rec, img });
  return rec.id;
}
function renderFrameSelect() {
  const s = $('#frame'); s.textContent = '';
  s.add(new Option('No frame', ''));
  for (const f of S.frames.values()) s.add(new Option(f.name, f.id));
  s.value = frameFor(S.style) ? S.style.frame.id : '';
}

// --- tokens --------------------------------------------------------------------------------
const cur = () => S.tokens.find(t => t.id === S.current) || null;
const record = t => ({ id: t.id, name: t.name, blob: t.blob, crop: t.crop, start: t.start, paper: t.paper, added: t.added,
  source: t.source || "", from: t.from || "",       // source, from: a picture on this site and its page
  credit: t.credit || "", author: t.author || "", licence: t.licence || "" });
// Safari's private windows can't keep pictures, and refuse with no error at all: the token still works
// until the page closes.
const saveToken = t => db.put('tokens', record(t)).catch(e => say(e?.message ? 'Couldn’t save the token: ' + e.message
  : 'This browser won’t keep your tokens (a private window?), so download them before you close the page.'));
const saveTimers = new Map();
function saveTokenSoon(t) {
  clearTimeout(saveTimers.get(t.id));
  saveTimers.set(t.id, setTimeout(() => { saveTimers.delete(t.id); saveToken(t); }, 400));
}
async function prepare(t) {
  if (t.work) return;
  const bmp = await createImageBitmap(t.blob);
  const k = Math.min(1, WORK_MAX / Math.max(bmp.width, bmp.height));
  const c = makeCanvas(bmp.width * k, bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  if (bmp.close) bmp.close();
  t.work = c;
}
// the art as the token uses it: with the paper removed if asked for (cached per threshold)
function sourceOf(t) {
  if (!t || !t.work) return null;
  if (!t.paper.on) return t.work;
  if (t.paperCanvas && t.paperKey === t.paper.threshold) return t.paperCanvas;
  const c = makeCanvas(t.work.width, t.work.height), x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(t.work, 0, 0);
  const img = x.getImageData(0, 0, c.width, c.height);
  removePaper(img, t.paper.threshold);
  x.putImageData(img, 0, 0);
  t.paperCanvas = c; t.paperKey = t.paper.threshold;
  return c;
}
// portraits usually have the face in the upper half
const defaultCrop = (w, h) => ({ x: 0.5, y: h > w * 1.2 ? 0.38 : 0.5, zoom: 1, rot: 0 });

// Only a real image extension: titles such as “Th. Kittelsen …” keep their full stops.
const stripExt = n => n.replace(/\.(png|jpe?g|webp|gif|avif|bmp|tiff?|heic|svg)$/i, '');

async function addFiles(files, extra = {}) {
  const imgs = [...files].filter(f => /^image\//.test(f.type));
  if (!imgs.length) { say('There were no images in that.'); return; }
  let last = null, bad = 0;
  for (const f of imgs) {
    const t = { id: db.newId(), name: safeName(stripExt(f.name || 'Pasted image')), blob: f,
      paper: { on: false, threshold: 0.86 }, added: Date.now(), ...extra };
    try { await prepare(t); } catch { bad++; continue; }
    t.crop = { ...defaultCrop(t.work.width, t.work.height), ...t.startCrop }; delete t.startCrop;
    t.start = { ...t.crop };      // how it opened, for Reset crop and Start again
    S.tokens.push(t); await saveToken(t); last = t;
  }
  if (last) select(last.id); else renderTray();
  if (bad) say(bad + (bad === 1 ? ' file' : ' files') + ' couldn’t be read as an image.');
}
function select(id) {
  S.current = id; db.setKV('current', id).catch(() => {});
  syncCrop(); renderTray(); drawSoon();
}
async function removeToken(id) {
  const i = S.tokens.findIndex(t => t.id === id); if (i < 0) return;
  const [t] = S.tokens.splice(i, 1);
  clearTimeout(saveTimers.get(id)); saveTimers.delete(id);
  await db.del('tokens', id).catch(() => {});
  if (S.current === id) S.current = (S.tokens[i] || S.tokens[i - 1] || {}).id || null;
  syncCrop(); renderTray(); drawSoon();
  say('Removed “' + t.name + '”.');
}

// Clearing the tray deletes the tokens from this browser for good, so it asks first. Presets and
// frames stay.
$('#clear').addEventListener('click', () => {
  const n = S.tokens.length, d = $('#clear-dlg'); if (!n) return;
  $('#clear-q').textContent = n === 1 ? 'Remove the token in the tray? It can’t be brought back.' : `Remove all ${n} tokens in the tray? They can’t be brought back.`;
  d.returnValue = ''; d.showModal();
});
$('#clear-dlg').addEventListener('close', async () => {
  if ($('#clear-dlg').returnValue !== 'ok') return;
  const gone = S.tokens.splice(0);
  for (const t of saveTimers.values()) clearTimeout(t);
  saveTimers.clear(); S.current = null;
  await Promise.all(gone.map(t => db.del('tokens', t.id))).catch(() => {});
  syncCrop(); renderTray(); drawSoon(); $('#add').focus();
  say('Tray cleared.');
});

// --- drawing -------------------------------------------------------------------------------
const renderFor = (t, size) => renderToken({ size, src: sourceOf(t), crop: t ? t.crop : { x: 0.5, y: 0.5, zoom: 1, rot: 0 },
  style: S.style, frame: frameFor(S.style), seed: t ? hashSeed(t.id) : 1 });
let pending = false;
function drawSoon() {
  if (pending) return; pending = true;
  requestAnimationFrame(() => {
    pending = false;
    const x = $('#preview').getContext('2d');
    x.clearRect(0, 0, PREVIEW, PREVIEW);
    x.drawImage(renderFor(cur(), PREVIEW), 0, 0);
    refreshDragToken();
  });
}
// The small copy beside the export buttons, which is what gets dragged out. It shows the very
// PNG the drag hands over: Chrome adds the dragged image itself as a file too (Miro takes only
// that one), and Zoom shows two tokens when the two files differ but one when they're the same.
const refreshDragToken = debounce(() => {
  const img = $('#drag-token'), t = cur();
  img.hidden = !t;
  if (!t) return;
  const bytes = tokenPngNow(t), url = dataUrl(bytes);
  img._png = { bytes, url };
  img.src = url;
}, 250);
const drawThumbs = debounce(() => {
  for (const li of $('#tray').children) {
    const t = S.tokens.find(x => x.id === li.dataset.id); if (!t) continue;
    const c = li.querySelector('canvas'), x = c.getContext('2d');
    x.clearRect(0, 0, THUMB, THUMB); x.drawImage(renderFor(t, THUMB), 0, 0);
  }
}, 150);
function redraw() { drawSoon(); drawThumbs(); }

function renderTray() {
  const now = cur(), owed = S.tokens.filter(t => t.licence).length;
  creditNotice($('#needs'), now?.licence && { credit: now.credit, licence: now.licence }, say);
  $('#all-needs').hidden = !owed;
  $('#all-needs').textContent = `${owed} of these ${owed === 1 ? 'needs' : 'need'} a credit. The zip has a Credits.txt with what to write.`;
  const ol = $('#tray');
  // rebuilding the list would drop keyboard focus to the page: put it back on the current token
  // (or, after a removal, the next one), or on Add images when the tray is empty
  const hadFocus = ol.contains(document.activeElement);
  ol.textContent = '';
  for (const t of S.tokens) {
    const li = document.createElement('li');
    li.dataset.id = t.id; li.tabIndex = 0; li.setAttribute('aria-current', String(t.id === S.current));
    li.setAttribute('role', 'button');
    li.setAttribute('aria-label', `${t.name}${t.id === S.current ? ' (in the preview)' : ''}. Enter to edit, F2 to rename.`);
    li.append(makeCanvas(THUMB, THUMB));
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = t.name; nm.title = t.name + ' (double-click to rename)';
    const rm = document.createElement('button'); rm.className = 'rm'; rm.type = 'button'; rm.textContent = '×';
    rm.setAttribute('aria-label', 'Remove ' + t.name);
    li.append(nm, rm); ol.append(li);
  }
  $('#count').textContent = S.tokens.length || '';
  const has = !!cur();
  $('#empty').hidden = has;
  $('#crop').querySelectorAll('input, button').forEach(e => { e.disabled = !has; });
  $('#again').disabled = !has;
  $('#dl').disabled = $('#copy').disabled = !has;
  $('#dl-all').disabled = !S.tokens.length; $('#clear').hidden = !S.tokens.length;
  if (hadFocus) (ol.querySelector(`li[data-id="${CSS.escape(S.current || '')}"]`) || ol.querySelector('li') || $('#add')).focus();
  drawThumbs();
}

// --- crop ----------------------------------------------------------------------------------
function syncCrop() {
  const t = cur(); if (!t) return;
  $('#zoom').value = Math.log(t.crop.zoom); $('#rot').value = t.crop.rot;
  $('#paper').checked = t.paper.on; $('#paper-t').value = t.paper.threshold;
  $('#paper-t-wrap').hidden = !t.paper.on;
}
function cropChanged(t) { redraw(); saveTokenSoon(t); }
function setZoom(z) {
  const t = cur(); if (!t) return;
  t.crop.zoom = Math.min(Math.max(z, 0.3), 10);
  $('#zoom').value = Math.log(t.crop.zoom);
  cropChanged(t);
}
function pan(dx, dy) {
  const t = cur(), src = sourceOf(t); if (!src) return;
  const k = PREVIEW / $('#preview').getBoundingClientRect().width;
  const ps = pixelScale(S.style, PREVIEW / 2, frameFor(S.style), src, t.crop.zoom);
  const a = t.crop.rot * Math.PI / 180, tx = dx * k, ty = dy * k;
  // undo the token's rotation, then turn token pixels into source pixels
  t.crop.x -= (tx * Math.cos(a) + ty * Math.sin(a)) / ps / src.width;
  t.crop.y -= (-tx * Math.sin(a) + ty * Math.cos(a)) / ps / src.height;
  cropChanged(t);
}
const preview = $('#preview'), pointers = new Map();
let pinch = null;
preview.addEventListener('pointerdown', e => {
  const t = cur(); if (!t) return;
  preview.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  preview.classList.add('dragging');
  if (pointers.size === 2) { const f = twoFingers(pointers); pinch = { d: f.d, zoom: t.crop.zoom, rot: t.crop.rot, turn: startTurn(f.a) }; }
});
preview.addEventListener('pointermove', e => {
  const p = pointers.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (pointers.size === 1) pan(dx, dy);
  else if (pointers.size === 2 && pinch) {
    const f = twoFingers(pointers), t = cur();
    t.crop.rot = turned(pinch.turn, f.a, pinch.rot); $('#rot').value = t.crop.rot;
    setZoom(pinch.zoom * f.d / pinch.d);
  }
});
const lift = e => {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  if (!pointers.size) preview.classList.remove('dragging');
};
preview.addEventListener('pointerup', lift);
preview.addEventListener('pointercancel', lift);
preview.addEventListener('wheel', e => {
  const t = cur(); if (!t) return;
  e.preventDefault();
  setZoom(t.crop.zoom * Math.exp(-e.deltaY * 0.0015));
}, { passive: false });
// The keyboard way to do what dragging and scrolling do (WCAG 2.1.1): arrows move the art by
// 8 screen pixels (32 with Shift), + and - zoom by a step, 0 resets the crop.
preview.addEventListener('keydown', e => {
  const t = cur(); if (!t || e.altKey || e.ctrlKey || e.metaKey) return;
  const step = e.shiftKey ? 32 : 8;
  const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
  if (moves[e.key]) pan(...moves[e.key]);
  else if (e.key === '+' || e.key === '=') setZoom(t.crop.zoom * 1.1);
  else if (e.key === '-' || e.key === '_' || e.key === '−') setZoom(t.crop.zoom / 1.1);
  else if (e.key === '0') $('#reset').click();
  else return;
  e.preventDefault();
});
guardSliders();
$('#zoom').addEventListener('input', e => setZoom(Math.exp(Number(e.target.value))));
$('#rot').addEventListener('input', e => { const t = cur(); if (!t) return; t.crop.rot = Number(e.target.value); cropChanged(t); });
$('#reset').addEventListener('click', () => {
  const t = cur(); if (!t) return;
  t.crop = startOf(t); syncCrop(); cropChanged(t);
});
const startOf = t => ({ ...(t.start || defaultCrop(t.work.width, t.work.height)) });
// The token as it first opened: its crop, its paper, and the chosen preset without the changes made
// to it since. The look covers the whole tray, so there's an Undo.
$('#again').addEventListener('click', () => {
  const t = cur(); if (!t) return;
  const was = { crop: { ...t.crop }, paper: { ...t.paper }, style: structuredClone(S.style) };
  const put = (crop, paper, style) => {
    t.crop = { ...crop }; t.paper = { ...paper }; S.style = normaliseStyle(structuredClone(style));
    if (S.style.frame.id && !S.frames.has(S.style.frame.id)) S.style.frame.id = null;
    renderFrameSelect(); syncControls(); styleChanged(); if (cur() === t) syncCrop(); cropChanged(t);
  };
  put(startOf(t), { on: false, threshold: 0.86 }, presetById(S.presetId)?.style || S.style);
  say('Back to how it started.', () => { if (S.tokens.includes(t)) put(was.crop, was.paper, was.style); });
});
$('#paper').addEventListener('change', e => {
  const t = cur(); if (!t) return;
  t.paper.on = e.target.checked; $('#paper-t-wrap').hidden = !t.paper.on; cropChanged(t);
});
const paperThreshold = debounce(v => { const t = cur(); if (!t) return; t.paper.threshold = v; cropChanged(t); }, 120);
$('#paper-t').addEventListener('input', e => paperThreshold(Number(e.target.value)));

// --- the style controls --------------------------------------------------------------------
function syncControls() {
  document.querySelectorAll('[data-k]').forEach(el => { el.value = String(getPath(S.style, el.dataset.k)); });
}
function syncVisibility() {
  const st = S.style, fr = !!frameFor(st), r = st.restyle;
  const show = {
    border: st.border.style !== 'none' && !fr, double: st.border.style === 'double' && !fr, 'frame-on': fr,
    map: r.map === 'duo' || r.map === 'tri', tri: r.map === 'tri', ink: r.ink > 0, fill: st.background.mode === 'fill',
  };
  document.querySelectorAll('[data-show]').forEach(el => { el.hidden = !show[el.dataset.show]; });
}
const saveStyleSoon = debounce(() => db.setKV('style', S.style).catch(() => {}), 300);
function styleChanged() { syncVisibility(); updatePresetUI(); saveStyleSoon(); redraw(); }
document.querySelectorAll('[data-k]').forEach(el => el.addEventListener('input', () => {
  const v = el.type === 'range' || el.dataset.type === 'int' ? Number(el.value) : el.value;
  setPath(S.style, el.dataset.k, v);
  S.style = normaliseStyle(S.style);
  styleChanged();
}));

$('#frame').addEventListener('change', e => {
  S.style.frame = { id: e.target.value || null, adjust: 0 };
  syncControls(); styleChanged();
});
$('#frame-add').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (!/^image\/(png|webp)$/.test(f.type)) { say('A frame needs to be a PNG or WebP with a transparent centre.'); return; }
  try {
    const id = await importFrame(stripExt(f.name), await readAsDataURL(f));
    S.style.frame = { id, adjust: 0 };
    renderFrameSelect(); syncControls(); styleChanged();
  } catch (err) { say(err.message); }
});
$('#frame-del').addEventListener('click', async () => {
  const f = S.frames.get(S.style.frame.id); if (!f) return;
  if (!confirm('Delete the frame “' + f.name + '”? Presets that use it go back to no frame.')) return;
  await db.del('frames', f.id).catch(() => {});
  S.frames.delete(f.id);
  for (const p of S.presets) if (p.style.frame.id === f.id) { p.style.frame.id = null; db.put('presets', p).catch(() => {}); }
  S.style.frame = { id: null, adjust: 0 };
  renderFrameSelect(); syncControls(); styleChanged();
});

// --- presets -------------------------------------------------------------------------------
function presetById(id) {
  const sh = SHIPPED.find(p => p.id === id);
  if (sh) return { id: sh.id, name: sh.name, style: shippedStyle(sh), shipped: true };
  const u = S.presets.find(p => p.id === id);
  return u ? { ...u, shipped: false } : null;
}
function renderPresetSelect() {
  const s = $('#preset'); s.textContent = '';
  const g1 = document.createElement('optgroup'); g1.label = 'Ready-made';
  SHIPPED.forEach(p => g1.append(new Option(p.name, p.id))); s.append(g1);
  if (S.presets.length) {
    const g2 = document.createElement('optgroup'); g2.label = 'Your presets';
    [...S.presets].sort((a, b) => a.name.localeCompare(b.name)).forEach(p => g2.append(new Option(p.name, p.id)));
    s.append(g2);
  }
  if (!presetById(S.presetId)) S.presetId = 'plain-black';
  s.value = S.presetId;
}
function updatePresetUI() {
  const p = presetById(S.presetId), changed = !p || !sameStyle(p.style, S.style);
  $('#changed').hidden = !changed;
  $('#p-update').hidden = !(p && !p.shipped && changed);
  $('#p-delete').hidden = !(p && !p.shipped);
}
function applyPreset(p) {
  S.presetId = p.id; db.setKV('presetId', p.id).catch(() => {});
  S.style = normaliseStyle(structuredClone(p.style));
  if (S.style.frame.id && !S.frames.has(S.style.frame.id)) S.style.frame.id = null;
  renderPresetSelect(); renderFrameSelect(); syncControls(); styleChanged();
}
$('#preset').addEventListener('change', e => { const p = presetById(e.target.value); if (p) applyPreset(p); });
async function savePreset(name, style) {
  const taken = new Set(S.presets.map(p => p.name.toLowerCase()));
  let n = name, k = 1;
  while (taken.has(n.toLowerCase())) n = `${name} ${++k}`;
  const p = { id: db.newId(), name: n, style: normaliseStyle(structuredClone(style)) };
  await db.put('presets', p); S.presets.push(p);
  return p;
}
$('#p-save').addEventListener('click', async () => {
  const name = await askName('Preset name'); if (!name) return;
  try { applyPreset(await savePreset(name, S.style)); say('Saved the preset “' + presetById(S.presetId).name + '”.'); }
  catch (e) { say('Couldn’t save: ' + e.message); }
});
$('#p-update').addEventListener('click', async () => {
  const p = S.presets.find(x => x.id === S.presetId); if (!p) return;
  p.style = normaliseStyle(structuredClone(S.style));
  await db.put('presets', p).catch(e => say('Couldn’t save: ' + e.message));
  updatePresetUI(); say('Updated “' + p.name + '”.');
});
$('#p-delete').addEventListener('click', async () => {
  const p = S.presets.find(x => x.id === S.presetId); if (!p) return;
  if (!confirm('Delete the preset “' + p.name + '”? The tokens keep their current look.')) return;
  await db.del('presets', p.id).catch(() => {});
  S.presets = S.presets.filter(x => x.id !== p.id);
  S.presetId = 'plain-black'; db.setKV('presetId', S.presetId).catch(() => {});
  renderPresetSelect(); updatePresetUI();
});
$('#p-export').addEventListener('click', () => {
  const p = presetById(S.presetId), changed = !p || !sameStyle(p.style, S.style);
  const name = p ? p.name + (changed ? ' (changed)' : '') : 'My preset';
  const f = S.frames.get(S.style.frame.id);
  const json = JSON.stringify(presetFile(name, S.style, f ? { name: f.name, image: f.image } : null), null, 1);
  download(new Blob([json], { type: 'application/json' }), safeName(name) + '.token-preset.json');
});
$('#p-import').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  try {
    const { name, style, frame } = readPresetFile(await file.text());
    style.frame.id = frame ? await importFrame(frame.name, frame.image) : null;
    const p = await savePreset(name, style);
    applyPreset(p); say('Imported “' + p.name + '”.');
  } catch (err) { say(err.message); }
});

// --- tray events ---------------------------------------------------------------------------
$('#tray').addEventListener('click', e => {
  const li = e.target.closest('li'); if (!li) return;
  if (e.target.closest('.rm')) removeToken(li.dataset.id); else if (li.dataset.id !== S.current) select(li.dataset.id);
});
$('#tray').addEventListener('keydown', e => {
  const li = e.target.closest('li'); if (!li || e.target !== li) return;
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(li.dataset.id); }
  else if (e.key === 'F2') { e.preventDefault(); rename(li.dataset.id); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeToken(li.dataset.id); }
});
async function rename(id) {
  const t = S.tokens.find(x => x.id === id); if (!t) return;
  const name = await askName('Token name', t.name); if (!name) return;
  t.name = safeName(name); saveToken(t); renderTray();
}
$('#tray').addEventListener('dblclick', e => {
  const li = e.target.closest('li'); if (!li || !e.target.closest('.nm')) return;
  rename(li.dataset.id);
});
$('#add').addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });
document.addEventListener('dragover', e => {
  if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); document.body.classList.add('dropping'); }
});
document.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
document.addEventListener('drop', e => {
  e.preventDefault(); document.body.classList.remove('dropping');
  if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
});
document.addEventListener('paste', e => {
  const fs = [...(e.clipboardData?.files || [])];
  if (fs.length) { e.preventDefault(); addFiles(fs); }
});

// --- export --------------------------------------------------------------------------------
$('#dl').addEventListener('click', async () => {
  const t = cur(); if (!t) return;
  download(await tokenPng(t), safeName(t.name) + '.png');
  if (t.licence) say('Saved. Remember: this one needs a credit.');
});
$('#copy').addEventListener('click', async () => {
  const t = cur(); if (!t) return;
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': tokenPng(t) })]);
    say('Copied: paste it wherever you need it.');
  } catch { say('This browser wouldn’t copy the image; use Download PNG instead.'); }
});
// Dragging the token out. Chrome and Edge save a DownloadURL drag to the desktop as a file, so
// Roll20 (which takes only files) is one drag away; the data URL also goes as a link for anything
// that takes dropped images, and the PNG as a file where the browser allows it. Owlbear can't take
// it from Chrome or Safari (a token has no web address it may fetch): the page points to the buttons.
$('#drag-token').addEventListener('dragstart', e => {
  const t = cur(); if (!t) { e.preventDefault(); return; }
  // the PNG the tile shows (see refreshDragToken); made afresh only if a change hasn't reached it
  const shown = e.target._png && e.target.src === e.target._png.url ? e.target._png : null;
  const bytes = shown ? shown.bytes : tokenPngNow(t), url = shown ? shown.url : dataUrl(bytes), name = safeName(t.name) + '.png';
  dragPng(e, bytes, url, name);
});
$('#dl-all').addEventListener('click', async () => {
  if (!S.tokens.length) return;
  const btn = $('#dl-all'); btn.disabled = true;
  try {
    const names = uniqueNames(S.tokens.map(t => safeName(t.name) + '.png')), files = [];
    for (let i = 0; i < S.tokens.length; i++) {
      const blob = await tokenPng(S.tokens[i]);
      files.push({ name: names[i], data: new Uint8Array(await blob.arrayBuffer()) });
    }
    const credits = trayCredits(S.tokens);
    if (credits) files.push({ name: 'Credits.txt', data: new TextEncoder().encode('\ufeff' + credits) });
    const p = presetById(S.presetId);
    download(new Blob([makeZip(files)], { type: 'application/zip' }), safeName((p ? p.name : 'My') + ' tokens') + '.zip');
  } catch (e) { say('Couldn’t make the zip: ' + e.message); }
  btn.disabled = false;
});

// --- start ---------------------------------------------------------------------------------
async function start() {
  try {
    for (const f of await db.all('frames')) {
      try { S.frames.set(f.id, { ...f, img: await loadImage(f.image) }); } catch { /* a broken frame is skipped */ }
    }
    S.presets = (await db.all('presets')).map(p => ({ id: p.id, name: p.name, style: normaliseStyle(p.style) }));
    for (const r of (await db.all('tokens')).sort((a, b) => a.added - b.added)) {
      const t = { ...r, paper: r.paper || { on: false, threshold: 0.86 } };
      try { await prepare(t); S.tokens.push(t); } catch { /* unreadable image: leave it out */ }
    }
    S.presetId = await db.getKV('presetId', 'plain-black');
    const saved = await db.getKV('style', null), p = presetById(S.presetId);
    S.style = saved ? normaliseStyle(saved) : p ? p.style : normaliseStyle({});
    S.current = await db.getKV('current', null);
  } catch {
    say('This browser won’t keep anything (a private window?), so work is lost when the page closes.');
  }
  if (S.style.frame.id && !S.frames.has(S.style.frame.id)) S.style.frame.id = null;
  if (!cur() && S.tokens.length) S.current = S.tokens[S.tokens.length - 1].id;
  renderPresetSelect(); renderFrameSelect(); syncControls(); syncVisibility(); updatePresetUI();
  syncCrop(); renderTray(); drawSoon();
  await fromPictures();
}

// "Make a token" on a picture's page opens /tokens/make/?src=<picture>&name=<title>, with
// &crop=<x,y,zoom> or <x,y,zoom,degrees> from a ready-made token ("Adjust in the token maker"). Only pictures from this
// site or its image host are fetched, and their credit comes from the catalogue, by number: older
// links carry one too (&credit=, &author=, &licence=, &from=), which is ignored. Once the picture is
// in, the address is tidied away so a reload doesn't add it again.
function readCrop(text) {
  const n = (text || '').split(',').map(Number);
  if (n.length < 3 || n.length > 4 || n.some(v => !isFinite(v))) return null;
  const lim = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  return { x: lim(n[0], 0, 1), y: lim(n[1], 0, 1), zoom: lim(n[2], 0.3, 10), rot: lim(n[3] || 0, -180, 180) };
}
async function fromPictures() {
  const q = new URLSearchParams(location.search), src = q.get('src');
  if (!src) return;
  const done = () => history.replaceState(null, '', location.pathname);
  const get = async f => { const r = await fetch(new URL('../../data/' + f, location.href)); if (!r.ok) throw new Error(f + ': ' + r.status); return r.json(); };
  let url, cfg, facts;
  try { url = new URL(src, location.href); } catch { done(); say('That picture isn’t from this site, so it wasn’t added.'); return; }
  try {
    cfg = await get('config.json');
    if (![location.origin, new URL(cfg.imageBase, location.href).origin].includes(url.origin)) { done(); say('That picture isn’t from this site, so it wasn’t added.'); return; }
    const id = pictureNumber(url.href);
    facts = id && await factsFor(id, cfg, get, new URL('../../pictures/', location.href).href);
    if (!facts) { done(); say('That picture isn’t here any more, so it wasn’t added.'); return; }
  } catch { say('Couldn’t look that picture up. Reload the page to try again.'); return; }     // the address stays
  const crop = readCrop(q.get('crop'));
  const known = S.tokens.find(t => t.source === url.href);
  if (known) {
    done(); Object.assign(known, facts); if (crop) Object.assign(known.crop, crop);
    saveToken(known); select(known.id); say('“' + known.name + '” is already in the tray.'); return;
  }
  try {
    const res = await fetch(url.href, { mode: 'cors' });
    if (!res.ok) throw new Error(res.status);
    const blob = await res.blob(), name = (q.get('name') || 'Picture').slice(0, 80);
    done();
    await addFiles([new File([blob], name, { type: blob.type || 'image/webp' })],
      { source: url.href, ...facts, ...(crop ? { startCrop: crop } : {}) });
  } catch { say('Couldn’t fetch that picture. Reload the page to try again.'); }
}
start();
