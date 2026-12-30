"""The link-preview lookup files: python3 -m unittest discover tests"""
import json
import os
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import leakcheck  # noqa: E402
import previews  # noqa: E402

FIELDS = ["id", "title", "artist", "collection", "book", "year", "kind", "tw", "th", "w", "h", "blur", "tags", "v", "est"]
LIST = {"v": 2, "fields": FIELDS, "artists": ["Unknown artist", "A. Smith"], "books": ["", "Old Tales"], "rows": [
    [1001000001, "Troll", 1, 0, 1, 1904, "", 640, 900, 1, 1, 0, "", "aa", ""],
    [1001000002, "Bather", 0, 0, 0, 0, "", 640, 900, 1, 1, 1, "", "bb", "1877–1914"],
    [1001000200, "Mill: plan", 0, 0, 1, 1850, "", 700, 640, 1, 1, 0, "", "cc", ""]]}
PLANS = {"fields": ["slug", "name", "type", "country", "region", "floors", "from", "to", "plans", "others"],
         "places": [["a-mill-wales", "A mill", "mill", "Wales", "", [], 1850, 1850, [1001000002, 1001000200], []],
                    ["a-bath", "A bath", "baths", "", "", [], 0, 0, [1001000002], []]]}


class Previews(unittest.TestCase):
    def test_rows(self):
        out = previews.build(LIST, PLANS)
        rows = out[str(1001000001 // 200)]
        self.assertEqual(rows["1001000001"], ["Troll", "A. Smith, Old Tales, 1904", 640, 900, "aa"])
        self.assertIn("1001000200", out[str(1001000200 // 200)])

    def test_blurred_has_no_image(self):
        out = previews.build(LIST, PLANS)
        self.assertEqual(out[str(1001000002 // 200)]["1001000002"], ["Bather", "about 1877–1914"])
        place = lambda s: out[f"plan-{previews.place_file(s)}"][s]
        self.assertEqual(place("a-mill-wales"), ["A mill", "Wales. 2 plans. 1850", 700, 640, "cc", 1001000200])
        self.assertEqual(place("a-bath"), ["A bath", "Plan"])

    def test_same_file_as_the_worker(self):
        # the same two are in tests/previews.test.mjs
        self.assertEqual(previews.place_file("a-house-at-pompeii-italy"), 36)
        self.assertEqual(previews.place_file("harlech-castle-wales"), 19)

    def leaks(self, rows):
        with tempfile.TemporaryDirectory() as t:
            site = os.path.join(t, "pages")
            data = os.path.join(site, "data")
            os.makedirs(os.path.join(data, "c")); os.makedirs(os.path.join(data, "preview")); os.makedirs(os.path.join(t, "img"))
            put = lambda n, v: json.dump(v, open(os.path.join(data, n), "w"))
            put("list.json", LIST); put("config.json", {"collections": []}); put("preview/1.json", rows)
            put("preview/plan-1.json", {"a-bath": ["A bath", "Plan"]})
            findings = []
            leakcheck.check_bundle(False, [], findings, t, site, os.path.join(t, "img"))
            return [f for f in findings if "preview" in f]

    def test_the_leak_check_looks_at_previews(self):
        self.assertEqual(self.leaks({"1001000002": ["Bather", ""], "1001000001": ["Troll", "", 1, 1, "a"]}), [])
        self.assertIn("blurred", self.leaks({"1001000002": ["Bather", "", 640, 900, "bb"]})[0])
        self.assertIn("published", self.leaks({"1009000001": ["Private", ""]})[0])


if __name__ == "__main__":
    unittest.main()
