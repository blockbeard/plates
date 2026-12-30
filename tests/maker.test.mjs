// node --test tests/   (the token maker's pure parts)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { restyle, removePaper, outline, levelsRange, hexRgb, lum } from '../site/tokens/make/js/pixels.js';
import { findHole } from '../site/tokens/make/js/frames.js';
import { makeZip, crc32, uniqueNames } from '../site/tokens/make/js/zip.js';
import { trayCredits } from '../site/tokens/make/js/files.js';
import { normaliseStyle, readPresetFile, presetFile, SHIPPED, shippedStyle, sameStyle, DEFAULT_STYLE, PALETTES, customStyle, isColour } from '../site/tokens/make/js/presets.js';

const img = (w, h, f) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(f(x, y), (y * w + x) * 4);
  return { data, width: w, height: h };
};
const px = (im, x, y) => [...im.data.slice((y * im.width + x) * 4, (y * im.width + x) * 4 + 4)];
const base = normaliseStyle({}).restyle;

test('hexRgb', () => {
  assert.deepEqual(hexRgb('#c9a556'), [201, 165, 86]);
  assert.deepEqual(hexRgb('nonsense'), [0, 0, 0]);
});

test('levels stretch a faded image to full range', () => {
  const im = img(10, 10, (x) => [100 + x * 5, 100 + x * 5, 100 + x * 5, 255]);
  assert.deepEqual(levelsRange(im.data), [100, 145]);
  restyle(im, { ...base, levels: 1 });
  assert.equal(px(im, 0, 0)[0], 0);
  assert.equal(px(im, 9, 0)[0], 255);
});

test('transparent pixels are left alone by the restyle', () => {
  const im = img(2, 1, (x) => (x ? [10, 20, 30, 0] : [10, 20, 30, 255]));
  restyle(im, { ...base, map: 'mono', grain: 1, contrast: 0.5 });
  assert.deepEqual(px(im, 1, 0), [10, 20, 30, 0]);
});

test('duotone maps dark to dark and light to light', () => {
  const im = img(2, 1, (x) => (x ? [255, 255, 255, 255] : [0, 0, 0, 255]));
  restyle(im, { ...base, map: 'duo', dark: '#102030', light: '#f0e0d0' });
  assert.deepEqual(px(im, 0, 0).slice(0, 3), [16, 32, 48]);
  assert.deepEqual(px(im, 1, 0).slice(0, 3), [240, 224, 208]);
});

test('ink makes two colours', () => {
  const im = img(3, 1, (x) => [x * 120, x * 120, x * 120, 255]);
  restyle(im, { ...base, ink: 0.5, inkDark: '#000000', inkLight: '#ffffff' });
  assert.deepEqual([px(im, 0, 0)[0], px(im, 1, 0)[0], px(im, 2, 0)[0]], [0, 0, 255]);
});

test('saturation below zero greys out, above zero lifts faint colour more than strong', () => {
  const grey = img(1, 1, () => [200, 100, 50, 255]);
  restyle(grey, { ...base, saturation: -1 });
  const [r, g, b] = px(grey, 0, 0);
  assert.ok(Math.abs(r - g) <= 1 && Math.abs(g - b) <= 1);
  const faint = img(1, 1, () => [130, 120, 120, 255]), strong = img(1, 1, () => [250, 10, 10, 255]);
  restyle(faint, { ...base, saturation: 1 }); restyle(strong, { ...base, saturation: 1 });
  assert.ok(px(faint, 0, 0)[0] - px(faint, 0, 0)[1] > 20);
});

test('grain is the same every time for the same seed', () => {
  const a = img(4, 4, () => [128, 128, 128, 255]), b = img(4, 4, () => [128, 128, 128, 255]);
  restyle(a, { ...base, grain: 1 }, 7); restyle(b, { ...base, grain: 1 }, 7);
  assert.deepEqual(a.data, b.data);
});

test('remove paper clears edge-joined white but keeps white inside the figure', () => {
  // white page, a black ring from 3 to 6 px out, white again inside it
  const im = img(20, 20, (x, y) => {
    const d = Math.hypot(x - 9.5, y - 9.5);
    return d >= 3 && d <= 6 ? [0, 0, 0, 255] : [250, 248, 240, 255];
  });
  removePaper(im, 0.86);
  assert.equal(px(im, 0, 0)[3], 0, 'corner paper removed');
  assert.equal(px(im, 9, 9)[3], 255, 'white inside the ring kept');
  assert.equal(px(im, 9, 5)[3], 255, 'ink kept');
});

test('remove paper leaves coloured light areas (not paper)', () => {
  const im = img(4, 4, () => [255, 220, 120, 255]);
  removePaper(im, 0.7);
  assert.equal(px(im, 0, 0)[3], 255);
});

test('outline paints round a cut-out figure only', () => {
  const im = img(11, 11, (x, y) => (x >= 4 && x <= 6 && y >= 4 && y <= 6 ? [200, 0, 0, 255] : [0, 0, 0, 0]));
  outline(im, 2, '#00ff00');
  assert.deepEqual(px(im, 5, 5), [200, 0, 0, 255], 'figure unchanged');
  assert.deepEqual(px(im, 2, 5), [0, 255, 0, 255], 'two pixels out is outline');
  assert.equal(px(im, 0, 0)[3], 0, 'far corner still clear');
});

test('findHole measures a ring frame', () => {
  const w = 200, h = 200, a = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = Math.hypot(x - 99.5, y - 99.5) >= 80 ? 255 : 0;
  const hole = findHole(a, w, h);
  assert.ok(Math.abs(hole - 0.8) < 0.02, String(hole));
  const solid = new Uint8Array(w * h).fill(255);
  assert.equal(findHole(solid, w, h), null);
});

test('zip: python can read what makeZip writes', () => {
  const files = [{ name: 'Goblin.png', data: new Uint8Array([1, 2, 3]) }, { name: 'Ogre ünd.png', data: new TextEncoder().encode('hello') }];
  const dir = mkdtempSync(join(tmpdir(), 'zip-')), path = join(dir, 't.zip');
  writeFileSync(path, makeZip(files));
  const out = execFileSync('python3', ['-I', '-c',
    'import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print("|".join(n+":"+str(len(z.read(n))) for n in z.namelist()))', path]).toString().trim();
  assert.equal(out, 'Goblin.png:3|Ogre ünd.png:5');
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('uniqueNames', () => {
  assert.deepEqual(uniqueNames(['a.png', 'A.png', 'b.png', 'a.png']), ['a.png', 'A 2.png', 'b.png', 'a 3.png']);
});

test('normaliseStyle repairs anything', () => {
  const s = normaliseStyle({ shape: 'hex', border: { width: 999, colour: 'red' }, restyle: { posterize: 7, map: 'x' }, size: 13 });
  assert.equal(s.shape, 'circle');
  assert.equal(s.border.width, 25);
  assert.equal(s.border.colour, DEFAULT_STYLE.border.colour);
  assert.equal(s.restyle.posterize, 0);
  assert.equal(s.restyle.map, 'none');
  assert.equal(s.size, 400);
  assert.deepEqual(normaliseStyle(null), normaliseStyle({}));
});

test('shipped presets are all valid and distinct', () => {
  const styles = SHIPPED.map(shippedStyle);
  assert.equal(new Set(styles.map(s => JSON.stringify(s))).size, SHIPPED.length);
  assert.ok(sameStyle(styles[0], DEFAULT_STYLE));
});

test('preset files round-trip and reject junk', () => {
  const frame = { name: 'Crystal', image: 'data:image/png;base64,iVBORw0KGgo=' };
  const f = presetFile('Drakkenheim', { border: { style: 'double' } }, frame);
  const back = readPresetFile(JSON.stringify(f));
  assert.equal(back.name, 'Drakkenheim');
  assert.equal(back.style.border.style, 'double');
  assert.equal(back.frame.image, frame.image);
  assert.throws(() => readPresetFile('{'), /not JSON/);
  assert.throws(() => readPresetFile('{"format":"other"}'), /isn’t a token preset/);
  assert.throws(() => readPresetFile(JSON.stringify({ ...f, frame: { image: 'javascript:alert(1)' } })), /frame image/);
});

import { withText, tokenText } from '../site/tokens/make/js/pngmeta.js';

// A 1 × 1 PNG, and a reader for its chunks.
const ONE_PX = Uint8Array.from(Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
function chunks(png) {
  const dv = new DataView(png.buffer, png.byteOffset), out = [];
  for (let o = 8; o < png.length;) {
    const n = dv.getUint32(o), type = new TextDecoder().decode(png.subarray(o + 4, o + 8));
    const data = png.subarray(o + 8, o + 8 + n);
    out.push({ type, data, crcOk: dv.getUint32(o + 8 + n) === crc32(png.subarray(o + 4, o + 8 + n)) });
    o += 12 + n;
  }
  return out;
}

test('PNG text goes in after IHDR, UTF-8, with good CRCs, and the picture is untouched', () => {
  const out = withText(ONE_PX, [['Title', 'Ruines d’un burg'], ['Author', ''], ['Source', 'https://x/?i=C1']]);
  const cs = chunks(out);
  assert.deepEqual(cs.map(c => c.type), ['IHDR', 'iTXt', 'iTXt', 'IDAT', 'IEND']);   // empty Author skipped
  assert.ok(cs.every(c => c.crcOk));
  const t = cs[1].data, k = t.indexOf(0);
  assert.equal(new TextDecoder().decode(t.subarray(0, k)), 'Title');
  assert.equal(new TextDecoder().decode(t.subarray(k + 5)), 'Ruines d’un burg');
  assert.deepEqual(chunks(ONE_PX).map(c => [...c.data]), cs.filter(c => c.type !== 'iTXt').map(c => [...c.data]));
});

test('only tokens from the Library carry text', () => {
  assert.deepEqual(tokenText({ name: 'My orc' }), []);
  const t = tokenText({ name: 'Goblin', author: 'Ford', credit: 'Goblin, Ford. Public domain.', from: 'https://x/?i=C1' });
  assert.deepEqual(t.map(e => e[0]), ['Title', 'Author', 'Description', 'Copyright', 'Source']);
  assert.match(t[3][1], /^Public domain/);
  const cc = tokenText({ name: 'Sword 2', credit: 'Sword 2. This work features adaptations…', licence: 'CC BY 4.0', from: 'https://x/?i=C2' });
  assert.equal(cc[3][1], 'CC BY 4.0: credit required (see Description).');
});
test('five looks for the ready-made sets, and palettes that survive being tidied', () => {
  assert.deepEqual(SHIPPED.filter(p => p.note).map(p => p.name), ['Original art', 'Vivid', 'Black and white', 'Ink and bone', 'Woodcut']);
  for (const p of PALETTES) {
    assert.ok([p.dark, p.mid, p.light, p.ring].every(isColour), p.name);
    const s = shippedStyle({ style: customStyle(p) });
    assert.deepEqual([s.restyle.dark, s.restyle.mid, s.restyle.light, s.border.innerColour], [p.dark, p.mid, p.light, p.ring]);
  }
  assert.ok(!isColour('red') && !isColour('#12345') && !isColour(null));
});
test('a tray saved together carries the credits it owes', () => {
  assert.equal(trayCredits([{ name: 'Mine', credit: '' }]), '');
  const t = trayCredits([{ name: 'Mine' }, { name: 'Rat', credit: 'A rat. Public domain.' }, { name: 'Elf', credit: 'Art by X.', licence: 'CC BY 4.0' }]);
  assert.match(t, /Rat: A rat\. Public domain\.\r\n/); assert.match(t, /Elf: Art by X\. \[credit required: CC BY 4\.0\]/); assert.doesNotMatch(t, /Mine/);
});
