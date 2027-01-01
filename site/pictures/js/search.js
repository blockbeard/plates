// Keyword search over the catalogue, all in the browser: a small inverted index built at load from
// list.json, with the game vocabulary (catalogue/vocab.json) widening each word to its group.
// No dependencies; the node tests import this file directly.

const FOLD = { "ø": "o", "æ": "ae", "œ": "oe", "ß": "ss", "ð": "d", "þ": "th", "ł": "l", "đ": "d" };

/** lowercase, strip accents (yōkai → yokai, nøkk → nokk) */
export function fold(s) {
  return (s || "").toLowerCase().replace(/[’‘ʼ]/g, "'").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[øæœßðþłđ]/g, c => FOLD[c]);
}

/** A light English stemmer: plurals and possessives only, so words stay recognisable.
    trolls → troll, fairies → fairy, witches → witch, wolves → wolf, mice stays mice. */
export function stem(w) {
  if (w.length <= 3) return w;
  if (w.endsWith("'s")) w = w.slice(0, -2);
  if (w.endsWith("ies") && w.length > 4) return w.slice(0, -3) + "y";
  if (w.endsWith("ves") && w.length > 4) {
    const base = w.slice(0, -3);
    return /(wol|el|hal|lea|shel|thie|sel|cal|loa|dwar)$/.test(base) ? base + "f" : w;
  }
  if (/(ches|shes|sses|xes|zzes)$/.test(w)) return w.slice(0, -2);
  if (w.endsWith("s") && !/(ss|us|is|os)$/.test(w)) return w.slice(0, -1);
  return w;
}

export const STOP = new Set(["the", "a", "an", "of", "and", "in", "on", "to", "from", "with", "by", "for", "at",
  "de", "het", "een", "van", "en", "la", "le", "les", "des", "du", "der", "die", "das", "und", "et"]);

/** words of a text, folded and stemmed, stop words dropped */
export function words(s) {
  const out = [];
  for (const m of fold(s).matchAll(/[a-z0-9]+(?:'s)?/g)) {
    const w = m[0];
    if (STOP.has(w)) continue;
    out.push(stem(w));
  }
  return out;
}

/** The vocabulary as a map from each stemmed word to the groups it belongs to.
    A group is a list of alternatives; each alternative is a list of words (for 'baba yaga'). */
export function buildVocab(vocab) {
  const byWord = new Map();
  for (const [term, info] of Object.entries(vocab.terms || {})) {
    const alts = [term, ...(info.also || [])].map(words).filter(a => a.length);
    const group = { term, alts, names: [term, ...(info.also || [])] };
    for (const a of alts) {
      if (a.length !== 1) continue;                 // multi-word alternatives widen; see phrases below
      const list = byWord.get(a[0]) || [];
      if (!list.includes(group)) list.push(group);
      byWord.set(a[0], list);
    }
  }
  // A multi-word term ("sea serpent") triggers its group when the query holds those words in a row.
  byWord.phrases = new Map();
  for (const [term, info] of Object.entries(vocab.terms || {})) {
    const tw = words(term);
    if (tw.length > 1) byWord.phrases.set(tw.join(' '), { term, alts: [term, ...(info.also || [])].map(words).filter(a => a.length) });
  }
  return byWord;
}

// field weights: what a word in each field is worth
export const WEIGHT = { title: 3, tags: 2, artist: 2, book: 2, collection: 1 };

/** docs: [{title, tags, artist, book, collection}] in display order. Returns the index.
    `own` holds only each picture's own words (title and tags, less its book's name): a word reached through the
    vocabulary counts only there, or "goblin" -> "fairy" finds every page of the Fairy Books. */
export function buildIndex(docs) {
  const post = new Map(), own = new Map();       // word -> Map(doc -> best weight)
  const put = (into, w, i, wt) => {
    let m = into.get(w);
    if (!m) into.set(w, m = new Map());
    if ((m.get(i) || 0) < wt) m.set(i, wt);
  };
  docs.forEach((d, i) => {
    // Many titles repeat the book's name ("Page 22 illustration in English Fairy Tales"): those
    // words aren't the picture's own, as for the categories (shows.js).
    const bookWords = new Set(words(d.book));
    for (const [field, wt] of Object.entries(WEIGHT)) {
      for (const w of words(d[field])) {
        put(post, w, i, wt);
        if ((field === 'title' || field === 'tags') && !bookWords.has(w)) put(own, w, i, wt);
      }
    }
  });
  const terms = [...post.keys()].sort();
  return { post, own, terms, n: docs.length };
}

function prefixTerms(index, p, limit = 60) {
  // binary search for the first term >= p, then walk while it starts with p
  const t = index.terms;
  let lo = 0, hi = t.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (t[mid] < p) lo = mid + 1; else hi = mid; }
  const out = [];
  for (let i = lo; i < t.length && t[i].startsWith(p) && out.length < limit; i++) out.push(t[i]);
  return out;
}

// what a match through the vocabulary or a prefix is worth, against the word itself
const SYNONYM = 0.6, PREFIX = 0.7;
const WHOLE = 3;      // in this many pictures' own words, it's a word and not the start of one

/** hits for one alternative (all its words must be in the doc): Map(doc -> score) */
function altHits(index, alt, ownOnly = false) {
  let acc = null;
  for (const w of alt) {
    const m = (ownOnly && index.own ? index.own : index.post).get(w);
    if (!m) return new Map();
    if (!acc) { acc = new Map(m); continue; }
    const next = new Map();
    for (const [d, s] of acc) if (m.has(d)) next.set(d, Math.min(s, m.get(d)));
    acc = next;
  }
  return acc || new Map();
}

function mergeMax(into, from, factor) {
  for (const [d, s] of from) {
    const v = s * factor;
    if ((into.get(d) || 0) < v) into.set(d, v);
  }
}

/** Parse and run a query. The last word also matches as a prefix (search as you type); with
    prefixLast 'unknown', only while it isn't a whole word the catalogue or `knows` has, so "hag"
    doesn't find The Hague.
    Every query word must match (directly, through the vocabulary, or as a prefix).
    Returns { hits: [[doc, score]] best first, widened: [vocabulary groups used] }. */
export function search(index, vocab, q, { prefixLast = true, knows = null } = {}) {
  // the same words as the index ("troll's" is one word, troll), so a possessive isn't a stray "s"
  const raw = (fold(q).match(/[a-z0-9]+(?:'s)?/g) || []).map(w => w.replace(/'s$/, ''));
  const qwords = raw.filter(w => !STOP.has(w));
  if (!qwords.length) return { hits: null, widened: [] };
  // query units: a vocabulary phrase ("sea serpent") is one unit, every other word its own
  const units = [];
  for (let i = 0; i < qwords.length; i++) {
    let took = false;
    for (let n = Math.min(3, qwords.length - i); n > 1 && !took; n--) {
      const ph = qwords.slice(i, i + n).map(stem);
      const g = vocab && vocab.phrases && vocab.phrases.get(ph.join(' '));
      if (g) { units.push({ alt: ph, groups: [g], last: i + n === qwords.length, rw: qwords[i + n - 1] }); i += n - 1; took = true; }
    }
    if (!took) {
      const w = stem(qwords[i]);
      units.push({ alt: [w], groups: (vocab && vocab.get(w)) || [], last: i === qwords.length - 1, rw: qwords[i] });
    }
  }
  const whole = w => prefixLast === 'unknown' && ((vocab && vocab.has(w)) || (index.own.get(w)?.size || 0) >= WHOLE || !!(knows && knows(w)));
  const widened = new Set();
  let total = null;
  units.forEach(({ alt, groups, last, rw }) => {
    const hits = new Map(altHits(index, alt));
    for (const g of groups) {
      widened.add(g);
      for (const a of g.alts) mergeMax(hits, altHits(index, a, true), SYNONYM);
    }
    if (prefixLast && last && alt.length === 1 && rw.length >= 2 && !whole(alt[0])) {
      for (const t of prefixTerms(index, rw)) if (t !== alt[0]) mergeMax(hits, index.post.get(t), PREFIX);
    }
    if (total === null) total = hits;
    else {
      const next = new Map();
      for (const [d, s] of total) if (hits.has(d)) next.set(d, s + hits.get(d));
      total = next;
    }
  });
  const list = [...total].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  return { hits: list, widened: [...widened] };
}

/** Everything a vocabulary group finds, as for a browsing category rather than a typed query:
    the term and every alternative, each matched whole (no prefixes). Map(doc -> score). */
export function groupHits(index, vocabJson, term) {
  const info = (vocabJson.terms || {})[term];
  if (!info) return new Map();
  const out = new Map();
  [term, ...(info.also || [])].map(words).filter(a => a.length)
    .forEach((alt, n) => mergeMax(out, altHits(index, alt), n === 0 ? 1 : SYNONYM));
  return out;
}
