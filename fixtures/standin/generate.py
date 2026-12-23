"""Builds the stand-in books: invented content at the size of real rulebooks.

Run with the importer's environment: python fixtures/standin/generate.py
"""

import sys
from pathlib import Path

import yaml

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))

from gen import core  # noqa: E402


def load() -> dict[str, dict]:
    return {
        path.stem: yaml.safe_load(path.read_text(encoding="utf-8"))
        for path in sorted((HERE / "content").glob("*.yaml"))
    }


def save(doc, name: str) -> None:
    doc.save(HERE / name, garbage=4, deflate=True, no_new_id=True)
    print(name, doc.page_count, "pages", (HERE / name).stat().st_size // 1024, "KB")


if __name__ == "__main__":
    files = load()
    game = files.pop("game")
    save(core.build(game, files), "core-book.pdf")
