import pymupdf
import pytest

from hireling_importer.pdf import OversizedImage, image_png, open_pdf, page_images


def book_with_a_huge_declared_image(tmp_path, key: str) -> str:
    path = tmp_path / "bomb.pdf"
    with pymupdf.open() as book:
        page = book.new_page()
        pixels = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 8, 8), False)
        page.insert_image(pymupdf.Rect(10, 10, 200, 200), pixmap=pixels)
        xref = page.get_images()[0][0]
        book.xref_set_key(xref, key, "10000000")
        book.save(path)
    return str(path)


@pytest.mark.parametrize("key", ["Width", "Height"])
def test_an_image_that_claims_to_be_enormous_is_never_decoded(tmp_path, key: str) -> None:
    with open_pdf(book_with_a_huge_declared_image(tmp_path, key)) as book:
        xref = book[0].get_images()[0][0]
        assert page_images(book, 1) == []
        with pytest.raises(OversizedImage):
            image_png(book, xref, 512, 400_000)


def test_a_size_given_by_reference_is_followed(tmp_path) -> None:
    path = tmp_path / "indirect.pdf"
    with pymupdf.open() as book:
        page = book.new_page()
        pixels = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 8, 8), False)
        page.insert_image(pymupdf.Rect(10, 10, 200, 200), pixmap=pixels)
        xref = page.get_images()[0][0]
        for key, value in (("Width", "10000000"), ("Height", "8")):
            number = book.get_new_xref()
            book.update_object(number, value)
            book.xref_set_key(xref, key, f"{number} 0 R")
        book.save(path)
    with open_pdf(path) as book, pytest.raises(OversizedImage):
        image_png(book, book[0].get_images()[0][0], 512, 400_000)


@pytest.mark.parametrize("value", ["100000.5", "null", "-4", "(large)"])
def test_a_size_that_is_not_a_positive_whole_number_is_refused(tmp_path, value: str) -> None:
    with open_pdf(book_with_a_huge_declared_image(tmp_path, "Width")) as book:
        xref = book[0].get_images()[0][0]
        book.xref_set_key(xref, "Width", value)
        with pytest.raises(OversizedImage):
            image_png(book, xref, 512, 400_000)


def test_a_jpeg_2000_picture_is_refused(tmp_path) -> None:
    # Its pixel size lives inside the compressed data and can differ from what the object declares.
    with open_pdf(book_with_a_huge_declared_image(tmp_path, "Width")) as book:
        xref = book[0].get_images()[0][0]
        book.xref_set_key(xref, "Width", "8")
        book.xref_set_key(xref, "Filter", "/JPXDecode")
        with pytest.raises(OversizedImage):
            image_png(book, xref, 512, 400_000)
