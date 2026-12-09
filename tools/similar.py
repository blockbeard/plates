"""Similar pictures for each picture page, from apelles's image vectors (plan §5, v1 item 4).

apelles keeps one SigLIP 2 vector per image (float16, L2-normalised; keys.json gives the row
order). Raw, those vectors mostly say who drew it: a Goble dragon's nearest pictures are all
Goble, and the next are Rackham, whatever their subject. So each collection's average vector is
taken away (most of it, ALPHA) before comparing, which leaves more of what is drawn: an owl then
finds other owls, a shipwreck finds ships and sea monsters.

The picture page already shows "More from <book>", so pictures from the same book (or the same
loose plates of a collection) are left out here, and no book or collection may fill the row.

Needs numpy; tools/export.py imports this only when the vectors are there.
"""

import json
import os

ALPHA = 0.7          # how much of the collection's average to take away (1.0 starts to lose the subject)
SHOW = 12            # pictures in the row
PER_BOOK = 2
PER_COLLECTION = 4
POOL = 300           # candidates looked at per picture, best first


def load(vectors_dir):
    """{key: row} and the matrix, or None if the vectors aren't on this machine."""
    kp, vp = os.path.join(vectors_dir, "keys.json"), os.path.join(vectors_dir, "vectors.npy")
    if not (os.path.exists(kp) and os.path.exists(vp)):
        return None
    import numpy as np
    keys = json.load(open(kp))
    return {k: i for i, k in enumerate(keys)}, np.load(vp)


def neighbours(items, vectors, alpha=ALPHA, show=SHOW, per_book=PER_BOOK, per_collection=PER_COLLECTION):
    """items: [(id, key, collection, book)]. Returns {id: [ids, most similar first]}; a picture
    without a vector gets nothing and is never offered."""
    import numpy as np
    rows, V = vectors
    have = [it for it in items if it[1] in rows]
    if not have:
        return {}
    X = V[[rows[it[1]] for it in have]].astype(np.float32)
    col = np.array([it[2] for it in have])
    for c in np.unique(col):
        m = col == c
        X[m] -= alpha * X[m].mean(axis=0)
    X /= np.linalg.norm(X, axis=1, keepdims=True)

    out = {}
    pool = min(POOL, len(have) - 1)
    for start in range(0, len(have), 1024):
        S = X[start:start + 1024] @ X.T
        top = np.argpartition(-S, pool, axis=1)[:, :pool + 1] if pool + 1 < len(have) else \
            np.tile(np.arange(len(have)), (S.shape[0], 1))
        for r in range(S.shape[0]):
            i = start + r
            me = have[i]
            cand = top[r][np.argsort(-S[r, top[r]])]
            books, cols, picked = {}, {}, []
            for j in cand:
                o = have[j]
                if j == i or (o[2] == me[2] and o[3] == me[3]):
                    continue
                b = (o[2], o[3])
                if books.get(b, 0) >= per_book or cols.get(o[2], 0) >= per_collection:
                    continue
                books[b] = books.get(b, 0) + 1
                cols[o[2]] = cols.get(o[2], 0) + 1
                picked.append(o[0])
                if len(picked) == show:
                    break
            out[me[0]] = picked
    return out
