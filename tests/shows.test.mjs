// node --test tests/   (Pictures' categories)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SHOWS, TERMS, LABELS, COVERS, showIndex, category, cover, buildShows, SETTINGS, SETTING_LABELS } from '../site/pictures/js/shows.js';
import { docsFrom } from '../site/js/catalogue.js';

const vocab = JSON.parse(readFileSync(new URL('../catalogue/vocab.json', import.meta.url)));
let n = 0;
const doc = (title, book, slug, { w = 1000, h = 1400, blur = false, tags = '' } = {}) => ({
  order: n, id: n, key: 'C' + String(1000000000 + n++), title, book, slug, tags, w, h, blur,
  shape: w / h > 1.15 ? 'landscape' : w / h < 0.87 ? 'portrait' : 'square' });

test('every category is in the vocabulary, with a label', () => {
  for (const t of TERMS) {
    assert.ok(vocab.terms[t], `${t} is not in catalogue/vocab.json`);
    assert.ok(LABELS[t], `${t} has no label`);
  }
  for (const [t, key] of Object.entries(COVERS)) {
    assert.ok(TERMS.includes(t), `cover for ${t}, which has no tile`);
    assert.match(key, /^C\d{10}$/);
  }
});

test("a book's own name doesn't put its pages in a category", () => {
  n = 0;
  const docs = [doc('The Blue Fairy Book, p. 203', 'The Blue Fairy Book', 'ford'),
    doc('A fairy on a toadstool', 'The Blue Fairy Book', 'ford'),
    doc('Fairy dance', 'Postcards', 'other')];
  const ix = showIndex(docs);
  assert.deepEqual(category(ix, vocab, docs, 'fey').sort(), [2]);   // "Fairy" in the book's name drops 1 too
  const docs2 = [doc('Inferno Canto 15', "Dante's Inferno", 'dore'), doc('Out of the flames', 'Tales', 'goble')];
  assert.deepEqual(category(showIndex(docs2), vocab, docs2, 'fire'), [1]);
});

test('a floor plan goes under Maps and plans, whatever rooms it names', () => {
  n = 0;
  const docs = [{ ...doc('Cawdor Castle: plan', 'Cawdor Castle', 'c', { tags: 'floor plan; hall; prison; castle plan' }), kind: 'plan' },
    { ...doc('Cawdor Castle: view from South', 'Cawdor Castle', 'c', { tags: 'fortress; tower house' }), kind: 'illustration' }];
  const ix = showIndex(docs);
  assert.deepEqual(category(ix, vocab, docs, 'map'), [0]);
  assert.deepEqual(category(ix, vocab, docs, 'castle'), [1]);
  for (const t of ['interior', 'dungeon']) assert.deepEqual(category(ix, vocab, docs, t), []);
});

test('a book of machines keeps its machines, though its name says so', () => {
  n = 0;
  const docs = [doc('Hand mill turned by a running man', 'Böckler, New Theatre of Machines, 1661', 'wondrous-machines', { tags: 'machine; mill' }),
    doc('Maze 3', 'Mazes and knot gardens', 'boeckler-fountains', { tags: 'maze; garden; map' })];
  const ix = showIndex(docs);
  assert.deepEqual(category(ix, vocab, docs, 'machine'), [0]);
  assert.deepEqual(category(ix, vocab, docs, 'maze'), [1]);
  assert.deepEqual(category(ix, vocab, docs, 'map'), [1]);
});

test('the Scottish sets are sorted by their tags, not their captions', () => {
  n = 0;
  const docs = [doc('Cawdor Castle: view from the South', 'Cawdor Castle', 'scottish-castles', { tags: 'fortress; tower house' }),
    doc('Sundial, Drummond Castle', 'Drummond Castle', 'scottish-sundials', { tags: 'sundial; clock' })];
  const ix = showIndex(docs);
  assert.deepEqual(category(ix, vocab, docs, 'castle'), [0]);
  assert.deepEqual(category(ix, vocab, docs, 'landscape'), []);
});

test('collections take turns, and scenes put wide pictures first', () => {
  n = 0;
  const docs = [doc('Dancing giant', 'Disparates', 'goya'), doc('Dancing giant', 'Disparates', 'goya'),
    doc('Dancing giant', 'Disparates', 'goya'), doc('The giant who slept', 'Fairy Tales', 'goble'),
    doc('Giant enters', 'Blue', 'ford')];
  const ix = showIndex(docs);
  assert.deepEqual(category(ix, vocab, docs, 'giant'), [0, 3, 4, 1, 2]);
  const scenes = [doc('A castle', 'X', 'a'), doc('A castle by the sea', 'Y', 'b', { w: 2000, h: 1000 })];
  assert.deepEqual(category(showIndex(scenes), vocab, scenes, 'castle', { wide: true }), [1, 0]);
});

test('covers: never blurred, never a repeat, chosen by eye where given', () => {
  n = 0;
  const docs = [doc('A dragon bathing', 'X', 'a', { blur: true }), doc('Dragon', 'Y', 'b'), doc('Old dragon', 'Z', 'c')];
  const ix = showIndex(docs);
  assert.equal(cover(ix, vocab, docs, 'dragon'), 1);
  assert.equal(cover(ix, vocab, docs, 'dragon', { exclude: new Set([1]) }), 2);
  const castle = [doc('A castle', 'X', 'a'), { ...doc('Castle on the hill', 'Y', 'b'), key: COVERS.castle }];
  assert.equal(cover(showIndex(castle), vocab, castle, 'castle', { wide: true }), 1);
  assert.equal(cover(ix, vocab, docs, 'yokai'), null);
});

test('docsFrom reads list.json rows', () => {
  const cfg = { collections: [{ slug: 'goya', name: 'Francisco Goya' }] };
  const list = { artists: ['Francisco Goya'], books: ['Disparates'],
    rows: [[1019000028, 'Dancing Giant', 0, 0, 0, 1815, 'print', 640, 480, 4000, 3000, 0, '']] };
  const [d] = docsFrom(cfg, list);
  assert.equal(d.key, 'C1019000028');
  assert.equal(d.shape, 'landscape');
  assert.equal(d.century, 1800);
  assert.equal(d.size, 'A4');
});

test('open-licence art gets its licence credit, and the changed wording for a token', async () => {
  const { creditLine } = await import('../site/js/catalogue.js');
  const d = { title: 'Sword 2' };
  const it = { artist: 'Daniel F. Walthall', licence: { name: 'CC BY 4.0', credit: 'art by W, CC BY 4.0', changed: 'adaptations of art by W, CC BY 4.0' } };
  assert.equal(creditLine(d, it), 'Sword 2. art by W, CC BY 4.0');
  assert.equal(creditLine(d, it, { changed: true }), 'Sword 2. adaptations of art by W, CC BY 4.0');
  const tcp = { licence: { name: 'CC BY 3.0', credit: 'Art by Jeff Preston, CC BY 3.0' } };
  assert.equal(creditLine({ title: 'Troll 3' }, tcp, { changed: true }), 'Troll 3. Art by Jeff Preston, CC BY 3.0');
  assert.match(creditLine({ title: 'Goblin' }, { artist: 'Ford', year: 1900 }), /Public domain/);
  assert.match(creditLine({ title: 'Crow' }, { artist: 'Koson', year: 1900, to: 1936 }), /^Crow, Koson \(1900–1936\)\. Public domain/);
});

test('download sizes: A6 then A5 from the manifest, a small original as itself', async () => {
  const { C, downloads } = await import('../site/js/catalogue.js');
  globalThis.location ??= { href: 'https://example.test/library/' };
  C.cfg = { downloadBase: 'https://img.example.test/dl/' };
  const d = { key: 'C1001000001' };
  const two = downloads(d, { dl: { f: 'jpg', a6: [1165, 1748], a5: [1653, 2480] } });
  assert.deepEqual(two.map(f => [f.name, f.url, f.full]), [
    ['A6', 'https://img.example.test/dl/a6/C1001000001.jpg', false],
    ['A5', 'https://img.example.test/dl/a5/C1001000001.jpg', false]]);
  const one = downloads(d, { dl: { f: 'png', a6: [825, 1125], a5: null } });
  assert.deepEqual(one.map(f => [f.name, f.ext, f.full]), [['A6', '.png', true]]);
  assert.deepEqual(downloads(d, {}), []);
  const versioned = downloads(d, { dl: { f: 'jpg', a6: [1165, 1748], a5: null, v: '0a1b2c3d' } });
  assert.equal(versioned[0].url, 'https://img.example.test/dl/a6/C1001000001.jpg?v=0a1b2c3d');
});

test("image addresses carry the file's version, so a remade picture gets a new one", async () => {
  const { C, imgUrl } = await import('../site/js/catalogue.js');
  globalThis.location ??= { href: 'https://example.test/library/' };
  C.cfg = { imageBase: 'https://img.example.test/img/' };
  const cfg = { collections: [{ slug: 'goya', name: 'Francisco Goya' }] };
  const row = [1019000028, 'Dancing Giant', 0, 0, 0, 1815, 'print', 640, 480, 4000, 3000, 0, '', 'deadbeef'];
  const [d] = docsFrom(cfg, { artists: ['Francisco Goya'], books: [''], rows: [row] });
  assert.equal(imgUrl(d), 'https://img.example.test/img/C1019000028.webp?v=deadbeef');
  const [old] = docsFrom(cfg, { artists: ['Francisco Goya'], books: [''], rows: [row.slice(0, 13)] });
  assert.equal(imgUrl(old), 'https://img.example.test/img/C1019000028.webp');
});

test('buildShows: each category has its list and tile, and each picture knows its categories', () => {
  n = 0;
  const docs = [doc('A dragon and a knight', 'X', 'a'), doc('The dragon', 'Y', 'b', { blur: 1 }), doc('A teapot', 'Z', 'c')];
  const s = buildShows(docs, vocab);
  assert.deepEqual([...s.lists.get('dragon')].sort(), [0, 1]);
  assert.equal(s.covers.get('dragon'), 0);                  // never the blurred one
  assert.ok(s.of[0].includes('dragon') && s.of[0].includes('knight'));
  assert.deepEqual(s.of[2], []);
  assert.equal(new Set(TERMS).size, SHOWS.reduce((k, g) => k + g.terms.length, 0));
});

test('the settings are in the vocabulary, with labels, and leave floor plans out', () => {
  for (const t of SETTINGS) { assert.ok(vocab.terms[t], t); assert.ok(SETTING_LABELS[t], t); }
  n = 0;
  const docs = [doc('Dragon in the forest', 'Tales', 'goble'), doc('Dragon on a rock', 'Tales', 'goble'),
    doc('Grotto fountain with sea monsters', 'Fountains', 'boeckler-fountains', { tags: 'fountain; grotto; sea' }),
    { ...doc('An inn: plan', 'Inns', 'c', { tags: 'floor plan; inn; hall' }), kind: 'plan' }];
  const s = buildShows(docs, vocab);
  assert.deepEqual(s.setting, [['forest'], [], [], []]);
  assert.deepEqual(s.of[0].sort(), ['dragon', 'forest']);       // the category is still there for ?t=forest
});

test('a bird’s-eye view is not a picture of a bird', () => {
  const d = (tags, slug, i) => ({ id: i, key: 'C' + i, slug, title: 'x', book: '', tags, kind: '', shape: 'landscape', order: i });
  const docs = [d('city bird’s-eye view map', 'old-city-views', 0), d('bird’s-eye view farm', 'some-book', 1), d('bird tree', 'some-book', 2), d('bird’s nest', 'some-book', 3)];
  assert.deepEqual(category(showIndex(docs), vocab, docs, 'bird').sort(), [2, 3]);
});
