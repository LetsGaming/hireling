"""Checks against the real adventure. Skipped where the file is absent.

Its text is a spoiler, so only counts and page numbers are compared and a failure cannot print
anything else. Expected values are written on the first run to docs/private/fixtures/expected/.
Delete that file to record them again after an intended change.
"""

import json

import pytest
from conftest import ROOT

from hireling_importer.adventures import load_adventure_profile
from hireling_importer.adventures.parser import parse
from hireling_importer.pdf import open_pdf

PDF = ROOT / "docs/private/WG_SS_1__Traitors_Hymn_250425.pdf"
EXPECTED = ROOT / "docs/private/fixtures/expected/adventure.json"

pytestmark = pytest.mark.skipif(not PDF.is_file(), reason="needs the local adventure")


@pytest.fixture(scope="module")
def counts():
    try:
        with open_pdf(PDF) as document:
            adventure = parse(document, load_adventure_profile("wrath-and-glory-adventure"))
    except Exception as error:
        pytest.fail(f"reading failed with {type(error).__name__}", pytrace=False)
    scenes = adventure.scenes
    npcs = [npc for scene in scenes for npc in scene.npcs]
    tests = [test for scene in scenes for test in scene.tests]
    return {
        "scenes": len(scenes),
        "npcs": len(npcs),
        "counted_npcs": sum(npc.count is not None for npc in npcs),
        "distinct_npcs": len({npc.name for npc in npcs}),
        "tests": len(tests),
        "tests_with_difficulty": sum(test.difficulty is not None for test in tests),
        "facts": sum(len(scene.facts) for scene in scenes),
        "per_scene": [[s.page, len(s.npcs), len(s.tests), len(s.facts)] for s in scenes],
    }


def test_the_structure_is_the_recorded_one(counts) -> None:
    if not EXPECTED.is_file():
        EXPECTED.parent.mkdir(parents=True, exist_ok=True)
        EXPECTED.write_text(json.dumps(counts) + "\n", encoding="utf-8")
        pytest.skip("expected values recorded")
    recorded = json.loads(EXPECTED.read_text(encoding="utf-8"))
    differing = [key for key in counts if counts[key] != recorded.get(key)]
    assert differing == []


def test_the_scenes_are_in_page_order_and_filled(counts) -> None:
    pages = [row[0] for row in counts["per_scene"]]
    in_order = pages == sorted(pages)
    assert in_order
    assert counts["scenes"] >= 20
    assert counts["tests"] >= 40
    assert counts["npcs"] >= 10
