"""python3 -m unittest discover tests   (from the repo root)"""

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "tools"))
import argparse  # noqa: E402
import json  # noqa: E402
from export import EXPLICIT, NUDITY, ROOT, check, choose_copies, download_sizes, file_version, needs_blur, with_tags, with_title, working_life  # noqa: E402


def m(i, group, ok, pixels):
    return {"id": i, "group": group, "ok": ok, "pixels": pixels}


class ChooseCopies(unittest.TestCase):
    def test_largest_publishable_copy_wins(self):
        chosen, covered = choose_copies([m(1, 1, True, 100), m(2, 1, True, 400), m(3, 1, True, 200)])
        self.assertEqual(chosen, {2})
        self.assertEqual(covered, {1, 2, 3})

    def test_a_bought_scan_kept_by_apelles_gives_way_to_a_free_one(self):
        # apelles kept 1 (the bought pack's large scan); 2 is the smaller Commons copy
        chosen, covered = choose_copies([m(1, 1, False, 0), m(2, 1, True, 50)])
        self.assertEqual(chosen, {2})
        self.assertIn(1, covered)

    def test_no_publishable_copy_means_nothing_is_chosen(self):
        chosen, covered = choose_copies([m(1, 1, False, 0), m(2, 1, False, 0)])
        self.assertEqual(chosen, set())
        self.assertEqual(covered, set())

    def test_pictures_are_chosen_separately(self):
        chosen, _ = choose_copies([m(1, 1, True, 10), m(5, 5, True, 10), m(6, 5, True, 20)])
        self.assertEqual(chosen, {1, 6})

    def test_one_explicit_copy_holds_every_copy(self):
        explicit = dict(m(1, 1, False, 0), explicit=True)
        chosen, covered = choose_copies([explicit, m(2, 1, True, 50)])
        self.assertEqual(chosen, set())
        self.assertEqual(covered, set())

    def test_a_tie_goes_to_the_older_id(self):
        chosen, _ = choose_copies([m(7, 7, True, 10), m(3, 7, True, 10)])
        self.assertEqual(chosen, {3})


class LeftOut(unittest.TestCase):
    ROW = {"artist": "", "key": "C1029000027", "collection": "victor-hugo-drawings", "title": "Carnet", "tags": "",
           "description": "", "grp": "Drawings", "nsfw": 0, "artist_dates": "1802–1885", "year": 1856, "date": "1856"}
    FACTS = {"nationality": "FR", "origin": "FR", "scan": "free"}

    def test_a_left_out_image_is_held_with_its_reason(self):
        args = argparse.Namespace(year=2026, thumbs="/nonexistent", left_out={"C1029000027": "a blank page"})
        self.assertEqual(check(self.ROW, self.FACTS, args), ("left out", "left out: a blank page"))

    def test_work_with_no_death_date_goes_by_its_age(self):
        facts = {"nationality": "US", "origin": "US", "scan": "free"}
        args = argparse.Namespace(year=2027, thumbs="/nonexistent", left_out={})
        for year, want in ((1877, "no file"), (1878, "unknown"), (1887, "unknown")):    # "no file": the rights passed
            self.assertEqual(check(dict(self.ROW, artist_dates="", year=year, image_licence=""), facts, args)[0], want, year)

    def test_the_list_is_well_formed(self):
        rows = json.load(open(os.path.join(ROOT, "catalogue", "left-out.json")))["images"]
        keys = [r["key"] for r in rows]
        self.assertEqual(len(keys), len(set(keys)))
        for r in rows:
            self.assertRegex(r["key"], r"^C\d{10}$")
            self.assertTrue(r["why"] and r["collection"])


class Blur(unittest.TestCase):
    ROW = {"artist": "", "key": "C1034000201", "title": "Conceptio Artis", "tags": "", "description": "", "grp": "Paintings"}

    def test_a_picture_marked_by_eye_is_blurred_though_its_words_are_clean(self):
        self.assertFalse(needs_blur(self.ROW, {}))
        self.assertEqual(needs_blur(self.ROW, {"C1034000201": 2}), 2)

    def test_words_still_blur(self):
        self.assertEqual(needs_blur(dict(self.ROW, tags="naked"), {}), 1)

    def test_a_word_that_isnt_nudity_can_be_waved_through(self):
        flytrap = dict(self.ROW, title="The Venus flytrap")
        self.assertEqual(needs_blur(flytrap, {}), 1)
        self.assertEqual(needs_blur(flytrap, {}, {"C1034000201"}), 0)

    def test_the_list_is_well_formed(self):
        marks = json.load(open(os.path.join(ROOT, "catalogue", "blur.json")))
        rows = marks["images"] + marks["show"]
        keys = [r["key"] for r in rows]
        self.assertEqual(len(keys), len(set(keys)))
        for r in rows:
            self.assertRegex(r["key"], r"^C\d{10}$")
            self.assertTrue(r["why"] and r["collection"])


class WrittenTags(unittest.TestCase):
    def test_they_fill_a_gap_but_never_replace_the_sources_own(self):
        written = {"C1": "dragon; cave"}
        self.assertEqual(with_tags({"key": "C1", "tags": ""}, written)["tags"], "dragon; cave")
        self.assertEqual(with_tags({"key": "C1", "tags": None}, written)["tags"], "dragon; cave")
        self.assertEqual(with_tags({"key": "C1", "tags": "wyrm"}, written)["tags"], "wyrm")
        self.assertEqual(with_tags({"key": "C2", "tags": ""}, written)["tags"], "")

    def test_the_list_is_well_formed(self):
        for key, tags in json.load(open(os.path.join(ROOT, "catalogue", "tags.json")))["tags"].items():
            with self.subTest(key):
                self.assertRegex(key, r"^C\d+$")
                each = tags.split("; ")
                self.assertTrue(all(t and t == t.strip() and ";" not in t for t in each))
                self.assertEqual(len(each), len(set(each)))
                # a tag must not blur or hold a picture by accident: blur.json is for that
                self.assertIsNone(NUDITY.search(tags) or EXPLICIT.search(tags))


class CorrectedTitles(unittest.TestCase):
    FIX = {"C1": {"was": "Giraffe", "title": "Llama"}}

    def test_a_wrong_title_is_replaced_and_others_are_left_alone(self):
        self.assertEqual(with_title({"key": "C1", "title": "Giraffe"}, self.FIX)["title"], "Llama")
        self.assertEqual(with_title({"key": "C2", "title": "Giraffe"}, self.FIX)["title"], "Giraffe")

    def test_it_stops_if_the_catalogue_title_has_changed(self):
        with self.assertRaises(SystemExit):
            with_title({"key": "C1", "title": "Alpaca"}, self.FIX)

    def test_a_wrong_group_is_replaced_and_stops_if_the_catalogue_changes(self):
        fix = {"C1": {"was": "Boar", "title": "Bat", "was_group": "Pigs", "group": "Bats"}}
        self.assertEqual(with_title({"key": "C1", "title": "Boar", "grp": "Pigs"}, fix)["grp"], "Bats")
        with self.assertRaises(SystemExit):
            with_title({"key": "C1", "title": "Boar", "grp": "Bears"}, fix)

    def test_the_list_is_well_formed(self):
        rows = json.load(open(os.path.join(ROOT, "catalogue", "titles.json")))["titles"]
        self.assertEqual(len(rows), len({r["key"] for r in rows}))
        for r in rows:
            self.assertRegex(r["key"], r"^C\d{10}$")
            self.assertTrue(r["title"] and r["collection"] and r["title"] != r["was"])
            self.assertEqual("group" in r, "was_group" in r)
            self.assertIsNone(NUDITY.search(r["title"]) or EXPLICIT.search(r["title"]))


class OpenLicence(unittest.TestCase):
    ROW = {"artist": "", "key": "C1036000001", "collection": "terrible-character-portraits", "title": "Troll 3", "tags": "",
           "description": "", "grp": "Terrible Character Portraits", "nsfw": 0, "artist_dates": None,
           "year": 2011, "date": "", "image_licence": "CC BY 3.0 (Jeff Preston)"}
    FACTS = {"scan": "free", "licence": {"name": "CC BY 3.0", "url": "u", "credit": "c"}}

    def args(self, tmp):
        return argparse.Namespace(year=2026, thumbs=tmp, left_out={})

    def test_licensed_art_skips_the_public_domain_check(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            open(os.path.join(tmp, "C1036000001.webp"), "wb").close()
            status, v, s = check(self.ROW, self.FACTS, self.args(tmp))
            self.assertEqual(status, "ok")
            self.assertIn("CC BY 3.0", v.reason)
            # without the licence fact the same picture is held: no death year, CC BY scan
            self.assertNotEqual(check(self.ROW, {"nationality": "US", "origin": "US", "scan": "free"},
                                      self.args(tmp))[0], "ok")

    def test_left_out_and_explicit_still_apply(self):
        args = argparse.Namespace(year=2026, thumbs="/nonexistent", left_out={"C1036000001": "x"})
        self.assertEqual(check(self.ROW, self.FACTS, args)[0], "left out")
        self.assertEqual(check(dict(self.ROW, nsfw=2), self.FACTS, args)[0], "explicit")

    def test_every_licensed_collection_has_a_credit_and_url(self):
        facts = json.load(open(os.path.join(ROOT, "catalogue", "collections.json")))["collections"]
        for slug, f in facts.items():
            if "licence" in f:
                self.assertTrue(f["licence"]["credit"] and f["licence"]["url"].startswith("https://"), slug)
                self.assertNotIn("NC", f["licence"]["name"], slug)      # nothing non-commercial
                self.assertNotIn("ND", f["licence"]["name"], slug)


class Titles(unittest.TestCase):
    def test_catalogue_numbers_come_off(self):
        from export import clean_title
        cases = {
            "Celtic Fairy Tales MET DP330561": "Celtic Fairy Tales",
            "Forest Troll - NG.K&H.B.03222 - National Museum of Art, Architecture and Design": "Forest Troll",
            "Le Petit Chaperon Rouge, RP-P-OB-33.985": "Le Petit Chaperon Rouge",
            "En hoven litterat - NG.K&H.1954.0073-012 - National Museum of Art, Architecture and Design":
                "En hoven litterat",
            "The Ash Lad and the Troll - Google Art Project": "The Ash Lad and the Troll",
            "Kunstformen der Natur (Tafel 2) BHL47388026": "Kunstformen der Natur (Tafel 2)",
            "Acephala. - Muscheln LCCN2014645038": "Acephala. - Muscheln",
            "Inferno Canto 6 - Cerberus (148618330) (cropped)": "Inferno Canto 6 - Cerberus",
            "Skogtroll - Stavanger kunstmuseum - SG.0417": "Skogtroll",
            'Robin, the Friend" from The Complete Works of Béranger Met DP887519':
                '"Robin, the Friend" from The Complete Works of Béranger',
            "The Olive Fairy Book - P376": "The Olive Fairy Book - P376",      # not a known code: kept
            "HJFord-giant-enters": "HJFord giant enters",
        }
        for raw, want in cases.items():
            self.assertEqual(clean_title(raw, "grp"), want, raw)
        self.assertEqual(clean_title("MET DP330561", "The book"), "MET DP330561")   # never emptied


if __name__ == "__main__":
    unittest.main()


class Versions(unittest.TestCase):
    def test_a_file_version_follows_its_bytes(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            p = os.path.join(tmp, "C1.webp")
            open(p, "wb").write(b"one")
            a = file_version(p)
            open(p, "wb").write(b"two")
            self.assertRegex(a, r"^[0-9a-f]{8}$")
            self.assertNotEqual(a, file_version(p))

    def test_download_version_changes_with_the_original_or_the_settings(self):
        e = {"sha256": "aa", "f": "jpg", "a6": [1, 2], "a5": None}
        v = download_sizes(e, "aa", 2)["v"]
        self.assertRegex(v, r"^[0-9a-f]{8}$")
        self.assertEqual(v, download_sizes(e, "aa", 2)["v"])
        self.assertNotEqual(v, download_sizes(e, "aa", 3)["v"])
        self.assertNotEqual(v, download_sizes(dict(e, sha256="bb"), "bb", 2)["v"])
        self.assertIsNone(download_sizes(e, "bb", 2))


class WorkingLife(unittest.TestCase):
    def test_from_age_twenty_to_death(self):
        self.assertEqual(working_life("1857–1914"), "1877–1914")
        self.assertEqual(working_life("c. 1760–1849"), "1780–1849")

    def test_a_short_life_starts_at_birth(self):
        self.assertEqual(working_life("1900–1915"), "1915–1915")

    def test_nothing_without_both_years(self):
        for dates in ("", None, "1906–", "fl. 1850s", "1914–1857"):
            self.assertIsNone(working_life(dates))
