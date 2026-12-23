"""Builds the premade characters: a landscape cover page and a sheet page for each."""

import pymupdf

from .core import NIGHT
from .page import BOLD, BULLET, ITALIC, SANS_BOLD, SERIF, width_of, wrap
from .pictures import picture

SIZE = (1219, 794)
LEFT, RIGHT, COLUMN = 44, 944, 250
PAPER = (0.95, 0.94, 0.9)
RED = (0.43, 0.13, 0.14)
GREY = (0.43, 0.47, 0.48)
HEADING, ENTRY, SMALL = 16, 8.5, 8
POOLS = {"spark": (650, 262), "vigour": (780, 262), "daze": (650, 332), "ember": (780, 332)}
VALUES = {"guard": 650, "poise": 740, "pace": 830}


REMINDERS = (
    "To make a test, roll as many dice as the attribute and the skill together. Each die that shows 4 or "
    "more is a light. You need as many lights as the Mark.",
    "When you are hurt, mark lost Vigour with a slash. When you are shaken, chilled or struck, mark Daze "
    "with a cross. More Daze than your Poise leaves you Spent.",
    "A Steady Breath removes 1 Daze. A Breather by a fire removes all of it. A night of rest brings Vigour "
    "back. Spark returns when the next session begins.",
    "Keep one vow in a session and gain 1 Spark. Tell the Keeper which vow you are working on.",
    "The company shares Tide. Anyone may add to it and anyone may draw from it, and it never holds more "
    "than 6. Ask before you take the last of it.",
)


class Page:
    def __init__(self, doc: pymupdf.Document) -> None:
        self.page = doc.new_page(width=SIZE[0], height=SIZE[1])
        self.page.draw_rect(self.page.rect, color=None, fill=PAPER)

    def text(
        self, x: float, y: float, text: str, font: str = SERIF, size: float = SMALL, colour=(0, 0, 0)
    ) -> None:
        self.page.insert_text((x, y), text, fontname=font, fontsize=size, color=colour)

    def lines(
        self, x: float, y: float, text: str, width: float = COLUMN, size: float = SMALL, lead: float = 10.5
    ) -> float:
        for row in wrap(text, width, SERIF, size):
            self.text(x, y, row, SERIF, size)
            y += lead
        return y

    def block(self, x: float, y: float, title: str, texts: list[str], bulleted: bool = False) -> float:
        """An owner-only block: a heading, then paragraphs or bullet points."""
        self.text(x, y, title.upper(), SANS_BOLD, HEADING, RED)
        y += 20
        for text in texts:
            if bulleted:
                self.text(x, y, "l", BULLET, 6)
            y = self.lines(x + 12 if bulleted else x, y, text, COLUMN - 12 if bulleted else COLUMN) + 9
        return y + 12

    def entry(self, y: float, name: str, text: str) -> float:
        self.text(RIGHT, y, name, BOLD, ENTRY)
        return self.lines(RIGHT, y + 12, text) + 8


def _cover(doc: pymupdf.Document, hero: dict, number: int, extra: dict[str, list[str]]) -> None:
    page = Page(doc)
    page.page.insert_image((340, 96, 900, 756), stream=picture(9000 + number, 560, 660))
    page.page.draw_rect((0, 0, SIZE[0], 60), color=None, fill=NIGHT)
    page.text(LEFT, 250, hero["name"], BOLD, 26)
    rows = [
        f"Calling: {hero['calling']}",
        f"Guild: {hero['guild']}",
        f"Home: {hero['home']}",
        f"Tier: {hero['tier']}",
        f"Keywords: {', '.join(keyword for keyword in hero['keywords'] if keyword != '[GUILD]')}",
    ]
    for index, row in enumerate(rows):
        page.text(LEFT, 282 + 12 * index, row, SANS_BOLD, SMALL)
    page.text(LEFT, 372, hero["heading"], SANS_BOLD, HEADING, RED)
    y = page.lines(LEFT, 394, hero["intro"], 260, 8.5, 13)
    page.text(LEFT + 20, y + 22, hero["quote"], ITALIC, 9)
    y = 110
    for title, paragraphs in ((hero["guild"], extra["guild"]), (hero["calling"], extra["calling"])):
        page.text(RIGHT, y, title, SANS_BOLD, 12, RED)
        y += 18
        for text in paragraphs:
            y = page.lines(RIGHT, y, text, COLUMN, 8.5, 12) + 8
        y += 14
    for index in range(10):
        page.page.insert_image((LEFT + 26 * index, 80, LEFT + 26 * index + 12, 92), stream=picture(8, 12, 12))
    page.text(960, 760, "Invented content for testing.", ITALIC, SMALL, GREY)


def _sheet(doc: pymupdf.Document, hero: dict, game: dict, texts: dict[str, str]) -> None:
    page = Page(doc)
    dot = picture(9, 8, 8)

    def mark(x: float, y: float) -> None:
        page.page.insert_image((x - 11, y - 7, x - 3, y + 1), stream=dot)

    y = page.block(LEFT, 52, "Background", [hero["background"]])
    y = page.block(LEFT, y, "Connections", hero["connections"], bulleted=True)
    y = page.block(LEFT, y, "Secrets", hero["secrets"], bulleted=True)
    page.block(LEFT, y, "Vows", hero["vows"], bulleted=True)

    keepsake = hero["keepsake"]
    y = page.block(RIGHT, 52, keepsake["title"], keepsake["text"])
    page.text(RIGHT, y, "ABILITIES AND TALENTS", SANS_BOLD, HEADING, RED)
    y += 22
    for name in [*hero["talents"], *hero["rites"], texts["ability"]]:
        y = page.entry(y, name, texts[name])
    page.text(RIGHT, y + 14, "KIT NOTES", SANS_BOLD, HEADING, RED)
    y += 36
    for name in [name for name in hero["gear"] if name in texts]:
        y = page.entry(y, name, texts[name])

    page.text(590, 96, "ATTRIBUTES", SANS_BOLD, 9)
    for index, attribute in enumerate(game["attributes"]):
        x = 356 + 68 * index
        mark(x, 130)
        page.text(x, 130, attribute["short"], SANS_BOLD, SMALL)
        value = str(hero["attributes"][attribute["label"]])
        page.text(x + width_of(attribute["short"], SANS_BOLD, SMALL) / 2 - 4, 156, value, BOLD, 15)
    for key, x in VALUES.items():
        mark(x, 196)
        page.text(x, 196, key.upper(), SANS_BOLD, 7)
        page.text(x + 8, 222, str(hero["values"][key]), BOLD, 15)
    page.text(452, 236, "SKILLS", SANS_BOLD, 9)
    for index, skill in enumerate(game["skills"]):
        x, top = (352, 476)[index % 2], 256 + 23 * (index // 2)
        mark(x, top)
        page.text(x, top, skill["label"], SERIF, 7)
        page.text(x + 62, top, skill["attribute"], SERIF, 7, GREY)
        page.text(x + 93, top + 3, str(hero["skills"].get(skill["label"], 0)), BOLD, 13)
    for key, (x, top) in POOLS.items():
        value = hero["pools"].get(key)
        if value is not None:
            mark(x, top)
            page.text(x, top, key.upper(), SANS_BOLD, 7)
            page.text(x + 40, top + 24, str(value), BOLD, 15)
    page.text(650, 396, "TALENTS AND RITES", SANS_BOLD, 9)
    for index, name in enumerate([*hero["talents"], *hero["rites"], texts["ability"]]):
        page.text(650, 416 + 12 * index, name, SERIF, 9)
    page.text(352, 516, "WEAPONS", SANS_BOLD, 7)
    for index, name in enumerate(hero["weapons"]):
        page.text(352, 534 + 14 * index, name, SERIF, 9)
    page.text(352, 616, "OTHER KIT", SANS_BOLD, 7)
    for index, name in enumerate(hero["gear"]):
        page.text(352, 634 + 14 * index, name, SERIF, 9)
    page.text(650, 536, "AT THE TABLE", SANS_BOLD, 9)
    y = 554
    for text in REMINDERS:
        y = page.lines(650, y, text, 250) + 6


def premade(game: dict, files: dict[str, dict]) -> pymupdf.Document:
    texts = {t["name"]: t["effect"] for group in files["talents"]["groups"] for t in group["entries"]}
    texts |= {r["name"]: r["effect"] for group in files["rites"]["groups"] for r in group["entries"]}
    texts |= {
        g["name"]: f"{g['text']} {g.get('effect', '')}".strip()
        for group in files["kit"]["gear"]
        for g in group["entries"]
    }
    callings = {calling["name"]: calling for calling in files["callings"]["callings"]}
    guilds = {
        guild["name"]: [*guild["text"][:3], *(block["p"] for block in guild["sections"][:2] if "p" in block)]
        for guild in files["guilds"]["guilds"]
    }
    doc = pymupdf.open()
    for number, hero in enumerate(files["characters"]["characters"]):
        calling = callings[hero["calling"]]
        ability = calling["ability"]
        _cover(doc, hero, number, {"guild": guilds[hero["guild"]], "calling": calling["text"]})
        _sheet(doc, hero, game, texts | {"ability": ability["name"], ability["name"]: ability["text"]})
    return doc
