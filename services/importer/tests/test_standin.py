"""The full-size invented books of fixtures/standin, read whole.

What is expected comes from the content files the books are built from.
"""

import re
from collections import Counter

import pymupdf
import pytest
import yaml
from conftest import ROOT

from hireling_importer.adventures import load_adventure_profile
from hireling_importer.adventures.parser import parse as parse_adventure
from hireling_importer.contract import Confidence
from hireling_importer.draft import build_draft
from hireling_importer.pdf import open_pdf
from hireling_importer.profile import load_profile
from hireling_importer.references import load_reference_profile
from hireling_importer.references.parser import parse as parse_reference
from hireling_importer.sheets import load_sheet_profile, read_sheets
from hireling_importer.sheets.assemble import Definition, character

BOOKS = ROOT / "fixtures/standin"


def content(name: str) -> dict:
    return yaml.safe_load((BOOKS / "content" / f"{name}.yaml").read_text(encoding="utf-8"))


def entries(name: str) -> list[dict]:
    return [entry for group in content(name)["groups"] for entry in group["entries"]]


def plain(text: str) -> str:
    return re.sub(r"[\W_]+", " ", text).casefold().strip()


GAME = content("game")


@pytest.fixture(scope="module")
def draft(tmp_path_factory):
    pictures = tmp_path_factory.mktemp("pictures")
    return build_draft(BOOKS / "core-book.pdf", load_profile("standin"), pictures=pictures)


@pytest.fixture(scope="module")
def definition(draft) -> dict:
    return draft.definition


def labels(definition: dict, name: str) -> set[str]:
    return {record["label"].casefold() for record in definition[name]}


def missing(definition: dict, name: str, wanted: list[str]) -> list[str]:
    found = labels(definition, name)
    return [label for label in wanted if label.casefold() not in found]


@pytest.mark.parametrize(
    ("file", "pages", "bookmarks", "depth"),
    [
        ("core-book.pdf", 385, (640, 870), 6),
        ("adventure.pdf", 48, (0, 0), 0),
        ("guide.pdf", 65, (68, 92), 3),
        ("premade-characters.pdf", 12, (0, 0), 0),
        ("handouts.pdf", 4, (0, 0), 0),
    ],
)
def test_each_book_has_the_shape_of_the_book_it_stands_in_for(file, pages, bookmarks, depth) -> None:
    with pymupdf.open(BOOKS / file) as document:
        toc = document.get_toc()
        assert document.page_count == pages
        assert bookmarks[0] <= len(toc) <= bookmarks[1]
        assert max((level for level, *_ in toc), default=0) == depth


def test_the_core_book_gives_the_vocabulary_of_the_game(definition) -> None:
    assert [a["label"] for a in definition["attributes"]] == [a["label"] for a in GAME["attributes"]]
    assert [s["label"] for s in definition["skills"]] == [s["label"] for s in GAME["skills"]]
    assert [p["label"] for p in definition["pools"]] == GAME["pools"]
    assert [c["label"] for c in definition["conditions"]] == GAME["conditions"]
    assert sorted(t["label"] for t in definition["testCategories"]) == sorted(GAME["tests"])
    assert len(definition["goalTables"]) == len(GAME["guilds"])
    assert missing(definition, "keywords", list(GAME["keywords"])) == []


def test_every_written_entry_is_found_with_its_kind(definition) -> None:
    callings = content("callings")["callings"]
    kit = content("kit")
    abilities = [e["name"] for e in entries("talents") + entries("rites")] + [
        c["ability"]["name"] for c in callings
    ]
    items = [row[0] for rows in kit["tables"].values() for row in rows]
    items += [entry["name"] for group in kit["gear"] for entry in group["entries"]]
    assert missing(definition, "abilities", abilities) == []
    assert missing(definition, "items", items) == []
    kinds = {entity["label"]: entity["type"] for entity in definition["entities"]}
    assert [c["name"] for c in callings if kinds.get(c["name"]) != "calling"] == []
    assert [f["name"] for f in entries("foes") if kinds.get(f["name"]) != "foe"] == []


def test_a_foe_keeps_every_number_of_its_card(definition) -> None:
    found = {entity["label"]: entity for entity in definition["entities"]}
    shorts = {a["short"]: a["label"].casefold() for a in GAME["attributes"]}
    for foe in entries("foes"):
        entity = found[foe["name"]]
        assert entity["attributes"] == {shorts[short]: value for short, value in foe["attributes"].items()}
        assert entity["pools"] == {"vigour": {"max": foe["vigour"]}, "daze": {"max": foe["daze"]}}


def test_written_rules_are_read_whole_across_columns_and_pages(definition) -> None:
    texts = Counter()
    for entry in definition["ruleEntries"]:
        texts[plain(entry.get("text") or "")] += 1
    everything = " | ".join(texts)
    paragraphs = [
        block["p"] for blocks in content("rules")["chapters"].values() for block in blocks if "p" in block
    ]
    assert len(paragraphs) > 100
    assert [text[:60] for text in paragraphs if plain(text) not in everything] == []


def test_the_core_book_is_as_large_as_a_real_one_and_reads_cleanly(draft, definition) -> None:
    chapters = [entry for entry in definition["ruleEntries"] if entry.get("page")]
    assert 1060 <= len(chapters) <= 1440
    assert len(definition["abilities"]) >= 200
    assert len(definition["items"]) >= 300
    assert len(definition["keywords"]) >= 85
    assert [entry.id for entry in draft.entries if entry.confidence == Confidence.low] == []
    doubts = Counter(entry.list_name for entry in draft.entries if entry.confidence != Confidence.high)
    assert set(doubts) <= {"pools", "testCategories", "entities"}
    assert len(draft.pictures) >= 100


def test_gm_chapters_stay_with_the_gm(definition) -> None:
    secret = plain(next(b["p"] for b in content("keeper")["sections"] if "p" in b))
    holders = [entry for entry in definition["ruleEntries"] if secret in plain(entry.get("text") or "")]
    assert holders and {entry["audience"] for entry in holders} == {"gm"}
    assert {e["audience"] for e in definition["entities"] if e["type"] == "foe"} == {"gm"}


def test_the_adventure_gives_its_scenes_with_tests_and_foes() -> None:
    written = content("adventure")
    with open_pdf(BOOKS / "adventure.pdf") as document:
        adventure = parse_adventure(document, load_adventure_profile("standin-adventure"))
    assert adventure.title == written["title"]
    scenes = {scene.title: scene for scene in adventure.scenes}
    assert list(scenes) == ["Background", *(scene["title"] for scene in written["scenes"]), "Aftermath"]
    skills = {skill["label"] for skill in GAME["skills"]}
    for scene in written["scenes"]:
        found = scenes[scene["title"]]
        names = {npc.name: npc.count for npc in found.npcs}
        for line in scene["foes"]:
            name, _, count = line.partition(" x")
            assert names[name] == (int(count) if count else None)
        tests = {(test.skill or test.category, test.difficulty) for test in found.tests}
        for line in scene["tests"]:
            mark, name = re.match(r"Mark (\d) (.+?) Test", line).groups()
            assert (name if name in skills else f"{name} Test", int(mark)) in tests


def test_the_guide_gives_every_place_as_a_section() -> None:
    with open_pdf(BOOKS / "guide.pdf") as document:
        guide = parse_reference(document, load_reference_profile("standin-setting"))
    assert guide.kind == "setting"
    levels = {section.title: section.level for section in guide.sections}
    for chapter in content("setting")["guide"]:
        assert levels[chapter["title"]] == 1
        assert [entry["title"] for entry in chapter["entries"] if levels.get(entry["title"]) != 2] == []
    assert len(guide.sections) >= 150


def test_the_handouts_keep_their_tables_row_by_row() -> None:
    with open_pdf(BOOKS / "handouts.pdf") as document:
        variant = parse_reference(document, load_reference_profile("standin-variant"))
    assert variant.kind == "variant"
    sections = {section.title: section.text for section in variant.sections}
    for block in content("variant")["blocks"]:
        if "table" in block:
            table = block["table"]
            rows = sections[table["heading"]].splitlines()
            assert rows[0] == " | ".join(table["columns"])
            assert len(rows) == len(table["rows"]) + 1


def test_the_premade_characters_match_the_core_book(definition) -> None:
    parsed = read_sheets((BOOKS / "premade-characters.pdf").read_bytes(), load_sheet_profile("standin"))
    known = Definition.model_validate(definition)
    written = content("characters")["characters"]
    assert [sheet.name for sheet in parsed] == [hero["name"] for hero in written]
    for sheet, hero in zip(parsed, written, strict=True):
        found = character(sheet, known)
        data = found.data
        assert data.attributes == {name.casefold(): value for name, value in hero["attributes"].items()}
        assert {name: value for name, value in sheet.skills.items() if value} == hero["skills"]
        assert {key: pool.max for key, pool in data.pools.items() if key != "dread"} == {
            key: value for key, value in hero["pools"].items() if value is not None
        }
        assert sheet.derived == hero["values"]
        assert [ability.label for ability in data.abilities if ability.id is None] == []
        assert [item.label for item in data.items if item.id is None] == []
        assert [item.label for item in data.items] == [*hero["weapons"], *hero["gear"]]
        blocks = {block.heading: block for block in data.background}
        assert len(blocks["Vows"].choices) == len(hero["vows"]) and blocks["Vows"].most == 1
        assert blocks["Secrets"].gmHidden is True
        assert data.portrait and data.fields["guild"] == hero["guild"]
        assert found.warnings == []
