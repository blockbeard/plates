"""Similar pictures (tools/similar.py): the rules, on made-up vectors."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tools"))
import similar  # noqa: E402

try:
    import numpy as np
except ImportError:          # the export runs without numpy, just without similar pictures
    np = None


def vectors(spec):
    """spec: {key: [x, y, z]} -> what similar.load returns."""
    keys = list(spec)
    V = np.array([spec[k] for k in keys], dtype=np.float32)
    V /= np.linalg.norm(V, axis=1, keepdims=True)
    return {k: i for i, k in enumerate(keys)}, V.astype(np.float16)


@unittest.skipIf(np is None, "numpy not installed")
class Neighbours(unittest.TestCase):
    def test_same_book_is_left_out(self):
        items = [(1, "C1", "a", "Book"), (2, "C2", "a", "Book"), (3, "C3", "b", "Other")]
        v = vectors({"C1": [1, 0, 0], "C2": [1, 0.01, 0], "C3": [0, 1, 0]})
        out = similar.neighbours(items, v, alpha=0)
        self.assertEqual(out[1], [3])            # 2 is closer, but "More from Book" shows it

    def test_closest_first_and_capped(self):
        items = [(0, "C0", "x", "X")] + [(i, f"C{i}", "a", "A") for i in range(1, 6)] + [(9, "C9", "b", "B")]
        spec = {"C0": [1, 0, 0], "C9": [1, 0.5, 0]}
        spec.update({f"C{i}": [1, 0.1 * i, 0] for i in range(1, 6)})
        out = similar.neighbours(items, vectors(spec), alpha=0, per_book=2, per_collection=4)
        self.assertEqual(out[0], [1, 2, 9])      # only two from book A, however close the rest

    def test_without_a_vector(self):
        items = [(1, "C1", "a", ""), (2, "C2", "b", ""), (3, "C3", "c", "")]
        out = similar.neighbours(items, vectors({"C1": [1, 0, 0], "C2": [0, 1, 0]}), alpha=0)
        self.assertNotIn(3, out)
        self.assertEqual(out[1], [2])
        self.assertNotIn(3, out[2])

    def test_missing_vectors_dir(self):
        self.assertIsNone(similar.load("/nonexistent"))


if __name__ == "__main__":
    unittest.main()
