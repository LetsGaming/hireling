"""Sheet import over HTTP. It answers in one request and keeps nothing of the file."""

import logging
from typing import Annotated

from fastapi import APIRouter, Form, HTTPException, Request, UploadFile

from ..contract import Profile, SheetImport
from ..isolation import run_isolated
from . import IMPORTERS, SheetError, load_sheet_profile, read_sheets, shipped_sheet_profiles
from .assemble import Definition, character

MAX_SHEETS_UPLOAD = 50 * 1024 * 1024
MAX_DEFINITION = 30 * 1024 * 1024

log = logging.getLogger(__name__)
router = APIRouter()


def _parse(data: bytes, profile, system: Definition) -> SheetImport:
    """Runs in a child process."""
    return SheetImport(characters=[character(sheet, system) for sheet in read_sheets(data, profile)])


@router.get("/sheet-profiles")
def sheet_profiles() -> list[Profile]:
    return shipped_sheet_profiles()


@router.post(
    "/sheets",
    response_model_exclude_none=True,
    responses={
        413: {"description": "A file is too large."},
        415: {"description": "The file is not a PDF."},
    },
)
def import_sheets(
    request: Request, file: UploadFile, definition: UploadFile, profile: Annotated[str, Form()]
) -> SheetImport:
    if profile not in {known.id for known in shipped_sheet_profiles(include_tests=True)}:
        raise HTTPException(422, "Unknown profile.")
    loaded = load_sheet_profile(profile)
    data = file.file.read(MAX_SHEETS_UPLOAD + 1)
    if len(data) > MAX_SHEETS_UPLOAD:
        raise HTTPException(
            413, f"The file is too large. The limit is {MAX_SHEETS_UPLOAD // (1024 * 1024)} MB."
        )
    if not data.startswith(IMPORTERS[loaded.format].magic):
        raise HTTPException(415, "The file is not a PDF.")
    raw = definition.file.read(MAX_DEFINITION + 1)
    if len(raw) > MAX_DEFINITION:
        raise HTTPException(413, "The system definition is larger than 30 MB.")
    try:
        system = Definition.model_validate_json(raw)
    except ValueError:
        # The reason would quote the definition, which holds book text.
        raise HTTPException(422, "The system definition could not be read.") from None

    try:
        # PyMuPDF is not thread safe, so this shares the one worker with book imports.
        return request.app.state.jobs.worker.submit(run_isolated, _parse, data, loaded, system).result()
    except SheetError:
        raise HTTPException(422, "This PDF does not match the sheet profile.") from None
    except Exception as failure:  # The message of a parser error can quote the sheet.
        log.error("sheet import failed: %s", type(failure).__name__)
        raise HTTPException(422, "The sheets could not be read with this profile.") from None
