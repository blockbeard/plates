// Link previews. Every picture shares one page (/pictures/?i=C1072000006), and so does every place
// (/plans/?p=…), so a chat app reading a shared link would see only "Pictures · Plates". This fills in
// the picture's own title, line and image on the way out. Nothing else on the page changes, nothing
// is stored, and if anything at all goes wrong the plain page goes out instead.
//
// The rows come from site/data/preview/ (tools/previews.py). A picture that's blurred on the site has
// no image in its row, so its preview is words only.
const IMG = 'https://plates-img.splatbook.app/img/';
const SITE = 'https://plates.splatbook.app';

export function placeFile(slug) {
  let h = 0;
  for (const c of slug) h = (h * 31 + c.codePointAt(0)) % 65521;
  return h % 64;
}

/** Which lookup file and row an address needs, or null if it isn't one picture or place. */
export function wanted(url) {
  const q = url.searchParams;
  if (url.pathname === '/pictures/') {
    const m = /^C(\d{10})$/.exec(q.get('i') || '');
    return m && { file: String(Math.floor(+m[1] / 200)), key: m[1], share: '/pictures/?i=C' + m[1] };
  }
  if (url.pathname === '/plans/') {
    const p = q.get('p') || '';
    return /^[a-z0-9-]{1,200}$/.test(p) ? { file: 'plan-' + placeFile(p), key: p, share: '/plans/?p=' + p } : null;
  }
  return null;
}

/** The page's title and tags for one row: [title, line, width, height, version, picture id?] */
export function tagsFor(want, row) {
  const [title, line, w, h, v, id] = row, image = w && h ? `${IMG}C${id || want.key}.webp${v ? '?v=' + v : ''}` : '';
  return {
    title: title + ' · Plates',
    set: { 'og:title': title, 'og:description': line || 'A picture on Plates', 'og:url': SITE + want.share },
    add: image ? [['property', 'og:image', image], ['property', 'og:image:type', 'image/webp'], ['property', 'og:image:width', String(w)],
      ['property', 'og:image:height', String(h)], ['property', 'og:image:alt', title], ['name', 'twitter:card', 'summary_large_image']]
      : [['name', 'twitter:card', 'summary']],
  };
}
const esc = s => s.replace(/[&"<>]/g, c => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' })[c]);
export const metaHtml = add => add.map(([k, n, c]) => `<meta ${k}="${n}" content="${esc(c)}">\n`).join('');

async function rowFor(want, url, env) {
  const r = await env.ASSETS.fetch(new URL(`/data/preview/${want.file}.json`, url));
  const rows = r.ok ? await r.json() : null;
  return rows && Object.hasOwn(rows, want.key) ? rows[want.key] : null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), want = request.method === 'GET' || request.method === 'HEAD' ? wanted(url) : null;
    if (!want) return env.ASSETS.fetch(request);
    let row = null;
    try { row = await rowFor(want, url, env); } catch { /* the plain page will do */ }
    if (!row) return env.ASSETS.fetch(request);
    // Asked for afresh, not "if changed": the file's own tag doesn't cover what's filled in here.
    const page = await env.ASSETS.fetch(new Request(new URL(url.pathname, url), { method: request.method }));
    if (!page.ok) return page;
    const t = tagsFor(want, row), out = new Response(page.body, page);
    out.headers.delete('ETag');
    return new HTMLRewriter()
      .on('title', { element(e) { e.setInnerContent(t.title); } })
      .on('meta[property]', { element(e) { const v = t.set[e.getAttribute('property')]; if (v) e.setAttribute('content', v); } })
      .on('head', { element(e) { e.append(metaHtml(t.add), { html: true }); } })
      .transform(out);
  },
};
