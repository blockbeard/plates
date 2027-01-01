// Plates inside Owlbear Rodeo: search the pictures and add one to the map. A first trial.
// Owlbear shows this page in a panel; obr.js (Owlbear's own kit) talks to the room.
import OBR, { buildImage } from './obr.js';
import { C, loadCatalogue, shard, downloads, imgUrl, needsCredit, creditLine, creditNotice } from '../js/catalogue.js';
import { thumbProps, watchPictures } from '../js/thumbs.js';
import { search } from '../pictures/js/search.js';
import { pickFile, gridFor } from './place.js';

const $ = s => document.querySelector(s), PAGE = 30, nf = new Intl.NumberFormat('en-GB');
let found = [], shown = 0;
const say = t => { $('#status').textContent = t; };
const layer = () => $('input[name=as]:checked').value;
const inRoom = new Promise(ok => { if (OBR.isAvailable) OBR.onReady(() => ok(true)); else ok(false); });

function card(d) {
  const li = document.createElement('li'), b = document.createElement('button'), box = document.createElement('span'), name = document.createElement('span');
  b.type = 'button'; box.className = 'pic'; name.className = 'name'; name.textContent = d.title;
  const img = new Image(); img.loading = 'lazy'; img.alt = '';
  for (const [k, v] of Object.entries(thumbProps(C.cfg, d, '112px'))) if (v != null) img.setAttribute(k, v);
  box.append(img); b.append(box, name); b.onclick = () => add(d, b); li.append(b);
  return li;
}
function more() {
  const next = found.slice(shown, shown + PAGE); shown += next.length;
  $('#grid').append(...next.map(card)); $('#more-wrap').hidden = shown >= found.length;
}
function look(q) {
  const r = search(C.index, C.vocab, q, { prefixLast: 'unknown' }), all = r.hits ? r.hits.map(([i]) => C.docs[i]) : [];
  found = all.filter(d => !d.blur); shown = 0; $('#grid').textContent = '';
  say(!q.trim() ? 'Type what you’re after.' : found.length ? `${nf.format(found.length)} for “${q}”. Choose one to add it to the map.` : `Nothing for “${q}”. Try a broader word.`);
  more(); scrollTo(0, 0);
}

async function add(d, b) {
  if (b.getAttribute('aria-busy') === 'true') return;
  if (!await inRoom) return say('Open this from inside an Owlbear room to add pictures.');
  b.setAttribute('aria-busy', 'true');
  try {
    if (!await OBR.scene.isReady()) return say('Open a scene in Owlbear first, then choose a picture.');
    const it = (await shard(d.slug)).byId.get(d.id), on = layer();
    const file = pickFile(downloads(d, it), { url: imgUrl(d), w: d.tw, h: d.th });
    const [w, h] = await Promise.all([OBR.viewport.getWidth(), OBR.viewport.getHeight()]);
    const position = await OBR.viewport.inverseTransformPoint({ x: w / 2, y: h / 2 });
    await OBR.scene.items.addItems([buildImage(file, gridFor(file, on)).name(d.title).position(position).layer(on).build()]);
    say(`Added “${d.title}” in the middle of your view.`);
    creditNotice($('#needs'), needsCredit(it) && { credit: creditLine(d, it), licence: it.licence.name }, say);
  } catch (e) {
    console.error(e);
    say(`Owlbear didn’t take “${d.title}”. You may not have permission to add ${layer() === 'MAP' ? 'maps' : 'props'} in this room.`);
  } finally { b.removeAttribute('aria-busy'); }
}

let t;
$('#find').addEventListener('submit', e => { e.preventDefault(); clearTimeout(t); if (C.docs.length) look($('#q').value); });
$('#q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { if (C.docs.length) look($('#q').value); }, 250); });
$('#more').addEventListener('click', more);
watchPictures($('#grid'));
loadCatalogue('../data/').then(() => look($('#q').value), e => { console.error(e); say('The catalogue didn’t load. Close this panel and open it again.'); });
