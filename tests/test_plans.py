"""tools/plans.py: plans gathered into places."""

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "tools"))
import plans  # noqa: E402

N = 0


def pic(title, book, tags, kind="plan", year=1900, **more):
    global N
    N += 1
    return {"id": N, "title": title, "book": book, "tags": tags, "kind": kind, "year": year, "blur": False, **more}


def build(published, marks=None):
    sizes = {it["id"]: [100, 80, "abc"] for items in published.values() for it in items}
    j, of = plans.build(published, sizes, marks)
    return [dict(zip(j["fields"], r)) for r in j["places"]], of


class Facts(unittest.TestCase):
    def test_kind_comes_from_its_tag(self):
        self.assertEqual(plans.kind_of(["floor plan", "inn plan"]), "inn")
        self.assertEqual(plans.kind_of(["floor plan", "tower house plan"]), "tower")
        self.assertEqual(plans.kind_of(["floor plan", "wizard school plan"]), "")

    def test_every_other_name_leads_to_a_known_kind(self):
        for a, b in plans.SAME.items():
            self.assertIn(b, plans.KNOWN, a)

    def test_region_is_the_tag_after_the_country(self):
        self.assertEqual(plans.where(["floor plan", "Japan", "Kyoto", "section"]), ("Japan", "Kyoto"))
        self.assertEqual(plans.where(["Japan"]), ("Japan", ""))
        self.assertEqual(plans.where(["floor plan"]), ("", ""))
        self.assertEqual(plans.where(["Czechia", "Prague"]), ("Czech Republic", "Prague"))


class Places(unittest.TestCase):
    def test_a_building_is_one_place_with_its_plans_and_pictures(self):
        a = pic("Cawdor Castle: ground floor plan", "Cawdor Castle", ["floor plan", "ground floor", "castle plan", "Scotland", "Nairn"])
        b = pic("Cawdor Castle: first floor plan", "Cawdor Castle", ["floor plan", "first floor", "castle plan", "Scotland", "Nairn"], year=1910)
        c = pic("Cawdor Castle: view", "Cawdor Castle", ["castle"], kind="illustration")
        [p], of = build({"s": [a, b, c]})
        self.assertEqual((p["slug"], p["type"], p["country"], p["region"]), ("cawdor-castle-scotland", "castle", "Scotland", "Nairn"))
        self.assertEqual((p["plans"], p["others"]), ([a["id"], b["id"]], [c["id"]]))
        self.assertEqual(p["floors"], ["ground floor", "first floor"])
        self.assertEqual((p["from"], p["to"]), (1900, 1910))
        self.assertEqual(set(of.values()), {"cawdor-castle-scotland"})

    def test_a_group_without_a_plan_is_no_place(self):
        self.assertEqual(build({"s": [pic("View", "Somewhere", ["castle"], kind="illustration")]})[0], [])

    def test_two_books_share_a_place_only_when_the_facts_agree(self):
        def one(book, country, kind):
            return pic(f"{book}: plan", book, ["floor plan", f"{kind} plan", country])
        rows, _ = build({"a": [one("Trinity Church", "England", "church")], "b": [one("Trinity Church", "England", "church")],
                         "c": [one("Trinity Church", "Ireland", "church")], "d": [one("Trinity Church", "England", "school")]})
        self.assertEqual(sorted((r["slug"], len(r["plans"])) for r in rows),
                         [("trinity-church-england", 2), ("trinity-church-england-school", 1), ("trinity-church-ireland", 1)])

    def test_places_json_joins_names_adds_facts_and_leaves_out(self):
        a = pic("Ely: plan", "Ely", ["floor plan", "church plan", "England"])
        b = pic("Ely Cathedral: view", "Ely Cathedral", [], kind="illustration")
        c = pic("Old: plan", "Old", ["floor plan"])
        d = pic("A diagram", "Diagrams", ["floor plan"])
        rows, _ = build({"s": [a, b, c, d]}, {"same": {"s/Ely Cathedral": "Ely"}, "not": [d["id"]],
                                               "facts": {"s/Old": {"type": "inn", "country": "Wales", "region": "Powys"}}})
        by = {r["name"]: r for r in rows}
        self.assertEqual(set(by), {"Ely", "Old"})
        self.assertEqual(by["Ely"]["others"], [b["id"]])
        self.assertEqual((by["Old"]["type"], by["Old"]["country"], by["Old"]["region"]), ("inn", "Wales", "Powys"))

    def test_a_hand_picked_cover_is_dropped_when_its_place_has_gone(self):
        data, _ = plans.build({"s": [dict(pic("Ely: plan", "Ely", ["floor plan", "church plan", "England"]))]},
                              {pic_id: [1, 1, "v"] for pic_id in range(1, 1000)}, {"covers": {"church": "ely-england", "inn": "gone"}})
        covers = {t[0]: t[3] for _, ts in data["types"] for t in ts}
        self.assertEqual((covers["church"], covers["inn"], covers["mill"]), ("ely-england", "", ""))

    def test_undated_plans_use_their_estimate(self):
        [p], _ = build({"s": [pic("X: plan", "X", ["floor plan"], year=None, est="1600–1867")]})
        self.assertEqual((p["from"], p["to"]), (1600, 1867))


if __name__ == "__main__":
    unittest.main()
