"""Builds synthetic PDFs that imitate rulebook layouts with invented content.

Run: python generate.py  (needs pymupdf). Output is written beside this file.
"""

from pathlib import Path

import pymupdf

OUT = Path(__file__).parent
PORTRAIT = (609, 765)
LANDSCAPE = (1219, 794)
LEFT, RIGHT, COLUMN = 38, 323, 248
SERIF, BOLD, SANS_BOLD = "tiro", "tibo", "hebo"


def new_page(doc, size=PORTRAIT, number=None):
    page = doc.new_page(width=size[0], height=size[1])
    if number is not None:
        page.insert_text((LEFT, 718), str(number), fontname=SANS_BOLD, fontsize=14)
    return page


def heading(page, x, y, text, size=22):
    page.insert_text((x, y), text.upper(), fontname=SANS_BOLD, fontsize=size)
    return y + size


def lines(page, x, y, rows, size=9.5, font=SERIF, leading=12):
    for row in rows:
        page.insert_text((x, y), row, fontname=font, fontsize=size)
        y += leading
    return y


def prose(*sentences, width=52):
    words, out, row = " ".join(sentences).split(), [], ""
    for word in words:
        if len(row) + len(word) + 1 > width:
            out.append(row)
            row = word
        else:
            row = f"{row} {word}".strip()
    return out + [row]


def table(page, x, y, header, rows, widths, ruled):
    height = 14
    for index, cells in enumerate([header, *rows]):
        top = y + index * height
        cursor = x
        if not ruled and index % 2 == 0:
            page.draw_rect((x, top, x + sum(widths), top + height), color=None, fill=(0.9, 0.9, 0.9))
        for cell, width in zip(cells, widths):
            if ruled:
                page.draw_rect((cursor, top, cursor + width, top + height), width=0.5)
            page.insert_text((cursor + 3, top + 10), cell, fontname=BOLD if index == 0 else SERIF, fontsize=8)
            cursor += width
    return y + (len(rows) + 1) * height


FILLER = (
    "When the ember of a creature gutters, the keeper of the lamp notes it on the sheet.",
    "A Daze lasts until the creature takes a Breather.",
    "Vigour returns after a night of rest, and Dread never returns on its own.",
)


def rules_book():
    doc = pymupdf.open()

    # Page 1: two columns, one section that continues from the left column into the right.
    page = new_page(doc, number=1)
    y = heading(page, LEFT, 60, "Daze")
    lines(page, LEFT, y, prose(*FILLER[:2], "A Daze that exceeds your Poise leaves you Spent."))
    y = heading(page, LEFT, 270, "Steady Breath")
    lines(page, LEFT, y, prose(*FILLER * 6)[:30])
    y = lines(page, RIGHT, 60, prose("The Breath continues here after the column break.", FILLER[2])) + 30
    y = heading(page, RIGHT, y, "Breather")
    lines(page, RIGHT, y, prose("A Breather removes Daze. It does not restore Vigour.", *FILLER))

    # Page 2: a boxout that must not be merged into the surrounding section.
    page = new_page(doc, number=2)
    y = heading(page, LEFT, 60, "Dread Tests", 19)
    lines(page, LEFT, y, prose("Make a Dread Test when you see what should not be.", *FILLER))
    page.draw_rect((RIGHT - 10, 90, RIGHT + COLUMN, 250), color=(0, 0, 0), fill=(0.93, 0.93, 0.9))
    y = heading(page, RIGHT, 114, "Crowds (boxout)", 18)
    lines(page, RIGHT, y, prose("A crowd acts as one.", FILLER[0], width=46))
    y = heading(page, RIGHT, 300, "Spent")
    lines(page, RIGHT, y, prose("While Spent you cannot run.", *FILLER))

    # Page 3: weapons tables, one ruled and one zebra striped.
    page = new_page(doc, number=3)
    heading(page, LEFT, 60, "Ranged Weapons", 18)
    header = ["NAME", "HARM", "PIERCE", "REACH", "TRAITS"]
    widths = [150, 60, 60, 80, 180]
    table(page, LEFT, 80, header, [
        ["Sling", "3+1d", "0", "8/16/24", "Quiet"],
        ["Hand crossbow", "6+1d", "-1", "12/24/36", "Reload"],
        ["Fire pot", "8+2d", "0", "6/12/18", "Burst (3), Fire"],
    ], widths, ruled=True)
    heading(page, LEFT, 180, "Close Weapons", 18)
    table(page, LEFT, 200, header, [
        ["Billhook", "5+2d", "0", "2", "Reach"],
        ["Cudgel", "3+1d", "0", "1", "Quiet"],
        ["Long knife", "4+1d", "0", "1", "Quiet, Parry"],
    ], widths, ruled=False)

    # Page 4: talent entries in a self-defined format.
    page = new_page(doc, number=4)
    y = heading(page, LEFT, 60, "Talent Format", 19)
    y = lines(page, LEFT, y, ["NAME (cost)", "Requirements, then effect."]) + 20
    for name, cost, needs, effect in (
        ("Lamplight Vow", 30, "Keyword: WARDEN", "Allies within 10 m gain +2 dice on Dread Tests."),
        ("Second Wind", 20, "Rank 2", "Spend 1 Spark to remove all Daze."),
    ):
        y = lines(page, LEFT, y, [f"{name.upper()} ({cost} XP)"], size=12, font=BOLD, leading=16)
        y = lines(page, LEFT, y, [needs], font=BOLD)
        y = lines(page, LEFT, y, prose(effect)) + 18

    # Page 5: statblock.
    page = new_page(doc, number=5)
    y = heading(page, LEFT, 60, "Marsh Wight", 19)
    y = lines(page, LEFT, y, prose("A drowned watchman that still walks the causeway."))
    table(page, LEFT, y + 6, ["MIG", "NIM", "GRT", "WIT", "NRV"], [["4", "2", "5", "1", "3"]], [34] * 5, ruled=True)
    lines(page, LEFT, y + 56, [
        "Keywords: UNDEAD, MARSH", "Guard: 3   Poise: 9   Vigour: 7",
        "ATTACKS", "Rusted halberd: 5+2d, Reach",
        "ABILITIES", "Cold Grip: a creature it hits takes 1 Daze.",
    ])

    # Page 6: keyword list. Page 7: index.
    page = new_page(doc, number=6)
    heading(page, LEFT, 60, "List of Keywords")
    lines(page, LEFT, 100, ["MARSH", "UNDEAD", "WARDEN", "GUILD", "LAMPBORN"], size=10, font=BOLD, leading=14)
    page = new_page(doc, number=7)
    heading(page, LEFT, 60, "Index")
    lines(page, LEFT, 100, ["Breather, 1", "Crowds, 2", "Daze, 1, 5", "Dread Tests, 2", "Lamplight Vow, 4"])
    lines(page, RIGHT, 100, ["Marsh Wight, 5", "Second Wind, 4", "Spent, 2", "Steady Breath, 1", "Weapons, 3"])

    doc.set_toc([
        [1, "Rules", 1], [2, "DAZE", 1], [2, "STEADY BREATH", 1], [2, "BREATHER", 1],
        [2, "Dread Tests", 2], [2, "SPENT", 2], [1, "Wargear", 3], [1, "Talents", 4],
        [1, "Bestiary", 5], [1, "List of Keywords", 6], [1, "Index", 7],
    ])
    return doc


def character_sheets():
    doc = pymupdf.open()
    for name, calling, vigour, spark in (("Wren Aldous", "Lamp Warden", 8, 2), ("Osk Ferrow", "Guild Runner", 6, 1)):
        cover = new_page(doc, LANDSCAPE)
        cover.insert_text((60, 120), name, fontname=BOLD, fontsize=36)
        lines(cover, 60, 290, [f"ARCHETYPE: {calling}", "KEYWORDS: WARDEN, LAMPBORN"], size=8, font=SANS_BOLD, leading=26)

        sheet = new_page(doc, LANDSCAPE)
        for y, label, text in (
            (40, "BACKGROUND", "Raised among the causeway lamps."),
            (208, "CONNECTIONS", "Owes the ferrywoman a favour."),
            (472, "SECRETS", "Cannot swim and hides it."),
            (640, "OBJECTIVES", "Relight the seventh beacon."),
        ):
            sheet.insert_text((110, y), label, fontname=SANS_BOLD, fontsize=16)
            lines(sheet, 40, y + 22, prose(text, width=48))
        sheet.insert_text((440, 115), "ATTRIBUTES", fontname=SANS_BOLD, fontsize=9)
        table(sheet, 320, 125, ["MIG", "NIM", "GRT", "WIT", "NRV"], [["3", "4", "3", "2", "3"]], [50] * 5, ruled=True)
        sheet.insert_text((450, 216), "SKILLS", fontname=SANS_BOLD, fontsize=9)
        table(sheet, 320, 226, ["SKILL", "ATTR", "RATING"], [["Climb", "MIG", "4"], ["Listen", "WIT", "3"]], [150, 60, 60], ruled=True)
        for x, label, value in ((650, "SPARK", spark), (675, "VIGOUR", vigour), (812, "DAZE", 7)):
            y = 111 if label == "SPARK" else 204
            sheet.insert_text((x, y), label, fontname=SANS_BOLD, fontsize=7)
            sheet.insert_text((x, y + 18), str(value), fontname=BOLD, fontsize=14)
        sheet.insert_text((591, 480), "WARGEAR", fontname=SANS_BOLD, fontsize=9)
        lines(sheet, 591, 496, ["Billhook", "Hand crossbow", "Tin lantern of the Seventh Stair"])
        sheet.insert_text((900, 480), "TALENTS", fontname=SANS_BOLD, fontsize=9)
        lines(sheet, 900, 496, ["Lamplight Vow", "Allies within 10 m gain +2 dice", "on Dread Tests."])
    return doc


def handout():
    doc = pymupdf.open()
    page = new_page(doc)
    y = heading(page, LEFT, 60, "Critical Hits", 15)
    lines(page, LEFT, y, prose("The starter rules replace the critical table with this one."))
    table(page, LEFT, 110, ["ROLL", "EFFECT"], [["1-3", "Target takes 1 Daze"], ["4-6", "Target is Spent"]], [60, 190], ruled=True)
    return doc


def adventure():
    doc = pymupdf.open()
    scenes = (
        ("The Toll House", "Listen DN 3", "If the party bargains, go to The Ferry. Otherwise go to The Causeway."),
        ("The Ferry", "Climb DN 2", "Continue to The Seventh Beacon."),
        ("The Causeway", "Dread Test DN 3", "Continue to The Seventh Beacon."),
        ("The Seventh Beacon", "Climb DN 4", "The adventure ends here."),
    )
    for number, (title, test, after) in enumerate(scenes, start=1):
        page = new_page(doc, number=number)
        y = heading(page, LEFT, 60, title)
        y = lines(page, LEFT, y, prose("Lamps gutter here and something moves below the boards.")) + 20
        y = heading(page, LEFT, y, "Tests", 15)
        y = lines(page, LEFT, y, [test]) + 20
        y = heading(page, LEFT, y, "Threats", 15)
        y = lines(page, LEFT, y, ["Marsh Wight x3"]) + 20
        y = heading(page, LEFT, y, "What next", 15)
        lines(page, LEFT, y, prose(after))
    return doc


if __name__ == "__main__":
    for filename, build in (
        ("rules-book.pdf", rules_book),
        ("character-sheets.pdf", character_sheets),
        ("handout.pdf", handout),
        ("adventure.pdf", adventure),
    ):
        build().save(OUT / filename, garbage=4, deflate=True, no_new_id=True)
        print(filename)
