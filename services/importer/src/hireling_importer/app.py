from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import FastAPI, Form, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse

from .adventures.api import router as adventures_router
from .contract import Draft, Job, Profile
from .jobs import EDITION_WITHOUT_SETTING, MAX_UPLOAD, Jobs, UploadError, work_dir
from .profile import MAX_PROFILE, ProfileError, parse_profile, shipped_profiles
from .references.api import router as references_router
from .sheets.api import router as sheets_router

# Room for the multipart framing around a file of the largest allowed size.
_MAX_BODY = MAX_UPLOAD + 1024 * 1024
_TOO_LARGE = "The file is larger than 150 MB."


class _LimitBody:
    """Stops an oversized request while it arrives, before the form is spooled to disk."""

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        length = dict(scope["headers"]).get(b"content-length", b"")
        if length.isdigit() and int(length) > _MAX_BODY:
            await Response(_TOO_LARGE, status_code=413)(scope, receive, send)
            return
        received = 0

        async def counted():
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > _MAX_BODY:
                raise HTTPException(status_code=413, detail=_TOO_LARGE)
            return message

        await self.app(scope, counted, send)


@asynccontextmanager
async def _lifespan(app: FastAPI):
    app.state.jobs = Jobs(work_dir())
    yield
    app.state.jobs.worker.shutdown(wait=False, cancel_futures=True)


app = FastAPI(title="Hireling importer", version="0.0.0", lifespan=_lifespan)
app.add_middleware(_LimitBody)
app.include_router(sheets_router)
app.include_router(adventures_router)
app.include_router(references_router)

_NOT_FOUND = {404: {"description": "No such job."}}


def _unknown_job() -> HTTPException:
    return HTTPException(status_code=404, detail="No such job.")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/profiles")
def profiles() -> list[Profile]:
    return shipped_profiles()


_BAD_PROFILE = {422: {"description": "The profile cannot be used."}}


def _read_profile(upload: UploadFile) -> tuple[Profile, bytes]:
    content = upload.file.read(MAX_PROFILE + 1)
    try:
        found = parse_profile(content)
    except ProfileError as error:
        raise HTTPException(status_code=422, detail=error.problems) from error
    return Profile(id=found.id, name=found.name), content


@app.post("/profiles/check", responses=_BAD_PROFILE)
def check_profile(file: UploadFile) -> Profile:
    return _read_profile(file)[0]


@app.post("/jobs", status_code=202, responses=_BAD_PROFILE)
def create_job(
    request: Request,
    file: UploadFile,
    profile: Annotated[str | None, Form()] = None,
    profile_file: UploadFile | None = None,
) -> Job:
    """Takes the id of a built-in profile, or a profile of the caller's own."""
    content = None
    if profile_file is not None:
        found, content = _read_profile(profile_file)
        profile = found.id
    elif profile not in {known.id for known in shipped_profiles(include_tests=True)}:
        raise HTTPException(status_code=422, detail="Unknown profile.")
    try:
        return request.app.state.jobs.create(file.file, profile, content)
    except UploadError as error:
        raise HTTPException(status_code=error.status, detail=error.detail) from error


@app.get("/jobs/{job_id}", responses=_NOT_FOUND)
def read_job(request: Request, job_id: str) -> Job:
    if job := request.app.state.jobs.get(job_id):
        return job
    raise _unknown_job()


@app.get("/jobs/{job_id}/draft", responses=_NOT_FOUND)
def read_draft(request: Request, job_id: str) -> Draft:
    if draft := request.app.state.jobs.draft(job_id):
        return draft
    raise _unknown_job()


@app.get(
    "/jobs/{job_id}/player-edition",
    response_class=Response,
    responses={200: {"content": {"application/pdf": {}}}, **_NOT_FOUND},
)
def read_player_edition(request: Request, job_id: str) -> Response:
    if path := request.app.state.jobs.edition(job_id):
        return FileResponse(path, media_type="application/pdf")
    raise HTTPException(status_code=404, detail="No player edition.")


# A path of its own: an importer that does not know it must answer "none", never the whole edition.
@app.get(
    "/jobs/{job_id}/player-edition-without-setting",
    response_class=Response,
    responses={200: {"content": {"application/pdf": {}}}, **_NOT_FOUND},
)
def read_player_edition_without_setting(request: Request, job_id: str) -> Response:
    if path := request.app.state.jobs.edition(job_id, EDITION_WITHOUT_SETTING):
        return FileResponse(path, media_type="application/pdf")
    raise HTTPException(status_code=404, detail="No player edition.")


@app.get(
    "/jobs/{job_id}/pictures/{number}",
    response_class=Response,
    responses={200: {"content": {"image/jpeg": {}}}, **_NOT_FOUND},
)
def read_picture(request: Request, job_id: str, number: int) -> Response:
    if path := request.app.state.jobs.picture(job_id, number):
        return FileResponse(path, media_type="image/jpeg")
    raise HTTPException(status_code=404, detail="No such picture.")


@app.delete("/jobs/{job_id}", status_code=204, responses=_NOT_FOUND)
def delete_job(request: Request, job_id: str) -> None:
    if not request.app.state.jobs.delete(job_id):
        raise _unknown_job()
