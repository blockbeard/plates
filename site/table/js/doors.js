// The Table's two front doors (plan §6.1): Creatures and Scenes, each a set of categories, and each
// category one group of the game vocabulary (catalogue/vocab.json). Pure: the node tests import it.
import { buildIndex, groupHits, words } from '../../library/js/search.js';

export const DOORS = [
  { key: 'creatures', name: 'Creatures', blurb: 'Monsters, beasts and people: faces for NPCs and art for tokens.',
    rows: [
      { name: 'Monsters and spirits', terms: ['dragon', 'giant', 'undead', 'demon', 'beast', 'fey', 'yokai', 'merfolk', 'werewolf', 'angel'] },
      { name: 'Animals', terms: ['horse', 'bird', 'cat', 'snake', 'insect', 'sea creature'] },
      { name: 'People', terms: ['king', 'knight', 'wizard', 'witch', 'monk', 'thief', 'portrait'] },
    ] },
  { key: 'scenes', name: 'Scenes', blurb: 'Places and moments to show at the table. Wide pictures come first, for screens.',
    landscapeFirst: true,
    rows: [
      { name: 'Places', terms: ['castle', 'dungeon', 'forest', 'mountain', 'sea', 'ship', 'village', 'landscape', 'temple', 'interior', 'fountain', 'maze', 'map'] },
      { name: 'Moments', terms: ['battle', 'night', 'winter', 'fire', 'magic', 'treasure'] },
      { name: 'Machines', terms: ['machine', 'siege engine', 'airship', 'submarine', 'clock'] },
    ] },
];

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

// Tiles chosen by eye (8 December), where the first hit makes a poor cover: Scenes' best matches
// are often a page of a Hokusai picture book. A key that's gone falls back to the rule below.
export const COVERS = {
  castle: 'C1002000054', dungeon: 'C1001000630', forest: 'C1010000063', mountain: 'C1020000023',
  sea: 'C1008000017', ship: 'C1020000020', village: 'C1002000047', landscape: 'C1020000480',
  temple: 'C1020000036', interior: 'C1010000065', battle: 'C1002000252', night: 'C1017000012',
  winter: 'C1002000091', fire: 'C1008000050', magic: 'C1002000226', treasure: 'C1002000144',
  machine: 'C1086000558', 'siege engine': 'C1086000089', clock: 'C1074000163',
};

// a category with fewer pictures than this isn't offered (it's still found by search)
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
const TAGS_ONLY = new Set(['scottish-castles', 'scottish-sundials', 'scottish-churches', 'wondrous-machines', 'boeckler-fountains', 'verne-voyages', 'leonardo']);

/** An index over each picture's own words: title and tags, less its book's name. A floor plan goes
    under Maps and plans only: its room names (hall, kitchen, prison) would fill the categories meant
    for pictures of those places. */
export function doorIndex(docs) {
  return buildIndex(docs.map(d => {
    if (d.kind === 'plan') return { title: '', tags: 'floor plan', artist: '', book: '', collection: '' };
    if (TAGS_ONLY.has(d.slug)) return { title: '', tags: d.tags, artist: '', book: '', collection: '' };
    const bw = new Set(words(d.book));
    return { title: withoutBook(d.title, bw), tags: withoutBook(d.tags, bw), artist: '', book: '', collection: '' };
  }));
}

/** A category's pictures, as doc indexes, best first. Scenes put wide pictures first. Within that,
    collections take turns, so four impressions of one Goya etching don't fill the top row. */
export function category(index, vocabJson, docs, term, { landscapeFirst = false } = {}) {
  const hits = [...groupHits(index, vocabJson, term)];
  const wide = i => (landscapeFirst && docs[i].shape === 'landscape' ? 1 : 0);
  hits.sort((a, b) => wide(b[0]) - wide(a[0]) || b[1] - a[1] || docs[a[0]].order - docs[b[0]].order);
  const turn = new Map(), seen = new Map();
  for (const [i, sc] of hits) {
    const k = wide(i) + '|' + sc + '|' + docs[i].slug;
    seen.set(k, (seen.get(k) || 0) + 1);
    turn.set(i, seen.get(k));
  }
  const pos = new Map(hits.map(([i], n) => [i, n]));
  hits.sort((a, b) => wide(b[0]) - wide(a[0]) || b[1] - a[1] || turn.get(a[0]) - turn.get(b[0]) || pos.get(a[0]) - pos.get(b[0]));
  return hits.map(([i]) => i);
}

/** The picture on a category's tile: a direct hit on the term if there is one, never a blurred
    one, wide for scenes, and the largest scan among equals; not one another tile already shows
    (exclude), unless there's nothing else. */
export function cover(index, vocabJson, docs, term, { landscapeFirst = false, exclude = new Set() } = {}) {
  const all = [...groupHits(index, vocabJson, term)].filter(([i]) => !docs[i].blur);
  const hits = all.some(([i]) => !exclude.has(i)) ? all.filter(([i]) => !exclude.has(i)) : all;
  if (!hits.length) return null;
  const chosen = COVERS[term] && all.find(([i]) => docs[i].key === COVERS[term]);
  if (chosen) return chosen[0];
  const px = i => (docs[i].w || 0) * (docs[i].h || 0);
  const fit = i => (landscapeFirst ? docs[i].shape === 'landscape' : docs[i].shape !== 'landscape') ? 1 : 0;
  hits.sort((a, b) => b[1] - a[1] || fit(b[0]) - fit(a[0]) || px(b[0]) - px(a[0]) || a[0] - b[0]);
  return hits[0][0];
}
