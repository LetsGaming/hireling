"""Splits a reference document into titled sections."""

from ..adventures.parser import Walker
from ..contract import Reference, ReferenceSection
from ..found import display_name
from ..layout import Block, content_lines
from ..pdf import Document, read_page
from ..segment import Words
from ..tables import find_grids
from .profile import ReferenceProfile


class ReferenceError(ValueError):
    """The file does not look like the document the profile describes."""


def parse(document: Document, profile: ReferenceProfile) -> Reference:
    if profile.max_pages is not None and document.page_count > profile.max_pages:
        raise ReferenceError("the file is longer than the document the profile describes")
    numbers = sorted(
        {n for first, last in profile.pages for n in range(first, min(last, document.page_count) + 1)}
    )
    pages = [read_page(document, n) for n in numbers]
    words = Words()
    for page in pages:
        for line in content_lines(page, profile.layout):
            words.learn(line.text)
    walker = Walker(profile, words)
    for page in pages:
        found = find_grids(document, page.number) if profile.tables else []
        walker.page(page, [Block(table.bbox, table) for table in found])
    # Text above the first heading has no name it could be looked up by.
    parts = [*walker.prelude.parts, *(part for scene in walker.scenes for part in (scene, *scene.parts))]
    sections = [
        ReferenceSection(title=display_name(part.title), text=part.text, page=part.page, level=part.level)
        for part in parts
        if part.title.strip() and part.text.strip()
    ]
    if not sections:
        raise ReferenceError("no section was found")
    return Reference(kind=profile.kind, sections=sections)
