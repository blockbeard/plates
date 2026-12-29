// node --test tests/   (which thumbnail a grid asks for, and where a token's credit comes from)
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location ??= { href: 'https://example.test/pictures/' };
const { thumbProps, rowWidth, boxWidth } = await import('../site/js/thumbs.js');
const { pictureNumber, factsFor } = await import('../site/tokens/make/js/from.js');

const cfg = { imageBase: 'https://img.test/img/', small: { base: 'https://img.test/small/400/', h: 400 } };
const d = { key: 'C1010000333', tw: 640, th: 853, v: 'ab12' };

test('a grid picture offers the small copy and the full one', () => {
  const p = thumbProps(cfg, d, rowWidth(d));
  assert.equal(p.src, 'https://img.test/img/C1010000333.webp?v=ab12');
  assert.equal(p.srcset, 'https://img.test/small/400/C1010000333.webp?v=ab12 300w, https://img.test/img/C1010000333.webp?v=ab12 640w');
  assert.equal(p.sizes, '(max-width:860px) 98px, 143px');
  assert.deepEqual([p.width, p.height], [640, 853]);
});
test('no small copy: a low picture, or an export without them', () => {
  assert.equal(thumbProps(cfg, { ...d, tw: 960, th: 400 }, '100px').srcset, undefined);
  assert.equal(thumbProps({ imageBase: '/img/' }, d, '100px').srcset, undefined);
  assert.equal(thumbProps({ imageBase: '/img/' }, d, '100px').src, 'https://example.test/img/C1010000333.webp?v=ab12');
});
test('widths in a 4:3 box, covering it or whole inside it', () => {
  assert.equal(boxWidth({ tw: 300, th: 400 }, { vw: 44, px: 170, cover: true }), '(max-width:760px) 44vw, 170px');
  assert.equal(boxWidth({ tw: 800, th: 400 }, { vw: 44, px: 170, cover: true }), '(max-width:760px) 66vw, 255px');
  assert.equal(boxWidth({ tw: 400, th: 400 }, { vw: 40, px: 220, pad: 10 }), '(max-width:760px) 30vw, 150px');
});
test("a picture's number, from its address and nothing else", () => {
  assert.equal(pictureNumber('https://img.test/img/C1010000333.webp?v=1'), 1010000333);
  assert.equal(pictureNumber('https://img.test/dl/a6/C1010000333.jpg'), 1010000333);
  assert.equal(pictureNumber('https://img.test/img/other.webp?x=/C1010000333.webp'), 0);
  assert.equal(pictureNumber('https://img.test/favicon.svg'), 0);
});
test("a token's facts come from the catalogue; a number it doesn't have gives none", async () => {
  const licence = { name: 'CC BY 4.0', credit: 'Art by {artist}.', required: true };
  const files = { 'c/ford.json': { items: [{ id: 1010000333, title: 'Troll', artist: 'H. J. Ford', year: 1900, source: 'https://archive.org/x' }] },
    'c/pack.json': { items: [{ id: 1072000001, title: 'Orc', artist: 'A. Artist', licence }] } };
  const c = { collections: [{ slug: 'ford', block: 1010 }, { slug: 'pack', block: 1072 }] };
  const get = async f => files[f];
  assert.deepEqual(await factsFor(1010000333, c, get, 'https://x.test/pictures/'), { from: 'https://x.test/pictures/?i=C1010000333',
    credit: 'Troll, H. J. Ford (1900). Public domain; scan via the Internet Archive.', author: 'H. J. Ford', licence: '' });
  assert.deepEqual(await factsFor(1072000001, c, get, 'https://x.test/pictures/'), { from: 'https://x.test/pictures/?i=C1072000001',
    credit: 'Orc. Art by A. Artist.', author: 'A. Artist', licence: 'CC BY 4.0' });
  assert.equal(await factsFor(1010000999, c, get, 'x'), null);
  assert.equal(await factsFor(1099000001, c, get, 'x'), null);
});
