"""Splits the chapters of a book into entries: one heading, its prose and its pages."""

import re
import unicodedata
from collections import Counter
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from functools import reduce
from itertools import pairwise
from typing import Literal

from .layout import (
    Block,
    Box,
    Item,
    Quote,
    content_lines,
    holds_sparse_frame,
    is_bold,
    matches,
    order,
    page_flow,
)
from .pdf import BBox, Document, Line, PageContent, PlacedImage, book_images, read_page
from .pictures import figures
from .profile import Chapter, Profile
from .tables import SCORES, Table, extract_tables, table_text

_INDENT = 6
_PARAGRAPH_GAP = 0.6
_HEADING_GAP = 0.8
_BULLET = "- "
_WORD = re.compile(r"[^\W_]+(?:['\u2019][^\W_]+)*")
# Short words that keep a small letter inside a title.
_JOINING = {"a", "an", "and", "for", "in", "of", "or", "the", "to"}
# Longer than this, or ending like a sentence, and a bold line is text set bold, not a heading.
_HEADING_LENGTH = 60
_SENTENCE_END = (".", "!", "?", ":", ";", ",")
_MIN_TITLE = 5
# How far from a section a table may be printed whose title only starts with its name, in pages.
_OWNER_REACH = 4


@dataclass
class Entry:
    id: str
    """Derived from the position of the heading, so two entries may share a title."""
    title: str
    chapter: int
    audience: Literal["player", "gm"]
    page: int
    page_end: int
    level: int
    kind: Literal["chapter", "section", "sidebar"] = "section"
    parent: str | None = None
    setting: bool = False
    bookmarked: bool = False
    paragraphs: list[str] = field(default_factory=list)
    quotes: set[str] = field(default_factory=set)
    """The paragraphs and boxed lines that are a quote or say whose it is."""
    headings: set[str] = field(default_factory=set)
    """The paragraphs and boxed lines that head the text below them, inside the entry."""
    rows: set[str] = field(default_factory=set)
    """The boxed lines that are rows of a small grid, their cells divided by bars."""
    tables: list[Table] = field(default_factory=list)
    sidebars: list[str] = field(default_factory=list)
    """Boxed text that has no title of its own."""
    boxes: list[tuple[Line, ...]] = field(default_factory=list)
    """The positioned lines of every box of this entry, for templates that read a card by position."""
    pictures: list[tuple[int, PlacedImage]] = field(default_factory=list)
    """Each with the PDF page it lies on."""

    @property
    def text(self) -> str:
        return "\n".join(self.paragraphs)


def normalise(title: str) -> str:
    return re.sub(r"[\W_]+", "", unicodedata.normalize("NFKC", title).casefold())


class Words:
    """How the book writes its words: which carry a hyphen, and which a capital."""

    def __init__(self) -> None:
        self.known: set[str] = set()
        self.spellings: dict[str, Counter[str]] = {}

    def learn(self, text: str, prose: bool = True) -> None:
        # The last word of a line that ends in a hyphen is only half a word.
        if text.endswith("-"):
            text = text.rpartition(" ")[0]
        self.known.update(word.casefold() for word in re.findall(r"[^\W\d_]+", text))
        # A heading, or a line of capitals, says nothing about how its words are written elsewhere.
        if prose and any(char.islower() for char in text):
            for word in _WORD.findall(text):
                self.spellings.setdefault(word.casefold(), Counter())[word] += 1

    def titled(self, title: str) -> str:
        """A title printed in capitals, in title case. Any other title stays as it is."""
        if not title.isupper() or sum(char.isalpha() for char in title) < 2:
            return title
        start = _WORD.search(title)

        def spelt(found: re.Match[str]) -> str:
            word, low = found[0], found[0].casefold()
            if any(char.isdigit() for char in word):
                return word
            if low in _JOINING and found.start() != start.start():
                return low
            seen = self.spellings.get(low)
            if seen is None:
                return word[0] + word[1:].lower()
            mixed = [spelling for spelling, _ in seen.most_common() if not spelling.isupper()]
            # One the prose only ever writes in capitals is an acronym or a game term.
            return mixed[0][0].upper() + mixed[0][1:] if mixed else word

        return _WORD.sub(spelt, title)

    def join(self, head: str, tail: str) -> str:
        if not head.endswith("-") or not head[-2:-1].isalpha():
            return f"{head} {tail}"
        first = re.search(r"[^\W\d_]+$", head[:-1])
        second = re.match(r"[^\W\d_]+", tail)
        if first and second and (first[0] + second[0]).casefold() in self.known:
            return head[:-1] + tail
        return head + tail


# A numbered step: its number, then a tab.
_STEP = re.compile(r"\d{1,2}[.:]\t")


def _heads(text: str) -> bool:
    """Whether a paragraph set in bold reads as a heading."""
    return (
        len(text) <= _HEADING_LENGTH
        and not text.endswith(_SENTENCE_END)
        and not text.startswith(_BULLET)
        and not _STEP.match(text)
        # A field and its value, as in "Range: 8".
        and ": " not in text
        and any(char.isalpha() for char in text)
    )


def headings_of(paragraphs: Sequence[str], prose: "Prose") -> set[str]:
    """The short paragraphs of one bold line that stand above one that is not bold."""
    return {
        text
        for text, below in pairwise(paragraphs)
        if text in prose.bold and below not in prose.bold | prose.leads and _heads(text)
    }


# As far back as a cut sentence is looked for: a card or a list between two columns is a few lines long.
_CUT_REACH = 12
# A line of prose is at least this long; a shorter one is a label or a cell.
_MIN_PROSE = 40
_FINISHED = ".!?:;)]\u201d\u2019\"'"


def _cut(line: str) -> bool:
    """Whether a line is prose that stops in the middle of a sentence."""
    return len(line) >= _MIN_PROSE and (line[-1].islower() or line[-1] in ",-")


def cut_from(lines: list[str], apart: set[str] | frozenset[str]) -> int | None:
    """The line a continuation belongs to: the one before it, or past finished lines the one that was cut."""
    last = len(lines) - 1
    if lines[last] not in apart and lines[last][-1] not in _FINISHED:
        return last
    for at in range(last - 1, max(last - _CUT_REACH, -1), -1):
        if lines[at] not in apart and _cut(lines[at]):
            return at
    return None if lines[last] in apart else last


class Prose:
    def __init__(
        self,
        bullet_fonts: list[str],
        words: Words,
        labels: tuple[str, ...] = (),
        field_fonts: Sequence[str] = (),
    ) -> None:
        self.bullet_fonts = bullet_fonts
        self.field_fonts = field_fonts
        self.words = words
        self.labels = labels
        self.previous: Line | None = None
        self.bold: set[str] = set()
        """The paragraphs that are one bold line."""
        self.leads: set[str] = set()
        """The paragraphs of several lines, all of them bold."""
        self.resumed: int | None = None
        """The earlier paragraph that the lines now read go on with, while there is one."""

    def add(self, paragraphs: list[str], line: Line) -> None:
        text = line.text
        bullet = line.spans[0].font in self.bullet_fonts
        if bullet:
            text = _BULLET + "".join(span.text for span in line.spans[1:]).strip()
        previous, self.previous = self.previous, line
        bold = is_bold(line)
        open_bold = bool(paragraphs) and paragraphs[-1] in self.bold | self.leads
        if paragraphs and paragraphs[-1] == _BULLET:
            # The bullet glyph can be a line of its own beside its text.
            paragraphs[-1] += text
        elif (
            not paragraphs
            or previous is None
            or bullet
            or _STEP.match(text)
            or (line.spans[0].font in self.field_fonts and len(line.spans) > 1)
            or (self.labels and text.startswith(self.labels))
            or (self._breaks(previous, line) and not self._hangs(previous, line))
            or (open_bold and not bold and _heads(paragraphs[-1]))
        ):
            paragraphs.append(text)
            self.resumed = None
            if bold:
                self.bold.add(text)
        else:
            # In a new column a sentence can go on that a card or a list under the last column interrupted.
            if line.bbox[1] < previous.bbox[1] and text[:1].islower():
                self.resumed = cut_from(paragraphs, self.bold | self.leads)
            at = len(paragraphs) - 1 if self.resumed is None else self.resumed
            paragraphs[at] = self.words.join(paragraphs[at], text)
            if open_bold and bold:
                self.leads.add(paragraphs[-1])

    @staticmethod
    def _hangs(step: Line, line: Line) -> bool:
        """Whether a line is the indented second line of a numbered step."""
        height = line.bbox[3] - line.bbox[1]
        return bool(_STEP.match(step.text)) and 0 <= line.bbox[1] - step.bbox[3] <= _PARAGRAPH_GAP * height

    @staticmethod
    def _breaks(previous: Line, line: Line) -> bool:
        height = line.bbox[3] - line.bbox[1]
        drop = line.bbox[1] - previous.bbox[1]
        # A new column or page runs on, and so does a fragment on the same baseline.
        if drop < height / 2:
            return False
        return line.bbox[1] - previous.bbox[3] > _PARAGRAPH_GAP * height or (
            line.bbox[0] - previous.bbox[0] > _INDENT
        )


def continues_heading(heading: tuple[Line, int], line: Line, level: int) -> bool:
    """Whether a heading line is the second line of the heading above it."""
    previous, previous_level = heading
    height = line.bbox[3] - line.bbox[1]
    return (
        level == previous_level
        and line.spans[0].page == previous.spans[0].page
        and -height < line.bbox[1] - previous.bbox[3] < _HEADING_GAP * height
        and line.bbox[0] < previous.bbox[2]
        and line.bbox[2] > previous.bbox[0]
    )


def _stem(title: str) -> str:
    """A heading without its number before and its bracketed remark after."""
    return normalise(re.sub(r"^[\d\u2013\-]+:\s*|\s*\([^)]*\)\s*$", "", title))


def table_owner(table: Table, current: Entry, entries: Sequence[Entry]) -> Entry:
    """The one section of the chapter that the table's title names, or the one the table was read in."""
    title = normalise(table.title or "")
    if len(title) < _MIN_TITLE:
        return current
    near = [
        (stem, entry)
        for entry in entries
        if entry.kind != "chapter"
        and len(stem := _stem(entry.title)) >= _MIN_TITLE
        and (stem.startswith(title) or title.startswith(stem))
        and (stem == title or abs(entry.page - table.page) <= _OWNER_REACH)
    ]
    if not near:
        return current
    # The same name first, then the longest name the title starts with.
    best = max((stem == title, len(stem)) for stem, _ in near)
    found = [entry for stem, entry in near if (stem == title, len(stem)) == best]
    if len(found) > 1:
        found = [entry for entry in found if entry.page == table.page]
    return found[0] if len(found) == 1 else current


def merge_twins(entries: list[Entry]) -> list[Entry]:
    """A heading with nothing of its own and one section of the same name below it is one entry."""
    children: dict[str, list[Entry]] = {}
    for entry in entries:
        if entry.parent:
            children.setdefault(entry.parent, []).append(entry)
    gone: dict[str, Entry] = {}
    for entry in entries:
        below = children.get(entry.id, [])
        alone = not (entry.paragraphs or entry.tables or entry.sidebars or entry.boxes) and len(below) == 1
        if alone and normalise(below[0].title) == normalise(entry.title):
            gone[entry.id] = entry
    for twin in (below[0] for id_, below in children.items() if id_ in gone and len(below) == 1):
        parent = gone[twin.parent or ""]
        twin.parent, twin.level = parent.parent, parent.level
        twin.bookmarked = twin.bookmarked or parent.bookmarked
        twin.page = min(twin.page, parent.page)
        twin.pictures = parent.pictures + twin.pictures
    return [entry for entry in entries if entry.id not in gone]


def _whole_page(opened: list[Entry], read: dict[int, Entry]) -> Entry | None:
    """The one heading of a page under which everything printed on it stands."""
    ids = {entry.id for entry in opened}
    roots = [entry for entry in opened if entry.parent not in ids]
    if len(roots) != 1 or any(entry.id not in ids for entry in read.values()):
        return None
    return roots[0]


def _nearest(bbox: BBox, flow: list[Item], read: dict[int, Entry], headings: set[int]) -> Entry | None:
    """The entry whose text overlaps the picture or lies closest above or below it, in its column."""
    # A heading owns what follows it, so one that starts under the picture says nothing about it.
    items = [item for item in flow if not (id(item) in headings and item.bbox[1] >= bbox[3])]
    column = [item for item in items if item.bbox[0] < bbox[2] and item.bbox[2] > bbox[0]]

    def distance(item: Item) -> tuple[float, float]:
        height = min(item.bbox[3], bbox[3]) - max(item.bbox[1], bbox[1])
        width = min(item.bbox[2], bbox[2]) - max(item.bbox[0], bbox[0])
        # Among those that overlap it, the one with the most beside the picture.
        return max(-height, 0), -max(height, 0) * max(width, 0)

    found = min(column or items or flow, key=distance, default=None)
    return read[id(found)] if found else None


class _Segmenter:
    def __init__(
        self,
        document: Document,
        profile: Profile,
        read_tables: "TableReader",
        pictures: "Pictures",
        words: Words,
    ) -> None:
        self.read_tables = read_tables
        self.pictures = pictures
        self.document = document
        self.profile = profile
        self.entries: list[Entry] = []
        self.words = words
        self.bookmarks: dict[int, dict[str, int]] = {}
        for level, title, page in document.get_toc():
            # A trailing remark in brackets is part of the bookmark, not of the printed heading.
            for name in (title, re.sub(r"\s*\([^)]*\)\s*$", "", title)):
                if normalise(name):
                    self.bookmarks.setdefault(page, {})[normalise(name)] = level

    def run(self) -> list[Entry]:
        pages: dict[int, PageContent] = {}
        for chapter in self.profile.chapters:
            for number in range(chapter.pages[0], min(chapter.pages[1], self.document.page_count) + 1):
                pages[number] = read_page(self.document, number)
                for line in content_lines(pages[number], self.profile.layout):
                    self.words.learn(line.text, prose=not self._level(line)[0])
        self.figures = self._figures(pages)
        for chapter in self.profile.chapters:
            self._chapter(chapter, pages)
        self.entries = merge_twins(self.entries)
        # After the twins: a chapter with one section of its own name keeps both.
        for entry in self.entries:
            if entry.parent is None and entry.kind != "chapter":
                entry.parent = f"chapter-{entry.chapter}"
        return self.entries

    def _figures(self, pages: dict[int, PageContent]) -> dict[int, list[BBox]]:
        # Pictures are decoded to be told apart, so only those of pages where it can matter.
        doubtful = [n for n, page in pages.items() if holds_sparse_frame(page, self.profile.layout)]
        images = book_images(self.document, doubtful) if doubtful else {}
        return {n: figures(self.document, pages[n], found, self.profile) for n, found in images.items()}

    def _titles_box(self, line: Line) -> bool:
        """Whether a line on the top edge of a box may be its title: a heading stays a heading."""
        styled = any(matches(line, style) for style in self.profile.box_headings)
        return not self._level(line)[0] and (styled or is_bold(line))

    def _chapter(self, chapter: Chapter, pages: dict[int, PageContent]) -> None:
        # Nothing carries over between chapters, so one audience never receives another's text.
        self.chapter = chapter
        self.current: Entry | None = None
        self.opening = Entry(
            id=f"chapter-{chapter.number}",
            title=chapter.title,
            chapter=chapter.number,
            audience=chapter.audience,
            page=chapter.pages[0],
            page_end=chapter.pages[0],
            level=1,
            kind="chapter",
            setting=chapter.setting,
        )
        first = len(self.entries)
        self.stack: list[Entry] = []
        self.heading: tuple[Line, int] | None = None
        self.prose = self._new_prose()
        self.tables: list[tuple[Table, Entry]] = []
        for number in range(chapter.pages[0], chapter.pages[1] + 1):
            if number not in pages:
                break
            self.number = number
            tables = self.read_tables(self.document, number, self.profile)
            blocks = [Block(table.bbox, table) for table in tables]
            art = self.figures.get(number, [])
            flow = page_flow(pages[number], self.profile.layout, blocks, art, self._titles_box, groups=True)
            start = self.current
            known = len(self.entries)
            read: dict[int, Entry] = {}
            headings: set[int] = set()
            for item in flow:
                if isinstance(item, Line):
                    if self._level(item)[0]:
                        headings.add(id(item))
                    read[id(item)] = self._line(item)
                    continue
                self.heading = None
                if isinstance(item, Box):
                    read[id(item)] = self._box(item)
                elif isinstance(item, Quote):
                    read[id(item)] = self._quote(item)
                else:
                    read[id(item)] = self._table(item.payload)
            opened = [entry for entry in self.entries[known:] if entry.kind != "chapter"]
            self._place_pictures(number, flow, read, headings, _whole_page(opened, read), start)
        self._place_tables()
        held = self.opening
        if len(self.entries) > first or held.paragraphs or held.tables or held.sidebars or held.boxes:
            self.entries.insert(first, held)
        for entry in self.entries:
            if entry.chapter == chapter.number and entry.kind != "sidebar":
                entry.headings |= headings_of(entry.paragraphs, self.prose)

    def _place_pictures(
        self,
        number: int,
        flow: list[Item],
        read: dict[int, Entry],
        headings: set[int],
        whole: Entry | None,
        start: Entry | None,
    ) -> None:
        """A picture goes to the one section of the page, or else to the text nearest to it."""
        for image in self.pictures.get(number, []):
            entry = self._opening(number, image, flow, read, headings) or whole
            entry = (
                entry or _nearest(image.bbox, flow, read, headings) or start or self.current or self.opening
            )
            entry.pictures.append((number, image))
            entry.page_end = max(entry.page_end, number)

    def _opening(
        self,
        number: int,
        image: PlacedImage,
        flow: list[Item],
        read: dict[int, Entry],
        headings: set[int],
    ) -> Entry | None:
        """The chapter itself, for a picture that stands before the first heading of its first page."""
        if number != self.chapter.pages[0]:
            return None
        # Ordered apart from the text, so that a picture never moves or hides a line.
        block = Block(image.bbox, image)
        placed = order([*flow, block], self.profile.layout.min_gutter)
        before = placed[: next(index for index, item in enumerate(placed) if item is block)]
        if any(id(item) in headings for item in before):
            return None
        return self.opening

    def _said(self, quote: Quote) -> list[str]:
        """The quote as one paragraph and its author as the next."""
        return [
            reduce(self.words.join, (line.text for line in part)) for part in (quote.lines, quote.authors)
        ]

    def _quote(self, quote: Quote) -> Entry:
        entry = self._open_current()
        said = self._said(quote)
        entry.paragraphs += said
        entry.quotes.update(said)
        self.prose.previous = None
        self._touch(entry)
        return entry

    def _table(self, table: Table) -> Entry:
        entry = self._open_current()
        if table.kind == SCORES:
            entry.paragraphs.extend(table_text(table).splitlines())
            self.prose.previous = None
            self._touch(entry)
        else:
            # A section may follow its table, so the owner is chosen when the chapter is read.
            self.tables.append((table, entry))
        return entry

    def _place_tables(self) -> None:
        own = [entry for entry in self.entries if entry.chapter == self.chapter.number]
        for table, current in self.tables:
            entry = table_owner(table, current, own)
            entry.tables.append(table)
            entry.page_end = max(entry.page_end, table.page)

    def _new_prose(self) -> Prose:
        labels = tuple(label for f in self.profile.formats for label in f.labels)
        layout = self.profile.layout
        return Prose(layout.bullet_fonts, self.words, labels, layout.field_fonts)

    def _level(self, line: Line) -> tuple[int, bool]:
        """Heading level of a line, or 0, and whether a bookmark names it."""
        level = next((h.level for h in self.profile.headings if matches(line, h)), 0)
        bookmarks = self.bookmarks.get(line.spans[0].page, {})
        key = normalise(line.text)
        marked = key in bookmarks
        size = max(span.size for span in line.spans)
        if not level and marked and size >= self.profile.bookmark_min_size:
            level = bookmarks[key]
        return level, marked

    def _new_entry(self, line: Line, title: str, level: int, parent: Entry | None) -> Entry:
        page = line.spans[0].page
        entry = Entry(
            id=f"p{page:03d}-{int(line.bbox[0])}-{int(line.bbox[1])}",
            title=title,
            chapter=self.chapter.number,
            audience=self.chapter.audience,
            page=page,
            page_end=page,
            level=level,
            parent=parent.id if parent else None,
            setting=self.chapter.setting,
        )
        self.entries.append(entry)
        return entry

    def _open_current(self) -> Entry:
        """Content before the first heading of a chapter belongs to the chapter itself."""
        if self.current is None:
            self.current = self.opening
        return self.current

    def _touch(self, entry: Entry) -> None:
        entry.page_end = max(entry.page_end, self.number)

    def _line(self, line: Line) -> Entry:
        level, marked = self._level(line)
        if not level:
            self.heading = None
            entry = self._open_current()
            self.prose.add(entry.paragraphs, line)
            self._touch(entry)
            return entry
        if self.heading and continues_heading(self.heading, line, level):
            self.current.title = self.words.join(self.current.title, line.text)
            marks = self.bookmarks.get(self.number, {})
            self.current.bookmarked |= marked or normalise(self.current.title) in marks
        else:
            while self.stack and self.stack[-1].level >= level:
                self.stack.pop()
            parent = self.stack[-1] if self.stack else None
            self.current = self._new_entry(line, line.text, level, parent)
            self.current.bookmarked = marked
            self.stack.append(self.current)
            self.prose.previous = None
        self.heading = (line, level)
        return self.current

    def _box(self, box: Box) -> Entry:
        styles = self.profile.box_headings
        title = [line for line in (*box.title, *box.items) if any(matches(line, s) for s in styles)]
        prose = self._new_prose()
        paragraphs = [line.text for line in box.title if line not in title]
        prose.bold.update(paragraphs)
        starts = {quote.lines[0]: quote for quote in box.quotes}
        quoted = {line for quote in box.quotes for line in (*quote.lines, *quote.authors)}
        said: list[str] = []
        grids = {grid.rows[0][0]: grid for grid in box.grids}
        cells = {cell for grid in box.grids for row in grid.rows for cell in row}
        rows: list[str] = []
        for line in box.items:
            if grid := grids.get(line):
                paragraphs += (found := [" | ".join(cell.text for cell in row) for row in grid.rows])
                rows += found
                prose.previous = None
            elif quote := starts.get(line):
                paragraphs += (found := self._said(quote))
                said += found
                prose.previous = None
            elif line not in title and line not in quoted | cells:
                prose.add(paragraphs, line)
        title = [line for line in title if line not in cells]
        if not title:
            entry = self._open_current()
            entry.sidebars.append("\n".join(paragraphs))
            entry.boxes.append(box.items)
        else:
            name = title[0].text
            for line in title[1:]:
                name = self.words.join(name, line.text)
            level = self.current.level + 1 if self.current else 2
            entry = self._new_entry(title[0], name, level, self.current)
            entry.kind = "sidebar"
            entry.paragraphs = paragraphs
            entry.boxes.append(box.items)
            marks = self.bookmarks.get(self.number, {})
            entry.bookmarked = any(mark.startswith(normalise(name)) for mark in marks)
        entry.quotes.update(said)
        entry.rows.update(rows)
        entry.headings |= headings_of(paragraphs, prose)
        self._touch(entry)
        return entry


TableReader = Callable[[Document, int, Profile], list[Table]]


Pictures = dict[int, list[PlacedImage]]


def segment(
    document: Document,
    profile: Profile,
    read_tables: TableReader = extract_tables,
    pictures: Pictures | None = None,
    words: Words | None = None,
) -> list[Entry]:
    """Entries of every chapter in the profile, in reading order. Pages are 1-based PDF pages.

    `words` learns every word of the chapters, for whoever reads more of the same book.
    """
    return _Segmenter(document, profile, read_tables, pictures or {}, words or Words()).run()
