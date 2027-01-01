// Plans: the places behind the page, their search, their filters and their neighbours. No page
// here, so the node tests can import it (tests/plans.test.mjs).
import { buildIndex, search, stem, words } from '../pictures/js/search.js';
import { suggest, wordCounts } from '../pictures/js/spell.js';
import { matches } from '../js/filters.js';

export const PLANS_VERSION = 1;

/** plans.json (tools/plans.py) as places, with the pictures looked up. */
export function placesFrom(j) {
  if (j.v > PLANS_VERSION) throw new Error(`plans.json version ${j.v}: this page knows ${PLANS_VERSION}`);
  const F = Object.fromEntries(j.fields.map((f, i) => [f, i])), P = Object.fromEntries(j.picFields.map((f, i) => [f, i]));
  const pics = new Map(j.pics.map(r => [r[P.id], { id: r[P.id], key: 'C' + r[P.id], title: r[P.title], tw: r[P.tw], th: r[P.th], v: r[P.v], blur: r[P.blur] }]));
  const label = new Map(), also = new Map(), group = new Map();
  for (const [g, ts] of j.types) for (const [t, l, a] of ts) { label.set(t, l); also.set(t, a); group.set(t, g); }
  const places = j.places.map((r, order) => {
    const pl = { order };
    for (const f of j.fields) pl[f] = r[F[f]];
    pl.plans = pl.plans.map(i => pics.get(i)); pl.others = pl.others.map(i => pics.get(i));
    pl.century = pl.from ? Math.floor(pl.from / 100) * 100 : 0;
    return pl;
  });
  // The search index of the Pictures page, given a place's words: its name, then what and where it
  // is, then its plans' titles. The kinds' other names ("tavern" for inn) widen a search as there.
  const index = buildIndex(places.map(p => ({ title: p.name, tags: [p.type, p.country, p.region, ...p.floors].join('; '),
    artist: '', book: '', collection: p.plans.map(x => x.title).join(' ') })));
  // " " + stems + " " of each place's own words, for vocabOf to see which names stand on their own
  const texts = places.map(p => ` ${words([p.name, ...p.plans.map(x => x.title)].join(' ')).join(' ')} `);
  const vocab = vocabOf(j.types, new Set(places.map(p => p.country)), texts);
  return { places, pics, index, vocab, label, group, also, types: j.types, bySlug: new Map(places.map(p => [p.slug, p])) };
}

/** Each other name of a kind leads to the kind: tavern -> inn, gaol -> prison. One way only, unlike
    the Pictures vocabulary: "tower" must not bring every castle because "keep" means either.
    A name that enough places have in their own words stays with them: "cathedral" is 100 cathedrals,
    not every church, but the four taverns bring the inns along. */
const ENOUGH = 6;
export function vocabOf(types, countries = new Set(), texts = []) {
  const enough = w => { const k = ` ${words(w).join(' ')} `; let n = 0; for (const t of texts) if (t.includes(k) && ++n >= ENOUGH) return true; return false; };
  const byWord = new Map(); byWord.phrases = new Map();
  const add = (w, t) => {
    const ws = words(w), into = ws.length > 1 ? byWord.phrases : byWord, k = ws.join(' ');
    const g = (ws.length > 1 ? into.get(k) : into.get(k)?.[0]) || { term: w, alts: [], names: [w] };
    g.alts.push(words(t)); g.names.push(t);
    into.set(k, ws.length > 1 ? g : [g]);
  };
  for (const [, ts] of types) for (const [t, , also] of ts) for (const w of also.split(', ')) if (w && (w === 'hotel' || !enough(w))) add(w, t);   // every Paris mansion is an hôtel
  for (const l of NATIONS) { const [c, ws] = l.split(': '); if (countries.has(c)) for (const w of ws.split(', ')) add(w, c); }
  return byWord;
}

// What people call a country's buildings, and older names: "japanese castle", "ceylon". One way too.
const NATIONS = `Algeria: algerian
Armenia: armenian
Australia: australian
Austria: austrian
Azerbaijan: azerbaijani
Belarus: belarusian
Belgium: belgian, flemish, flanders
Benin: dahomey, whydah
Brazil: brazilian
Bulgaria: bulgarian
Cambodia: cambodian, khmer
Canada: canadian
China: chinese
Croatia: croatian
Cyprus: cypriot
Czech Republic: czech, czechia, bohemia, bohemian, moravia
Denmark: danish
Egypt: egyptian
England: english, british, britain
Estonia: estonian
Finland: finnish
France: french
Georgia: georgian
Germany: german, prussia, prussian
Ghana: gold coast, ghanaian
Greece: greek, crete, cretan
Hungary: hungarian
India: indian, mughal
Indonesia: indonesian, dutch east indies, java, javanese
Iran: persia, persian, iranian
Iraq: mesopotamia, iraqi, babylonia
Ireland: irish
Israel: holy land
Italy: italian
Japan: japanese
Jordan: jordanian
Kyrgyzstan: kyrgyz
Latvia: latvian
Lebanon: lebanese
Lithuania: lithuanian
Malaysia: malaya, malay, malaysian
Mali: malian
Mexico: mexican
Morocco: moroccan
Myanmar: burma, burmese
Netherlands: dutch, holland
Northern Ireland: irish, ulster
Norway: norwegian
Palestine: holy land, palestinian
Jerusalem: holy land
Poland: polish
Portugal: portuguese
Romania: romanian
Russia: russian
Saudi Arabia: arabia, arabian
Scotland: scottish, scots, british, britain
Slovakia: slovak
South Africa: south african, cape dutch
Spain: spanish, moorish
Sri Lanka: ceylon, sri lankan, sinhalese
Sweden: swedish
Switzerland: swiss
Syria: syrian
Thailand: siam, siamese, thai
Tibet: tibetan
Tunisia: tunisian
Turkey: turkish, ottoman, anatolia
Ukraine: ukrainian
United States: american, america, usa
Wales: welsh, british, britain`.split('\n');

export const FACETS = [
  { key: 't', title: 'Kind of building', of: p => p.type, top: 16 },
  { key: 'w', title: 'Country', of: p => p.country, top: 14 },
  { key: 'r', title: 'Region', of: p => p.region, top: 12, only: st => !!st.w },
  { key: 'f', title: 'Floor', of: p => p.floors, many: true, fixed: ['basement', 'ground floor', 'first floor', 'second floor', 'third floor', 'fourth floor', 'upper floor', 'attic'] },
  { key: 'h', title: 'With', of: p => [p.others.length ? 'pictures' : '', p.plans.length > 1 ? 'plans' : ''].filter(Boolean), many: true, fixed: ['pictures', 'plans'] },
  { key: 'y', title: 'Drawn in', of: p => String(p.century), order: 'value' },
];

export function hash(k) { let x = 2166136261; for (let i = 0; i < k.length; i++) x = Math.imul(x ^ k.charCodeAt(i), 16777619); return x >>> 0; }

/** The places a state asks for, in order, and each filter's counts (which ignore its own choice). */
export function results(D, st) {
  const r = st.q ? search(D.index, D.vocab, st.q) : { hits: null };
  const found = r.hits ? r.hits.map(([i, s]) => [D.places[i], s]) : D.places.map(p => [p, 0]);
  const has = (f, p) => matches(st[f.key], f.many ? f.of(p) : [f.of(p)]);
  const pass = (p, skip) => FACETS.every(f => f.key === skip || !st[f.key] || has(f, p));
  const sort = (st.sort === 'rel' && !r.hits ? '' : st.sort) || (r.hits ? 'rel' : 'mix');
  let list = found.filter(([p]) => pass(p));
  if (sort === 'az') list.sort((a, b) => a[0].name.localeCompare(b[0].name));
  else if (sort === 'most') list.sort((a, b) => b[0].plans.length - a[0].plans.length || a[0].name.localeCompare(b[0].name));
  else if (sort === 'mix') list = mixed(list);
  else {      // a search that is just a kind's name puts that kind first: "inn" isn't asking for the church by the inn
    const k = words(st.q).join(' '), t = k && [...D.label.keys()].find(t => words(t).join(' ') === k || words(D.label.get(t)).join(' ') === k);
    if (t) list = [...list.filter(([p]) => p.type === t), ...list.filter(([p]) => p.type !== t)];
  }
  const counts = {};
  for (const f of FACETS) {
    const m = new Map();
    for (const [p] of found) if (pass(p, f.key)) for (const v of f.many ? f.of(p) : [f.of(p)]) m.set(v, (m.get(v) || 0) + 1);
    counts[f.key] = m;
  }
  // nothing at all for a word no place has: offer the nearest one ("monastry")
  let maybe = '';
  if (r.hits && !r.hits.length) {
    maybe = suggest(st.q, w => D.index.post.has(stem(w)) || D.vocab.has(stem(w)), D.counts ||= wordCounts(D.index));
    if (maybe && !search(D.index, D.vocab, maybe).hits?.length) maybe = '';
  }
  return { list: list.map(x => x[0]), counts, sort, found: found.length, maybe };
}

/** One place from each kind and country in turn, in a fixed shuffle: 700 Scottish castles must not
    fill the first ten screens. */
export function mixed(list) {
  const by = new Map();
  for (const x of list) { const k = x[0].type + '|' + x[0].country; if (!by.has(k)) by.set(k, []); by.get(k).push(x); }
  const groups = [...by.values()];
  for (const g of groups) g.sort((a, b) => hash(a[0].slug) - hash(b[0].slug));
  groups.sort((a, b) => hash(a[0][0].slug) - hash(b[0][0].slug));
  const out = [];
  for (let i = 0; out.length < list.length; i++) for (const g of groups) if (i < g.length) out.push(g[i]);
  return out;
}

/** Other places in the same region (the country, if it's small enough), the same kind first. */
export function nearby(D, p, n = 8) {
  if (!p.region) return [];
  const same = D.places.filter(x => x !== p && x.country === p.country && x.region === p.region);
  return pickFrom(same, p, x => (x.type === p.type ? 0 : 1), n);
}
/** The same kind of building elsewhere: abroad first, one from each country in turn, since the
    neighbours are already listed. */
export function alike(D, p, n = 8) {
  if (!p.type) return [];
  const list = D.places.filter(x => x !== p && x.type === p.type && !(x.region && x.region === p.region && x.country === p.country));
  const by = new Map();
  for (const x of pickFrom(list, p, () => 0, list.length)) { if (!by.has(x.country)) by.set(x.country, []); by.get(x.country).push(x); }
  const out = [], groups = [...by.values()];
  for (let i = 0; out.length < Math.min(n, list.length); i++) for (const g of groups) if (i < g.length && out.length < n) out.push(g[i]);
  return out;
}
const pickFrom = (list, p, rank, n) => list.sort((a, b) => rank(a) - rank(b) || hash(a.slug + p.slug) - hash(b.slug + p.slug)).slice(0, n);
