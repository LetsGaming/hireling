import copy
from pathlib import Path

import pytest
import yaml
from conftest import BOOK

from hireling_importer.draft import Found, WrongBook, _mark_setting, build_draft
from hireling_importer.graph import summaries
from hireling_importer.profile import Anchor, Profile, load_profile
from hireling_importer.segment import Entry, segment
from hireling_importer.validate import validate_definition
from hireling_importer.vocabulary import vocabulary


@pytest.fixture(scope="module")
def draft(profile):
    return build_draft(BOOK, profile)


@pytest.fixture(scope="module")
def definition(draft):
    return draft.definition


def by_id(definition, name):
    return {record["id"]: record for record in definition[name]}


def rule(definition, title):
    found = [entry for entry in definition["ruleEntries"] if entry["title"].upper() == title]
    assert len(found) == 1
    return found[0]


def test_vocabulary(definition) -> None:
    assert [(a["id"], a["short"]) for a in definition["attributes"]] == [
        ("might", "MIG"),
        ("nimbleness", "NIM"),
        ("grit", "GRT"),
        ("wit", "WIT"),
        ("nerve", "NRV"),
    ]
    assert [(s["id"], s["label"], s["attribute"]) for s in definition["skills"]] == [
        ("climb", "Climb", "might")
    ]
    assert [pool["id"] for pool in definition["pools"]] == ["vigour", "daze"]
    assert definition["pools"][0]["maxFrom"] == "sheet"
    assert [c["id"] for c in definition["conditions"]] == ["daze", "spent"]
    assert definition["conditions"][0]["ruleEntry"] == rule(definition, "DAZE")["id"]
    assert [t["id"] for t in definition["testCategories"]] == ["dread-test"]


def test_a_statblock_is_an_entity_of_the_gamemaster(definition) -> None:
    assert by_id(definition, "entities")["marsh-wight"] == {
        "id": "marsh-wight",
        "label": "Marsh Wight",
        "type": "threat",
        "audience": "gm",
        "attributes": {"might": 4, "nimbleness": 2, "grit": 5, "wit": 1, "nerve": 3},
        "pools": {"vigour": {"max": 7}, "daze": {"max": 9}},
        "keywords": [],
    }
    assert "Cold Grip" in rule(definition, "MARSH WIGHT")["text"]


def test_an_archetype_is_an_entity_with_its_ability(definition) -> None:
    keeper = by_id(definition, "entities")["lamp-keeper"]
    assert keeper["audience"] == "player"
    assert keeper["attributes"] == {"might": 3, "nerve": 2}
    assert keeper["keywords"] == ["warden"]
    assert keeper["preset"] is True
    assert keeper["abilities"] == ["night-watch"]
    assert by_id(definition, "abilities")["night-watch"]["text"] == "You never sleep on the causeway."
    assert [t["id"] for t in definition["entityTypes"]] == ["archetype", "threat"]


def test_talents_are_abilities_without_triggers(definition) -> None:
    abilities = by_id(definition, "abilities")
    vow = abilities["lamplight-vow-30-xp"]
    assert vow["triggers"] == []
    assert vow["text"].startswith("Keyword: WARDEN\nEffect: Allies")
    assert len(abilities) == 3


def test_items_come_from_the_tables_of_player_chapters(definition) -> None:
    items = by_id(definition, "items")
    assert len(items) == 11
    assert items["sling"]["kind"] == "weapon-ranged"
    assert items["sling"]["stats"]["HARM"] == "3+1d"
    assert items["sling"]["skill"] == "climb"
    assert "skill" not in next(item for item in items.values() if item["kind"] == "armour")


def test_keywords_of_the_gamemaster_alone_are_kept_from_players(definition) -> None:
    assert [k["id"] for k in definition["keywords"]] == ["warden", "guild-of-lamps", "lampborn"]
    for name in ("MARSH", "UNDEAD"):
        assert rule(definition, name)["audience"] == "gm"
    assert rule(definition, "WARDEN")["audience"] == "player"


def test_audience_follows_the_chapter_and_nothing_points_a_player_at_the_gamemaster(definition) -> None:
    rules = by_id(definition, "ruleEntries")
    assert {r["audience"] for r in rules.values() if r.get("page") == 5} == {"gm"}
    assert all(
        rules[edge["to"]]["audience"] == "player"
        for entry in rules.values()
        if entry["audience"] == "player"
        for edge in entry["edges"]
    )


def test_mentions_become_typed_edges(definition) -> None:
    daze = rule(definition, "DAZE")
    assert {"type": "reference", "to": rule(definition, "SPENT")["id"]} in daze["edges"]
    assert daze["id"] not in {edge["to"] for edge in daze["edges"]}
    vow = rule(definition, "LAMPLIGHT VOW (30 XP)")
    assert {"type": "prerequisite", "to": "keyword-warden"} in vow["edges"]
    assert {"type": "modifies", "to": rule(definition, "Dread Tests".upper())["id"]} in vow["edges"]


def test_every_rule_entry_has_a_summary_and_its_printed_page(definition) -> None:
    assert all(entry["summary"] for entry in definition["ruleEntries"])
    assert rule(definition, "SPENT")["page"] == 2
    assert rule(definition, "SPENT")["summary"].startswith("While Spent you cannot run. When the ember")


def test_every_record_has_one_report(draft, definition) -> None:
    reported = sorted((entry.list_name, entry.id) for entry in draft.entries)
    records = sorted(
        (name, record["id"])
        for name, value in definition.items()
        if name not in ("system", "goal")
        for record in value
    )
    assert reported == records
    assert all(entry.reason for entry in draft.entries if entry.confidence != "high")


@pytest.mark.parametrize(
    ("name", "change"),
    [
        ("duplicate", lambda d: d["keywords"].append(d["keywords"][0])),
        ("skill", lambda d: d["skills"][0].update(attribute="nothing")),
        ("edge", lambda d: d["ruleEntries"][0]["edges"].append({"type": "reference", "to": "nothing"})),
        ("trait", lambda d: d["items"][0]["traits"].append("nothing")),
        ("maximum", lambda d: d["pools"][0].pop("maxFrom")),
        ("shape", lambda d: d["entities"][0].update(audience="everyone")),
    ],
)
def test_validation_finds_broken_definitions(definition, name: str, change) -> None:
    broken = copy.deepcopy(definition)
    change(broken)
    assert validate_definition(broken), name


def test_members_can_be_the_sections_below_a_heading(book, profile) -> None:
    anchor = Anchor(list="conditions", pages=(1, 2), heading="Dread Tests")
    changed = profile.model_copy(update={"vocabulary": [anchor]})
    assert [f.id for f in vocabulary(book, segment(book, profile), changed)] == [
        "holding-nerve",
        "crowds-boxout",
    ]


PROFILES = Path(__file__).resolve().parents[1] / "src/hireling_importer/profiles"


def test_card_fields_match_the_labels_the_sheet_profile_reads() -> None:
    for book, sheets in (("synthetic", "synthetic"), ("wrath-and-glory", "wrath-and-glory-premade")):
        declared = {field["id"] for field in load_profile(book).card_fields}
        layout = PROFILES / "sheets" / f"{sheets}.yaml"
        read = {
            label["id"]
            for label in yaml.safe_load(layout.read_text(encoding="utf-8"))["cover"]["fields"]["labels"]
        }
        assert read <= declared, book


def test_a_section_keeps_the_section_it_belongs_to(definition) -> None:
    rules = by_id(definition, "ruleEntries")
    nested = [entry for entry in rules.values() if "parent" in entry]
    assert nested
    assert all(rules[entry["parent"]]["audience"] == entry["audience"] for entry in nested)
    assert all(entry["parent"] != entry["id"] for entry in nested)


def test_list_entries_point_to_the_section_that_explains_them(definition) -> None:
    rules = by_id(definition, "ruleEntries")
    for name in ("attributes", "skills", "conditions", "testCategories"):
        assert all(record["ruleEntry"] in rules for record in definition[name]), name
    assert rules[by_id(definition, "keywords")["warden"]["ruleEntry"]]["title"].upper() == "WARDEN"


def test_a_heading_without_text_of_its_own_lists_its_sections(profile) -> None:
    def entry(id: str, title: str, parent: str | None = None, paragraphs: list[str] | None = None) -> Entry:
        return Entry(
            id, title, 1, "player", 2, 2, 2 if parent else 1, parent=parent, paragraphs=paragraphs or []
        )

    entries = [
        entry("a", "Traits"),
        entry("b", "Guard", "a", ["How hard you are to hit."]),
        entry("c", "Vigour", "a", ["How much you can take."]),
    ]
    assert summaries(entries, profile)["a"] == "Guard, Vigour"


def test_what_was_read_from_the_setting_chapter_says_so(profile) -> None:
    first = next(chapter.pages[0] for chapter in profile.chapters if chapter.setting)
    records = [
        Found("items", {"id": "inside"}, first),
        Found("items", {"id": "outside"}, first - 1),
        Found("keywords", {"id": "mirefolk", "label": "Mirefolk"}),
    ]
    _mark_setting(records, profile, {"mirefolk"})
    assert [record.record.get("setting") for record in records] == [True, None, True]


def test_entries_of_the_setting_chapter_say_so(book, profile) -> None:
    draft = build_draft(BOOK, profile)
    entries = draft.definition["ruleEntries"]
    marked = [entry for entry in entries if entry.get("setting")]
    assert {entry["title"] for entry in marked} == {"Lands", "The Saltmarsh", "Tollgate"}
    assert all(entry["audience"] == "player" and entry["page"] == 9 for entry in marked)
    assert not any(entry.get("setting") for entry in entries if entry.get("page") != 9)


def test_refuses_a_book_that_is_not_the_one_of_the_profile(profile) -> None:
    # The synthetic book prints none of its chapter titles.
    with pytest.raises(WrongBook):
        build_draft(BOOK, profile.model_copy(update={"chapters_named": True}))


def test_powers_and_described_gear_are_read_from_their_entries() -> None:
    from hireling_importer.profile import load_profile
    from hireling_importer.segment import Entry
    from hireling_importer.templates import abilities, described_items

    profile = load_profile("wrath-and-glory")

    def entry(title: str, *paragraphs: str) -> Entry:
        return Entry(title, title, 1, "player", 1, 1, 4, paragraphs=list(paragraphs))

    entries = [
        entry("Smite", "XP Cost: 0", "DN: 3", "Activation: Action"),
        entry(
            "Blanket", "Warm.", "Effect: Keeps you warm.", "Value: 1", "Rarity: Common", "Keywords: IMPERIUM"
        ),
        entry("Lore", "Some prose."),
    ]
    assert [a.record["label"] for a in abilities(entries, profile)] == ["Smite"]
    (item,) = described_items(entries, profile, {"imperium": "imperium"})
    assert item.record["label"] == "Blanket"
    assert item.record["stats"] == {"Effect": "Keeps you warm.", "Value": "1", "Rarity": "Common"}
    assert item.record["traits"] == ["imperium"]


def test_derived_values_of_the_profile_reach_the_definition_and_unknown_references_drop_them(
    profile, definition
) -> None:
    attribute = definition["attributes"][0]["id"]
    rules = [
        {
            "id": "guard",
            "label": "Guard",
            "formula": {"terms": [{"attribute": attribute}], "plus": -1, "min": 1},
        },
        {"id": "pace", "label": "Pace"},
        {"id": "lost", "label": "Lost", "formula": {"terms": [{"skill": "no-such-skill"}]}},
    ]
    with_rules = Profile.model_validate(profile.model_dump() | {"derived": rules})
    built = build_draft(BOOK, with_rules).definition
    assert built["derived"] == rules[:2]
    assert "derived" not in definition


def test_a_term_of_a_formula_names_exactly_one_source(profile) -> None:
    rule = {"id": "guard", "label": "Guard", "formula": {"terms": [{"attribute": "a", "skill": "b"}]}}
    with pytest.raises(ValueError, match="one of attribute, skill or field"):
        Profile.model_validate(profile.model_dump() | {"derived": [rule]})
