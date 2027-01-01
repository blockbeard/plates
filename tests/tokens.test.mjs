// node --test tests/   (the ready-made token sets, and old addresses)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readTokens, findCreatures, byType, makerCrop, creditsText, slug } from '../site/tokens/js/sets.js';
import { newAddress } from '../site/js/moved.js';

globalThis.location ??= { href: 'https://example.test/tokens/' };
const list = JSON.parse(readFileSync(new URL('../catalogue/creatures.json', import.meta.url)));
const pictures = { 1: { title: 'A rat', artist: 'A. Artist', year: 1850, source: 'https://archive.org/x' }, 2: { title: 'A new dragon', licence: 0 } };
const made = () => readTokens({ v: 1, pictures, licences: [{ name: 'CC BY 4.0', url: 'u', credit: 'Art by {artist}.', required: true }], sets: list.sets, types: list.types, creatures: [
  { name: 'Black Dragon', type: 'Dragon', sets: ['5e', 'old'], also: ['Adult Black Dragon'], pics: [{ i: 2, f: 'a', c: [.5, .4, .25] }] },
  { name: 'Wererat', type: 'Monstrosity', sets: ['5e'], pics: [{ i: 1, f: 'b', c: [.5, .5, .5] }] },
  { name: 'Giant Rat', type: 'Beast', sets: ['5e'], pics: [{ i: 1, f: 'b', c: [.5, .5, .5] }] },
  { name: 'Rat', type: 'Beast', sets: ['5e'], pics: [{ i: 1, f: 'b', c: [.5, .5, .5] }] },
  { name: 'Yellow Mould', type: 'Ooze', sets: ['old'], pics: [{ i: 1, f: 'b', c: [.5, .5, .5] }] }] });
const names = r => r.list.map(c => c.name);

test('a name is found by the start of its words, and by its other names', () => {
  const all = made().creatures;
  assert.deepEqual(names(findCreatures(all, { set: '5e', q: 'rat' })), ['Rat', 'Giant Rat']);
  assert.deepEqual(names(findCreatures(all, { set: '5e', q: 'adult black' })), ['Black Dragon']);
  assert.deepEqual(names(findCreatures(all, { set: '5e', type: 'Beast' })), ['Giant Rat', 'Rat']);
});
test('nothing here, but the other set has it', () => {
  const all = made().creatures;
  assert.deepEqual(findCreatures(all, { set: '5e', q: 'mould' }), { list: [], elsewhere: 1 });
  assert.deepEqual(findCreatures(all, { set: 'old', q: 'wererat' }), { list: [], elsewhere: 1 });
});
test('the crop carries over to the token maker', () => {
  assert.equal(makerCrop([.5, .4, .25]), '0.5,0.4,2');
  assert.equal(makerCrop([.5, .5, .5]), '0.5,0.5,1');
  assert.equal(makerCrop([.7, .5, .5, -90]), '0.7,0.5,1,-90');      // a token turned on its side
  assert.equal(makerCrop([.5, .5, .5, 0, [35, 215]]), '0.5,0.5,1');   // contrast stays with the token
});
test('Credits.txt has each picture, what a licence asks for, and the SRD only when its names are used', () => {
  const t = made(), pick = n => { const c = t.creatures.find(x => x.name === n); return { creature: c, pic: c.pics[0] }; };
  const both = creditsText([pick('Rat'), pick('Black Dragon')], t.sets, 'https://plates.example/tokens/');
  assert.match(both, /Rat: A rat, A\. Artist \(1850\)/);
  assert.match(both, /Black Dragon: .*\[credit required: CC BY 4\.0\]/);
  assert.match(both, /System Reference Document 5\.2\.1/);
  assert.doesNotMatch(creditsText([pick('Yellow Mould')], t.sets, 'x'), /System Reference/);
});
test('creatures.json: names give different files and ids, and the SRD credit is word for word', () => {
  const ids = list.creatures.map(c => slug(c.name));
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(list.sets[0].credit, 'This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.');
  assert.equal(list.creatures.filter(c => c.sets.includes('5e')).length, 286);
});
test('old addresses go to the same place under the new names', () => {
  const go = (p, q) => { const [to, s] = newAddress(p, q); return to + (String(s) ? '?' + s : ''); };
  assert.equal(go('/library/', '?i=C1010000333'), 'pictures/?i=C1010000333');
  assert.equal(go('/library/', '?q=troll&c=kittelsen'), 'pictures/?q=troll&c=kittelsen');
  assert.equal(go('/table/', '?t=dragon'), 'pictures/?t=dragon');
  assert.equal(go('/table/', '?door=scenes'), 'pictures/');
  assert.equal(go('/table', ''), 'pictures/');
  assert.equal(go('/table/tokens/', '?src=x&name=y'), 'tokens/make/?src=x&name=y');
  assert.equal(go('/table/tokens', ''), 'tokens/make/');
});
test('sorted by type: the types in order, the names still in theirs, empty types left out', () => {
  const t = made(), { list } = findCreatures(t.creatures, { set: '5e' });
  assert.deepEqual(byType(list, t.types).map(([k, l]) => [k, l.map(c => c.name)]),
    [['Beast', ['Giant Rat', 'Rat']], ['Dragon', ['Black Dragon']], ['Monstrosity', ['Wererat']]]);
});
test('every creature has one of the listed types, so none is lost when sorted', () => {
  assert.deepEqual(list.creatures.filter(c => !list.types.includes(c.type)).map(c => c.name), []);
});
