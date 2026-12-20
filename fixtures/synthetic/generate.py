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
ITALIC, BULLET = "tiit", "zadb"
TAB_X = 575
BAND = ((0.88, 0.88, 0.89), (0.77, 0.78, 0.79))
HEADER_FILL, BANNER_FILL = (0.3, 0.3, 0.31), (0.43, 0.13, 0.14)


def new_page(doc, size=PORTRAIT, number=None):
    page = doc.new_page(width=size[0], height=size[1])
    if number is not None:
        page.insert_text((LEFT, 718), str(number), fontname=SANS_BOLD, fontsize=14)
        # Thumb tabs at the outer edge, the kind of furniture that must not reach the text.
        lines(page, TAB_X, 120, ["RULES", "GEAR", "FOES"], size=8, font=SANS_BOLD, leading=40)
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


def banded(page, x, y, title, header, rows, widths, sub_header=None):
    """A table without rulings: a title banner, a header band and alternating row fills."""
    height = 14

    def band(top, cells, fill, font, colour, size=height):
        cursor = x
        for cell, width in zip(cells, widths):
            page.draw_rect((cursor, top, cursor + width, top + size), color=None, fill=fill)
            if cell:
                page.insert_text((cursor + 3, top + 10), cell, fontname=font, fontsize=8, color=colour)
            cursor += width

    white = (1, 1, 1)
    page.draw_rect((x, y, x + sum(widths), y + height), color=None, fill=BANNER_FILL)
    page.insert_text((x + sum(widths) / 2 - 30, y + 10), title, fontname=BOLD, fontsize=10, color=white)
    y += height
    if sub_header:
        cursor = x
        for index, (cell, width) in enumerate(zip(header, widths)):
            if sub_header[index] is None:
                page.draw_rect((cursor, y, cursor + width, y + 2 * height), color=None, fill=HEADER_FILL)
                page.insert_text((cursor + 3, y + 18), cell, fontname=BOLD, fontsize=8, color=white)
            elif cell:
                span = width + widths[index + 1]
                page.draw_rect((cursor, y, cursor + span, y + height), color=None, fill=HEADER_FILL)
                page.insert_text((cursor + 30, y + 10), cell, fontname=BOLD, fontsize=8, color=white)
            if sub_header[index] is not None:
                page.draw_rect((cursor, y + height, cursor + width, y + 2 * height), color=None, fill=HEADER_FILL)
                page.insert_text(
                    (cursor + 3, y + height + 10), sub_header[index], fontname=BOLD, fontsize=8, color=white
                )
            cursor += width
        y += 2 * height
    else:
        band(y, header, HEADER_FILL, BOLD, white)
        y += height
    for index, cells in enumerate(rows):
        band(y, cells, BAND[index % 2], SERIF, (0, 0, 0))
        y += height
    return y


def boxout(page, x, top, bottom, title, *sentences):
    page.draw_rect((x - 10, top, x + COLUMN, bottom), color=(0, 0, 0), fill=(0.93, 0.93, 0.9))
    y = heading(page, x, top + 24, title, 18)
    lines(page, x, y, prose(*sentences, width=46))


def statblock(page, x, y, name="MARSH WIGHT"):
    page.draw_rect((x - 6, y, x + COLUMN, y + 14), color=None, fill=BANNER_FILL)
    page.insert_text((x + 80, y + 10), name, fontname=SANS_BOLD, fontsize=10, color=(1, 1, 1))
    page.draw_rect((x - 6, y + 18, x + COLUMN, y + 210), color=None, fill=(0.93, 0.93, 0.9))

    def row(top, cells, step, font=SERIF, start=0):
        for index, cell in enumerate(cells):
            page.insert_text((x + start + index * step, top), cell, fontname=font, fontsize=8)

    row(y + 32, ["TIER", "1", "2"], 40)
    row(y + 46, ["Keywords: UNDEAD, MARSH"], 0, BOLD)
    row(y + 62, ["MIG", "NIM", "GRT", "WIT", "NRV"], 40, BOLD)
    row(y + 74, ["4", "2", "5", "1", "3"], 40, start=4)
    row(y + 92, ["GUARD", "POISE", "VIGOUR"], 70, BOLD)
    row(y + 104, ["3", "9", "7"], 70, start=10)
    row(y + 124, ["ATTACKS"], 0, BOLD)
    row(y + 136, ["Rusted halberd: 5+2d, Reach"], 0)
    row(y + 156, ["ABILITIES"], 0, BOLD)
    row(y + 168, ["Cold Grip: a creature it hits takes 1 Daze."], 0)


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

    # Page 2: boxouts inside both columns, a section that runs on above one, and a wrapped heading.
    page = new_page(doc, number=2)
    y = heading(page, LEFT, 60, "Dread Tests", 19)
    lines(page, LEFT, y, prose("Make a Dread Test when you see what should not be.", *FILLER))
    boxout(page, LEFT, 300, 420, "Holding Nerve", "A warden may hold the line.", FILLER[0])
    lines(page, RIGHT, 60, ["The test goes on in the next column."])
    boxout(page, RIGHT, 90, 250, "Crowds (boxout)", "A crowd acts as one.", FILLER[0])
    y = heading(page, RIGHT, 300, "Spent")
    lines(page, RIGHT, y, prose("While Spent you cannot run.", *FILLER))
    y = heading(page, RIGHT, 500, "When The Lamp", 19)
    y = heading(page, RIGHT, y + 1, "Goes Out", 19)
    lines(page, RIGHT, y, ["Darkness falls on the cause-", "way, and every causeway waits."])

    # Page 3: weapons and armour tables, ruled and zebra striped.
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
    banded(page, LEFT, 200, "HAND ARMS", header, [
        ["Billhook", "5+2d", "0", "2", "Reach"],
        ["Cudgel", "3+1d", "0", "1", "Quiet"],
        ["Long knife", "4+1d", "0", "1", "Quiet, Parry"],
    ], widths)
    heading(page, LEFT, 320, "Thrown Weapons", 18)
    banded(page, LEFT, 340, "THROWN ARMS", ["NAME", "HARM", "REACH", "", "TRAITS"], [
        ["Javelin", "5+1d", "10", "20", "Quiet"],
        ["Bola", "2+1d", "8", "16", "Snare"],
    ], [150, 60, 60, 80, 180], sub_header=[None, None, "SHORT", "LONG", None])
    heading(page, LEFT, 460, "Armour", 18)
    y = banded(page, LEFT, 480, "ARMOUR", ["NAME", "WARD", "TRAITS"], [
        ["Oiled coat", "1", "Quiet"],
        ["Ring shirt", "2", "Loud"],
    ], [200, 80, 250])
    banded(page, LEFT, y, "HEAVY ARMOUR", ["NAME", "WARD", "TRAITS"], [["Lamp plate", "4", "Loud, Slow"]], [200, 80, 250])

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
        y = lines(page, LEFT, y, prose(f"Effect: {effect}")) + 18
    lines(page, LEFT, y, ["l"], size=8, font=BULLET)
    lines(page, LEFT + 14, y, ["A vow may be sworn once."])

    # Page 5: statblock, a boxed card under a name banner.
    page = new_page(doc, number=5)
    y = heading(page, LEFT, 60, "Marsh Wight", 19)
    lines(page, LEFT, y, prose("A drowned watchman that still walks the causeway."))
    statblock(page, LEFT, 130)

    # Page 6: keyword list. Page 7: index.
    page = new_page(doc, number=6)
    heading(page, LEFT, 60, "List of Keywords")
    y = 100
    for name, meaning in (
        ("MARSH", "Born of the drowned flats."),
        ("UNDEAD", "Has died once already."),
        ("WARDEN", "Sworn to keep the lamps."),
    ):
        page.insert_text((LEFT, y), f"{name}:", fontname=BOLD, fontsize=10)
        y = lines(page, LEFT + 80, y, [meaning], size=10)
        y = lines(page, LEFT, y, ["Kept in the causeway rolls."], size=10) + 10
    # A justified line delivers the words of a long name as separate fragments.
    page.insert_text((RIGHT, 100), "GUILD", fontname=BOLD, fontsize=10)
    page.insert_text((RIGHT + 60, 100), "OF LAMPS:", fontname=BOLD, fontsize=10)
    lines(page, RIGHT, 114, ["Traders in oil and wick."], size=10)
    page.insert_text((RIGHT, 144), "LAMPBORN:", fontname=BOLD, fontsize=10)
    lines(page, RIGHT, 158, ["Raised beneath the beacons."], size=10)

    page = new_page(doc, number=7)
    heading(page, LEFT, 60, "Index")
    y = lines(page, LEFT, 100, ["D", "Breather ........ 1", "Crowds ........ 2", "Daze ........ 1, 5"], size=9)
    y = lines(page, LEFT, y, ["Dread ........"], size=9, font=BOLD)
    y = lines(page, LEFT, y, ["The fear of what waits below."], size=8, font=ITALIC)
    y = lines(page, LEFT, y, ["Dread Tests ........ 1-2", "Lamplight Vow ........"], size=9)
    lines(page, LEFT, y, ["........ 4"], size=9)
    lines(page, RIGHT, 100, [
        "Lamp ........ See Lamplight Vow",
        "Marsh Wight ........ 3.",
        "5",
        "Second Wind ........ 4",
        "Spent ........ 2, 5,",
        "6",
        "Steady Breath ........ 1",
        "Weapons ........ 3",
    ], size=9)

    # Page 8: attributes, a skill and an archetype card.
    page = new_page(doc, number=8)
    y = 60
    for title, text in (
        ("Might (MIG)", "Raw strength of limb."),
        ("Nimbleness (NIM)", "Quickness of hand and foot."),
        ("Grit (GRT)", "Staying power."),
        ("Wit (WIT)", "Keenness of thought."),
        ("Nerve (NRV)", "Calm when the lamp gutters."),
        ("Climb (MIG)", "Going up walls when a Dread Test leaves you Spent."),
    ):
        y = heading(page, LEFT, y, title, 19)
        y = lines(page, LEFT, y, [text]) + 24
    heading(page, RIGHT, 60, "Lamp Keeper")
    lines(page, RIGHT, 260, prose("A keeper walks the causeway from dusk until the last lamp is out.", *FILLER))
    page.draw_rect((RIGHT - 6, 100, RIGHT + COLUMN, 240), color=None, fill=(0.93, 0.93, 0.9))
    lines(page, RIGHT, 116, ["TIER 1"], size=8)
    lines(page, RIGHT, 132, ["KEYWORDS: WARDEN, [GUILD]"], size=8)
    lines(page, RIGHT, 148, ["ATTRIBUTES: Might 3, Nerve 2"], size=8)
    lines(page, RIGHT, 164, ["SKILLS: Climb 1"], size=8)
    lines(page, RIGHT, 180, ["ARCHETYPE ABILITY: Night Watch", "You never sleep on the causeway."], size=8)
    lines(page, RIGHT, 212, ["WARGEAR: Cudgel"], size=8)

    # Page 9: the setting chapter, which a campaign may close to players.
    page = new_page(doc, number=9)
    y = heading(page, LEFT, 60, "The Saltmarsh", 19)
    y = lines(page, LEFT, y, prose("Seven beacons once ringed the saltmarsh. A Breather there is rare.")) + 30
    y = heading(page, LEFT, y, "Tollgate", 19)
    lines(page, LEFT, y, prose("The toll town stands on black piles above the tide."))

    # Page 10: a table of goals under the heading of each calling, one of them with a flawed grid.
    page = new_page(doc, number=10)
    widths = [60, 300]
    y = heading(page, LEFT, 60, "Lamp Warden", 19)
    table(page, LEFT, y + 6, ["d6 Roll", "Vow"], [
        [str(n), text] for n, text in enumerate(
            ["Light every lamp.", "Guard the ferry.", "Mend a rope.", "Warn a stranger.", "Hold the line.", "Walk alone."], 1
        )
    ], widths, ruled=True)
    y = heading(page, LEFT, 260, "Guild Runner", 19)
    table(page, LEFT, y + 6, ["d6 Roll", "Vow"], [
        [str(n), text] for n, text in enumerate(
            ["Deliver a letter.", "Beat the tide.", "Learn a name.", "Pay a debt.", "Carry a secret.", "Rest once."], 1
        )
    ], widths, ruled=True)
    y = heading(page, LEFT, 460, "Bell Ringer", 19)
    table(page, LEFT, y + 6, ["d6 Roll", "Vow"], [
        ["1", "Ring at dawn."], ["2", "Ring at dusk."], ["2", "Ring twice."],
    ], widths, ruled=True)
    y = heading(page, LEFT, 580, "Reed Cutter", 19)
    lines(page, LEFT, y, prose("Cutters work the shallows and keep their own counsel."))

    doc.set_toc([
        [1, "Rules", 1], [2, "DAZE", 1], [2, "STEADY BREATH", 1], [2, "BREATHER", 1],
        [2, "Dread Tests", 2], [2, "SPENT", 2], [1, "Wargear", 3], [1, "Talents", 4],
        [1, "Bestiary", 5], [1, "List of Keywords", 6], [1, "Index", 7], [1, "Characters", 8],
        [1, "Lands", 9], [2, "The Saltmarsh", 9], [2, "Tollgate", 9], [1, "Callings", 10],
    ])
    return doc


def picture(width, height, colour):
    """A figure on a transparent ground."""
    image = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, width, height), True)
    image.set_rect(image.irect, (0, 0, 0, 0))
    image.set_rect(pymupdf.IRect(width // 4, height // 8, 3 * width // 4, height), (*colour, 255))
    return image


def label(page, x, y, text, size=9, font=SANS_BOLD, colour=(0, 0, 0)):
    page.insert_text((x, y), text, fontname=font, fontsize=size, color=colour)


def cover(page, name, calling, home, keywords, heading_text, intro, quote):
    page.insert_image((0, 0, *LANDSCAPE), pixmap=picture(60, 40, (210, 200, 180)), keep_proportion=False)
    label(page, 60, 260, name.upper(), 27, BOLD)
    y = lines(page, 60, 290, [f"Calling: {calling}", f"Home: {home}"], size=8, font=SANS_BOLD, leading=13)
    for row, colour in keywords:
        label(page, 60, y, row, 8, colour=colour)
        y += 10
    label(page, 70, 362, heading_text.upper(), 16, colour=(0.55, 0.18, 0.16))
    y = lines(page, 60, 382, prose(intro, width=48), size=8.5, leading=13)
    lines(page, 90, y + 19, [quote.upper()], size=8.5)


def block(page, x, y, title, *paragraphs, bulleted=False):
    """An owner-only block: a heading, then paragraphs or bullet points."""
    label(page, x + 60 if x < 300 else x + 20, y, title, 16)
    y += 20
    for text in paragraphs:
        if bulleted:
            label(page, x, y, "l", 6, BULLET)
        y = lines(page, x + 14 if bulleted else x, y, prose(text, width=44), size=8, leading=10) + 8
    return y


def entry(page, y, name, text=None, cost=None):
    label(page, 956, y, name, 8.5, BOLD)
    y += 12
    if cost:
        label(page, 956, y, "Cost:", 8, BOLD)
        label(page, 980, y, cost, 8, SERIF)
        y += 11
    return lines(page, 956, y, prose(text, width=48), size=8, leading=10) + 10


def sheet(page, attributes, skills, pools):
    label(page, 440, 117, "ATTRIBUTES")
    for index, (short, value) in enumerate(zip(["MIG", "NIM", "GRT", "WIT", "NRV"], attributes)):
        label(page, 376 + 45 * index, 137, short, 8)
        label(page, 377 + 45 * index, 157, str(value), 15, BOLD)
    label(page, 452, 219, "SKILLS")
    grey = (0.43, 0.47, 0.48)
    for (name, short), x, y, value in zip(
        (("Climb", "MIG"), ("Listen", "WIT")), (352, 352), (243, 266), skills
    ):
        label(page, x, y, name, 7, SERIF)
        label(page, 414, y, short, 7, SERIF, grey)
        label(page, 445, y + 3, str(value), 13, BOLD)
    label(page, 476, 243, "Deep", 7, SERIF)
    label(page, 476, 251, "Lore", 7, SERIF)
    label(page, 536, 247, "WIT", 7, SERIF, grey)
    label(page, 569, 250, str(skills[2]), 13, BOLD)
    for name, value, at, value_at in pools:
        label(page, *at, name, 7)
        label(page, *value_at, str(value), 15, BOLD)


def gear(page, talents, weapons, other):
    label(page, 710, 384, "TALENTS & ABILITIES")
    lines(page, 632, 410, talents, size=9)
    label(page, 591, 486, "WARGEAR")
    label(page, 333, 509, "Weapons", 7)
    for index, name in enumerate(weapons):
        label(page, 333, 526 + 20 * index, name, 9, SERIF)
        label(page, 452, 526 + 20 * index, "4", 9, SERIF)
    label(page, 402, 598, "OTHER GEAR")
    lines(page, 332, 613, other, size=9, leading=12)
    label(page, 424, 708, "Standing", 7)


def character_sheets():
    doc = pymupdf.open()
    red = (0.43, 0.13, 0.14)
    black = (0, 0, 0)

    page = new_page(doc, LANDSCAPE)
    cover(
        page, "Wren Aldous", "Lamp Warden", "Saltmarsh Quay",
        [("Keywords: WARDEN, LAMPBORN", black), ("SEVENTH STAIR", red)],
        "A light in the fog",
        "Wren has walked the causeway since before the flood and knows which boards will hold.",
        "Keep the lamps lit",
    )
    page.insert_image((350, 120, 850, 780), pixmap=picture(600, 800, (40, 70, 90)), keep_proportion=False)

    page = new_page(doc, LANDSCAPE)
    block(page, 60, 37, "BACKGROUND", "Raised among the causeway lamps.")
    block(page, 60, 205, "CONNECTIONS", "Owes the ferrywoman a favour.", bulleted=True)
    block(page, 60, 470, "SECRETS", "Cannot swim and hides it.")
    block(page, 60, 636, "OBJECTIVES", "Relight the seventh beacon.", bulleted=True)
    block(page, 956, 50, "THE BRASS BELL", "It came from the drowned bell tower.")
    label(page, 973, 140, "ABILITIES AND TALENTS", 16)
    y = entry(page, 165, "Lamplight Vow", "Allies within 10 m gain +2 dice on Dread Tests.")
    y = entry(page, y, "Second Wind", "Remove all Daze.", cost="one Spark.")
    # A row of values in two columns, its first cell all bold.
    label(page, 956, y, "Gutter Sense", 8.5, BOLD)
    label(page, 956, y + 12, "DN: 5", 8.5, BOLD)
    label(page, 1064, y + 12, "Range:", 8.5, BOLD)
    label(page, 1096, y + 12, "10 m", 8.5, SERIF)
    lines(page, 956, y + 23, ["You notice when a flame is about to die."], size=8)
    label(page, 989, 560, "EQUIPMENT NOTES", 16)
    entry(page, 580, "Tin lantern", "It burns for one night.")
    sheet(
        page, [3, 4, 3, 2, 3], [4, 3, 5],
        [("SPARK", 2, (650, 121), (694, 190)), ("VIGOUR", 8, (676, 213), (715, 255)),
         ("EMBER", 3, (819, 679), (844, 704))],
    )
    gear(
        page, ["Lamplight Vow", "Second Wind", "Night Watch"], ["Billhook", "Hand crossbow"],
        ["Tin lantern of the Seventh Stair", "Chalk x 3", "Rope (twenty paces,", "tarred)"],
    )

    page = new_page(doc, LANDSCAPE)
    cover(
        page, "Osk Ferrow", "Guild Runner", "Tollgate",
        [("Keywords: WARDEN,", black), ("LAMPBORN", black)],
        "Quick on the boards",
        "Osk carries letters between the quays and is paid by the mile.",
        "Never wait for the tide",
    )

    page = new_page(doc, LANDSCAPE)
    block(page, 60, 37, "BACKGROUND", "Grew up sorting mail beside the causeway lamps.")
    block(page, 60, 205, "CONNECTIONS", "Owes the ferrywoman a favour.", bulleted=True)
    block(page, 60, 470, "SECRETS", "Cannot swim and hides it.")
    block(page, 956, 50, "THE BRASS BELL", "A token from the drowned bell tower.")
    label(page, 973, 140, "ABILITIES AND TALENTS", 16)
    entry(page, 165, "Second Wind", "Remove all Daze.", cost="one Spark.")
    label(page, 989, 420, "EQUIPMENT NOTES", 16)
    entry(page, 440, "Satchel", "Holds twenty letters.")
    y = block(page, 956, 620, "OBJECTIVES", "Relight the seventh beacon.", bulleted=True)
    # A justified line reaches the reader as separate words.
    label(page, 956, y, "l", 6, BULLET)
    for x, word in ((970, "Find"), (1015, "the"), (1070, "old"), (1125, "keeper.")):
        label(page, x, y, word, 8, SERIF)
    sheet(
        page, [2, 5, 2, 3, 2], [3, 5, 3],
        [("SPARK", 1, (650, 121), (694, 190)), ("VIGOUR", 6, (676, 213), (715, 255))],
    )
    gear(page, ["Second Wind"], ["Sling"], ["Satchel"])
    return doc


def handout():
    doc = pymupdf.open()
    page = new_page(doc)
    y = heading(page, LEFT, 60, "Critical Hits", 15)
    lines(page, LEFT, y, prose("The starter rules replace the critical table with this one."))
    table(page, LEFT, 110, ["ROLL", "EFFECT"], [["1-3", "Target takes 1 Daze"], ["4-6", "Target is Spent"]], [60, 190], ruled=True)
    y = heading(page, LEFT, 200, "Breather", 15)
    lines(page, LEFT, y, prose("Under the starter rules a Breather also removes one point of Dread."))
    return doc


def setting():
    doc = pymupdf.open()
    page = new_page(doc, number=1)
    y = heading(page, LEFT, 60, "Ferrywoman Ansa")
    y = lines(page, LEFT, y, prose("She rows the night crossing and counts every passenger twice.")) + 20
    y = heading(page, LEFT, y, "Her Price", 15)
    y = lines(page, LEFT, y, prose("A story she has not heard before.")) + 20
    y = heading(page, LEFT, y, "Reed Stalker")
    lines(page, LEFT, y, prose("It waits in the shallows until a lamp goes out."))
    boxout(page, RIGHT, 80, 200, "The Lantern Barge", "A flat hull that has not touched a quay in years.")

    page = new_page(doc, number=2)
    y = heading(page, LEFT, 60, "Tollgate")
    lines(page, LEFT, y, prose("The toll town stands on black piles above the tide."))
    return doc


def adventure():
    doc = pymupdf.open()
    scenes = (
        (
            "The Toll House",
            "Listen DN 3",
            "Marsh Wight x3",
            "If the party bargains, go to The Ferry. Otherwise go to The Causeway.",
        ),
        ("The Ferry", "Climb DN 2", "two Reed Stalkers wait in the shallows.", "Continue to The Seventh Beacon."),
        ("The Causeway", "Dread Test DN 3", "A Marsh Wight keeps watch.", "Continue to The Seventh Beacon."),
        ("The Seventh Beacon", "Climb DN 4", "Nothing stirs here.", "The adventure ends here."),
    )
    for number, (title, test, threats, after) in enumerate(scenes, start=1):
        page = new_page(doc, number=number)
        if number == 1:
            label(page, LEFT, 30, "The Drowned Causeway", 26, BOLD)
        y = heading(page, LEFT, 60, title)
        y = lines(page, LEFT, y, prose("Lamps gutter here and something moves below the boards.")) + 20
        y = heading(page, LEFT, y, "Tests", 15)
        y = lines(page, LEFT, y, [test]) + 20
        y = heading(page, LEFT, y, "Threats", 15)
        y = lines(page, LEFT, y, prose(threats)) + 20
        y = heading(page, LEFT, y, "What next", 15)
        lines(page, LEFT, y, prose(after))
        if number == 2:
            boxout(page, RIGHT, 80, 200, "The Ferry Keeper", "She knows who cut the seventh rope.")

    page = new_page(doc, number=len(scenes) + 1)
    statblock(page, LEFT, 60)
    statblock(page, LEFT, 320, "REED STALKER")
    return doc


if __name__ == "__main__":
    for filename, build in (
        ("rules-book.pdf", rules_book),
        ("character-sheets.pdf", character_sheets),
        ("handout.pdf", handout),
        ("adventure.pdf", adventure),
        ("setting.pdf", setting),
    ):
        build().save(OUT / filename, garbage=4, deflate=True, no_new_id=True)
        print(filename)
