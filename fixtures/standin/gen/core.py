"""Builds the core book: front matter, chapters, the company sheet, the keyword list and the index."""

import pymupdf

from .blocks import draw
from .page import BODY, BOLD, BOOK, ITALIC, SANS_BOLD, SERIF, Flow, wrap

INDEX_SIZE = 9
KEYWORD_SIZE = 10


def _vocabulary(flow: Flow, game: dict, block: dict, shorts: list[str]) -> bool:
    if "attributes" in block:
        for attribute in game["attributes"]:
            flow.heading(3, f"{attribute['label']} ({attribute['short']})")
            flow.paragraph(attribute["text"])
    elif "skills" in block:
        for skill in game["skills"]:
            flow.heading(3, f"{skill['label']} ({skill['attribute']})")
            flow.paragraph(skill["text"])
    else:
        return False
    return True


def _chapter(
    flow: Flow, game: dict, number: int, title: str, blocks: list[dict], pages: tuple[int, int]
) -> None:
    shorts = [attribute["short"] for attribute in game["attributes"]]
    flow.pad_to(pages[0] - 1)
    flow.new_page()
    flow.heading(1, title)
    for block in blocks:
        if not _vocabulary(flow, game, block, shorts):
            draw(flow, block, shorts)
    flow.pad_to(pages[1])


def _keyword_list(flow: Flow, keywords: dict[str, str], pages: tuple[int, int]) -> None:
    flow.pad_to(pages[0] - 1)
    flow.new_page()
    flow.heading(2, "Keyword Roll")
    for name, meaning in sorted(keywords.items()):
        rows = wrap(meaning, flow.sheet.column_width, SERIF, KEYWORD_SIZE)
        flow.gap(8)
        flow.room((len(rows) + 1) * 13)
        flow.text(flow.x, flow.y + KEYWORD_SIZE, f"{name}:", BOLD, KEYWORD_SIZE)
        flow.y += 13
        flow.rows(rows, SERIF, KEYWORD_SIZE, 13)
    flow.pad_to(pages[1])


def _index(flow: Flow, notes: dict[str, str], pages: tuple[int, int]) -> None:
    """Every marked heading with the printed pages it stands on."""
    found: dict[str, set[int]] = {}
    for mark in flow.marks:
        if mark.level >= 2 and mark.page - flow.offset > 0:
            found.setdefault(mark.title, set()).add(mark.page - flow.offset)
    flow.pad_to(pages[0] - 1)
    flow.new_page()
    flow.heading(2, "Index", mark=False)
    letter = ""
    for title in sorted(found, key=str.casefold):
        if title[0].upper() != letter:
            letter = title[0].upper()
            flow.gap(6)
            flow.rows([letter], BOLD, INDEX_SIZE, 12)
        numbers = ", ".join(str(page) for page in sorted(found[title]))
        flow.rows([f"{title} ........ {numbers}"], SERIF, INDEX_SIZE, 11)
        if title in notes:
            flow.rows([notes[title]], ITALIC, 8, 10)
    flow.pad_to(pages[1])


def _cover(flow: Flow, game: dict) -> None:
    page = flow.new_page(furniture=False)
    page.draw_rect(page.rect, color=None, fill=(0.16, 0.2, 0.26))
    flow.text(60, 300, game["name"].upper(), SANS_BOLD, 48, (1, 1, 1))
    flow.text(62, 330, "A game of lamps and tides", ITALIC, 14, (1, 1, 1))
    flow.text(62, 700, "Invented content for testing. Not a published game.", SERIF, BODY, (1, 1, 1))


def _company_sheet(flow: Flow, game: dict, page: int) -> None:
    flow.pad_to(page - 1)
    flow.new_page()
    flow.heading(2, "Company Sheet", mark=False)
    flow.paragraph("Copy this page. The company keeps one between them.")
    for label in ("Company name", "Guild", "Tide", "Lamps kept", "Debts"):
        flow.gap(14)
        flow.rows([f"{label}: ____________________________"])


def build(game: dict, content: dict, plan: dict) -> pymupdf.Document:
    """`plan` gives the pages of each part; `content` gives its blocks."""
    flow = Flow(pymupdf.open(), BOOK, offset=1, tabs=tuple(game["tabs"]))
    shorts = [attribute["short"] for attribute in game["attributes"]]
    _cover(flow, game)
    first, last = plan["front"]
    flow.pad_to(first - 1)
    flow.new_page()
    for block in content["front"]:
        draw(flow, block, shorts)
    flow.pad_to(last)
    for number, blocks in sorted(content["chapters"].items()):
        _chapter(flow, game, number, content["titles"][number], blocks, plan[number])
    _company_sheet(flow, game, plan["sheet"])
    _keyword_list(flow, content["keywords"], plan["keywords"])
    _index(flow, content.get("index_notes", {}), plan["index"])
    flow.pad_to(plan["back"] - 1)
    page = flow.new_page(furniture=False)
    page.draw_rect(page.rect, color=None, fill=(0.16, 0.2, 0.26))
    toc, depth = [], 0
    for mark in flow.marks:
        depth = min(mark.level, depth + 1)
        toc.append([depth, mark.title, mark.page])
    flow.doc.set_toc(toc)
    return flow.doc
