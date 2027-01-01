// node --test tests/   (what the phone test changed: filters, spelling, sliders, two fingers)
import test from 'node:test';
import assert from 'node:assert/strict';
import { chosen, only, toggle, matches } from '../site/js/filters.js';
import { cameFrom, backLink } from '../site/pictures/js/back.js';
import { direction, guardSliders } from '../site/js/touch.js';
import { slips, nearest, suggest } from '../site/pictures/js/spell.js';
import { startTurn, turned, twoFingers, SLACK } from '../site/tokens/make/js/turn.js';

test('a filter holds several choices, and one choice is written as before', () => {
  assert.equal(toggle('', '1100'), '1100');
  assert.equal(toggle('1100', '1200'), '1100|1200');
  assert.equal(toggle('1100|1200', '1100'), '1200');
  assert.equal(toggle('1100', '1100'), '');
  assert.deepEqual([only('1100'), only('1100|1200'), only('')], ['1100', '', '']);
  assert.deepEqual(chosen('a|b'), ['a', 'b']);
  assert.ok(matches('a|b', ['b', 'c']) && !matches('a|b', ['c']) && !matches('a', []));
});

test('slips counts a letter added, dropped, changed or swapped', () => {
  assert.deepEqual([slips('hyena', 'hyena'), slips('hyenna', 'hyena'), slips('hiena', 'hyena'), slips('hyean', 'hyena'), slips('hyeena', 'hyena')], [0, 1, 1, 1, 1]);
  assert.ok(slips('hag', 'mountain') > 2);
});

test('the nearest word, the better used of two, and none for short or strange words', () => {
  const n = new Map([['hyena', 12], ['henna', 1], ['dragon', 900], ['wagon', 80], ['hag', 40]]);
  assert.equal(nearest('hyenna', n), 'hyena');
  assert.equal(nearest('dragn', n), 'dragon');
  assert.equal(nearest('hig', n), null);
  assert.equal(nearest('xylophone', n), null);
  assert.equal(nearest('beholder', new Map([['behold', 9]])), null);
  const known = w => n.has(w);
  assert.equal(suggest('the red draggon', w => w === 'red' || known(w), n), 'the red dragon');
  assert.equal(suggest('dragon', known, n), '');
  assert.equal(suggest('draggon xylophone', known, n), '', 'one word past help: say nothing');
});

test('a finger going up the page is scrolling; along it, sliding', () => {
  assert.deepEqual([direction(2, -3), direction(3, -40), direction(40, 6)], [null, 'scroll', 'slide']);
});

test('a slider touched by a scrolling finger goes back; one that is slid keeps its value', () => {
  const on = new Map(), root = { addEventListener: (k, f) => { on.set(k, [...(on.get(k) || []), f]); } };
  const fire = (k, e) => on.get(k)?.forEach(f => f(e)), told = [];
  const el = { value: '0', matches: () => true, dispatchEvent: e => told.push([e.type, el.value]) };
  const at = (x, y) => ({ target: el, touches: [{ clientX: x, clientY: y }] });
  guardSliders(root);
  fire('touchstart', at(100, 300)); el.value = '156'; fire('touchmove', at(102, 260));
  assert.deepEqual([el.value, told], ['0', [['input', '0']]]);
  let stopped = 0; el.value = '90'; fire('input', { target: el, stopImmediatePropagation: () => stopped++ });
  assert.deepEqual([el.value, stopped], ['0', 1]);
  fire('touchend', {});
  fire('touchstart', at(100, 300)); el.value = '20'; fire('touchmove', at(140, 303)); fire('touchend', {});
  assert.equal(el.value, '20');
  fire('touchstart', at(100, 300)); el.value = '-60'; fire('touchend', {});
  assert.equal(el.value, '-60', 'a plain tap still sets it');
});

test('two fingers turn the art, but not for the small twist in a pinch', () => {
  const t = startTurn(0);
  assert.equal(turned(t, SLACK - 1, 10), 10);
  assert.equal(turned(t, 48, 10), 50);
  const u = startTurn(170);                      // through the half circle, where the angle jumps
  turned(u, 179, 0); assert.equal(turned(u, -151, 0), 31);
  assert.equal(turned(startTurn(0), 90, 170), -108);
  assert.deepEqual(twoFingers(new Map([[1, { x: 0, y: 0 }], [2, { x: 0, y: 10 }]])), { d: 10, a: 90 });
});

test('a picture opened from Tokens or Plans goes back there', () => {
  const at = 'https://x.test/pictures/?i=C1';
  assert.deepEqual(cameFrom(at, 'https://x.test/tokens/?c=orc'), { url: 'https://x.test/tokens/?c=orc', name: 'the tokens' });
  assert.equal(cameFrom(at, 'https://x.test/plans/?p=hatra').name, 'the plan');
  assert.equal(cameFrom(at, 'https://x.test/plans/index.html').name, 'the plans');
  for (const no of ['', 'https://x.test/', 'https://x.test/tokens/make/', 'https://x.test/pictures/?q=orc', 'https://other.test/tokens/'])
    assert.equal(cameFrom(at, no), null, no);
});

test('the back link only says results when there are some', () => {
  const origin = { url: '/tokens/', name: 'the tokens' };
  assert.deepEqual(backLink({ results: true, origin, collection: 'Goya' }), { text: '← Back to the results', how: 'results' });
  assert.deepEqual(backLink({ origin, collection: 'Goya' }), { text: '← Back to the tokens', how: 'origin' });
  assert.deepEqual(backLink({ collection: 'Goya' }), { text: '← All of Goya', how: 'collection' });
  assert.equal(backLink({}).how, 'all');
});
