"""Turns the written content files into the segments of each chapter of the core book."""

from collections.abc import Callable, Iterator

from .bulk import Bulk
from .plan import ENTRIES, TABLE_ROWS, VOICES, WORDS_PER_PAGE

RANGED = [
    "NAME",
    "HARM",
    "PIERCE",
    "VOLLEY",
    "SHORT",
    "MEDIUM",
    "LONG",
    "HANDS",
    "LOAD",
    "PRICE",
    "SCARCITY",
    "TRAITS",
]
RANGED_WIDTHS = [84, 34, 36, 38, 34, 42, 32, 36, 32, 34, 52, 71]
FIVE = [150, 60, 60, 80, 175]
THREE = [200, 80, 245]
Segment = list[dict]


def _split(blocks: list[dict]) -> list[Segment]:
    """One segment for each level 2 heading and what stands under it."""
    segments: list[Segment] = [[]]
    for block in blocks:
        if "h2" in block and segments[-1]:
            segments.append([])
        segments[-1].append(block)
    return segments


def _paragraphs(texts: list[str]) -> list[dict]:
    return [{"p": text} for text in texts]


def _groups(groups: list[dict], kind: str) -> list[Segment]:
    return [
        [{"h2": group["title"]}, *_paragraphs(group["intro"]), *({kind: entry} for entry in group["entries"])]
        for group in groups
    ]


def _guilds(guilds: list[dict]) -> list[Segment]:
    segments = []
    for guild in guilds:
        segments.append([{"h2": guild["name"]}, *_paragraphs(guild["text"])])
        segments.append([{"goals": {"guild": guild["name"], "vows": guild["vows"]}}, *guild["sections"]])
    return segments


def _kit(kit: dict, bulk: Bulk) -> list[Segment]:
    tables = kit["tables"]
    rows = {
        name: [*tables[name], *bulk.weapons(name, max(0, TABLE_ROWS[name] - len(tables[name])))]
        for name in TABLE_ROWS
    }

    def table(
        heading: str, title: str, columns: list[str], cells: list[list], widths: list[int], **more
    ) -> dict:
        return {
            "table": {
                "heading": heading,
                "title": title,
                "columns": columns,
                "rows": cells,
                "widths": widths,
                **more,
            }
        }

    thrown = ["NAME", "HARM", "REACH", "", "TRAITS"]
    return [
        kit["intro"],
        [table("Ranged Weapons", "Slings and Bows", RANGED, rows["ranged"], RANGED_WIDTHS)],
        [
            table(
                "Close Weapons",
                "Hand Arms",
                ["NAME", "HARM", "PIERCE", "REACH", "TRAITS"],
                rows["close"],
                FIVE,
            )
        ],
        [
            table(
                "Thrown Weapons",
                "Thrown Arms",
                thrown,
                tables["thrown"],
                FIVE,
                sub_header=[None, None, "SHORT", "LONG", None],
            ),
            table("Armour", "Armour", ["NAME", "WARD", "TRAITS"], rows["armour"], THREE),
        ],
        [table("Stores", "Stores", ["STORES", "PRICE", "SCARCITY"], tables["stores"], THREE, ruled=True)],
        *_groups(kit["gear"], "gear"),
    ]


def segments(files: dict[str, dict], bulk: Bulk) -> dict[int, list[Segment]]:
    """The written parts of each chapter, in the order they are printed."""
    rules, extra = files["rules"]["chapters"], files["extra"]
    seven = _split(rules[7])
    callings = files["callings"]
    return {
        1: _split(rules[1]),
        2: _guilds(files["guilds"]["guilds"]),
        3: [_paragraphs(callings["intro"]), *([{"calling": calling}] for calling in callings["callings"])],
        5: _groups(files["talents"]["groups"], "talent"),
        6: _split(rules[6]),
        # The conditions close the chapter, so that nothing generated lands among them.
        7: [*seven[:1], extra["glance"], *seven[1:]],
        8: _split(rules[8]),
        9: _kit(files["kit"], bulk),
        10: [extra["rites"], *_groups(files["rites"]["groups"], "rite")],
        11: _split(files["setting"]["core"]),
        12: _split(files["keeper"]["sections"]),
        13: _groups(files["foes"]["groups"], "threat"),
    }


def _count(parts: list[Segment]) -> tuple[int, int]:
    """Headings and entries, and words, of the written part of a chapter."""
    entries = words = 0

    def count(node) -> None:
        nonlocal words
        if isinstance(node, str):
            words += len(node.split())
        elif isinstance(node, dict):
            for value in node.values():
                count(value)
        elif isinstance(node, list):
            for value in node:
                count(value)

    for segment in parts:
        for block in segment:
            entries += not ({"p", "bullets", "picture", "table"} & block.keys())
            count(block)
    return entries, words


def filler(
    number: int, parts: list[Segment], pages: int, bulk: Bulk
) -> Callable[[int | None], Iterator[dict]]:
    """What to print when a chapter needs more: called with the words that still fit, or None for any."""
    voice = VOICES.get(number, "rules")
    entries, words = _count(parts)
    size = (pages * WORDS_PER_PAGE - words) // max(1, ENTRIES[number] - entries)
    size = max(30, min(380, size))
    entry = {5: bulk.talent, 9: bulk.gear, 10: bulk.rite, 13: bulk.foe}.get(number)
    calls = 0

    def more(room: int | None, fresh: bool = False) -> Iterator[dict]:
        """`fresh` right after a written part: a new heading keeps what follows from landing under it."""
        nonlocal calls
        calls += 1
        if room is not None:
            yield from bulk.section(max(15, min(room, size)), voice, level=4, plain=True)
            return
        if fresh or (not entry and calls % 5 == 1):
            yield {"h2": bulk.w.title()}
        if entry and calls % 6:
            yield entry()
            if size > 90:
                yield {"p": bulk.w.paragraph(size - 60, voice)}
            if calls % 3 == 0:
                yield bulk.picture()
        else:
            yield from bulk.section(size, voice, level=4 if calls % 3 == 0 else 3)

    return more
