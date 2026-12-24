"""tools/looks.py: the words left out, and what the cut-down tables keep. (numpy only, else skipped)"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tools"))
import looks  # noqa: E402

try:
    import numpy as np
except ImportError:
    np = None


class Words(unittest.TestCase):
    def test_words_judging_people_are_left_out(self):
        rows = [[1, "The savage and the owl", 0, 0, 0, 0, "", 0, 0, 0, 0, 0, "Owls"]] * 2
        out = looks.word_list([["owl", 9], ["savage", 8], ["ugly", 7], ["tower", 6], ["of", 5]], rows)
        self.assertIn("owl", out)
        self.assertIn("tower", out)
        self.assertNotIn("of", out)
        for w in ("savage", "ugly", "nude"):
            self.assertNotIn(w, out)

    def test_living_peoples_are_left_out_and_the_ones_the_ai_page_names_are_kept(self):
        for w in "irish korean maori zulu navajo cherokee hindu moor jewish blacks whites persian".split():
            self.assertTrue(looks.LEAVE_OUT.match(w), w)
        for w in "roman greek egyptian viking aztec black white thief beggar hag".split():
            self.assertFalse(looks.LEAVE_OUT.match(w), w)

    def test_every_described_game_word_is_lower_case_and_described(self):
        import json
        d = json.load(open(os.path.join(looks.ROOT, "catalogue", "looks.json")))["looks"]
        for k, v in d.items():
            self.assertEqual(k, k.lower())
            self.assertTrue(v and all(x == x.lower().replace(" i ", " I ") for x in v), k)


@unittest.skipUnless(np, "needs numpy")
class Tables(unittest.TestCase):
    def test_the_best_picture_survives_the_cut(self):
        rng = np.random.default_rng(1)
        base = rng.normal(size=(12, 40))                 # what's in the pictures: 12 kinds of thing
        kind = rng.integers(0, 12, 600)
        pics = base[kind] + rng.normal(size=(600, 40)) * .3
        words = np.concatenate([base, rng.normal(size=(200, 12)) @ base * .3])
        b, a, scale = looks.fit(pics, words, dim=12)
        self.assertEqual((b.dtype, a.dtype, b.shape, a.shape), (np.int8, np.int8, (600, 12), (212, 12)))
        for k in range(12):
            s = (a[k] * scale) @ b.T.astype(float)
            self.assertEqual(kind[int(s.argmax())], k)

    def test_too_many_pictures_without_a_vector_stops_it(self):
        with self.assertRaises(AssertionError):
            looks.make([1, 2, 3], ({"C1": 0}, np.ones((1, 4))))


if __name__ == "__main__":
    unittest.main()
