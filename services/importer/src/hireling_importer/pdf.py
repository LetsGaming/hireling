"""Positioned text and graphics of a PDF page. All PyMuPDF access goes through this module."""

from collections.abc import Callable, Iterable, Iterator, Sequence
from dataclasses import dataclass
from math import ceil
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
_JPEG_QUALITY = 80


class OversizedImage(ValueError):
    pass


# JPEG 2000 keeps its size inside the data, whatever the object says.
_JPX = ("/JPXDecode", "[/JPXDecode]", "[ /JPXDecode ]")
_JP2_SIGNATURE = b"\x00\x00\x00\x0cjP  "
# The start of a codestream, followed by its size marker.
_CODESTREAM = b"\xff\x4f\xff\x51"
_MAX_COMPONENTS = 4


def _codestream(data: bytes) -> bytes:
    """The codestream of JPEG 2000 data, which may be wrapped in the boxes of a JP2 file."""
    if not data.startswith(_JP2_SIGNATURE):
        return data
    at = 0
    while at + 8 <= len(data):
        length, kind, header = int.from_bytes(data[at : at + 4]), data[at + 4 : at + 8], 8
        if length == 1:
            length, header = int.from_bytes(data[at + 8 : at + 16]), 16
        if kind == b"jp2c":
            return data[at + header :]
        if length < header:
            break
        at += length
    return b""


def _palettes_fit(boxes: bytes) -> bool:
    """A palette turns one component into as many channels as it lists, whatever the size marker says."""
    at = boxes.find(b"pclr")
    # Every match is judged, so that none can stand in for another.
    while at >= 0:
        # The box holds the number of entries in two bytes, then the number of channels.
        channels = boxes[at + 6 : at + 7]
        if not channels or channels[0] > _MAX_COMPONENTS:
            return False
        at = boxes.find(b"pclr", at + 4)
    return True


def _jpx_fits(data: bytes) -> bool:
    """Whether the size the codestream itself declares is within the limit."""
    stream = _codestream(data)
    if not stream.startswith(_CODESTREAM) or len(stream) < 42:
        return False
    if not _palettes_fit(data[: len(data) - len(stream)]):
        return False
    # Marker segment: length, capabilities, width, height, two offsets, four tile values, components.
    width, height = int.from_bytes(stream[8:12]), int.from_bytes(stream[12:16])
    components = int.from_bytes(stream[40:42])
    return 0 < width * height <= _MAX_PIXELS and 0 < components <= _MAX_COMPONENTS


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
    if document.xref_get_key(xref, "Filter")[1] in _JPX:
        if not _jpx_fits(document.xref_stream_raw(xref) or b""):
            raise OversizedImage(f"object {xref}")
    elif not _filters_are_known(document, xref):
        raise OversizedImage(f"object {xref}")
    width, height = (_declared(document, xref, key) for key in ("Width", "Height"))
    if width is None or height is None or width * height > _MAX_PIXELS:
        raise OversizedImage(f"object {xref}")


def _holds_oversized(document: Document) -> bool:
    # Every picture of the file, not only those the page lists: they can be drawn indirectly.
    try:
        for xref in range(1, document.xref_length()):
            kind, value = document.xref_get_key(xref, "Subtype")
            # A subtype given by reference could name anything, a picture included.
            if kind == "xref" or value == "/Image":
                _check_size(document, xref)
    except OversizedImage:
        return True
    return False


@dataclass(frozen=True)
class PlacedImage:
    xref: int
    bbox: BBox
    digest: bytes
    """Equal for equal pictures, also where the file holds them twice."""
    transform: tuple[float, ...]
    """Takes the unit square of the picture to where it lies on the page."""


def _placed(document: Document, number: int) -> list[PlacedImage]:
    # Pictures written straight into a page are decoded as soon as the page is read, so no check can
    # come first. The memory limit of the importer's container is what bounds those.
    if any(info["width"] * info["height"] > _MAX_PIXELS for info in document[number - 1].get_image_info()):
        return []
    infos = document[number - 1].get_image_info(xrefs=True, hashes=True)
    return [
        PlacedImage(info["xref"], tuple(info["bbox"]), info["digest"], tuple(info["transform"]))
        for info in infos
        if info["xref"]
    ]


def book_images(document: Document, numbers: Iterable[int]) -> dict[int, list[PlacedImage]]:
    """The pictures of each of these pages. The file is checked once, not once for each page."""
    # Locating the pictures decodes them, so one oversized picture rules out all of them.
    if _holds_oversized(document):
        return {}
    return {number: _placed(document, number) for number in numbers}


def page_images(document: Document, number: int) -> list[tuple[int, BBox]]:
    """Each picture of a page as its object number and where it lies."""
    found = book_images(document, [number]).get(number, [])
    return [(image.xref, image.bbox) for image in found]


def _decoded(document: Document, xref: int) -> pymupdf.Pixmap:
    """A picture in RGB with its transparency."""
    _check_size(document, xref)
    kind, value = document.xref_get_key(xref, "SMask")
    if kind == "xref":
        _check_size(document, int(value.split()[0]))
    picture = pymupdf.Pixmap(document, xref)
    if picture.colorspace is None or picture.colorspace.n != 3:
        picture = pymupdf.Pixmap(pymupdf.csRGB, picture)
    # JPEG 2000 can carry its transparency itself.
    if kind == "xref" and not picture.alpha:
        mask = pymupdf.Pixmap(document, int(value.split()[0]))
        # A mask of another size is stretched over the picture: without it the clear parts turn black.
        if (mask.width, mask.height) != (picture.width, picture.height):
            mask = pymupdf.Pixmap(mask, picture.width, picture.height, None)
        picture = pymupdf.Pixmap(picture, mask)
    return picture


# Enough to tell how much of a picture lies under text, and quick to count.
_MASK_SIDE = 200
_OPAQUE = 128


def _transparency(document: Document, xref: int) -> pymupdf.Pixmap | None:
    """One byte per pixel, how opaque it is. None where the picture has no clear parts to tell apart."""
    _check_size(document, xref)
    kind, value = document.xref_get_key(xref, "SMask")
    if kind == "xref":
        mask = int(value.split()[0])
        _check_size(document, mask)
        return pymupdf.Pixmap(document, mask)
    # JPEG 2000 can carry its transparency itself.
    if document.xref_get_key(xref, "Filter")[1] in _JPX:
        picture = _decoded(document, xref)
        return pymupdf.Pixmap(None, picture) if picture.alpha else None
    return None


def opaque_share_under(document: Document, image: PlacedImage, boxes: Sequence[BBox]) -> float | None:
    """The share of a picture's opaque area that lies under these boxes of the page.

    None where the picture's transparency says nothing: it has none, cannot be read or hides all of it.
    """
    try:
        mask = _transparency(document, image.xref)
        if mask is None:
            return None
        scale = min(1, _MASK_SIDE / max(mask.width, mask.height))
        width, height = max(1, int(mask.width * scale)), max(1, int(mask.height * scale))
        if scale < 1:
            mask = pymupdf.Pixmap(mask, width, height, None)
    except (ValueError, RuntimeError, pymupdf.mupdf.FzErrorBase):
        return None
    samples, stride, step = mask.samples, mask.stride, mask.n
    opaque = {
        (x, y)
        for y in range(height)
        for x in range(width)
        if samples[y * stride + x * step + step - 1] >= _OPAQUE
    }
    if not opaque:
        return None
    to_picture = ~pymupdf.Matrix(*image.transform)
    under: set[tuple[int, int]] = set()
    for box in boxes:
        area = pymupdf.Rect(box) * to_picture
        under |= {
            (x, y)
            for x in range(max(0, int(area.x0 * width)), min(width, ceil(area.x1 * width)))
            for y in range(max(0, int(area.y0 * height)), min(height, ceil(area.y1 * height)))
        }
    return len(under & opaque) / len(opaque)


def _fitted(
    picture: pymupdf.Pixmap, max_side: int, max_bytes: int, encode: Callable[[pymupdf.Pixmap], bytes]
) -> tuple[bytes, int, int]:
    """Scaled down until it fits both limits, with the size it ended at."""
    side = max_side
    while True:
        scale = min(1, side / max(picture.width, picture.height))
        width, height = max(1, int(picture.width * scale)), max(1, int(picture.height * scale))
        scaled = picture if scale == 1 else pymupdf.Pixmap(picture, width, height, None)
        data = encode(scaled)
        if len(data) <= max_bytes or side <= 32:
            return data, width, height
        side = int(side * 0.8)


def image_png(document: Document, xref: int, max_side: int, max_bytes: int) -> bytes:
    """A picture with its transparency, scaled down until it fits both limits."""
    picture = _decoded(document, xref)
    return _fitted(picture, max_side, max_bytes, lambda p: p.tobytes("png"))[0]


def _on_white(picture: pymupdf.Pixmap) -> pymupdf.Pixmap:
    """The picture as it lies on paper."""
    with pymupdf.open() as sheet:
        page = sheet.new_page(width=picture.width, height=picture.height)
        page.insert_image(page.rect, pixmap=picture)
        return page.get_pixmap(alpha=False)


def image_file(document: Document, xref: int, max_side: int, max_bytes: int) -> tuple[bytes, int, int]:
    """A picture as a JPEG to show, its clear parts white, with its size."""
    picture = _decoded(document, xref)

    def encode(scaled: pymupdf.Pixmap) -> bytes:
        flat = _on_white(scaled) if scaled.alpha else scaled
        return flat.tobytes("jpeg", jpg_quality=_JPEG_QUALITY)

    return _fitted(picture, max_side, max_bytes, encode)
