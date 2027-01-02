"""python3 -m unittest discover tests   (from the repo root)"""

import json
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "tools"))
from rights import (Facts, classify, classify_artist, death_year, scan_ok, years_in, PD_BOTH, UK_PROTECTED, US_PROTECTED,  # noqa: E402
                    UNKNOWN)

Y = 2026


class DeathYear(unittest.TestCase):
    def test_parses(self):
        self.assertEqual(death_year("1857–1914"), 1914)
        self.assertEqual(death_year("c. 1760–c. 1849"), 1849)
        self.assertEqual(death_year("1760-1849"), 1849)
        self.assertIsNone(death_year("1906–"))
        self.assertIsNone(death_year(""))
        self.assertIsNone(death_year(None))


class ClassifyArtist(unittest.TestCase):
    """The credits in catalogue/artists.json: joint authors, government surveys, American books."""

    def check(self, says, year, status, build=Y):
        v = classify_artist(says, year, build)
        self.assertEqual(v and v.status, status, v and v.reason)

    def test_joint_authors_go_by_the_last_to_die(self):
        self.check({"died": 1955}, 1921, PD_BOTH)
        self.check({"died": 1956}, 1921, UNKNOWN)          # free next January, not this year
        self.check({"died": 1956}, 1921, PD_BOTH, 2027)

    def test_government_copyright_runs_from_publication(self):
        self.check({"government": "GB"}, 1929, PD_BOTH)
        self.check({"government": "GB"}, 1931, US_PROTECTED)
        self.check({"government": "IN"}, 1924, PD_BOTH)

    def test_american_books(self):
        self.check({"us": True}, 1914, PD_BOTH)
        self.check({"us": True}, 1931, US_PROTECTED)

    def test_undated_work_and_missing_years(self):
        self.check({"made_before": 1868}, None, PD_BOTH)
        self.check({"made_before": 1900}, None, None)
        self.check({"us": True}, None, None)               # no year, no answer
        self.check({}, 1904, None)

    def test_a_birth_date_alone_counts_at_170_years(self):
        self.check({"born": 1839}, 1896, PD_BOTH)          # Ludwig Klasen
        self.check({"born": 1856}, 1896, PD_BOTH)
        self.check({"born": 1857}, 1896, UNKNOWN)          # next January, not this year
        self.check({"born": 1857}, 1896, PD_BOTH, 2027)
        self.check({"born": 1839}, None, None)             # no year of publication, no answer
        self.check({"born": 1839}, 1931, US_PROTECTED)     # however old the artist


class Classify(unittest.TestCase):
    def check(self, facts, status, free_from=None):
        v = classify(facts, Y)
        self.assertEqual(v.status, status, v.reason)
        if free_from is not None:
            self.assertEqual(v.free_from, free_from)

    # the four cases the rules turn on
    def test_golden_age(self):            # Rackham's pre-1931 books
        self.check(Facts(1939, 1905, "GB", "GB"), PD_BOTH)

    def test_parrish(self):               # American, published in the US before 1931, died 1966
        self.check(Facts(1966, 1925, "US", "US"), PD_BOTH)

    def test_nielsen(self):               # Danish, published in London, died 1957
        self.check(Facts(1957, 1925, "DK", "GB"), UK_PROTECTED, 2028)

    def test_late_rackham(self):          # Rackham's 1935 Poe: URAA
        self.check(Facts(1939, 1935, "GB", "GB"), US_PROTECTED, 2031)

    def test_uk_artist_us_first_published_isnt_freed(self):
        self.check(Facts(1966, 1925, "GB", "US"), UK_PROTECTED, 2037)

    def test_unknown_year_assumes_death_year(self):
        self.check(Facts(1914, None, "NO", "NO"), PD_BOTH)       # Kittelsen
        self.check(Facts(1945, None, "DE", "DE"), US_PROTECTED)  # Kley, undated

    def test_no_dates(self):
        self.check(Facts(None, 1890, "JP", "JP"), UNKNOWN)
        self.check(Facts(None, 1820, "JP", "JP"), PD_BOTH)       # old enough
        self.check(Facts(None, None, None, None), UNKNOWN)

    def test_undated_work_counts_at_150_years(self):
        self.check(Facts(None, 1876, "US", "US"), PD_BOTH)
        self.check(Facts(None, 1877, "US", "US"), UNKNOWN, 2027)
        self.assertEqual(classify(Facts(None, 1877, "US", "US"), 2027).status, PD_BOTH)

    def test_there_are_no_exceptions(self):     # books that were, until January 2027
        for year in (1887, 1889, 1890, 1897, 1904, 1911):
            self.assertEqual(classify(Facts(None, year, "US", "US"), 2027).status, UNKNOWN, year)
        root = os.path.join(os.path.dirname(__file__), "..", "catalogue")
        for name in ("artists", "collections"):
            facts = json.load(open(os.path.join(root, name + ".json"), encoding="utf-8"))[name]
            self.assertFalse([k for k, f in facts.items() if "undated_ok" in f or (name == "artists" and "undated" in f)])

    def test_a_range_counts_by_its_last_year(self):
        self.check(Facts(1939, 1920, "GB", "GB", (1920, 1930)), PD_BOTH)
        self.check(Facts(1939, 1920, "GB", "GB", (1920, 1935)), US_PROTECTED, 2031)
        self.check(Facts(None, 1870, "US", "US", (1870, 1880)), UNKNOWN, 2030)
        self.assertIn("dated 1920 to 1930", classify(Facts(1939, 1920, "GB", "GB", (1920, 1930)), Y).reason)

    def test_a_written_date_counts_when_the_year_is_blank(self):    # a namesake's prints, January 2027
        self.check(Facts(1861, None, "JP", "JP", (1936, 1936)), US_PROTECTED, 2032)
        self.check(Facts(1861, None, "GB", "GB", (1936, 1936)), US_PROTECTED, 2032)
        self.check(Facts(1861, None, "JP", "JP", (1840, 1850)), PD_BOTH)
        self.check(Facts(1849, None, "JP", "JP", years_in("20th century.")), US_PROTECTED, 2096)    # a later copy
        v = classify(Facts(1849, None, "JP", "JP", years_in("19th century")), Y)
        self.assertEqual((v.status, v.reason), (PD_BOTH, "artist died in 1849; dated 1801 to 1900"))

    def test_japanese_artists_free_at_home_by_1996(self):
        self.check(Facts(1945, 1935, "JP", "JP"), PD_BOTH)
        self.check(Facts(1945, 1900, "JP", "JP", (1900, 1936)), PD_BOTH)
        self.assertIn("dated 1900 to 1936", classify(Facts(1945, 1900, "JP", "JP", (1900, 1936)), Y).reason)
        self.check(Facts(1946, 1935, "JP", "JP"), US_PROTECTED, 2031)    # still protected there in 1996
        self.check(Facts(1945, 1935, "JP", "US"), US_PROTECTED, 2031)    # first published in the US
        self.check(Facts(1945, 1935, "DE", "DE"), US_PROTECTED, 2031)    # other countries aren't worked out
        self.check(Facts(1861, 1936, "JP", "JP"), US_PROTECTED, 2032)    # long after the artist's death
        self.check(Facts(1945, None, "JP", "JP"), PD_BOTH)

    def test_missing_nationality_when_it_matters(self):
        self.check(Facts(1966, 1925, None, "US"), UNKNOWN)

    def test_build_year_releases_work(self):
        f = Facts(1956, 1920, "GB", "GB")
        self.assertEqual(classify(f, 2026).status, UK_PROTECTED)
        self.assertEqual(classify(f, 2027).status, PD_BOTH)
        g = Facts(1900, 1931, "GB", "GB")
        self.assertEqual(classify(g, 2026).status, US_PROTECTED)
        self.assertEqual(classify(g, 2027).status, PD_BOTH)


class YearsIn(unittest.TestCase):
    def test_reads_written_dates(self):
        for text, want in (("1900 - 1936", (1900, 1936)), ("c. 1900 - c. 1945", (1900, 1945)), ("1881–86", (1881, 1886)),
                           ("1936", (1936, 1936)), ("1897-06", (1897, 1897)), ("1904-12", (1904, 1904)),
                           ("1925-36", (1925, 1936)), ("blade, dated 1525; mounting, 19th century", (1525, 1525)),
                           ("19th century", (1801, 1900)), ("18th–19th century", (1701, 1900)), ("20th century.", (1901, 2000)),
                           ("late 19th century, before 1870", (1870, 1870)), ("undated", None), ("", None), (None, None)):
            self.assertEqual(years_in(text), want, text)


class Scan(unittest.TestCase):
    def test_free(self):
        for lic in ("Public domain", "Public Domain Mark (Rijksmuseum)", "CC0 (The Met Open Access)",
                    "No restrictions (scan: Internet Archive Book Images)"):
            self.assertEqual(scan_ok(lic, None).status, "ok", lic)

    def test_held(self):
        self.assertEqual(scan_ok("CC BY-SA 3.0 (scan: Codex)", "free").status, "held")
        self.assertEqual(scan_ok("Some other licence", "free").status, "held")
        self.assertEqual(scan_ok("", "bought").status, "held")
        self.assertEqual(scan_ok(None, None).status, "held")
        self.assertEqual(scan_ok("", "free").status, "ok")
        self.assertEqual(scan_ok("", "seller-allows").status, "ok")
        self.assertEqual(scan_ok("CC BY 4.0", "seller-allows").status, "held")


if __name__ == "__main__":
    unittest.main()
