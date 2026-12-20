import base64
import json
from dataclasses import replace

import pymupdf
import pytest
from conftest import ROOT, SHEET_DEFINITION, SHEETS
from fastapi.testclient import TestClient

from hireling_importer.app import app
from hireling_importer.pdf import Line, Span
from hireling_importer.sheets import IMPORTERS, SheetError, load_sheet_profile, read_sheets
from hireling_importer.sheets.assemble import Definition, character
from hireling_importer.sheets.premade import Choose, _listed

OWNER_ONLY = ("ferrywoman", "cannot swim", "seventh beacon", "drowned bell", "causeway lamps")


@pytest.fixture(scope="module")
def parsed():
    return read_sheets(SHEETS.read_bytes(), load_sheet_profile("synthetic"))


@pytest.fixture(scope="module")
def characters(parsed):
    definition = Definition.model_validate(SHEET_DEFINITION)
    return [character(sheet, definition) for sheet in parsed]


def test_each_format_is_registered_on_its_own() -> None:
    assert load_sheet_profile("synthetic").format in IMPORTERS


def test_one_file_holds_several_characters_of_two_pages_each(characters) -> None:
    assert [(c.data.name, c.pages) for c in characters] == [("Wren Aldous", [1, 2]), ("Osk Ferrow", [3, 4])]


def test_the_cover_fills_the_public_card(characters) -> None:
    first, second = (c.data for c in characters)
    assert first.fields == {
        "calling": "Lamp Warden",
        "home": "Saltmarsh Quay",
        "keywords": ["WARDEN", "LAMPBORN", "SEVENTH STAIR"],
    }
    assert second.fields["keywords"] == ["WARDEN", "LAMPBORN"]
    assert first.intro.split("\n\n") == [
        "A Light In The Fog",
        "Wren has walked the causeway since before the flood and knows which boards will hold.",
        "KEEP THE LAMPS LIT",
    ]


def test_attributes_and_skills_are_read_under_the_definition_ids(characters) -> None:
    first = characters[0]
    assert first.data.attributes == {"might": 3, "nimbleness": 4, "grit": 3, "wit": 2, "nerve": 3}
    assert first.skills == {"climb": 4, "listen": 3, "deep-lore": 5}


def test_pools_take_their_maximum_from_the_sheet(characters) -> None:
    pools = [{k: (v.value, v.max) for k, v in c.data.pools.items()} for c in characters]
    assert pools == [
        {"vigour": (0, 8), "spark": (2, 2), "ember": (3, 3)},
        {"vigour": (0, 6), "spark": (1, 1)},
    ]


def test_talents_come_with_their_text(characters) -> None:
    abilities = {a.label: (a.id, a.text) for a in characters[0].data.abilities}
    assert list(abilities) == ["Lamplight Vow", "Second Wind", "Gutter Sense", "Night Watch"]
    assert abilities["Lamplight Vow"] == ("lamplight-vow", "Allies within 10 m gain +2 dice on Dread Tests.")
    assert abilities["Second Wind"] == ("second-wind", "Cost: one Spark. Remove all Daze.")
    assert abilities["Gutter Sense"] == (
        "sheet-gutter-sense",
        "DN: 5 Range: 10 m You notice when a flame is about to die.",
    )
    assert abilities["Night Watch"] == ("sheet-night-watch", None)


def test_weapons_and_gear_are_items(characters) -> None:
    assert [(i.label, i.id) for i in characters[0].data.items] == [
        ("Billhook", "billhook"),
        ("Hand crossbow", "hand-crossbow"),
        ("Tin lantern of the Seventh Stair", None),
        ("Chalk x 3", None),
        ("Rope (twenty paces, tarred)", None),
    ]


def test_owner_only_blocks_are_background_wherever_they_sit(characters) -> None:
    headings = [[block.heading for block in c.data.background] for c in characters]
    wanted = {"Background", "Connections", "Secrets", "Objectives", "The Brass Bell", "Equipment Notes"}
    assert set(headings[0]) == wanted
    assert set(headings[1]) == wanted
    text = {block.heading: block.text for block in characters[1].data.background}
    assert text["Objectives"] == "• Relight the seventh beacon.\n• Find the old keeper."
    assert "• Owes the ferrywoman a favour." in text["Connections"]


def test_a_block_listed_to_choose_from_comes_as_options_none_kept_yet(parsed) -> None:
    profile = load_sheet_profile("synthetic")
    chosen = profile.model_copy(
        update={
            "sheet": profile.sheet.model_copy(update={"choose": [Choose(heading="Objectives", min=1, max=1)]})
        }
    )
    definition = Definition.model_validate(SHEET_DEFINITION)
    sheets = [character(sheet, definition) for sheet in read_sheets(SHEETS.read_bytes(), chosen)]
    block = {b.heading: b for b in sheets[1].data.background}["Objectives"]
    assert block.text == ""
    assert block.choose == 1
    assert block.most == 1
    assert [(c.text, c.kept) for c in block.choices or []] == [
        ("Relight the seventh beacon.", False),
        ("Find the old keeper.", False),
    ]
    other = {b.heading: b for b in sheets[1].data.background}["Secrets"]
    assert other.choices is None
    assert other.text


def test_the_profile_names_the_blocks_kept_from_the_gm() -> None:
    profile = load_sheet_profile("synthetic")
    chosen = profile.model_copy(update={"sheet": profile.sheet.model_copy(update={"gm_hidden": ["secrets"]})})
    definition = Definition.model_validate(SHEET_DEFINITION)
    sheets = [character(sheet, definition) for sheet in read_sheets(SHEETS.read_bytes(), chosen)]
    blocks = {b.heading: b for b in sheets[1].data.background}
    assert blocks["Secrets"].gmHidden is True
    assert blocks["Objectives"].gmHidden is None


def test_owner_only_text_reaches_no_other_part(characters) -> None:
    for entry in characters:
        outside = entry.model_dump(exclude={"data": {"background", "portrait"}})
        shared = json.dumps(outside, ensure_ascii=False).casefold()
        assert [phrase for phrase in OWNER_ONLY if phrase in shared] == []


def test_the_match_result_names_every_talent_and_item(characters) -> None:
    first = characters[0]
    assert [m.label for m in first.matches if m.kind == "ability"] == [a.label for a in first.data.abilities]
    assert [m.label for m in first.matches if m.kind == "item"] == [i.label for i in first.data.items]
    lantern = next(m for m in first.matches if m.label.startswith("Tin lantern"))
    assert lantern.id is None
    assert [s.id for s in lantern.suggestions] == ["tin-lantern"]
    assert set(lantern.model_dump()) == {"kind", "index", "label", "id", "confidence", "suggestions"}


def test_the_portrait_is_a_capped_png_and_absent_without_a_picture(characters) -> None:
    first, second = (c.data for c in characters)
    prefix = "data:image/png;base64,"
    assert first.portrait.startswith(prefix)
    png = base64.b64decode(first.portrait[len(prefix) :])
    picture = pymupdf.Pixmap(png)
    assert max(picture.width, picture.height) <= 512
    assert picture.alpha
    assert len(png) <= 400_000
    assert second.portrait is None


def test_a_noisy_picture_is_scaled_down_until_it_fits_the_cap() -> None:
    from hireling_importer.pdf import image_png, page_images

    document = pymupdf.open()
    page = document.new_page()
    noise = pymupdf.Pixmap(
        pymupdf.csRGB, 900, 900, bytes((i * 7919) % 251 for i in range(900 * 900 * 3)), False
    )
    page.insert_image(page.rect, pixmap=noise)
    ((xref, _),) = page_images(document, 1)
    assert len(image_png(document, xref, 512, 20_000)) <= 20_000


def test_warnings_name_fields(characters) -> None:
    fields = [w.field for w in characters[1].warnings]
    assert "portrait" in fields
    assert "pools.dread" in fields
    assert "pools.ember" not in fields
    assert "fields.home" in fields


@pytest.mark.parametrize("name", ["rules-book.pdf", "handout.pdf"])
def test_another_kind_of_pdf_is_refused(name: str) -> None:
    with pytest.raises(SheetError):
        read_sheets((ROOT / "fixtures/synthetic" / name).read_bytes(), load_sheet_profile("synthetic"))


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("HIRELING_IMPORTER_WORK_DIR", str(tmp_path))
    with TestClient(app) as client:
        client.work = tmp_path
        yield client


def post(client, pdf: bytes, profile: str = "synthetic", definition: bytes | None = None):
    return client.post(
        "/sheets",
        files={
            "file": ("../../evil.pdf", pdf, "application/pdf"),
            "definition": ("d.json", definition or json.dumps(SHEET_DEFINITION).encode(), "application/json"),
        },
        data={"profile": profile},
    )


def test_the_endpoint_returns_characters_and_keeps_no_file(client) -> None:
    response = post(client, SHEETS.read_bytes())
    assert response.status_code == 200
    body = response.json()
    assert [c["data"]["name"] for c in body["characters"]] == ["Wren Aldous", "Osk Ferrow"]
    assert "portrait" not in body["characters"][1]["data"]
    assert all(value is not None for c in body["characters"] for value in c["data"]["items"][0].values())
    assert [path for path in client.work.rglob("*") if path.is_file()] == []


def test_the_endpoint_refuses_bad_uploads(client, monkeypatch) -> None:
    wrong = post(client, b"not a pdf")
    assert (wrong.status_code, wrong.json()["detail"]) == (415, "The file is not a PDF.")
    large = post(client, b"%PDF-" + b"x" * (50 * 1024 * 1024))
    assert (large.status_code, large.json()["detail"]) == (413, "The file is too large. The limit is 50 MB.")
    assert post(client, b"%PDF-1.7 broken").status_code == 422
    assert post(client, SHEETS.read_bytes(), profile="../synthetic").status_code == 422
    assert post(client, SHEETS.read_bytes(), definition=b"{secret").status_code == 422
    assert "secret" not in post(client, SHEETS.read_bytes(), definition=b'{"attributes": "secret"}').text
    monkeypatch.setattr("hireling_importer.sheets.api.MAX_SHEETS_UPLOAD", 100)
    assert post(client, SHEETS.read_bytes()).status_code == 413


def test_a_parser_failure_says_nothing_about_the_file(client, monkeypatch, caplog) -> None:
    def fail(*_):
        raise RuntimeError("private words")

    monkeypatch.setattr("hireling_importer.sheets.api.run_isolated", fail)
    response = post(client, SHEETS.read_bytes())
    assert response.status_code == 422
    assert "private words" not in response.text + caplog.text


def test_test_profiles_are_not_offered(client) -> None:
    ids = [p["id"] for p in client.get("/sheet-profiles").json()]
    assert "synthetic" not in ids
    assert len(ids) == 1
    assert "synthetic" not in [p["id"] for p in client.get("/profiles").json()]


def test_a_list_mark_is_not_part_of_a_listed_name() -> None:
    span = Span("- Night Watch, Second Wind", "x", 8, 0, (0, 0, 100, 10), 1)
    assert _listed([Line((span,), (0, 0, 100, 10))], (0, 0, 200, 20)) == ["Night Watch", "Second Wind"]


def test_a_skill_only_some_sheets_carry_is_not_reported_missing(parsed) -> None:
    definition = Definition.model_validate(SHEET_DEFINITION)
    sheet = replace(parsed[0], skills={}, optional_skills=frozenset({"Climb"}))
    fields = [w.field for w in character(sheet, definition).warnings]
    assert "skills.climb" not in fields
    assert "skills.listen" in fields


def test_printed_values_are_read_where_the_profile_points() -> None:
    profile = load_sheet_profile("synthetic")
    spark = profile.sheet.pools["spark"]
    sheet = profile.sheet.model_copy(update={"values": {"guard": spark, "pace": spark}})
    definition = Definition.model_validate(
        SHEET_DEFINITION | {"derived": [{"id": "guard", "label": "Guard"}]}
    )
    read = read_sheets(SHEETS.read_bytes(), profile.model_copy(update={"sheet": sheet}))
    first = character(read[0], definition)
    assert first.data.derived == {"guard": 2}
    assert [w.message for w in first.warnings if w.field == "derived"] == [
        "1 values on the sheet have no entry in the definition."
    ]


def test_a_definition_without_derived_values_still_takes_a_sheet(characters) -> None:
    assert characters[0].data.derived is None
