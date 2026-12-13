"""A copy of a book that holds nothing from its GM-only chapters."""

from pathlib import Path

import pymupdf

from .profile import Profile

_NOTICE = "GM only. This page is not in the player edition."


def player_pages(profile: Profile) -> set[int]:
    """1-based PDF pages a player may see: player chapters and the listed pages outside them.

    This is an allow list. A page the profile says nothing about stays hidden.
    """

    def pages(ranges) -> set[int]:
        return {page for first, last in ranges for page in range(first, last + 1)}

    listed = [chapter.pages for chapter in profile.chapters if chapter.audience == "player"]
    gm = [chapter.pages for chapter in profile.chapters if chapter.audience == "gm"]
    # A GM chapter wins over any other listing of the same page.
    return pages([*listed, *profile.player_pages]) - pages(gm)


def build(source: Path, profile: Profile, target: Path) -> bool:
    """Writes the edition. Returns False, writing nothing, when no page is left for players.

    Hidden pages become blank ones, so printed and PDF page numbers stay as in the full file.
    The edition is assembled from the allowed pages rather than cut down from the original, so
    objects, bookmarks, links and metadata that belonged to hidden pages cannot stay behind.
    """
    allowed = player_pages(profile)
    with pymupdf.open(source) as book:
        shown = allowed & set(range(1, book.page_count + 1))
        if not shown:
            return False
        with pymupdf.open() as edition:
            for index in range(book.page_count):
                if index + 1 in shown:
                    edition.insert_pdf(
                        book, from_page=index, to_page=index, links=False, annots=False, widgets=False
                    )
                    # Pages often share one resource list. Keep only what this page draws, or a
                    # hidden page's images travel along.
                    edition[-1].clean_contents(sanitize=True)
                else:
                    rect = book[index].rect
                    page = edition.new_page(width=rect.width, height=rect.height)
                    page.insert_text((36, 48), _NOTICE, fontsize=11)
            edition.set_toc(_allowed_outline(book.get_toc(), shown))
            edition.set_metadata({})
            if labels := book.get_page_labels():
                edition.set_page_labels(labels)
            edition.save(target, garbage=4, deflate=True)
    return True


def _allowed_outline(outline: list, shown: set[int]) -> list:
    """The bookmarks that point at shown pages, with levels kept valid after removals."""
    kept, depth = [], 0
    for level, title, page, *_ in outline:
        if page not in shown:
            continue
        depth = min(level, depth + 1)
        kept.append([depth, title, page])
    return kept
