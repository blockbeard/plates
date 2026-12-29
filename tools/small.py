#!/usr/bin/env python3
"""Make the small thumbnails that grids show: 400 px high, from the full ones.

    python3 tools/small.py THUMBS OUT [--jobs N]

A grid row is 190 px high (130 on a phone), so 400 px stays sharp on a double-density screen, at
about a third of the full thumbnail's bytes. Every picture in THUMBS (the published thumbnails, as
staged for the image host) that's higher than that gets one of the same name in OUT; the rest have
none, and js/thumbs.js works out the same from the sizes in list.json. Run again, it makes only
what's new or remade, and deletes what THUMBS no longer has. The height is in OUT's name at the
image host (small/400/), because browsers keep these for a year: a new height needs a new folder.
"""

import argparse
import os
import sys
from concurrent.futures import ProcessPoolExecutor

from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from export import SMALL_H  # noqa: E402

WEBP = dict(quality=72, method=4)


def small_size(w, h):
    """(w, h) at SMALL_H high, or None for a picture that's no higher. Rounds halves up, as
    JavaScript's Math.round does in js/thumbs.js."""
    return None if h <= SMALL_H else (max(1, int(w * SMALL_H / h + 0.5)), SMALL_H)


def make(job):
    """Makes one: True if it did, False if it was already there, None if it needs none."""
    src, dst = job
    st = os.stat(src)
    with Image.open(src) as im:
        size = small_size(*im.size)
        if size is None:
            return None
        if os.path.exists(dst) and os.stat(dst).st_mtime_ns == st.st_mtime_ns:
            return False
        out = im.convert("RGBA" if im.mode in ("RGBA", "LA", "PA") else "RGB").resize(size, Image.LANCZOS)
    tmp = dst + ".tmp"
    out.save(tmp, "WEBP", **WEBP)
    os.utime(tmp, ns=(st.st_atime_ns, st.st_mtime_ns))      # the full one's time: how a remade picture is noticed
    os.replace(tmp, dst)
    return True


def run(thumbs, out, jobs=None):
    os.makedirs(out, exist_ok=True)
    names = sorted(fn for fn in os.listdir(thumbs) if fn.endswith(".webp"))
    if not names:
        sys.exit(f"no thumbnails in {thumbs}")
    with ProcessPoolExecutor(jobs) as ex:
        done = list(ex.map(make, ((os.path.join(thumbs, fn), os.path.join(out, fn)) for fn in names), chunksize=64))
    want = {fn for fn, d in zip(names, done) if d is not None}
    gone = [fn for fn in os.listdir(out) if fn not in want]
    for fn in gone:
        os.remove(os.path.join(out, fn))
    print(f"small thumbnails: {len(want)} ({done.count(True)} made, {len(gone)} removed); {done.count(None)} pictures need none")
    return done.count(True), len(gone)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("thumbs")
    ap.add_argument("out")
    ap.add_argument("--jobs", type=int, default=max(1, (os.cpu_count() or 2) - 2))
    a = ap.parse_args()
    run(a.thumbs, a.out, a.jobs)
