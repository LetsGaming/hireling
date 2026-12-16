"""Builds a definition that ships with the app: a part of an openly licensed document, chosen by hand.

The choices file names the profile, the rules that are taken and how they connect, the tables among
them and the pools. All text of the document comes from the PDF.
"""

import json
import re
import sys
from pathlib import Path

import yaml

from .draft import build_draft
from .found import slug
from .graph import summaries
from .pdf import Document, Line, open_pdf, read_lines
from .profile import Profile, load_profile
from .segment import Words, segment
from .tables import Table
from .validate import validate_definition

ROOT = Path(__file__).resolve().parents[4]
# A line this far below the one before starts the next row; less is a wrapped cell.
_ROW_PITCH = 14
# A gap this large ends a table.
_TABLE_GAP = 20
# Values may be centred, so they start a little before or after their header.
_SLACK = 4
_ENDS = re.compile(r"[.!?:”)]$")
_STEP = re.compile(r"\d{1,2}[.:]\s")


class BundleError(Exception):
    """The document does not hold what the choices name."""


def _read_part(document: Document, part: dict, words: Words) -> tuple[Table, list[str], list[list[str]]]:
    """One block of a table: where it lies, its column headers and its rows."""
    left, right = part["columns"]
    number = part["page"]
    lines = sorted(
        (line for line in read_lines(document, number) if left <= line.bbox[0] < right),
        key=lambda line: (line.bbox[1], line.bbox[0]),
    )
    caption = part.get("caption")
    top = 0.0
    if caption:
        # A heading may read the same; the caption of a table is the smaller line.
        found = min(
            (line for line in lines if line.text == caption),
            key=lambda line: line.spans[0].size,
            default=None,
        )
        if found is None:
            raise BundleError(f"page {number}: no caption {caption}")
        lines = [line for line in lines if line.bbox[1] > found.bbox[1] + 1]
        top = found.bbox[1]
    if not lines:
        raise BundleError(f"page {number}: no table under {caption or 'the column'}")
    header = [line for line in lines if abs(line.bbox[1] - lines[0].bbox[1]) < 2]
    font = lines[len(header)].spans[0].font
    size = lines[len(header)].spans[0].size
    body: list[list[list[Line]]] = []
    previous = header[0].bbox[1]
    for line in lines[len(header) :]:
        span = line.spans[0]
        if span.font != font or abs(span.size - size) > 0.4 or line.bbox[1] - previous > _TABLE_GAP:
            break
        column = max((i for i, head in enumerate(header) if head.bbox[0] <= line.bbox[0] + _SLACK), default=0)
        if not body or line.bbox[1] - previous >= _ROW_PITCH:
            body.append([[] for _ in header])
        body[-1][column].append(line)
        previous = line.bbox[1]

    def cell(found: list[Line]) -> str:
        text = ""
        for line in found:
            text = words.join(text, line.text) if text else line.text
        return " ".join(text.split())

    placed = [*header, *(line for row in body for found in row for line in found)]
    bbox = (
        min(line.bbox[0] for line in placed),
        top or min(line.bbox[1] for line in placed),
        max(line.bbox[2] for line in placed),
        max(line.bbox[3] for line in placed),
    )
    rows = [[cell(found) for found in row] for row in body]
    return Table(number, bbox, None, (), ()), [line.text for line in header], rows


def _table_text(caption: str, header: list[str], rows: list[list[str]]) -> str:
    half = len(header) // 2
    # A table set in two halves side by side reads as one.
    if half and header[:half] == header[half:]:
        rows = [row[:half] for row in rows] + [row[half:] for row in rows]
        header = header[:half]
    lines = [caption, " | ".join(header)]
    lines += [" | ".join(row) for row in rows if any(row)]
    return "\n".join(lines)


def _tables(
    document: Document, choices: dict, words: Words
) -> tuple[dict[int, list[Table]], dict[str, list[str]]]:
    blocks: dict[int, list[Table]] = {}
    texts: dict[str, list[str]] = {}
    for table in choices["tables"]:
        header: list[str] = []
        rows: list[list[str]] = []
        for part in table["parts"]:
            block, found, more = _read_part(document, part, words)
            blocks.setdefault(part["page"], []).append(block)
            header = header or found
            rows += more
        caption = table["parts"][0]["caption"]
        texts.setdefault(table["rule"], []).append(_table_text(caption, header, rows))
    return blocks, texts


def _paragraphs(found: list[str], words: Words) -> list[str]:
    """Joins what a hanging indent split: prose or a numbered step that stops inside a sentence."""
    joined: list[str] = []
    for paragraph in found:
        previous = joined[-1] if joined else ""
        running = _STEP.match(previous) or ("." in previous and not previous.startswith("•"))
        if running and not _ENDS.search(previous) and not paragraph.startswith("•"):
            joined[-1] = words.join(joined[-1], paragraph)
        else:
            joined.append(paragraph)
    return [" ".join(paragraph.split()) for paragraph in joined]


def _rules(document: Document, profile: Profile, choices: dict) -> list[dict]:
    words = Words()
    for number in range(1, document.page_count + 1):
        for line in read_lines(document, number):
            words.learn(line.text)
    blocks, tables = _tables(document, choices, words)
    entries = segment(document, profile, lambda _, number, __: blocks.get(number, []))
    summary = summaries(entries, profile)
    found = {(e.title, e.page - profile.page_offset): e for e in entries}
    records = [{**group, "audience": "player", "edges": []} for group in choices["groups"]]
    for rule in choices["rules"]:
        heading = rule.get("heading", rule["title"])
        entry = found.get((heading, rule["page"]))
        if entry is None:
            raise BundleError(f"page {rule['page']}: no heading {heading}")
        prose = _paragraphs(entry.paragraphs, words)
        text = "\n".join([*prose, *tables.pop(rule["id"], [])])
        records.append(
            {
                "id": rule["id"],
                "title": rule["title"],
                "audience": "player",
                "summary": rule.get("summary", prose[0] if prose else summary[entry.id]),
                "edges": [
                    {"type": kind, "to": to}
                    for key, kind in (("see", "reference"), ("triggers", "triggers"))
                    for to in rule.get(key, [])
                ],
                "parent": rule["parent"],
                "text": text,
                "page": rule["page"],
            }
        )
    if tables:
        raise BundleError(f"tables for rules that are not taken: {', '.join(tables)}")
    return records


def _pools(chosen: list[dict]) -> list[dict]:
    pools = []
    for pool in chosen:
        levels = pool.get("levels")
        if not levels:
            pools.append(pool)
            continue
        for level in range(1, levels + 1):
            shared = {key: value for key, value in pool.items() if key != "levels"}
            pools.append(
                {**shared, "id": f"{pool['id']}-{level}", "label": pool["label"].format(level=level)}
            )
    return pools


def build(pdf: Path, choices_file: Path) -> dict:
    choices = yaml.safe_load(choices_file.read_text(encoding="utf-8"))
    profile = load_profile(choices["profile"])
    draft = build_draft(pdf, profile).definition
    rule_for = choices["ruleFor"]
    with open_pdf(pdf) as document:
        rules = _rules(document, profile, choices)
    by_title = {slug(rule["title"]): rule["id"] for rule in rules}
    system = dict(draft["system"])
    system["attribution"] = f"{system['attribution']} {choices['notice']}"
    definition = {
        "system": system,
        "attributes": [
            {**a, "short": choices["shortNames"][a["id"]], "ruleEntry": rule_for["attributes"]}
            for a in draft["attributes"]
        ],
        "skills": [{**s, "ruleEntry": rule_for["skills"]} for s in draft["skills"]],
        "pools": _pools(choices["pools"]),
        "conditions": [{**c, "ruleEntry": by_title[c["id"]]} for c in draft["conditions"]],
        "testCategories": [
            {**t, "ruleEntry": rule_for["testCategories"][t["id"]]} for t in draft["testCategories"]
        ],
        **{name: [] for name in ("keywords", "abilities", "items", "entityTypes", "entities")},
        "cardFields": draft["cardFields"],
        "ruleEntries": rules,
    }
    if errors := validate_definition(definition):
        raise BundleError(f"the result is not a valid definition ({len(errors)} errors): {errors[:3]}")
    return definition


def write(definition: dict) -> str:
    return json.dumps(definition, ensure_ascii=False, indent=2) + "\n"


def main(arguments: list[str]) -> None:
    if len(arguments) != 1:
        raise SystemExit("usage: python -m hireling_importer.bundle <SRD_CC_v5.2.1.pdf>")
    choices = ROOT / "services/importer/bundled/srd-5-2-1.yaml"
    target = ROOT / "apps/api/definitions/srd-5-2-1.json"
    target.write_text(write(build(Path(arguments[0]), choices)), encoding="utf-8", newline="\n")
    print(f"wrote {target}")


if __name__ == "__main__":
    main(sys.argv[1:])
