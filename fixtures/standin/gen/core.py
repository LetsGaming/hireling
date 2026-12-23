"""Builds the core book: front matter, chapters, forms, the keyword list and the index."""

import pymupdf

from .blocks import draw
from .book import filler, segments
from .bulk import Bulk
from .page import BODY, BOLD, BOOK, INDEX, ITALIC, SANS_BOLD, SERIF, Flow, Mark, wrap
from .pictures import picture
from .plan import ATTRIBUTE_PAGES, INDEX_TERMS, LAST_PAGE, PAGES, PARTS, TITLES
from .words import Writer

SEED = 1907
INDEX_SIZE, INDEX_LEADING = 7, 8.5
KEYWORD_SIZE = 10
NIGHT = (0.16, 0.2, 0.26)
ORNAMENTS = (
    ((38, 26, 571, 34), (11, 533, 8)),
    ((38, 708, 571, 712), (12, 533, 4)),
    ((586, 100, 600, 230), (13, 14, 130)),
    ((9, 100, 23, 230), (14, 14, 130)),
)
WORDS_PER_POINT = 0.4


def _names(node, found: set[str]) -> set[str]:
    """Every name the written content uses, so that nothing generated repeats one."""
    if isinstance(node, dict):
        for key, value in node.items():
            if key in {"name", "title", "h2", "h3", "h4", "h4b", "heading", "guild"} and isinstance(
                value, str
            ):
                found.add(value)
            _names(value, found)
    elif isinstance(node, list):
        for value in node:
            _names(value, found)
    return found


def fill_to(flow: Flow, shorts: list[str], page: int, more, tight: bool) -> None:
    """Generated blocks up to a page, and with `tight` down to the foot of it."""
    flow.bulk = True
    fresh = True
    while flow.number < page:
        for block in more(None, fresh):
            draw(flow, block, shorts)
        fresh = False
    while tight and (room := int((flow.space() - 120) * WORDS_PER_POINT)) > 12:
        for block in more(room, fresh):
            draw(flow, block, shorts)
        fresh = False
    flow.bulk = False
    if tight:
        flow.pad_to(page)


def plain_filler(bulk: Bulk, voice: str, size: int = 160, pictures: bool = False):
    """Sections of generated text under generated headings."""
    calls = 0

    def more(room: int | None, fresh: bool = False):
        nonlocal calls
        calls += 1
        if room is None and (fresh or calls % 5 == 1):
            yield {"h2": bulk.w.title()}
        level = 4 if room is not None else 3
        yield from bulk.section(min(room or size, size), voice, level, plain=room is not None or not pictures)

    return more


class Book:
    def __init__(self, game: dict, files: dict[str, dict], contents: list[Mark]) -> None:
        self.game, self.files, self.contents = game, files, contents
        self.shorts = [attribute["short"] for attribute in game["attributes"]]
        skills = [skill["label"] for skill in game["skills"]]
        self.keywords = game["keywords"] | files["extra"]["keywords"]
        writer = Writer(SEED, skills, game["conditions"])
        writer.reserve(_names(files, set()) | set(skills) | set(TITLES.values()))
        self.bulk = Bulk(writer, game | {"keywords": self.keywords})
        ornaments = tuple((rect, picture(*spec)) for rect, spec in ORNAMENTS)
        self.flow = Flow(pymupdf.open(), BOOK, offset=1, tabs=tuple(game["tabs"]), ornaments=ornaments)

    def draw(self, blocks: list[dict]) -> None:
        for block in blocks:
            draw(self.flow, block, self.shorts)

    def fill(self, page: int, more, tight: bool) -> None:
        fill_to(self.flow, self.shorts, page, more, tight)

    def plain(self, voice: str, size: int = 160):
        return plain_filler(self.bulk, voice, size)

    def front(self) -> None:
        flow = self.flow
        page = flow.new_page(furniture=False)
        page.draw_rect(page.rect, color=None, fill=NIGHT)
        page.insert_image((60, 380, 549, 640), stream=picture(5, 489, 260))
        flow.text(60, 300, self.game["name"].upper(), SANS_BOLD, 48, (1, 1, 1))
        flow.text(62, 330, "A game of lamps and tides", ITALIC, 14, (1, 1, 1))
        flow.text(62, 700, "Invented content for testing. Not a published game.", SERIF, BODY, (1, 1, 1))
        flow.new_page()
        flow.heading(2, "About This Book", mark=False)
        for text in (
            "This book is test data. The game, its rules, its places and its people were invented for the "
            "repository it belongs to, so that software can be tried on a book of real size.",
            "Most of the text was written by hand. The rest was produced by a program from lists of words, "
            "which is why some pages read strangely. The pictures were drawn by the same program.",
            "You may copy, change and share this book under the licence of the repository.",
        ):
            flow.paragraph(text)
        first, last = PAGES["contents"]
        flow.pad_to(first - 1)
        flow.new_page()
        flow.heading(2, "Contents", mark=False)
        for mark in self.contents:
            if mark.level <= 2 and not (mark.bulk and mark.level == 2):
                font = BOLD if mark.level == 1 else SERIF
                flow.gap(6 if mark.level == 1 else 0)
                row = f"{mark.title} ........ {mark.page - flow.offset}"
                flow.rows([row], font, 9, 11, 0 if mark.level == 1 else 10)
        flow.pad_to(last)
        first, last = PAGES["front"]
        flow.new_page()
        self.draw(self.files["extra"]["front"])
        self.fill(last, self.plain("lore"), tight=True)

    def chapter(self, number: int, parts: list[list[dict]]) -> None:
        flow = self.flow
        first, last = PAGES[number]
        flow.pad_to(first - 1)
        flow.new_page()
        flow.shift = 1
        flow.heading(1, TITLES[number])
        self.draw([{"banner": {"seed": 100 + number, "height": 130}}])
        more = filler(number, parts, last - first + 1, self.bulk)
        for index, segment in enumerate(parts, 1):
            self.draw(segment)
            quota = max(first, first + (last - first + 1) * index // len(parts) - 1)
            self.fill(quota, more, tight=index == len(parts))

    def vocabulary(self) -> None:
        """Attributes and skills stand on pages of their own, because the profile finds them by page."""
        flow, bulk = self.flow, self.bulk
        first, last = PAGES[4]
        flow.pad_to(first - 1)
        flow.new_page()
        flow.heading(1, TITLES[4])
        self.draw([{"banner": {"seed": 104, "height": 130}}])
        flow.paragraph(
            "Eight attributes say what a character is made of. Each has a rating from 1 to 8 and a short "
            "name that sheets and statblocks use."
        )
        flow.heading(2, "Attributes")
        for attribute in self.game["attributes"]:
            flow.heading(3, f"{attribute['label']} ({attribute['short']})")
            flow.paragraph(attribute["text"])
            flow.paragraph(bulk.w.paragraph(110, "rules"))
        self.fill(ATTRIBUTE_PAGES[1], self.plain("rules"), tight=True)
        flow.new_page()
        flow.heading(2, "Skills")
        flow.paragraph(
            "A skill is something you have practised. Each skill is tied to the attribute you roll it with."
        )
        for skill in self.game["skills"]:
            flow.heading(3, f"{skill['label']} ({skill['attribute']})")
            flow.paragraph(skill["text"])
            flow.paragraph(bulk.w.paragraph(70, "rules"))
        self.fill(last, self.plain("rules"), tight=True)

    def forms(self) -> None:
        flow = self.flow
        first, last = PAGES["forms"]
        flow.shift = 0
        flow.new_page()
        flow.heading(1, "Sheets")
        flow.heading(2, "Company Sheet", mark=False)
        flow.paragraph("Copy this page. The company keeps one between them.")
        for label in ("Company name", "Guild", "Tide", "Lamps kept", "Debts"):
            flow.gap(14)
            flow.rows([f"{label}: ____________________________"])
        attributes = [attribute["label"] for attribute in self.game["attributes"]]
        for title, labels in (
            ("Character Sheet", ("Name", "Calling", "Guild", "Home", "Tier", *attributes)),
            ("Character Sheet, Reverse", ("Talents", "Rites", "Kit", "Connections", "Vows", "Notes")),
        ):
            flow.new_page()
            flow.heading(2, title, mark=False)
            for label in labels:
                flow.gap(12)
                top = flow.y
                flow.page.draw_rect((flow.x, top, flow.x + flow.sheet.column_width, top + 30), width=0.5)
                flow.text(flow.x + 4, top + 10, label, SANS_BOLD, 7)
                flow.y = top + 30
        flow.pad_to(last)

    def keyword_list(self) -> None:
        flow = self.flow
        last = PAGES["keywords"][1]
        flow.new_page()
        flow.heading(1, "Keyword Roll")
        for name, meaning in sorted(self.keywords.items()):
            rows = wrap(meaning, flow.sheet.column_width, SERIF, KEYWORD_SIZE)
            flow.gap(8)
            flow.room((len(rows) + 1) * 13)
            flow.text(flow.x, flow.y + KEYWORD_SIZE, f"{name}:", BOLD, KEYWORD_SIZE)
            flow.y += 13
            flow.rows(rows, SERIF, KEYWORD_SIZE, 13)
        flow.pad_to(last)

    def index(self) -> None:
        """The written headings and a share of the generated ones, with the printed pages they stand on."""
        flow = self.flow
        marks = [mark for mark in flow.marks if mark.level >= 2 and mark.page - flow.offset > 0]
        written = [mark for mark in marks if not mark.bulk]
        generated = [mark for mark in marks if mark.bulk and mark.level <= 4]
        step = max(1, len(generated) // max(1, INDEX_TERMS - len({mark.title for mark in written})))
        found: dict[str, set[int]] = {}
        for mark in [*written, *generated[::step]]:
            found.setdefault(mark.title, set()).add(mark.page - flow.offset)
        last = PAGES["index"][1]
        flow.sheet = INDEX
        flow.new_page()
        flow.heading(1, "Index")
        letter = ""
        for title in sorted(found, key=str.casefold):
            if title[0].upper() != letter:
                letter = title[0].upper()
                flow.gap(5)
                flow.rows([letter], BOLD, INDEX_SIZE, INDEX_LEADING + 2)
            numbers = ", ".join(str(page) for page in sorted(found[title]))
            flow.rows([f"{title} ........ {numbers}"], SERIF, INDEX_SIZE, INDEX_LEADING)
        flow.pad_to(last)
        flow.sheet = BOOK

    def bookmarks(self) -> list[list]:
        toc, depth = [], 0
        parts = dict(PARTS)
        for mark in self.flow.marks:
            if mark.bulk and mark.level >= 4:
                continue
            if mark.level == 1 and mark.shift:
                number = next(n for n, title in TITLES.items() if title == mark.title)
                if number in parts:
                    toc.append([1, parts.pop(number), mark.page])
                    depth = 1
            depth = min(mark.level + mark.shift, depth + 1)
            toc.append([depth, mark.title, mark.page])
        return toc

    def build(self) -> pymupdf.Document:
        flow = self.flow
        self.front()
        parts = segments(self.files, self.bulk)
        for number in sorted(TITLES):
            if number == 4:
                self.vocabulary()
            else:
                self.chapter(number, parts[number])
        self.forms()
        self.keyword_list()
        self.index()
        flow.pad_to(LAST_PAGE - 1)
        page = flow.new_page(furniture=False)
        page.draw_rect(page.rect, color=None, fill=NIGHT)
        flow.doc.set_toc(self.bookmarks())
        return flow.doc


def build(game: dict, files: dict[str, dict]) -> pymupdf.Document:
    """Twice: the contents pages need the page of every heading, and those are known after a first run."""
    first = Book(game, files, [])
    first.build()
    return Book(game, files, first.flow.marks).build()
