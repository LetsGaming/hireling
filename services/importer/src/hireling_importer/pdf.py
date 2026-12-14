"""Positioned text and graphics of a PDF page. All PyMuPDF access goes through this module."""

from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

import pymupdf

# Must run before any other PyMuPDF call: the default loads a machine-learning layout model.
pymupdf.use_layout(False)

_TEXT_FLAGS = pymupdf.TEXTFLAGS_DICT & ~pymupdf.TEXT_PRESERVE_LIGATURES & ~pymupdf.TEXT_PRESERVE_IMAGES

BBox = tuple[float, float, float, float]
Document = pymupdf.Document


@dataclass(frozen=True)
class Span:
    text: str
    font: str
    size: float
    color: int
    bbox: BBox
    page: int


@dataclass(frozen=True)
class Line:
    spans: tuple[Span, ...]
    bbox: BBox

    @property
    def text(self) -> str:
        return "".join(span.text for span in self.spans).strip()


@dataclass(frozen=True)
class PageContent:
    number: int
    width: float
    height: float
    lines: tuple[Line, ...]
    frames: tuple[BBox, ...]
    """Images and filled shapes, the candidates for boxed sidebars."""


def open_pdf(path: Path | str) -> Document:
    return pymupdf.open(path)


# Some fonts declare a box many times the height of their letters. Lines of such a font then overlap
# their neighbours and lose their order.
_TALLEST = 2


def _height(span: dict) -> tuple[float, float]:
    """Top and bottom of a span, taken from its baseline where the font's own box is no use."""
    top, bottom = span["bbox"][1], span["bbox"][3]
    if bottom - top <= _TALLEST * span["size"]:
        return top, bottom
    baseline = span["origin"][1]
    return baseline - 0.8 * span["size"], baseline + 0.2 * span["size"]


def _box(span: dict) -> BBox:
    top, bottom = _height(span)
    return span["bbox"][0], top, span["bbox"][2], bottom


def read_lines(document: Document, number: int) -> tuple[Line, ...]:
    """`number` is the 1-based PDF page."""
    lines = []
    for block in document[number - 1].get_text("dict", flags=_TEXT_FLAGS)["blocks"]:
        for raw in block.get("lines", []):
            spans = tuple(
                Span(s["text"], s["font"], s["size"], s["color"], _box(s), number) for s in raw["spans"]
            )
            tops, bottoms = zip(*(_height(s) for s in raw["spans"]), strict=True)
            line = Line(spans, (raw["bbox"][0], min(tops), raw["bbox"][2], max(bottoms)))
            if line.text:
                lines.append(line)
    return tuple(lines)


def read_page(document: Document, number: int) -> PageContent:
    page = document[number - 1]
    frames = [tuple(image["bbox"]) for image in page.get_image_info()]
    frames += [tuple(drawing["rect"]) for drawing in page.get_drawings() if drawing.get("fill")]
    return PageContent(number, page.rect.width, page.rect.height, read_lines(document, number), tuple(frames))


def spans(document: Document, number: int) -> Iterator[Span]:
    for line in read_lines(document, number):
        yield from line.spans


def raw_tables(document: Document, number: int) -> list[tuple[BBox, list[list[str | None]]]]:
    """Grids found from ruling lines and cell fills."""
    found = document[number - 1].find_tables(use_layout=False)
    return [
        (tuple(table.bbox), table.extract())
        for table in found
        if table.row_count >= 2 and table.col_count >= 2
    ]


def open_pdf_bytes(data: bytes) -> Document:
    return pymupdf.open(stream=data, filetype="pdf")


# A small file can claim any size for a picture, and decoding it allocates that much memory.
_MAX_PIXELS = 40_000_000


class OversizedImage(ValueError):
    pass


# Compressions whose pixel size is the one the object declares.
_FILTERS = {
    "/FlateDecode",
    "/DCTDecode",
    "/LZWDecode",
    "/RunLengthDecode",
    "/CCITTFaxDecode",
    "/ASCII85Decode",
    "/ASCIIHexDecode",
}


def _filters_are_known(document: Document, xref: int) -> bool:
    """True when every filter is written out here and is one of the known ones."""
    kind, value = document.xref_get_key(xref, "Filter")
    if kind == "null":
        return True
    if kind == "name":
        return value in _FILTERS
    # An array may only list names: a reference inside it could name anything.
    return kind == "array" and all(f"/{name}" in _FILTERS for name in value.strip("[] ").split("/") if name)


def _declared(document: Document, xref: int, key: str) -> int | None:
    """A dimension of an image object, following one reference. None when it is not a positive integer."""
    kind, value = document.xref_get_key(xref, key)
    if kind == "xref":
        target = document.xref_object(int(value.split()[0]), compressed=True).strip()
        kind, value = ("int", target) if target.isdigit() else ("other", target)
    return int(value) if kind == "int" and int(value) > 0 else None


def _check_size(document: Document, xref: int) -> None:
    """Reads the declared size without decoding anything. What cannot be read is refused."""
    # JPEG 2000, for one, carries its real size inside the data, whatever the object says.
    if not _filters_are_known(document, xref):
        raise OversizedImage(f"object {xref}")
    width, height = (_declared(document, xref, key) for key in ("Width", "Height"))
    if width is None or height is None or width * height > _MAX_PIXELS:
        raise OversizedImage(f"object {xref}")


def page_images(document: Document, number: int) -> list[tuple[int, BBox]]:
    """Each picture of a page as its object number and where it lies."""
    # Locating the pictures decodes them, so one oversized picture rules out the whole page.
    page = document[number - 1]
    # Every picture of the file, not only those the page lists: they can be drawn indirectly.
    try:
        for xref in range(1, document.xref_length()):
            kind, value = document.xref_get_key(xref, "Subtype")
            # A subtype given by reference could name anything, a picture included.
            if kind == "xref" or value == "/Image":
                _check_size(document, xref)
    except OversizedImage:
        return []
    # Pictures written straight into a page are decoded as soon as the page is read, so no check can
    # come first. The memory limit of the importer's container is what bounds those.
    if any(info["width"] * info["height"] > _MAX_PIXELS for info in page.get_image_info()):
        return []
    infos = document[number - 1].get_image_info(xrefs=True)
    return [(info["xref"], tuple(info["bbox"])) for info in infos if info["xref"]]


def image_png(document: Document, xref: int, max_side: int, max_bytes: int) -> bytes:
    """A picture with its transparency, scaled down until it fits both limits."""
    _check_size(document, xref)
    kind, value = document.xref_get_key(xref, "SMask")
    if kind == "xref":
        _check_size(document, int(value.split()[0]))
    picture = pymupdf.Pixmap(document, xref)
    if picture.colorspace is None or picture.colorspace.n != 3:
        picture = pymupdf.Pixmap(pymupdf.csRGB, picture)
    if kind == "xref":
        mask = pymupdf.Pixmap(document, int(value.split()[0]))
        if (mask.width, mask.height) == (picture.width, picture.height):
            picture = pymupdf.Pixmap(picture, mask)
    side = max_side
    while True:
        scale = min(1, side / max(picture.width, picture.height))
        width, height = max(1, int(picture.width * scale)), max(1, int(picture.height * scale))
        scaled = picture if scale == 1 else pymupdf.Pixmap(picture, width, height, None)
        png = scaled.tobytes("png")
        if len(png) <= max_bytes or side <= 32:
            return png
        side = int(side * 0.8)
