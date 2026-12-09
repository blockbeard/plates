#!/usr/bin/env python3
"""Fetch the published catalogue from the live site into site/data/, to work on the site locally.

    python3 tools/fetch-data.py [--site https://plates.splatbook.app] [--force]

The catalogue is built from a private picture database that isn't in this repo, so without this
the Library and the Table have nothing to show. The fetched config.json keeps the live image
addresses, so pictures load from the site's image host; only the pages are local. Stdlib only.
"""

import argparse
import json
import os
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "plates-fetch-data"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--site", default="https://plates.splatbook.app")
    ap.add_argument("--force", action="store_true", help="replace an existing site/data/")
    args = ap.parse_args()

    out = os.path.join(ROOT, "site", "data")
    if os.path.exists(os.path.join(out, "config.json")) and not args.force:
        sys.exit("site/data/ already has a catalogue (perhaps your own export); --force replaces it")
    base = args.site.rstrip("/") + "/data/"
    os.makedirs(os.path.join(out, "c"), exist_ok=True)

    config = get(base + "config.json")
    names = ["list.json", "vocab.json"] + ["c/%s.json" % c["slug"] for c in json.loads(config)["collections"]]
    for name in ["config.json"] + names:
        data = config if name == "config.json" else get(base + name)
        with open(os.path.join(out, name), "wb") as f:
            f.write(data)
        print(f"  {name} ({len(data) // 1024} KB)")
    print(f"done: {len(names) + 1} files in site/data/; now tools/serve.sh")


if __name__ == "__main__":
    main()
