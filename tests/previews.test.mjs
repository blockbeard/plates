// The Worker's link previews: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { wanted, tagsFor, metaHtml, placeFile } from '../worker/previews.js';

const IMG = 'https://plates-img.splatbook.app/img/';
const u = s => new URL('https://plates.splatbook.app' + s);

test('only one picture or one place gets a preview', () => {
  assert.deepEqual(wanted(u('/pictures/?i=C1072000006&q=music')), { file: '5360000', key: '1072000006', share: '/pictures/?i=C1072000006' });
  assert.equal(wanted(u('/plans/?p=a-house-at-pompeii-italy')).key, 'a-house-at-pompeii-italy');
  for (const s of ['/pictures/', '/pictures/?q=troll', '/pictures/?i=1072000006', '/pictures/?i=C10720000061', '/pictures/?i=C../../x', '/plans/', '/plans/?p=../config', '/plans/?p=A%22%3E', '/tokens/?i=C1072000006'])
    assert.equal(wanted(u(s)), null, s);
});

test('a place is looked for where tools/previews.py puts it', () => {
  // the same two are in tests/test_previews.py
  assert.equal(placeFile('a-house-at-pompeii-italy'), 36);
  assert.equal(placeFile('harlech-castle-wales'), 19);
});

test('a picture shows its image, title and line', () => {
  const t = tagsFor({ key: '1072000006', share: '/pictures/?i=C1072000006' }, ['Two musicians', 'Heinrich Aldegrever, 1538', 640, 888, 'ab']);
  assert.equal(t.title, 'Two musicians · Plates');
  assert.equal(t.set['og:url'], 'https://plates.splatbook.app/pictures/?i=C1072000006');
  assert.deepEqual(t.add[0], ['property', 'og:image', IMG + 'C1072000006.webp?v=ab']);
});

test('a place shows its first plan', () => {
  const t = tagsFor({ key: 'x', share: '/plans/?p=x' }, ['X', 'Wales. Plan', 640, 700, 'cd', 1121000038]);
  assert.equal(t.add[0][2], IMG + 'C1121000038.webp?v=cd');
});

test('a blurred picture shows words only', () => {
  const html = metaHtml(tagsFor({ key: '1', share: '/' }, ['Bather', 'Someone, 1890']).add);
  assert.ok(!html.includes('image') && !html.includes(IMG));
});

test('a title can’t break out of its tag', () => {
  assert.equal(metaHtml([['property', 'og:image:alt', '"><script>&']]), '<meta property="og:image:alt" content="&quot;&gt;&lt;script&gt;&amp;">\n');
});

test('when the row can’t be read the plain page goes out', async () => {
  for (const bad of [() => { throw new Error('down'); }, () => new Response('no', { status: 404 }), () => new Response('{'), () => new Response('{}')]) {
    const env = { ASSETS: { fetch: async r => (String(r.url || r).includes('/data/preview/') ? bad() : new Response('plain')) } };
    const r = await worker.fetch(new Request(u('/pictures/?i=C1072000006')), env);
    assert.equal(await r.text(), 'plain');
  }
});
