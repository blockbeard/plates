// Thumbnails, for every page that shows a grid: which size a browser should load, and what to show
// when one doesn't. Pictures have two: the full thumbnail (640 px on its short side), and a small
// copy 400 px high (tools/small.py), which is all a grid needs. config.json's "small" says where
// the small ones are; without it (a development export) the full ones serve everywhere.

/** Where a picture's full thumbnail is. The ?v= is the file's version (tools/export.py): a remade
    picture gets a new address, so no cache keeps the old one, while the file keeps its name. */
export const thumbUrl = (cfg, d) => new URL(cfg.imageBase + d.key + '.webp' + (d.v ? '?v=' + d.v : ''), location.href).href;

/** An <img>'s src, srcset and sizes for a picture shown `width` CSS pixels wide (a CSS length, or a
    sizes list). Pictures no higher than the small size have no small copy. */
export function thumbProps(cfg, d, width) {
  const src = thumbUrl(cfg, d), s = cfg.small, out = { width: d.tw || null, height: d.th || null };
  if (!s || !width || !d.th || d.th <= s.h) return { ...out, src };
  const w = Math.max(1, Math.round(d.tw * s.h / d.th));
  const url = new URL(s.base + d.key + '.webp' + (d.v ? '?v=' + d.v : ''), location.href).href;
  return { ...out, sizes: width, srcset: `${url} ${w}w, ${src} ${d.tw}w`, src };
}

/** How wide a picture is drawn in a grid row of a fixed height (190 px, or 130 on a phone). */
export function rowWidth(d, { small = false } = {}) {
  const a = d.tw && d.th ? d.tw / d.th : 0.75, px = h => Math.round(a * h) + 'px';
  return small ? px(130) : `(max-width:860px) ${px(130)}, ${px(190)}`;
}
/** ... and in a 4:3 box `width` wide (a number of vw on a phone, of px otherwise), less `pad` px
    each side: covering it, or fitted whole inside it. */
export function boxWidth(d, { vw, px, pad = 0, cover = false }) {
  const a = d.tw && d.th ? d.tw / d.th : 0.75, k = cover ? Math.max(1, 0.75 * a) : Math.min(1, 0.75 * a);
  return `(max-width:760px) ${+(vw * k).toFixed(1)}vw, ${Math.round((px - 2 * pad) * k)}px`;
}

/** Watch every picture on the page. One that doesn't load says so, where there was only a gap; if
    it was the small copy, the full one is tried first. And a mouse pressed on a small copy fetches
    the full one, so what's dragged out, or opened a moment later, is that. */
export function watchPictures(root = document) {
  root.addEventListener('error', e => {
    const img = e.target;
    if (img?.tagName !== 'IMG' || !img.getAttribute('src')) return;
    if (img.srcset) { img.removeAttribute('srcset'); return; }
    img.classList.add('failed');
    if (!img.nextElementSibling?.classList.contains('didnt')) {
      const s = document.createElement('span');
      s.className = 'didnt'; s.textContent = 'This picture didn’t load';
      img.after(s);
    }
  }, true);       // errors on images don't bubble, so catch them on the way down
  root.addEventListener('load', e => {
    const img = e.target;
    if (img?.tagName !== 'IMG' || !img.classList.contains('failed')) return;
    img.classList.remove('failed');
    if (img.nextElementSibling?.classList.contains('didnt')) img.nextElementSibling.remove();
  }, true);
  root.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.target?.tagName === 'IMG' && e.target.srcset) e.target.removeAttribute('srcset');
  });
}
