import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "tools"))
import leakcheck  # noqa: E402
from export import block_of  # noqa: E402
try:
    from PIL import Image
    import small
except ImportError:          # Pillow isn't needed for the rest of the tests
    small = None


class Blocks(unittest.TestCase):
    def test_a_collection_has_one_block_of_numbers(self):
        self.assertEqual(block_of("a", [{"id": 1002000001}, {"id": 1002000999}]), 1002)
        with self.assertRaises(AssertionError):
            block_of("a", [{"id": 1002000001}, {"id": 1003000001}])

    def test_small_thumbnails_must_be_published(self):
        with tempfile.TemporaryDirectory() as d:
            for fn in ("C1001000001.webp", "C1005000002.webp", "C1001000001.webp.tmp"):
                open(os.path.join(d, fn), "w").close()
            found = []
            leakcheck.check_thumbs(d, {1001000001}, found)
            self.assertEqual(sorted(f.split("/", 1)[1] for f in found),
                             ["C1001000001.webp.tmp: not a published image", "C1005000002.webp: not a published image"])


@unittest.skipIf(small is None, "needs Pillow")
class Small(unittest.TestCase):
    def test_sizes(self):
        self.assertEqual(small.small_size(640, 853), (300, 400))
        self.assertEqual(small.small_size(645, 800), (323, 400))      # 322.5 rounds up, as in JavaScript
        self.assertIsNone(small.small_size(960, 400))

    def test_makes_what_is_new_or_remade_and_removes_the_rest(self):
        with tempfile.TemporaryDirectory() as d:
            a, b = os.path.join(d, "img"), os.path.join(d, "small")
            os.makedirs(a)
            for fn, size in (("C1.webp", (640, 960)), ("C2.webp", (960, 300)), ("C3.webp", (640, 640))):
                Image.new("RGB", size, "tan").save(os.path.join(a, fn))
            self.assertEqual(small.run(a, b, 1), (2, 0))
            self.assertEqual(sorted(os.listdir(b)), ["C1.webp", "C3.webp"])      # C2 is low enough already
            self.assertEqual(Image.open(os.path.join(b, "C1.webp")).size, (267, 400))
            self.assertEqual(small.run(a, b, 1), (0, 0))
            os.utime(os.path.join(a, "C1.webp"), (1, 1))                         # remade
            os.remove(os.path.join(a, "C3.webp"))                                # taken down
            self.assertEqual(small.run(a, b, 1), (1, 1))
            self.assertEqual(os.listdir(b), ["C1.webp"])


if __name__ == "__main__":
    unittest.main()
