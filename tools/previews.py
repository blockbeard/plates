#!/usr/bin/env python3
"""Small lookup files for link previews: what a shared picture or place shows in a chat app.

    python3 tools/previews.py            reads site/data/list.json, config.json and plans.json
                                         writes site/data/preview/<n>.json and plan-<n>.json

The Worker (worker/previews.js) has 10 ms on Cloudflare's free plan, far too little to read
list.json, so each shared link opens one small file here. A picture is in the file numbered
id // 200, a place in one of 64 by a checksum of its name (both the same sums in previews.js):

    {"1072000006": ["Two musicians", "Heinrich Aldegrever, 1538", 640, 888, "38488711"]}

A picture that's blurred on the site gets no size and no version, and so no image: previews are
drawn by chat apps, which wouldn't blur it.
"""

import json
import os
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PER_FILE, PLACE_FILES = 200, 64
UNKNOWN = ("", "Unknown artist", "Unknown")


def place_file(slug):
    h = 0
    for c in slug:
        h = (h * 31 + ord(c)) % 65521
    return h % PLACE_FILES


def when(year, est):
    return str(year) if year else "about " + est if "–" in est else "the " + est if est else ""


def picture_row(p, artist, book):
    line = ", ".join(x for x in ("" if artist in UNKNOWN else artist, book, when(p["year"], p["est"])) if x)
    return [p["title"], line] + ([] if p["blur"] else [p["tw"], p["th"], p["v"]])


def build(lst, plans):
    """{file name: {key: row}} from list.json and plans.json."""
    out, F = {}, lst["fields"]
    clear = {}
    for r in lst["rows"]:
        p = dict(zip(F, r))
        row = picture_row(p, lst["artists"][p["artist"]], lst["books"][p["book"]])
        out.setdefault(f"{p['id'] // PER_FILE}", {})[str(p["id"])] = row
        if not p["blur"]:
            clear[p["id"]] = row[2:]
    G = plans["fields"]
    for r in plans["places"]:
        p = dict(zip(G, r))
        where = ", ".join(x for x in (p["region"], p["country"]) if x)
        years = "" if not p["from"] else str(p["from"]) if p["from"] == p["to"] else f"{p['from']} to {p['to']}"
        n = len(p["plans"])
        row = [p["name"], ". ".join(x for x in (where, f"{n} plans" if n > 1 else "Plan", years) if x)]
        first = next((i for i in p["plans"] if i in clear), None)
        if first is not None:
            row += clear[first] + [first]
        out.setdefault(f"plan-{place_file(p['slug'])}", {})[p["slug"]] = row
    return out


def write(data):
    load = lambda n: json.load(open(os.path.join(data, n), encoding="utf-8"))
    files, folder = build(load("list.json"), load("plans.json")), os.path.join(data, "preview")
    shutil.rmtree(folder, ignore_errors=True)
    os.makedirs(folder)
    for name, rows in files.items():
        with open(os.path.join(folder, name + ".json"), "w", encoding="utf-8") as f:
            json.dump(rows, f, ensure_ascii=False, separators=(",", ":"))
    print(f"  link previews: {sum(map(len, files.values()))} pictures and places in {len(files)} files")


if __name__ == "__main__":
    write(os.path.join(ROOT, "site", "data"))
