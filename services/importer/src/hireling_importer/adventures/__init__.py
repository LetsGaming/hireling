"""Adventure import: a book read into GM-only scenes, as its profile describes."""

from pathlib import Path

import yaml

from ..contract import Profile as ProfileSummary
from ..profile import PROFILE_DIR
from .profile import AdventureProfile

ADVENTURE_PROFILE_DIR = PROFILE_DIR / "adventures"


def load_adventure_profile(source: str | Path) -> AdventureProfile:
    """`source` is the id of a shipped profile or a path to a YAML file."""
    path = Path(source)
    if path.suffix not in {".yaml", ".yml"}:
        path = ADVENTURE_PROFILE_DIR / f"{source}.yaml"
    return AdventureProfile.model_validate(yaml.safe_load(path.read_text(encoding="utf-8")))


def shipped_adventure_profiles(include_tests: bool = False) -> list[ProfileSummary]:
    loaded = [load_adventure_profile(path) for path in sorted(ADVENTURE_PROFILE_DIR.glob("*.yaml"))]
    return [ProfileSummary(id=p.id, name=p.name) for p in loaded if include_tests or not p.test]
