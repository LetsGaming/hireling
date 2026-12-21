import re

import pymupdf
import pytest

from hireling_importer.graph import summaries
from hireling_importer.markdown import entry_markdown
from hireling_importer.pdf import open_pdf
from hireling_importer.profile import Profile, load_profile
from hireling_importer.segment import Entry, Words, merge_twins, segment, table_owner
from hireling_importer.tables import Table


@pytest.fixture(scope="module")
def entries(book, profile):
    return segment(book, profile)


def one(entries, title):
    found = [entry for entry in entries if entry.title == title]
    assert len(found) == 1, [entry.title for entry in entries]
    return found[0]


def test_one_entry_per_heading(entries) -> None:
    assert [entry.title for entry in entries if entry.chapter == 1] == [
        "Rules",
        "DAZE",
        "STEADY BREATH",
        "BREATHER",
        "DREAD TESTS",
        "HOLDING NERVE",
        "CROWDS (BOXOUT)",
        "SPENT",
        "WHEN THE LAMP GOES OUT",
    ]


def test_a_section_runs_over_the_column_break(entries) -> None:
    text = one(entries, "STEADY BREATH").text
    assert "The Breath continues here after the column break." in text
    assert "A Breather removes Daze" not in text


def test_a_section_runs_past_a_boxout(entries) -> None:
    text = one(entries, "DREAD TESTS").text
    assert text.endswith("The test goes on in the next column.")
    assert "A warden may hold the line" not in text


def test_a_boxout_is_its_own_entry_under_its_section(entries) -> None:
    box = one(entries, "HOLDING NERVE")
    assert box.kind == "sidebar"
    assert box.parent == one(entries, "DREAD TESTS").id
    assert box.text.startswith("A warden may hold the line.")
    assert one(entries, "SPENT").text.startswith("While Spent you cannot run.")


def test_a_compound_word_keeps_its_hyphen_and_a_split_word_loses_it(entries) -> None:
    text = one(entries, "WHEN THE LAMP GOES OUT").text
    assert text == "Darkness falls on the causeway, and every causeway waits."


def test_ids_are_unique_and_do_not_depend_on_titles(entries, book, profile) -> None:
    ids = [entry.id for entry in entries]
    assert len(set(ids)) == len(ids)
    assert all(re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", value) for value in ids)
    assert one(entries, "DAZE").id == "p001-38-36"
    assert [entry.id for entry in segment(book, profile)] == ids


def test_pages_bookmarks_and_audience(entries) -> None:
    daze = one(entries, "DAZE")
    assert (daze.page, daze.page_end, daze.bookmarked) == (1, 1, True)
    assert not one(entries, "HOLDING NERVE").bookmarked
    assert {entry.audience for entry in entries if entry.page == 5} == {"gm"}
    assert {entry.audience for entry in entries if entry.page != 5} == {"player"}


def test_templates_keep_their_labels_on_their_own_lines(entries) -> None:
    talent = one(entries, "LAMPLIGHT VOW (30 XP)")
    assert talent.paragraphs == ["Keyword: WARDEN", "Effect: Allies within 10 m gain +2 dice on Dread Tests."]
    assert one(entries, "SECOND WIND (20 XP)").paragraphs[-1] == "- A vow may be sworn once."


def test_tables_hang_on_their_section_and_leave_the_prose(entries) -> None:
    ranged = one(entries, "RANGED WEAPONS")
    assert [len(table.rows) for table in ranged.tables] == [3]
    assert ranged.text == ""
    assert [table.title for table in one(entries, "ARMOUR").tables] == ["ARMOUR", "HEAVY ARMOUR"]


def _entry(id_: str, title: str, parent: str | None = None, text: str = "") -> Entry:
    return Entry(id_, title, 1, "gm", 5, 5, 3, parent=parent, paragraphs=[text] if text else [])


def test_a_heading_and_its_one_twin_below_are_one_entry() -> None:
    entries = [_entry("a", "Aboleth"), _entry("b", "Aboleth", "a", "Statblock text."), _entry("c", "Other")]

    merged = merge_twins(entries)

    assert [(e.id, e.parent) for e in merged] == [("b", None), ("c", None)]


def test_a_line_that_starts_with_a_field_name_starts_a_paragraph() -> None:
    from hireling_importer.pdf import Line, Span
    from hireling_importer.segment import Prose, Words

    def line(top: float, *parts: tuple[str, str]) -> Line:
        spans = tuple(Span(text, font, 9, 0, (0, top, 50, top + 10), 1) for font, text in parts)
        return Line(spans, (0, top, 50, top + 10))

    prose, paragraphs = Prose([], Words(), field_fonts=["Bold"]), []
    for item in (
        line(0, ("Bold", "Senses"), ("Body", " dark")),
        line(10, ("Body", "vision")),
        line(20, ("Bold", "Languages"), ("Body", " none")),
    ):
        prose.add(paragraphs, item)
    assert paragraphs == ["Senses dark vision", "Languages none"]


def section(title: str, page: int, kind: str = "section") -> Entry:
    return Entry(f"p{page:03d}-{title.lower()}", title, 1, "player", page, page, 2, kind=kind)


def grid(title: str, page: int = 3) -> Table:
    return Table(page, (0, 0, 1, 1), title, ("A", "B"), ())


def test_a_table_goes_to_the_one_section_its_title_names() -> None:
    current = section("Storm Lantern", 3)
    later = section("Hand Weapons (all kinds)", 3)
    chapter = section("Hand", 3, "chapter")
    group = section("Marsh Folk", 2)
    entries = [current, later, chapter, group]
    assert table_owner(grid("HAND WEAPONS"), current, entries) is later
    assert table_owner(grid("MARSH FOLK OBJECTIVES"), current, entries) is group
    assert table_owner(grid("ODDMENTS"), current, entries) is current
    assert table_owner(grid("Hand"), current, entries) is current


def test_a_table_two_sections_name_stays_where_it_was_read() -> None:
    current = section("Storm Lantern", 3)
    twins = [section("Hazards", 2), section("Hazards", 4)]
    assert table_owner(grid("HAZARDS"), current, [current, *twins]) is current
    named = section("Hazards", 20)
    assert table_owner(grid("HAZARDS"), current, [current, named]) is named
    begins = section("Hazard", 20)
    assert table_owner(grid("HAZARDS"), current, [current, begins]) is current


def test_the_hanging_lines_of_a_numbered_step_stay_in_it() -> None:
    from hireling_importer.pdf import Line, Span
    from hireling_importer.segment import Prose, Words

    def line(top: float, left: float, text: str) -> Line:
        return Line((Span(text, "Body", 9, 0, (left, top, 90, top + 10), 1),), (left, top, 90, top + 10))

    prose, paragraphs = Prose([], Words()), []
    for item in (
        line(0, 0, "1:\tLight the lamp. Hold it"),
        line(10, 12, "high."),
        line(20, 12, "Higher."),
        line(30, 0, "2:\tWalk."),
    ):
        prose.add(paragraphs, item)
    assert paragraphs == ["1:\tLight the lamp. Hold it high. Higher.", "2:\tWalk."]


def test_a_sentence_cut_by_a_list_under_its_column_goes_on_in_the_next_column() -> None:
    from hireling_importer.pdf import Line, Span
    from hireling_importer.segment import Prose, Words

    def line(top: float, left: float, text: str) -> Line:
        return Line(
            (Span(text, "Body", 9, 0, (left, top, left + 200, top + 10), 1),),
            (left, top, left + 200, top + 10),
        )

    prose, paragraphs = Prose([], Words()), []
    for item in (
        line(0, 0, "The wardens take in those who came back. When the time is right, the"),
        line(40, 0, "Cost 58"),
        line(80, 0, "Vow (p.12), Keys (p.14)"),
        line(0, 300, "most patient among them learn the keys."),
        line(10, 300, "They keep them."),
        line(40, 300, "A new paragraph."),
    ):
        prose.add(paragraphs, item)
    assert paragraphs == [
        "The wardens take in those who came back. When the time is right, the most patient among them "
        "learn the keys. They keep them.",
        "Cost 58",
        "Vow (p.12), Keys (p.14)",
        "A new paragraph.",
    ]


def _made(tmp_path, draw, **over):
    path = tmp_path / "boxed.pdf"
    with pymupdf.open() as made:
        draw(made.new_page(width=600, height=800))
        made.save(path)
    profile = Profile.model_validate(
        {
            "id": "boxed",
            "name": "Boxed",
            "test": True,
            "layout": {"bottom": 780, "right": 580},
            "headings": [{"font": "Helvetica-Bold", "size": 16, "level": 1}],
            "bookmark_min_size": 16,
            "chapters": [{"number": 1, "title": "Rules", "audience": "player", "pages": [1, 1]}],
            "terms": load_profile("synthetic").terms.model_dump(),
            **over,
        }
    )
    with open_pdf(path) as document:
        return segment(document, profile)


def _words(page, x: float, y: float, count: int, text: str = "Plain words of the rule run on") -> None:
    for row in range(count):
        page.insert_text((x, y + 14 * row), text, fontsize=10)


def _figure() -> pymupdf.Pixmap:
    """Clear but for a narrow strip down its left side."""
    samples = bytearray()
    for _ in range(100):
        for x in range(100):
            samples += bytes((90, 40, 20, 255)) if x < 10 else bytes(4)
    return pymupdf.Pixmap(pymupdf.csRGB, 100, 100, samples, True)


def test_the_outline_of_a_figure_is_no_box(tmp_path) -> None:
    def draw(page) -> None:
        page.insert_text((50, 60), "Lanterns", fontname="hebo", fontsize=16)
        _words(page, 50, 90, 10)
        page.insert_image(pymupdf.Rect(250, 300, 560, 760), pixmap=_figure(), keep_proportion=False)
        _words(page, 340, 320, 3)

    _, entry = _made(tmp_path, draw)
    assert not entry.sidebars


def test_a_bold_line_on_the_top_edge_of_a_box_is_its_title(tmp_path) -> None:
    def draw(page) -> None:
        page.insert_text((50, 60), "Lanterns", fontname="hebo", fontsize=16)
        _words(page, 50, 90, 8)
        page.insert_text((70, 300), "Tallies", fontname="hebo", fontsize=10)
        page.draw_rect(pymupdf.Rect(50, 303, 290, 400), color=None, fill=(0.9, 0.9, 0.9))
        _words(page, 60, 320, 4, "Inside the box it stands")

    _, entry = _made(tmp_path, draw)
    assert "Tallies" not in entry.text
    assert entry.sidebars[0].startswith("Tallies\n")


def test_a_row_of_headings_over_a_shaded_grid_is_no_title(tmp_path) -> None:
    def draw(page) -> None:
        page.insert_text((50, 60), "Lanterns", fontname="hebo", fontsize=16)
        _words(page, 50, 90, 8)
        for column, word in enumerate(("Oil", "Wick")):
            page.insert_text((70 + 90 * column, 300), word, fontname="hebo", fontsize=10)
        page.draw_rect(pymupdf.Rect(50, 303, 290, 400), color=None, fill=(0.9, 0.9, 0.9))
        _words(page, 60, 320, 4, "Inside the box it stands")

    _, entry = _made(tmp_path, draw)
    assert "Oil" not in entry.sidebars[0]


def _author(page, x: float, y: float, text: str) -> None:
    # Only an embedded font can draw the long dash.
    writer = pymupdf.TextWriter(page.rect)
    writer.append((x, y), text, font=pymupdf.Font("helv"), fontsize=10)
    writer.write_text(page)


def test_a_quote_and_its_author_are_one_blockquote(tmp_path) -> None:
    def draw(page) -> None:
        page.insert_text((50, 60), "Lanterns", fontname="hebo", fontsize=16)
        page.insert_text((60, 90), "No lamp burns for ever,", fontname="heit", fontsize=10)
        page.insert_text((60, 103), "said the warden.", fontname="heit", fontsize=10)
        _author(page, 150, 116, "\u2014 Someone")
        _words(page, 50, 160, 4)
        page.draw_rect(pymupdf.Rect(50, 300, 290, 420), color=None, fill=(0.9, 0.9, 0.9))
        page.insert_text((60, 320), "A boxed saying.", fontname="heit", fontsize=10)
        _author(page, 150, 333, "\u2014 Another")

    _, entry = _made(tmp_path, draw)
    found = entry_markdown(entry)
    assert "> No lamp burns for ever, said the warden.\n> \u2014 Someone" in found
    assert "> A boxed saying.\n> \u2014 Another" in found
    assert not summaries([entry], load_profile("synthetic"))[entry.id].startswith("No lamp")


def test_a_short_bold_line_over_text_is_a_heading_inside_the_entry(tmp_path) -> None:
    def draw(page) -> None:
        page.insert_text((50, 60), "Lanterns", fontname="hebo", fontsize=16)
        page.insert_text((50, 90), "Suggested Wicks", fontname="hebo", fontsize=10)
        _words(page, 50, 104, 3)
        for row in range(2):
            page.insert_text((50, 160 + 14 * row), "A bold lead that runs on", fontname="hebo", fontsize=10)
        _words(page, 50, 200, 2)
        page.insert_text((50, 250), "Fuel: oil", fontname="hebo", fontsize=10)
        _words(page, 50, 280, 2)

    _, entry = _made(tmp_path, draw)
    found = entry_markdown(entry).split("\n\n")
    assert found[0] == "### Suggested Wicks"
    assert [block for block in found if block.startswith("#")] == ["### Suggested Wicks"]
    assert "**Fuel:** oil" in found
    assert entry.paragraphs[0] == "Suggested Wicks"
    assert summaries([entry], load_profile("synthetic"))[entry.id].startswith("Plain words")


def test_a_small_grid_in_a_box_is_a_table(tmp_path) -> None:
    def draw(page) -> None:
        page.insert_text((50, 60), "Lanterns", fontname="hebo", fontsize=16)
        _words(page, 50, 90, 4)
        page.draw_rect(pymupdf.Rect(50, 200, 300, 330), color=None, fill=(0.9, 0.9, 0.9))
        for y, cells in ((220, ("WICK", "Oil", "Wax", "Fat")), (240, ("HOURS", "4", "2", "1"))):
            for x, cell in zip((60, 130, 180, 230), cells, strict=True):
                page.insert_text((x, y), cell, fontsize=10)
        _words(page, 60, 280, 3, "After the grid it goes on")

    _, entry = _made(tmp_path, draw)
    assert "| WICK | Oil | Wax | Fat |\n| --- | --- | --- | --- |\n| HOURS | 4 | 2 | 1 |" in (
        entry_markdown(entry)
    )
    assert entry.sidebars[0].startswith("WICK | Oil | Wax | Fat\nHOURS | 4 | 2 | 1\n")


def test_a_title_in_capitals_is_spelt_as_the_prose_spells_it() -> None:
    words = Words()
    words.learn("The warden of the Vow spends XP on a lamp.")
    words.learn("Every warden swears the vow, and the Vow holds.")
    # Neither a heading nor a line of capitals says how a word is written.
    words.learn("LAMP OIL", prose=False)
    words.learn("KNOWN WICKS")
    assert words.titled("VOW OF THE WARDEN (30 XP)") == "Vow of the Warden (30 XP)"
    assert words.titled("THE LAMP & THE OIL-WICK 2D6") == "The Lamp & the Oil-Wick 2D6"
    assert words.titled("Stealth Score") == "Stealth Score"
    assert words.titled("A") == "A"


def test_a_chapter_is_the_parent_of_its_top_sections_though_it_opens_with_a_heading(tmp_path) -> None:
    def draw(page) -> None:
        page.insert_text((50, 60), "Lanterns", fontname="hebo", fontsize=16)
        _words(page, 50, 90, 3)
        page.insert_text((50, 200), "Ropes", fontname="hebo", fontsize=16)
        _words(page, 50, 230, 3)

    chapter, *sections = _made(tmp_path, draw)
    assert (chapter.id, chapter.kind, chapter.title, chapter.page, chapter.parent) == (
        "chapter-1",
        "chapter",
        "Rules",
        1,
        None,
    )
    assert [(entry.title, entry.parent) for entry in sections] == [
        ("Lanterns", "chapter-1"),
        ("Ropes", "chapter-1"),
    ]
    assert not chapter.text
