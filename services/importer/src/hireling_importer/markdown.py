"""An entry's text as Markdown: what the reader draws, while matching and summaries keep the plain words."""

import re
from collections.abc import Sequence

from .segment import Entry
from .tables import Table

_BULLET = "- "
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


def plain_markdown(text: str) -> str:
    """Lines of plain book text, one paragraph or list item each."""
    blocks: list[str] = []
    listed = ""
    for line in text.split("\n"):
        if not line.strip():
            continue
        if line.startswith(_BULLET):
            kind, block = "bullet", f"{_BULLET}{_line(line[len(_BULLET) :])}"
        elif step := _STEP.match(line):
            kind, block = "step", f"{step[0]}{_line(line[step.end() :])}"
        else:
            kind, block = "", _line(line)
        if kind and kind == listed:
            blocks[-1] += f"\n{block}"
        else:
            blocks.append(block)
        listed = kind
    return "\n\n".join(blocks)


def _row(cells: Sequence[str]) -> str:
    return "| " + " | ".join(_inline(cell).replace("|", "\\|") for cell in cells) + " |"


def _table(table: Table) -> list[str]:
    blocks = [f"**{_inline(table.title.strip())}**"] if table.title else []
    if table.columns:
        rows = [_row([row.get(column, "") for column in table.columns]) for row in table.rows]
        blocks.append("\n".join([_row(table.columns), _row(["---"] * len(table.columns)), *rows]))
    return [*blocks, *map(_line, table.notes)]


def entry_markdown(entry: Entry) -> str:
    blocks = [plain_markdown("\n".join(entry.paragraphs))]
    for table in entry.tables:
        blocks += _table(table)
    blocks += map(plain_markdown, entry.sidebars)
    return "\n\n".join(block for block in blocks if block)
