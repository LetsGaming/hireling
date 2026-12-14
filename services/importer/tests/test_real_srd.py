"""The second system, on the openly licensed document itself. Skipped where the file is not present."""

from pathlib import Path

import pytest

from hireling_importer.draft import build_draft
from hireling_importer.profile import load_profile

PDF = Path(__file__).resolve().parents[3] / "docs/private/SRD_CC_v5.2.1.pdf"

pytestmark = pytest.mark.skipif(not PDF.is_file(), reason="needs the local SRD")


def test_vocabulary_and_rules_extract_from_the_profile() -> None:
    definition = build_draft(PDF, load_profile("srd-5-2-1")).definition
    counts = {name: len(definition[name]) for name in ("attributes", "skills", "conditions", "pools")}
    assert counts == {"attributes": 6, "skills": 18, "conditions": 15, "pools": 4}
    assert [t["label"] for t in definition["testCategories"]] == [
        "Ability Check",
        "Saving Throw",
        "Attack Roll",
    ]
    assert len(definition["ruleEntries"]) > 2000
    prone = next(e for e in definition["ruleEntries"] if e["title"] == "Prone [Condition]")
    assert prone["text"].startswith("While you have the Prone condition")
