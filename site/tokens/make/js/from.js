// A picture sent to the token maker from this site: who made it and what credit it needs, taken from
// the catalogue by the picture's number. Links used to carry the credit themselves, and anyone could
// write what they liked in one; whatever a link says about it now is ignored. Pure: the tests import it.
import { creditLine, needsCredit } from '../../../js/catalogue.js';

/** The number in a picture's address (…/C1010000333.webp, whatever its size), or 0. */
export function pictureNumber(address) {
  const m = /\/C(\d{10})\.(?:webp|jpg|png)$/.exec(new URL(address).pathname);
  return m ? +m[1] : 0;
}
/** The facts a token keeps. `get` fetches a file from the catalogue as JSON; `picturesPage` is the
    Pictures page's address. Null when the catalogue has no such picture. */
export async function factsFor(id, cfg, get, picturesPage) {
  const col = cfg.collections.find(c => c.block === Math.floor(id / 1e6));
  const it = col && (await get('c/' + col.slug + '.json')).items.find(x => x.id === id);
  if (!it) return null;
  return { from: picturesPage + '?i=C' + id, credit: creditLine(it, it, { changed: true }), author: it.artist || '',
    licence: needsCredit(it) ? it.licence.name : '' };
}
