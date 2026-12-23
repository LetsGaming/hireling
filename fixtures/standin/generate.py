"""Builds the stand-in books: invented content at the size of real rulebooks.

Run with the importer's environment: python fixtures/standin/generate.py
"""

import sys
from pathlib import Path

import yaml

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))

from gen import core, others, sheets  # noqa: E402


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
    wanted = sys.argv[1:]
    for name, build in (
        ("core-book.pdf", core.build),
        ("adventure.pdf", others.adventure),
        ("guide.pdf", others.guide),
        ("premade-characters.pdf", sheets.premade),
        ("handouts.pdf", others.handouts),
    ):
        if not wanted or name in wanted:
            save(build(game, files), name)
