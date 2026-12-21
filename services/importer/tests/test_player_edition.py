from pathlib import Path

import pymupdf
import pytest
from pydantic import ValidationError

from hireling_importer.player_edition import build, player_pages
from hireling_importer.profile import Profile, load_profile, shipped_profiles

BOOK = Path(__file__).resolve().parents[3] / "fixtures/synthetic/rules-book.pdf"
# Words that appear only on the GM page of the synthetic book.
SECRET = "drowned watchman"


def everything(path: Path) -> str:
    """All text a curious player could dig out: every object and stream, bookmarks and metadata."""
    with pymupdf.open(path) as book:
        parts = [page.get_text() for page in book]
        parts += [title for _, title, _ in book.get_toc()]
        parts += [str(value) for value in (book.metadata or {}).values()]
        for xref in range(1, book.xref_length()):
            parts.append(book.xref_object(xref))
            if book.xref_is_stream(xref):
                parts.append(book.xref_stream(xref).decode("latin-1"))
    return "\n".join(parts)


def test_the_edition_holds_nothing_from_gm_pages(tmp_path: Path) -> None:
    profile = load_profile("synthetic")
    assert SECRET in everything(BOOK)
    target = tmp_path / "players.pdf"

    assert build(BOOK, profile, target)

    with pymupdf.open(BOOK) as full, pymupdf.open(target) as edition:
        assert edition.page_count == full.page_count
        shown = player_pages(profile)
        for number in set(range(1, full.page_count + 1)) - shown:
            assert "GM only" in edition[number - 1].get_text()
        assert all(page in shown for _, _, page in edition.get_toc())
        assert edition[0].get_text() == full[0].get_text()
    assert SECRET not in everything(target)


def test_a_book_that_is_all_for_the_gm_has_no_edition(tmp_path: Path) -> None:
    profile = load_profile("synthetic")
    everything_is_gm = profile.model_copy(
        update={"chapters": [profile.chapters[0].model_copy(update={"audience": "gm"})], "player_pages": []}
    )
    assert not build(BOOK, everything_is_gm, tmp_path / "players.pdf")
    assert list(tmp_path.iterdir()) == []


def test_a_page_the_profile_does_not_list_is_not_published(tmp_path: Path) -> None:
    # Fail closed: a forgotten page range must hide the page, not reveal it. The synthetic
    # index, which names a GM entry, is listed nowhere.
    profile = load_profile("synthetic")
    build(BOOK, profile, tmp_path / "players.pdf")
    with pymupdf.open(tmp_path / "players.pdf") as edition:
        assert "GM only" in edition[6].get_text()
    assert "Marsh Wight" not in everything(tmp_path / "players.pdf")


def _two_pages(profile):
    first, gm = profile.chapters[0], profile.chapters[3]
    return profile.model_copy(
        update={
            "player_pages": [],
            "chapters": [
                first.model_copy(update={"pages": (1, 1)}),
                gm.model_copy(update={"pages": (2, 2)}),
            ],
        }
    )


def test_form_fields_do_not_carry_over(tmp_path: Path) -> None:
    source = tmp_path / "form.pdf"
    with pymupdf.open() as book:
        book.new_page(), book.new_page()
        for page, value in ((book[0], "open"), (book[1], "hidden-value")):
            field = pymupdf.Widget()
            field.field_type, field.field_name = pymupdf.PDF_WIDGET_TYPE_TEXT, f"f{page.number}"
            field.rect, field.field_value = pymupdf.Rect(20, 20, 200, 40), value
            page.add_widget(field)
        book.save(source)

    build(source, _two_pages(load_profile("synthetic")), tmp_path / "players.pdf")

    with pymupdf.open(tmp_path / "players.pdf") as edition:
        assert not edition.is_form_pdf
    assert "hidden-value" not in everything(tmp_path / "players.pdf")


def test_shared_resources_do_not_drag_gm_images_along(tmp_path: Path) -> None:
    source = tmp_path / "shared.pdf"
    with pymupdf.open() as book:
        book.new_page(), book.new_page()
        book[0].insert_text((50, 50), "for players")
        # An image whose raw bytes are recognisable, drawn only on the GM page.
        samples = b"SECRETPIXELS" * 16
        image = pymupdf.Pixmap(pymupdf.csGRAY, 16, len(samples) // 16, samples, False)
        book[1].insert_image(pymupdf.Rect(10, 10, 100, 100), pixmap=image)
        shared = book.get_new_xref()
        merged = [book.xref_get_key(page.xref, "Resources") for page in book]
        fonts = book.xref_get_key(book[0].xref, "Resources/Font")[1]
        images = book.xref_get_key(book[1].xref, "Resources/XObject")[1]
        assert merged
        book.update_object(shared, f"<< /Font {fonts} /XObject {images} >>")
        for page in book:
            book.xref_set_key(page.xref, "Resources", f"{shared} 0 R")
        book.save(source)
    assert "SECRETPIXELS" in everything(source)

    build(source, _two_pages(load_profile("synthetic")), tmp_path / "players.pdf")

    assert "SECRETPIXELS" not in everything(tmp_path / "players.pdf")
    with pymupdf.open(tmp_path / "players.pdf") as edition:
        assert "for players" in edition[0].get_text()


@pytest.mark.parametrize("name", [p.id for p in shipped_profiles(include_tests=True)])
def test_no_shipped_profile_shows_a_gm_page(name: str) -> None:
    profile = load_profile(name)
    gm = {
        page
        for chapter in profile.chapters
        if chapter.audience == "gm"
        for page in range(chapter.pages[0], chapter.pages[1] + 1)
    }
    assert not gm & player_pages(profile)


def test_a_profile_may_not_list_a_gm_page_for_players() -> None:
    data = load_profile("synthetic").model_dump(by_alias=True)
    data["player_pages"] = [[5, 5]]
    with pytest.raises(ValidationError, match="overlaps GM chapter"):
        Profile.model_validate(data)


# Words that appear only in the setting chapter of the synthetic book.
SETTING = ("Seven beacons", "black piles", "Saltmarsh", "Tollgate")


def test_the_edition_without_the_setting_holds_nothing_from_it(tmp_path: Path) -> None:
    profile = load_profile("synthetic")
    assert build(BOOK, profile, tmp_path / "with.pdf")
    assert build(BOOK, profile, tmp_path / "without.pdf", setting=False)

    with_it, without_it = everything(tmp_path / "with.pdf"), everything(tmp_path / "without.pdf")
    for words in SETTING:
        assert words in with_it
        assert words not in without_it
    assert SECRET not in without_it
    assert player_pages(profile) - player_pages(profile, setting=False) == {9}
    with pymupdf.open(tmp_path / "without.pdf") as edition:
        assert edition.page_count == 10
        assert "not open to players" in edition[8].get_text()
        assert "GM only" in edition[4].get_text()


def test_a_listed_page_of_the_setting_chapter_stays_hidden() -> None:
    profile = load_profile("synthetic").model_copy(update={"player_pages": [(9, 9)]})
    assert 9 not in player_pages(profile, setting=False)


def test_the_setting_chapter_cannot_be_for_the_gm() -> None:
    data = load_profile("synthetic").model_dump(by_alias=True)
    data["chapters"][3]["setting"] = True
    with pytest.raises(ValidationError, match="player audience"):
        Profile.model_validate(data)


def test_the_contents_and_index_pages_of_the_first_system_stay_with_the_gm() -> None:
    # They list the headings of chapters that are closed to players.
    shown = player_pages(load_profile("wrath-and-glory"))
    assert not shown & {*range(1, 7), *range(381, 386)}
