#!/usr/bin/env python3
"""The leak check: fails if anything private could leave with the repo or the site.

    python3 tools/leakcheck.py [--history] [--dev] [--site DIR --images DIR [--small DIR]]

Checks, and exits 1 on any finding (fail closed):

  repo     every tracked file (git ls-files), and with --history every commit's patch too, for
           private names and places: private collections, NLLB output, fleet host names, local
           paths, tailnet names, and the private terms below
  bundle   site/ as it would deploy: every collection is listed in catalogue/collections.json;
           every image ID in list.json, the collection files and their similar-picture rows is
           published (in list.json) and not left out or withheld; no link preview shows a picture
           that's blurred on the site; no PDFs or archives; site/img is
           real files, one per published image (--dev allows the development link to all thumbs)
  sizes    the download sizes' folder (tools/sizes.py, synced to R2) holds published images only

At the deployment, --site and --images point at the staged copies instead: the site as it goes to
Pages (which must hold no img/, dl/ or _test/ at all) and the thumbnails as they go to R2.

Private terms are read at run time and never written down or printed: the harvest contact
(~/.config/apelles/harvest-contact, and its domain), the gallery key (~/.config/apelles/fng-key),
git's user.email, and the private names in ~/.config/plates/leak-denylist (fleet hosts, the
tailnet, private collections: written there by hand, 600). Findings show the file,
the line and the rule, never the matched text. With CI set, only the public rules run (the files
aren't there); anywhere else a missing private file is itself a finding.
"""

import argparse
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RULES = [   # (name, regex): generic on purpose, so this public file names nothing private; the
            # names themselves (hosts, the tailnet, private collections) are in the local denylist
    ("a mount path", r"/mnt/"),
    ("a home folder", r"/Users/[a-z]|/home/[a-z]"),
    ("a tailnet name", r"\btail[0-9a-f]{6}\b|\.ts\.net\b"),
    ("a .local name", r"\b[a-z0-9-]+\.local\b"),
    ("machine translation (NLLB)", r"\bnllb\b"),
]
DEFAULT_SIZES_DIR = os.path.expanduser("~/Library/Caches/apelles-embed/dl")
SELF = {"tools/leakcheck.py", "tests/test_leakcheck.py"}     # hold the rules' own patterns
RULES = [(n, re.compile(r, re.I)) for n, r in RULES]
# Owlbear's SDK keeps its scene's local items in a property called "local", which reads like a .local
# host name. Only those exact words, and only in that file; every other rule still covers it.
NOT_A_HOST = ("owlbear/obr.js", re.compile(r"\bthis\.local=new\b"))
TEXT_EXT = {".py", ".mjs", ".js", ".json", ".html", ".css", ".md", ".txt", ".sh", ".svg", ".toml", ".yml", ".yaml", ""}


def private_terms(findings):
    """[(label, term)] from local files; never printed."""
    if os.environ.get("CI"):
        return []
    out, home = [], os.path.expanduser("~")
    for label, path in (("the harvest contact", f"{home}/.config/apelles/harvest-contact"),
                        ("the gallery key", f"{home}/.config/apelles/fng-key")):
        try:
            v = open(path).read().strip()
        except OSError:
            findings.append(f"(setup): {label} file is missing, so it can't be checked for")
            continue
        if v:
            out.append((label, v))
            m = re.search(r"(?:@|//)([a-z0-9.-]+\.[a-z]{2,})", v, re.I)
            if m:
                out.append((label + "'s domain", m.group(1)))
    email = subprocess.run(["git", "config", "user.email"], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    if email:
        out.append(("git's email", email))     # not its name part: that's the public GitHub handle
    extra = f"{home}/.config/plates/leak-denylist"
    if os.path.exists(extra):
        out += [("a private name", t.strip()) for t in open(extra) if t.strip() and not t.startswith("#")]
    else:
        findings.append("(setup): ~/.config/plates/leak-denylist is missing, so private names can't be checked for")
    return [(lab, t) for lab, t in out if len(t) >= 4]


def scan_text(where, text, terms, findings, rules=True):
    low = text.lower()
    if where.endswith(NOT_A_HOST[0]):
        text = NOT_A_HOST[1].sub("this.items=new", text)
    for n, line in enumerate(text.splitlines() if rules else [], 1):
        for name, rx in RULES:
            if rx.search(line):
                findings.append(f"{where}:{n}: {name}")
    for label, t in terms:
        i = low.find(t.lower())
        if i >= 0:
            findings.append(f"{where}:{low.count(chr(10), 0, i) + 1}: {label}")


def check_repo(terms, history, findings):
    files = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    for rel in filter(None, files.split("\0")):
        if os.path.splitext(rel)[1].lower() not in TEXT_EXT:
            if rel.lower().endswith((".pdf", ".zip")):
                findings.append(f"{rel}: a PDF or archive in the repo")
            continue
        try:
            text = open(os.path.join(ROOT, rel), encoding="utf-8").read()
        except (OSError, UnicodeDecodeError):
            continue
        scan_text(rel, text, terms, findings, rules=rel not in SELF)
    if history:
        log = subprocess.run(["git", "log", "-p", "--all", "--format=commit %H%n%an%n%B"], cwd=ROOT,
                             capture_output=True, text=True, check=True).stdout
        scan_text("(history)", log, terms, findings)


def check_sizes(folder, ids, findings):
    """Every file in the download-size folder is a published picture."""
    for name in ("a6", "a5"):
        d = os.path.join(folder, name)
        if not os.path.isdir(d):
            continue
        for fn in os.listdir(d):
            m = re.fullmatch(r"C(\d+)\.(jpg|png)", fn)
            if not m or int(m.group(1)) not in ids:
                findings.append(f"download sizes {name}/{fn}: not a published image")


def check_thumbs(folder, ids, findings):
    for fn in os.listdir(folder):
        m = re.fullmatch(r"C(\d+)\.webp", fn)
        if not m or int(m.group(1)) not in ids:
            findings.append(f"{os.path.basename(folder)}/{fn}: not a published image")


def check_bundle(dev, terms, findings, sizes_dir=DEFAULT_SIZES_DIR, site=None, img=None, small=None):
    staged = site is not None
    site = site or os.path.join(ROOT, "site")
    data = os.path.join(site, "data")
    img = img or os.path.join(site, "img")
    if staged:
        for d in ("img", "dl", "_test"):
            if os.path.lexists(os.path.join(site, d)):
                findings.append(f"staged site: {d}/ must not go to Pages")
    if not os.path.exists(os.path.join(data, "list.json")):
        findings.append("site/data: no export to check (run tools/export.py)")
        return
    load = lambda p: json.load(open(p, encoding="utf-8"))
    listed = set(load(os.path.join(ROOT, "catalogue", "collections.json"))["collections"])
    cfg, lst = load(os.path.join(data, "config.json")), load(os.path.join(data, "list.json"))
    ids = {r[0] for r in lst["rows"]}
    held = {int(im["key"][1:]) for im in load(os.path.join(ROOT, "catalogue", "left-out.json"))["images"]}
    wpath = os.path.join(ROOT, "catalogue", "withheld.json")
    if os.path.exists(wpath):
        held |= {int(im["key"][1:]) for im in load(wpath)}
    for c in cfg["collections"]:
        if c["slug"] not in listed:
            findings.append(f"site/data/config.json: collection {c['slug']} isn't in catalogue/collections.json")
    for i in ids & held:
        findings.append(f"site/data/list.json: C{i} is left out or withheld")
    for fn in sorted(os.listdir(os.path.join(data, "c"))):
        shard = load(os.path.join(data, "c", fn))
        if shard["slug"] not in listed:
            findings.append(f"site/data/c/{fn}: not a listed collection")
        for it in shard["items"]:
            if it["id"] not in ids:
                findings.append(f"site/data/c/{fn}: C{it['id']} isn't published")
            for s in it.get("similar") or []:
                if s not in ids:
                    findings.append(f"site/data/c/{fn}: C{it['id']} links to unpublished C{s}")
    # Link previews are drawn by chat apps, which can't blur: a blurred picture has no image there.
    F = lst.get("fields") or []
    blurred = {r[0] for r in lst["rows"] if r[F.index("blur")]} if "blur" in F else set()
    folder = os.path.join(data, "preview")
    for fn in sorted(os.listdir(folder)) if os.path.isdir(folder) else []:
        for key, row in load(os.path.join(folder, fn)).items():
            i = (row[5] if len(row) > 5 else None) if fn.startswith("plan-") else int(key)
            if i is not None and i not in ids:
                findings.append(f"site/data/preview/{fn}: C{i} isn't published")
            if i in blurred and len(row) > 2:
                findings.append(f"site/data/preview/{fn}: C{i} is blurred on the site, so its preview can't show it")
    for dp, dns, fns in os.walk(site):
        dns[:] = [d for d in dns if d not in ("_test", "img", "dl")]
        for fn in fns:
            rel = os.path.relpath(os.path.join(dp, fn), os.path.dirname(site) if staged else ROOT)
            if fn.lower().endswith((".pdf", ".zip")):
                findings.append(f"{rel}: a PDF or archive in the site")
            elif os.path.splitext(fn)[1] in (".html", ".js", ".css", ".json"):
                scan_text(rel, open(os.path.join(dp, fn), encoding="utf-8").read(), terms, findings)
    if os.path.islink(img):
        if not dev:
            findings.append("site/img: the development link to every thumbnail, private ones included "
                            "(deploy the published images only; --dev allows it)")
    elif os.path.isdir(img):
        check_thumbs(img, ids, findings)
    if small:
        check_thumbs(small, ids, findings)
    # The download sizes (tools/sizes.py) go to R2 from their own folder, synced with deletion:
    # it must hold published pictures only. site/dl is its development link.
    dl = os.path.join(site, "dl")
    if os.path.islink(dl) and not dev:
        findings.append("site/dl: the development link to the download sizes (they go to R2, not "
                        "with the site; --dev allows it)")
    check_sizes(sizes_dir, ids, findings)
    if os.path.exists(os.path.join(site, "_test")):
        print("note: site/_test/ (contact sheets) must not deploy; it's gitignored", file=sys.stderr)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--history", action="store_true", help="also scan every commit's patch")
    ap.add_argument("--dev", action="store_true", help="allow site/img and site/dl as development links")
    ap.add_argument("--sizes", default=DEFAULT_SIZES_DIR, help="tools/sizes.py's output folder")
    ap.add_argument("--site", help="the staged site, as it goes to Pages (default: site/)")
    ap.add_argument("--images", help="the staged thumbnails, as they go to R2 (default: site/img)")
    ap.add_argument("--small", help="the staged small thumbnails (tools/small.py), if any")
    a = ap.parse_args()
    findings = []
    terms = private_terms(findings)
    check_repo(terms, a.history, findings)
    check_bundle(a.dev, terms, findings, a.sizes, a.site, a.images, a.small)
    for f in findings:
        print(f)
    print(f"leak check: {len(findings)} finding{'s' * (len(findings) != 1)}"
          f" ({len(terms)} private terms checked{', history included' if a.history else ''})")
    sys.exit(1 if findings else 0)


if __name__ == "__main__":
    main()
