#!/usr/bin/env python3
"""Cut the ready-made token art (Tokens page) from the pictures in the catalogue.

    tools/tokens.py [--site site] [--dl DIR]

Reads catalogue/creatures.json: each creature's name, type, sets, and its pictures, best first, as
[picture id, x, y, r]: the middle of the round crop as fractions of the picture's width and height,
and its radius as a fraction of the picture's shorter side. A fifth number turns the token, in
degrees clockwise (-90, 90 or 180), for a creature printed lying down; the middle is still given on
the picture as it's printed. A sixth, [dark, light], raises the contrast of a busy engraving: those
two levels (0 to 255) become black and white. A person or an assistant chose these by
looking (see about/ai.html); this script only cuts.

Writes site/data/tokens.json, tokens-front.json (the landing page's few), picked.json (for the search) and site/data/tok/: a square of SIZE px for each picture (named after
the picture and its crop, so a changed crop gets a new address) and a small one for the grid.
A crop may reach past the edge of the picture: that part takes the paper's colour, and the seam is
softened. Nothing is ever drawn, traced or painted out.

The pictures are cut from their A6 downloads: the copy in DIR, or else the image host's, which is
then kept in DIR.

Stops with an error if a creature's picture isn't in the published list, or is one the site blurs.
"""
import argparse, hashlib, json, sys, threading, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SIZE, SMALL, VERSION = 512, 240, 1
HOST = 'https://plates-img.splatbook.app/dl/'


def paper(im):
    """The colour round the edge of the picture (the median of a thin band)."""
    w, h = im.size
    b = max(2, min(w, h) // 60)
    px = []
    for box in ((0, 0, w, b), (0, h - b, w, h), (0, 0, b, h), (w - b, 0, w, h)):
        px += im.crop(box).resize((64, 4) if box[2] - box[0] > box[3] - box[1] else (4, 64)).tobytes()
    return tuple(sorted(px[c::3])[len(px) // 6] for c in range(3))


def flat(im):
    if im.mode in ('RGBA', 'LA', 'P'):
        im = im.convert('RGBA')
        bg = Image.new('RGBA', im.size, 'white')
        return Image.alpha_composite(bg, im).convert('RGB')
    return im.convert('RGB')


def square(im, x, y, r, size=SIZE):
    """The square round a crop, `size` px a side."""
    w, h = im.size
    rad = r * min(w, h)
    x0, y0, x1, y1 = x * w - rad, y * h - rad, x * w + rad, y * h + rad
    ix0, iy0, ix1, iy1 = max(0, x0), max(0, y0), min(w, x1), min(h, y1)
    k = size / (2 * rad)
    part = im.resize((max(1, round((ix1 - ix0) * k)), max(1, round((iy1 - iy0) * k))), Image.LANCZOS, box=(ix0, iy0, ix1, iy1))
    if x0 >= 0 and y0 >= 0 and x1 <= w and y1 <= h:
        return part.resize((size, size)) if part.size != (size, size) else part
    out = Image.new('RGB', (size, size), paper(im))
    pw, ph = part.size
    f = max(2, round(size * .035))          # soften only the sides that meet the paper
    ramp = Image.new('L', (pw, ph), 255)
    for side, on in (('l', x0 < 0), ('r', x1 > w), ('t', y0 < 0), ('b', y1 > h)):
        if not on:
            continue
        g = Image.new('L', (pw, ph), 255)
        d = ImageDraw.Draw(g)
        for n in range(f):
            v = round(255 * (n + 1) / (f + 1))
            if side == 'l': d.line((n, 0, n, ph), fill=v)
            if side == 'r': d.line((pw - 1 - n, 0, pw - 1 - n, ph), fill=v)
            if side == 't': d.line((0, n, pw, n), fill=v)
            if side == 'b': d.line((0, ph - 1 - n, pw, ph - 1 - n), fill=v)
        ramp = ImageChops.darker(ramp, g)
    out.paste(part, (round((ix0 - x0) * k), round((iy0 - y0) * k)), ramp)
    return out


def turned(im, x, y, turn):
    """The picture turned clockwise by quarter turns, and where the crop's middle has gone."""
    ways = {90: (Image.Transpose.ROTATE_270, 1 - y, x), 180: (Image.Transpose.ROTATE_180, 1 - x, 1 - y),
            -90: (Image.Transpose.ROTATE_90, y, 1 - x)}      # Pillow counts the other way round
    if not turn:
        return im, x, y
    how, nx, ny = ways[turn]
    return im.transpose(how), nx, ny


def contrast(im, dark, light):
    """The whole picture with `dark` and below made black, `light` and above made white."""
    return im.point([max(0, min(255, round(255 * (v - dark) / (light - dark)))) for v in range(256)] * 3)


def check(data, rows):
    """What's wrong with creatures.json, as a list of sentences. rows: id -> blurred?"""
    bad, names, firsts = [], set(), {}
    keys = {s['key'] for s in data['sets']}
    for c in data['creatures']:
        n = c['name']
        if n in names: bad.append(f'{n} is there twice')
        names.add(n)
        if c['type'] not in data['types']: bad.append(f"{n}: no type called {c['type']}")
        if not c['sets'] or not set(c['sets']) <= keys: bad.append(f'{n}: in no set, or an unknown one')
        if not c['pictures']: bad.append(f'{n} has no picture')
        for i, x, y, r, *more in c['pictures']:
            if i not in rows: bad.append(f'{n}: picture C{i} is not in the published list')
            elif rows[i]: bad.append(f'{n}: picture C{i} is blurred')
            if not (0 <= x <= 1 and 0 <= y <= 1 and .03 < r <= 2): bad.append(f'{n}: the crop of C{i} is out of range')
            if more and more[0] not in (0, 90, 180, -90): bad.append(f'{n}: C{i} can only be turned by 90, 180 or -90')
            if more[1:] and not (len(more) == 2 and len(more[1]) == 2 and 0 <= more[1][0] < more[1][1] - 60 <= 195): bad.append(f'{n}: the contrast of C{i} is out of range')
        if c['pictures']:
            f = c['pictures'][0][0]
            if f in firsts: bad.append(f'{n} and {firsts[f]} open with the same picture, C{f}')
            firsts[f] = n
    bad += [f'the landing page wants {n}, which is not here' for n in data.get('front', []) if n not in names]
    return bad


def print_size(dl, i, info):
    """The A6 file of picture i in dl, fetched from the image host if it isn't there. info is the
    picture's own 'dl' from the export; its v is the file's version, so an old copy can't come back."""
    for f in ('jpg', 'png'):
        if (dl / 'a6' / f'C{i}.{f}').exists():
            return dl / 'a6' / f'C{i}.{f}'
    if not info or not info.get('a6'):
        raise SystemExit(f'no print size for C{i} in {dl}/a6, and the export lists none')
    fn = f"C{i}.{info['f']}"
    req = urllib.request.Request(f"{HOST}a6/{fn}?v={info['v']}", headers={'User-Agent': 'plates-tools'})
    try:
        body = urllib.request.urlopen(req, timeout=60).read()
    except OSError as e:
        raise SystemExit(f'no print size for C{i} in {dl}/a6, and the image host gave: {e}')
    (dl / 'a6').mkdir(parents=True, exist_ok=True)
    tmp = dl / 'a6' / f'{fn}.{threading.get_ident()}.tmp'     # two crops of one picture may fetch at once
    tmp.write_bytes(body)
    tmp.replace(dl / 'a6' / fn)
    return dl / 'a6' / fn


def write_picked(data, out):
    """picked.json: each creature's pictures, for the search to put first (site/pictures/js/ask.js)."""
    names = {n: [p[0] for p in c['pictures']] for c in data['creatures'] for n in [c['name'], *c.get('also', [])]}
    (out / 'picked.json').write_text(json.dumps({'v': 1, 'names': names}, ensure_ascii=False, separators=(',', ':')))


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--site', type=Path, default=ROOT / 'site')
    ap.add_argument('--dl', type=Path, help='the print sizes (default: SITE/dl)')
    a = ap.parse_args()
    dl = a.dl or a.site / 'dl'
    data = json.loads((ROOT / 'catalogue/creatures.json').read_text())
    lst = json.loads((a.site / 'data/list.json').read_text())
    F = {f: n for n, f in enumerate(lst['fields'])}
    rows = {r[F['id']]: r for r in lst['rows']}
    bad = check(data, {i: r[F['blur']] for i, r in rows.items()})
    if bad:
        sys.exit('creatures.json:\n  ' + '\n  '.join(bad))

    cfg = json.loads((a.site / 'data/config.json').read_text())
    slugs = {rows[p[0]][F['collection']] for c in data['creatures'] for p in c['pictures']}
    items = {}
    for s in slugs:
        shard = json.loads((a.site / 'data/c' / (cfg['collections'][s]['slug'] + '.json')).read_text())
        items.update({it['id']: it for it in shard['items']})

    out = a.site / 'data/tok'
    out.mkdir(exist_ok=True)
    keep, jobs = set(), {}

    def name(p):
        return f'{p[0]}-' + hashlib.sha256(json.dumps([SIZE, SMALL, *p]).encode()).hexdigest()[:8]

    for c in data['creatures']:
        for p in c['pictures']:
            jobs[name(p)] = p
    def cut(job):
        n, (i, x, y, r, *more) = job
        big, small = out / f'{n}.webp', out / f's-{n}.webp'
        if big.exists() and small.exists():
            return 0
        im, x, y = turned(flat(Image.open(print_size(dl, i, items[i].get('dl')))), x, y, more[0] if more else 0)
        im = square(im, x, y, r)
        if more[1:]:
            im = contrast(im, *more[1])
        im.save(big, quality=84, method=5)
        im.resize((SMALL, SMALL), Image.LANCZOS).save(small, quality=78, method=5)
        return 1
    with ThreadPoolExecutor(6) as ex:
        made = sum(ex.map(cut, jobs.items()))
    for n in jobs:
        keep |= {f'{n}.webp', f's-{n}.webp'}
    gone = [f for f in out.iterdir() if f.name not in keep]
    for f in gone:
        f.unlink()

    def row(c):
        d = {'name': c['name'], 'type': c['type'], 'sets': c['sets'],
             'pics': [{'i': p[0], 'f': name(p), 'c': p[1:]} for p in c['pictures']]}
        if c.get('also'): d['also'] = c['also']
        if c.get('standIn'): d['standIn'] = 1
        return d
    # what the page needs to credit each picture and to open it in the token maker, so it doesn't
    # have to load the whole catalogue
    pics, licences = {}, []
    for i in sorted({p[0] for c in data['creatures'] for p in c['pictures']}):
        it, r = items[i], rows[i]
        d = {'title': it['title'], 'artist': it['artist'], 'year': it['year'], 'source': it['source']}
        if it.get('licence'):
            if it['licence'] not in licences: licences.append(it['licence'])
            d['licence'] = licences.index(it['licence'])
        if it.get('dl', {}).get('a6'): d['dl'] = {k: it['dl'][k] for k in ('f', 'a6', 'v') if it['dl'].get(k)}
        pics[i] = {k: v for k, v in d.items() if v not in (None, '')}
    doc = {'v': VERSION, 'pictures': pics, 'licences': licences, 'sets': data['sets'], 'types': data['types'], 'creatures': [row(c) for c in data['creatures']]}
    (a.site / 'data/tokens.json').write_text(json.dumps(doc, ensure_ascii=False, separators=(',', ':')))
    byname = {c['name']: c for c in data['creatures']}
    write_picked(data, a.site / 'data')
    front = [name(byname[n]['pictures'][0]) for n in data['front']]         # the landing page's tokens
    (a.site / 'data/tokens-front.json').write_text(json.dumps(front, separators=(',', ':')))
    size = sum(f.stat().st_size for f in out.iterdir()) / 1e6
    print(f"{len(data['creatures'])} creatures, {len(jobs)} pictures ({made} cut now, {len(gone)} old files removed), {size:.0f} MB")


if __name__ == '__main__':
    main()
