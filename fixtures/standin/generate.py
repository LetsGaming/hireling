"""Builds the stand-in books: invented content at the size of real rulebooks.

Run with the importer's environment: python fixtures/standin/generate.py [--slice]
"""

import sys
from pathlib import Path

import yaml

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))

from gen import core  # noqa: E402


def load(name: str) -> dict:
    return yaml.safe_load((HERE / "content" / name).read_text(encoding="utf-8"))


def save(doc, name: str) -> None:
    doc.save(HERE / name, garbage=4, deflate=True, no_new_id=True)
    print(name, doc.page_count, "pages")


if __name__ == "__main__":
    game = load("game.yaml")
    if "--slice" in sys.argv:
        content = load("slice.yaml")
        save(core.build(game, content, content["slice_pages"]), "slice.pdf")
