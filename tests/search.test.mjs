// node --test tests/   (the Library's search)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fold, stem, words, buildIndex, buildVocab, search } from '../site/pictures/js/search.js';

const vocab = buildVocab(JSON.parse(readFileSync(new URL('../catalogue/vocab.json', import.meta.url))));
const docs = [
  { title: 'Trollet som grunner', tags: 'Trolls in art', artist: 'Theodor Kittelsen', book: 'Postcards', collection: 'Theodor Kittelsen' },
  { title: 'The ogre and the boy', tags: '', artist: 'H. J. Ford', book: 'The Blue Fairy Book', collection: 'H. J. Ford' },
  { title: 'Baba Yaga', tags: 'Witches in art', artist: 'Ivan Bilibin', book: 'Vasilisa the Beautiful', collection: 'Ivan Bilibin' },
  { title: 'Kappa by the river', tags: 'Yōkai', artist: 'Katsushika Hokusai', book: '', collection: 'Katsushika Hokusai' },
  { title: 'Two wolves', tags: 'Wolves', artist: 'Gustave Doré', book: 'Fables', collection: 'Gustave Doré' },
  { title: 'A dragon', tags: 'Dragons', artist: 'H. J. Ford', book: 'The Red Fairy Book', collection: 'H. J. Ford' },
];
const index = buildIndex(docs);
const ids = r => r.hits.map(([d]) => d);

test('fold strips accents and odd letters', () => {
  assert.equal(fold('Yōkai'), 'yokai');
  assert.equal(fold('Nøkken'), 'nokken');
  assert.equal(fold('Doré'), 'dore');
});

test('stem handles plurals without mangling words', () => {
  assert.equal(stem('trolls'), 'troll');
  assert.equal(stem('fairies'), 'fairy');
  assert.equal(stem('witches'), 'witch');
  assert.equal(stem('wolves'), 'wolf');
  assert.equal(stem('elves'), 'elf');
  assert.equal(stem('thieves'), 'thief');
  assert.equal(stem('caves'), 'caves');   // not 'cav': unknown -ves words stay
  assert.equal(stem('moss'), 'moss');
  assert.equal(stem('octopus'), 'octopus');
  assert.equal(stem('ogre'), 'ogre');
});

test('words drop stop words in English, Dutch, French and German', () => {
  assert.deepEqual(words('The Trolls of the North'), ['troll', 'north']);
  assert.deepEqual(words('Le chat et la souris'), ['chat', 'souris']);
});

test('a plain word matches, and title outranks tags', () => {
  const r = search(index, null, 'troll');
  assert.deepEqual(ids(r), [0]);
  const d = search(index, null, 'dragon');
  assert.deepEqual(ids(d), [5]);
});

test('the vocabulary widens a word to its group', () => {
  const r = search(index, vocab, 'giant');                // troll and ogre are giants
  assert.deepEqual(ids(r).sort(), [0, 1]);
  assert.ok(r.widened.some(g => g.term === 'giant'));
  const w = search(index, vocab, 'witch');                // 'baba yaga' is a two-word alternative
  assert.ok(ids(w).includes(2));
});

test('a word in two groups finds both', () => {
  const r = search(index, vocab, 'kappa');
  assert.deepEqual(ids(r), [3]);
  assert.deepEqual(r.widened.map(g => g.term).sort(), ['merfolk', 'yokai']);
});

test('accents and plurals in the query', () => {
  assert.deepEqual(ids(search(index, vocab, 'yokai')), [3]);
  assert.deepEqual(ids(search(index, vocab, 'Doré wolves')), [4]);
});

test('every word must match', () => {
  assert.deepEqual(ids(search(index, vocab, 'ford dragon')), [5]);
  assert.deepEqual(ids(search(index, vocab, 'kittelsen dragon')), []);
});

test('the last word matches as a prefix while typing', () => {
  assert.deepEqual(ids(search(index, null, 'kittel')), [0]);
  assert.deepEqual(ids(search(index, null, 'kittel', { prefixLast: false })), []);
});

test('an empty query means no search', () => {
  assert.equal(search(index, vocab, '  the ').hits, null);
});

test('the shipped vocabulary is all lower case and every group has words', () => {
  const v = JSON.parse(readFileSync(new URL('../catalogue/vocab.json', import.meta.url)));
  for (const [term, info] of Object.entries(v.terms)) {
    assert.equal(term, term.toLowerCase());
    assert.ok(info.also.length > 0, term);
  }
});

test('a word reached through the vocabulary counts only in the picture\'s own words', () => {
  const ds = [
    { title: 'Page 22 illustration in English Fairy Tales', tags: '', artist: 'J', book: 'English Fairy Tales', collection: 'x' },
    { title: 'A goblin market', tags: '', artist: 'R', book: 'Poems', collection: 'x' },
    { title: 'Elves at the well', tags: '', artist: 'R', book: 'The Fairy Book', collection: 'x' },
  ];
  const ix = buildIndex(ds);
  // "goblin" widens to the fey group: the book's "Fairy" in a title doesn't count, the elves do
  assert.deepEqual(ids(search(ix, vocab, 'goblin')), [1, 2]);
  // typed directly, the book's name still matches, ahead of the goblin found through the group
  const f = ids(search(ix, vocab, 'fairy'));
  assert.deepEqual(f.slice(0, 2).sort(), [0, 2]);
  assert.equal(f[2], 1);
});

test('a phrase in the vocabulary triggers its group', () => {
  const ds = [
    { title: 'The Destruction of Leviathan', tags: '', artist: 'D', book: 'Bible', collection: 'x' },
    { title: 'He came to the great sea-serpent', tags: '', artist: 'G', book: 'Water-Babies', collection: 'x' },
    { title: 'A serpent by the sea shore', tags: '', artist: 'G', book: 'Tales', collection: 'x' },
    { title: 'A ship at sea', tags: '', artist: 'G', book: 'Tales', collection: 'x' },
  ];
  const r = search(buildIndex(ds), vocab, 'sea serpent');
  assert.ok(r.widened.some(g => g.term === 'sea serpent'));
  assert.deepEqual(ids(r).slice(0, 2), [1, 2]);       // the words themselves first
  assert.ok(ids(r).includes(0));                       // then Leviathan through the group
  assert.ok(!ids(r).includes(3));
});
