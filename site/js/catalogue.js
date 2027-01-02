// The catalogue as Pictures loads it: config.json, list.json and vocab.json from site/data/
// (written by tools/export.py), the per-collection files on demand, and the credit line.
import { buildIndex, buildVocab } from '../pictures/js/search.js';
import { loadLook } from '../pictures/js/look.js';
import { artistNames, readPicked } from '../pictures/js/ask.js';
import { thumbUrl } from './thumbs.js';

function century(y) { return y ? Math.floor(y / 100) * 100 : 0; }
// est is an artist's working life ('1877–1914') or, for a recent pack, a period ('2000s')
function estMiddle(est) {
  const m = /^(\d{4})(?:–(\d{4})|s)$/.exec(est || '');
  return !m ? 0 : m[2] ? Math.round((+m[1] + +m[2]) / 2) : +m[1];
}
export function estLabel(est) { return !est ? '' : est.includes('–') ? 'about ' + est : 'the ' + est; }
export function shape(w, h) { const a = w / h; return a > 1.15 ? 'landscape' : a < 0.87 ? 'portrait' : 'square'; }

// what the source's file prints at, at 300 dpi: the largest A size it covers in either direction
const A = [['A3', 297, 420], ['A4', 210, 297], ['A5', 148, 210], ['A6', 105, 148]];
export function printSize(w, hgt) {
  const mm = v => v / 300 * 25.4, lo = mm(Math.min(w, hgt)), hi = mm(Math.max(w, hgt));
  const fit = A.find(([, a, b]) => lo >= a * 0.97 && hi >= b * 0.97);
  return { name: fit ? fit[0] : 'smaller than A6', cm: [mm(w) / 10, mm(hgt) / 10] };
}
function sizeClass(w, hgt) { const p = printSize(w, hgt).name; return p === 'A3' || p === 'A4' ? 'A4' : p === 'A5' ? 'A5' : 'small'; }

/** Rows of list.json as docs, in the export's order. Pure, for the tests. */
export const LIST_VERSION = 2;
export function docsFrom(cfg, list) {
  // rows are arrays; list.fields names the positions (tools/export.py), and a version this reader
  // doesn't know is refused rather than misread. A list with no version is the first layout.
  if ((list.v || 1) > LIST_VERSION) throw new Error(`list.json version ${list.v}: this page knows ${LIST_VERSION}`);
  const F = Object.fromEntries((list.fields || ['id', 'title', 'artist', 'collection', 'book', 'year', 'kind', 'tw', 'th', 'w', 'h', 'blur', 'tags', 'v']).map((f, i) => [f, i]));
  return list.rows.map((r, order) => {
    const col = cfg.collections[r[F.collection]];
    const d = { order, id: r[F.id], key: 'C' + r[F.id], title: r[F.title], artist: list.artists[r[F.artist]], slug: col.slug, collection: col.name,
      book: list.books[r[F.book]], year: r[F.year], kind: r[F.kind], tw: r[F.tw], th: r[F.th], w: r[F.w], h: r[F.h], blur: r[F.blur] || 0, tags: r[F.tags], v: r[F.v] || '', est: (F.est !== undefined && r[F.est]) || '' };
    // an undated picture sorts and files by the middle of its artist's working life
    d.when = d.year || estMiddle(d.est);
    d.century = century(d.when); d.shape = shape(d.w || d.tw, d.h || d.th); d.size = sizeClass(d.w, d.h);
    return d;
  });
}

// The word index takes as long to build as everything else on the page (a second on a slow phone) and
// only a search needs it, so it's built the first time it's asked for.
let index = null, names = null;
export const C = { look: null, picked: [], get names() { return names ||= artistNames(C.docs, C.index, C.vocab); }, cfg: null, docs: [], get index() { return index ||= buildIndex(C.docs); }, vocab: null, vocabJson: null, bySlug: new Map(), byId: new Map(), shards: new Map() };

export async function loadCatalogue(base = '../data/') {
  const get = p => fetch(base + p).then(r => { if (!r.ok) throw new Error(p + ': ' + r.status); return r.json(); });
  // the pictures chosen for tokens only put a few results first, so the page works without them
  const [cfg, list, vocab, picked] = await Promise.all([get('config.json'), get('list.json'), get('vocab.json'), get('picked.json').catch(() => null)]);
  C.cfg = cfg; C.base = base;
  cfg.collections.forEach((c, i) => { c.i = i; C.bySlug.set(c.slug, c); });
  C.docs = docsFrom(cfg, list);
  for (const d of C.docs) C.byId.set(d.id, d);
  index = null; names = null; C.picked = readPicked(picked);
  C.vocabJson = vocab;
  C.vocab = buildVocab(vocab);
  return C;
}

/** Fetch the tables for searching by look (about 3.5 MB), once, when someone starts a search; then
    call `then`. Without them the word search works as before, so a failure is only noted. */
let looking = null;
export function wantLook(then) {
  if (C.look) return;
  looking ||= loadLook(C.base, C.docs.map(d => d.id)).then(l => {
    if (!l) console.warn('Search by look is off: its tables are for another version of the catalogue.');
    C.look = l; return l;
  }).catch(e => { console.warn('Search by look is off:', e.message); looking = null; return null; });
  if (then) looking.then(l => { if (l) then(); });
}

/** A picture's full thumbnail (js/thumbs.js has the small ones, for grids). */
export const imgUrl = d => thumbUrl(C.cfg, d);

export function shard(slug) {
  if (!C.shards.has(slug)) {
    C.shards.set(slug, fetch(C.base + 'c/' + slug + '.json').then(r => { if (!r.ok) throw new Error(slug + ': ' + r.status); return r.json(); }).then(j => {
      j.byId = new Map(j.items.map(it => [it.id, it])); return j;
    }));
  }
  return C.shards.get(slug);
}

const HOSTS = [[/wikimedia\.org/, 'Wikimedia Commons'], [/metmuseum\.org/, 'The Metropolitan Museum of Art'],
  [/rijksmuseum\.nl/, 'the Rijksmuseum'], [/archive\.org/, 'the Internet Archive'], [/flickr\.com/, 'Flickr']];
export function hostName(url) {
  for (const [re, n] of HOSTS) if (re.test(url)) return n;
  try { return new URL(url).hostname; } catch { return 'the source'; }
}

/** The credit line offered with every picture (and written into tokens made from it). Open-licence
    art gets the credit its licence asks for, in the artist's words where he gives them;
    `changed` for a token or other change, where the artist words that differently. */
export function creditLine(d, it, { changed = false } = {}) {
  // a pack by several artists names each picture's own ({artist} in its credit)
  if (it.licence) return `${d.title}. ${(changed && it.licence.changed) || it.licence.credit}`.replace('{artist}', it.artist || 'its artist');
  return `${d.title}${it.artist ? ', ' + it.artist : ''}${it.year ? ' (' + it.year + (it.to ? '–' + it.to : '') + ')' : ''}. Public domain` +
    `${it.source ? '; scan via ' + hostName(it.source) : ''}.`;
}

/** A picture's hosted download sizes (tools/sizes.py): A6 and A5 at 300 dpi, the
    smaller first; none without them. An original smaller than A6 comes as itself, `full`. */
export function downloads(d, it) {
  const dl = it.dl, base = C.cfg?.downloadBase;
  if (!dl || !base) return [];
  return [['A6', dl.a6], ['A5', dl.a5]].filter(([, s]) => s).map(([name, [w, h]]) => ({
    name, w, h, ext: '.' + dl.f, full: Math.max(w, h) < 1748,
    url: new URL(`${base}${name.toLowerCase()}/${d.key}.${dl.f}${dl.v ? '?v=' + dl.v : ''}`, location.href).href }));
}

/** Save a file under a given name. The download attribute alone is ignored for another origin
    (the images live on R2), so fetch it and save the copy; failing that, open it here. Not in a new
    window: the wait for the fetch makes browsers block that, and nothing would happen at all. */
export async function saveFile(url, name) {
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(String(r.status));
    const u = URL.createObjectURL(await r.blob());
    const a = Object.assign(document.createElement('a'), { href: u, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 60000);
  } catch { location.assign(url); }
}

/** Dragging a picture hands over the image on screen, and the preview is WebP, which Miro and
    Zoom refuse; and a drag that names only an address makes Chrome promise a file it downloads
    after the drop, which Zoom reads while it's still empty. So when a mouse comes over the picture,
    fetch its download file (JPEG, or PNG for transparent art), show it, and keep its bytes for
    pictureDrag to put into the drag itself, as the token maker does. Mouse only: a tap on a phone
    or tablet never fetches the larger file. */
export function dragFile(img, url) {
  img.dataset.want = url || '';
  if (img._drag && img._drag.url !== url) img._drag = null;
  img.onpointerenter = e => {
    const want = img.dataset.want;
    if (e.pointerType !== 'mouse' || !want || img._loading === want) return;
    if (img._drag?.url === want) { if (img.src !== img._drag.data) img.src = img._drag.data; return; }
    img._loading = want;
    fetch(want).then(r => r.ok ? r.blob() : Promise.reject(new Error(r.status)))
      .then(blob => new Promise((ok, no) => {
        const fr = new FileReader();
        fr.onload = () => ok({ blob, data: fr.result }); fr.onerror = no;
        fr.readAsDataURL(blob);
      }))
      .then(({ blob, data }) => {
        if (img.dataset.want !== want) return;
        const type = /\.png(\?|$)/.test(want) ? 'image/png' : 'image/jpeg';
        img._drag = { url: want, type, blob, data: data.replace(/^data:[^;,]*/, 'data:' + type) };
        img.src = img._drag.data;      // so Chrome's own copy of the dragged image is this file too
      })
      .catch(() => {})
      .finally(() => { if (img._loading === want) img._loading = null; });
  };
}

const FIREFOX = typeof navigator !== 'undefined' && /\bFirefox\//.test(navigator.userAgent);
const attr = t => t.replace(/[&"<>]/g, c => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' })[c]);

/** Fill a picture's drag with its download file's bytes, once dragFile has them: as a file, and
    as a DownloadURL whose data is already here, so an app reading it at once gets the whole file.
    False when they aren't fetched yet, so the caller falls back to the address. */
export function pictureDrag(e, img, name) {
  const d = img._drag;
  if (!d || d.url !== img.dataset.want || img.src !== d.data) return false;
  const file = name.replace(/\.[a-z]+$/i, '') + (d.type === 'image/png' ? '.png' : '.jpg');
  e.dataTransfer.effectAllowed = 'copy';
  e.dataTransfer.setData('DownloadURL', `${d.type}:${file.replace(/:/g, ' ')}:${d.data}`);
  e.dataTransfer.setData('text/uri-list', d.data);
  // Owlbear fetches the image address in the drag's HTML and gives up on an error; its security
  // rules block a data: address, so Chrome and Safari give it the file's web address instead.
  // Firefox's own HTML already works there, and changing it breaks Owlbear in Firefox.
  if (!FIREFOX) e.dataTransfer.setData('text/html', `<img src="${d.url}" alt="${attr(file.replace(/\.[a-z]+$/i, ''))}">`);
  try { e.dataTransfer.items.add(new File([d.blob], file, { type: d.type })); } catch { /* not in this browser */ }
  return true;
}

/** A safe file name from a title, accents kept. */
export const fileName = (title, key, ext) => (title.replace(/[^\p{L}\p{N}\- ]+/gu, '').trim() || key) + ext;

/** The token maker's address for a picture: it opens with the picture in the tray, and looks up the
    credit by the picture's number (tokens/make/js/from.js). */
export function tokenLink(tokensPath, d) {
  return tokensPath + '?' + new URLSearchParams({ src: imgUrl(d), name: d.title.slice(0, 60) });
}

/** The warning beside a download button, for a picture whose licence requires its credit: `need` is
    {credit, licence}, or nothing for the pictures that ask for none. */
export function creditNotice(el, need, say) {
  el.hidden = !need; el.textContent = '';
  if (!need) return;
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'tool', textContent: 'Copy the credit' });
  b.onclick = async () => { try { await navigator.clipboard.writeText(need.credit); say('Credit copied.'); } catch { say('Couldn’t copy: select the text instead.'); } };
  const strong = Object.assign(document.createElement('strong'), { textContent: 'This one needs a credit.' });
  const line = Object.assign(document.createElement('span'), { className: 'line', textContent: need.credit });
  el.append(strong, ` If you use it, its licence (${need.licence}) says to name the artist: `, line, b);
}

/** Whether a picture's licence requires the credit (CC BY does; CC0 and an artist's own
    public-domain dedication don't, so their pictures are treated like public-domain ones). */
export function needsCredit(it) {
  return !!it.licence && it.licence.required !== false;
}
