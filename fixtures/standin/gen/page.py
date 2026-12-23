"""Lays blocks out on two-column pages and remembers where each heading landed."""

from dataclasses import dataclass, field

import pymupdf

SERIF, BOLD, ITALIC, BOLD_ITALIC = "tiro", "tibo", "tiit", "tibi"
SANS_BOLD, BULLET = "hebo", "zadb"
BODY, LEADING = 10, 13
SMALL = 8
HEADINGS = {1: (SANS_BOLD, 26), 2: (SANS_BOLD, 22), 3: (SANS_BOLD, 19), 4: (SANS_BOLD, 16), 5: (BOLD, 12)}
ALTERNATIVE = (BOLD_ITALIC, 13)
BOX_TITLE = (SANS_BOLD, 18)
FURNITURE = (SANS_BOLD, 14)
INK, PAPER = (0, 0, 0), (1, 1, 1)
SHADE, BANNER, HEADER = (0.93, 0.93, 0.9), (0.43, 0.13, 0.14), (0.3, 0.3, 0.31)
BANDS = ((0.88, 0.88, 0.89), (0.77, 0.78, 0.79))
ROW = 14


@dataclass(frozen=True)
class Sheet:
    width: float
    height: float
    top: float
    bottom: float
    columns: tuple[float, ...]
    column_width: float
    number_y: float
    tab_x: float | None

    @property
    def full_width(self) -> float:
        return self.columns[-1] + self.column_width - self.columns[0]


BOOK = Sheet(609, 765, 60, 700, (38, 323), 240, 718, 575)
INDEX = Sheet(609, 765, 60, 700, (38, 218, 398), 165, 718, 575)
TALL = Sheet(609, 794, 60, 728, (38, 323), 240, 748, 575)


def width_of(text: str, font: str, size: float) -> float:
    return pymupdf.get_text_length(text, fontname=font, fontsize=size)


def wrap(text: str, width: float, font: str = SERIF, size: float = BODY) -> list[str]:
    rows, row = [], ""
    for word in text.split():
        trial = f"{row} {word}".strip()
        if row and width_of(trial, font, size) > width:
            rows.append(row)
            row = word
        else:
            row = trial
    return [*rows, row] if row else rows


@dataclass
class Mark:
    """A heading as the contents, the bookmarks and the index need it."""

    level: int
    title: str
    page: int
    bulk: bool = False
    shift: int = 0


@dataclass
class Flow:
    doc: pymupdf.Document
    sheet: Sheet = BOOK
    offset: int = 0
    tabs: tuple[str, ...] = ()
    marks: list[Mark] = field(default_factory=list)
    ornaments: tuple[tuple[tuple[float, float, float, float], bytes], ...] = ()
    bulk: bool = False
    shift: int = 0
    hold: bool = False
    page: pymupdf.Page | None = None
    column: int = 0
    y: float = 0
    band: float = 0
    lowest: float = 0

    @property
    def number(self) -> int:
        return self.doc.page_count

    @property
    def x(self) -> float:
        return self.sheet.columns[self.column]

    def new_page(self, furniture: bool = True) -> pymupdf.Page:
        sheet = self.sheet
        self.page = self.doc.new_page(width=sheet.width, height=sheet.height)
        if furniture:
            for rect, image in self.ornaments:
                self.page.insert_image(rect, stream=image, keep_proportion=False)
            printed = self.number - self.offset
            if printed > 0:
                self.text(sheet.columns[0], sheet.number_y, str(printed), *FURNITURE)
            if sheet.tab_x:
                for index, tab in enumerate(self.tabs):
                    self.text(sheet.tab_x, 120 + 40 * index, tab, SANS_BOLD, SMALL)
        self.column, self.y, self.band, self.lowest = 0, sheet.top, sheet.top, sheet.top
        return self.page

    def pad_to(self, page: int) -> None:
        """Blank pages keep a chapter at the length the profile names."""
        if self.number > page:
            raise ValueError(f"page {self.number} is past the planned page {page}")
        while self.number < page:
            self.new_page()

    def text(self, x: float, y: float, text: str, font: str = SERIF, size: float = BODY, colour=INK) -> None:
        self.page.insert_text((x, y), text, fontname=font, fontsize=size, color=colour)

    def room(self, height: float) -> None:
        """Moves on to the next column or page when the block does not fit."""
        if self.page is None:
            self.new_page()
        while self.y + height > self.sheet.bottom and (self.y > self.sheet.top or self.column):
            self.lowest = max(self.lowest, self.y)
            # Before a block as wide as the page, text does not run on into the next column: the block
            # would go to the next page and leave a column of a line or two, which no reader takes for one.
            if self.column + 1 < len(self.sheet.columns) and not self.hold:
                self.column += 1
                self.y = self.band
            else:
                self.new_page()

    def space(self) -> float:
        """Points of column height left on the page."""
        columns_after = len(self.sheet.columns) - 1 - self.column
        return self.sheet.bottom - self.y + columns_after * (self.sheet.bottom - self.band)

    def gap(self, height: float) -> None:
        if self.y > self.band:
            self.y += height

    def rows(
        self, rows: list[str], font: str = SERIF, size: float = BODY, leading: float = LEADING, indent=0
    ) -> None:
        for row in rows:
            self.room(leading)
            self.text(self.x + indent, self.y + size, row, font, size)
            self.y += leading

    def paragraph(self, text: str, font: str = SERIF, size: float = BODY, indent: float = 0) -> None:
        self.gap(9)
        self.rows(wrap(text, self.sheet.column_width - indent, font, size), font, size, size + 4.5, indent)

    def bullet(self, text: str) -> None:
        self.gap(4)
        rows = wrap(text, self.sheet.column_width - 14)
        self.room(LEADING * min(len(rows), 2))
        self.text(self.x, self.y + BODY, "l", BULLET, 7)
        self.rows(rows, indent=14)

    def heading(
        self, level: int, title: str, mark: bool = True, style: tuple[str, float] | None = None
    ) -> None:
        font, size = style or HEADINGS[level]
        rows = wrap(title, self.sheet.column_width, font, size)
        self.gap(16 if level <= 3 else 12)
        self.room(len(rows) * (size + 1) + 3 * LEADING)
        if mark:
            self.marks.append(Mark(level, title, self.number, self.bulk, self.shift))
        for row in rows:
            self.text(self.x, self.y + size, row, font, size)
            self.y += size + 1
        self.y += 3

    def across(self, height: float) -> float:
        """Ends the band of columns and returns the top of a block as wide as the page."""
        if self.page is None:
            self.new_page()
        top = max(self.lowest, self.y) if (self.column or self.y > self.band) else self.band
        if top > self.band:
            top += 14
        if top + height > self.sheet.bottom:
            self.new_page()
            top = self.band
        return top

    def below(self, bottom: float) -> None:
        self.column, self.band = 0, bottom + 14
        self.y = self.lowest = self.band

    def fill(self, rect, colour, border=None) -> None:
        self.page.draw_rect(rect, color=border, fill=colour, width=0.5)


def grid(
    flow: Flow, x: float, y: float, header: list[str], rows: list[list[str]], widths: list[float]
) -> float:
    """A table with every cell ruled."""
    for index, cells in enumerate([header, *rows]):
        top, cursor = y + index * ROW, x
        for cell, width in zip(cells, widths, strict=True):
            flow.page.draw_rect((cursor, top, cursor + width, top + ROW), width=0.5)
            flow.text(cursor + 3, top + 10, cell, BOLD if index == 0 else SERIF, SMALL)
            cursor += width
    return y + (len(rows) + 1) * ROW


def banded(
    flow: Flow,
    x: float,
    y: float,
    title: str,
    header: list[str],
    rows: list[list[str]],
    widths: list[float],
    sub_header: list[str | None] | None = None,
) -> float:
    """A table without rulings: a title banner, a header band and alternating row fills."""
    total = sum(widths)
    flow.fill((x, y, x + total, y + ROW), BANNER)
    flow.text(x + total / 2 - width_of(title, BOLD, 10) / 2, y + 10, title, BOLD, 10, PAPER)
    y += ROW
    cursor = x
    if sub_header:
        for index, (cell, width) in enumerate(zip(header, widths, strict=True)):
            if sub_header[index] is None:
                flow.fill((cursor, y, cursor + width, y + 2 * ROW), HEADER)
                flow.text(cursor + 3, y + 18, cell, BOLD, SMALL, PAPER)
            else:
                if cell:
                    span = width + widths[index + 1]
                    flow.fill((cursor, y, cursor + span, y + ROW), HEADER)
                    flow.text(
                        cursor + span / 2 - width_of(cell, BOLD, SMALL) / 2, y + 10, cell, BOLD, SMALL, PAPER
                    )
                flow.fill((cursor, y + ROW, cursor + width, y + 2 * ROW), HEADER)
                flow.text(cursor + 3, y + ROW + 10, sub_header[index], BOLD, SMALL, PAPER)
            cursor += width
        y += 2 * ROW
    else:
        for cell, width in zip(header, widths, strict=True):
            flow.fill((cursor, y, cursor + width, y + ROW), HEADER)
            flow.text(cursor + 3, y + 10, cell, BOLD, SMALL, PAPER)
            cursor += width
        y += ROW
    for index, cells in enumerate(rows):
        cursor = x
        for cell, width in zip(cells, widths, strict=True):
            flow.fill((cursor, y, cursor + width, y + ROW), BANDS[index % 2])
            flow.text(cursor + 3, y + 10, cell, SERIF, SMALL)
            cursor += width
        y += ROW
    return y
