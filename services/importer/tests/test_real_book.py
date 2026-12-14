"""Golden pages of the first system. Book and expected values are local only, so CI skips these.

Expected values are book text and live under docs/private/fixtures/expected/.
"""

import json
from dataclasses import asdict

import pytest
from conftest import ROOT

from hireling_importer.draft import build_draft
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


GOLDEN_PRINTED_PAGES = [185, 196, 286, 337]
STATBLOCK_PRINTED_PAGES = (337, 338)


def draft_view(draft, offset: int, printed: int) -> dict:
    """The rule entries of one golden page; for the statblock pages also the entities read from them."""
    pages = STATBLOCK_PRINTED_PAGES if printed == STATBLOCK_PRINTED_PAGES[0] else (printed,)
    on_pages = {
        (report.list_name, report.id)
        for report in draft.entries
        if report.page is not None and report.page - offset in pages
    }
    return {
        name: [record for record in draft.definition[name] if (name, record["id"]) in on_pages]
        for name in ("ruleEntries", "entities")
    }


# Failures below must not print values: some golden pages belong to the Gamemaster.
@pytest.fixture(scope="module")
def draft(core):
    try:
        return build_draft(CORE, core[1])
    except Exception as error:
        pytest.fail(f"the draft could not be built: {type(error).__name__}", pytrace=False)


@pytest.mark.parametrize("page", GOLDEN_PRINTED_PAGES)
def test_golden_draft_page(core, draft, page: int) -> None:
    found = json.loads(json.dumps(draft_view(draft, core[1].page_offset, page)))
    if found != expected(f"draft-p{page}"):
        counts = {name: len(records) for name, records in found.items()}
        pytest.fail(f"draft of printed page {page} differs; found {counts}", pytrace=False)


def test_the_vocabulary_is_as_long_as_the_books_own_lists(draft) -> None:
    wanted = expected("vocabulary")
    found = {name: len(draft.definition[name]) for name in wanted}
    if found != wanted:
        pytest.fail(f"vocabulary counts differ: found {found}, expected {wanted}", pytrace=False)


def test_statblock_pages_give_complete_entities(core, draft) -> None:
    entities = draft_view(draft, core[1].page_offset, STATBLOCK_PRINTED_PAGES[0])["entities"]
    attributes = len(draft.definition["attributes"])
    complete = sum(
        entity["audience"] == "gm"
        and len(entity["attributes"]) == attributes
        and all(type(value) is int for value in entity["attributes"].values())
        and set(entity["pools"]) == {"wounds", "shock"}
        for entity in entities
    )
    if not entities or complete != len(entities):
        pytest.fail(f"{complete} of {len(entities)} statblocks are complete", pytrace=False)


def test_every_bestiary_and_gamemaster_record_of_the_draft_is_gm_only(core, draft) -> None:
    gm = [c.pages for c in core[1].chapters if c.audience == "gm"]
    pages = {(r.list_name, r.id): r.page for r in draft.entries}
    strays = sum(
        record["audience"] != "gm"
        for name in ("ruleEntries", "entities")
        for record in draft.definition[name]
        if any(low <= (pages[name, record["id"]] or 0) <= high for low, high in gm)
    )
    assert strays == 0
