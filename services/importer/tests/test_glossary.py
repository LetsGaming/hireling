import pymupdf
import pytest

from hireling_importer.glossary import build_glossary, parse_index, parse_keyword_list
from hireling_importer.pdf import open_pdf
from hireling_importer.profile import Profile, load_profile
from hireling_importer.segment import Words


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


def test_a_definition_broken_at_a_hyphen_is_joined_as_the_prose_is(tmp_path) -> None:
    path = tmp_path / "list.pdf"
    with pymupdf.open() as made:
        page = made.new_page(width=600, height=800)
        page.insert_text((50, 60), "HEAVY:", fontname="hebo", fontsize=10)
        for row, text in enumerate(("Ignores mass-", "reactive plate and lan-", "terns.")):
            page.insert_text((100 if row == 0 else 50, 60 + 14 * row), text, fontsize=10)
        made.save(path)
    profile = Profile.model_validate(
        {
            "id": "listed",
            "name": "Listed",
            "test": True,
            "layout": {"bottom": 780, "right": 580},
            "headings": [{"font": "Helvetica-Bold", "size": 16, "level": 1}],
            "bookmark_min_size": 16,
            "chapters": [{"number": 1, "title": "Rules", "audience": "player", "pages": [1, 1]}],
            "terms": load_profile("synthetic").terms.model_dump(),
            "glossary": {"keyword_list": {"pages": [1, 1], "term": {"font": "Helvetica-Bold", "size": 10}}},
        }
    )
    words = Words()
    words.learn("Lanterns are lit.")
    with open_pdf(path) as document:
        (term,) = build_glossary(document, profile, words)
    assert term.definition == "Ignores mass-reactive plate and lanterns."
