"""Draws one content block. A block is a mapping with a single key that names its kind."""

from .page import (
    ALTERNATIVE,
    BANNER,
    BOLD,
    BOX_TITLE,
    INK,
    ITALIC,
    LEADING,
    PAPER,
    ROW,
    SANS_BOLD,
    SERIF,
    SHADE,
    SMALL,
    Flow,
    Mark,
    banded,
    grid,
    width_of,
    wrap,
)
from .pictures import picture

CARD_LEADING = 11


def _fields(flow: Flow, fields: list[tuple[str, str | None]]) -> None:
    """Labelled lines of an entry template, each starting a line of its own."""
    for label, value in fields:
        if value is not None:
            flow.rows(wrap(f"{label} {value}", flow.sheet.column_width))


def _entry(flow: Flow, name: str, fields: list[tuple[str, str | None]], text: str | None = None) -> None:
    flow.heading(5, name)
    if text:
        flow.rows(wrap(text, flow.sheet.column_width))
    _fields(flow, fields)


def talent(flow: Flow, data: dict) -> None:
    _entry(
        flow,
        data["name"],
        [("Cost:", f"{data['cost']} XP"), ("Needs:", data.get("needs")), ("Effect:", data["effect"])],
    )


def rite(flow: Flow, data: dict) -> None:
    _entry(
        flow,
        data["name"],
        [
            ("Cost:", f"{data['cost']} XP"),
            ("Mark:", str(data["mark"])),
            ("Kindling:", data["kindling"]),
            ("Lasts:", data["lasts"]),
            ("Reach:", data["reach"]),
            ("Keywords:", ", ".join(data["keywords"])),
            ("Effect:", data["effect"]),
            ("Fed:", data.get("fed")),
        ],
    )


def gear(flow: Flow, data: dict) -> None:
    _entry(
        flow,
        data["name"],
        [
            ("Price:", str(data["price"])),
            ("Scarcity:", data["scarcity"]),
            ("Keywords:", ", ".join(data["keywords"])),
            ("Effect:", data.get("effect")),
        ],
        data.get("text"),
    )


def box(flow: Flow, data: dict) -> None:
    width = flow.sheet.column_width
    rows = [row for text in data["text"] for row in [*wrap(text, width - 12), ""]][:-1]
    height = 34 + len(rows) * LEADING + 8
    flow.gap(14)
    flow.room(height)
    x, top = flow.x, flow.y
    flow.fill((x - 6, top, x + width, top + height), SHADE, INK)
    flow.text(x, top + 24, data["title"], *BOX_TITLE)
    for index, row in enumerate(rows):
        flow.text(x, top + 34 + (index + 1) * LEADING - 2, row)
    flow.y = top + height + 8


def calling(flow: Flow, data: dict) -> None:
    width = flow.sheet.column_width
    ability = data["ability"]
    lines = [
        f"TIER {data['tier']}",
        f"KEYWORDS: {', '.join(data['keywords'])}",
        *wrap(
            "ATTRIBUTES: " + ", ".join(f"{k} {v}" for k, v in data["attributes"].items()),
            width - 8,
            SERIF,
            SMALL,
        ),
        *wrap("SKILLS: " + ", ".join(f"{k} {v}" for k, v in data["skills"].items()), width - 8, SERIF, SMALL),
        f"CALLING ABILITY: {ability['name']}",
        *wrap(ability["text"], width - 8, SERIF, SMALL),
        *wrap("KIT: " + ", ".join(data["kit"]), width - 8, SERIF, SMALL),
    ]
    height = len(lines) * CARD_LEADING + 14
    flow.gap(16)
    flow.room(24 + height + 4 * LEADING)
    flow.heading(2, data["name"])
    x, top = flow.x, flow.y + 4
    flow.fill((x - 6, top, x + width, top + height), SHADE)
    for index, line in enumerate(lines):
        flow.text(x, top + 12 + index * CARD_LEADING, line, SERIF, SMALL)
    flow.y = top + height + 8
    for text in data["text"]:
        flow.paragraph(text)


def threat(flow: Flow, data: dict, shorts: list[str], level: int = 3) -> None:
    width = flow.sheet.column_width
    step = width / len(shorts)
    attacks = [row for attack in data["attacks"] for row in wrap(attack, width - 8, SERIF, SMALL)]
    abilities = [row for ability in data["abilities"] for row in wrap(ability, width - 8, SERIF, SMALL)]
    height = 104 + (len(attacks) + len(abilities)) * CARD_LEADING + 26
    flow.heading(level, data["name"])
    for text in data["text"]:
        flow.paragraph(text)
    flow.gap(10)
    flow.room(18 + height)
    x, y = flow.x, flow.y
    flow.fill((x - 6, y, x + width, y + ROW), BANNER)
    name = data["name"].upper()
    flow.text(x + width / 2 - width_of(name, SANS_BOLD, 10) / 2, y + 10, name, SANS_BOLD, 10, PAPER)
    flow.fill((x - 6, y + 18, x + width, y + 18 + height), SHADE)

    def row(top: float, cells: list[str], pitch: float, font: str = SERIF, start: float = 0) -> None:
        for index, cell in enumerate(cells):
            flow.text(x + start + index * pitch, top, cell, font, SMALL)

    row(y + 32, ["TIER", str(data["tier"])], 40)
    row(y + 46, [f"Keywords: {', '.join(data['keywords'])}"], 0, BOLD)
    row(y + 62, shorts, step, BOLD)
    row(y + 74, [str(data["attributes"][short]) for short in shorts], step, start=4)
    pools = ["GUARD", "POISE", "VIGOUR", "DAZE"]
    row(y + 92, pools, 60, BOLD)
    row(y + 104, [str(data[pool.lower()]) for pool in pools], 60, start=8)
    top = y + 124
    row(top, ["ATTACKS"], 0, BOLD)
    for index, text in enumerate(attacks, 1):
        row(top + index * CARD_LEADING, [text], 0)
    top += (len(attacks) + 1) * CARD_LEADING + 6
    row(top, ["ABILITIES"], 0, BOLD)
    for index, text in enumerate(abilities, 1):
        row(top + index * CARD_LEADING, [text], 0)
    flow.y = y + 18 + height + 10


def table(flow: Flow, data: dict) -> None:
    columns, rows = data["columns"], [[str(cell) for cell in row] for row in data["rows"]]
    widths = data.get("widths") or [flow.sheet.full_width / len(columns)] * len(columns)
    header_rows = 3 if data.get("sub_header") else 2
    heading = data.get("heading")
    height = (len(rows) + header_rows) * ROW + (26 if heading else 0)
    top = flow.across(height)
    x = flow.sheet.columns[0]
    if heading:
        flow.marks.append(Mark(3, heading, flow.number, flow.bulk, flow.shift))
        flow.text(x, top + 18, heading, *BOX_TITLE)
        top += 26
    if data.get("ruled"):
        bottom = grid(flow, x, top, columns, rows, widths)
    else:
        bottom = banded(flow, x, top, data["title"].upper(), columns, rows, widths, data.get("sub_header"))
    flow.below(bottom)


def goals(flow: Flow, data: dict) -> None:
    rows = [[str(number), vow] for number, vow in enumerate(data["vows"], 1)]
    flow.gap(16)
    flow.room(22 + (len(rows) + 1) * ROW + 8)
    flow.heading(3, data["guild"])
    bottom = grid(flow, flow.x, flow.y + 4, ["d6 Roll", "Vow"], rows, [50, flow.sheet.column_width - 50])
    flow.y = bottom + 8


def figure(flow: Flow, data: dict) -> None:
    width, height = data.get("width", flow.sheet.column_width), data["height"]
    flow.gap(10)
    flow.room(height + 6)
    flow.page.insert_image(
        (flow.x, flow.y, flow.x + width, flow.y + height), stream=picture(data["seed"], width, height)
    )
    flow.y += height + 8


def draw_all(flow: Flow, blocks: list[dict], shorts: list[str]) -> None:
    """Draws blocks in order and keeps what stands right before a table on the table's side of a break."""
    for index, block in enumerate(blocks):
        flow.hold = any("table" in later for later in blocks[index + 1 : index + 3]) and "table" not in block
        draw(flow, block, shorts)
    flow.hold = False


def draw(flow: Flow, block: dict, shorts: list[str]) -> None:
    ((kind, data),) = block.items()
    match kind:
        case "h2" | "h3" | "h4":
            flow.heading(int(kind[1]), data)
        case "h4b":
            flow.heading(4, data, style=ALTERNATIVE)
        case "p":
            flow.paragraph(data)
        case "aloud":
            flow.paragraph(data, ITALIC)
        case "bullets":
            for text in data:
                flow.bullet(text)
        case "box":
            box(flow, data)
        case "talent":
            talent(flow, data)
        case "rite":
            rite(flow, data)
        case "gear":
            gear(flow, data)
        case "calling":
            calling(flow, data)
        case "threat":
            threat(flow, data, shorts)
        case "table":
            table(flow, data)
        case "goals":
            goals(flow, data)
        case "picture":
            figure(flow, data)
        case "banner":
            top = flow.across(data["height"])
            left, width = flow.sheet.columns[0], flow.sheet.full_width
            image = picture(data["seed"], width, data["height"])
            flow.page.insert_image((left, top, left + width, top + data["height"]), stream=image)
            flow.below(top + data["height"])
        case "page":
            flow.new_page()
        case "column":
            flow.room(flow.sheet.bottom)
        case _:
            raise ValueError(f"unknown block kind: {kind}")
