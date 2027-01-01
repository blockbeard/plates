// node --test tests/   (the Plans page: places, search, filters, neighbours)
import test from 'node:test';
import assert from 'node:assert/strict';
import { placesFrom, results, nearby, alike, mixed, PLANS_VERSION } from '../site/plans/places.js';

const FIELDS = ['slug', 'name', 'type', 'country', 'region', 'floors', 'from', 'to', 'plans', 'others'];
const types = [['Homes', [['house', 'Houses', 'home'], ['castle', 'Castles', 'fortress, keep, stronghold']]],
  ['Public', [['inn', 'Inns and taverns', 'tavern, public house'], ['tower', 'Towers', 'tower house, keep']]]];
function data(rows) {
  let id = 0; const pics = [];
  const pic = t => { pics.push([++id, t, 100, 80, 'v', 0]); return id; };
  return { v: PLANS_VERSION, fields: FIELDS, picFields: ['id', 'title', 'tw', 'th', 'v', 'blur'], types,
    places: rows.map(([slug, name, type, country, region, floors = [], from = 1900, n = 1, o = 0]) => [slug, name, type, country, region, floors, from, from,
      Array.from({ length: n }, (_, i) => pic(`${name}: plan ${i + 1}`)), Array.from({ length: o }, () => pic(`${name}: view`))]), pics };
}
const D = placesFrom(data([
  ['george', 'The George', 'inn', 'England', 'Kent', ['ground floor', 'basement'], 1850, 3],
  ['bell', 'The Bell', 'inn', 'England', 'Essex', ['ground floor'], 1910],
  ['krug', 'Zum Krug', 'inn', 'Germany', 'Hesse', [], 0, 1, 2],
  ['dover', 'Dover Castle', 'castle', 'England', 'Kent', ['first floor'], 1884, 5, 1],
  ['peel', 'Border Tower', 'tower', 'Scotland', 'Borders'],
  ['cot', 'Kent Cottage', 'house', 'England', 'Kent']]));
const st = (o = {}) => ({ q: '', t: '', w: '', r: '', f: '', h: '', y: '', sort: '', ...o });
const slugs = r => r.list.map(p => p.slug);

test('a plans.json from a newer build is refused', () => assert.throws(() => placesFrom({ ...data([]), v: PLANS_VERSION + 1 }), /version/));

test('search finds a place by name, kind, country, region and a kind’s other names', () => {
  assert.deepEqual(slugs(results(D, st({ q: 'george' }))), ['george']);
  assert.deepEqual(slugs(results(D, st({ q: 'inn' }))).sort(), ['bell', 'george', 'krug']);
  assert.deepEqual(slugs(results(D, st({ q: 'tavern' }))).sort(), ['bell', 'george', 'krug']);
  assert.deepEqual(slugs(results(D, st({ q: 'public house' }))).sort(), ['bell', 'george', 'krug']);
  assert.deepEqual(slugs(results(D, st({ q: 'inn kent' }))), ['george']);
  assert.deepEqual(slugs(results(D, st({ q: 'zzz' }))), []);
});

test('a search that is just a kind puts that kind first', () => {
  const E = placesFrom(data([['church', 'Church by the inn, inn yard', 'house', 'Turkey', ''], ['bell', 'The Bell', 'inn', 'England', 'Essex']]));
  for (const q of ['inn', 'Inns', 'inns and taverns']) assert.equal(slugs(results(E, st({ q })))[0], 'bell', q);
  assert.deepEqual(slugs(results(E, st({ q: 'inn', sort: 'az' }))), ['church', 'bell']);
});

test('another name leads to its kind, never back again', () => {
  assert.deepEqual(slugs(results(D, st({ q: 'keep' }))).sort(), ['dover', 'peel']);
  assert.deepEqual(slugs(results(D, st({ q: 'tower' }))), ['peel']);       // "keep" means either, "tower" doesn't
});

test('a name with enough places of its own stays with them', () => {
  const rows = [...Array.from({ length: 7 }, (_, i) => [`k${i}`, `Keep ${i}`, 'castle', 'France', '']), ['c', 'Harlech', 'castle', 'Wales', '']];
  assert.equal(results(placesFrom(data(rows)), st({ q: 'keep' })).list.length, 7);
  assert.equal(results(placesFrom(data(rows)), st({ q: 'stronghold' })).list.length, 8);
});

test('nationalities and older names find the country', () => {
  assert.deepEqual(slugs(results(D, st({ q: 'german tavern' }))), ['krug']);
  assert.deepEqual(slugs(results(D, st({ q: 'scottish tower' }))), ['peel']);
  assert.deepEqual(slugs(results(D, st({ q: 'japanese castle' }))), []);
});

test('filters narrow together, and each counts what it would give without its own choice', () => {
  const r = results(D, st({ t: 'inn', w: 'England' }));
  assert.deepEqual(slugs(r).sort(), ['bell', 'george']);
  assert.equal(r.counts.w.get('Germany'), 1);
  assert.equal(r.counts.t.get('castle'), 1);
  assert.equal(r.counts.t.get('tower'), undefined);
  assert.deepEqual(slugs(results(D, st({ f: 'basement' }))), ['george']);
  assert.deepEqual(slugs(results(D, st({ h: 'pictures' }))).sort(), ['dover', 'krug']);
  assert.deepEqual(slugs(results(D, st({ y: '1800' }))).sort(), ['dover', 'george']);
  assert.deepEqual(slugs(results(D, st({ y: '0' }))), ['krug']);
});

test('orders: by name, most plans, a fixed mix; "best match" needs a search', () => {
  assert.deepEqual(slugs(results(D, st({ sort: 'az' })))[0], 'peel');
  assert.deepEqual(slugs(results(D, st({ sort: 'most' }))).slice(0, 2), ['dover', 'george']);
  assert.equal(results(D, st({ sort: 'rel' })).sort, 'mix');
  assert.equal(results(D, st({ q: 'inn' })).sort, 'rel');
  assert.deepEqual(slugs(results(D, st())), slugs(results(D, st())));
});

test('the mix keeps every place and takes kinds and countries in turn', () => {
  const many = placesFrom(data([...Array.from({ length: 50 }, (_, i) => [`c${i}`, `Castle ${i}`, 'castle', 'Scotland', '']), ['i', 'Inn', 'inn', 'Japan', '']]));
  const out = mixed(many.places.map(p => [p, 0])).map(x => x[0].slug);
  assert.equal(new Set(out).size, 51);
  assert.ok(out.indexOf('i') < 2);
});

test('neighbours: the same region first by kind; the same kind elsewhere, never twice', () => {
  const p = D.bySlug.get('george');
  assert.deepEqual(nearby(D, p).map(x => x.slug).sort(), ['cot', 'dover']);
  assert.deepEqual(alike(D, p).map(x => x.slug).sort(), ['bell', 'krug']);
  assert.deepEqual(nearby(D, D.bySlug.get('peel')), []);
});

test('two kinds or two countries at once, and what a filter hides is counted', () => {
  assert.deepEqual(slugs(results(D, st({ t: 'castle|tower', sort: 'az' }))), ['peel', 'dover']);
  const r = results(D, st({ q: 'inn', w: 'Scotland' }));
  assert.deepEqual([r.list.length, r.found], [0, 3]);
});

test('a misspelt place offers the nearest word, only when nothing was found', () => {
  const r = results(D, st({ q: 'gorge' }));
  assert.deepEqual([r.list.length, r.maybe], [0, 'george']);
  assert.equal(results(D, st({ q: 'george' })).maybe, '');
});
