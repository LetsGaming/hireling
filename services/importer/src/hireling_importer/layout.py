"""Reading order of a page: columns, full-width elements, boxed sidebars and tables."""

import re
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass
from itertools import pairwise

from .pdf import BBox, Line, PageContent
from .profile import Layout, Style

_SIZE_TOLERANCE = 0.4
_EDGE = 3
_MIN_LINES_PER_COLUMN = 3
# A narrower strip that text also runs across is a gap between the cells of a table, not a column.
_MIN_COLUMN_WIDTH = 72
# A box has its text all over it; a figure that happens to hold a few lines does not.
_SPARSE = 0.15
# How much a frame and a picture have to share of the area of both to be the outline of each other.
_SAME = 0.8


# What an author's name starts with under a quote: an em or an en dash.
_BEFORE_AUTHOR = ("\u2014", "\u2013")
# The share of its height a line may stand off the next one of the same quote.
_QUOTE_GAP = 0.6


@dataclass(frozen=True)
class Quote:
    """Lines in italics with the line that says whose they are."""

    bbox: BBox
    """Of the italic lines, which is where the quote stands."""
    lines: tuple[Line, ...]
    authors: tuple[Line, ...]


# A row of a small grid: at least this many cells, each no longer than this.
_MIN_CELLS = 3
_LONGEST_CELL = 12
# Rows further apart than this many line heights are not one grid.
_ROW_GAP = 2


@dataclass(frozen=True)
class Grid:
    """Rows of short cells in columns, drawn as graphics, which no table reader finds."""

    bbox: BBox
    rows: tuple[tuple[Line, ...], ...]


@dataclass(frozen=True)
class Box:
    bbox: BBox
    items: tuple[Line, ...]
    title: tuple[Line, ...] = ()
    """Lines set on the top edge, just outside the frame."""
    quotes: tuple[Quote, ...] = ()
    """Those among the items, which hold each quote's lines in a row."""
    grids: tuple[Grid, ...] = ()
    """Likewise the small grids, row by row."""


@dataclass(frozen=True)
class Block:
    """Something placed by its outline whose text is not part of the running flow."""

    bbox: BBox
    payload: object


Item = Line | Box | Block | Quote | Grid


def matches(line: Line, style: Style) -> bool:
    first = line.spans[0]
    size = max(span.size for span in line.spans)
    return (
        first.font == style.font
        and abs(size - style.size) <= _SIZE_TOLERANCE
        and (style.color is None or first.color == style.color)
    )


def _centre(bbox: BBox) -> tuple[float, float]:
    return (bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2


def _holds(outer: BBox, inner: BBox, slack: float = _EDGE) -> bool:
    return (
        inner[0] >= outer[0] - slack
        and inner[1] >= outer[1] - slack
        and inner[2] <= outer[2] + slack
        and inner[3] <= outer[3] + slack
    )


def _covers_centre(outer: BBox, inner: BBox) -> bool:
    x, y = _centre(inner)
    return outer[0] <= x <= outer[2] and outer[1] <= y <= outer[3]


def is_bold(line: Line) -> bool:
    """Told from the names of the fonts, which is where PyMuPDF has it for embedded fonts."""
    return all("bold" in span.font.casefold() for span in line.spans if span.text.strip())


def is_italic(line: Line) -> bool:
    """Told from the names of the fonts: most of the letters are in an italic or an oblique face."""
    slanted = sum(len(s.text.strip()) for s in line.spans if re.search("italic|oblique", s.font, re.I))
    return 2 * slanted > sum(len(s.text.strip()) for s in line.spans)


def _overlaps(first: Line, second: Line) -> bool:
    return first.bbox[0] < second.bbox[2] and first.bbox[2] > second.bbox[0]


def _above(lines: Sequence[Line], below: Line, gap: float) -> list[Line]:
    """The italic lines that the line may stand under, the lowest first."""
    height = below.bbox[3] - below.bbox[1]
    near = [
        line
        for line in lines
        if is_italic(line)
        and _centre(line.bbox)[1] < _centre(below.bbox)[1] - height / 2
        and -height < below.bbox[1] - line.bbox[3] <= gap * height
    ]
    return sorted(near, key=lambda line: -line.bbox[1])


def _said_by(lines: Sequence[Line], last: Line) -> list[Line]:
    """A line and the italic lines that run on into it."""
    said = [last]
    while line := next(
        (line for line in _above(lines, said[0], _QUOTE_GAP) if _overlaps(line, said[0])), None
    ):
        said.insert(0, line)
    return said


def _quotes(lines: Sequence[Line]) -> list[Quote]:
    """Found by where the lines stand: an author can be read a column away from the quote."""
    found = []
    for author in lines:
        if not author.text.startswith(_BEFORE_AUTHOR):
            continue
        for last in _above(lines, author, 1):
            said = _said_by(lines, last)
            left, top = (min(line.bbox[i] for line in said) for i in (0, 1))
            right, bottom = (max(line.bbox[i] for line in said) for i in (2, 3))
            # A short quote can end before its author starts, but not much before: then it is another column.
            if left < author.bbox[2] and right > author.bbox[0] - (author.bbox[2] - author.bbox[0]):
                found.append(Quote((left, top, right, bottom), tuple(said), (author,)))
                break
    return found


def _is_row(cells: Sequence[Line]) -> bool:
    return len(cells) >= _MIN_CELLS and all(len(cell.text) <= _LONGEST_CELL for cell in cells)


def _continues(above: Sequence[Line], row: Sequence[Line]) -> bool:
    height = row[0].bbox[3] - row[0].bbox[1]
    return (
        len(above) == len(row)
        and row[0].bbox[1] - above[0].bbox[3] <= _ROW_GAP * height
        and all(_overlaps(*pair) for pair in zip(above, row, strict=True))
    )


def _grids(lines: Sequence[Line]) -> list[Grid]:
    rows: list[list[Line]] = []
    for line in sorted(lines, key=lambda line: (_centre(line.bbox)[1], line.bbox[0])):
        height = line.bbox[3] - line.bbox[1]
        if rows and abs(_centre(line.bbox)[1] - _centre(rows[-1][-1].bbox)[1]) < height / 2:
            rows[-1].append(line)
        else:
            rows.append([line])
    runs: list[list[tuple[Line, ...]]] = [[]]
    for found in rows:
        row = tuple(sorted(found, key=lambda line: line.bbox[0]))
        if _is_row(row) and (not runs[-1] or _continues(runs[-1][-1], row)):
            runs[-1].append(row)
        else:
            runs.append([row] if _is_row(row) else [])
    grids = []
    for run in runs:
        if len(run) >= 2:
            cells = [cell for row in run for cell in row]
            left, top = (min(cell.bbox[i] for cell in cells) for i in (0, 1))
            right, bottom = (max(cell.bbox[i] for cell in cells) for i in (2, 3))
            grids.append(Grid((left, top, right, bottom), tuple(run)))
    return grids


def _lines_of(item: Item) -> Sequence[Line]:
    if isinstance(item, Quote):
        return (*item.lines, *item.authors)
    if isinstance(item, Grid):
        return [cell for row in item.rows for cell in row]
    return (item,)


def _with_quotes(lines: Sequence[Line]) -> tuple[list[Item], list[Quote]]:
    quotes = _quotes(lines)
    taken = {line for quote in quotes for line in (*quote.lines, *quote.authors)}
    return [*(line for line in lines if line not in taken), *quotes], quotes


def _coincides(first: BBox, second: BBox) -> bool:
    width = max(min(first[2], second[2]) - max(first[0], second[0]), 0)
    height = max(min(first[3], second[3]) - max(first[1], second[1]), 0)
    both = width * height
    either = sum((b[2] - b[0]) * (b[3] - b[1]) for b in (first, second)) - both
    return both >= _SAME * either


def content_lines(page: PageContent, config: Layout) -> list[Line]:
    """The page without running furniture: page numbers, tabs, headers and footers."""
    kept = []
    for line in page.lines:
        x0, y0, x1, y1 = line.bbox
        if y1 > config.bottom or y0 < config.top or x0 >= config.right or x1 <= config.left:
            continue
        if any(matches(line, style) for style in config.furniture):
            continue
        kept.append(line)
    return kept


def _find_frames(
    page: PageContent, lines: Sequence[Line], config: Layout, art: Sequence[BBox] = ()
) -> list[BBox]:
    """`art` are the figures of the page: a frame that is the outline of one is not a box."""
    limits = config.boxes
    frames: list[BBox] = []
    candidates = sorted(page.frames, key=lambda f: -(f[2] - f[0]) * (f[3] - f[1]))
    for frame in candidates:
        width, height = frame[2] - frame[0], frame[3] - frame[1]
        if not (limits.min_width <= width <= limits.max_width_ratio * page.width):
            continue
        if height < limits.min_height or any(_covers_centre(other, frame) for other in frames):
            continue
        if any(_coincides(frame, figure) for figure in art):
            continue
        touching = [line for line in lines if _covers_centre(frame, line.bbox)]
        # Text crossing the border means the shape is artwork behind a column, not a frame.
        if len(touching) >= 2 and all(_holds(frame, line.bbox) for line in touching):
            frames.append(frame)
    return frames


def holds_sparse_frame(page: PageContent, config: Layout) -> bool:
    """Whether some box of the page has so little text in it that it might be a figure instead."""
    lines = content_lines(page, config)
    for frame in _find_frames(page, lines, config):
        under = sum(
            (b[2] - b[0]) * (b[3] - b[1]) for b in (line.bbox for line in lines) if _covers_centre(frame, b)
        )
        if under < _SPARSE * (frame[2] - frame[0]) * (frame[3] - frame[1]):
            return True
    return False


def _on_top_edge(line: Line, frame: BBox) -> bool:
    y = _centre(line.bbox)[1]
    height = line.bbox[3] - line.bbox[1]
    return frame[1] - height <= y < frame[1] and (
        line.bbox[0] >= frame[0] - _EDGE and line.bbox[2] <= frame[2] + _EDGE
    )


def _gutters(items: Sequence[Item], min_width: float) -> list[tuple[float, float]]:
    """Vertical strips that almost no line crosses."""
    lines = [item.bbox for item in items if isinstance(item, Line)]
    if len(lines) < 2 * _MIN_LINES_PER_COLUMN:
        return []
    left = int(min(b[0] for b in lines))
    right = int(max(b[2] for b in lines)) + 1
    cover = [0] * (right - left + 1)
    for x0, _, x1, _ in lines:
        for x in range(int(x0) - left, int(x1) - left + 1):
            cover[x] += 1
    allowed = len(lines) // 20
    runs, start = [], None
    for offset, count in enumerate(cover):
        if count <= allowed:
            start = offset if start is None else start
        elif start is not None:
            runs.append((left + start, left + offset))
            start = None
    gutters: list[tuple[float, float]] = []
    edge = float(left)
    for low, high in runs:
        if high - low < min_width:
            continue
        before = sum(1 for b in lines if edge <= b[0] and b[2] <= high)
        after = sum(1 for b in lines if b[0] >= low)
        narrow = min(low - edge, right - high) < _MIN_COLUMN_WIDTH
        # More than a heading across the page: text that runs on through the gap.
        crossed = sum(1 for b in lines if b[0] < low and b[2] > high) >= 2
        if not (narrow and crossed) and before >= _MIN_LINES_PER_COLUMN and after >= _MIN_LINES_PER_COLUMN:
            gutters.append((low, high))
            edge = high
    return gutters


def _rows(items: Iterable[Item]) -> list[Item]:
    """Top to bottom, with fragments that share a baseline ordered left to right."""
    rows: list[list[Item]] = []
    for item in sorted(items, key=lambda i: (_centre(i.bbox)[1], i.bbox[0])):
        if rows:
            previous = rows[-1][-1]
            height = min(item.bbox[3] - item.bbox[1], previous.bbox[3] - previous.bbox[1])
            if (
                isinstance(item, Line)
                and isinstance(previous, Line)
                and abs(_centre(item.bbox)[1] - _centre(previous.bbox)[1]) < height / 2
            ):
                rows[-1].append(item)
                continue
        rows.append([item])
    return [item for row in rows for item in sorted(row, key=lambda i: i.bbox[0])]


def order(items: Sequence[Item], min_gutter: float) -> list[Item]:
    """Column by column inside each horizontal band; an element across a gutter ends the band."""
    gutters = _gutters(items, min_gutter)
    if not gutters:
        return _rows(items)

    def crosses(item: Item) -> bool:
        return any(item.bbox[0] < low and item.bbox[2] > high for low, high in gutters)

    def column(item: Item) -> int:
        x = _centre(item.bbox)[0]
        return sum(1 for low, high in gutters if x > (low + high) / 2)

    spanning = _rows([item for item in items if crosses(item)])
    rest = [item for item in items if not crosses(item)]
    bounds = [float("-inf"), *(_centre(item.bbox)[1] for item in spanning), float("inf")]
    ordered: list[Item] = []
    for index, (top, bottom) in enumerate(pairwise(bounds)):
        band = [item for item in rest if top <= _centre(item.bbox)[1] < bottom]
        for number in range(len(gutters) + 1):
            ordered += _rows([item for item in band if column(item) == number])
        if index < len(spanning):
            ordered.append(spanning[index])
    return ordered


def page_flow(
    page: PageContent,
    config: Layout,
    blocks: Sequence[Block] = (),
    art: Sequence[BBox] = (),
    titles: Callable[[Line], bool] | None = None,
    groups: bool = False,
) -> list[Item]:
    """Everything on the page in reading order. Text inside a block or a box stays with it.

    `titles` tells which lines may name the box whose top edge they stand on. With `groups`, quotes and
    small grids are told apart from the lines around them.
    """
    lines = [
        line
        for line in content_lines(page, config)
        if not any(_covers_centre(block.bbox, line.bbox) for block in blocks)
    ]
    boxes = []
    for frame in _find_frames(page, lines, config, art):
        inside = [line for line in lines if _covers_centre(frame, line.bbox)]
        above = [line for line in lines if titles and _on_top_edge(line, frame) and titles(line)]
        # Several names on one edge are the headings of a grid, not the title of a box.
        above = above if len(above) == 1 else []
        lines = [line for line in lines if line not in inside and line not in above]
        # Before the columns are told apart: the cells of a grid look like columns of their own.
        grids = _grids(inside) if groups else []
        cells = {cell for grid in grids for cell in _lines_of(grid)}
        within = [line for line in inside if line not in cells]
        within, quotes = _with_quotes(within) if groups else (within, [])
        items = [line for item in order([*within, *grids], config.min_gutter) for line in _lines_of(item)]
        boxes.append(Box(frame, tuple(items), tuple(above), tuple(quotes), tuple(grids)))
    if groups:
        lines = _with_quotes(lines)[0]
    return order([*lines, *boxes, *blocks], config.min_gutter)
