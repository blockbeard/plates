// The ready-made sets: finding creatures, their file names and credits. Pure: the tests import it.
import { fold } from '../../pictures/js/search.js';
import { creditLine, needsCredit, creditNotice } from '../../js/catalogue.js';

export const TOKENS_VERSION = 1;

/** tokens.json (tools/tokens.py) with each creature's search text and picture facts in place. */
export function readTokens(j) {
  if (j.v > TOKENS_VERSION) throw new Error(`tokens.json version ${j.v}: this page knows ${TOKENS_VERSION}`);
  const pic = p => {
    const f = j.pictures[p.i];
    return { ...p, key: 'C' + p.i, title: f.title, it: { ...f, artist: f.artist || '', source: f.source || '', licence: f.licence != null ? j.licences[f.licence] : null } };
  };
  return { sets: j.sets, types: j.types, creatures: j.creatures.map(c => ({ ...c, id: slug(c.name),
    pics: c.pics.map(pic), find: [c.name, ...(c.also || [])].map(fold) })) };
}
export const slug = name => fold(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The creatures of a set that match: every word typed starts a word of one of its names
    ("adult black" finds Black Dragon). `elsewhere` counts matches only the other sets have. */
export function findCreatures(all, { set, q = '', type = '' }) {
  const want = fold(q).split(/[^a-z0-9]+/).filter(Boolean);
  const hit = c => (!type || c.type === type) &&
    (!want.length || c.find.some(n => { const ws = n.split(/[^a-z0-9]+/); return want.every(w => ws.some(x => x.startsWith(w))); }));
  const list = all.filter(c => c.sets.includes(set) && hit(c));
  // a name that starts with what was typed comes first ("rat" before "Wererat's" other names)
  if (want.length) list.sort((a, b) => first(b, want) - first(a, want));
  return { list, elsewhere: list.length ? 0 : all.filter(c => !c.sets.includes(set) && hit(c)).length };
}
const first = (c, want) => (c.find[0].startsWith(want[0]) ? 1 : 0);

/** The list as [type, creatures] pairs, in the order of `types`, keeping the list's own order in each. */
export const byType = (list, types) => types.map(t => [t, list.filter(c => c.type === t)]).filter(([, l]) => l.length);

/** The crop, as the token maker's address wants it. Ours is a radius as a fraction of the
    picture's shorter side; the maker's zoom 1 is a circle that just fits, radius a half. A turned token adds its degrees. */
export const makerCrop = ([x, y, r, turn]) => [x, y, +(0.5 / r).toFixed(3), ...(turn ? [turn] : [])].join(',');

export const credit = p => creditLine(p, p.it, { changed: true });
export { needsCredit, creditNotice };

/** Credits.txt, for a download: the SRD's own credit if any name comes from it, then each picture. */
export function creditsText(chosen, sets, page) {
  const srd = chosen.some(c => c.creature.sets.includes('5e')) && sets.find(s => s.key === '5e')?.credit;
  return [`Tokens from Plates, ${page}`, '',
    'The pictures are public domain in the UK and the US as far as we can tell (check your own country),',
    'or were given away by their artists. Where a line says "credit required", keep its credit with the token.', '',
    ...chosen.map(({ creature, pic }) => `${creature.name}: ${credit(pic)}${needsCredit(pic.it) ? ` [credit required: ${pic.it.licence.name}]` : ''}`),
    ...(srd ? ['', 'Creature names:', srd] : []), ''].join('\r\n');
}
