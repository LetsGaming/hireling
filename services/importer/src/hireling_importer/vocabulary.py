"""Attributes, skills, conditions, pools and test categories, from the profile's anchors."""

import re

from .contract import Confidence
from .found import Found, Ids, display_name, doubts, slug
from .pdf import Document, Line, read_lines
from .profile import Anchor, PoolRule, Profile, TestRule
from .segment import Entry, normalise

_LISTS = ("attributes", "skills", "pools", "conditions", "testCategories")
# Points within which two lines share a column or a baseline.
_ALIGNED = 6
# A gap of more than this many line heights ends a table.
_ROW_GAP = 2


def _in_pages(entry: Entry, anchor: Anchor) -> bool:
    return anchor.pages[0] <= entry.page <= anchor.pages[1] and entry.audience == "player"


def _below(entries: list[Entry], anchor: Anchor) -> list[Entry]:
    start = next(
        (
            index
            for index, entry in enumerate(entries)
            if _in_pages(entry, anchor) and normalise(entry.title) == normalise(anchor.heading)
        ),
        None,
    )
    if start is None:
        return []
    members = []
    for entry in entries[start + 1 :]:
        if entry.level <= entries[start].level or not _in_pages(entry, anchor):
            break
        if anchor.level is None or entry.level == anchor.level:
            members.append(entry)
    return members


def _named(entries: list[Entry], anchor: Anchor, name: str) -> Entry | None:
    """The section about a name: its own heading, preferably inside the anchor's pages."""
    wanted = {normalise(name), normalise(f"{name}s")}
    found = [e for e in entries if e.audience == "player" and normalise(e.title) in wanted]
    return next((e for e in found if _in_pages(e, anchor)), found[0] if found else None)


def _column(lines: tuple[Line, ...], header: Line) -> list[Line]:
    """The cells under a column header, down to the first gap or change of type."""
    below = sorted(
        (
            line
            for line in lines
            if abs(line.bbox[0] - header.bbox[0]) < _ALIGNED and line.bbox[1] > header.bbox[1]
        ),
        key=lambda line: line.bbox[1],
    )
    cells: list[Line] = []
    for line in below:
        previous = cells[-1] if cells else header
        height = previous.bbox[3] - previous.bbox[1]
        other_type = cells and line.spans[0].font != cells[0].spans[0].font
        if other_type or line.bbox[1] - previous.bbox[3] > _ROW_GAP * height:
            break
        cells.append(line)
    return cells


def _rows(document: Document, anchor: Anchor) -> list[tuple[str, dict[str, str], None]]:
    wanted = anchor.columns
    excluded = {normalise(title) for title in anchor.exclude}
    members: list[tuple[str, dict[str, str], None]] = []
    for number in range(anchor.pages[0], min(anchor.pages[1], document.page_count) + 1):
        lines = read_lines(document, number)
        for header in (line for line in lines if line.text == wanted.label):
            # The nearest one to the right: another table beside this one may use the same words.
            other = min(
                (
                    line
                    for line in lines
                    if line.text == wanted.attribute
                    and line.bbox[0] > header.bbox[0]
                    and abs(line.bbox[1] - header.bbox[1]) < _ALIGNED
                ),
                key=lambda line: line.bbox[0],
                default=None,
            )
            if wanted.attribute and other is None:
                continue
            for cell in _column(lines, header):
                groups = {}
                if other:
                    beside = next(
                        (
                            line.text
                            for line in lines
                            if abs(line.bbox[0] - other.bbox[0]) < _ALIGNED
                            and abs(line.bbox[1] - cell.bbox[1]) < _ALIGNED
                        ),
                        None,
                    )
                    # The second line of a long cell has nothing beside it.
                    if beside is None:
                        continue
                    groups["attribute"] = beside
                if normalise(cell.text) not in excluded:
                    members.append((display_name(cell.text), groups, None))
    return members


def _members(
    document: Document, entries: list[Entry], anchor: Anchor
) -> list[tuple[str, dict[str, str], Entry | None]]:
    """Label, pattern groups and defining section of every member of one anchor."""
    members: list[tuple[str, dict[str, str], Entry | None]] = []
    excluded = {normalise(title) for title in anchor.exclude}
    if anchor.columns:
        members += _rows(document, anchor)
    elif anchor.title:
        for entry in entries:
            found = re.match(anchor.title, entry.title)
            if found and _in_pages(entry, anchor) and normalise(entry.title) not in excluded:
                groups = found.groupdict()
                members.append((display_name(groups.get("label") or entry.title), groups, entry))
    elif anchor.heading:
        members += [
            (display_name(entry.title), {}, entry)
            for entry in _below(entries, anchor)
            if normalise(entry.title) not in excluded
        ]
    members += [(name, {}, _named(entries, anchor, name)) for name in anchor.names]
    return members


class MissingRule(Exception):
    """A pool was found that the profile gives no rule for."""


def _pool(rule: PoolRule) -> dict:
    record = {"scope": rule.scope, "role": rule.role, "valueWord": rule.value_word, "min": rule.min}
    if rule.mark:
        record["mark"] = rule.mark
    record |= {"maxFrom": "sheet"} if rule.max is None else {"max": rule.max}
    if rule.start:
        record["start"] = rule.start
    return record | {"reset": rule.reset}


def vocabulary(document: Document, entries: list[Entry], profile: Profile) -> list[Found]:
    """Every list except keywords, which come from the glossary."""
    found: list[Found] = []
    ids = {name: Ids() for name in _LISTS}
    seen: set[tuple[str, str]] = set()
    # A book may name a skill's attribute in full or by its short form.
    attributes: dict[str, str] = {}
    anchors = sorted((a for a in profile.vocabulary if a.list in _LISTS), key=lambda a: _LISTS.index(a.list))
    for anchor in anchors:
        for label, groups, entry in _members(document, entries, anchor):
            key = (anchor.list, slug(label))
            if key in seen:
                continue
            seen.add(key)
            record: dict = {"label": label}
            unfound = (
                "read from a table, not from a section of its own"
                if anchor.columns
                else "the book profile names it, but no section of the book has this name"
            )
            reasons = [None if entry else unfound]
            if anchor.list == "attributes":
                if short := groups.get("short"):
                    record["short"] = short
            elif anchor.list == "skills":
                attribute = attributes.get((groups.get("attribute") or "").casefold())
                if attribute is None:
                    continue
                record["attribute"] = attribute
            elif anchor.list == "pools":
                if label not in profile.pool_rules:
                    raise MissingRule
                record |= _pool(profile.pool_rules[label])
                reasons.append("its settings come from the book profile, not from the book")
                if "maxFrom" in record:
                    reasons.append("check where its maximum comes from")
            elif anchor.list == "testCategories":
                rule = profile.test_rules.get(label, TestRule())
                record["outcomes"] = list(rule.outcomes)
                if rule.picks_skill:
                    record["picksSkill"] = True
                if rule.attribute:
                    record["attribute"] = rule.attribute
            if entry:
                record["ruleEntry"] = entry.id
            record = {"id": ids[anchor.list].take(label), **record}
            if anchor.list == "attributes":
                attributes[record["label"].casefold()] = record["id"]
                if "short" in record:
                    attributes[record["short"].casefold()] = record["id"]
            confidence, reason = doubts(*reasons)
            if anchor.list == "testCategories":
                confidence, reason = Confidence.check, reason or "check its results and the attribute it uses"
            found.append(Found(anchor.list, record, entry.page if entry else None, confidence, reason))
    return found
