import pytest
import yaml
from pydantic import ValidationError

from hireling_importer.profile import PROFILE_DIR, Profile, load_profile, shipped_profiles
from hireling_importer.sheets import load_sheet_profile


def raw() -> dict:
    return yaml.safe_load((PROFILE_DIR / "synthetic.yaml").read_text(encoding="utf-8"))


def test_every_shipped_profile_is_valid() -> None:
    listed = {profile.id for profile in shipped_profiles(include_tests=True)}
    assert listed == {path.stem for path in PROFILE_DIR.glob("*.yaml")}
    assert "synthetic" in listed
    assert "synthetic" not in {profile.id for profile in shipped_profiles()}


def test_first_system_covers_chapters_two_to_fourteen_without_gaps() -> None:
    profile = load_profile("wrath-and-glory")
    assert [chapter.number for chapter in profile.chapters] == list(range(2, 15))
    for before, after in zip(profile.chapters, profile.chapters[1:], strict=False):
        assert after.pages[0] == before.pages[1] + 1
    assert [c.number for c in profile.chapters if c.audience == "gm"] == [13, 14]
    assert profile.chapters[-2].pages[0] == 315 and profile.chapters[-1].pages[1] == 374


@pytest.mark.parametrize(
    "change",
    [
        {"surprise": True},
        {"headings": []},
        {"chapters": [{"number": 1, "title": "a", "pages": [1, 2], "audience": "everyone"}]},
        {"chapters": [{"number": n, "title": "a", "pages": [1, 2], "audience": "gm"} for n in (1, 2)]},
        {"terms": {"capitalized": True, "page_reference": "("}},
    ],
)
def test_rejects_a_broken_profile(change: dict) -> None:
    with pytest.raises(ValidationError):
        Profile.model_validate(raw() | change)


def test_every_character_pool_of_the_first_system_gets_a_maximum_on_import() -> None:
    rules = load_profile("wrath-and-glory").pool_rules
    printed = {key.casefold() for key in load_sheet_profile("wrath-and-glory-premade").sheet.pools}
    without = {name for name, rule in rules.items() if rule.scope == "entity" and rule.max is None}
    assert {name.casefold() for name in without} <= printed
