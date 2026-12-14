import pytest
from conftest import ROOT
from fastapi.testclient import TestClient

from hireling_importer.adventures import load_adventure_profile, shipped_adventure_profiles
from hireling_importer.adventures.parser import AdventureError, parse
from hireling_importer.app import app
from hireling_importer.jobs import work_dir
from hireling_importer.pdf import open_pdf

ADVENTURE = ROOT / "fixtures/synthetic/adventure.pdf"


@pytest.fixture(scope="module")
def adventure():
    with open_pdf(ADVENTURE) as document:
        return parse(document, load_adventure_profile("synthetic-adventure"))


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("HIRELING_IMPORTER_WORK_DIR", str(tmp_path))
    with TestClient(app) as client:
        yield client


def post(client, data: bytes, profile: str = "synthetic-adventure"):
    return client.post(
        "/adventures", files={"file": ("a.pdf", data, "application/pdf")}, data={"profile": profile}
    )


def test_scenes_with_their_pages(adventure) -> None:
    assert adventure.title == "The Drowned Causeway"
    assert [(s.title, s.page) for s in adventure.scenes] == [
        ("The Toll House", 1),
        ("The Ferry", 2),
        ("The Causeway", 3),
        ("The Seventh Beacon", 4),
    ]
    assert all(s.text.startswith("Lamps gutter here") for s in adventure.scenes)


def test_npcs_come_from_the_statblock_names(adventure) -> None:
    assert [[(n.name, n.count) for n in s.npcs] for s in adventure.scenes] == [
        [("Marsh Wight", 3)],
        [("Reed Stalker", 2)],
        [("Marsh Wight", None)],
        [],
    ]


def test_tests_have_a_category_and_a_difficulty(adventure) -> None:
    assert [[(t.category, t.skill, t.difficulty) for t in s.tests] for s in adventure.scenes] == [
        [("Skill Test", "Listen", 3)],
        [("Skill Test", "Climb", 2)],
        [("Dread Test", None, 3)],
        [("Skill Test", "Climb", 4)],
    ]


def test_subsections_and_sidebars_are_facts(adventure) -> None:
    assert [f.title for f in adventure.scenes[0].facts] == ["Tests", "Threats", "What Next"]
    keeper = next(f for f in adventure.scenes[1].facts if f.title == "The Ferry Keeper")
    assert keeper.text == "She knows who cut the seventh rope."


def test_every_part_is_for_the_gm(adventure) -> None:
    parts = [adventure, *adventure.scenes]
    for scene in adventure.scenes:
        parts += [*scene.npcs, *scene.tests, *scene.facts]
    assert {part.audience for part in parts} == {"gm"}


def test_a_book_without_scene_headings_is_refused() -> None:
    with open_pdf(ROOT / "fixtures/synthetic/handout.pdf") as document, pytest.raises(AdventureError):
        parse(document, load_adventure_profile("synthetic-adventure"))


def test_the_endpoint_returns_the_adventure_and_keeps_nothing(client, adventure) -> None:
    response = post(client, ADVENTURE.read_bytes())
    assert response.status_code == 200
    assert response.json() == adventure.model_dump(exclude_none=True)
    assert list(work_dir().iterdir()) == []


def test_the_endpoint_refuses_what_it_cannot_read(client) -> None:
    assert post(client, b"not a pdf").status_code == 415
    assert post(client, ADVENTURE.read_bytes(), "unknown").status_code == 422
    assert post(client, (ROOT / "fixtures/synthetic/handout.pdf").read_bytes()).status_code == 422
    assert post(client, b"%PDF-broken").status_code == 422


def test_test_profiles_are_not_offered(client) -> None:
    offered = [p["id"] for p in client.get("/adventure-profiles").json()]
    assert offered == [p.id for p in shipped_adventure_profiles()]
    assert "synthetic-adventure" not in offered
