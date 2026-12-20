import copy

import pytest
import yaml
from conftest import BOOK
from pydantic import ValidationError

from hireling_importer.draft import build_draft
from hireling_importer.found import Confidence
from hireling_importer.goals import goal_tables
from hireling_importer.profile import PROFILE_DIR, Profile
from hireling_importer.segment import Entry
from hireling_importer.tables import Table
from hireling_importer.validate import validate_definition


def raw() -> dict:
    return yaml.safe_load((PROFILE_DIR / "synthetic.yaml").read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def draft(profile):
    return build_draft(BOOK, profile)


def tables(draft):
    return {t["id"]: t for t in draft.definition["goalTables"]}


def test_the_goal_kind_comes_from_the_profile(draft) -> None:
    assert draft.definition["goal"] == {
        "label": "Vow",
        "block": "Vows",
        "pool": "vigour",
        "amount": 1,
        "die": 6,
        "field": "calling",
    }
    assert validate_definition(draft.definition) == []


def test_a_table_for_each_heading_with_rows_by_die_result(draft) -> None:
    found = tables(draft)
    assert list(found) == ["lamp-warden", "guild-runner", "bell-ringer"]
    warden = found["lamp-warden"]
    assert warden["value"] == "Lamp Warden"
    assert [row["roll"] for row in warden["rows"]] == [1, 2, 3, 4, 5, 6]
    assert warden["rows"][1] == {"roll": 2, "text": "Guard the ferry."}


def test_a_clean_table_is_trusted_and_a_flawed_one_is_checked(draft) -> None:
    reports = {e.id: e for e in draft.entries if e.list_name == "goalTables"}
    assert reports["lamp-warden"].confidence == Confidence.high
    assert reports["lamp-warden"].page == 10
    flawed = reports["bell-ringer"]
    assert flawed.confidence == Confidence.check
    assert "number 2 appears twice" in flawed.reason
    assert "no row for 3, 4, 5, 6" in flawed.reason
    assert [row["roll"] for row in tables(draft)["bell-ringer"]["rows"]] == [1, 2]


def test_a_value_without_a_table_is_reported_and_not_invented(draft) -> None:
    assert draft.missing_goal_values == ["Reed Cutter", "Fen Piper"]
    assert "reed-cutter" not in tables(draft)


def test_no_goal_without_the_section() -> None:
    data = raw()
    del data["goal"]
    profile = Profile.model_validate(data)
    result = goal_tables([], profile, {"vigour"}, {"calling"})
    assert (result.goal, result.tables, result.missing) == (None, [], [])


def test_no_goal_when_the_pool_was_not_found(profile) -> None:
    assert goal_tables([], profile, set(), {"calling"}).goal is None
    assert goal_tables([], profile, {"vigour"}, set()).goal is None


def entry(title: str, *grids: Table, audience="player", setting=False) -> Entry:
    return Entry("e", title, 1, audience, 3, 3, 2, tables=list(grids), setting=setting)


def grid(title: str | None, rows: list[tuple[str, str]], columns=("Roll", "Vow")) -> Table:
    return Table(3, (0, 0, 1, 1), title, columns, tuple(dict(zip(columns, row, strict=True)) for row in rows))


def title_profile(**tables) -> Profile:
    data = copy.deepcopy(raw())
    data["goal"]["tables"] = {
        "roll": "roll",
        "text": "vow",
        "value_from": "title",
        "title": r"(?i)^(?P<value>.+) vows$",
        **tables,
    }
    return Profile.model_validate(data)


def test_the_value_can_come_from_the_title_of_the_table() -> None:
    profile = title_profile()
    rows = [(str(n), f"goal {n}") for n in range(1, 7)]
    entries = [entry("Elsewhere", grid("FEN PIPER VOWS", rows), grid("Fen notes", rows))]
    result = goal_tables(entries, profile, {"vigour"}, {"calling"})
    assert [f.record["value"] for f in result.tables] == ["Fen Piper"]
    assert result.tables[0].id == "fen-piper"


def test_a_range_fills_each_number_and_a_second_table_for_a_value_lowers_trust() -> None:
    profile = title_profile()
    ranged = [("1-2", "low"), ("3", "mid"), ("4\u20136", "high")]
    entries = [entry("x", grid("A VOWS", ranged), grid("A VOWS", ranged))]
    result = goal_tables(entries, profile, {"vigour"}, {"calling"})
    assert len(result.tables) == 1
    found = result.tables[0]
    assert [r["roll"] for r in found.record["rows"]] == [1, 2, 3, 4, 5, 6]
    assert found.confidence == Confidence.check
    assert "second table" in found.reason


def test_rows_above_the_die_or_unreadable_are_dropped_and_flagged() -> None:
    profile = title_profile()
    rows = [("1", "one"), ("7", "seven"), ("x", "word"), ("2", "")]
    result = goal_tables([entry("x", grid("B VOWS", rows))], profile, {"vigour"}, {"calling"})
    found = result.tables[0]
    assert found.record["rows"] == [{"roll": 1, "text": "one"}]
    assert found.confidence == Confidence.check


@pytest.mark.parametrize(
    "change",
    [
        {"die": 1},
        {"amount": 0},
        {"pool": "Vigour"},
        {"tables": {"roll": "a", "text": "b", "value_from": "title"}},
        {"tables": {"roll": "a", "text": "b", "value_from": "title", "title": "(?P<name>.+)"}},
        {"tables": {"roll": "a", "text": "b", "surprise": 1}},
        {"surprise": 1},
    ],
)
def test_rejects_a_broken_goal_section(change: dict) -> None:
    data = raw()
    data["goal"] |= change
    with pytest.raises(ValidationError):
        Profile.model_validate(data)


def test_tables_of_a_gm_chapter_or_the_setting_chapter_are_left_out() -> None:
    profile = title_profile()
    rows = [(str(n), f"goal {n}") for n in range(1, 7)]
    entries = [
        entry("x", grid("GM VOWS", rows), audience="gm"),
        entry("y", grid("LAND VOWS", rows), setting=True),
        entry("z", grid("OPEN VOWS", rows)),
    ]
    result = goal_tables(entries, profile, {"vigour"}, {"calling"})
    assert [f.record["value"] for f in result.tables] == ["Open"]
