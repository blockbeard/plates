#!/usr/bin/env python3
"""Export the public catalogue from apelles's catalogue.sqlite into site/data/.

    python3 tools/export.py [--db PATH] [--thumbs DIR] [--year 2026]

Reads only; stdlib only, but for numpy in tools/similar.py. What leaves:

  - only collections listed in catalogue/collections.json (so a private one never does)
  - only images public domain in both the UK and the US (tools/rights.py), with a free scan, or
    art under an open licence given in collections.json (CC BY packs), with its credit
  - never explicit work: the source's own flag, or words such as shunga or coitus
  - never retired images or duplicates of a better scan
  - never images left out by eye in catalogue/left-out.json (covers, blank pages, pages of writing)
  - nudity blurred: by its words, or marked by eye in catalogue/blur.json; that file also marks a few
    sensitive pictures (an execution, a caricature), blurred under their own label
  - descriptions only from CC0 and public-domain-mark sources, never machine-translated ones
    (the translations may come from a non-commercial model)

Writes:
  site/data/config.json      image base, counts, build date
  site/data/list.json        one compact row per image: what search and the grid need
  site/data/c/<slug>.json    per collection: the detail fields, the intro and the rights notes,
                             and similar pictures from apelles's image vectors (tools/similar.py)
  site/data/vocab.json       the game vocabulary (catalogue/vocab.json, checked)
  catalogue/withheld.json    every image held back and why (not published: a working list)
  site/img -> thumbs         a dev symlink, so the thumbnails serve locally
  site/dl -> download sizes  likewise for tools/sizes.py's output, when there is one

Each picture gets its download sizes ("dl": format, A6 and A5 pixel sizes) from tools/sizes.py's
manifest, if they were made from the same original; without them the page offers the source link.

Image addresses carry a version (?v=, the first 8 hex digits of a hash): the thumbnail's own bytes,
and for the download sizes the original's hash and the sizes manifest's version. The files keep
their plain names, so nothing is uploaded again for it, but a remade picture gets a new address
and no browser or Owlbear keeps showing the old one.
"""

import argparse
import datetime as dt
import hashlib
import json
import os
import re
import sqlite3
import sys
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from rights import Facts, Verdict, classify, classify_artist, death_year, scan_ok, years_in, PD_BOTH  # noqa: E402
import looks  # noqa: E402
import plans  # noqa: E402
import previews  # noqa: E402
import similar  # noqa: E402

DEFAULT_DB = os.path.expanduser("~/Library/Caches/apelles-embed/col/catalogue.sqlite")
DEFAULT_THUMBS = os.path.expanduser("~/Library/Caches/apelles-embed/col/thumb")
DEFAULT_SIZES = os.path.expanduser("~/Library/Caches/apelles-embed/dl/sizes.json")
DEFAULT_VECTORS = os.path.expanduser("~/Library/Caches/apelles-embed/emb/siglip2-so400m")

# Explicit work is held at export, whatever its age (Online Safety Act Part 5): when in doubt, hold.
EXPLICIT = re.compile(r"\b(shunga|erotic\w*|makura-?e|coitus|intercourse|cohabit\w*|copulat\w*|"
                      r"cunnilingus|fellatio|masturbat\w*|genitals?|penis|vulva|phallus|pornograph\w*|"
                      r"liefdespaar|liefdeskoppel|vrijend\w*)\b", re.I)
# In a Japanese print, lovers or nudity too often mean shunga to risk it: hold, don't blur.
EXPLICIT_JP = re.compile(r"\b(lovers?|liefde\w*|rape|naakt\w*|nud(e|es|ity)|naked|undressed)\b", re.I)
JP_COLLECTIONS = {"japanese-prints", "hokusai", "ohara-koson", "yokai-books", "japanese-demons"}

# Nudity is published blurred by default. Words only, for now: the maintainer's own marks in
# apelles.sqlite and a picture score come later.
NUDITY = re.compile(r"\b(nud(e|es|ity)|naked|bathers?|bathing women|venus|nymphs?|female nudes|"
                    r"male nudes|nudes in art|toplessness|breasts?|naakt\w*|nakn\w*|nackt\w*)\b", re.I)

SMALL_H = 400               # the small thumbnails' height, px (tools/small.py; config.json tells the site)
NUDE, SENSITIVE = 1, 2      # the blur column in list.json

FREE_DESCRIPTION = re.compile(r"^(cc0|public domain mark)", re.I)


def fold(s):
    """For counting only: plain lowercase."""
    return (s or "").lower()


# Catalogue numbers that museums and Commons put at the end of a title: they're in the picture's
# facts already, and a screen reader reads them out as the picture's name (the alt text).
TITLE_CODES = [
    r"\s*\(\d{8,}\)",                                   # Flickr: '(14779613692)'
    r"\s+\(cropped\)$",
    r"\s+(MET|Met)\s+D[PT]\d+\w*$",                        # 'MET DP330561'
    r"\s+-\s+NG\.[\w.&-]+(\s+-\s+National Museum of Art, Architecture and Design)?$",
    r"\s+-\s+Stavanger kunstmuseum\s+-\s+SG\.\d+$",
    r",?\s+RP-[A-Z]-[\w.-]+$",                             # Rijksmuseum: 'RP-P-OB-33.985'
    r"\s+-\s+Google Art Project$",
    r"\s+(BHL|LCCN)\d+$",                                  # Biodiversity Heritage Library, Library of Congress
]


# Numbers in front of a title: a Bible plate's ('051.Joshua'), Paradise Lost's book and line
# ('5-468 To whom'), La Fontaine's book and fable ('11 9 Les souris'), a numbered plate ('1. Fossen').
# Not '3 Little Men' or '12 alkukirjainta' ("12 initials"), where the number is part of the title.
LEADING_CODES = [r"^\d{3}\.\s?(?=[A-Z])", r"^\d{1,2}-\d{1,4} (?=[A-Z])", r"^\d{1,2} \d{1,2} (?=[A-Z])",
                 r"^\d{1,2}\. (?=[A-Z])"]


def clean_title(title, grp):
    """Commons file names make poor titles: drop catalogue numbers and Flickr's, and mend a
    quotation whose opening mark the file name lost ('Robin, the Friend" from …')."""
    t = (title or "").strip()
    for _ in range(2):                  # a code can sit behind another: 'X (cropped) (148618330)'
        for pat in TITLE_CODES:
            t = re.sub(pat, "", t).strip()
    for pat in LEADING_CODES:          # '051.Joshua …', '5-468 To whom …', '11 9 Les souris …'
        t = re.sub(pat, "", t).strip()
    if " " not in t and re.search(r"[-_]", t):                         # 'HJFord-giant-enters'
        t = re.sub(r"[-_]+", " ", t)
    if t.count('"') == 1 and not t.startswith('"'):
        t = '"' + t
    return t or (grp or "Untitled")


def size_in(w, h, dpi=300):
    return round(w / dpi, 1), round(h / dpi, 1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", default=DEFAULT_DB)
    ap.add_argument("--thumbs", default=DEFAULT_THUMBS)
    ap.add_argument("--year", type=int, default=dt.date.today().year)
    ap.add_argument("--vectors", default=DEFAULT_VECTORS, help="apelles's keys.json and vectors.npy")
    ap.add_argument("--image-base", default="/img/", help="where the pictures are served from")
    ap.add_argument("--sizes", default=DEFAULT_SIZES, help="tools/sizes.py's manifest of download sizes")
    ap.add_argument("--download-base", default="/dl/", help="where the download sizes are served from")
    ap.add_argument("--small-base", default="", help="where the small thumbnails (tools/small.py) are served from")
    args = ap.parse_args()

    facts = json.load(open(os.path.join(ROOT, "catalogue", "collections.json")))["collections"]
    vocab = json.load(open(os.path.join(ROOT, "catalogue", "vocab.json")))
    check_vocab(vocab)
    try:
        man = json.load(open(args.sizes))
        sizes, sizes_version = man["images"], man.get("version", 0)
    except (OSError, ValueError, KeyError):
        sizes, sizes_version = {}, 0
        print(f"  no download sizes at {args.sizes}: pictures go out with the source link only")
    args.left_out = {x["key"]: x["why"] for x in
                     json.load(open(os.path.join(ROOT, "catalogue", "left-out.json")))["images"]}
    args.artists = json.load(open(os.path.join(ROOT, "catalogue", "artists.json")))["artists"]
    marks = json.load(open(os.path.join(ROOT, "catalogue", "blur.json")))
    args.blur = {x["key"]: SENSITIVE if x.get("kind") == "sensitive" else NUDE for x in marks["images"]}
    args.show = {x["key"] for x in marks["show"]}

    db = sqlite3.connect(f"file:{args.db}?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    cols = {r["slug"]: dict(r) for r in db.execute("select * from collections")}
    written = json.load(open(os.path.join(ROOT, "catalogue", "tags.json")))["tags"]
    titles = {x["key"]: x for x in json.load(open(os.path.join(ROOT, "catalogue", "titles.json")))["titles"]}
    rows = [with_title(with_tags(r, written), titles) for r in db.execute("select * from images order by collection, grp, seq")]
    rows.sort(key=lambda r: (r["collection"], r["grp"] or ""))    # a picture moved to another group goes last in it

    out_dir = os.path.join(ROOT, "site", "data")
    os.makedirs(os.path.join(out_dir, "c"), exist_ok=True)

    withheld = []
    tally = Counter()
    published = {}            # slug -> list of detail dicts
    list_rows = []
    artists, books = [], []   # string tables for list.json
    a_ix, b_ix = {}, {}

    def ix(table, index, s):
        if s not in index:
            index[s] = len(table)
            table.append(s)
        return index[s]

    slugs = [s for s in cols if s in facts]

    # First, each copy on its own merits; then one copy per picture (choose_copies).
    checked = []              # (row, verdict, scan verdict) for copies that pass
    held = {}                 # id -> (status, why) for copies that don't
    for r in rows:
        slug = r["collection"]
        f = facts.get(slug)
        if f is None or cols[slug]["class"] not in ("public-domain", "open-licence") \
                or (cols[slug]["class"] == "open-licence") != ("licence" in f):
            tally["not a public collection"] += 1      # not even listed in withheld
            continue
        if r["retired"]:
            tally["retired"] += 1
            continue
        why = check(r, f, args)
        if isinstance(why, tuple) and why[0] == "ok":
            checked.append((r, why[1], why[2]))
        else:
            held[r["id"]] = why

    members = [{"id": r["id"], "group": r["duplicate_of"] or r["id"], "ok": True,
                "pixels": (r["width"] or 0) * (r["height"] or 0)} for r, _, _ in checked]
    members += [{"id": r["id"], "group": r["duplicate_of"] or r["id"], "ok": False, "pixels": 0,
                 "explicit": held[r["id"]][0] == "explicit"} for r in rows if r["id"] in held]
    chosen, covered = choose_copies(members)
    # Blurring is per picture too: if any copy's words say nudity, every copy is blurred. Nudity's
    # label wins where copies differ.
    group_of = {m["id"]: m["group"] for m in members}
    # 'show' covers every copy too: one copy named there stops all their words counting.
    shown = {group_of[r["id"]] for r in rows if r["id"] in group_of and r["key"] in args.show}
    blur_groups = {}
    for r in rows:
        why = r["id"] in group_of and needs_blur(r, args.blur, {r["key"]} if group_of[r["id"]] in shown else ())
        if why:
            g = group_of[r["id"]]
            blur_groups[g] = min(why, blur_groups.get(g, why))
    by_id = {r["id"]: r for r in rows}
    for i, (status, why) in sorted(held.items()):
        r = by_id[i]
        if i in covered:          # another copy of this picture is published: nothing is lost
            tally["duplicate"] += 1
            continue
        tally[status] += 1
        withheld.append({"key": r["key"], "collection": r["collection"], "title": r["title"], "why": why})

    explicit_groups = {m["group"] for m in members if m.get("explicit")}
    for r, v, s in checked:
        if r["id"] not in chosen:
            if group_of[r["id"]] in explicit_groups:    # its words were clean; another copy's weren't
                tally["explicit"] += 1
                withheld.append({"key": r["key"], "collection": r["collection"], "title": r["title"],
                                 "why": "explicit: another copy of this picture is"})
            else:
                tally["duplicate"] += 1
            continue
        slug, key = r["collection"], r["key"]
        tally["published"] += 1
        blur = blur_groups.get(group_of[r["id"]], 0)
        tally["blurred"] += bool(blur)

        desc = ""
        if r["description"] and not r["description_mt"] and FREE_DESCRIPTION.match(r["image_licence"] or ""):
            desc = r["description"].strip()

        tags = [t.strip() for t in (r["tags"] or "").split(";") if t.strip()]
        title = clean_title(r["title"], r["grp"])
        w, h = r["width"] or 0, r["height"] or 0
        num = int(key[1:])
        dl = download_sizes(sizes.get(key), r["sha256"], sizes_version)
        # The print-size filter goes by the largest file a visitor can get: the source's for a
        # picture that links to one, the A5 download for a bought scan pack's, which links nowhere.
        lw, lh = (w, h)
        if not r["source_url"] and dl:
            lw, lh = dl["a5"] or dl["a6"]

        span = years_in(r["date"])
        est = "" if r["year"] else (working_life(r["artist_dates"]) or facts[slug].get("undated", ""))
        list_rows.append([
            num,                                   # 0 id
            title,                                 # 1
            ix(artists, a_ix, r["artist"] or ""),  # 2
            slugs.index(slug),                     # 3
            ix(books, b_ix, r["grp"] or ""),       # 4
            r["year"] or 0,                        # 5
            r["kind"] or "",                       # 6
            r["thumb_w"] or 0, r["thumb_h"] or 0,  # 7, 8
            lw, lh,                                # 9, 10
            blur,                                  # 11: 1 nudity, 2 sensitive in another way
            "; ".join(tags + ([r["medium"]] if r["medium"] else [])),   # 12 extra search words
            file_version(os.path.join(args.thumbs, key + ".webp")),   # 13 the thumbnail's version
            est,                                   # 14 undated: the artist's working life
        ])
        published.setdefault(slug, []).append({
            "id": num, "title": title, "artist": r["artist"] or "", "dates": r["artist_dates"] or "",
            "book": r["grp"] or "", "page": r["page"] or "", "year": r["year"], "date": r["date"] or "",
            "medium": r["medium"] or "", "kind": r["kind"] or "", "w": w, "h": h,
            "source": r["source_url"] or "", "scan": (r["image_licence"] or "").replace("\n", " ") or s.reason,
            "rights": v.reason, "description": desc, "tags": tags, "blur": bool(blur),
            **({"licence": facts[slug]["licence"]} if "licence" in facts[slug] else {}),
            **({"est": est} if est else {}),
            **({"to": span[1]} if r["year"] and span and span[1] > r["year"] else {}),   # a range's last year
            **({"dl": dl} if dl else {}),
        })
        tally["with download sizes"] += bool(dl)

    # similar pictures: worked out here, once, so the page needs no vectors
    vectors = similar.load(args.vectors)
    if vectors is None:
        print(f"  no vectors at {args.vectors}: pictures go out without similar pictures")
        near = {}
    else:
        near = similar.neighbours([(it["id"], "C%d" % it["id"], slug, it["book"])
                                   for slug, items in published.items() for it in items], vectors)
        tally["without similar pictures"] = sum(1 for items in published.values() for it in items
                                                if not near.get(it["id"]))
    for items in published.values():
        for it in items:
            it["similar"] = near.get(it["id"], [])

    # the Plans page: floor plans gathered by place (tools/plans.py). A picture that belongs to a
    # place says so, and its page then shows the place in place of (or before) its look-alikes.
    marks_path = os.path.join(ROOT, "catalogue", "places.json")
    marks = json.load(open(marks_path)) if os.path.exists(marks_path) else {}
    drawer, place_of = plans.build(published, {r[0]: [r[7], r[8], r[13]] for r in list_rows}, marks)
    for items in published.values():
        for it in items:
            if it["id"] in place_of:
                it["place"] = place_of[it["id"]]
    tally["places with plans"] = len(drawer["places"])

    # The tables for search by look are worked out before anything is written: they're what can fail
    # (a new picture with no vector yet), and a failed export must not leave half of one to publish.
    tables = looks.make([r[0] for r in list_rows], vectors) if vectors else None
    withheld.sort(key=lambda x: (x["collection"], x["key"]))
    json.dump(withheld, open(os.path.join(ROOT, "catalogue", "withheld.json"), "w"), ensure_ascii=False,
              indent=0)

    # per-collection files (old ones first: a collection no longer exported must not linger)
    # a collection with nothing published (all held, or all left out) isn't listed at all: its
    # rows' collection numbers are renumbered to match
    keep = [s for s in slugs if published.get(s)]
    renum = {slugs.index(s): i for i, s in enumerate(keep)}
    for row in list_rows:
        row[3] = renum[row[3]]
    slugs = keep
    for fn in os.listdir(os.path.join(out_dir, "c")):
        if fn.endswith(".json") and fn[:-5] not in slugs:
            os.remove(os.path.join(out_dir, "c", fn))
    col_rows = []
    for slug in slugs:
        c, f = cols[slug], facts[slug]
        items = published.get(slug, [])
        name = f.get("name") or c["name"]          # Plates may rename one (two John Bauer sets)
        col_rows.append({"slug": slug, "name": name, "n": len(items), "intro": f["intro"],
                         "block": block_of(slug, items),
                         "group_label": c["group_label"] or ""})
        json.dump({"slug": slug, "name": name, "intro": f["intro"], "credit": c["credit"] or "",
                   "group_label": c["group_label"] or "", "items": items},
                  open(os.path.join(out_dir, "c", slug + ".json"), "w"), ensure_ascii=False,
                  separators=(",", ":"))

    built = dt.date.today().isoformat()
    json.dump({"imageBase": args.image_base, "downloadBase": args.download_base, "built": built, "rightsYear": args.year,
               **({"small": {"base": args.small_base, "h": SMALL_H}} if args.small_base else {}),
               "count": len(list_rows), "collections": col_rows},
              open(os.path.join(out_dir, "config.json"), "w"), ensure_ascii=False, indent=1)
    json.dump({"v": LIST_VERSION, "fields": LIST_FIELDS, "artists": artists, "books": books, "rows": list_rows},
              open(os.path.join(out_dir, "list.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    json.dump(drawer, open(os.path.join(out_dir, "plans.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    previews.write(out_dir)
    # The landing page's picture comes from a short list, not the whole catalogue: these wide ones,
    # chosen by eye, that are still published and not blurred.
    v = {r[0]: r[13] for r in list_rows if not r[11]}
    json.dump({"imageBase": args.image_base, "wide": [[i, v[i]] for i in LANDING if i in v],
               "plans": [[i, v[i]] for i in LANDING_PLANS if i in v]},
              open(os.path.join(out_dir, "doors.json"), "w"), separators=(",", ":"))
    json.dump(vocab, open(os.path.join(out_dir, "vocab.json"), "w"), ensure_ascii=False,
              separators=(",", ":"))
    # Search by look needs the vectors too. Old tables would point at the wrong pictures: the site
    # refuses a set that doesn't fit its list, but don't leave one lying about either.
    for fn in looks.FILES:
        if os.path.exists(os.path.join(out_dir, fn)):
            os.remove(os.path.join(out_dir, fn))
    if tables is None:
        print("  no search by look: it needs the vectors")
    else:
        size = looks.save(tables, out_dir)
        print(f"  search by look: {size / 1e6:.1f} MB")

    for name, target in (("img", args.thumbs), ("dl", os.path.dirname(args.sizes))):
        link = os.path.join(ROOT, "site", name)
        if not os.path.lexists(link) and os.path.isdir(target):
            os.symlink(target, link)

    print(f"rights year {args.year}; built {built}")
    for k, n in tally.most_common():
        print(f"  {k:>24}: {n}")
    held = Counter(w["collection"] for w in withheld)
    print("  held by collection:", ", ".join(f"{k} {n}" for k, n in held.most_common()))


def block_of(slug, items):
    """A collection's pictures are numbered in a block of their own (1,002,000,000 up, say), so a
    picture's number is enough to find its collection: the token maker looks up credits that way."""
    blocks = {it["id"] // 1_000_000 for it in items}
    assert len(blocks) == 1, f"{slug}: numbers from {len(blocks)} blocks"
    return blocks.pop()


# list.json's rows are arrays, for size; "fields" names each position and "v" changes whenever
# they do, so the site's one reader (site/js/catalogue.js) can refuse a list it doesn't know.
LANDING = [1002000054, 1010000063, 1020000023, 1008000017, 1020000020,
           1002000047, 1020000480, 1002000252, 1017000012, 1002000091]
LIST_VERSION = 2
LIST_FIELDS = ["id", "title", "artist", "collection", "book", "year", "kind", "tw", "th", "w", "h", "blur", "tags", "v", "est"]
LANDING_PLANS = [1075000799, 1075000749, 1075000307, 1075000832, 1075001394, 1075001809, 1075001005]  # and behind the Plans door


def working_life(artist_dates):
    """An undated picture's estimate from its artist's life: '1857–1914' -> '1877–1914', from
    age 20 (or birth, for a short life) to death. None without both years. Shown as an estimate
    and used to sort and file by century; never put into the picture's year or its credit."""
    m = re.fullmatch(r"(?:c\.\s*)?(\d{4})\s*[–—-]\s*(?:c\.\s*)?(\d{4})", (artist_dates or "").strip())
    if not m or int(m[2]) < int(m[1]):
        return None
    born, died = int(m[1]), int(m[2])
    return f"{min(born + 20, died)}–{died}"


def download_sizes(entry, sha, version=0):
    """The manifest's sizes for a picture, if made from the original being published now, with
    their version: the files change only when the original or tools/sizes.py's settings do."""
    if not entry or entry.get("sha256") != sha:
        return None
    return {"f": entry["f"], "a6": entry["a6"], "a5": entry["a5"],
            "v": hashlib.sha256(f"{version}:{sha}".encode()).hexdigest()[:8]}


def file_version(path):
    """The first 8 hex digits of a file's SHA-256: its address changes when its bytes do."""
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()[:8]


def with_tags(r, written):
    """A catalogue row with the tags in catalogue/tags.json, if its source gave it none. Done before
    anything reads the words, so these tags are searched, sorted by, and checked like any others."""
    r = dict(r)
    if not (r["tags"] or "").strip() and r["key"] in written:
        r["tags"] = written[r["key"]]
    return r


def with_title(r, titles):
    """A catalogue row with its title, and its group if that's wrong too, corrected from
    catalogue/titles.json. Stops if the catalogue doesn't have what was corrected, so a fix at the
    source is never hidden by an old one."""
    fix = titles.get(r["key"])
    if fix:
        if r["title"] != fix["was"]:
            raise SystemExit(f"titles.json: {r['key']} is now called {r['title']!r}, not {fix['was']!r}: look again")
        r["title"] = fix["title"]
        if "group" in fix:
            if r["grp"] != fix["was_group"]:
                raise SystemExit(f"titles.json: {r['key']} is now in {r['grp']!r}, not {fix['was_group']!r}: look again")
            r["grp"] = fix["group"]
    return r


def needs_blur(r, marked, show=()):
    """Why a picture is blurred: NUDE or SENSITIVE, or 0 if it isn't. Marked by eye in
    catalogue/blur.json, or nudity by its words unless that file says to show it (a Venus flytrap)."""
    return marked.get(r["key"]) or (NUDE if r["key"] not in show and NUDITY.search(words_of(r)) else 0)


def words_of(r):
    return " ".join(x or "" for x in (r["title"], r["tags"], r["description"], r["grp"]))


def check(r, f, args):
    """Whether this copy may be published, duplicates aside: ("ok", rights verdict, scan verdict),
    or (status, why) for the withheld list."""
    text = words_of(r)
    if (r["nsfw"] or 0) >= 1 or EXPLICIT.search(text) or (r["collection"] in JP_COLLECTIONS and EXPLICIT_JP.search(text)):
        return ("explicit", "explicit: held at export")
    if r["key"] in getattr(args, "left_out", {}):
        return ("left out", "left out: " + args.left_out[r["key"]])
    if "licence" in f:          # open-licence art: its licence is the whole rights question
        lic = Verdict("ok", f"{f['licence']['name']}: use, change and sell, with the credit")
        return (("no file", "no picture file") if not os.path.exists(os.path.join(args.thumbs, r["key"] + ".webp"))
                else ("ok", lic, lic))
    says = getattr(args, "artists", {}).get(r["artist"] or "") if not death_year(r["artist_dates"]) else None
    span = years_in(r["date"])
    v = (classify_artist(says, r["year"] and max(r["year"], span[1] if span else 0), args.year) if says else None) \
        or classify(Facts(death_year(r["artist_dates"]), r["year"], f["nationality"], f["origin"], span), args.year)
    if v.status != PD_BOTH:
        return (v.status, f"{v.status}: {v.reason}" + (f"; free from 1 January {v.free_from}" if v.free_from else ""))
    s = scan_ok(r["image_licence"], f["scan"])
    if s.status != "ok":
        return ("scan held", s.reason)
    if not os.path.exists(os.path.join(args.thumbs, r["key"] + ".webp")):
        return ("no file", "no picture file")
    return ("ok", v, s)


def choose_copies(members):
    """One copy per picture. members: [{id, group, ok, pixels}], where group is the id apelles kept
    (duplicate_of, or the image's own id). apelles keeps the largest scan, which may be one we can't
    publish (a bought pack): choose again among the copies that may be published, largest
    first. If any copy is explicit (its own words, or the source's flag), no copy is published: the
    words may be on one copy only. Returns (chosen ids, ids whose picture has a chosen copy)."""
    groups = {}
    for m in members:
        groups.setdefault(m["group"], []).append(m)
    chosen, covered = set(), set()
    for g in groups.values():
        ok = [m for m in g if m["ok"]]
        if ok and not any(m.get("explicit") for m in g):
            best = max(ok, key=lambda m: (m["pixels"], -m["id"]))
            chosen.add(best["id"])
            covered.update(m["id"] for m in g)
    return chosen, covered


def check_vocab(vocab):
    """A word may sit in two groups (kappa is yōkai and merfolk): a search finds both."""
    for term, info in vocab["terms"].items():
        assert term == term.lower(), term
        assert all(w == w.lower() for w in info.get("also", [])), term


if __name__ == "__main__":
    main()
