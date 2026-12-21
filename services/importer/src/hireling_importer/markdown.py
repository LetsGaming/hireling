"""An entry's text as Markdown: what the reader draws, while matching and summaries keep the plain words."""

import re
from collections.abc import Sequence

from .segment import Entry
from .tables import Table

_BULLET = "- "
# A line that goes on with a sentence; a die such as "d66" and a lettered item "a)" start their own.
_GOES_ON = re.compile(r"(?!d\d|[^\W\d_][.)]\s)[^\W\d_]")
_STEP = re.compile(r"\d{1,2}\.\t")
# What Markdown reads as emphasis, code or an entity anywhere in a line.
_INLINE = re.compile(r"\\|\*|`|~~|(?<![^\W_])_|_(?![^\W_])|&(?=#?\w+;)")
# What opens a block only at the start of a line.
_OPENER = re.compile(r"(?=#{1,6}(?:\s|$)|>|[-+]\s|-{3}|={3}|~{3})")
_NUMBER = re.compile(r"^(\d+)([.)])(?=[ ]|$)")
# Up to four words and a colon, as in "Effect:" or "Range (long):".
_LABEL = re.compile(r"^([^\W\d_][^\s:.!?|]*(?: [^\s:.!?|]+){0,3}:)(?=\s|$)")


def _inline(text: str) -> str:
    return _INLINE.sub(lambda found: "".join(f"\\{char}" for char in found[0]), text)


def _line(text: str) -> str:
    text = text.strip()
    if (label := _LABEL.match(text)) and label[1][0].isupper():
        return f"**{_inline(label[1])}**{_inline(text[label.end() :])}"
    text = _inline(text)
    if _OPENER.match(text):
        return f"\\{text}"
    return _NUMBER.sub(r"\1\\\2", text)


# As far back as a cut sentence is looked for: a card or a list between two columns is a few lines long.
_REACH = 12
# A line of prose is at least this long; a shorter one is a label or a cell.
_MIN_PROSE = 40
_FINISHED = ".!?:;)]\u201d\u2019\"'"


def _cut(line: str) -> bool:
    """Whether a line is prose that stops in the middle of a sentence."""
    return len(line) >= _MIN_PROSE and (line[-1].islower() or line[-1] in ",-")


def _cut_from(lines: list[str], apart: set[str] | frozenset[str]) -> int | None:
    """The line a continuation belongs to: the one before it, or past finished lines the one that was cut."""
    last = len(lines) - 1
    if lines[last] not in apart and lines[last][-1] not in _FINISHED:
        return last
    for at in range(last - 1, max(last - _REACH, -1), -1):
        if lines[at] not in apart and _cut(lines[at]):
            return at
    return None if lines[last] in apart else last


def _sentences(text: str, apart: set[str] | frozenset[str]) -> list[str]:
    """The lines of a text, with each that starts in lowercase joined to the one it was cut from.

    Two columns can have a card or a list printed between them: the sentence then goes on past it.
    """
    lines: list[str] = []
    for line in text.split("\n"):
        if not line.strip():
            continue
        goes_on = lines and line[0].islower() and _GOES_ON.match(line) and line not in apart
        if goes_on and (at := _cut_from(lines, apart)) is not None:
            gap = "" if lines[at][-1] == "-" and lines[at][-2:-1].isalpha() else " "
            lines[at] = f"{lines[at]}{gap}{line}"
        else:
            lines.append(line)
    return lines


def plain_markdown(
    text: str,
    quotes: set[str] | frozenset[str] = frozenset(),
    headings: set[str] | frozenset[str] = frozenset(),
    rows: set[str] | frozenset[str] = frozenset(),
) -> str:
    """Lines of plain book text, one paragraph or list item each."""
    blocks: list[str] = []
    listed = ""
    for line in _sentences(text, quotes | headings | rows):
        if line in rows:
            cells = line.split(" | ")
            if listed == "row":
                blocks[-1] += f"\n{_row(cells)}"
            else:
                blocks.append(f"{_row(cells)}\n{_row(['---'] * len(cells))}")
            listed = "row"
            continue
        if line in headings:
            kind, block = "", f"### {_inline(line.strip())}"
        elif line in quotes:
            kind, block = "quote", f"> {_line(line)}"
        elif line.startswith(_BULLET):
            kind, block = "bullet", f"{_BULLET}{_line(line[len(_BULLET) :])}"
        elif step := _STEP.match(line):
            kind, block = "step", f"{step[0]}{_line(line[step.end() :])}"
        else:
            kind, block = "", _line(line)
        # A quote takes only its author with it, so that two quotes in a row stay two.
        if kind and kind == listed and (kind != "quote" or line.startswith(("\u2014", "\u2013"))):
            blocks[-1] += f"\n{block}"
        else:
            blocks.append(block)
        listed = kind
    return "\n\n".join(blocks)


def _row(cells: Sequence[str]) -> str:
    return "| " + " | ".join(_inline(cell).replace("|", "\\|") for cell in cells) + " |"


def _table(table: Table) -> list[str]:
    blocks = [f"**{_inline(table.title.strip())}**"] if table.title else []
    columns = [c for c in table.columns if not table.rows or any(row.get(c) for row in table.rows)]
    if columns:
        rows = [_row([row.get(column, "") for column in columns]) for row in table.rows]
        blocks.append("\n".join([_row(columns), _row(["---"] * len(columns)), *rows]))
    return [*blocks, *map(_line, table.notes)]


def entry_markdown(entry: Entry) -> str:
    marks = entry.quotes, entry.headings, entry.rows
    blocks = [plain_markdown("\n".join(entry.paragraphs), *marks)]
    for table in entry.tables:
        blocks += _table(table)
    blocks += (plain_markdown(sidebar, *marks) for sidebar in entry.sidebars)
    return "\n\n".join(block for block in blocks if block)
