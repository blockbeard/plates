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

    def test_a_turned_token_keeps_its_middle(self):
        im = Image.new("RGB", (200, 100), "white")
        im.paste((200, 0, 0), (150, 10, 170, 30))      # a red mark, its middle at (.8, .2)
        for turn in (0, 90, 180, -90):
            t, x, y = tokens.turned(im, .8, .2, turn)
            self.assertEqual(t.size, (200, 100) if turn in (0, 180) else (100, 200))
            self.assertEqual(t.getpixel((round(x * t.size[0]), round(y * t.size[1]))), (200, 0, 0), turn)
        self.assertLess(tokens.turned(im, .8, .2, -90)[2], .5)       # anticlockwise: the right-hand end goes to the top
        self.assertEqual(tokens.check(self.data(pictures=[[1, .5, .5, .4, -90]]), {1: 0}), [])
        self.assertTrue(tokens.check(self.data(pictures=[[1, .5, .5, .4, 45]]), {1: 0}))

    def test_contrast_stretches_the_whole_picture(self):
        im = Image.new("RGB", (3, 1))
        im.putdata([(35, 35, 35), (125, 125, 125), (230, 215, 125)])
        out = tokens.contrast(im, 35, 215)
        self.assertEqual([out.getpixel((n, 0)) for n in range(3)], [(0, 0, 0), (128, 128, 128), (255, 255, 128)])
        self.assertEqual(tokens.check(self.data(pictures=[[1, .5, .5, .4, 0, [35, 215]]]), {1: 0}), [])
        for bad in ([35], [200, 100], [0, 300]):
            self.assertTrue(tokens.check(self.data(pictures=[[1, .5, .5, .4, 0, bad]]), {1: 0}), bad)

    def test_the_list_itself(self):
        d = json.loads((ROOT / "catalogue/creatures.json").read_text())
        rows = {p[0]: 0 for c in d["creatures"] for p in c["pictures"]}
        self.assertEqual(tokens.check(d, rows), [])


if __name__ == "__main__":
    unittest.main()
