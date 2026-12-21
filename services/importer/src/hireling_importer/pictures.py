"""The pictures of a book that are worth showing, and where each one lies."""

from collections import Counter

from .layout import content_lines
from .pdf import BBox, Document, PageContent, PlacedImage, book_images, read_page
from .profile import Profile

# A picture drawn more often than this is an ornament of the page design.
_MAX_USES = 2
# Anything narrower or lower than an inch, in points, is an icon or a rule.
_MIN_SIDE = 72
# A picture over more of the page than this is its background.
_MAX_COVER = 0.8
# More lines of text than a caption mean the picture is the backing of a box or a column.
_MAX_LINES_OVER = 2


def _covered(bbox: BBox, page: PageContent) -> float:
    """The share of the page under the picture."""
    width = min(bbox[2], page.width) - max(bbox[0], 0)
    height = min(bbox[3], page.height) - max(bbox[1], 0)
    return max(width, 0) * max(height, 0) / (page.width * page.height)


def _lines_over(bbox: BBox, page: PageContent, profile: Profile) -> int:
    return sum(
        bbox[0] <= (line.bbox[0] + line.bbox[2]) / 2 <= bbox[2]
        and bbox[1] <= (line.bbox[1] + line.bbox[3]) / 2 <= bbox[3]
        for line in content_lines(page, profile.layout)
    )


def find_pictures(document: Document, profile: Profile) -> dict[int, list[PlacedImage]]:
    """By 1-based PDF page, over the pages of the chapters."""
    numbers = sorted(
        {
            number
            for chapter in profile.chapters
            for number in range(chapter.pages[0], min(chapter.pages[1], document.page_count) + 1)
        }
    )
    placed = book_images(document, numbers)
    uses = Counter(image.digest for images in placed.values() for image in images)
    taken: set[bytes] = set()
    found: dict[int, list[PlacedImage]] = {}
    for number, images in placed.items():
        candidates = [
            image
            for image in images
            if uses[image.digest] <= _MAX_USES
            and min(image.bbox[2] - image.bbox[0], image.bbox[3] - image.bbox[1]) >= _MIN_SIDE
        ]
        if not candidates:
            continue
        page = read_page(document, number)
        for image in candidates:
            if (
                image.digest not in taken
                and 0 < _covered(image.bbox, page) <= _MAX_COVER
                and _lines_over(image.bbox, page, profile) <= _MAX_LINES_OVER
            ):
                taken.add(image.digest)
                found.setdefault(number, []).append(image)
    return found
