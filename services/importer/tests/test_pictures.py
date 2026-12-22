import time

import pymupdf
import pytest
import yaml
from fastapi.testclient import TestClient

from hireling_importer import app as service
from hireling_importer import draft as draft_module
from hireling_importer.draft import build_draft, picture_name
from hireling_importer.pdf import image_file, open_pdf
from hireling_importer.pictures import find_pictures
from hireling_importer.profile import Profile, load_profile
from hireling_importer.segment import segment


def _profile(**over) -> Profile:
    return Profile.model_validate(
        {
            "id": "pictured",
            "name": "Pictured",
            "test": True,
            "layout": {"bottom": 780, "right": 580},
            "headings": [{"font": "Helvetica-Bold", "size": 16, "level": 1}],
            "bookmark_min_size": 16,
            "chapters": [
                {"number": 1, "title": "Rules", "audience": "player", "pages": [1, 3]},
                {"number": 2, "title": "Secrets", "audience": "gm", "pages": [4, 4]},
            ],
            "terms": load_profile("synthetic").terms.model_dump(),
            **over,
        }
    )


def _art(seed: int, side: int = 40) -> pymupdf.Pixmap:
    pixels = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, side, side), False)
    pixels.clear_with(seed)
    return pixels


def _heading(page, y: float, text: str) -> None:
    page.insert_text((50, y), text, fontname="hebo", fontsize=16)
    page.insert_text((50, y + 24), f"The words under {text} stand here.", fontsize=10)


def _picture(page, rect: tuple, seed: int) -> None:
    page.insert_image(pymupdf.Rect(*rect), pixmap=_art(seed), keep_proportion=False)


@pytest.fixture
def book(tmp_path):
    path = tmp_path / "pictured.pdf"
    with pymupdf.open() as made:
        for _ in range(4):
            made.new_page(width=600, height=800)
        pages = [made[number] for number in range(4)]
        _heading(pages[0], 60, "Lanterns")
        _picture(pages[0], (50, 120, 250, 300), 10)
        _heading(pages[0], 340, "Ropes")
        # An icon, an ornament on every page, a background and art behind a column of text.
        _picture(pages[0], (400, 400, 440, 440), 20)
        for page in pages:
            _picture(page, (480, 20, 570, 110), 30)
        _picture(pages[1], (0, 0, 600, 800), 40)
        _picture(pages[1], (40, 40, 300, 300), 50)
        for row in range(12):
            text = "A line of text over the art, from one side to the other."
            pages[1].insert_text((45, 70 + 18 * row), text, fontsize=10)
        _picture(pages[2], (50, 40, 250, 200), 60)
        _heading(pages[2], 260, "Boats")
        _heading(pages[3], 60, "The cellar")
        _picture(pages[3], (50, 120, 250, 300), 70)
        made.save(path)
    return path


def test_only_pictures_worth_showing_are_kept(book) -> None:
    with open_pdf(book) as document:
        found = find_pictures(document, _profile())
    assert {page: len(images) for page, images in found.items()} == {1: 1, 3: 1, 4: 1}


def _cut_out(opaque: tuple[int, int, int, int]) -> pymupdf.Pixmap:
    """A picture that is clear everywhere but in one rectangle of its own pixels."""
    x0, y0, x1, y1 = opaque
    samples = bytearray()
    for y in range(100):
        for x in range(100):
            samples += bytes((90, 40, 20, 255)) if x0 <= x < x1 and y0 <= y < y1 else bytes(4)
    return pymupdf.Pixmap(pymupdf.csRGB, 100, 100, samples, True)


def _lines(page, x: float, y: float, count: int) -> None:
    for row in range(count):
        page.insert_text((x, y + 14 * row), "Words that run around the art", fontsize=10)


def _kept(tmp_path, draw) -> int:
    path = tmp_path / "one.pdf"
    with pymupdf.open() as made:
        draw(made.new_page(width=600, height=800))
        made.save(path)
    with open_pdf(path) as document:
        return len(find_pictures(document, _profile()).get(1, []))


def test_text_on_the_clear_part_of_a_cut_out_does_not_count(tmp_path) -> None:
    def draw(page) -> None:
        page.insert_image(pymupdf.Rect(50, 50, 450, 450), pixmap=_cut_out((0, 0, 40, 100)))
        _lines(page, 230, 70, 26)

    assert _kept(tmp_path, draw) == 1


def test_a_cut_out_under_text_is_a_backing(tmp_path) -> None:
    def draw(page) -> None:
        # Opaque only where the words are, although they cover little of its rectangle.
        page.insert_image(pymupdf.Rect(50, 50, 450, 450), pixmap=_cut_out((0, 0, 40, 20)))
        _lines(page, 55, 65, 5)

    assert _kept(tmp_path, draw) == 0


def test_text_that_only_clips_an_opaque_picture_does_not_count(tmp_path) -> None:
    def draw(page) -> None:
        _picture(page, (50, 50, 450, 450), 10)
        _lines(page, 370, 70, 8)

    assert _kept(tmp_path, draw) == 1


def test_a_picture_goes_to_the_entry_it_stands_in(book) -> None:
    with open_pdf(book) as document:
        profile = _profile()
        entries = segment(document, profile, pictures=find_pictures(document, profile))
        plain = segment(document, profile)
    held = {entry.title: [page for page, _ in entry.pictures] for entry in entries if entry.pictures}
    # The one at the top of page 3 stands above the heading of that page.
    assert held == {"Lanterns": [1], "Boats": [3], "The cellar": [4]}
    assert [entry.paragraphs for entry in entries] == [entry.paragraphs for entry in plain]


def test_the_draft_lists_the_pictures_and_writes_their_files(book, tmp_path) -> None:
    target = tmp_path / "out"
    target.mkdir()
    draft = build_draft(book, _profile(), pictures=target)
    rules = {rule["id"]: rule for rule in draft.definition["ruleEntries"]}
    assert [rules[p.entry]["title"] for p in draft.pictures] == ["Lanterns", "Boats", "The cellar"]
    assert rules[draft.pictures[2].entry]["audience"] == "gm"
    for picture in draft.pictures:
        assert (target / picture_name(picture.number)).stat().st_size > 0
    assert draft.public_images is False
    assert build_draft(book, _profile(public_images=True)).public_images is True


def test_a_mask_of_another_size_does_not_turn_the_picture_black(tmp_path) -> None:
    path = tmp_path / "masked.pdf"
    with pymupdf.open() as made:
        page = made.new_page()
        clear = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 40, 40), True)
        clear.clear_with(0)
        page.insert_image(pymupdf.Rect(10, 10, 200, 200), pixmap=clear)
        xref = page.get_images()[0][0]
        mask = int(made.xref_get_key(xref, "SMask")[1].split()[0])
        made.update_stream(mask, bytes(20 * 20))
        made.xref_set_key(mask, "Width", "20")
        made.xref_set_key(mask, "Height", "20")
        made.save(path)
    with open_pdf(path) as document:
        data, width, height = image_file(document, document[0].get_images()[0][0], 900, 200_000)
    assert (width, height) == (40, 40)
    # Clear parts are paper, never black.
    assert min(pymupdf.Pixmap(data).pixel(5, 5)) > 240


def test_a_job_serves_its_pictures_by_number(book, tmp_path, monkeypatch) -> None:
    monkeypatch.setenv("HIRELING_IMPORTER_WORK_DIR", str(tmp_path / "work"))
    own = yaml.safe_dump(_profile().model_dump(mode="json", exclude_defaults=True))
    with TestClient(service.app) as client:
        files = {"file": ("book.pdf", book.read_bytes()), "profile_file": ("profile.yaml", own)}
        job = client.post("/jobs", files=files).json()["id"]
        for _ in range(600):
            if client.get(f"/jobs/{job}").json()["status"] not in ("queued", "running"):
                break
            time.sleep(0.05)
        listed = client.get(f"/jobs/{job}/draft").json()["pictures"]
        assert [picture["number"] for picture in listed] == [1, 2, 3]
        served = client.get(f"/jobs/{job}/pictures/1")
        assert served.status_code == 200
        assert served.headers["content-type"] == "image/jpeg"
        assert client.get(f"/jobs/{job}/pictures/4").status_code == 404
        assert client.get(f"/jobs/{job}/pictures/..%2Fsource.pdf").status_code in (404, 422)
        assert client.get(f"/jobs/{'0' * 32}/pictures/1").status_code == 404


def test_a_picture_the_library_cannot_decode_costs_only_that_picture(book, tmp_path, monkeypatch) -> None:
    real = draft_module.image_file
    calls = []

    def broken_first(*args):
        calls.append(args)
        if len(calls) == 1:
            raise pymupdf.mupdf.FzErrorSyntax("broken")
        return real(*args)

    monkeypatch.setattr(draft_module, "image_file", broken_first)
    target = tmp_path / "out"
    target.mkdir()
    draft = build_draft(book, _profile(), pictures=target)
    assert [picture.number for picture in draft.pictures] == [1, 2]


def _pictured_entries(tmp_path, draw, **over):
    path = tmp_path / "placed.pdf"
    with pymupdf.open() as made:
        draw(made.new_page(width=600, height=800))
        made.save(path)
    with open_pdf(path) as document:
        profile = _profile(**over)
        entries = segment(document, profile, pictures=find_pictures(document, profile))
    return {entry.title: len(entry.pictures) for entry in entries if entry.kind != "chapter"}


def _section(page, x: float, y: float, title: str, size: int = 16, lines: int = 6) -> None:
    page.insert_text((x, y), title, fontname="hebo", fontsize=size)
    for row in range(lines):
        page.insert_text((x, y + 24 + 14 * row), f"Plain words of {title} here.", fontsize=10)


def test_a_picture_goes_to_the_text_nearest_in_its_column(tmp_path) -> None:
    def draw(page) -> None:
        _section(page, 40, 60, "Lanterns", lines=30)
        _picture(page, (340, 60, 520, 260), 10)
        _section(page, 340, 300, "Ropes", lines=20)
        # Above its heading in the column, but right under text of the entry before.
        _section(page, 340, 600, "Boats")

    held = _pictured_entries(tmp_path, draw)
    assert held == {"Lanterns": 0, "Ropes": 1, "Boats": 0}


def test_a_page_of_one_section_gives_it_every_picture(tmp_path) -> None:
    def draw(page) -> None:
        _section(page, 40, 60, "Lanterns", lines=4)
        _section(page, 40, 200, "Wicks", size=13, lines=20)
        _picture(page, (320, 260, 520, 460), 10)

    levels = [
        {"font": "Helvetica-Bold", "size": 16, "level": 1},
        {"font": "Helvetica-Bold", "size": 13, "level": 2},
    ]
    assert _pictured_entries(tmp_path, draw, headings=levels) == {"Lanterns": 1, "Wicks": 0}
