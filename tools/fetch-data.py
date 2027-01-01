#!/usr/bin/env python3
"""Fetch the published catalogue from the live site into site/data/, to work on the site locally.

    python3 tools/fetch-data.py [--site https://plates.splatbook.app] [--force]

The catalogue is built from a private picture database that isn't in this repo, so without this
Pictures and the ready-made tokens have nothing to show. The fetched config.json keeps the live image
addresses, so pictures load from the site's image host; only the pages are local. Stdlib only.
"""

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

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
    extra = ["look.json", "look-words.bin", "look-pics.bin"]     # search by look: the site works without them
    # config.json last: it's what says a catalogue is here, so a run cut short can simply be run again
    for name in names + extra + ["config.json"]:
        path = os.path.join(out, name)
        try:
            data = config if name == "config.json" else get(base + name)
        except urllib.error.HTTPError as e:
            if name not in extra or e.code != 404:
                raise
            if os.path.exists(path):
                os.remove(path)
            print(f"  {name}: not on this site, so no search by look")
            continue
        with open(path, "wb") as f:
            f.write(data)
        print(f"  {name} ({len(data) // 1024} KB)")
    # the ready-made tokens' art: about 1,800 small files, a few at a time
    try:
        tokens = get(base + "tokens.json")
        os.makedirs(os.path.join(out, "tok"), exist_ok=True)
        files = ["tok/%s%s.webp" % (s, p["f"]) for c in json.loads(tokens)["creatures"] for p in c["pics"] for s in ("", "s-")]

        def fetch(name):
            path = os.path.join(out, name)
            if not os.path.exists(path):          # the name changes with the picture, so a file here is current
                data = get(base + name)
                with open(path, "wb") as f:
                    f.write(data)
        with ThreadPoolExecutor(4) as ex:
            list(ex.map(fetch, sorted(set(files))))
        for name, data in (("tokens-front.json", get(base + "tokens-front.json")), ("picked.json", get(base + "picked.json")), ("tokens.json", tokens)):
            with open(os.path.join(out, name), "wb") as f:
                f.write(data)
        print(f"  tok/ ({len(set(files))} files)")
    except urllib.error.HTTPError as e:
        if e.code != 404:
            raise
        print("  tokens.json: not on this site, so no ready-made tokens")
    print(f"done: the catalogue is in site/data/; now tools/serve.sh")


if __name__ == "__main__":
    main()
