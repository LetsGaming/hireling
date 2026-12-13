from fastapi.testclient import TestClient

from hireling_importer.app import app


def test_reports_health() -> None:
    assert TestClient(app).get("/health").json() == {"status": "ok"}
