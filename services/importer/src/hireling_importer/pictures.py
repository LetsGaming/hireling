"""The pictures of a book that are worth showing, and where each one lies."""

from collections import Counter

from .layout import content_lines
from .pdf import (
    BBox,
    Document,
    PageContent,
    PlacedImage,
    book_images,
    opaque_share_under,
    read_page,
)
from .profile import Profile

# A picture drawn more often than this is an ornament of the page design.
_MAX_USES = 2
# Anything narrower or lower than an inch, in points, is an icon or a rule.
_MIN_SIDE = 72
# A picture over more of the page than this is its background.
_MAX_COVER = 0.8
# A picture with text over more of it than this is the backing of a box or a column. Where a picture
# has clear parts, only what it paints counts, and text that runs around a figure stays off it.
_MAX_UNDER_TEXT = 0.15
# Without clear parts the whole rectangle counts, which text running beside a figure cuts into.
_MAX_RECTANGLE_UNDER_TEXT = 0.25


def _covered(bbox: BBox, page: PageContent) -> float:
    """The share of the page under the picture."""
    width = min(bbox[2], page.width) - max(bbox[0], 0)
    height = min(bbox[3], page.height) - max(bbox[1], 0)
    return max(width, 0) * max(height, 0) / (page.width * page.height)


def _is_backing(document: Document, image: PlacedImage, page: PageContent, profile: Profile) -> bool:
    x0, y0, x1, y1 = image.bbox
    over = [
        line.bbox
        for line in content_lines(page, profile.layout)
        if line.bbox[0] < x1 and line.bbox[2] > x0 and line.bbox[1] < y1 and line.bbox[3] > y0
    ]
    if not over:
        return False
    share = opaque_share_under(document, image, over)
    if share is not None:
        return share > _MAX_UNDER_TEXT
    covered = sum((min(c, x1) - max(a, x0)) * (min(d, y1) - max(b, y0)) for a, b, c, d in over)
    return covered > _MAX_RECTANGLE_UNDER_TEXT * (x1 - x0) * (y1 - y0)


def figures(document: Document, page: PageContent, images: list[PlacedImage], profile: Profile) -> list[BBox]:
    """Where the cut-out figures of a page lie: pictures with clear parts that are no backing."""
    lines = [line.bbox for line in content_lines(page, profile.layout)]
    found = []
    for image in images:
        share = opaque_share_under(document, image, lines)
        if share is not None and share <= _MAX_UNDER_TEXT:
            found.append(image.bbox)
    return found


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
                and not _is_backing(document, image, page, profile)
            ):
                taken.add(image.digest)
                found.setdefault(number, []).append(image)
    return found
