// The Library and the Table became Pictures and Tokens (December 2026). Their addresses are inside
// tokens people have already made, so they send visitors on for good, to the same picture, search,
// category or token.
export function newAddress(path, query) {
  const p = new URLSearchParams(query);
  if (/\/table\/tokens(\/|\/index\.html)?$/.test(path)) return ['tokens/make/', p];
  if (/\/table(\/|\/index\.html)?$/.test(path)) p.delete('door');      // Creatures and Scenes are on the front
  return ['pictures/', p];
}
if (typeof document !== 'undefined') {
  const a = document.getElementById('to'), base = new URL('../', import.meta.url);      // the site's root
  const [path, q] = newAddress(location.pathname, location.search), s = q.toString();
  a.href = new URL(path, base).href + (s ? '?' + s : '') + location.hash;
  location.replace(a.href);
}
