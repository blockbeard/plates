// The Owlbear extension's sums and files: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { pickFile, gridFor, SQUARES } from '../site/owlbear/place.js';

const site = p => new URL('../site/' + p, import.meta.url);

test('the largest hosted file is used, and the thumbnail without one', () => {
  const a6 = { url: 'a6', w: 1240, h: 1748, ext: '.jpg' }, a5 = { url: 'a5', w: 1748, h: 2480, ext: '.png' }, thumb = { url: 't', w: 640, h: 900 };
  assert.deepEqual(pickFile([a6, a5], thumb), { url: 'a5', width: 1748, height: 2480, mime: 'image/png' });
  assert.equal(pickFile([a6], thumb).mime, 'image/jpeg');
  assert.deepEqual(pickFile([], thumb), { url: 't', width: 640, height: 900, mime: 'image/webp' });
});

test('a picture lands centred, so many squares on its longer side', () => {
  const g = gridFor({ width: 1000, height: 2000 }, 'PROP');
  assert.deepEqual(g.offset, { x: 500, y: 1000 });
  assert.equal(2000 / g.dpi, SQUARES.PROP);
});

test('the manifest points at files that exist, and only Owlbear may frame the page', () => {
  const m = JSON.parse(readFileSync(site('owlbear/manifest.json'))), base = 'https://plates.splatbook.app/';
  for (const u of [m.icon, m.action.icon]) assert.ok(existsSync(site(u.replace(base, ''))), u);
  assert.equal(m.action.popover, base + 'owlbear/');
  const rules = readFileSync(site('_headers'), 'utf8').split(/\n(?=\/)/);
  assert.match(rules.find(r => r.startsWith('/*\n') || r.includes('\n/*\n')), /frame-ancestors 'none'/);
  assert.match(rules.find(r => r.startsWith('/owlbear/*')), /! Content-Security-Policy\n[^]*frame-ancestors https:\/\/www\.owlbear\.rodeo https:\/\/owlbear\.rodeo\n/);
});
