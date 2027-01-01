// Where a picture's back link goes when it wasn't opened from results: the page it was opened from
// (Tokens or Plans), or else the picture's own collection.

/** The Tokens or Plans page a visitor followed a link from, as { url, name }, or null.
    `here` is this page's address, `from` the browser's referrer. */
export function cameFrom(here, from) {
  let u; try { u = new URL(from); } catch { return null; }
  const at = new URL(here), root = new URL('..', at).pathname;
  if (u.origin !== at.origin || !u.pathname.startsWith(root)) return null;
  const page = u.pathname.slice(root.length).replace(/(index\.html)?$/, '');
  const name = page === 'tokens/' ? 'the tokens' : page === 'plans/' ? (u.searchParams.get('p') ? 'the plan' : 'the plans') : '';
  return name ? { url: u.href, name } : null;
}

/** What the link says and does: { text, how }. how: 'results' (the address holds a search or a
    filter), 'origin' (back to Tokens or Plans), 'collection', or 'all' (nothing else to go on). */
export function backLink({ results, origin, collection }) {
  if (results) return { text: '← Back to the results', how: 'results' };
  if (origin) return { text: `← Back to ${origin.name}`, how: 'origin' };
  if (collection) return { text: `← All of ${collection}`, how: 'collection' };
  return { text: '← All pictures', how: 'all' };
}
