import pymupdf

from hireling_importer.draft import build_draft
from hireling_importer.glossary import Term
from hireling_importer.graph import Mentions, Node
from hireling_importer.pdf import open_pdf_bytes, read_lines
from hireling_importer.profile import Anchor, load_profile
from hireling_importer.vocabulary import vocabulary


def _page(cells: list[tuple[float, float, str, str]]):
    document = pymupdf.open()
    page = document.new_page()
    for x, y, font, text in cells:
        page.insert_text((x, y), text, fontname=font, fontsize=10)
    return open_pdf_bytes(document.tobytes())


def test_members_and_their_attributes_are_read_from_table_columns(profile) -> None:
    document = _page(
        [
            (50, 100, "hebo", "Trait"),
            (50, 115, "helv", "Might"),
            (200, 100, "hebo", "Knack"),
            (300, 100, "hebo", "Trait"),
            (200, 115, "helv", "Climb"),
            (300, 115, "helv", "Might"),
            (200, 130, "helv", "Deep Lore"),
            (300, 130, "helv", "Might"),
            # A heading in another type ends the column.
            (50, 130, "tibo", "Elsewhere"),
            (200, 200, "helv", "Unrelated"),
            (300, 200, "helv", "Might"),
        ]
    )
    anchors = [
        Anchor(list="attributes", pages=(1, 1), columns={"label": "Trait"}, exclude=["Knack"]),
        Anchor(list="skills", pages=(1, 1), columns={"label": "Knack", "attribute": "Trait"}),
    ]
    # The second "Trait" header heads the attribute column, so it lists Might again.
    found = vocabulary(document, [], profile.model_copy(update={"vocabulary": anchors}))
    assert [(f.list_name, f.id, f.record.get("attribute")) for f in found] == [
        ("attributes", "might", None),
        ("skills", "climb", "might"),
        ("skills", "deep-lore", "might"),
    ]


def test_a_font_with_an_oversized_box_keeps_its_lines_apart() -> None:
    document = _page([(50, 100, "helv", "First"), (50, 112, "helv", "Second")])
    for line in read_lines(document, 1):
        assert line.bbox[3] - line.bbox[1] <= 20


def test_the_attribution_of_a_profile_travels_with_the_draft(book, profile, tmp_path) -> None:
    path = tmp_path / "book.pdf"
    path.write_bytes(book.tobytes())
    attributed = profile.model_copy(update={"attribution": "Text by someone, CC-BY-4.0."})
    assert build_draft(path, attributed).definition["system"]["attribution"] == "Text by someone, CC-BY-4.0."
    assert "attribution" not in build_draft(path, profile).definition["system"]


def test_the_open_document_profile_is_offered_with_its_attribution() -> None:
    profile = load_profile("srd-5-2-1")
    assert not profile.test
    assert profile.attribution and "creativecommons.org/licenses/by/4.0" in profile.attribution


def test_a_mention_finds_a_heading_that_carries_a_family_tag() -> None:
    node = Node("prone", "Prone [Condition]", "player", "")
    source = Node("other", "Falling", "player", "You have the Prone condition.")
    assert Mentions([Term("Prone")], nodes=[node, source]).target("prone", source) is node
