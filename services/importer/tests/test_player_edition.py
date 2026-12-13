from pathlib import Path

import pymupdf

from hireling_importer.player_edition import build, gm_pages
from hireling_importer.profile import load_profile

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
        for number in gm_pages(profile):
            assert "GM only" in edition[number - 1].get_text()
            assert all(page not in gm_pages(profile) for _, _, page in edition.get_toc())
        assert edition[0].get_text() == full[0].get_text()
    assert SECRET not in everything(target)


def test_a_book_that_is_all_for_the_gm_has_no_edition(tmp_path: Path) -> None:
    profile = load_profile("synthetic")
    everything_is_gm = profile.model_copy(
        update={"chapters": [profile.chapters[0].model_copy(update={"pages": (1, 999), "audience": "gm"})]}
    )
    assert not build(BOOK, everything_is_gm, tmp_path / "players.pdf")
    assert list(tmp_path.iterdir()) == []
