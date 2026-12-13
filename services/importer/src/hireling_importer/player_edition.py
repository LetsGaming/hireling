"""A copy of a book that holds nothing from its GM-only chapters."""

from pathlib import Path

import pymupdf

from .profile import Profile

_NOTICE = "GM only. This page is not in the player edition."


def gm_pages(profile: Profile) -> set[int]:
    """1-based PDF pages of every chapter meant for the GM."""
    return {
        page
        for chapter in profile.chapters
        if chapter.audience == "gm"
        for page in range(chapter.pages[0], chapter.pages[1] + 1)
    }


def build(source: Path, profile: Profile, target: Path) -> bool:
    """Writes the edition. Returns False, writing nothing, when no page is left for players.

    Removed pages become blank ones, so printed and PDF page numbers stay as in the full file.
    The edition is assembled from the allowed pages rather than cut down from the original, so
    objects, bookmarks, links and metadata that belonged to removed pages cannot stay behind.
    """
    hidden = gm_pages(profile)
    with pymupdf.open(source) as book:
        if len(hidden & set(range(1, book.page_count + 1))) == book.page_count:
            return False
        with pymupdf.open() as edition:
            for index in range(book.page_count):
                if index + 1 in hidden:
                    rect = book[index].rect
                    page = edition.new_page(width=rect.width, height=rect.height)
                    page.insert_text((36, 48), _NOTICE, fontsize=11)
                else:
                    edition.insert_pdf(book, from_page=index, to_page=index, links=False, annots=False)
            edition.set_toc(_allowed_outline(book.get_toc(), hidden))
            edition.set_metadata({})
            if labels := book.get_page_labels():
                edition.set_page_labels(labels)
            edition.save(target, garbage=4, deflate=True)
    return True


def _allowed_outline(outline: list, hidden: set[int]) -> list:
    """The bookmarks that point at player pages, with levels kept valid after removals."""
    kept, depth = [], 0
    for level, title, page, *_ in outline:
        if page in hidden or page < 1:
            continue
        depth = min(level, depth + 1)
        kept.append([depth, title, page])
    return kept
