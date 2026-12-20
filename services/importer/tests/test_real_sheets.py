"""Checks against the real premade characters. Skipped where the file is absent.

The owner-only blocks are spoilers, so every assertion works on plain numbers and booleans:
a failure must not be able to print text of the file. Expected values are written on the first
run to docs/private/fixtures/expected/, owner-only text as length and hash. Delete that file to
record them again after an intended change.
"""

import hashlib
import json
import re

import pytest
from conftest import ROOT

from hireling_importer.pdf import open_pdf, read_lines
from hireling_importer.sheets import load_sheet_profile, read_sheets
from hireling_importer.sheets.assemble import Definition, character

PDF = ROOT / "docs/private/WG_SS_3__Premade_Characters_250424.pdf"
EXPECTED = ROOT / "docs/private/fixtures/expected/premade-sheets.json"
OWNER_ONLY_HEADINGS = {"background", "connections", "secrets", "objectives"}
SHARED_RUN = 8

pytestmark = pytest.mark.skipif(not PDF.is_file(), reason="needs the local premade characters")


@pytest.fixture(scope="module")
def sheets():
    try:
        return read_sheets(PDF.read_bytes(), load_sheet_profile("wrath-and-glory-premade"))
    except Exception as error:
        pytest.fail(f"reading failed with {type(error).__name__}", pytrace=False)


@pytest.fixture(scope="module")
def characters(sheets):
    empty = Definition(attributes=[], skills=[], pools=[], abilities=[], items=[], cardFields=[])
    try:
        return [character(sheet, empty) for sheet in sheets]
    except Exception as error:
        pytest.fail(f"assembling failed with {type(error).__name__}", pytrace=False)


def fingerprint(text: str) -> str:
    return f"{len(text)}:{hashlib.sha256(text.encode()).hexdigest()}"


def test_six_characters_of_two_pages(sheets) -> None:
    count = len(sheets)
    paged = [sheet.pages for sheet in sheets] == [[n, n + 1] for n in range(1, 12, 2)]
    assert count == 6
    assert paged


@pytest.mark.parametrize("index", range(6))
def test_every_block_of_a_character_is_read(sheets, index: int) -> None:
    sheet = sheets[index]
    attributes, skills = len(sheet.attributes), len(sheet.skills)
    pools = {"wounds", "shock", "wrath"} <= set(sheet.pools)
    card = {"archetype", "homeworld", "keywords"} <= set(sheet.fields)
    intro, portrait = len(sheet.intro or ""), len(sheet.portrait or b"")
    abilities, items = len(sheet.abilities), len(sheet.items)
    undescribed = sum(not text for _, text in sheet.abilities)
    headings = {heading.casefold() for heading, text in sheet.background if text}
    owner_only = headings >= OWNER_ONLY_HEADINGS
    assert attributes == 7
    assert skills >= 17
    assert pools
    assert card
    assert intro > 300
    assert 10_000 < portrait <= 400_000
    assert abilities >= 3
    assert items >= 4
    assert undescribed <= 1
    assert owner_only


def test_owner_only_text_reaches_no_other_part(characters) -> None:
    def runs(text: str) -> set[tuple[str, ...]]:
        words = re.findall(r"\w+", text.casefold())
        return {tuple(words[i : i + SHARED_RUN]) for i in range(len(words) - SHARED_RUN + 1)}

    # The background block repeats words of the cover page, which everybody may read.
    with open_pdf(PDF) as document:
        covers = " ".join(line.text for number in range(1, 12, 2) for line in read_lines(document, number))
    secret: set[tuple[str, ...]] = set()
    for entry in characters:
        for block in entry.data.background:
            repeats_cover = block.heading.casefold() == "background"
            secret |= runs(block.text) - (runs(covers) if repeats_cover else set())
    shared = 0
    for entry in characters:
        data = entry.data
        outside = [data.name, data.intro or "", json.dumps(data.fields)]
        outside += [f"{ability.label} {ability.text or ''}" for ability in data.abilities]
        outside += [item.label for item in data.items]
        outside += [match.label for match in entry.matches]
        shared += sum(len(runs(text) & secret) for text in outside)
    recorded = len(secret)
    assert recorded > 500
    assert shared == 0


def test_the_values_are_the_recorded_ones(sheets) -> None:
    actual = [
        {
            "attributes": sheet.attributes,
            "skills": sheet.skills,
            "pools": sheet.pools,
            "abilities": len(sheet.abilities),
            "items": len(sheet.items),
            "name": fingerprint(sheet.name),
            "intro": fingerprint(sheet.intro or ""),
            "text": fingerprint(json.dumps([sheet.fields, sheet.abilities, sheet.items])),
            "background": [fingerprint(f"{heading}\n{text}") for heading, text in sheet.background],
        }
        for sheet in sheets
    ]
    if not EXPECTED.is_file():
        EXPECTED.parent.mkdir(parents=True, exist_ok=True)
        EXPECTED.write_text(json.dumps(actual, indent=2) + "\n", encoding="utf-8")
        pytest.skip("expected values recorded")
    recorded = json.loads(EXPECTED.read_text(encoding="utf-8"))
    differing = [
        f"character {index + 1}: {key}"
        for index, (now, then) in enumerate(zip(actual, recorded, strict=True))
        for key in now
        if now[key] != then.get(key)
    ]
    assert differing == []


def test_every_character_prints_the_values_beside_the_pools(sheets) -> None:
    wanted = {"defence", "resilience", "conviction", "resolve", "speed", "determination", "influence"}
    assert [set(sheet.derived) == wanted for sheet in sheets] == [True] * 6
