"""Premade character PDFs with a text layer: a cover page and a sheet page per character.

The profile says where each block lies; positions are PDF points from the top left corner.
"""

import re
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field, replace

from pydantic import BaseModel, ConfigDict

from ..found import display_name
from ..pdf import BBox, Document, Line, Span, image_png, open_pdf_bytes, page_images, read_lines
from ..segment import Words
from .base import ParsedSheet, SheetError, SheetProfile
from .names import same_name

magic = b"%PDF-"

_PAGES_PER_CHARACTER = 2
_MAX_PAGES = 40
_NUMBER = re.compile(r"^(\d+)\*?$")
# A gap of more than this many line heights starts a paragraph.
_PARAGRAPH_GAP = 1.4
_BULLET_REACH = 4
_SAME_ROW = 2
_STACK_GAP = 1.4
_ROW_SLACK = 6
_COLUMN_SLACK = 12


class Part(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Label(Part):
    id: str
    label: str
    many: bool = False
    """The value is a comma separated list."""


class Fields(Part):
    box: BBox
    labels: list[Label]


class Intro(Part):
    box: BBox
    heading_size: float


class Portrait(Part):
    box: BBox
    """A picture lying wholly inside this box; the largest one wins."""
    max_side: int = 512
    max_bytes: int = 400_000


class Cover(Part):
    name: BBox
    fields: Fields
    intro: Intro
    portrait: Portrait


class Skills(Part):
    box: BBox
    color: int = 0
    """Skill names are told apart from other words in the block by their colour."""
    optional: list[str] = []
    """Skills only some characters have, so a sheet without one says nothing about it."""


class Pool(Part):
    box: BBox
    label: str | None = None
    label_box: BBox | None = None
    """With `label`, the number counts only when the label is printed there."""
    optional: bool = False


class Choose(Part):
    heading: str
    min: int = 1
    max: int | None = None
    """A block of options of which the player keeps at least this many. One option is one paragraph."""


class Sheet(Part):
    attributes: BBox
    skills: Skills
    pools: dict[str, Pool]
    values: dict[str, Pool] = {}
    """Derived values the sheet prints, by their id in the definition."""
    ability_names: BBox
    """The list of ability names."""
    items: list[BBox]
    columns: list[BBox]
    """Text columns. Below a heading in them lie abilities or an owner-only block."""
    heading_size: float
    abilities_heading: str
    entry_size: float
    bullet_fonts: list[str] = []
    name_prefixes: list[str] = []
    """Words printed before the name of an ability or item that the book does not print."""
    choose: list[Choose] = []
    gm_hidden: list[str] = []
    """Headings of owner-only blocks the GM may not read. The GM may read every other one."""


class Profile(SheetProfile):
    cover: Cover
    sheet: Sheet


def _inside(line: Line, box: BBox) -> bool:
    x = (line.bbox[0] + line.bbox[2]) / 2
    y = (line.bbox[1] + line.bbox[3]) / 2
    return box[0] <= x <= box[2] and box[1] <= y <= box[3]


def _within(lines: Iterable[Line], box: BBox) -> list[Line]:
    return sorted((line for line in lines if _inside(line, box)), key=lambda ln: (ln.bbox[1], ln.bbox[0]))


def _size(line: Line) -> float:
    return line.spans[0].size


def _bold(font: str) -> bool:
    return "bold" in font.casefold()


def _rows(lines: Sequence[Line]) -> list[Line]:
    """Joins the pieces of one printed row of a text column, such as a justified line."""
    rows: list[list[Line]] = []
    for line in sorted(lines, key=lambda ln: ln.bbox[1]):
        if rows and line.bbox[1] - rows[-1][0].bbox[1] <= _SAME_ROW:
            rows[-1].append(line)
        else:
            rows.append([line])
    joined = []
    for row in rows:
        row.sort(key=lambda ln: ln.bbox[0])
        spans = [span for piece in row[:-1] for span in (*piece.spans[:-1], _spaced(piece.spans[-1]))]
        boxes = [piece.bbox for piece in row]
        bbox = (
            *map(min, zip(*(b[:2] for b in boxes), strict=True)),
            *map(max, zip(*(b[2:] for b in boxes), strict=True)),
        )
        joined.append(Line((*spans, *row[-1].spans), bbox))
    return joined


def _spaced(span: Span) -> Span:
    return replace(span, text=f"{span.text.rstrip()} ")


def _paragraphs(lines: Sequence[Line], words: Words, bullets: Sequence[float] = ()) -> list[str]:
    """A bullet, a wider gap or a line that opens in bold starts a paragraph."""
    paragraphs: list[str] = []
    previous: Line | None = None
    for line in lines:
        bullet = any(abs(line.bbox[1] - top) <= _BULLET_REACH for top in bullets)
        gap = previous is not None and line.bbox[1] - previous.bbox[1] > _PARAGRAPH_GAP * (
            previous.bbox[3] - previous.bbox[1]
        )
        if previous is None or bullet or gap or _bold(line.spans[0].font):
            paragraphs.append(f"• {line.text}" if bullet else line.text)
        else:
            paragraphs[-1] = words.join(paragraphs[-1], line.text)
        previous = line
    return paragraphs


def _name(lines: Sequence[Line], cover: Cover) -> str:
    found = _within(lines, cover.name)
    if not found:
        return ""
    largest = max(map(_size, found))
    return display_name(" ".join(line.text for line in found if _size(line) == largest))


def _fields(lines: Sequence[Line], cover: Cover) -> dict[str, str | list[str]]:
    values: dict[str, str] = {}
    current: Label | None = None
    color = None
    for line in _within(lines, cover.fields.box):
        if _size(line) >= cover.intro.heading_size:
            break
        label = next((one for one in cover.fields.labels if line.text.startswith(one.label)), None)
        if label:
            current = label
            values[label.id] = line.text[len(label.label) :].strip()
        elif current:
            # In a list, a change of colour starts the next entry; otherwise a long one wraps.
            comma = current.many and line.spans[0].color != color and not values[current.id].endswith(",")
            values[current.id] += f"{',' if comma else ''} {line.text}"
        color = line.spans[0].color
    lists = {one.id for one in cover.fields.labels if one.many}
    fields: dict[str, str | list[str]] = {
        key: [part.strip() for part in value.split(",") if part.strip()] if key in lists else value
        for key, value in values.items()
    }
    return {key: value for key, value in fields.items() if value}


def _intro(lines: Sequence[Line], cover: Cover, words: Words) -> str | None:
    found = _within(lines, cover.intro.box)
    start = next((i for i, line in enumerate(found) if _size(line) >= cover.intro.heading_size), None)
    if start is None:
        return None
    heading = [line.text for line in found[start:] if _size(line) >= cover.intro.heading_size]
    body = _rows([line for line in found[start:] if _size(line) < cover.intro.heading_size])
    return "\n\n".join([display_name(" ".join(heading)), *_paragraphs(body, words)])


def _portrait(document: Document, number: int, rule: Portrait) -> bytes | None:
    left, top, right, bottom = rule.box
    inside = [
        ((x1 - x0) * (y1 - y0), xref)
        for xref, (x0, y0, x1, y1) in page_images(document, number)
        if x0 >= left and y0 >= top and x1 <= right and y1 <= bottom
    ]
    if not inside:
        return None
    return image_png(document, max(inside)[1], rule.max_side, rule.max_bytes)


def _numbers(lines: Iterable[Line]) -> list[tuple[Line, int]]:
    return [(line, int(found[1])) for line in lines if (found := _NUMBER.match(line.text))]


def _centre(line: Line) -> float:
    return (line.bbox[0] + line.bbox[2]) / 2


def _attributes(lines: Sequence[Line], box: BBox) -> dict[str, int]:
    """Headers with a number below each."""
    found = _within(lines, box)
    numbers = _numbers(found)
    values = {}
    for header in (line for line in found if not _NUMBER.match(line.text)):
        below = [
            (abs(_centre(line) - _centre(header)), line.bbox[1], value)
            for line, value in numbers
            if line.bbox[1] > header.bbox[1] and abs(_centre(line) - _centre(header)) <= _COLUMN_SLACK
        ]
        if below:
            values[header.text] = min(below)[2]
    return values


def _skills(lines: Sequence[Line], rule: Skills) -> dict[str, int]:
    """Names with a number to their right. A long name takes two lines."""
    found = _within(lines, rule.box)
    names: list[list[Line]] = []
    for line in found:
        if _NUMBER.match(line.text) or line.spans[0].color != rule.color:
            continue
        above = next(
            (
                stack
                for stack in names
                if abs(stack[-1].bbox[0] - line.bbox[0]) <= 2
                and 0 < line.bbox[1] - stack[-1].bbox[1] < _STACK_GAP * _size(line)
            ),
            None,
        )
        if above:
            above.append(line)
        else:
            names.append([line])
    numbers = _numbers(found)
    values = {}
    for stack in names:
        top, bottom = stack[0].bbox[1] - _ROW_SLACK, stack[-1].bbox[3] + _ROW_SLACK
        right = max(line.bbox[2] for line in stack)
        beside = [
            (line.bbox[0], value)
            for line, value in numbers
            if line.bbox[0] >= right - 1 and top <= (line.bbox[1] + line.bbox[3]) / 2 <= bottom
        ]
        if beside:
            values[" ".join(line.text for line in stack)] = min(beside)[1]
    return values


def _pools(lines: Sequence[Line], rules: dict[str, Pool]) -> dict[str, int]:
    values = {}
    for key, rule in rules.items():
        if rule.label and not any(
            line.text.casefold() == rule.label.casefold()
            for line in _within(lines, rule.label_box or rule.box)
        ):
            continue
        if numbers := _numbers(_within(lines, rule.box)):
            values[key] = numbers[0][1]
    return values


def _items(lines: Sequence[Line], boxes: Sequence[BBox]) -> list[str]:
    items: list[str] = []
    for box in boxes:
        unfinished = False
        for line in _within(lines, box):
            if unfinished:
                items[-1] = f"{items[-1]} {line.text}"
            else:
                items.append(line.text)
            unfinished = items[-1].count("(") > items[-1].count(")") or items[-1].endswith(",")
    return items


@dataclass
class _Section:
    heading: str
    top: float
    lines: list[Line] = field(default_factory=list)
    bullets: list[float] = field(default_factory=list)


def _sections(lines: Sequence[Line], rule: Sheet) -> list[_Section]:
    """Every block of the text columns under its heading."""
    sections: list[_Section] = []
    for column in rule.columns:
        current: _Section | None = None
        found = _within(lines, column)
        marks = [ln for ln in found if any(font in ln.spans[0].font for font in rule.bullet_fonts)]
        text = _rows([line for line in found if line not in marks])
        for line in sorted([*marks, *text], key=lambda ln: (ln.bbox[1], ln.bbox[0])):
            bullet = line in marks
            heading = not bullet and _size(line) >= rule.heading_size
            if heading and current and not current.lines and line.bbox[1] - current.top < 2 * _size(line):
                current.heading = f"{current.heading} {line.text}"
                current.top = line.bbox[1]
                continue
            if heading or current is None:
                current = _Section(line.text if heading else "", line.bbox[1])
                sections.append(current)
            if bullet:
                current.bullets.append(line.bbox[1])
            elif not heading:
                current.lines.append(line)
    return sections


def _entries(lines: Sequence[Line], rule: Sheet, words: Words) -> tuple[list[tuple[str, str]], list[Line]]:
    """Abilities of a block, each a bold line with its text, and what stands before the first."""
    entries: list[tuple[str, list[Line]]] = []
    before: list[Line] = []
    for line in lines:
        if _size(line) >= rule.entry_size and all(_bold(s.font) for s in line.spans if s.text.strip()):
            entries.append((line.text.rstrip(" :"), []))
        elif entries:
            entries[-1][1].append(line)
        else:
            before.append(line)
    return [(name, "\n".join(_paragraphs(body, words))) for name, body in entries], before


def _listed(lines: Sequence[Line], box: BBox) -> list[str]:
    """Names of a comma separated list, without the marks of a sub-list."""
    names = (name for line in _within(lines, box) for name in line.text.split(","))
    return [stripped for name in names if (stripped := name.strip().lstrip("-•").strip())]


def _sheet(lines: Sequence[Line], rule: Sheet, words: Words, parsed: ParsedSheet) -> bool:
    """Fills `parsed` from the sheet page and says whether it has the ability block."""
    parsed.attributes = _attributes(lines, rule.attributes)
    parsed.skills = _skills(lines, rule.skills)
    parsed.optional_skills = frozenset(rule.skills.optional)
    parsed.pools = _pools(lines, rule.pools)
    parsed.optional_pools = frozenset(key for key, pool in rule.pools.items() if pool.optional)
    parsed.derived = _pools(lines, rule.values)
    parsed.items = _items(lines, rule.items)
    has_abilities = False
    for section in _sections(lines, rule):
        heading, body = section.heading, section.lines
        if heading.casefold() == rule.abilities_heading.casefold():
            has_abilities = True
            entries, body = _entries(body, rule, words)
            parsed.abilities += entries
            heading = ""
        # Anything that is not an ability may be a secret, so it is owner only.
        if body:
            text = "\n".join(_paragraphs(body, words, section.bullets))
            shown = display_name(heading) or "Notes"
            parsed.background.append((shown, text))
            if shown.casefold() in {name.casefold() for name in rule.gm_hidden}:
                parsed.gm_hidden.add(shown)
            for pick in rule.choose:
                if pick.heading.casefold() == shown.casefold():
                    parsed.choices[shown] = (pick.min, pick.max)
    parsed.name_prefixes = tuple(rule.name_prefixes)
    for name in _listed(lines, rule.ability_names):
        if not any(same_name(name, known) for known, _ in parsed.abilities):
            parsed.abilities.append((name, ""))
    return has_abilities


def read(data: bytes, profile: Profile) -> list[ParsedSheet]:
    with open_pdf_bytes(data) as document:
        count = document.page_count
        if count < _PAGES_PER_CHARACTER or count % _PAGES_PER_CHARACTER or count > _MAX_PAGES:
            raise SheetError("the page count does not fit this format")
        pages = [read_lines(document, number) for number in range(1, count + 1)]
        words = Words()
        for lines in pages:
            for line in lines:
                words.learn(line.text)
        sheets = []
        for first in range(0, count, _PAGES_PER_CHARACTER):
            cover, sheet = pages[first], pages[first + 1]
            parsed = ParsedSheet(pages=[first + 1, first + 2], name=_name(cover, profile.cover))
            parsed.fields = _fields(cover, profile.cover)
            parsed.intro = _intro(cover, profile.cover, words)
            parsed.portrait = _portrait(document, first + 1, profile.cover.portrait)
            has_abilities = _sheet(sheet, profile.sheet, words, parsed)
            if not (parsed.name and parsed.attributes and has_abilities):
                raise SheetError(f"pages {first + 1} and {first + 2} are not a cover and a sheet")
            sheets.append(parsed)
    return sheets
