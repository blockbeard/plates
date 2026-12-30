import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "tools"))
import leakcheck  # noqa: E402


def rules(text, terms=()):
    found = []
    leakcheck.scan_text("f", text, list(terms), found)
    return [f.split(": ", 1)[1] for f in found]


class LeakCheck(unittest.TestCase):
    def test_private_places_are_caught(self):
        self.assertIn("a tailnet name", rules("see https://box.tail0a1b2c.ts.net/"))
        self.assertIn("a .local name", rules("ssh server.local"))
        self.assertIn("a mount path", rules("/mnt/data/pictures"))
        self.assertIn("a home folder", rules("/Users/someone/Developer"))
        self.assertIn("machine translation (NLLB)", rules("translated by NLLB"))
        # private names come from the local denylist, matched as plain phrases in any case
        self.assertEqual(rules("the Secret Collection, page 2", [("a private name", "secret collection")]),
                         ["a private name"])

    def test_art_words_are_not_hosts(self):
        # Athena, Prometheus and Atlas are in the pictures' titles; a CSS class isn't a host
        self.assertEqual(rules("Prometheus Bound; Atlas holding up the heavens; Athena"), [])
        self.assertEqual(rules(".local{margin:0}"), [])

    def test_owlbears_own_local_is_not_a_host_and_nothing_else_there_is_let_off(self):
        def at(where, text, terms=()):
            found = []
            leakcheck.scan_text(where, text, list(terms), found)
            return len(found)
        sdk = "site/owlbear/obr.js"
        self.assertEqual(at(sdk, "x;this.local=new ke(t)"), 0)
        self.assertEqual(at("site/js/home.js", "x;this.local=new ke(t)"), 1)
        self.assertEqual(at(sdk, "fetch('http://server.local/')"), 1)
        self.assertEqual(at(sdk, "this.local=new ke(secret-value)", [("a term", "secret-value")]), 1)

    def test_private_terms_give_the_line_not_the_text(self):
        found = []
        leakcheck.scan_text("a.txt", "one\ntwo secret-value here\n", [("a term", "SECRET-value")], found)
        self.assertEqual(found, ["a.txt:2: a term"])


    def test_download_sizes_must_be_published(self):
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            os.makedirs(os.path.join(d, "a6"))
            os.makedirs(os.path.join(d, "a5"))
            for fn in ("a6/C1001000001.jpg", "a5/C1001000001.jpg", "a6/C1005000002.png", "a6/notes.txt"):
                open(os.path.join(d, fn), "w").close()
            found = []
            leakcheck.check_sizes(d, {1001000001}, found)
            self.assertEqual(sorted(found), ["download sizes a6/C1005000002.png: not a published image",
                                             "download sizes a6/notes.txt: not a published image"])

    def test_a_staged_site_holds_no_dev_folders_and_only_published_thumbnails(self):
        import json, tempfile
        with tempfile.TemporaryDirectory() as d:
            site, img = os.path.join(d, "pages"), os.path.join(d, "img")
            os.makedirs(os.path.join(site, "data", "c"))
            os.makedirs(os.path.join(site, "dl"))
            os.makedirs(img)
            json.dump({"collections": [{"slug": "goya"}]}, open(os.path.join(site, "data", "config.json"), "w"))
            json.dump({"rows": [[1019000028]]}, open(os.path.join(site, "data", "list.json"), "w"))
            json.dump({"slug": "goya", "items": [{"id": 1019000028, "similar": []}]},
                      open(os.path.join(site, "data", "c", "goya.json"), "w"))
            for fn in ("C1019000028.webp", "C1005000001.webp"):
                open(os.path.join(img, fn), "w").close()
            found = []
            leakcheck.check_bundle(False, [], found, os.path.join(d, "none"), site, img)
            self.assertEqual(sorted(found), ["img/C1005000001.webp: not a published image",
                                             "staged site: dl/ must not go to Pages"])


if __name__ == "__main__":
    unittest.main()
