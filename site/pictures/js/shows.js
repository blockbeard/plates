// "Shows": the categories on the front of Pictures and the first filter beside the results. Each is
// one group of the game vocabulary (catalogue/vocab.json). Pure: the node tests import it.
import { buildIndex, groupHits, words } from './search.js';

// `wide` groups are for showing on a screen, so their wide pictures come first.
export const SHOWS = [
  { name: 'Monsters and spirits', terms: ['dragon', 'giant', 'undead', 'demon', 'beast', 'fey', 'yokai', 'merfolk', 'werewolf', 'angel'] },
  { name: 'Animals', terms: ['horse', 'bird', 'cat', 'snake', 'insect', 'sea creature'] },
  { name: 'People', terms: ['king', 'knight', 'wizard', 'witch', 'monk', 'thief', 'portrait'] },
  { name: 'Places', wide: true, terms: ['castle', 'dungeon', 'forest', 'mountain', 'sea', 'ship', 'village', 'landscape', 'temple', 'interior', 'fountain', 'maze', 'map'] },
  { name: 'Moments', wide: true, terms: ['battle', 'night', 'winter', 'fire', 'magic', 'treasure'] },
  { name: 'Machines', wide: true, terms: ['machine', 'siege engine', 'airship', 'submarine', 'clock'] },
];
export const TERMS = SHOWS.flatMap(g => g.terms);
export const groupOf = term => SHOWS.find(g => g.terms.includes(term));

export const LABELS = {
  dragon: 'Dragons', giant: 'Giants and trolls', undead: 'Undead', demon: 'Demons and devils', beast: 'Beasts and monsters',
  fey: 'Fairies and goblins', yokai: 'Yōkai', merfolk: 'Merfolk', werewolf: 'Wolves and werewolves', angel: 'Angels',
  horse: 'Horses and riders', bird: 'Birds', cat: 'Cats', snake: 'Snakes', insect: 'Insects and spiders',
  'sea creature': 'Sea creatures', king: 'Royalty', knight: 'Knights and soldiers', wizard: 'Wizards', witch: 'Witches',
  monk: 'Priests and hermits', thief: 'Thieves and pirates', portrait: 'Faces',
  castle: 'Castles and ruins', dungeon: 'Dungeons and caves', forest: 'Forests', mountain: 'Mountains', sea: 'Sea and coast',
  ship: 'Ships', village: 'Towns and taverns', landscape: 'Landscapes', temple: 'Temples and churches', interior: 'Interiors', fountain: 'Fountains', maze: 'Mazes', map: 'Maps and plans',
  battle: 'Battles', night: 'Night', winter: 'Winter', fire: 'Fire', magic: 'Magic', treasure: 'Treasure',
  machine: 'Machines', 'siege engine': 'Siege engines', airship: 'Airships and balloons', submarine: 'Divers and submarines', clock: 'Clocks and sundials',
};

// Tiles chosen by eye (8 and 24 December), where the first hit makes a poor cover: the best matches for places
// are often a page of a Hokusai picture book. A key that's gone falls back to the rule below.
export const COVERS = {
  dragon: 'C1053000213', giant: 'C1014000728', undead: 'C1042000011', demon: 'C1069000093',
  beast: 'C1053000122', fey: 'C1002000334', merfolk: 'C1064000077', werewolf: 'C1002000095',
  angel: 'C1027000902', horse: 'C1067000016', bird: 'C1062000004', cat: 'C1061000088',
  snake: 'C1032000008', insect: 'C1062000014', king: 'C1003000029', knight: 'C1067000016',
  wizard: 'C1069000236', witch: 'C1009000092', thief: 'C1078000030', portrait: 'C1062000307',
  fountain: 'C1087000202', maze: 'C1087000174', map: 'C1052000013', airship: 'C1086001033',
  submarine: 'C1086000632', 'sea creature': 'C1062000288',
  castle: 'C1002000054', dungeon: 'C1001000630', forest: 'C1010000063', mountain: 'C1020000023',
  sea: 'C1008000017', ship: 'C1020000020', village: 'C1002000047', landscape: 'C1020000480',
  temple: 'C1020000036', interior: 'C1010000065', battle: 'C1002000252', night: 'C1017000012',
  winter: 'C1002000091', fire: 'C1008000050', magic: 'C1002000226', treasure: 'C1002000144',
  machine: 'C1086000558', 'siege engine': 'C1086000089', clock: 'C1074000163',
};

// The Setting filter: where a scene is, to go with anything else ("dragons" in "forests"). It's worked
// out from titles and tags exactly as the categories are. Swamps and deserts would be here, but there
// are about ten pictures of each; taverns too, but most hits are hotels or people drinking.
export const SETTINGS = ['village', 'castle', 'temple', 'interior', 'dungeon', 'forest', 'mountain', 'sea', 'landscape'];
export const SETTING_LABELS = { ...LABELS, village: 'Towns and villages' };

// a category with fewer pictures than this has no tile (it's still found by search)
export const MIN = 6;

/** Words from the book's name don't count for browsing: every page of The Blue Fairy Book says
    "Fairy" in its title, and every plate of Arabian Nights says "Night". */
function withoutBook(text, bookWords) {
  return (text || '').split(/[\s;,]+/).filter(t => !words(t).some(w => bookWords.has(w))).join(' ');
}

// These sets' tags were made for sorting, so only those count, and in full. The Scottish captions are
// place names and "view from the South", which would put every castle under Landscapes and a sundial
// at a castle under Castles. The machine and fountain books say what they hold in their names
// ("New Theatre of Machines"), so dropping the book's words would empty their own categories.
const TAGS_ONLY = new Set([
  'scottish-castles', 'scottish-sundials', 'scottish-churches', 'wondrous-machines',
  'boeckler-fountains', 'verne-voyages', 'leonardo', 'japanese-castles', 'british-castles',
  'scottish-inventories', 'english-inventories', 'english-houses', 'british-pattern-books',
  'american-homes', 'french-farms', 'german-dutch-builders', 'russia-poland', 'india-monuments',
  'islamic-buildings', 'crusader-castles', 'roman-africa', 'medieval-france', 'china-tibet',
  'siam-sulawesi', 'cape-farmhouses', 'great-houses', 'swiss-farmhouses', 'ukrainian-churches',
  'english-earthworks', 'french-country-houses', 'mills', 'public-buildings', 'american-barns',
  'ancient-world', 'syria-jordan-iraq', 'armenia-anatolia', 'spain', 'german-monuments',
  'world-buildings', 'venetian-crete', 'irish-monuments', 'modern-buildings', 'chinese-temples',
  'silk-road', 'great-zimbabwe', 'genoa-palaces', 'dutch-forts', 'paris-town-houses',
  'egypt-persia-caucasus', 'bohemian-castles', 'paris-churches', 'dutch-buildings', 'japanese-houses',
  'old-plans', 'iraqi-houses', 'danish-palaces',
  'german-model-plans', 'schenk-sieges', 'old-city-views']);

/** A bird’s-eye view is a view from above, not a picture of a bird. */
const noBird = tags => tags.replace(/bird[’']s[- ]eye/gi, '');

/** An index over each picture's own words: title and tags, less its book's name. A floor plan goes
    under Maps and plans only: its room names (hall, kitchen, prison) would fill the categories meant
    for pictures of those places. */
export function showIndex(docs) {
  return buildIndex(docs.map(d => {
    if (d.kind === 'plan') return { title: '', tags: 'floor plan', artist: '', book: '', collection: '' };
    if (TAGS_ONLY.has(d.slug)) return { title: '', tags: noBird(d.tags), artist: '', book: '', collection: '' };
    const bw = new Set(words(d.book));
    return { title: withoutBook(d.title, bw), tags: noBird(withoutBook(d.tags, bw)), artist: '', book: '', collection: '' };
  }));
}

/** A category's pictures, as doc indexes, best first. Places and moments put wide pictures first. Within that,
    collections take turns, so four impressions of one Goya etching don't fill the top row. */
export function category(index, vocabJson, docs, term, { wide = false } = {}) {
  const hits = [...groupHits(index, vocabJson, term)];
  const w = i => (wide && docs[i].shape === 'landscape' ? 1 : 0);
  hits.sort((a, b) => w(b[0]) - w(a[0]) || b[1] - a[1] || docs[a[0]].order - docs[b[0]].order);
  const turn = new Map(), seen = new Map();
  for (const [i, sc] of hits) {
    const k = w(i) + '|' + sc + '|' + docs[i].slug;
    seen.set(k, (seen.get(k) || 0) + 1);
    turn.set(i, seen.get(k));
  }
  const pos = new Map(hits.map(([i], n) => [i, n]));
  hits.sort((a, b) => w(b[0]) - w(a[0]) || b[1] - a[1] || turn.get(a[0]) - turn.get(b[0]) || pos.get(a[0]) - pos.get(b[0]));
  return hits.map(([i]) => i);
}

/** The picture on a category's tile: a direct hit on the term if there is one, never a blurred
    one, wide for places, and the largest scan among equals; not one another tile already shows
    (exclude), unless there's nothing else. */
export function cover(index, vocabJson, docs, term, { wide = false, exclude = new Set() } = {}) {
  const all = [...groupHits(index, vocabJson, term)].filter(([i]) => !docs[i].blur);
  const hits = all.some(([i]) => !exclude.has(i)) ? all.filter(([i]) => !exclude.has(i)) : all;
  if (!hits.length) return null;
  const chosen = COVERS[term] && all.find(([i]) => docs[i].key === COVERS[term]);
  if (chosen) return chosen[0];
  const px = i => (docs[i].w || 0) * (docs[i].h || 0);
  const fit = i => (wide ? docs[i].shape === 'landscape' : docs[i].shape !== 'landscape') ? 1 : 0;
  hits.sort((a, b) => b[1] - a[1] || fit(b[0]) - fit(a[0]) || px(b[0]) - px(a[0]) || a[0] - b[0]);
  return hits[0][0];
}

/** Everything the page needs, once per visit: each category's pictures in order and its tile, and
    each picture's categories and settings. */
export function buildShows(docs, vocabJson) {
  const index = showIndex(docs), lists = new Map(), covers = new Map(), of = docs.map(() => []), used = new Set();
  for (const g of SHOWS) for (const t of g.terms) {
    const list = category(index, vocabJson, docs, t, g);
    lists.set(t, list);
    for (const i of list) of[i].push(t);
    const c = cover(index, vocabJson, docs, t, { ...g, exclude: used });
    if (c != null) { used.add(c); covers.set(t, c); }
  }
  const setting = docs.map(() => []);
  for (const t of SETTINGS) {
    // a fountain with a grotto or sea monsters is an ornament, not a cave or the sea
    for (const i of lists.get(t)) if (!of[i].includes('fountain')) setting[i].push(t);
  }
  return { lists, covers, of, setting };
}
