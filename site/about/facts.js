// The dates move every New Year's Day, so take them from the catalogue the export built:
// UK, artist died before (rights year − 70); US, published before (rights year − 95); with no death
// date, born by (rights year − 170), or with no dates at all, made by (rights year − 150).
try {
  const cfg = await (await fetch('../data/config.json')).json(), y = cfg.rightsYear;
  const nf = new Intl.NumberFormat('en-GB');
  const val = { uk: y - 70, us: y - 95, born: y - 170, made: y - 150, year: y, count: nf.format(cfg.count), collections: cfg.collections.length };
  for (const el of document.querySelectorAll('[data-fact]')) {
    if (el.dataset.fact in val) el.textContent = val[el.dataset.fact];
  }
} catch { /* the page's own figures stand */ }
