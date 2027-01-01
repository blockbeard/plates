// "Did you mean hyena?" For a word nothing here knows, the nearest word that is known: one slip in a
// short word, two in a longer one. Only offered, never searched for instead.
import { fold, stem, STOP } from './search.js';

/** Slips between two words: a letter added, dropped, changed, or two swapped. Gives up above `max`. */
export function slips(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let two = [], one = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i]; let best = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(one[j] + 1, row[j - 1] + 1, one[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, two[j - 2] + 1);
      row.push(v); if (v < best) best = v;
    }
    if (best > max) return max + 1;
    two = one; one = row;
  }
  return one[b.length];
}

const allowed = w => (w.length < 4 ? 0 : w.length < 6 ? 1 : 2);

/** The nearest word in `counts` (word -> how many pictures have it), or null. A word in one or two
    titles is as likely a slip itself, so the better-used word wins when two are as near. */
export function nearest(w, counts) {
  const max = allowed(w); let best = null;
  if (!max) return null;
  for (const [x, n] of counts) {
    if (x.length < 3 || /\d/.test(x) || ((w.startsWith(x) || w.endsWith(x)) && w.length - x.length > 1)) continue;    // a beholder isn't "behold" or "holder" misspelt
    const s = slips(w, x, max);
    if (s > max) continue;
    const score = s * 10 + (x[0] === w[0] ? 0 : 6) - Math.min(4, Math.log2(n + 1) / 2);
    if (!best || score < best.score) best = { x, score };
  }
  return best && best.x;
}

/** The query with its unknown words put right, or '' if there are none, or one has nothing near it. */
export function suggest(q, known, counts) {
  let changed = false;
  const out = [];
  for (const m of fold(q).match(/[a-z0-9]+(?:'s)?/g) || []) {
    const w = m.replace(/'s$/, '');
    if (STOP.has(w) || known(w)) { out.push(w); continue; }
    const x = nearest(stem(w), counts);
    if (!x) return '';
    out.push(x); changed = true;
  }
  return changed ? out.join(' ') : '';
}

/** Words of an index (search.js) and how many things have each in its own title or tags. */
export const wordCounts = index => new Map([...index.own].map(([w, m]) => [w, m.size]));
