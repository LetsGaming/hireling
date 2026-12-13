"""Sheet importers, one module per format. A profile picks its format by name.

A format module has a `Profile` model, the `magic` bytes its files start with and
`read(data, profile)`, which returns one `ParsedSheet` per character.
"""

from pathlib import Path

import yaml

from ..contract import Profile as ProfileSummary
from ..profile import PROFILE_DIR
from . import premade
from .base import ParsedSheet, SheetError, SheetProfile

IMPORTERS = {"premade-pdf": premade}
SHEET_PROFILE_DIR = PROFILE_DIR / "sheets"

__all__ = [
    "IMPORTERS",
    "ParsedSheet",
    "SheetError",
    "SheetProfile",
    "load_sheet_profile",
    "read_sheets",
    "shipped_sheet_profiles",
]


def load_sheet_profile(source: str | Path) -> SheetProfile:
    """`source` is the id of a shipped profile or a path to a YAML file."""
    path = Path(source)
    if path.suffix not in {".yaml", ".yml"}:
        path = SHEET_PROFILE_DIR / f"{source}.yaml"
    raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    return IMPORTERS[raw["format"]].Profile.model_validate(raw)


def shipped_sheet_profiles(include_tests: bool = False) -> list[ProfileSummary]:
    loaded = [load_sheet_profile(path) for path in sorted(SHEET_PROFILE_DIR.glob("*.yaml"))]
    return [ProfileSummary(id=p.id, name=p.name) for p in loaded if include_tests or not p.test]


def read_sheets(data: bytes, profile: SheetProfile) -> list[ParsedSheet]:
    return IMPORTERS[profile.format].read(data, profile)
