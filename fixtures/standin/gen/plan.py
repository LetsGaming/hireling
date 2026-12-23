"""Which pages each part of the core book takes, and how much each chapter holds."""

PAGES: dict[str | int, tuple[int, int]] = {
    "contents": (3, 5),
    "front": (6, 15),
    1: (16, 44),
    2: (45, 86),
    3: (87, 118),
    4: (119, 130),
    5: (131, 150),
    6: (151, 158),
    7: (159, 176),
    8: (177, 206),
    9: (207, 252),
    10: (253, 294),
    11: (295, 314),
    12: (315, 324),
    13: (325, 374),
    "forms": (375, 377),
    "keywords": (378, 380),
    "index": (381, 384),
}
LAST_PAGE = 385
ATTRIBUTE_PAGES = (119, 123)
TITLES = {
    1: "Making a Character",
    2: "Guilds",
    3: "Callings",
    4: "Attributes and Skills",
    5: "Talents",
    6: "Growth",
    7: "Rules",
    8: "Conflict",
    9: "Kit",
    10: "Lamp Rites",
    11: "The Saltmarsh",
    12: "The Keeper",
    13: "Foes",
}
PARTS = {
    1: "Part One: Lampfolk",
    7: "Part Two: The Game",
    11: "Part Three: The Marsh",
    12: "Part Four: The Keeper",
}
VOICES = {12: "advice", 2: "lore", 3: "lore", 9: "lore", 11: "lore", 13: "lore"}
# Rule entries a chapter should come to, written and generated together.
ENTRIES = {1: 100, 2: 75, 3: 36, 4: 35, 5: 100, 6: 30, 7: 60, 8: 170, 9: 310, 10: 155, 11: 40, 12: 34, 13: 95}
WORDS_PER_PAGE = 580
INDEX_TERMS = 640
TABLE_ROWS = {"ranged": 38, "close": 38, "armour": 24}
