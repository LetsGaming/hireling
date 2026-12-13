"""Golden pages of the first system. Book and expected values are local only, so CI skips these.

Expected values are book text and live under docs/private/fixtures/expected/.
"""

import json
from dataclasses import asdict

import pytest
from conftest import ROOT

from hireling_importer.glossary import build_glossary
from hireling_importer.pdf import open_pdf
from hireling_importer.profile import load_profile
from hireling_importer.segment import segment
from hireling_importer.tables import extract_tables

CORE = ROOT / "docs/private/cb72600_w_g_corebook_ver_3.pdf"
EXPECTED = ROOT / "docs/private/fixtures/expected"

pytestmark = pytest.mark.skipif(not (CORE.exists() and EXPECTED.is_dir()), reason="local book not present")


def expected(name: str):
    return json.loads((EXPECTED / f"{name}.json").read_text(encoding="utf-8"))


def starting_on(entries, page: int) -> list[dict]:
    """The golden view of a page: what starts there, in reading order."""
    titles = {entry.id: entry.title for entry in entries}
    return [
        {
            "title": entry.title,
            "kind": entry.kind,
            "parent": titles.get(entry.parent),
            "page_end": entry.page_end,
            "text": entry.text,
        }
        for entry in entries
        if entry.page == page
    ]


@pytest.fixture(scope="module")
def core():
    return open_pdf(CORE), load_profile("wrath-and-glory")


@pytest.fixture(scope="module")
def entries(core):
    return segment(*core)


@pytest.mark.parametrize("page", [186, 197, 287])
def test_golden_page(entries, page: int) -> None:
    assert starting_on(entries, page) == expected(f"page-{page}")


def test_ranged_weapon_table_row_for_row(core) -> None:
    document, profile = core
    found = [
        {key: value for key, value in asdict(table).items() if key not in ("bbox", "page", "notes")}
        for table in extract_tables(document, 219, profile)
    ]
    assert json.loads(json.dumps(found)) == expected("weapons-219")


def test_counts_over_the_whole_book(core, entries) -> None:
    glossary = build_glossary(*core)
    assert {
        "entries": {str(n): sum(e.chapter == n for e in entries) for n in range(2, 15)},
        "glossary": len(glossary),
        "keywords": sum(term.keyword for term in glossary),
    } == expected("counts")


def test_no_entry_crosses_into_a_gm_only_chapter(core, entries) -> None:
    ranges = {chapter.number: chapter for chapter in core[1].chapters}
    strays = sum(
        not (ranges[e.chapter].pages[0] <= e.page <= e.page_end <= ranges[e.chapter].pages[1])
        or e.audience != ranges[e.chapter].audience
        for e in entries
    )
    assert strays == 0
