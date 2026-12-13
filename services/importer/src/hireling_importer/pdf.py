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


def read_lines(document: Document, number: int) -> tuple[Line, ...]:
    """`number` is the 1-based PDF page."""
    lines = []
    for block in document[number - 1].get_text("dict", flags=_TEXT_FLAGS)["blocks"]:
        for raw in block.get("lines", []):
            spans = tuple(
                Span(s["text"], s["font"], s["size"], s["color"], tuple(s["bbox"]), number)
                for s in raw["spans"]
            )
            line = Line(spans, tuple(raw["bbox"]))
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
