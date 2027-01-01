// Tags, for browsing and narrowing: every picture's tags, with their spellings brought together
// ("Dogs in art", "dogs" and "dog" are one tag). Pure: the node tests import it.
import { fold, stem, words } from './search.js';

/** What a tag is filed under, and what the address holds (?g=old+man). */
export const tagKey = t => words(t.replace(/ in art$/i, '')).join(' ');

/** docs: [{tags: "a; b", slug, kind}]. of: each picture's keys; n: pictures per key; label: how it's
    written. The commonest spelling, but a small letter where that's used at all often: "bull", not "Bulls". */
export function buildTags(docs) {
  const keys = new Map(), spelt = new Map(), n = new Map();
  const of = docs.map(d => {
    const mine = new Set();
    for (const raw of (d.tags || '').split(';')) {
      const t = raw.trim();
      if (!t) continue;
      let k = keys.get(t);
      if (k === undefined) keys.set(t, k = tagKey(t));
      if (!k) continue;
      mine.add(k);
      let s = spelt.get(k);
      if (!s) spelt.set(k, s = new Map());
      s.set(t, (s.get(t) || 0) + 1);
    }
    for (const k of mine) n.set(k, (n.get(k) || 0) + 1);
    return [...mine];
  });
  const label = new Map();
  for (const [k, s] of spelt) {
    const by = [...s].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length), all = by.reduce((t, x) => t + x[1], 0);
    const small = by.find(([t]) => t[0] === t[0].toLowerCase());
    label.set(k, small && small[1] >= all / 10 ? small[0] : by[0][0]);
  }
  return { of, n, label };
}

/** Tags with a word starting as typed, most used first; a tag that is just what was typed leads.
    counts: Map(key -> pictures), so it can look among the results only. */
export function findTags(T, text, counts = T.n) {
  const typed = fold(text).match(/[a-z0-9]+/g) || [], exact = tagKey(text);
  if (!typed.length) return [];
  const hit = k => {
    const ws = [...k.split(' '), ...(fold(T.label.get(k)).match(/[a-z0-9]+/g) || [])];
    return typed.every(t => ws.some(w => w.startsWith(t) || w === stem(t)));      // "dogs" finds dog
  };
  return [...counts.keys()].filter(hit)
    .sort((a, b) => (b === exact) - (a === exact) || counts.get(b) - counts.get(a) || a.localeCompare(b));
}

/** Tags worth starting from: those found in the most collections, so one big set of castle plans
    doesn't fill the list. Floor plans have a page of their own. */
export function spread(T, docs, { skip = () => false, least = 3 } = {}) {
  const at = new Map();
  docs.forEach((d, i) => {
    if (d.kind !== 'plan') for (const k of T.of[i]) { let s = at.get(k); if (!s) at.set(k, s = new Set()); s.add(d.slug); }
  });
  return [...at].filter(([k, s]) => s.size >= least && !skip(k))
    .sort((a, b) => b[1].size - a[1].size || T.n.get(b[0]) - T.n.get(a[0]) || a[0].localeCompare(b[0])).map(([k]) => k);
}
