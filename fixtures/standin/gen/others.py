"""Builds the smaller books: the adventure, the setting guide and the handouts."""

import re

import pymupdf

from .blocks import draw, draw_all, threat
from .bulk import Bulk
from .core import NIGHT, SEED, fill_to, plain_filler
from .page import BODY, BOLD, ITALIC, SANS_BOLD, SERIF, TALL, Flow
from .pictures import picture
from .words import Writer

TITLE = (BOLD, 30)
GUIDE_CHAPTER = (SANS_BOLD, 34)
ORNAMENTS = (
    ((38, 26, 571, 34), (21, 533, 8)),
    ((38, 760, 571, 764), (22, 533, 4)),
    ((586, 100, 600, 230), (23, 14, 130)),
    ((9, 100, 23, 230), (24, 14, 130)),
)
ADVENTURE_SCENES = (3, 43)
ADVENTURE_PAGES = 48
GUIDE_CHAPTERS = (3, 64)
GUIDE_PAGES = 65
HANDOUT_PAGES = 4


def _book(game: dict, files: dict[str, dict], seed: int, first_picture: int) -> tuple[Flow, Bulk, list[str]]:
    from .core import _names

    skills = [skill["label"] for skill in game["skills"]]
    writer = Writer(seed, skills, game["conditions"])
    writer.reserve(_names(files, set()) | set(skills))
    bulk = Bulk(writer, game | {"keywords": game["keywords"] | files["extra"]["keywords"]}, first_picture)
    ornaments = tuple((rect, picture(*spec)) for rect, spec in ORNAMENTS)
    flow = Flow(pymupdf.open(), TALL, ornaments=ornaments)
    return flow, bulk, [attribute["short"] for attribute in game["attributes"]]


def _cover(flow: Flow, title: str, line: str, seed: int, style: tuple[str, float] = TITLE) -> None:
    page = flow.new_page(furniture=False)
    page.draw_rect(page.rect, color=None, fill=NIGHT)
    page.insert_image((60, 400, 549, 680), stream=picture(seed, 489, 280))
    flow.text(60, 300, title, *style, (1, 1, 1))
    flow.text(62, 330, line, ITALIC, 14, (1, 1, 1))
    flow.text(62, 740, "Invented content for testing. Not a published game.", SERIF, BODY, (1, 1, 1))


def _back(flow: Flow, last: int) -> None:
    flow.pad_to(last - 1)
    page = flow.new_page(furniture=False)
    page.draw_rect(page.rect, color=None, fill=NIGHT)


def _lower(blocks: list[dict]) -> list[dict]:
    """The same blocks one heading level down, so that they stand under a heading of the book."""
    step = {"h2": "h3", "h3": "h4"}
    return [{step.get(key, key): value for key, value in block.items()} for block in blocks]


def _under(more):
    """Generated sections stand under the written heading before them, one level down."""

    def lower(room: int | None, fresh: bool = False):
        for block in more(room, False):
            yield {("h3" if key == "h2" else key): value for key, value in block.items()}

    return lower


def adventure(game: dict, files: dict[str, dict]) -> pymupdf.Document:
    data = files["adventure"]
    flow, bulk, shorts = _book(game, files, SEED + 1, 3000)
    more = _under(plain_filler(bulk, "story", 150, pictures=True))

    def show(blocks: list[dict]) -> None:
        draw_all(flow, blocks, shorts)

    _cover(flow, data["title"], "An adventure for a new company", 31)
    flow.new_page()
    flow.heading(2, "Before You Begin", mark=False)
    for text in data["intro"]:
        flow.paragraph(text)
    first, last = ADVENTURE_SCENES
    flow.pad_to(first - 1)
    flow.new_page()
    parts = [
        [{"h2": "Background"}, *_lower(data["background"])],
        *(_scene(scene) for scene in data["scenes"]),
        [{"h2": "Aftermath"}, *_lower(data["aftermath"])],
    ]
    for index, part in enumerate(parts, 1):
        if flow.column or flow.y > flow.band:
            flow.new_page()
        show(part[:1])
        if index > 1:
            show([{"picture": {"seed": 3900 + index, "height": 150}}])
        show(part[1:])
        quota = max(first, first + (last - first + 1) * index // len(parts) - 1)
        fill_to(flow, shorts, quota, more, tight=True)
    used = {re.sub(r"\s*x\d+$", "", name) for scene in data["scenes"] for name in scene["foes"]}
    foes = [foe for group in files["foes"]["groups"] for foe in group["entries"] if foe["name"] in used]
    flow.new_page()
    flow.heading(2, "People and Foes", mark=False)
    for card in [*data["people"], *foes]:
        threat(flow, card, shorts)
    _back(flow, ADVENTURE_PAGES)
    return flow.doc


def _scene(scene: dict) -> list[dict]:
    blocks = [
        {"h2": scene["title"]},
        {"aloud": scene["read_aloud"]},
        *({"p": text} for text in scene["text"]),
    ]
    blocks += [{"h4": f"Tests in {scene['title']}"}, {"bullets": scene["tests"]}]
    if scene["foes"]:
        blocks += [
            {"h4": f"Foes in {scene['title']}"},
            {"p": "Here the company may meet: " + ", ".join(scene["foes"]) + "."},
        ]
    if scene.get("box"):
        blocks.append({"box": scene["box"]})
    return [*blocks, {"h4": f"After {scene['title']}"}, {"p": scene["next"]}]


def guide(game: dict, files: dict[str, dict]) -> pymupdf.Document:
    chapters = files["setting"]["guide"]
    groups = files["foes"]["groups"]
    flow, bulk, shorts = _book(game, files, SEED + 2, 5000)
    more = _under(plain_filler(bulk, "lore", 170, pictures=True))
    _cover(
        flow, "The Saltmarsh Guide", "Places, customs and people of the drowned country", 51, GUIDE_CHAPTER
    )
    flow.new_page()
    flow.heading(2, "In This Guide", mark=False)
    for chapter in chapters:
        flow.rows([chapter["title"]], BOLD, 10, 16)
        flow.rows([entry["title"] for entry in chapter["entries"]], SERIF, 9, 12, 10)
    first, last = GUIDE_CHAPTERS
    pages = last - first + 1
    for number, chapter in enumerate(chapters):
        start = first + pages * number // len(chapters)
        end = first + pages * (number + 1) // len(chapters) - 1
        flow.pad_to(start - 1)
        flow.new_page()
        flow.heading(1, chapter["title"], style=GUIDE_CHAPTER)
        draw(flow, {"banner": {"seed": 5900 + number, "height": 150}}, shorts)
        for text in chapter["intro"]:
            flow.paragraph(text)
        entries = chapter["entries"]
        for index, entry in enumerate(entries, 1):
            flow.heading(2, entry["title"])
            for text in entry["text"]:
                flow.paragraph(text)
            if index == 3:
                flow.heading(3, f"Met in {chapter['title'].removeprefix('The ')}")
                threat(flow, groups[number % len(groups)]["entries"][number], shorts, level=4)
            quota = start + (end - start + 1) * index // len(entries) - 1
            fill_to(flow, shorts, max(start, quota), more, tight=index == len(entries))
    _back(flow, GUIDE_PAGES)
    toc, depth, deep, entry = [], 0, 0, 0
    for mark in flow.marks:
        if mark.level > 3 or (mark.bulk and mark.level < 3):
            continue
        entry = 0 if mark.level == 1 else entry + (mark.level == 2)
        deep = deep + 1 if mark.level == 3 else 0
        if deep > (2 if entry <= 2 else 1):
            continue
        depth = min(mark.level, depth + 1)
        toc.append([depth, mark.title, mark.page])
    flow.doc.set_toc(toc)
    return flow.doc


def handouts(game: dict, files: dict[str, dict]) -> pymupdf.Document:
    data = files["variant"]
    flow, bulk, shorts = _book(game, files, SEED + 3, 7000)
    flow.new_page()
    flow.heading(2, data["title"])
    blocks = _lower(data["blocks"])
    for number, block in enumerate(blocks):
        flow.hold = (
            any("table" in later for later in blocks[number + 1 : number + 3]) and "table" not in block
        )
        draw(flow, block, shorts)
        flow.hold = False
        if "h3" in block or "h4" in block:
            box = (flow.x - 18, flow.y - 22, flow.x - 4, flow.y - 8)
            flow.page.insert_image(box, stream=picture(7100 + number, 14, 14))
    fill_to(flow, shorts, HANDOUT_PAGES, plain_filler(bulk, "rules", 110), tight=True)
    return flow.doc
