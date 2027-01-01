#!/usr/bin/env python3
"""The Library's search by look: two small tables cut down from an image-and-text model.

    <python with apelles's embed.py and its model> tools/looks.py words --apelles DIR --captions FILE
                                       once, or when catalogue/looks.json or the word list changes:
                                       the model's numbers for each word, into the cache (WORDS)
    <the same python> tools/looks.py describe --apelles DIR
                                       once, when only looks.json's descriptions changed: the words'
                                       numbers stay exactly as they were
    tools/export.py                    then fits and writes site/data/look* on every export (numpy)

A model that matches words to pictures (SigLIP 2) gives every picture and every phrase 1,152
numbers, and compares them. That's too much to send to a browser, and the model itself far too
much. So this keeps DIM directions, chosen to lose as little as possible of every word's score on
every picture, at 8 bits each; and numbers for common words, ready-made. A phrase is the sum of its
words. The model doesn't work that way ("a clay golem" isn't clay plus golem), so the words' numbers
are first adjusted until the sums of tens of thousands of caption phrases land as near as they can
to the model's own answer for the phrase (teach).
"""

import argparse
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORDS = os.path.expanduser("~/Library/Caches/apelles-embed/looksearch/words-names.npz")
FILES = ("look.json", "look-words.bin", "look-pics.bin")
VERSION = 1
DIM = 160
CROWD = 0.7          # how much of what every word has in common to take away: some pictures suit any word
COMMON = 9500        # the words people use of pictures, commonest first
# Words left out: judgements of people, body parts, and words for living peoples and faiths. Matched by
# look they'd hold up some real person's picture as the answer. (Titles and tags are still searched for
# them.) Kept on purpose, and said so on the AI page: roles from stories and games (thief, beggar, hag),
# and roman, greek, egyptian, viking and aztec, which mostly mean the ancient ones. Black and white are
# kept as colours; look.js won't use them of a person.
LEAVE_OUT = re.compile(
    r"^(nude|naked|nudity|sex|sexy|sexual|erotic|porn\w*|breasts?|nipples?|genital\w*|penis|vagina|buttocks|topless|"
    r"slaves?|slavery|negro\w*|nazis?|holocaust|swastikas?|hitler|terrorists?|rape|rapist|lynch\w*|genocide|"
    r"savages?|primitive|natives?|tribes?|tribal|tribesm[ae]n|gyps(y|ies)|indians?|blacks|whites|asians?|africans?|arabs?|jews?|jewish|"
    r"muslims?|islamic|chinese|japanese|orientals?|aboriginals?|eskimos?|"
    r"abyssinians?|afghans?|afro|americans?|arabian|arabic|australians?|austrians?|balinese|basques?|bavarian|belgians?|brahmans?|"
    r"brazilians?|british|bulgarians?|burmese|canadians?|caribbean|cherokees?|cossacks?|cuban|czech|dalmatian|danish|dutch|"
    r"english|ethiopians?|europeans?|filipino|finnish|french|germans?|hawaiians?|hindus?|hungarians?|indigenous|indonesian|"
    r"iranians?|irish|israelis?|italians?|korean|koreans|kurdish|kurds?|lapps?|latino|lankan|maoris?|mayans?|mexicans?|mongolians?|"
    r"mongols?|moors?|moroccans?|navajos?|nigerians?|norwegians?|pakistani|persians?|peruvian|pygm(y|ies)|polish|polynesian|portuguese|"
    r"pueblo|rajasthani|romani|romanian|russians?|saudi|scottish|siamese|sioux|spanish|swedish|swiss|syrians?|taiwanese|tartars?|"
    r"thai|tibetans?|turks?|turkish|ukrainians?|vietnamese|welsh|zulus?|"
    r"buddhists?|catholics?|christians?|protestants?|"
    r"nudes|bikinis?|lingerie|courtesans?|prostitutes?|race|"
    r"retarded|cripples?|crippled|fat|obese|ugly|stupid|beautiful|attractive|pretty|handsome|exotic|lazy|criminals?|gay|lesbian|transgender)$")


def word_list(captions, rows):
    """The commonest caption words, every English-looking word our own titles and tags use twice or
    more, the vocabulary's, and looks.json's "always". captions: [[word, pictures]], commonest first."""
    sys.path.insert(0, os.path.join(ROOT, "tools"))
    from collections import Counter
    known = {w for w, _ in captions}
    mine = Counter(w for r in rows for w in set(re.findall(r"[a-z]{3,}", (r[1] + " " + r[12]).lower())))
    vocab = json.load(open(os.path.join(ROOT, "catalogue", "vocab.json")))["terms"]
    out = {w for w, _ in captions[:COMMON] if len(w) > 2} | {w for w, n in mine.items() if n >= 2 and w in known}
    out |= {w for t, i in vocab.items() for a in [t, *i.get("also", [])] for w in re.findall(r"[a-z]{3,}", a.lower())}
    out |= set(json.load(open(os.path.join(ROOT, "catalogue", "looks.json")))["always"])
    return sorted(w for w in out if not LEAVE_OUT.match(w))


def make_words(args):
    os.environ["HF_HUB_OFFLINE"] = "1"
    sys.path.insert(0, os.path.join(args.apelles, "tools"))
    import embed
    import numpy as np
    os.makedirs(os.path.dirname(WORDS), exist_ok=True)
    rows = json.load(open(os.path.join(ROOT, "site", "data", "list.json")))["rows"]
    words = word_list(json.load(open(args.captions)), rows)
    looks = json.load(open(os.path.join(ROOT, "catalogue", "looks.json")))["looks"]
    phrases = sorted({d for ds in looks.values() for d in ds})
    model, proc = embed.load("siglip2-so400m", args.device)

    def ask(say):
        return np.concatenate([embed.embed_texts(model, proc, say[i:i + 256], args.device) for i in range(0, len(say), 256)])
    vec = ask(["a picture of a " + w for w in words] + ["a picture of " + d for d in phrases])
    shared = CROWD * vec[:len(words)].mean(0)
    vec -= shared
    if args.phrases:
        at = {w: i for i, w in enumerate(words)}
        lessons = [(p, [at[w] for w in p.split() if w in at]) for p in json.load(open(args.phrases))]
        lessons = [(p, r) for p, r in lessons if len(r) > 1]
        answers = ask(["a picture of a " + p for p, _ in lessons])
        import similar
        matrix = similar.load(args.vectors)[1]
        vec[:len(words)] = teach(vec[:len(words)], [r for _, r in lessons], answers - shared, np.asarray(matrix[::3], "f4"), args.device)
    np.savez(WORDS, vec=vec.astype("f2"), words=np.array(words), phrases=np.array(phrases))
    print(f"{len(words)} words and {len(phrases)} descriptions -> {WORDS}")


def describe(args):
    """New descriptions for looks.json, beside the words already worked out (words): what every word
    has in common is measured again, since it's taken off the descriptions too."""
    os.environ["HF_HUB_OFFLINE"] = "1"
    sys.path.insert(0, os.path.join(args.apelles, "tools"))
    import embed
    import numpy as np
    z = np.load(args.start or WORDS, allow_pickle=False)
    words, had = z["words"].tolist(), z["phrases"].tolist()
    looks = json.load(open(os.path.join(ROOT, "catalogue", "looks.json")))["looks"]
    phrases = sorted({d for ds in looks.values() for d in ds})
    model, proc = embed.load("siglip2-so400m", args.device)

    def ask(say):
        return np.concatenate([embed.embed_texts(model, proc, say[i:i + 256], args.device) for i in range(0, len(say), 256)])
    vec = ask(["a picture of " + d for d in phrases]) - CROWD * ask(["a picture of a " + w for w in words]).mean(0)
    both = [(phrases.index(p), len(words) + i) for i, p in enumerate(had) if p in phrases]
    off = max(float(np.abs(vec[a] - z["vec"][b]).max()) for a, b in both)
    assert off < 0.002, f"the old descriptions come out differently now (by {off:.4f}): run words instead"
    np.savez(WORDS, vec=np.concatenate([z["vec"][:len(words)], vec.astype("f2")]), words=z["words"], phrases=np.array(phrases))
    print(f"{len(words)} words kept, {len(phrases)} descriptions ({len(set(phrases) - set(had))} new) -> {WORDS}")


def teach(vec, rows, answers, pics, device, rounds=40, hold=0.05):
    """Adjust the words' numbers so that the sum for each phrase (rows: its words' positions) points
    where the model's answer for the phrase does, as pictures see it: only differences that change
    some picture's score count. A word keeps close to its own answer (hold), which it must still give
    alone. The length it ends up with is its say in a phrase: "clay" counts for more than "large"."""
    import numpy as np
    import torch
    x = pics - pics.mean(0)
    w, v = np.linalg.eigh(x.T @ x / len(x))
    see = torch.tensor(v * np.sqrt(np.maximum(w, 0)), dtype=torch.float32, device=device)      # what pictures can tell apart
    own = torch.tensor(vec, dtype=torch.float32, device=device) @ see
    want = torch.nn.functional.normalize(torch.tensor(answers, dtype=torch.float32, device=device) @ see, dim=1)
    size = own.norm(dim=1).mean()
    own = own / size
    flat = torch.tensor([i for r in rows for i in r], device=device)
    which = torch.tensor([n for n, r in enumerate(rows) for _ in r], device=device)
    move = torch.zeros_like(own, requires_grad=True)
    loud = torch.zeros(len(own), 1, device=device, requires_grad=True)
    opt = torch.optim.Adam([{"params": [move], "lr": 0.01}, {"params": [loud], "lr": 0.03}])
    for n in range(rounds * 10):
        said = (own + move) * loud.exp()
        total = torch.zeros(len(rows), own.shape[1], device=device).index_add(0, which, said[flat])
        off = 1 - (torch.nn.functional.normalize(total, dim=1) * want).sum(1).mean()
        alone = 1 - torch.nn.functional.cosine_similarity(own + move, own, dim=1).mean()
        loss = off + alone + hold * (loud ** 2).mean()
        opt.zero_grad(); loss.backward(); opt.step()
        if n in (0, rounds * 10 - 1):
            print(f"  phrases {1 - off.item():.3f} alike, words alone {1 - alone.item():.3f}")
    back = torch.linalg.pinv(see.cpu().double()).float().to(device)
    out = ((own + move) * loud.exp() * size) @ back
    return out.detach().cpu().numpy()


def checksum(ids):
    """As site/pictures/js/look.js: the tables fit one export's list only."""
    x = 2166136261
    for i in ids:
        for k in range(4):
            x = ((x ^ ((i >> (8 * k)) & 255)) * 16777619) & 0xFFFFFFFF
    return x


def fit(pics, words, dim=DIM):
    """pics: rows of the model's numbers; words: the same, less what they share. Returns (pics, words) cut to dim columns whose
    products best keep the full word-by-picture scores, and the scale of each column at 8 bits."""
    import numpy as np
    x = pics - pics.mean(0)
    t = words
    lt = np.linalg.cholesky(t.T @ t / len(t) + 1e-7 * np.eye(t.shape[1]))
    lx = np.linalg.cholesky(x.T @ x / len(x) + 1e-7 * np.eye(x.shape[1]))
    u, s, vt = np.linalg.svd(lt.T @ lx)
    root = np.sqrt(s[:dim])
    a = t @ np.linalg.solve(lt.T, u[:, :dim] * root)
    b = x @ np.linalg.solve(lx.T, vt[:dim].T * root)
    sa, sb = np.abs(a).max(0) / 127, np.abs(b).max(0) / 127
    return np.round(b / sb).astype("i1"), np.round(a / sa).astype("i1"), sa * sb


def make(ids, vectors, words_file=WORDS):
    """ids: the published pictures in list.json's order. vectors: similar.load()'s. A picture without
    a vector gets a row of noughts and never matches by look; more than 1 in 100 of them, or words
    out of date, is a mistake, and stops here, before anything is written. Returns what save() writes."""
    import numpy as np
    rows, matrix = vectors
    missing = [i for i in ids if "C%d" % i not in rows]
    assert len(missing) <= len(ids) / 100, f"{len(missing)} published pictures have no vector, e.g. {missing[:3]}: run apelles's embed-update.py"
    looks = json.load(open(os.path.join(ROOT, "catalogue", "looks.json")))["looks"]
    z = np.load(words_file, allow_pickle=False)
    words, phrases = z["words"].tolist(), z["phrases"].tolist()
    stale = sorted({d for ds in looks.values() for d in ds} - set(phrases))
    assert not stale, f"catalogue/looks.json has new descriptions, e.g. {stale[0]!r}: run tools/looks.py words"
    have = [n for n, i in enumerate(ids) if "C%d" % i in rows]
    pics = np.asarray(matrix[[rows["C%d" % ids[n]] for n in have]], "f8")
    pics /= np.linalg.norm(pics, axis=1, keepdims=True)
    fitted, a, scale = fit(pics, z["vec"].astype("f8"))
    b = np.zeros((len(ids), fitted.shape[1]), "i1")
    b[have] = fitted
    at = {p: len(words) + i for i, p in enumerate(phrases)}
    return b, a, {"v": VERSION, "dim": DIM, "n": len(ids), "ids": checksum(ids), "scale": [float("%.5g" % s) for s in scale],
               "words": words + [""] * len(phrases), "looks": {k: [at[d] for d in ds] for k, ds in looks.items()}}


def save(tables, out_dir):
    b, a, meta = tables
    b.tofile(os.path.join(out_dir, "look-pics.bin"))
    a.tofile(os.path.join(out_dir, "look-words.bin"))
    json.dump(meta, open(os.path.join(out_dir, "look.json"), "w"), separators=(",", ":"))
    return b.nbytes + a.nbytes


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("what", choices=["words", "describe", "write"], help="write: refit site/data/look* to the export already there")
    ap.add_argument("--apelles", help="the checkout holding tools/embed.py")
    ap.add_argument("--captions", help="[[word, count]] from picture captions, commonest first")
    ap.add_argument("--phrases", help="[phrase], short ones from picture captions, to teach the words")
    ap.add_argument("--vectors", default=os.path.expanduser("~/Library/Caches/apelles-embed/emb/siglip2-so400m"))
    ap.add_argument("--device", default="mps")
    ap.add_argument("--start", help="describe: the words file to start from, if not WORDS")
    args = ap.parse_args()
    if args.what == "describe":
        return describe(args)
    if args.what == "words":
        return make_words(args)
    import similar
    out = os.path.join(ROOT, "site", "data")
    ids = [r[0] for r in json.load(open(os.path.join(out, "list.json")))["rows"]]
    print(f"{save(make(ids, similar.load(args.vectors)), out) / 1e6:.1f} MB of search by look for {len(ids)} pictures")


if __name__ == "__main__":
    main()
