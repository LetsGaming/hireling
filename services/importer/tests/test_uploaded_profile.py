import time

import pytest
from conftest import BOOK
from fastapi.testclient import TestClient

from hireling_importer import app as service
from hireling_importer.isolation import TIME_LIMIT, run_isolated
from hireling_importer.profile import MAX_PROFILE, PROFILE_DIR, ProfileError, parse_profile

SHIPPED = (PROFILE_DIR / "synthetic.yaml").read_text(encoding="utf-8")
OWN = SHIPPED.replace("id: synthetic\n", "id: my-book\n").encode()


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("HIRELING_IMPORTER_WORK_DIR", str(tmp_path / "work"))
    with TestClient(service.app) as client:
        yield client


def finished(client, job_id: str) -> dict:
    for _ in range(600):
        job = client.get(f"/jobs/{job_id}").json()
        if job["status"] in ("done", "failed"):
            return job
        time.sleep(0.1)
    raise AssertionError("the job did not finish")


def check(client, content: bytes):
    return client.post("/profiles/check", files={"file": ("p.yaml", content)})


def test_an_own_profile_reads_the_book_as_the_shipped_one_does(client) -> None:
    assert check(client, OWN).json()["id"] == "my-book"
    drafts = []
    for data, extra in (({"profile": "synthetic"}, {}), ({}, {"profile_file": ("p.yaml", OWN)})):
        files = {"file": ("book.pdf", BOOK.read_bytes()), **extra}
        job_id = client.post("/jobs", files=files, data=data).json()["id"]
        assert finished(client, job_id)["status"] == "done"
        drafts.append(client.get(f"/jobs/{job_id}/draft").json()["definition"])
    shipped, own = drafts
    assert own["system"]["id"] == "my-book"
    assert own["ruleEntries"] == shipped["ruleEntries"]


@pytest.mark.parametrize(
    ("content", "said"),
    [
        (SHIPPED.encode(), "built-in"),
        (b"id: my-book\nname: My Book\n", "layout: Field required"),
        (OWN.replace(b"headings:", b"surprise:"), "surprise: Extra inputs"),
        (b"a: &a [x]\nb: *a\n", "aliases"),
        (b"a: [unclosed", "Not valid YAML in line 1"),
        (b"[" * 5000, "Not valid YAML"),
        (b"\xff\xfe", "UTF-8"),
        (b"#" * (MAX_PROFILE + 1), "larger than 64 KB"),
    ],
)
def test_a_profile_that_cannot_be_used_says_why(client, content, said) -> None:
    refused = check(client, content)
    assert refused.status_code == 422
    assert any(said in problem for problem in refused.json()["detail"]), refused.json()
    job = client.post("/jobs", files={"file": ("b.pdf", BOOK.read_bytes()), "profile_file": ("p", content)})
    assert job.status_code == 422


def test_a_profile_is_never_python(client) -> None:
    with pytest.raises(ProfileError):
        parse_profile(b"!!python/object/apply:os.system ['echo']\n")


def test_a_parse_that_never_ends_is_stopped(monkeypatch) -> None:
    monkeypatch.setenv(TIME_LIMIT, "2")
    started = time.monotonic()
    with pytest.raises(TimeoutError):
        run_isolated(time.sleep, 60)
    assert time.monotonic() - started < 30
