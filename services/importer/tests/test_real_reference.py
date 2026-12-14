"""Checks against the real setting book and a real rules document. Skipped where the file is absent.

The text is a spoiler, so only counts and page numbers are compared and a failure cannot print
anything else. Expected values are written on the first run to docs/private/fixtures/expected/.
Delete a file there to record it again after an intended change.
"""

import json
from collections import Counter

import pytest
from conftest import ROOT

from hireling_importer.pdf import open_pdf
from hireling_importer.references import load_reference_profile
from hireling_importer.references.parser import parse

FILES = {
    "setting": ("docs/private/WG_SS_2__Flotilla_Guide_250424.pdf", "wrath-and-glory-setting"),
    "variant": ("docs/private/fixtures/sample-handout.pdf", "wrath-and-glory-variant"),
}


@pytest.mark.parametrize("name", FILES)
def test_the_structure_is_the_recorded_one(name) -> None:
    path, profile = FILES[name]
    if not (ROOT / path).is_file():
        pytest.skip("needs the local file")
    try:
        with open_pdf(ROOT / path) as document:
            sections = parse(document, load_reference_profile(profile)).sections
    except Exception as error:
        pytest.fail(f"reading failed with {type(error).__name__}", pytrace=False)
    titles = Counter(section.title.casefold() for section in sections)
    counts = {
        "sections": len(sections),
        "distinct_titles": len(titles),
        "repeated_titles": sum(count > 1 for count in titles.values()),
        "per_page": sorted(Counter(section.page for section in sections).items()),
    }
    counts = json.loads(json.dumps(counts))
    expected = ROOT / f"docs/private/fixtures/expected/reference-{name}.json"
    if not expected.is_file():
        expected.parent.mkdir(parents=True, exist_ok=True)
        expected.write_text(json.dumps(counts) + "\n", encoding="utf-8")
        pytest.skip("expected values recorded")
    recorded = json.loads(expected.read_text(encoding="utf-8"))
    differing = [key for key in counts if counts[key] != recorded.get(key)]
    assert differing == []
