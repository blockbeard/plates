import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "tools"))
try:
    from PIL import Image
    import sizes
except ImportError:          # Pillow isn't needed for the rest of the tests
    sizes = None


@unittest.skipIf(sizes is None, "needs Pillow")
class Sizes(unittest.TestCase):
    def test_a6_and_a5_by_the_long_edge_never_upscaled(self):
        self.assertEqual(sizes.plan(4000, 6000), {"a6": (1165, 1748), "a5": (1653, 2480)})
        self.assertEqual(sizes.plan(2000, 1500), {"a6": (1748, 1311), "a5": (2000, 1500)})
        self.assertEqual(sizes.plan(900, 1200), {"a6": (900, 1200), "a5": None})   # a pack's item

    def make(self, im, ext="png"):
        d = tempfile.mkdtemp()
        src = os.path.join(d, "src." + ext)
        im.save(src)
        for n in ("a6", "a5"):
            os.makedirs(os.path.join(d, n))
        return sizes.make(("C1", src, "abc", d)), d

    def test_a_cutout_stays_png_with_its_transparency(self):
        im = Image.new("RGBA", (2000, 3000), (0, 0, 0, 0))
        im.paste((20, 20, 20, 255), (500, 500, 1500, 2500))
        (key, entry, err), d = self.make(im)
        self.assertIsNone(err)
        self.assertEqual((entry["f"], entry["a6"], entry["a5"]), ("png", [1165, 1748], [1653, 2480]))
        out = Image.open(os.path.join(d, "a6", "C1.png"))
        self.assertEqual(out.mode, "RGBA")
        self.assertEqual(round(out.info["dpi"][0]), 300)

    def test_a_few_clear_pixels_are_flattened_onto_white(self):
        im = Image.new("RGBA", (1000, 1000), (10, 10, 10, 255))
        im.paste((0, 0, 0, 0), (0, 0, 10, 10))          # 0.01% see-through, a scanner's edge
        (key, entry, err), d = self.make(im)
        self.assertEqual(entry["f"], "jpg")
        out = Image.open(os.path.join(d, "a6", "C1.jpg"))
        self.assertGreater(out.getpixel((2, 2))[0], 240)  # white, not whatever was under it

    def test_exif_rotation_is_applied(self):
        im = Image.new("RGB", (3000, 2000), "white")
        exif = Image.Exif()
        exif[0x0112] = 6
        d = tempfile.mkdtemp()
        src = os.path.join(d, "src.jpg")
        im.save(src, exif=exif)
        for n in ("a6", "a5"):
            os.makedirs(os.path.join(d, n))
        key, entry, err = sizes.make(("C1", src, "abc", d))
        self.assertEqual(entry["a5"], [1653, 2480])
        self.assertEqual(Image.open(os.path.join(d, "a5", "C1.jpg")).size, (1653, 2480))

    def test_a_truncated_original_is_made_anyway_with_a_note(self):
        import random
        rnd = random.Random(1)                             # noise, so the JPEG has real bytes to lose
        im = Image.frombytes("RGB", (1200, 1600), bytes(rnd.getrandbits(8) for _ in range(1200 * 1600 * 3)))
        d = tempfile.mkdtemp()
        src = os.path.join(d, "src.jpg")
        im.save(src, quality=90)
        data = open(src, "rb").read()
        open(src, "wb").write(data[:-2000])                # cut short, like Grandville's on Commons
        for n in ("a6", "a5"):
            os.makedirs(os.path.join(d, n))
        key, entry, err = sizes.make(("C1", src, "abc", d))
        self.assertIsNotNone(entry)
        self.assertIn("truncated", err)
        self.assertTrue(os.path.exists(os.path.join(d, "a6", "C1.jpg")))
        self.assertFalse(sizes.ImageFile.LOAD_TRUNCATED_IMAGES)   # switched back off afterwards

    def test_an_unreadable_file_still_fails(self):
        d = tempfile.mkdtemp()
        src = os.path.join(d, "src.jpg")
        open(src, "wb").write(b"not an image")
        key, entry, err = sizes.make(("C1", src, "abc", d))
        self.assertIsNone(entry)
        self.assertIn("C1", err)

    def test_hosted_pictures_are_made_again_only_when_the_original_changes(self):
        d = tempfile.mkdtemp()
        e = {"sha256": "abc", "f": "jpg", "a6": [10, 10], "a5": None}
        self.assertFalse(sizes.is_done(e, "abc", "C1", d))                  # its file isn't here
        self.assertTrue(sizes.is_done(e, "abc", "C1", d, hosted=True))      # but the host has it
        self.assertFalse(sizes.is_done(e, "new", "C1", d, hosted=True))
        self.assertFalse(sizes.is_done(None, "abc", "C1", d, hosted=True))
        os.makedirs(os.path.join(d, "a6"))
        open(os.path.join(d, "a6", "C1.jpg"), "wb").close()
        self.assertTrue(sizes.is_done(e, "abc", "C1", d))


if __name__ == "__main__":
    unittest.main()
