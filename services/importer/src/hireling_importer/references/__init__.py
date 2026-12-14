"""Reference documents: a setting book or rule variants, read into titled sections."""

from pathlib import Path

import yaml

from ..contract import ReferenceProfileSummary
from ..profile import PROFILE_DIR
from .profile import ReferenceProfile

REFERENCE_PROFILE_DIR = PROFILE_DIR / "references"


def load_reference_profile(source: str | Path) -> ReferenceProfile:
    """`source` is the id of a shipped profile or a path to a YAML file."""
    path = Path(source)
    if path.suffix not in {".yaml", ".yml"}:
        path = REFERENCE_PROFILE_DIR / f"{source}.yaml"
    return ReferenceProfile.model_validate(yaml.safe_load(path.read_text(encoding="utf-8")))


def shipped_reference_profiles(include_tests: bool = False) -> list[ReferenceProfileSummary]:
    loaded = [load_reference_profile(path) for path in sorted(REFERENCE_PROFILE_DIR.glob("*.yaml"))]
    return [
        ReferenceProfileSummary(id=p.id, name=p.name, kind=p.kind)
        for p in loaded
        if include_tests or not p.test
    ]
