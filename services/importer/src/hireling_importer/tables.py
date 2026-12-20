"""Weapon, armour, gear and other grids, as rows keyed by column name."""

import re
from collections.abc import Sequence
from dataclasses import dataclass

from .pdf import BBox, Document, raw_tables, read_lines
from .profile import Profile, TableKind

SCORES = "scores"
"""Kind of a grid of ability scores, each with its modifiers: one ability per line."""
_SCORE = re.compile(r"^([^\W\d_]{2,5})\s+(\d+)$")
_MODIFIER = re.compile(r"^[+\-\u2212]?\d+$")
_HEADER_REACH = 14
_HEADER_SLACK = 4


@dataclass(frozen=True)
class Table:
    page: int
    bbox: BBox
    title: str | None
    columns: tuple[str, ...]
    rows: tuple[dict[str, str], ...]
    notes: tuple[str, ...] = ()
    kind: str | None = None


def _clean(cell: str | None) -> str:
    return " ".join((cell or "").split())


def _is_banner(row: list[str | None]) -> bool:
    """One cell across the whole grid: the title of a table, or a note inside it."""
    return bool(_clean(row[0])) and all(cell is None for cell in row[1:])


def _column_names(header: list[str | None], below: list[list[str | None]]) -> list[str]:
    names, parent = [], ""
    for index, cell in enumerate(header):
        parts = [_clean(row[index]) for row in below if _clean(row[index])]
        # A header cell spanning several columns is followed by empty cells with sub-headers.
        parent = _clean(cell) if cell is not None else (parent if parts else "")
        names.append(" ".join([parent, *parts]).strip())
    return names


def _build(
    page: int, bbox: BBox, title: str | None, grid: list[list[str | None]], kinds: list[TableKind]
) -> Table:
    if len(grid) < 2:
        cells = tuple(value for row in grid for cell in row if (value := _clean(cell)))
        return Table(page, bbox, title, (), (), cells)
    depth = 1
    # Cells merged down from the header leave the first cell of a sub-header row empty.
    while depth < len(grid) and grid[depth][0] is None:
        depth += 1
    names = _column_names(grid[0], grid[1:depth])
    # Cells left of the first heading would otherwise have no column to go to.
    names[0] = names[0] or "#"
    headed = [name for name in names if name]
    if len(set(headed)) < len(headed):
        if any(char.isdigit() for name in headed for char in name):
            # Values where the header should be: the first row is data, and keying by name would drop cells.
            lines = (" | ".join(value for cell in cells if (value := _clean(cell))) for cells in grid)
            return Table(page, bbox, title, (), (), tuple(line for line in lines if line))
        # A real header with a name used twice, as in a table set two up: the second one is numbered.
        seen: dict[str, int] = {}
        for at, name in enumerate(names):
            seen[name] = seen.get(name, 0) + 1
            if name and seen[name] > 1:
                names[at] = f"{name} {seen[name]}"
    rows, notes = [], []
    for cells in grid[depth:]:
        values = [_clean(cell) for cell in cells]
        if not any(values):
            continue
        if _is_banner(cells):
            notes.append(values[0])
            continue
        row: dict[str, str] = {}
        current = names[0]
        for name, value in zip(names, values, strict=True):
            if name:
                current = name
                row[name] = value
            elif current and value:
                row[current] = f"{row[current]} {value}".strip()
        rows.append(row)
    columns = tuple(name for name in names if name)
    present = {column.casefold() for column in columns}
    kind = next((k.kind for k in kinds if {c.casefold() for c in k.columns} <= present), None)
    return Table(page, bbox, title, columns, tuple(rows), tuple(notes), kind)


def _split(grid: list[list[str | None]]) -> list[tuple[str | None, list[list[str | None]]]]:
    """Stacked tables drawn as one grid, each under its own title banner."""
    parts: list[tuple[str | None, list[list[str | None]]]] = [(None, [])]
    for index, row in enumerate(grid):
        following = grid[index + 1] if index + 1 < len(grid) else None
        # A banner followed by a header row starts a table; otherwise it is a note inside one.
        if _is_banner(row) and following and sum(bool(_clean(c)) for c in following) >= 2:
            parts.append((_clean(row[0]), []))
        else:
            parts[-1][1].append(row)
    return [(title, body) for title, body in parts if body]


def _is_card(grid: list[list[str | None]], labels: tuple[str, ...]) -> bool:
    """A shaded entry template looks like a grid, but its text belongs to the running flow."""
    return any(_clean(cell).startswith(labels) for row in grid for cell in row) if labels else False


def _scores(page: int, bbox: BBox, grid: list[list[str | None]], above: list[str]) -> Table | None:
    """Rows of `Name score modifier ...` side by side, split by empty cells; `above` names the modifiers."""
    abilities: list[tuple[str, str, list[str]]] = []
    for row in grid:
        group: list[str] = []
        for cell in [*(_clean(c) for c in row), ""]:
            if cell:
                group.append(cell)
                continue
            if group:
                head = _SCORE.match(group[0])
                if not head or not all(_MODIFIER.match(c) for c in group[1:]):
                    return None
                abilities.append((head[1], head[2], group[1:]))
            group = []
    size = len(abilities[0][2]) if abilities else 0
    # Without a modifier beside the number it is as likely a table of speeds as one of scores.
    if len(abilities) < 2 or not size or any(len(mods) != size for _, _, mods in abilities):
        return None
    labels = above[:size] if size and above == above[:size] * (len(above) // size) else []
    labels = labels if len(labels) == size else [f"#{n + 1}" for n in range(size)]
    columns = ("Ability", "Score", *labels)
    rows = tuple(dict(zip(columns, (name, score, *mods), strict=True)) for name, score, mods in abilities)
    return Table(page, bbox, None, columns, rows, kind=SCORES)


def _score_header(document: Document, number: int, bbox: BBox) -> tuple[BBox, list[str]]:
    """The capitalised labels printed just above a grid of scores, and the box that holds both."""
    labels: list[str] = []
    top = bbox[1]
    for line in read_lines(document, number):
        x0, y0, x1, y1 = line.bbox
        above = bbox[1] - _HEADER_REACH <= y0 and y1 <= bbox[1] + _HEADER_SLACK
        if above and x0 >= bbox[0] and x1 <= bbox[2] and line.text.isupper():
            labels = labels or line.text.split()
            top = min(top, y0)
    return (bbox[0], top, bbox[2], bbox[3]), labels


def table_text(table: Table) -> str:
    if table.kind == SCORES:
        return "\n".join(
            " ".join([row["Ability"], row["Score"], *(f"{c} {row[c]}" for c in table.columns[2:])])
            for row in table.rows
        )
    rows = [" | ".join(row.get(column, "") for column in table.columns) for row in table.rows]
    head = [table.title, " | ".join(table.columns)]
    return "\n".join(line for line in [*head, *rows, *table.notes] if line)


def extract_tables(document: Document, number: int, profile: Profile) -> list[Table]:
    labels = tuple(label for f in profile.formats for label in f.labels if label.endswith(":"))
    return find_grids(document, number, labels, profile.tables)


def find_grids(
    document: Document, number: int, labels: tuple[str, ...] = (), kinds: Sequence[TableKind] = ()
) -> list[Table]:
    found: list[Table] = []
    for bbox, grid in raw_tables(document, number):
        if _is_card(grid, labels):
            continue
        grown, header = _score_header(document, number, bbox)
        if scores := _scores(number, grown, grid, header):
            found.append(scores)
            continue
        found += [_build(number, bbox, title, body, list(kinds)) for title, body in _split(grid)]
    return found
