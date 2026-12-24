# Plates

**Public-domain art for tabletop games**, at [plates.splatbook.app](https://plates.splatbook.app).

Old illustrations, prints and drawings that anyone may use, change and sell, with the facts to
show it. Most of them are book *plates*: illustrations printed on a page of their own. The site
has two front doors:

- **The Library**, for small publishers and anyone making a game. Search by what's in the picture
  (a search for *giant* finds trolls and ogres too), filter by collection, artist, century, shape
  and print size, and get each picture's rights facts, a credit line, A6 and A5 downloads at
  300 dpi, and a link to the full-size scan at its source.
- **The Table**, for players and GMs. Creatures and Scenes sorted by what they show, and a
  **token maker** that turns any picture, from the site or your own, into tokens with one look
  for your virtual tabletop. It runs entirely in your browser: nothing you add is uploaded.

## How the rights work

A picture is published only if, as far as we can tell, it is public domain in **both the UK and
the US**:

- **UK:** the artist died more than 70 years ago.
- **US:** first published before 1931 (the cutoff moves every 1 January).
- **A missing fact keeps a picture out, never lets one in**, with two exceptions. An undated plate
  counts as published the year its artist died; unsigned work is left out unless it's very old.
  The exceptions are J. W. Buel's *Sea and Land* (1887) and about 70 drawings lent for two surveys
  of Scottish castles and churches (1887–1897), both explained on the Rights page.
- **The scan must be free too:** released as CC0 or the Public Domain Mark, tagged public domain
  on Wikimedia Commons, or bought from a seller who allows any use. A scan offered only with
  conditions (CC BY, say) is left out even when the picture is old.
- **Open-licence modern art** (CC BY or CC BY-SA only, never non-commercial or no-changes, and
  never AI-generated) comes with the credit its licence asks for.
- **Explicit work is never published**, and nudity is blurred until clicked, and so are a few
  pictures that may upset people for other reasons.

The rules are in [`tools/rights.py`](tools/rights.py), with tests, and in plain English on the
site's [Rights page](https://plates.splatbook.app/about/rights.html). This is our reading of the
facts, not legal advice.

## Run it locally

No build step and no dependencies: plain HTML, CSS and JavaScript modules, and Python's standard
library.

```
python3 tools/fetch-data.py   # the published catalogue from the live site, into site/data/
tools/serve.sh                # http://127.0.0.1:8780/
```

The pages are then local, and the pictures load from the site's image host. The token maker
needs no catalogue at all: open http://127.0.0.1:8780/table/tokens/.

Tests:

```
node --test tests/                      # search, the Table's categories, token maker helpers
python3 -m unittest discover tests      # rights rules, export, download sizes, leak check
```

## What's where

| Path | What |
|---|---|
| `site/library/` | The Library: search, facets, picture pages |
| `site/table/` | The Table's Creatures and Scenes (`js/doors.js` holds the categories) |
| `site/table/tokens/` | The token maker: crop, borders and custom frames, restyle, paper removal, presets, PNG with the credit in its metadata, zip |
| `site/js/catalogue.js` | Loading the catalogue, image addresses, credit lines, downloads |
| `site/about/` | About, Rights and Takedown pages |
| `catalogue/collections.json` | Every published collection, with its rights facts and introduction |
| `catalogue/vocab.json` | The game vocabulary: the words that make *giant* find trolls |
| `catalogue/left-out.json`, `blur.json` | Pictures left out or blurred by eye |
| `tools/rights.py` | The UK and US rights rules |
| `tools/export.py` | Builds `site/data/` from the picture database (see below) |
| `tools/sizes.py` | The A6 and A5 downloads, made from the original scans (needs Pillow) |
| `tools/similar.py` | "Similar pictures", from image vectors (needs numpy) |
| `tools/looks.py`, `catalogue/looks.json` | Search by look: the small tables the browser uses (`site/library/js/look.js`), and descriptions of game words that have no obvious look |
| `tools/leakcheck.py` | Checks nothing private goes out with a deployment |
| `tools/queries.mjs` | Sample game searches, to see how a change to the vocabulary plays |

The catalogue itself is built by `tools/export.py` from a private picture database that also
holds collections which can't be published, so the export can't run outside it. Everything it
decides is in this repo: the rules, the collection list and the lists kept by eye.

## Contributing

Issues and pull requests are welcome. Good places to start:

- **Suggest a collection.** Open an issue with the source, the artist's dates, when it was first
  published, and the scan's licence. Books of illustrations, natural history plates, and anything
  with monsters in it are especially welcome.
- **Improve the game vocabulary.** If a search finds the wrong things, or misses the right ones,
  `catalogue/vocab.json` is usually where the fix goes. `node tools/queries.mjs` shows the effect.
- **Report a wrong fact:** a date, an artist, a title, or a picture in the wrong category.
- **The token maker** works without the catalogue, so it's the easiest part to hack on.

Keep to the house style: no build step, no dependencies, no cookies or tracking (visits are
counted only by Cloudflare's cookieless Web Analytics), and nothing a visitor makes leaves their
browser.

**Takedown requests don't go in issues.** Email **copyright@splatbook.app**, as the
[Takedown page](https://plates.splatbook.app/about/takedown.html) explains, so your details stay
private. Removals are noted, without names, in [`catalogue/takedowns.md`](catalogue/takedowns.md).

## Licences

- The pictures are public domain, apart from the open-licence packs, which are marked with their
  licence on every page.
- The code: [MIT](LICENSE).
- Everything else of ours (the catalogue, the game vocabulary, the site's own text):
  [CC0](https://creativecommons.org/publicdomain/zero/1.0/).
- The fonts, Alegreya Sans and Marcellus SC: [SIL Open Font License](site/fonts/OFL.txt).
