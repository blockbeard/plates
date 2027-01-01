// node --test tests/   (browsing and narrowing by tag)
import test from 'node:test';
import assert from 'node:assert/strict';
import { tagKey, buildTags, findTags, spread } from '../site/pictures/js/tags.js';
import { matchesAll } from '../site/js/filters.js';

const docs = [
  { tags: 'dog; Old man; night', slug: 'a', kind: 'illustration' },
  { tags: 'Dogs in art; dogs; castle', slug: 'b', kind: 'print' },
  { tags: 'Dogs; castle plan; Turkey', slug: 'c', kind: 'illustration' },
  { tags: '', slug: 'a', kind: 'illustration' },
  { tags: 'castle plan; night; Turkey', slug: 'd', kind: 'plan' },
];
const T = buildTags(docs);

test('one tag however it is spelled, counted once a picture', () => {
  assert.equal(tagKey('Dogs in art'), tagKey('dog'));
  assert.equal(T.n.get('dog'), 3);
  assert.deepEqual(T.of[1], ['dog', 'castle']);
  assert.deepEqual(T.of[3], []);
  assert.notEqual(tagKey('castle plan'), tagKey('castle'));
});

test('written with a small letter unless it is a name', () => {
  assert.ok(['dog', 'dogs'].includes(T.label.get('dog')));
  assert.equal(T.label.get('turkey'), 'Turkey');
});

test('found by the start of any word, what was typed first', () => {
  assert.deepEqual(findTags(T, 'cas'), ['castle plan', 'castle']);
  assert.equal(findTags(T, 'castle')[0], 'castle');
  assert.deepEqual(findTags(T, 'man'), ['old man']);
  assert.deepEqual(findTags(T, 'dogs'), ['dog']);
  assert.deepEqual(findTags(T, 'zebra'), []);
  assert.deepEqual(findTags(T, ' '), []);
  assert.deepEqual(findTags(T, 'cas', new Map([['castle', 1]])), ['castle']);   // among the results only
});

test('the front lists tags by how many collections have them, leaving out plans', () => {
  assert.equal(spread(T, docs, { least: 1 })[0], 'dog');
  assert.ok(!spread(T, docs, { least: 2 }).includes('night'));                  // its other picture is a plan
  assert.ok(!spread(T, docs, { least: 1, skip: k => k === 'dog' }).includes('dog'));
});

test('several tags narrow', () => {
  assert.ok(matchesAll('dog|night', T.of[0]));
  assert.ok(!matchesAll('dog|night', T.of[1]));
  assert.ok(matchesAll('', T.of[3]));
});
