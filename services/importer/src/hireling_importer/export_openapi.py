"""Writes the contract to openapi.json. Run: python -m hireling_importer.export_openapi"""

import json
from pathlib import Path

from .app import app

TARGET = Path(__file__).resolve().parents[2] / "openapi.json"


def render() -> str:
    return json.dumps(app.openapi(), indent=2, sort_keys=True) + "\n"


if __name__ == "__main__":
    TARGET.write_text(render(), encoding="utf-8", newline="\n")
