import pytest
from conftest import ROOT
from fastapi.testclient import TestClient

from hireling_importer.app import app
from hireling_importer.jobs import work_dir
from hireling_importer.pdf import open_pdf
from hireling_importer.references import load_reference_profile, shipped_reference_profiles
from hireling_importer.references.parser import ReferenceError, parse
from hireling_importer.references.profile import ReferenceProfile

SETTING = ROOT / "fixtures/synthetic/setting.pdf"
VARIANT = ROOT / "fixtures/synthetic/handout.pdf"


def read(path, profile):
    with open_pdf(path) as document:
        return parse(document, load_reference_profile(profile))


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("HIRELING_IMPORTER_WORK_DIR", str(tmp_path))
    with TestClient(app) as client:
        yield client


def post(client, data: bytes, profile: str):
    return client.post(
        "/references", files={"file": ("a.pdf", data, "application/pdf")}, data={"profile": profile}
    )


def test_a_setting_book_is_split_at_its_headings_and_boxes() -> None:
    reference = read(SETTING, "synthetic-setting")
    assert reference.kind == "setting"
    assert sorted((s.title, s.page) for s in reference.sections) == [
        ("Ferrywoman Ansa", 1),
        ("Her Price", 1),
        ("Reed Stalker", 1),
        ("The Lantern Barge", 1),
        ("Tollgate", 2),
    ]
    price = next(s for s in reference.sections if s.title == "Her Price")
    assert price.text == "A story she has not heard before."
    levels = {s.title: s.level for s in reference.sections}
    assert levels["Her Price"] > levels["Ferrywoman Ansa"] == levels["Tollgate"]


def test_a_variant_keeps_its_table_row_by_row() -> None:
    reference = read(VARIANT, "synthetic-variant")
    assert reference.kind == "variant"
    assert [s.title for s in reference.sections] == ["Critical Hits", "Breather"]
    assert reference.sections[0].text.splitlines()[1:] == [
        "ROLL | EFFECT",
        "1-3 | Target takes 1 Daze",
        "4-6 | Target is Spent",
    ]


def test_a_long_file_is_not_taken_for_a_variant() -> None:
    with pytest.raises(ReferenceError):
        read(ROOT / "fixtures/synthetic/rules-book.pdf", "synthetic-variant")


def test_a_variant_profile_has_to_bound_its_length() -> None:
    values = load_reference_profile("synthetic-variant").model_dump()
    with pytest.raises(ValueError):
        ReferenceProfile.model_validate({**values, "max_pages": None})


def test_every_shipped_profile_loads_and_tests_are_not_offered(client) -> None:
    offered = client.get("/reference-profiles").json()
    assert [p["id"] for p in offered] == [p.id for p in shipped_reference_profiles()]
    assert {p["kind"] for p in offered} == {"setting", "variant"}
    assert not any(p["id"].startswith("synthetic") for p in offered)


def test_the_endpoint_returns_the_sections_and_keeps_nothing(client) -> None:
    response = post(client, SETTING.read_bytes(), "synthetic-setting")
    assert response.status_code == 200
    assert response.json() == read(SETTING, "synthetic-setting").model_dump()
    assert list(work_dir().iterdir()) == []


def test_the_endpoint_refuses_what_it_cannot_read(client) -> None:
    assert post(client, b"not a pdf", "synthetic-setting").status_code == 415
    assert post(client, SETTING.read_bytes(), "unknown").status_code == 422
    assert post(client, b"%PDF-broken", "synthetic-setting").status_code == 422
    long_book = (ROOT / "fixtures/synthetic/rules-book.pdf").read_bytes()
    assert post(client, long_book, "synthetic-variant").status_code == 422
