#!/usr/bin/env python3
"""Make the hosted download sizes (plan §5, v1 item 6) from the originals.

    python3 tools/sizes.py --reference ROOT [--reference ROOT …] [--out DIR] [--db PATH] [--jobs N] [--hosted]

Two sizes per published picture, by print size at 300 dpi (decided 8 December):

  a6/<key>.jpg   long edge at most 1,748 px: A6 (105 × 148 mm)
  a5/<key>.jpg   long edge at most 2,480 px: A5 (148 × 210 mm), only when the original is bigger
                 than the A6 size (else it would be the same file)

Never upscaled: an original smaller than A6 is re-encoded at its own size. Anything bigger is
linked at its source ("Full size at …"), not hosted. Pictures with real transparency (H. J. Ford's
cut-outs, Walthall's items) come out as PNG so the cut-out survives; the rest as JPEG (quality
90, no chroma subsampling, so engraved lines stay crisp), both marked 300 dpi so a layout program
places them at their print size. The colour profile is kept.

Which pictures: those published in site/data (run export.py first), found by key in apelles's
catalogue.sqlite and looked for under each --reference root in turn (atlas's tank/reference at
the deployment; wave folders on athena). Writes <out>/sizes.json, the manifest export.py reads:

  {"version": V, "images": {key: {"sha256": original's, "f": "jpg"|"png",
                                  "a6": [w, h], "a5": [w, h] | null}}}

Run again, it remakes only pictures whose original changed (by sha256) or whose files are
missing, and leaves the rest untouched, so a sync to R2 sends only what's new. Files the manifest
doesn't name (a picture since left out or taken down) are deleted, so the folder is exactly what
R2 should hold. With --hosted the folder may hold less: a picture whose original hasn't changed
counts as made even when its files aren't here, because the image host has them (the deployment's
publish script checks that it does). Then only new pictures are made. A picture whose
original isn't found under any root is reported and left out of the manifest.
"""

import argparse
import glob
import json
import os
import sqlite3
import sys
from concurrent.futures import ProcessPoolExecutor

from PIL import Image, ImageFile, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_DB = os.path.expanduser("~/Library/Caches/apelles-embed/col/catalogue.sqlite")
DEFAULT_OUT = os.path.expanduser("~/Library/Caches/apelles-embed/dl")
SIZES = (("a6", 1748), ("a5", 2480))    # long edge in px: A6 and A5 at 300 dpi
VERSION = 2                             # bump when the settings below change: everything remakes
JPEG = dict(quality=90, subsampling=0, optimize=True, progressive=True, dpi=(300, 300))
PNG = dict(compress_level=6, dpi=(300, 300))
Image.MAX_IMAGE_PIXELS = None           # museum scans run past Pillow's bomb guard


def fit(w, h, cap):
    """(w, h) scaled down so the long edge is at most cap; never up."""
    s = min(1.0, cap / max(w, h))
    return (max(1, round(w * s)), max(1, round(h * s)))


def plan(w, h):
    """The sizes to make for an original of w × h: {"a6": (w, h), "a5": (w, h) or None}."""
    a6 = fit(w, h, SIZES[0][1])
    return {"a6": a6, "a5": fit(w, h, SIZES[1][1]) if max(w, h) > SIZES[0][1] else None}


def colour_space(mode):
    """Grey, RGB or CMYK: a colour profile only fits files in its own space."""
    return "cmyk" if mode == "CMYK" else "rgb" if mode in ("RGB", "RGBA", "P", "PA", "YCbCr") else "grey"


CUTOUT = 0.02   # share of see-through pixels that makes a picture a cut-out: real ones are 40–80%,
                # scans with a few clear edge pixels under 0.5% (measured 8 December)


def has_alpha(im):
    """True if enough of the picture is see-through for it to be a cut-out."""
    if im.mode in ("RGBA", "LA", "PA") or (im.mode == "P" and "transparency" in im.info):
        h = im.convert("RGBA").getchannel("A").histogram()
        return sum(h[:250]) >= CUTOUT * sum(h)
    return False


def on_white(im):
    """Flatten any stray transparency onto white (what's under a clear pixel can be anything)."""
    rgba = im.convert("RGBA")
    bg = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
    bg.alpha_composite(rgba)
    return bg.convert("L" if im.mode in ("L", "LA") else "RGB")


def normalise(im):
    """(image ready to save, "jpg" or "png")."""
    im = ImageOps.exif_transpose(im)
    if has_alpha(im):
        return im.convert("LA" if im.mode in ("L", "LA") else "RGBA"), "png"
    if im.mode in ("L", "RGB"):
        return im, "jpg"
    if im.mode == "1":                                   # bilevel scans
        return im.convert("L"), "jpg"
    if im.mode in ("I;16", "I;16B", "I", "F"):          # 16-bit greyscale scans
        return im.point(lambda v: v / 256).convert("L"), "jpg"
    if im.mode in ("RGBA", "LA", "PA") or (im.mode == "P" and "transparency" in im.info):
        return on_white(im), "jpg"
    return im.convert("RGB"), "jpg"                    # CMYK, P


def make(job):
    """Worker: (key, src, sha, out) → (key, entry or None, message or None).

    A truncated original is finished by Pillow (the missing sliver filled in) and made anyway, with
    a note, as apelles's refindex does: Grandville's 'Un autre monde rébus' is truncated on Commons
    itself, and apelles already shows its thumbnail. Any other error fails that picture alone."""
    key, entry, err = make_once(job)
    if entry or "truncated" not in (err or ""):
        return key, entry, err
    ImageFile.LOAD_TRUNCATED_IMAGES = True
    try:
        key, entry, err2 = make_once(job)
    finally:
        ImageFile.LOAD_TRUNCATED_IMAGES = False
    return key, entry, (f"{key}: truncated original, finished by Pillow and made anyway" if entry else err2)


def make_once(job):
    key, src, sha, out = job
    try:
        with Image.open(src) as im:
            icc, space = im.info.get("icc_profile"), colour_space(im.mode)
            w, h = im.size
            turned = im.getexif().get(0x0112, 1) in (5, 6, 7, 8)     # EXIF says rotate a quarter turn
            sizes = plan(*((h, w) if turned else (w, h)))
            want = sizes["a5"] or sizes["a6"]
            im.draft(im.mode, want[::-1] if turned else want)       # JPEG: decode smaller, much faster
            im, f = normalise(im)
            # Keep the colour profile only if the colour space wasn't converted (a CMYK profile on
            # an RGB file would be wrong); alpha bands don't count.
            keep_icc = icc and colour_space(im.mode) == space
            entry = {"sha256": sha, "f": f}
            for name, _ in SIZES:
                size = sizes[name]
                entry[name] = list(size) if size else None
                if not size:
                    continue
                x = im if im.size == tuple(size) else im.resize(size, Image.LANCZOS, reducing_gap=3.0)
                dest = os.path.join(out, name, f"{key}.{f}")
                tmp = dest + ".tmp"
                opts = dict(JPEG if f == "jpg" else PNG)
                if keep_icc:
                    opts["icc_profile"] = icc
                try:
                    x.save(tmp, "JPEG" if f == "jpg" else "PNG", **opts)
                except OSError:
                    # Pillow's optimising JPEG writer reserves a byte per pixel, and a very noisy
                    # scan at quality 90 needs more (a Bilibin plate): write it plainly instead.
                    if f != "jpg":
                        raise
                    x.save(tmp, "JPEG", **{**opts, "optimize": False, "progressive": False})
                os.replace(tmp, dest)
            return key, entry, None
    except Exception as e:      # one bad file must not stop the run
        return key, None, f"{key}: {type(e).__name__}: {e}"


def published(data):
    """Published IDs from the export, as apelles keys."""
    keys = set()
    for f in glob.glob(os.path.join(data, "c", "*.json")):
        keys.update("C" + str(it["id"]) for it in json.load(open(f))["items"])
    return keys


def is_done(entry, sha, key, out, hosted=False):
    """True if a picture's sizes needn't be made again: same original, and its files are in out,
    or on the image host (hosted)."""
    if not entry or entry["sha256"] != sha:
        return False
    return hosted or all(entry[n] is None or os.path.exists(os.path.join(out, n, f"{key}.{entry['f']}"))
                         for n, _ in SIZES)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--reference", action="append", required=True, help="a folder holding originals by apelles path")
    ap.add_argument("--out", default=DEFAULT_OUT)
    ap.add_argument("--db", default=DEFAULT_DB)
    ap.add_argument("--data", default=os.path.join(ROOT, "site", "data"))
    ap.add_argument("--jobs", type=int, default=os.cpu_count())
    ap.add_argument("--hosted", action="store_true", help="files that aren't here are on the image host: only make what's new")
    args = ap.parse_args()

    keys = published(args.data)
    db = sqlite3.connect(f"file:{args.db}?mode=ro", uri=True)
    rows = {k: (p, s) for k, p, s in db.execute("select key, path, sha256 from images") if k in keys}
    man_path = os.path.join(args.out, "sizes.json")
    try:
        man = json.load(open(man_path))
        if man.get("version") != VERSION:
            man = {"version": VERSION, "images": {}}
    except (OSError, ValueError):
        man = {"version": VERSION, "images": {}}
    for name, _ in SIZES:
        os.makedirs(os.path.join(args.out, name), exist_ok=True)

    jobs, missing = [], []
    for key in sorted(rows):
        if is_done(man["images"].get(key), rows[key][1], key, args.out, args.hosted):
            continue
        path, sha = rows[key]
        src = next((os.path.join(r, path) for r in args.reference if os.path.isfile(os.path.join(r, path))), None)
        if src:
            jobs.append((key, src, sha, args.out))
        else:
            missing.append(key)
    gone = [k for k in man["images"] if k not in rows]      # no longer published: drop from the manifest
    for k in gone:
        del man["images"][k]

    errors, notes, made = [], [], 0
    with ProcessPoolExecutor(args.jobs) as ex:
        for i, (key, entry, err) in enumerate(ex.map(make, jobs, chunksize=4), 1):
            if entry:
                man["images"][key] = entry
                made += 1
                if err:
                    notes.append(err)
            else:
                errors.append(err)
            if i % 250 == 0:
                print(f"  {i}/{len(jobs)}", flush=True)
                json.dump(man, open(man_path + ".tmp", "w"), separators=(",", ":"))
                os.replace(man_path + ".tmp", man_path)
    json.dump(man, open(man_path + ".tmp", "w"), separators=(",", ":"))
    os.replace(man_path + ".tmp", man_path)

    # Only what the manifest names may stay: a picture left out, taken down or remade in the other
    # format must not linger here, as this folder is what goes to R2 (synced with deletion).
    want = {f"{n}/{k}.{e['f']}" for k, e in man["images"].items() for n, _ in SIZES if e[n]}
    removed = 0
    for n, _ in SIZES:
        for fn in os.listdir(os.path.join(args.out, n)):
            if f"{n}/{fn}" not in want:
                os.remove(os.path.join(args.out, n, fn))
                removed += 1

    have = sum(1 for k in rows if k in man["images"])
    print(f"{len(keys)} published: {made} made, {have - made} unchanged, {len(missing)} original not found, "
          f"{len(errors)} failed; {len(gone)} no longer published dropped, {removed} stray files removed")
    if missing:
        print("  not found (first 10):", " ".join(missing[:10]))
    for e in errors[:20]:
        print("  " + e)
    for n in notes:
        print("  note: " + n)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
