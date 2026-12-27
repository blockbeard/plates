"""python3 -m unittest discover tests   (the token sets' art; needs Pillow)"""
import json, sys, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
try:
    from PIL import Image
    import tokens
except ImportError:
    Image = None


@unittest.skipUnless(Image, "Pillow isn't installed")
class Tokens(unittest.TestCase):
    def data(self, **over):
        c = {"name": "Rat", "type": "Beast", "sets": ["5e"], "pictures": [[1, .5, .5, .4]], **over}
        return {"sets": [{"key": "5e"}], "types": ["Beast"], "creatures": [c]}

    def test_good(self):
        self.assertEqual(tokens.check(self.data(), {1: 0}), [])

    def test_refuses_missing_and_blurred_pictures(self):
        self.assertIn("not in the published list", tokens.check(self.data(), {})[0])
        self.assertIn("blurred", tokens.check(self.data(), {1: 1})[0])

    def test_refuses_mistakes(self):
        self.assertTrue(tokens.check(self.data(type="Ghost"), {1: 0}))
        self.assertTrue(tokens.check(self.data(sets=["x"]), {1: 0}))
        self.assertTrue(tokens.check(self.data(pictures=[]), {1: 0}))
        two = self.data()
        two["creatures"].append({**two["creatures"][0], "name": "Mouse"})
        self.assertIn("same picture", tokens.check(two, {1: 0})[0])

    def test_a_crop_past_the_edge_takes_the_papers_colour(self):
        im = Image.new("RGB", (200, 100), (240, 230, 210))
        im.paste((10, 10, 10), (80, 30, 120, 70))
        out = tokens.square(im, .5, .5, 1.0, 100)      # 200 px across a picture 100 px tall
        self.assertEqual(out.size, (100, 100))
        self.assertEqual(out.getpixel((50, 2)), (240, 230, 210))
        self.assertLess(out.getpixel((50, 50))[0], 30)

    def test_the_list_itself(self):
        d = json.loads((ROOT / "catalogue/creatures.json").read_text())
        rows = {p[0]: 0 for c in d["creatures"] for p in c["pictures"]}
        self.assertEqual(tokens.check(d, rows), [])


if __name__ == "__main__":
    unittest.main()
