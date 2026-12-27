"""Rights status per image: is it public domain in both the UK and the US?

Not legal advice: the working rule from the plan (PD-Art-Site-Plan.md §3), conservative where
facts are missing. Statuses:

  pd-both       public domain in the UK and the US: published
  uk-protected  US public domain, UK copyright running: held
  us-protected  UK public domain, US copyright running (URAA): held
  unknown       a fact is missing: held

Every rule takes the build year, so a rebuild on 1 January releases the newly free work.
"""

import re
from dataclasses import dataclass
from typing import Optional

PD_BOTH, UK_PROTECTED, US_PROTECTED, UNKNOWN = "pd-both", "uk-protected", "us-protected", "unknown"

# Work made this many years before the build with no known author dates is assumed free: even an
# illustrator aged 15 at the time would have died more than 70 years ago (plan §3.3).
OLD_WORK_YEARS = 156


@dataclass
class Facts:
    death_year: Optional[int]       # the artist's; None if unknown
    year: Optional[int]             # first publication (or making, for unpublished work)
    nationality: Optional[str]      # ISO country code of the artist
    origin: Optional[str]           # ISO country code of first publication


@dataclass
class Verdict:
    status: str
    reason: str
    free_from: Optional[int] = None  # the year (1 January) a held image becomes pd-both, if known


def death_year(artist_dates: Optional[str]) -> Optional[int]:
    """'1857–1914' -> 1914; 'c. 1760–1849' -> 1849; '1906–' or '' -> None."""
    if not artist_dates:
        return None
    m = re.search(r"[–—-]\s*(?:c\.\s*)?(\d{4})\s*$", artist_dates.strip())
    return int(m.group(1)) if m else None


GOVERNMENT_TERM = {"GB": 50, "IN": 60}      # years from publication (Crown copyright, CDPA s.163; Indian Act s.28)


def classify_artist(says: dict, year: Optional[int], build_year: int) -> Optional[Verdict]:
    """For a credit listed in catalogue/artists.json: joint authors, a government survey, an American
    book. None when its facts don't settle it, and classify() decides as for anyone else. Every
    answer but made_before needs the year of publication, and US copyright to have ended."""
    if says.get("made_before"):
        made = says["made_before"]
        return Verdict(PD_BOTH, f"undated, but made before {made}") if made <= build_year - OLD_WORK_YEARS else None
    if year is None:
        return None
    if year >= build_year - 95:
        return Verdict(US_PROTECTED, f"published in {year}, still in US copyright", year + 96)
    if says.get("died"):
        return classify(Facts(says["died"], year, None, None), build_year)
    if says.get("government"):
        term = GOVERNMENT_TERM[says["government"]]
        if year + term < build_year:
            return Verdict(PD_BOTH, f"published by the government in {year}; that copyright ended {term} years later")
        return Verdict(UK_PROTECTED, f"published by the government in {year}", year + term + 1)
    if says.get("us"):
        return Verdict(PD_BOTH, f"US work published in {year}: UK term follows the US term")
    if says.get("undated"):
        return Verdict(PD_BOTH, f"published in {year}; {says['undated']}: an exception, explained on the Rights page")
    return None


def classify(f: Facts, build_year: int, undated_ok: bool = False) -> Verdict:
    """undated_ok: the collection is a named exception on the Rights page (its undated_ok in
    catalogue/collections.json): work out of US copyright goes out though its artist is unknown
    or can't be dated. An artist whose dates are known is still judged by them."""
    uk_cutoff = build_year - 70      # UK: life plus 70, to the end of the year: died before this year
    us_cutoff = build_year - 95      # US: published before this year is public domain

    if f.death_year is None:
        if f.year is not None and f.year <= build_year - OLD_WORK_YEARS:
            return Verdict(PD_BOTH, f"no author dates, but made in {f.year}")
        if undated_ok and f.year is not None and f.year < us_cutoff:
            return Verdict(PD_BOTH, f"published in {f.year}; artist unknown or not dated: an exception, explained on the Rights page")
        return Verdict(UNKNOWN, "no author dates")

    year = f.year
    assumed = ""
    if year is None:
        # unknown publication year: assume the latest it could be (plan §3.3)
        year, assumed = f.death_year, " (year unknown: assumed the artist's death year)"

    uk_free = f.death_year < uk_cutoff
    us_free = year < us_cutoff
    uk_free_from = f.death_year + 71
    us_free_from = year + 96

    if not uk_free and us_free:
        # comparison of terms (CDPA s.12(6)): a non-UK author first published outside the UK gets
        # no longer in the UK than at home; for US first publication, the US term has ended
        if f.origin == "US" and f.nationality not in (None, "GB") :
            return Verdict(PD_BOTH, f"US work published in {year}: UK term follows the US term{assumed}")
        if f.nationality is None or f.origin is None:
            return Verdict(UNKNOWN, "artist died too recently for the UK, and nationality or origin is missing")
        return Verdict(UK_PROTECTED, f"artist died in {f.death_year}{assumed}", uk_free_from)

    if uk_free and us_free:
        return Verdict(PD_BOTH, f"artist died in {f.death_year}; published in {year}{assumed}")
    if uk_free and not us_free:
        return Verdict(US_PROTECTED, f"published in {year}, still in US copyright{assumed}", us_free_from)
    return Verdict(UK_PROTECTED, f"artist died in {f.death_year} and published in {year}{assumed}",
                   max(uk_free_from, us_free_from))


# --- the scan's own licence ----------------------------------------------------------------

def scan_ok(image_licence: Optional[str], collection_scan: Optional[str]) -> Verdict:
    """The licence the source gives the scan. Free scans pass; CC BY scans are held (share-alike
    and attribution would bind publishers); no licence falls back to the collection's fact: free, seller-allows (a bought pack whose
    seller says the pictures may be used any way at all, plan §3.5) or bought (held)."""
    lic = (image_licence or "").strip()
    low = lic.lower()
    if lic:
        if "cc by" in low:
            return Verdict("held", f"scan licence is {lic}")
        if low.startswith(("public domain", "cc0", "no restrictions")):
            return Verdict("ok", lic)
        return Verdict("held", f"scan licence not recognised: {lic}")
    if collection_scan == "free":
        return Verdict("ok", "collection's scans are free")
    if collection_scan == "seller-allows":
        return Verdict("ok", "bought pack; the seller allows any use")
    return Verdict("held", f"scan licence unknown ({collection_scan or 'no fact'})")
