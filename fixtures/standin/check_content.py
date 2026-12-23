"""Checks one written content file against its schema and against the names of the game.

Run with the importer's environment:
    python fixtures/standin/check_content.py fixtures/standin/content/talents.yaml
"""

import re
import sys
from collections import Counter
from pathlib import Path

import yaml
from pydantic import ValidationError

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))

from gen.schema import FILES  # noqa: E402

LONG_DASHES = re.compile(f"[{chr(0x2014)}{chr(0x2013)}]")


def walk(node, found: list):
    """Every mapping in the file, so that names, keywords and numbers can be checked wherever they stand."""
    if isinstance(node, dict):
        found.append(node)
        for value in node.values():
            walk(value, found)
    elif isinstance(node, list):
        for value in node:
            walk(value, found)
    return found


def problems(path: Path) -> list[str]:
    game = yaml.safe_load((HERE / "content/game.yaml").read_text(encoding="utf-8"))
    text = path.read_text(encoding="utf-8")
    data = yaml.safe_load(text)
    try:
        FILES[path.stem].model_validate(data)
    except ValidationError as error:
        return [f"{'.'.join(map(str, fault['loc']))}: {fault['msg']}" for fault in error.errors()[:40]]
    rows = enumerate(text.splitlines(), 1)
    found = [f"line {number}: a dash that is not a hyphen" for number, row in rows if LONG_DASHES.search(row)]
    keywords = {*game["keywords"], "[GUILD]"}
    attributes = {a["label"] for a in game["attributes"]} | {a["short"] for a in game["attributes"]}
    skills = {s["label"] for s in game["skills"]}
    nodes = walk(data, [])
    for node in nodes:
        label = node.get("name") or node.get("title") or "?"
        for keyword in node.get("keywords", []) if isinstance(node.get("keywords"), list) else []:
            if keyword not in keywords:
                found.append(f"{label}: unknown keyword {keyword}")
        if isinstance(node.get("attributes"), dict):
            found += [
                f"{label}: unknown attribute {name}" for name in node["attributes"] if name not in attributes
            ]
        if isinstance(node.get("skills"), dict):
            found += [f"{label}: unknown skill {name}" for name in node["skills"] if name not in skills]
        if "scarcity" in node and node["scarcity"] not in game["scarcities"]:
            found.append(f"{label}: unknown scarcity {node['scarcity']}")
    names = Counter(node["name"].casefold() for node in nodes if isinstance(node.get("name"), str))
    found += [f"the name {name} is used {count} times" for name, count in names.items() if count > 1]
    return found


if __name__ == "__main__":
    failed = False
    for name in sys.argv[1:]:
        faults = problems(Path(name))
        failed |= bool(faults)
        print(f"{name}: {'ok' if not faults else f'{len(faults)} problems'}")
        print("\n".join(f"  {fault}" for fault in faults))
    sys.exit(1 if failed else 0)
