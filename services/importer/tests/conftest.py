from pathlib import Path

import pytest

from hireling_importer.pdf import open_pdf
from hireling_importer.profile import load_profile

ROOT = Path(__file__).resolve().parents[3]
BOOK = ROOT / "fixtures/synthetic/rules-book.pdf"


@pytest.fixture(scope="session")
def book():
    return open_pdf(BOOK)


@pytest.fixture(scope="session")
def profile():
    return load_profile("synthetic")


SHEETS = ROOT / "fixtures/synthetic/character-sheets.pdf"


def _named(*labels: str) -> list[dict]:
    return [{"id": label.lower().replace(" ", "-"), "label": label} for label in labels]


SHEET_DEFINITION = {
    "attributes": [
        {"id": "might", "label": "Might", "short": "MIG"},
        {"id": "nimbleness", "label": "Nimbleness", "short": "NIM"},
        {"id": "grit", "label": "Grit", "short": "GRT"},
        {"id": "wit", "label": "Wit", "short": "WIT"},
        {"id": "nerve", "label": "Nerve", "short": "NRV"},
    ],
    "skills": _named("Climb", "Listen", "Deep Lore"),
    "pools": [
        {"id": "vigour", "label": "Vigour", "scope": "entity", "role": "harm"},
        {"id": "spark", "label": "Spark", "scope": "entity", "role": "own"},
        {"id": "ember", "label": "Ember", "scope": "entity", "role": "own"},
        {"id": "dread", "label": "Dread", "scope": "entity", "role": "own"},
        {"id": "tide", "label": "Tide", "scope": "party", "role": "party", "max": 6},
    ],
    "abilities": _named("Lamplight Vow", "Second Wind"),
    "items": _named("Billhook", "Hand crossbow", "Tin lantern"),
    "cardFields": _named("Calling", "Keywords"),
}
