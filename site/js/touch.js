// What a phone needs that a desk doesn't: the keyboard put away after a search, a sign that a tap
// landed, and sliders that don't move when a finger only meant to scroll past them.

export const onTouch = () => matchMedia('(hover: none)').matches;

/** After Go on a phone's keyboard: put it away, so the results can be seen. With a real keyboard the
    box keeps its focus. */
export function putAway(input) { if (onTouch()) input.blur(); }

/** Marks the link that was tapped until the page has changed (pictures.css, .tapped). */
export function tapped(a) { a?.classList.add('tapped'); }
export function settled() { for (const a of document.querySelectorAll('.tapped')) a.classList.remove('tapped'); }

/** Which way a finger went, once it has gone far enough to tell: 'scroll', 'slide' or null. */
export const SURE = 8;
export function direction(dx, dy) {
  if (Math.hypot(dx, dy) < SURE) return null;
  return Math.abs(dy) > Math.abs(dx) ? 'scroll' : 'slide';
}

/** A browser moves a slider as soon as it's touched, even by a finger on its way up the page. Put the
    slider back to where it was when the finger turns out to be scrolling. */
export function guardSliders(root = document) {
  let g = null;                  // { el, was, x, y, way } for the finger that's down
  const back = () => {
    if (g.el.value === g.was) return;
    g.el.value = g.was; g.putting = true; g.el.dispatchEvent(new Event('input', { bubbles: true })); g.putting = false;
  };
  root.addEventListener('touchstart', e => {
    const el = e.target;
    g = el?.matches?.('input[type=range]') && e.touches.length === 1 ? { el, was: el.value, x: e.touches[0].clientX, y: e.touches[0].clientY, way: null } : null;
  }, { passive: true, capture: true });
  root.addEventListener('touchmove', e => {
    if (!g || g.way === 'slide') return;
    g.way ||= direction(e.touches[0].clientX - g.x, e.touches[0].clientY - g.y);
    if (g.way === 'scroll') back();
  }, { passive: true, capture: true });
  // anything the browser still does to it during that scroll is undone as well
  root.addEventListener('input', e => { if (g && e.target === g.el && g.way === 'scroll' && !g.putting) { e.stopImmediatePropagation(); back(); } }, true);
  for (const end of ['touchend', 'touchcancel']) root.addEventListener(end, e => {
    if (!g) return;
    if (end === 'touchcancel' && g.way !== 'slide') g.way = 'scroll';      // the browser took the finger for its own scroll
    if (g.way === 'scroll') { back(); const mine = g; setTimeout(() => { if (g === mine) g = null; }, 60); } else g = null;
  }, { passive: true, capture: true });
}

// Safari on a phone only shows :active styles on a page that listens for touches.
if (typeof document !== 'undefined') document.addEventListener('touchstart', () => {}, { passive: true });
