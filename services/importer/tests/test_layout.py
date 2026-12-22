from hireling_importer.layout import Box, order, page_flow
from hireling_importer.pdf import Line, PageContent, Span, read_page
from hireling_importer.profile import Layout


def line(x0: float, y: float, x1: float, text: str) -> Line:
    bbox = (x0, y, x1, y + 10)
    return Line((Span(text, "Body", 9, 0, bbox, 1),), bbox)


def texts(items) -> list[str]:
    return [item.text if isinstance(item, Line) else "[box]" for item in items]


def test_reads_each_column_to_its_end() -> None:
    left = [line(40, 100 + 12 * n, 280, f"l{n}") for n in range(4)]
    right = [line(320, 100 + 12 * n, 560, f"r{n}") for n in range(4)]
    mixed = [item for pair in zip(right, left, strict=True) for item in pair]
    assert texts(order(mixed, 8)) == [f"l{n}" for n in range(4)] + [f"r{n}" for n in range(4)]


def test_a_full_width_line_ends_both_columns() -> None:
    def columns(top: int, name: str) -> list[Line]:
        return [
            line(x, top + 12 * n, x + 240, f"{name}{side}{n}")
            for side, x in (("l", 40), ("r", 320))
            for n in range(12)
        ]

    title = line(200, 300, 400, "title")
    result = texts(order([*columns(100, "a"), title, *columns(320, "b")], 8))
    middle = result.index("title")
    assert result[0] == "al0" and result[middle - 1] == "ar11"
    assert result[middle + 1] == "bl0"


def test_four_columns() -> None:
    lines = [line(40 + 130 * c, 100 + 12 * n, 150 + 130 * c, f"{c}{n}") for n in range(3) for c in range(4)]
    assert texts(order(lines, 8)) == [f"{c}{n}" for c in range(4) for n in range(3)]


def test_boxouts_stay_apart_from_the_running_text(book, profile) -> None:
    flow = page_flow(read_page(book, 2), profile.layout)
    boxes = [item for item in flow if isinstance(item, Box)]
    assert [box.items[0].text for box in boxes] == ["HOLDING NERVE", "CROWDS (BOXOUT)"]
    running = texts(flow)
    assert "A warden may hold the line. When the ember of" not in running
    # Left column, then its boxout, then the top of the right column.
    assert running.index("[box]") < running.index("The test goes on in the next column.")


def test_artwork_behind_a_column_is_no_boxout(profile) -> None:
    lines = tuple(line(40, 100 + 12 * n, 280, f"l{n}") for n in range(8))
    page = PageContent(1, 609, 765, lines, ((100, 90, 400, 300),))
    assert not any(isinstance(item, Box) for item in page_flow(page, profile.layout))


def test_running_furniture_is_dropped(book, profile) -> None:
    result = texts(page_flow(read_page(book, 1), profile.layout))
    assert result[0] == "DAZE"
    assert not {"RULES", "GEAR", "FOES", "1"} & set(result)


def test_gaps_between_table_cells_do_not_split_a_column() -> None:
    left = [line(40, 100 + 12 * n, 280, f"l{n}") for n in range(40)]
    prose = [line(320, 100 + 12 * n, 540, f"r{n}") for n in range(2)]
    # Cells near the right edge of the right column, with prose running across the gap before them.
    cells = [
        item
        for n in range(4)
        for item in (line(320, 140 + 12 * n, 500, f"c{n}"), line(512, 140 + 12 * n, 540, f"v{n}"))
    ]
    result = texts(order([*left, *prose, *cells], 8))
    assert result[:40] == [f"l{n}" for n in range(40)]
    assert result.index("r0") > 39 and result.index("c3") < result.index("v3")
    assert [t for t in result[40:] if t[0] in "cv"] == [f"{kind}{n}" for n in range(4) for kind in "cv"]


def quoted(x0: float, y: float, x1: float, text: str) -> Line:
    bbox = (x0, y, x1, y + 10)
    return Line((Span(text, "Body-Italic", 9, 0, bbox, 1),), bbox)


def test_an_author_under_an_italic_line_stays_with_it_across_the_columns() -> None:
    top = quoted(100, 60, 500, "a saying")
    author = line(400, 72, 500, "\u2014 someone")
    left = [line(40, 100 + 12 * n, 280, f"l{n}") for n in range(4)]
    right = [line(320, 100 + 12 * n, 560, f"r{n}") for n in range(4)]
    page = PageContent(1, 609, 765, (top, *left, author, *right), ())
    flow = page_flow(page, Layout(bottom=750, right=600), groups=True)
    assert [item.text for item in (*flow[0].lines, *flow[0].authors)] == ["a saying", "\u2014 someone"]
    assert texts(flow[1:]) == [f"l{n}" for n in range(4)] + [f"r{n}" for n in range(4)]


def test_a_dash_under_upright_text_is_no_author() -> None:
    lines = (line(40, 100, 280, "plain"), line(40, 112, 280, "\u2014 and more"))
    page = PageContent(1, 609, 765, lines, ())
    assert texts(page_flow(page, Layout(bottom=750, right=600), groups=True)) == ["plain", "\u2014 and more"]
