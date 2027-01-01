// What a typed query means, before it's searched for. Four things, all in the browser:
//   an artist's name ("rackham hag") keeps to that artist, and the rest is searched among their pictures;
//   a creature with a token of its own ("owlbear") starts with the pictures chosen for it;
//   a name run together ("hellhound", "owl-bear") is split where both halves are known;
//   a word nothing here knows ("normal wolf") is left out only when the whole query finds nothing,
//   and the page says so.
import { fold, stem, STOP, search, words } from './search.js';
import { withLook } from './look.js';
import { suggest, wordCounts } from './spell.js';

const PICKS = 12;             // the most chosen pictures put first
const NOT_NAMES = new Set(['unknown', 'artist', 'artists', 'various', 'after', 'school', 'workshop', 'anonymous', 'circle', 'illuminators',
  'association', 'company', 'society', 'institute', 'department', 'museum', 'office', 'bureau', 'studio', 'press', 'agriculture']);
// words that say little about how a creature looks: left out if nothing matches with them ("normal wolf")
const SMALL = new Set(('normal common ordinary lesser greater minor major elder young adult juvenile typical standard basic advanced large huge ' +
  'male female captive sentinel scourge').split(' '));
// what a run-together creature's name may end in, so "grimlock" isn't a lock
const TAILS = new Set(('ape bat bear beast beetle bird boar bull cat crab crow crocodile dog dragon drake eagle eel fish folk fox frog ghost ' +
  'giant goat golem hawk horse hound leech lion lizard man mantis men moth octopus owl ox rat raven scorpion serpent shark skeleton ' +
  'skull slug snail snake spider squid tiger toad turtle whale witch wolf woman worm').split(' '));

const typed = q => (fold(q).match(/[a-z0-9]+(?:'s)?/g) || []).map(w => w.replace(/'s$/, '')).filter(w => !STOP.has(w));

/** Every way to type an artist here: "arthur rackham", and "rackham" or "hokusai" alone where the word
    is mostly a name (Walter Crane needs his first name: a crane is a bird). Map(words -> Set(doc)). */
export function artistNames(docs, index, vocab) {
  const by = new Map();
  docs.forEach((d, i) => { if (d.artist) { if (!by.has(d.artist)) by.set(d.artist, new Set()); by.get(d.artist).add(i); } });
  const out = new Map(), firsts = new Map();
  const add = (k, set) => { if (!out.has(k)) out.set(k, new Set()); for (const i of set) out.get(k).add(i); };
  const plain = (w, set) => w.length > 3 && !vocab.has(stem(w)) && (index.own.get(stem(w))?.size || 0) * 5 <= set.size;
  for (const [name, set] of by) {
    const ws = typed(name.replace(/\(.*?\)/g, '').replace(/,? (and|&) others$/, '').replace(/,? the (younger|elder)$/i, ''));
    if (!ws.length || ws.some(w => NOT_NAMES.has(w) || /\d/.test(w))) continue;
    if (ws.length > 1) { add(ws.join(' '), set); if (ws.length > 2) add(ws[0] + ' ' + ws[ws.length - 1], set); }
    const last = ws[ws.length - 1];
    if (plain(last, set)) add(last, set);
    if (ws.length > 1) firsts.set(ws[0], firsts.has(ws[0]) ? null : set);
  }
  // one first name, one artist, and plenty of pictures: rembrandt, leonardo
  for (const [w, set] of firsts) if (set && set.size >= 20 && plain(w, set)) add(w, set);
  return out;
}

/** { docs: Set or null, name, rest } */
export function takeArtist(names, q) {
  const ws = typed(q);
  for (let n = Math.min(4, ws.length); n > 0; n--) for (let i = 0; i + n <= ws.length; i++) {
    const docs = names.get(ws.slice(i, i + n).join(' '));
    if (docs) return { docs, rest: [...ws.slice(0, i), ...ws.slice(i + n)].join(' ') };
  }
  return { docs: null, rest: q };
}

/** Token names (data/picked.json) as the search reads them: [[words], ids]. */
export function readPicked(json) { return Object.entries(json?.names || {}).map(([n, ids]) => [words(n), ids]); }

/** The pictures chosen for a creature: its own name, else every creature that is a kind of it
    (hag: the green hag, the night hag, the sea hag), one each in turn. Returns ids. */
export function pickedFor(picked, text) {
  const q = words(text), k = q.join(' ');
  if (!k) return [];
  const own = picked.find(([n]) => n.join(' ') === k);
  const kinds = picked.filter(([n]) => n.length > q.length && n.slice(-q.length).join(' ') === k);
  const out = own ? [...own[1]] : [];
  for (let r = 0; r < (own ? 1 : 2); r++) for (const [, ids] of kinds) if (ids[r] && !out.includes(ids[r])) out.push(ids[r]);
  return out.slice(0, PICKS);
}

/** The name most of an artist's pictures give. */
function commonest(list) {
  const n = new Map();
  for (const x of list) n.set(x, (n.get(x) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0][0];
}

/** Is this word one the search knows, in any of its ways? */
function knower(index, vocab, look, picked) {
  const inNames = new Set(picked.flatMap(([n]) => n));
  return w => { const s = stem(w); return index.post.has(s) || vocab.has(s) || inNames.has(s) || !!(look && (look.at.has(w) || look.at.has(s) || look.looks.has(w) || look.looks.has(s))); };
}

/** "hellhound" -> "hell hound", if it isn't a word here and both halves are. */
export function split(w, known) {
  if (known(w)) return w;
  for (let i = w.length - 2; i >= 3; i--) {
    const a = w.slice(0, i), b = w.slice(i);
    if ((TAILS.has(b) || TAILS.has(stem(b))) && known(a)) return a + ' ' + b;
  }
  return w;
}

/** The words a misspelling may have meant: the pictures' own, the artists' names and the creatures with tokens. */
function spellings(D) {
  const counts = wordCounts(D.index), add = (w, n) => { if ((counts.get(w) || 0) < n) counts.set(w, n); };
  for (const [name, set] of D.names) for (const w of name.split(' ')) add(w, set.size);
  for (const [name, ids] of D.picked) for (const w of name) add(w, ids.length);
  return counts;
}

/** D: { docs, index, vocab, names, picked, byId }, look: the look tables or null.
    Returns { hits, looked, chosen (ids, in order), widened, artist, text, without: [words left out], maybe }; hits null for no query.
    maybe: the query respelled, when it has a word nothing knows and that finds something ("hyenna" -> "hyena"). */
export function ask(D, look, q) {
  const known = knower(D.index, D.vocab, look, D.picked);
  const described = t => { const ws = typed(t); return !!look && (look.looks.has(ws.join(' ')) || look.looks.has([...ws.slice(0, -1), stem(ws[ws.length - 1] || '')].join(' '))); };
  const run = text => {
    const r = search(D.index, D.vocab, text, { prefixLast: 'unknown', knows: w => described(w) || D.picked.some(([n]) => n.includes(w)) });
    if (!r.hits) return null;
    const keep = who.docs ? r.hits.filter(([i]) => who.docs.has(i)) : r.hits;
    const l = withLook(look, text, keep, who.docs);
    const at = D.byId, chosen = pickedFor(D.picked, text).filter(id => at.has(id) && (!who.docs || who.docs.has(at.get(id).order)));
    const have = new Set(chosen.map(id => at.get(id).order)), not = ([i]) => !have.has(i);
    return { hits: l.hits.filter(not), looked: l.looked.filter(not), chosen, widened: r.widened, text, n: l.hits.length + l.looked.length + chosen.length };
  };
  let who = takeArtist(D.names, q);
  if (!who.rest) who = { docs: null, rest: q };        // an artist's name alone is an ordinary search
  let artist = who.docs ? commonest([...who.docs].map(i => D.docs[i].artist)).replace(/,? (and|&) others$/, '') : '';
  const none = { hits: null, looked: [], chosen: [], widened: [], artist: '', text: '', without: [], maybe: '' };
  const text = typed(who.rest).map(w => split(w, known)).join(' ');
  let r = run(text), without = [];
  if (!r) return none;
  const fewer = drop => {                                // the same again, less the words `drop` picks
    const ws = typed(r.text), keep = ws.filter(w => !drop(w));
    if (r.n || !keep.length || keep.length === ws.length) return;
    without = [...without, ...ws.filter(drop)]; r = run(keep.join(' ')) || r;
  };
  fewer(w => !known(w));
  fewer(w => SMALL.has(w));
  const game = w => TAILS.has(stem(w)) || D.vocab.has(stem(w)) || described(w) || D.picked.some(([n]) => n.includes(stem(w)));
  fewer(w => !game(w));                                  // "headless hound": the creature alone
  if (!r.n && who.docs) {                                // nothing like it by that artist: look at everyone's
    const mine = typed(q).filter(w => !typed(who.rest).includes(w));
    who = { docs: null, rest: who.rest };
    const all = run(text);
    if (all && all.n) { r = all; artist = ''; without = mine; }
  }
  let maybe = '';
  if (!r.n || without.some(w => !known(w))) {
    maybe = suggest(q, w => known(w) || D.names.has(w), D.counts ||= spellings(D));
    if (maybe && !run(maybe)?.n) maybe = '';
  }
  if (!r.n) without = [];
  return { ...r, artist, without, maybe };
}
