import threading
import time

import pymupdf
import pytest
from conftest import BOOK
from fastapi.testclient import TestClient

from hireling_importer import app as service
from hireling_importer import isolation, jobs


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("HIRELING_IMPORTER_WORK_DIR", str(tmp_path / "work"))
    with TestClient(service.app) as client:
        yield client


def upload(client, content: bytes, name: str = "book.pdf", profile: str = "synthetic"):
    return client.post("/jobs", files={"file": (name, content)}, data={"profile": profile})


def finished(client, job_id: str) -> dict:
    for _ in range(600):
        job = client.get(f"/jobs/{job_id}").json()
        if job["status"] in ("done", "failed"):
            return job
        time.sleep(0.1)
    raise AssertionError("the job did not finish")


def test_import_runs_and_is_deleted(client, tmp_path) -> None:
    response = upload(client, BOOK.read_bytes(), name="../../escape.pdf")
    assert response.status_code == 202
    job_id = response.json()["id"]
    job = finished(client, job_id)
    assert job["status"] == "done"
    assert {step["state"] for step in job["steps"]} == {"done"}
    assert client.get(f"/jobs/{job_id}/draft").json()["definition"]["system"]["id"] == "synthetic"
    kept = ["players-without-setting.pdf", "players.pdf", "source.pdf"]
    assert sorted(path.name for path in tmp_path.rglob("*.pdf")) == kept
    edition = client.get(f"/jobs/{job_id}/player-edition")
    assert edition.status_code == 200 and edition.content.startswith(b"%PDF-")
    without = client.get(f"/jobs/{job_id}/player-edition-without-setting")
    assert without.status_code == 200 and without.content != edition.content

    assert client.delete(f"/jobs/{job_id}").status_code == 204
    assert client.get(f"/jobs/{job_id}").status_code == 404
    assert client.delete(f"/jobs/{job_id}").status_code == 404
    assert list((tmp_path / "work").iterdir()) == []


@pytest.mark.parametrize("content", [b"", b"plain text", b"PK\x03\x04"])
def test_rejects_what_is_not_a_pdf(client, tmp_path, content: bytes) -> None:
    assert upload(client, content).status_code == 415
    assert list((tmp_path / "work").iterdir()) == []


def test_rejects_a_file_over_the_limit(client, tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(jobs, "MAX_UPLOAD", 10)
    assert upload(client, b"%PDF-1.7 and more than ten bytes").status_code == 413
    assert list((tmp_path / "work").iterdir()) == []


def test_rejects_a_request_over_the_limit_before_reading_it(client, monkeypatch) -> None:
    monkeypatch.setattr(service, "_MAX_BODY", 100)
    assert upload(client, b"%PDF-" + b"0" * 500).status_code == 413


def test_a_broken_pdf_fails_the_job_without_quoting_it(client) -> None:
    job = finished(client, upload(client, b"%PDF-1.7 nothing here").json()["id"])
    assert job["status"] == "failed"
    assert (
        job["error"] == "The book could not be read with this profile. The file is damaged. "
        "Save a fresh copy of the PDF and upload it again."
    )


def test_an_interrupted_job_is_failed_after_a_restart(tmp_path) -> None:
    first = jobs.Jobs(tmp_path)
    first.worker.shutdown()
    first.worker = type("Idle", (), {"submit": lambda *args: None})()
    with BOOK.open("rb") as source:
        job = first.create(source, "synthetic")
    assert jobs.Jobs(tmp_path).get(job.id).status == "failed"


def test_unknown_profiles_jobs_and_editions(client) -> None:
    assert upload(client, BOOK.read_bytes(), profile="../synthetic").status_code == 422
    assert client.get("/jobs/..").status_code == 404
    assert client.get(f"/jobs/{'0' * 32}/draft").status_code == 404
    assert client.get(f"/jobs/{'0' * 32}/player-edition").status_code == 404


def test_lists_profiles_without_the_test_profile(client) -> None:
    listed = [profile["id"] for profile in client.get("/profiles").json()]
    assert listed and "synthetic" not in listed


def test_deleting_a_job_stops_its_reader(tmp_path) -> None:
    stop = threading.Event()
    threading.Timer(0.5, stop.set).start()
    started = time.monotonic()

    with pytest.raises(TimeoutError):
        isolation.run_isolated(time.sleep, 60, stop=stop)
    assert time.monotonic() - started < 30


@pytest.mark.parametrize(("locked", "reason"), [(True, "password"), (False, "no readable text")])
def test_says_why_an_unusable_file_cannot_be_read(client, locked, reason) -> None:
    document = pymupdf.open()
    document.new_page()
    options = {"encryption": pymupdf.PDF_ENCRYPT_AES_256, "user_pw": "secret"} if locked else {}
    job = finished(client, upload(client, document.tobytes(**options)).json()["id"])

    assert job["status"] == "failed"
    assert reason in job["error"]
