from hireling_importer import tables
from hireling_importer.tables import _build, extract_tables, table_text


def test_ruled_and_zebra_tables_row_for_row(book, profile) -> None:
    ranged, close, thrown, armour, heavy = extract_tables(book, 3, profile)
    assert ranged.columns == ("NAME", "HARM", "PIERCE", "REACH", "TRAITS")
    assert [list(row.values()) for row in ranged.rows] == [
        ["Sling", "3+1d", "0", "8/16/24", "Quiet"],
        ["Hand crossbow", "6+1d", "-1", "12/24/36", "Reload"],
        ["Fire pot", "8+2d", "0", "6/12/18", "Burst (3), Fire"],
    ]
    assert (close.title, [row["NAME"] for row in close.rows]) == (
        "HAND ARMS",
        ["Billhook", "Cudgel", "Long knife"],
    )
    assert thrown.columns == ("NAME", "HARM", "REACH SHORT", "REACH LONG", "TRAITS")
    assert thrown.rows[1] == {
        "NAME": "Bola",
        "HARM": "2+1d",
        "REACH SHORT": "8",
        "REACH LONG": "16",
        "TRAITS": "Snare",
    }
    assert [(t.title, len(t.rows)) for t in (armour, heavy)] == [("ARMOUR", 2), ("HEAVY ARMOUR", 1)]
    assert [t.kind for t in (ranged, close, thrown, armour, heavy)] == [
        "weapon-ranged",
        "weapon-ranged",
        "weapon-ranged",
        "armour",
        "armour",
    ]


def test_a_boxout_is_not_a_table(book, profile) -> None:
    assert extract_tables(book, 2, profile) == []


def test_a_shaded_entry_template_is_not_taken_for_a_table(monkeypatch, book, profile) -> None:
    grid = [["WARDEN", None], ["Keywords: MARSH", ""]]
    monkeypatch.setattr(tables, "raw_tables", lambda document, number: [((0, 0, 10, 10), grid)])
    assert extract_tables(book, 1, profile) == []


def test_no_cell_is_lost_to_a_missing_header(monkeypatch, book, profile) -> None:
    grid = [["", "NAME"], ["1", "Sling"]]
    monkeypatch.setattr(tables, "raw_tables", lambda document, number: [((0, 0, 10, 10), grid)])
    assert extract_tables(book, 1, profile)[0].rows == ({"#": "1", "NAME": "Sling"},)


def test_a_grid_whose_first_row_repeats_values_keeps_every_cell() -> None:
    grid = [
        ["Str 16", "+3", "", "Dex 10", "+3"],
        ["Int 3", "-4", "", "Wis 3", "-5"],
    ]
    table = _build(1, (0, 0, 1, 1), None, grid, [])

    assert table_text(table) == "Str 16 | +3 | Dex 10 | +3\nInt 3 | -4 | Wis 3 | -5"


def test_a_header_with_a_name_used_twice_keeps_its_rows() -> None:
    grid = [["Roll", "Result", "Roll", "Result"], ["1", "Fall", "2", "Rise"]]
    table = _build(1, (0, 0, 1, 1), None, grid, [])

    assert table.columns == ("Roll", "Result", "Roll 2", "Result 2")
    assert table.rows == ({"Roll": "1", "Result": "Fall", "Roll 2": "2", "Result 2": "Rise"},)


def _line(text: str, bbox: tuple[float, float, float, float]):
    from hireling_importer.pdf import Line, Span

    return Line((Span(text, "Body", 6, 0, bbox, 1),), bbox)


def test_a_grid_of_scores_is_read_cell_by_cell_with_its_header(monkeypatch, book, profile) -> None:
    grid = [
        ["Str 14", "+2", "+2", "", "Dex 11", "+0", "+3"],
        ["Int 1", "−5", "5", "", "Wis 3", "−4", "−4"],
    ]
    header = [_line("MOD SAVE", (20, 90, 60, 97)), _line("MOD SAVE", (80, 90, 120, 97))]
    monkeypatch.setattr(tables, "raw_tables", lambda document, number: [((10, 100, 130, 130), grid)])
    monkeypatch.setattr(tables, "read_lines", lambda document, number: header)
    (table,) = extract_tables(book, 1, profile)
    assert table.bbox == (10, 90, 130, 130)
    assert tables.table_text(table).splitlines() == [
        "Str 14 MOD +2 SAVE +2",
        "Dex 11 MOD +0 SAVE +3",
        "Int 1 MOD −5 SAVE 5",
        "Wis 3 MOD −4 SAVE −4",
    ]


def test_a_grid_that_only_looks_like_scores_stays_a_table(monkeypatch, book, profile) -> None:
    grid = [["Name", "Damage"], ["Sling 3", "3+1d"]]
    monkeypatch.setattr(tables, "raw_tables", lambda document, number: [((0, 0, 10, 10), grid)])
    monkeypatch.setattr(tables, "read_lines", lambda document, number: ())
    assert extract_tables(book, 1, profile)[0].kind is None


def test_numbers_beside_names_without_a_modifier_are_not_scores(monkeypatch, book, profile) -> None:
    grid = [["Fly 30", "", "Run 40"], ["Swim 20", "", "Walk 25"]]
    monkeypatch.setattr(tables, "raw_tables", lambda document, number: [((0, 0, 10, 10), grid)])
    monkeypatch.setattr(tables, "read_lines", lambda document, number: ())
    assert extract_tables(book, 1, profile)[0].kind is None
