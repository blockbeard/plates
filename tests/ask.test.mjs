// node --test tests/   (what a typed query means)
import test from 'node:test';
import assert from 'node:assert/strict';
import { ask, artistNames, takeArtist, pickedFor, readPicked, split } from '../site/pictures/js/ask.js';
import { buildIndex, buildVocab } from '../site/pictures/js/search.js';

const R = 'Arthur Rackham', W = 'Walter Crane', F = 'H. J. Ford and others';
const docs = [
  ['Hag of the Mill', R], ['Two sisters', R, 'witch'], ['The wolf at the door', R], ['Queen Mab', R],
  ['Fish hall, The Hague', 'Ludwig Klasen', 'plan'], ['Hagar in the desert', 'Gustave Doré'], ['A crane by the river', 'Ohara Koson'], ['Crane and heron', 'Ohara Koson'],
  ['The frog prince', W], ['An old hag', F], ['Hag and cat', F], ['A hound asleep', 'Unknown artist'], ['Hell mouth', 'Unknown artist'], ['Normal school: front', 'Ludwig Klasen', 'plan'],
].map(([title, artist, tags = ''], order) => ({ id: 1000 + order, order, title, artist, tags, book: '', collection: '' }));
const index = buildIndex(docs), vocab = buildVocab({ terms: { witch: { also: ['hag'] }, bird: { also: ['crane'] } } });
const D = { docs, index, vocab, names: artistNames(docs, index, vocab), byId: new Map(docs.map(d => [d.id, d])),
  picked: readPicked({ names: { 'Green Hag': [1009, 1010], 'Sea Hag': [1005, 1009], Wolf: [1002] } }) };
const titles = r => [...r.chosen.map(id => D.byId.get(id).title), ...r.hits.map(([i]) => docs[i].title)];

test("an artist's name keeps to that artist, by surname only where it isn't a word", () => {
  const r = ask(D, null, 'rackham hag');
  assert.equal(r.artist, R);
  assert.deepEqual(titles(r).sort(), ['Hag of the Mill', 'Two sisters']);
  assert.equal(takeArtist(D.names, 'crane').docs, null);
  assert.deepEqual([...takeArtist(D.names, 'a walter crane frog').docs], [8]);
  assert.equal(takeArtist(D.names, 'unknown wolf').docs, null);
});

test("an artist's name alone, or an artist without such a picture, still finds something", () => {
  assert.equal(ask(D, null, 'rackham').hits.length, 4);
  const r = ask(D, null, 'walter crane wolf');
  assert.deepEqual([titles(r), r.artist, r.without], [['The wolf at the door'], '', ['walter', 'crane']]);
});

test('a whole word is not the start of another, and half a word still is', () => {
  assert.ok(!titles(ask(D, null, 'hag')).includes('Fish hall, The Hague'));
  assert.ok(titles(ask(D, null, 'hagu')).includes('Fish hall, The Hague'));
});

test('pictures chosen for a token come first, one creature at a time, and once only', () => {
  assert.deepEqual(pickedFor(D.picked, 'hags'), [1009, 1005, 1010]);
  assert.deepEqual(pickedFor(D.picked, 'the green hag'), [1009, 1010]);
  assert.deepEqual(pickedFor(D.picked, ''), []);
  const t = titles(ask(D, null, 'hag'));
  assert.equal(new Set(t).size, t.length);
  assert.equal(t[0], 'An old hag');
});

test('run-together names split at a creature, and only if both halves are words', () => {
  const known = w => ['hell', 'hound', 'grim', 'lock', 'owl', 'bear'].includes(w);
  assert.equal(split('hellhound', known), 'hell hound');
  assert.equal(split('grimlock', known), 'grimlock');
  assert.equal(split('zorbear', known), 'zorbear');
});

test('a word is left out only when everything together finds nothing, and the result says which', () => {
  let r = ask(D, null, 'normal wolf');
  assert.deepEqual([titles(r), r.without], [['The wolf at the door'], ['normal']]);
  r = ask(D, null, 'zorblax wolf');
  assert.deepEqual([titles(r), r.without], [['The wolf at the door'], ['zorblax']]);
  assert.deepEqual(ask(D, null, 'two sisters').without, []);
  r = ask(D, null, 'zorblax');
  assert.deepEqual([titles(r), r.without], [[], []]);
});

test('no query is no search', () => { assert.equal(ask(D, null, '  ').hits, null); });

test('a word nothing knows offers the nearest one that finds something', () => {
  const r = ask(D, null, 'hounde');
  assert.equal(r.maybe, 'hound');
  assert.equal(ask(D, null, 'hound').maybe, '');
  assert.equal(ask(D, null, 'zzyzx').maybe, '');
});
