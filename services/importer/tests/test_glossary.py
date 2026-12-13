import pytest

from hireling_importer.glossary import build_glossary, parse_index, parse_keyword_list


@pytest.fixture(scope="module")
def index(book, profile):
    return {term.term: term for term in parse_index(book, profile)}


def test_index_maps_terms_to_pages(index) -> None:
    assert {name: term.pages for name, term in index.items()} == {
        "Breather": [1],
        "Crowds": [2],
        "Daze": [1, 5],
        "Dread": [],
        "Dread Tests": [1, 2],
        "Lamplight Vow": [4],
        "Lamp": [],
        "Marsh Wight": [3, 5],
        "Second Wind": [4],
        "Spent": [2, 5, 6],
        "Steady Breath": [1],
        "Weapons": [3],
    }
    assert index["Lamp"].see == "Lamplight Vow"
    assert index["Dread"].definition == "The fear of what waits below."


def test_keyword_list_maps_names_to_explanations(book, profile) -> None:
    terms = {term.term: term.definition for term in parse_keyword_list(book, profile)}
    assert terms == {
        "MARSH": "Born of the drowned flats. Kept in the causeway rolls.",
        "UNDEAD": "Has died once already. Kept in the causeway rolls.",
        "WARDEN": "Sworn to keep the lamps. Kept in the causeway rolls.",
        "GUILD OF LAMPS": "Traders in oil and wick.",
        "LAMPBORN": "Raised beneath the beacons.",
    }


def test_glossary_merges_both_sources(book, profile) -> None:
    glossary = build_glossary(book, profile)
    assert len(glossary) == 17
    assert sum(term.keyword for term in glossary) == 5
