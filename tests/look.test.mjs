// node --test tests/   (search by look)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { makeLook, parts, lookScores, withLook, checksum, LOOK_VERSION, MOST } from '../site/pictures/js/look.js';

// Three directions: owlish, clayish, snowy. 200 pictures: 0-4 owls, 5-9 clay men, 10 an owl in snow, the rest nothing much.
const ids = Array.from({ length: 200 }, (_, i) => 1010000000 + i), dim = 3;
const pics = new Int8Array(200 * dim);
for (let i = 0; i < 200; i++) { pics[i * 3] = (i % 3) - 1; pics[i * 3 + 1] = (i % 5) - 2; pics[i * 3 + 2] = (i % 4) - 1; }
for (let i = 0; i < 5; i++) pics[i * 3] = 100 - i;
for (let i = 5; i < 10; i++) pics[i * 3 + 1] = 100 - i;
pics[30] = 90; pics[32] = 90;
const meta = { v: LOOK_VERSION, dim, n: 200, ids: checksum(ids), scale: [1, 1, 1], words: ['owl', 'clay', 'snow', '', ''], looks: { golem: [3, 4], 'snow golem': [2] } };
const words = new Int8Array([100, 0, 0, 0, 100, 0, 0, 0, 100, 0, 100, 0, 0, 90, 10]);
const look = makeLook(meta, words, pics, ids);

test('tables for another catalogue, version or size are refused', () => {
  assert.equal(makeLook(meta, words, pics, [...ids].reverse()), null);
  assert.equal(makeLook({ ...meta, v: 99 }, words, pics, ids), null);
  assert.equal(makeLook(meta, words.slice(1), pics, ids), null);
});

test('words, plurals and described game words find their rows', () => {
  assert.deepEqual(parts(look, 'an owl in the snow'), [[0], [2]]);
  assert.deepEqual(parts(look, 'Owls'), [[0]]);
  assert.deepEqual(parts(look, 'golems'), [[3, 4]]);
  assert.deepEqual(parts(look, 'snow golem'), [[2]]);          // the longest description wins
});

test('a query that is half unknown or more gives nothing', () => {
  assert.equal(parts(look, 'zorblax'), null);
  assert.equal(parts(look, 'owl zorblax'), null);
  assert.deepEqual(parts(look, 'owl snow zorblax'), [[0], [2]]);
  assert.equal(lookScores(null, 'owl'), null);
});

test('black and white are colours, never a description of people', () => {
  const l = makeLook({ ...meta, words: ['owl', 'black', 'man', '', ''] }, words, pics, ids);
  assert.deepEqual(parts(l, 'black owl'), [[1], [0]]);
  for (const q of ['black', 'black man', 'black men', 'an owl and a black man']) assert.equal(parts(l, q), null, q);
});

test('word matches come first, then look matches, with none twice', () => {
  const r = withLook(look, 'owl', [[50, 3], [2, 3], [60, 1]]);
  assert.deepEqual(r.hits.map(h => h[0]), [2, 50, 60]);         // 2 looks like an owl, 50 only says so
  assert.deepEqual(new Set(r.looked.map(h => h[0])), new Set([0, 1, 3, 4, 10]));
  assert.ok(r.looked.every(([, z], i, a) => !i || a[i - 1][1] >= z));
});

test('a phrase favours the picture with all of it', () => {
  assert.equal(withLook(look, 'owl in the snow', []).looked[0][0], 10);
});

test('without the tables the word matches are left as they were', () => {
  const hits = [[9, 2], [1, 1]];
  assert.deepEqual(withLook(null, 'owl', hits), { hits, looked: [] });
});

test('the list has an end', () => { assert.ok(withLook(look, 'golem', []).looked.length <= MOST); });

test('the checksum is the one tools/looks.py writes', () => {
  const out = execFileSync('python3', ['-c', 'import sys; sys.path.insert(0, "tools"); import looks; print(looks.checksum([1010000000, 1067000123, 5]))'],
    { cwd: new URL('..', import.meta.url) }).toString().trim();
  assert.equal(String(checksum([1010000000, 1067000123, 5])), out);
});
