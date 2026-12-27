// Runs the plan's game queries against the exported catalogue (site/data/) the way the Library's
// search box does, and prints what each finds: the count, the vocabulary groups it widened through,
// the collections the hits come from, and the top results. A record for §10 item 7, and a quick
// check after each export.
//
//   node tools/queries.mjs [query …]        (default: the four from the plan, and a few more)
import { readFileSync } from 'node:fs';
import { docsFrom } from '../site/js/catalogue.js';
import { buildIndex, buildVocab, search } from '../site/pictures/js/search.js';

const data = p => JSON.parse(readFileSync(new URL('../site/data/' + p, import.meta.url)));
const cfg = data('config.json'), list = data('list.json'), vocabJson = data('vocab.json');
const docs = docsFrom(cfg, list), index = buildIndex(docs), vocab = buildVocab(vocabJson);

const PLAN = ['goblin', 'tavern', 'lich', 'sea serpent'];
const MORE = ['dragon', 'witch', 'skeleton', 'ghost', 'troll', 'demon', 'castle ruin', 'giant', 'mermaid', 'werewolf', 'necromancer', 'owlbear'];
const queries = process.argv.slice(2).length ? process.argv.slice(2) : [...PLAN, ...MORE];
const SHOW = Number(process.env.SHOW || 12);

console.log(`${docs.length} pictures in the export\n`);
for (const q of queries) {
  const { hits, widened } = search(index, vocab, q, { prefixLast: false });
  const n = hits ? hits.length : 0;
  const by = new Map();
  for (const [i] of hits || []) by.set(docs[i].slug, (by.get(docs[i].slug) || 0) + 1);
  const spread = [...by].sort((a, b) => b[1] - a[1]).map(([s, k]) => `${s} ${k}`).join(', ');
  console.log(`== "${q}": ${n}` + (widened.length ? `  (widened: ${widened.map(g => g.term || g.head || '?').join(', ')})` : ''));
  if (spread) console.log(`   from ${spread}`);
  for (const [i, s] of (hits || []).slice(0, SHOW)) {
    const d = docs[i];
    console.log(`   ${s.toFixed(1).padStart(5)}  ${d.key}  ${d.title.slice(0, 70)}  [${d.slug}]`);
  }
  console.log('');
}
