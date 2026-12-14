"""Adventure import over HTTP. It answers in one request and keeps nothing of the file."""

import logging
from typing import Annotated

from fastapi import APIRouter, Form, HTTPException, Request, UploadFile

from ..contract import Adventure, Profile
from ..isolation import run_isolated
from ..pdf import open_pdf_bytes
from . import load_adventure_profile, shipped_adventure_profiles
from .parser import AdventureError, parse
from .profile import AdventureProfile

MAX_ADVENTURE_UPLOAD = 150 * 1024 * 1024

log = logging.getLogger(__name__)
router = APIRouter()


def _parse(data: bytes, profile: AdventureProfile) -> Adventure:
    """Runs in a child process."""
    with open_pdf_bytes(data) as document:
        return parse(document, profile)


@router.get("/adventure-profiles")
def adventure_profiles() -> list[Profile]:
    return shipped_adventure_profiles()


@router.post(
    "/adventures",
    response_model_exclude_none=True,
    responses={
        413: {"description": "The file is too large."},
        415: {"description": "The file is not a PDF."},
    },
)
def import_adventure(request: Request, file: UploadFile, profile: Annotated[str, Form()]) -> Adventure:
    if profile not in {known.id for known in shipped_adventure_profiles(include_tests=True)}:
        raise HTTPException(422, "Unknown profile.")
    data = file.file.read(MAX_ADVENTURE_UPLOAD + 1)
    if len(data) > MAX_ADVENTURE_UPLOAD:
        raise HTTPException(413, "The file is larger than 150 MB.")
    if not data.startswith(b"%PDF-"):
        raise HTTPException(415, "The file is not a PDF.")
    loaded = load_adventure_profile(profile)
    try:
        # PyMuPDF is not thread safe, so this shares the one worker with book imports.
        return request.app.state.jobs.worker.submit(run_isolated, _parse, data, loaded).result()
    except AdventureError:
        raise HTTPException(422, "This PDF does not match the adventure profile.") from None
    except Exception as failure:  # The message of a parser error can quote the book.
        log.error("adventure import failed: %s", type(failure).__name__)
        raise HTTPException(422, "The adventure could not be read with this profile.") from None
