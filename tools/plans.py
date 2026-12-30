"""The Plans page's data (site/data/plans.json), worked out from the published pictures.

A plan is a picture whose kind is "plan" or that carries the tag "floor plan". Its facts are in its
tags, as the harvest wrote them: the kind of building ("inn plan"), the country, then the county,
province or island, and the floor. Plans of one building make one place, and a place also lists the
other pictures the catalogue holds of it (views, interiors, details): that's what the page shows in
place of look-alikes, which are no use for plans.

Two collections' pictures share a place when the building's name, country and kind all agree; a
different spelling is joined by hand in catalogue/places.json, never guessed.
"""
import re
import unicodedata

VERSION = 1
FIELDS = ["slug", "name", "type", "country", "region", "floors", "from", "to", "plans", "others"]
PIC_FIELDS = ["id", "title", "tw", "th", "v", "blur"]

# the kinds of building, in the page's order: ordinary buildings first, being the hardest to find
TYPES = [
    ("Homes", [("house", "Houses", "home, dwelling, residence, townhouse"), ("cottage", "Cottages", "house, home, hut, cabin"),
               ("farmhouse", "Farmhouses", "farm house, house, home"), ("apartments", "Apartments", "flats, tenement, lodging house"),
               ("villa", "Villas", "house, home"), ("mansion", "Mansions", "manor, manor house, hall, country house, stately home, house"),
               ("palace", "Palaces", "royal court")]),
    ("Work and trade", [("shop", "Shops", "store, business"), ("workshop", "Workshops", "smithy, forge, smith, blacksmith, bakery, bakehouse, slaughterhouse, butcher, abattoir"),
                        ("mill", "Mills", "watermill, windmill, water mill"), ("factory", "Factories", "works, foundry, gasworks"),
                        ("farm", "Farms and barns", "barn, stable, byre, granary, cowshed, dairy, pigsty, dovecote"), ("stable", "Stables", "coach house"),
                        ("market", "Markets", "bazaar, exchange, market hall"), ("warehouse", "Warehouses", "store, storehouse, granary"),
                        ("garage", "Garages", "motor house, coach house"), ("bank", "Banks and offices", "counting house, office"),
                        ("brewery", "Breweries", "distillery, brewhouse"), ("kiln", "Kilns", "oven, furnace, brickworks, pottery, lime kiln")]),
    ("Public", [("inn", "Inns and taverns", "tavern, pub, public house, hotel, hostel, caravanserai, alehouse, coaching inn"),
                ("school", "Schools and colleges", "college, university, library, academy"), ("hospital", "Hospitals", "infirmary, almshouse, asylum, orphanage, workhouse"),
                ("museum", "Museums and libraries", "library, gallery"), ("observatory", "Observatories", "telescope, astronomy"), ("club", "Club houses", "guildhall, lodge, society, assembly rooms"),
                ("prison", "Prisons", "gaol, jail"), ("theatre", "Theatres", "playhouse, opera house, theater, amphitheatre"),
                ("town hall", "Town halls and courts", "guildhall, tolbooth, council house, courthouse, parliament, law court"), ("post office", "Post offices", "sorting office"), ("baths", "Baths", "bathhouse, bath, thermae, hammam"),
                ("station", "Stations", "railway"), ("fire station", "Fire stations", "engine house"), ("bridge", "Bridges", "crossing"), ("lock", "Canals and harbours", "sluice, canal lock, dock, port, harbour"), ("ship", "Ships", "boat, vessel")]),
    ("Defence", [("castle", "Castles", "fortress, keep, stronghold"), ("tower", "Towers", "tower house, peel, keep"),
                 ("fort", "Forts and camps", "fortress, camp, barracks, redoubt"), ("town walls", "Walls and gates", "gatehouse, city gate, rampart, city wall")]),
    ("Sacred", [("church", "Churches", "cathedral, chapel, kirk, minster"), ("monastery", "Monasteries", "abbey, priory, convent, cloister, nunnery"),
                ("temple", "Temples", "shrine, pagoda"), ("mosque", "Mosques", "masjid, madrasa"), ("synagogue", "Synagogues", ""),
                ("stone circle", "Stone circles and henges", "henge, standing stones")]),
    ("Under the ground", [("tomb", "Tombs", "burial, mausoleum, crypt, grave"), ("cave", "Caves and cave temples", "cavern, grotto, rock-cut temple, cave monastery"),
                          ("catacomb", "Catacombs", "crypt, tunnels"), ("mine", "Mines", "tunnels, mineshaft"), ("cistern", "Wells, fountains and cisterns", "fountain, cistern, well, reservoir, conduit"), ("dungeon", "Dungeons", "oubliette, cells")]),
    ("Whole places", [("town", "Towns and cities", "city, street map"), ("village", "Villages", "hamlet, settlement"),
                      ("garden", "Gardens", "park"), ("garden building", "Garden buildings", "pavilion, summerhouse, icehouse, belvedere, greenhouse, folly, tea house, teahouse"), ("ruins", "Ruins", "excavation, ruin")]),
]
KNOWN = {t for _, ts in TYPES for t, _, _ in ts}
SAME = {"barn": "farm", "manor": "mansion", "country house": "mansion", "tower house": "tower", "abbey": "monastery", "priory": "monastery",
        "chapel": "church", "cathedral": "church", "tolbooth": "town hall", "tavern": "inn", "barracks": "fort", "camp": "fort",
        "shrine": "temple", "gatehouse": "town walls", "amphitheatre": "theatre", "school building": "school", "smithy": "workshop",
        "city walls": "town walls", "city wall": "town walls", "gate": "town walls", "hillfort": "fort", "roman fort": "fort", "railway station": "station", "hotel": "inn", "college": "school",
        "library": "museum", "exhibition hall": "museum", "aquarium": "museum", "studio": "workshop", "fountain": "cistern", "friary": "monastery", "granary": "warehouse", "storehouse": "warehouse",
        "cave temple": "cave", "cave monastery": "cave", "catacombs": "catacomb", "ruined town": "ruins", "pueblo": "village", "crannog": "fort",
        "caravanserai": "inn", "watchtower": "tower", "farm building": "farm", "dairy": "farm", "cowshed": "farm", "pigsty": "farm",
        "dovecote": "farm", "icehouse": "garden building", "basilica": "town hall", "courthouse": "town hall", "town house": "house",
        "great house": "mansion", "harbour": "lock", "assembly rooms": "club", "mint": "factory",
        "slaughterhouse": "workshop", "office": "bank", "government building": "town hall", "orphanage": "hospital", "workhouse": "hospital",
        "gasworks": "factory", "power station": "factory", "laundry": "workshop", "asylum": "hospital", "almshouse": "hospital", "police station": "prison", "parliament": "town hall", "gymnasium": "school", "street": "town", "pavilion": "garden building", "mortuary": "tomb", "cemetery": "tomb", "poultry house": "farm", "piggery": "farm", "sheepfold": "farm"}

COUNTRIES = """Scotland England Wales Ireland Iceland Norway Sweden Denmark Finland Estonia Latvia Lithuania Netherlands Belgium Belarus Slovakia
Luxembourg France Spain Portugal Italy Malta Switzerland Austria Germany Poland Bohemia Hungary Romania Bulgaria Serbia Croatia
Greece Crete Cyprus Turkey Russia Ukraine Georgia Armenia Syria Lebanon Palestine Israel Jordan Iraq Iran Arabia Yemen Uzbekistan Turkestan
Afghanistan Pakistan India Nepal Tibet Ceylon Burma Myanmar Siam Thailand Cambodia Laos Vietnam Malaya Malaysia Java Sumatra Bali Indonesia Philippines
China Mongolia Korea Japan Egypt Sudan Ethiopia Libya Tunisia Algeria Morocco Mali Nigeria Benin Ghana Zimbabwe Mozambique Congo
Mauritius Mauritania Senegal Guyana Suriname Kenya Tanzania Zanzibar Madagascar Mexico Guatemala Honduras Peru Bolivia Chile Colombia Brazil Hawaii Samoa Australia Canada Greenland""".split() + [
    "South Africa", "Czechia", "Slovenia", "Bosnia", "Czech Republic", "Northern Ireland", "Azerbaijan", "Kyrgyzstan", "Kazakhstan", "Saudi Arabia", "Jerusalem", "Sri Lanka", "French Guiana", "Trinidad and Tobago", "Puerto Rico", "New Zealand", "United States", "Czech lands", "Easter Island", "New Guinea", "West Africa"]
COUNTRY = set(COUNTRIES)
ONE_NAME = {"Czechia": "Czech Republic", "Bohemia": "Czech Republic", "Czech lands": "Czech Republic", "Ceylon": "Sri Lanka", "Burma": "Myanmar", "Siam": "Thailand", "Crete": "Greece"}  # one country, one line in the list
FLOORS = ["basement", "ground floor", "first floor", "second floor", "third floor", "fourth floor", "upper floor", "attic"]


def fold(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def kind_of(tags):
    """The kind of building from its tag: "tower house plan" -> "tower"; "" when it says nothing we know."""
    for t in tags:
        m = re.fullmatch(r"(.+) plan", t)
        if m and m[1] != "floor":
            k = SAME.get(m[1], m[1])
            if k in KNOWN:
                return k
    return ""


def is_plan(it):
    return it["kind"] == "plan" or "floor plan" in it["tags"]


def where(tags):
    """(country, region): the country's tag, and the one straight after it."""
    for i, t in enumerate(tags):
        if t in COUNTRY:
            return ONE_NAME.get(t, t), (tags[i + 1] if i + 1 < len(tags) and tags[i + 1] not in COUNTRY else "")
    return "", ""


def build(published, sizes, marks=None):
    """published: {collection: [picture records as export.py writes them]}; sizes: id -> [tw, th, version].
    marks: catalogue/places.json: "facts" (collection/group -> kind, country, region) for older
    pictures whose tags don't say ("each": the group is a notebook, so each plan is a place, and
    a picture's own id may carry facts), "same" (collection/group -> the place it belongs to), "not" (ids that aren't plans),
    "covers" (kind -> the place whose plan stands for it on the front)."""
    marks = marks or {}
    facts, same, never = marks.get("facts", {}), marks.get("same", {}), set(marks.get("not", []))
    groups = {}
    for slug, items in published.items():
        for it in items:
            groups.setdefault((slug, it["book"] or it["title"]), []).append(it)
    places = {}
    # groups with plans first, so a group of pictures alone finds the place it belongs to
    split = [(k, items, [it for it in items if is_plan(it) and it["id"] not in never]) for k, items in groups.items()]
    for (slug, book), items, plans in sorted(split, key=lambda g: not g[2]):
        key = f"{slug}/{book}"
        if not plans and key not in same:
            continue
        # A book that isn't about one building (its group is the book's title) gives a place per plan.
        single = facts.get(f"{slug}/*", {}).get("each") or facts.get(key, {}).get("each")
        for name, plans_, items_ in ([(p["title"], [p], [p]) for p in plans] if single else [(book, plans, items)]):
            says = {**facts.get(f"{slug}/*", {}), **facts.get(key, {}), **(facts.get(str(plans_[0]["id"]), {}) if single else {})}
            tagged = [t for p in plans_ for t in p["tags"]]
            country, region = next((w for w in (where(p["tags"]) for p in plans_ or items_) if w[0]), ("", ""))
            country, region = says.get("country", country), says.get("region", region)
            typ = says.get("type") or kind_of(tagged)
            name = same.get(key, name)
            pid = fold(name) + ("-" + fold(country) if country else "")
            pl = places.get((pid, typ)) or places.get((pid, "")) or \
                (not plans_ and next((v for k, v in places.items() if k[0] == pid or (not country and v["name"] == name)), None))
            if not pl:
                if not plans_:
                    continue
                pl = places[(pid, typ)] = {"slug": pid, "name": name, "type": typ, "country": country, "region": region, "plans": [], "others": []}
            pl["region"] = pl["region"] or region
            ids = {p["id"] for p in plans_}
            pl["plans"] += plans_
            pl["others"] += [it for it in items_ if it["id"] not in ids]
    used, rows, pics, of = set(), [], {}, {}
    for pl in sorted(places.values(), key=lambda p: (p["slug"], p["type"])):
        s = pl["slug"]
        if s in used:
            s = f"{s}-{fold(pl['type']) or 'plan'}"
        assert s not in used, f"two places share the address {s}"
        used.add(s)
        floors = [f for f in FLOORS if any(f in p["tags"] for p in pl["plans"])]
        years = [y for p in pl["plans"] for y in span(p)]
        for it in pl["plans"] + pl["others"]:
            pics[it["id"]] = [it["id"], it["title"], *sizes[it["id"]], int(it["blur"])]
            of[it["id"]] = s
        rows.append([s, pl["name"], pl["type"], pl["country"], pl["region"], floors, min(years, default=0), max(years, default=0),
                     [p["id"] for p in pl["plans"]], [p["id"] for p in pl["others"]]])
    covers = {t: s for t, s in marks.get("covers", {}).items() if s in used}
    return {"v": VERSION, "fields": FIELDS, "picFields": PIC_FIELDS,
            "types": [[g, [[t, label, also, covers.get(t, "")] for t, label, also in ts]] for g, ts in TYPES],
            "places": rows, "pics": list(pics.values())}, of


def span(it):
    if it["year"]:
        return [it["year"]]
    m = re.fullmatch(r"(\d{4})[–-](\d{4})", it.get("est") or "")
    return [int(m[1]), int(m[2])] if m else []
