from typing import Annotated

from fastapi import FastAPI, Form, HTTPException, Response, UploadFile

from .contract import Draft, Job, Profile

app = FastAPI(title="Hireling importer", version="0.0.0")

_PENDING = HTTPException(status_code=501, detail="Not implemented yet.")
_NOT_FOUND = {404: {"description": "No such job."}}


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/profiles")
def profiles() -> list[Profile]:
    raise _PENDING


@app.post("/jobs", status_code=202)
def create_job(file: UploadFile, profile: Annotated[str, Form()]) -> Job:
    raise _PENDING


@app.get("/jobs/{job_id}", responses=_NOT_FOUND)
def read_job(job_id: str) -> Job:
    raise _PENDING


@app.get("/jobs/{job_id}/draft", responses=_NOT_FOUND)
def read_draft(job_id: str) -> Draft:
    raise _PENDING


@app.get(
    "/jobs/{job_id}/player-edition",
    response_class=Response,
    responses={200: {"content": {"application/pdf": {}}}, **_NOT_FOUND},
)
def read_player_edition(job_id: str) -> Response:
    raise _PENDING


@app.delete("/jobs/{job_id}", status_code=204, responses=_NOT_FOUND)
def delete_job(job_id: str) -> None:
    raise _PENDING
