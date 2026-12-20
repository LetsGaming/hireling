"""Entry templates of a book: abilities, cards of ready-made characters and statblocks."""

import re
from collections.abc import Iterable, Iterator, Sequence
from dataclasses import dataclass

from .contract import Confidence
from .found import Found, Ids, display_name, doubts, slug
from .layout import matches
from .pdf import Document, Line, read_lines
from .profile import Ability, Profile, Statblock
from .segment import Entry

_HEADER_GAP = 2
_COLUMN_SLACK = 8
_BANNER_REACH = 30
_MIN_ATTRIBUTE_HEADERS = 3
_PLACEHOLDER = re.compile(r"^\[.*\]$")
_NAMED_VALUE = re.compile(r"([^\W\d_][^\d,]*?)\s+(\d+)")


@dataclass
class Terms:
    """What a template may refer to."""

    attributes: list[dict]
    keywords: dict[str, str]
    """Slug of the name to id."""


def _matching(entries: Iterable[Entry], rule: Ability) -> Iterator[Entry]:
    skipped = {title.casefold() for title in rule.skip_titles}
    for entry in entries:
        if entry.audience != "player" or entry.title.casefold() in skipped:
            continue

        def starts(label: str, paragraphs: list[str] = entry.paragraphs) -> bool:
            return any(paragraph.startswith(label) for paragraph in paragraphs)

        if all(map(starts, rule.requires)) and not any(map(starts, rule.unless)):
            yield entry


def abilities(entries: Iterable[Entry], profile: Profile) -> list[Found]:
    entries = list(entries)
    rules = [rule for rule in (profile.templates.ability, profile.templates.power) if rule]
    found, ids = [], Ids()
    taken: set[str] = set()
    for rule in rules:
        for entry in _matching(entries, rule):
            if entry.id in taken:
                continue
            taken.add(entry.id)
            label = display_name(entry.title)
            record = {"id": ids.take(label), "label": label, "text": entry.text, "triggers": []}
            found.append(Found("abilities", record, entry.page))
    return found


def described_items(entries: Iterable[Entry], profile: Profile, keywords: dict[str, str]) -> list[Found]:
    """Gear that the book describes in an entry of its own, with its labelled fields as stats."""
    rule = profile.templates.item
    if rule is None:
        return []
    labels = tuple(label for f in profile.formats for label in f.labels if label.endswith(":"))
    found = []
    for entry in _matching(entries, rule):
        fields = _fields(entry.paragraphs, labels)
        label = display_name(entry.title)
        traits = [
            keywords[slug(part)] for part in fields.pop("Keywords", "").split(",") if slug(part) in keywords
        ]
        record = {
            "id": slug(label),
            "label": label,
            "kind": "gear",
            "traits": list(dict.fromkeys(traits)),
            "stats": fields,
        }
        found.append(Found("items", record, entry.page))
    return found


def _fields(paragraphs: Sequence[str], labels: Sequence[str]) -> dict[str, str]:
    fields: dict[str, str] = {}
    for paragraph in paragraphs:
        label = next((label for label in labels if paragraph.startswith(label)), None)
        if label:
            fields.setdefault(label.rstrip(":"), paragraph[len(label) :].strip())
    return fields


def _card_fields(groups: Iterable[Sequence[str]], labels: Sequence[str]) -> dict[str, list[str]]:
    """Text after each label, up to the next label or the end of its box."""
    fields: dict[str, list[str]] = {}
    for group in groups:
        current: list[str] | None = None
        for text in group:
            label = next((label for label in labels if text.startswith(label)), None)
            if label:
                current = None
                if label not in fields:
                    current = fields[label] = [text[len(label) :].strip()]
            elif current is not None:
                current.append(text)
    return fields


def _keywords(text: str, known: dict[str, str]) -> tuple[list[str], int]:
    """Ids of the listed keywords, and how many names are not in the vocabulary."""
    ids: list[str] = []
    unknown = 0
    for name in (part.strip(" .") for part in text.split(",")):
        if not name or _PLACEHOLDER.match(name):
            continue
        value = known.get(slug(name))
        if value is None:
            unknown += 1
        elif value not in ids:
            ids.append(value)
    return ids, unknown


def presets(entries: Iterable[Entry], profile: Profile, terms: Terms) -> list[Found]:
    """Each preset card gives an entity with its attributes and keywords, and its special ability."""
    rule = profile.templates.preset
    if rule is None:
        return []
    labels = next(f.labels for f in profile.formats if f.kind == rule.format)
    attribute_ids = {a["label"].casefold(): a["id"] for a in terms.attributes}
    found: list[Found] = []
    entity_ids, ability_ids = Ids(), Ids()
    skipped = {title.casefold() for title in rule.skip_titles}
    for entry in entries:
        if entry.audience != "player" or entry.title.casefold() in skipped:
            continue
        groups = [[line.text for line in box] for box in entry.boxes] + [entry.paragraphs]
        fields = _card_fields(groups, labels)
        if rule.ability not in fields:
            continue
        values = {
            attribute_ids[name.strip().casefold()]: int(value)
            for name, value in _NAMED_VALUE.findall(" ".join(fields.get(rule.attributes, [])))
            if name.strip().casefold() in attribute_ids
        }
        keywords, unknown = _keywords(" ".join(fields.get(rule.keywords, [])), terms.keywords)
        label = display_name(entry.title)
        record = {
            "id": entity_ids.take(label),
            "label": label,
            "type": rule.entity_type.id,
            "audience": "player",
            "attributes": values,
            "keywords": keywords,
            "preset": True,
        }
        confidence, reason = doubts(
            None if values or rule.attributes not in fields else "no attribute value was read",
            f"{unknown} of its keywords are not in the book's keyword list" if unknown else None,
        )
        found.append(Found("entities", record, entry.page, confidence, reason))
        name, *text = fields[rule.ability]
        if name:
            ability = {"id": ability_ids.take(name), "label": name, "text": " ".join(text), "triggers": []}
            # The record itself: its id may still change when templates share a name.
            record["abilities"] = [ability]
            confidence, reason = doubts(None if text else "the name could not be told apart from the text")
            found.append(Found("abilities", ability, entry.page, confidence, reason))
    return found


def _centre(line: Line) -> float:
    return (line.bbox[0] + line.bbox[2]) / 2


def _below(header: Line, card: Sequence[Line]) -> str | None:
    """The value in the column under a header."""
    height = header.bbox[3] - header.bbox[1]
    x = _centre(header)
    under = [
        line
        for line in card
        if -height / 2 <= line.bbox[1] - header.bbox[3] < _HEADER_GAP * height
        and line.bbox[0] - _COLUMN_SLACK <= x <= line.bbox[2] + _COLUMN_SLACK
    ]
    if not under:
        return None
    return min(under, key=lambda line: (round(line.bbox[1]), abs(_centre(line) - x))).text


def _banner(document: Document, rule: Statblock, card: Sequence[Line]) -> str | None:
    if rule.name_banner is None:
        return None
    left = min(line.bbox[0] for line in card)
    right = max(line.bbox[2] for line in card)
    top = min(line.bbox[1] for line in card)
    above = [
        line
        for line in read_lines(document, card[0].spans[0].page)
        if matches(line, rule.name_banner)
        and top - _BANNER_REACH <= line.bbox[1] <= top
        and line.bbox[0] < right
        and line.bbox[2] > left
    ]
    return max(above, key=lambda line: line.bbox[1]).text if above else None


def _number(text: str | None) -> int | None:
    return int(text) if text and text.isdecimal() else None


def statblocks(document: Document, entries: Iterable[Entry], profile: Profile, terms: Terms) -> list[Found]:
    """One entity per card. The rest of the card stays in the text of its rule entry."""
    rule = profile.templates.statblock
    if rule is None:
        return []
    shorts = {a["short"].casefold(): a["id"] for a in terms.attributes if "short" in a}
    found: list[Found] = []
    ids = Ids()
    for entry in entries:
        for card in entry.boxes:
            headers = {line.text.casefold(): line for line in card}
            columns = [short for short in shorts if short in headers]
            pools = {pool: headers[h.casefold()] for h, pool in rule.pools.items() if h.casefold() in headers}
            if len(columns) < _MIN_ATTRIBUTE_HEADERS or not pools:
                continue
            attributes = {
                shorts[short]: value
                for short in columns
                if (value := _number(_below(headers[short], card))) is not None
            }
            maxima = {
                pool: {"max": value}
                for pool, header in pools.items()
                if (value := _number(_below(header, card))) is not None
            }
            top = min(headers[short].bbox[1] for short in columns)
            label_line = next((line for line in card if line.text.startswith(rule.keywords)), None)
            text = ""
            if label_line:
                rows = sorted(
                    (line for line in card if label_line.bbox[1] - 1 <= line.bbox[1] < top - 1),
                    key=lambda line: (round(line.bbox[1]), line.bbox[0]),
                )
                text = " ".join(line.text for line in rows).partition(rule.keywords)[2]
            keywords, unknown = _keywords(text, terms.keywords)
            banner = _banner(document, rule, card)
            label = display_name(banner or entry.title)
            record = {
                "id": ids.take(label),
                "label": label,
                "type": rule.entity_type.id,
                "audience": entry.audience,
                "attributes": attributes,
                "pools": maxima,
                "keywords": keywords,
            }
            confidence, reason = doubts(
                None
                if banner or not rule.name_banner
                else "no name is printed above the card; the heading is used",
                None if len(attributes) == len(shorts) else "not every attribute has a number",
                None if len(maxima) == len(rule.pools) else "not every pool has a number",
                f"{unknown} of its keywords are not in the keyword list for players" if unknown else None,
            )
            if not attributes:
                confidence = Confidence.low
            found.append(Found("entities", record, card[0].spans[0].page, confidence, reason))
    return found
