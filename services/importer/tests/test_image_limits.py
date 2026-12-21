import pymupdf
import pytest

from hireling_importer.pdf import OversizedImage, _jpx_fits, image_png, open_pdf, page_images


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


@pytest.mark.parametrize("wrap", ["{0} 0 R", "[{0} 0 R]", "/SomethingNew"])
def test_a_filter_that_cannot_be_read_directly_is_refused(tmp_path, wrap: str) -> None:
    with open_pdf(book_with_a_huge_declared_image(tmp_path, "Width")) as book:
        xref = book[0].get_images()[0][0]
        book.xref_set_key(xref, "Width", "8")
        number = book.get_new_xref()
        book.update_object(number, "/JPXDecode")
        book.xref_set_key(xref, "Filter", wrap.format(number))
        with pytest.raises(OversizedImage):
            image_png(book, xref, 512, 400_000)


def test_an_oversized_picture_anywhere_in_the_file_rules_out_every_picture(tmp_path) -> None:
    # Pictures can be drawn through patterns, fonts or masks that a page listing does not show.
    path = tmp_path / "hidden.pdf"
    with pymupdf.open() as book:
        page = book.new_page()
        pixels = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 8, 8), False)
        page.insert_image(pymupdf.Rect(10, 10, 200, 200), pixmap=pixels)
        unlisted = book.get_new_xref()
        book.update_object(unlisted, "<< /Type /XObject /Subtype /Image /Width 100000 /Height 100000 >>")
        book.save(path)
    with open_pdf(path) as book:
        assert page_images(book, 1) == []


def jpx(width: int, height: int, components: int = 3, boxed: bool = False) -> bytes:
    """The start of JPEG 2000 data, as far as its size."""
    fields = [(47, 2), (0, 2), (width, 4), (height, 4), *[(0, 4)] * 6, (components, 2)]
    stream = b"\xff\x4f\xff\x51" + b"".join(value.to_bytes(size) for value, size in fields)
    if not boxed:
        return stream
    signature = b"\x00\x00\x00\x0cjP  \r\n\x87\n"
    return signature + (len(stream) + 8).to_bytes(4) + b"jp2c" + stream


@pytest.mark.parametrize("boxed", [False, True])
def test_a_jpeg_2000_picture_is_judged_by_the_size_in_its_data(boxed: bool) -> None:
    assert _jpx_fits(jpx(1700, 2133, boxed=boxed))
    assert not _jpx_fits(jpx(100_000, 100_000, boxed=boxed))
    assert not _jpx_fits(jpx(100, 100, components=200, boxed=boxed))
    assert not _jpx_fits(jpx(100, 100, boxed=boxed)[:20])


def with_palette(channels: int) -> bytes:
    plain = jpx(4000, 4000, components=1, boxed=True)
    at = plain.index(b"jp2c") - 4
    palette = (15).to_bytes(4) + b"pclr" + (256).to_bytes(2) + channels.to_bytes(1) + bytes(4)
    return plain[:at] + (len(palette) + 8).to_bytes(4) + b"jp2h" + palette + plain[at:]


def test_a_palette_may_not_add_more_channels_than_a_picture_has() -> None:
    """A palette turns one component into as many channels as it lists, whatever the size marker says."""
    assert _jpx_fits(with_palette(3))
    assert not _jpx_fits(with_palette(24))
    # A second, harmless looking one does not cover for it.
    assert not _jpx_fits(with_palette(3).replace(b"jp2c", b"pclr\x01\x00\x18jp2c", 1))
    cut = with_palette(3)
    assert not _jpx_fits(cut[: cut.index(b"pclr") + 4] + cut[cut.index(b"jp2c") - 4 :])


def test_a_jpeg_2000_object_without_data_is_refused(tmp_path) -> None:
    with open_pdf(book_with_a_huge_declared_image(tmp_path, "Width")) as book:
        number = book.get_new_xref()
        book.update_object(number, "<< /Subtype /Image /Width 8 /Height 8 /Filter /JPXDecode >>")
        assert book.xref_stream_raw(number) is None
        with pytest.raises(OversizedImage):
            image_png(book, number, 512, 400_000)
