// Search by what a picture looks like, all in the browser. tools/looks.py ships two small tables cut
// down from an image-and-text model: a row of numbers for each picture, and one for each of several
// thousand common words. A query's words are averaged and compared with every picture. Nothing typed
// leaves the page, and no model runs here. Loaded only when someone searches; if it can't be, the
// word search (search.js) carries on alone.
import { fold, stem, STOP } from './search.js';

export const LOOK_VERSION = 1;
// How far above the average picture a match must stand, in standard deviations: always FLOOR, and
// at least SHARE of the best match, so a query with clear answers doesn't trail off into vague ones.
export const FLOOR = 3.2, SHARE = 0.55, MOST = 60;
// Among one artist's pictures the best few are wanted even where others' would match better.
export const AMONG = 1.5;
// When nothing else matches, a fainter likeness is better than an empty page.
export const FAINT = 2.6;
// How much looking like the query counts beside the words: as much as a tag.
const LOOKS = 2;

/** The published pictures' ids in order, as one number: the tables fit one export only. */
export function checksum(ids) {
  let x = 2166136261;
  for (const id of ids) for (let v = id, k = 0; k < 4; k++, v = Math.floor(v / 256)) x = Math.imul(x ^ (v & 255), 16777619);
  return x >>> 0;
}

/** meta: look.json; words, pics: Int8Arrays, one row of meta.dim numbers each. Null if they don't fit. */
export function makeLook(meta, words, pics, ids) {
  if (meta.v !== LOOK_VERSION || meta.n !== ids.length || meta.ids !== checksum(ids)) return null;
  if (words.length !== meta.words.length * meta.dim || pics.length !== meta.n * meta.dim) return null;
  const at = new Map(meta.words.map((w, i) => [w, i]));
  // game words are described (a golem is "a clay statue of a man"): each points at its rows
  const looks = new Map(Object.entries(meta.looks || {}));
  return { ...meta, at, looks, rows: words, pics };
}

export async function loadLook(base, ids) {
  const get = p => fetch(base + p).then(r => { if (!r.ok) throw new Error(p + ': ' + r.status); return r; });
  const [meta, words, pics] = await Promise.all([get('look.json').then(r => r.json()),
    get('look-words.bin').then(r => r.arrayBuffer()), get('look-pics.bin').then(r => r.arrayBuffer())]);
  return makeLook(meta, new Int8Array(words), new Int8Array(pics), ids);
}

// Black and white are colours here, never a description of people: "black dragon" is searched by look,
// "black man" (or the word alone) isn't.
const COLOUR = /^(black|white)$/;
const PERSON = new Set(('man men woman women person people girl boy child children baby lady gentleman family folk servant ' +
  'slave worker couple player musician soldier dancer model face skin race').split(' '));

/** The query as lists of rows, one list for each part; a part with several rows is any of them.
    Null when half the words or more aren't known: a guess from the rest would mislead. */
export function parts(look, q) {
  const raw = (fold(q).match(/[a-z0-9]+(?:'s)?/g) || []).map(w => w.replace(/'s$/, '')).filter(w => !STOP.has(w));
  if (raw.some((w, i) => COLOUR.test(w) && (raw.length === 1 || PERSON.has(raw[i + 1]) || PERSON.has(stem(raw[i + 1] || ''))))) return null;
  const out = [];
  let missed = 0;
  for (let i = 0; i < raw.length; i++) {
    let took = 0;
    for (let n = Math.min(3, raw.length - i); n > 0 && !took; n--) {
      const p = raw.slice(i, i + n), k = p.join(' '), s = [...p.slice(0, -1), stem(p[n - 1])].join(' ');
      const rows = look.looks.get(k) || look.looks.get(s);
      if (rows) { out.push(rows); took = n; }
    }
    if (took) { i += took - 1; continue; }
    const at = look.at.get(raw[i]) ?? look.at.get(stem(raw[i]));
    if (at === undefined) missed++; else out.push([at]);
  }
  return out.length && missed < out.length ? out : null;
}

/** Every picture's match for a query, in standard deviations above the average: Float32Array, or null. */
export function lookScores(look, q) {
  const ps = look && parts(look, q);
  if (!ps) return null;
  const { dim, n, rows, pics, scale } = look;
  let ways = [[]];                       // one choice of row from each part, a few at most
  for (const p of ps) ways = ways.flatMap(w => p.map(r => [...w, r])).slice(0, 12);
  const best = new Float32Array(n).fill(-99), s = new Float32Array(n), v = new Float32Array(dim);
  for (const way of ways) {
    v.fill(0);
    for (const r of way) for (let k = 0; k < dim; k++) v[k] += rows[r * dim + k] * scale[k] / way.length;
    let sum = 0, sq = 0;
    for (let i = 0, o = 0; i < n; i++, o += dim) {
      let t = 0;
      for (let k = 0; k < dim; k++) t += v[k] * pics[o + k];
      s[i] = t; sum += t; sq += t * t;
    }
    const mean = sum / n, sd = Math.sqrt(Math.max(1e-12, sq / n - mean * mean));
    for (let i = 0; i < n; i++) { const z = (s[i] - mean) / sd; if (z > best[i]) best[i] = z; }
  }
  return best;
}

/** Word matches first, then pictures that only look like it. hits: [[doc, score]] from search().
    A word match that also looks like the query moves up. among: a Set of docs to keep to, or null.
    Returns { hits, looked: [[doc, z]] }. */
export function withLook(look, q, hits, among = null) {
  const z = lookScores(look, q);
  if (!z) return { hits, looked: [] };
  let top = -99;
  for (let i = 0; i < z.length; i++) if (z[i] > top && (!among || among.has(i))) top = z[i];
  const worth = ([i, s]) => s + LOOKS * Math.max(0, Math.min(1, z[i] / Math.max(top, FLOOR)));
  const sorted = hits.map(h => [h, worth(h)]).sort((a, b) => b[1] - a[1] || z[b[0][0]] - z[a[0][0]] || a[0][0] - b[0][0]).map(([h]) => [h[0], h[1]]);
  const have = new Set(hits.map(([i]) => i)), all = [];
  const least = Math.max(among ? AMONG : hits.length || top >= FLOOR ? FLOOR : FAINT, top * SHARE);
  for (let i = 0; i < z.length; i++) if (z[i] >= least && !have.has(i) && (!among || among.has(i))) all.push([i, z[i]]);
  return { hits: sorted, looked: all.sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, MOST) };
}

/** The visitor's choice to see word matches only, kept in their browser; where storage is blocked,
    for as long as the page is open. */
let chosen = null;
export function lookOff() {
  if (chosen === null) try { chosen = localStorage.getItem('plates-look') === 'off'; } catch { chosen = false; }
  return chosen;
}
export function setLookOff(off) {
  chosen = off;
  try { localStorage.setItem('plates-look', off ? 'off' : 'on'); } catch { /* storage blocked: it comes back next visit */ }
}
