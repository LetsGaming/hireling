"""Import jobs: their files in the work directory and the worker that runs them.

One job is one directory named by its id, holding the upload, its state and its draft.
"""

import logging
import os
import re
import shutil
import tempfile
import threading
import time
import uuid
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from pathlib import Path
from typing import BinaryIO

from pymupdf import FileDataError

from . import player_edition
from .contract import Draft, Job, JobStatus, Step
from .draft import STEPS, LockedBook, NoText, WrongBook, build_draft, picture_name
from .isolation import run_isolated
from .profile import load_profile
from .vocabulary import MissingRule

MAX_UPLOAD = 150 * 1024 * 1024
_CHUNK = 1024 * 1024
_PDF_MAGIC = b"%PDF-"
EDITION = "players.pdf"
UPLOADED_PROFILE = "profile.yaml"
EDITION_WITHOUT_SETTING = "players-without-setting.pdf"
_ID = re.compile(r"^[0-9a-f]{32}$")
_UNFINISHED = (JobStatus.queued, JobStatus.running)

log = logging.getLogger(__name__)


class UploadError(Exception):
    def __init__(self, status: int, detail: str) -> None:
        super().__init__(detail)
        self.status = status
        self.detail = detail


def work_dir() -> Path:
    default = Path(tempfile.gettempdir()) / "hireling-importer"
    return Path(os.environ.get("HIRELING_IMPORTER_WORK_DIR") or default)


def _patiently[T](action: Callable[[], T]) -> T:
    """Windows refuses to replace a file that is being read, and to read one that is being replaced."""
    for _ in range(50):
        try:
            return action()
        except PermissionError:
            time.sleep(0.01)
    return action()


def _write(path: Path, text: str) -> None:
    partial = path.with_suffix(".partial")
    partial.write_text(text, encoding="utf-8")
    _patiently(lambda: partial.replace(path))


def _read(path: Path) -> str:
    return _patiently(lambda: path.read_text(encoding="utf-8"))


# What can be said about a failure without quoting the book.
_REASONS: tuple[tuple[type[BaseException], str], ...] = (
    (LockedBook, "It is locked with a password: save a copy without one."),
    (
        NoText,
        "It holds no readable text: it is damaged, or its pages are pictures. "
        "Use the publisher's own PDF, not a scan.",
    ),
    (FileDataError, "The file is damaged. Save a fresh copy of the PDF and upload it again."),
    (
        WrongBook,
        "This is not the book the profile describes: its chapter titles are not where "
        "the profile expects them. Pick another profile or check the file.",
    ),
    (
        MissingRule,
        "A pool in the book has no entry under pool_rules in the profile. Add one and upload again.",
    ),
    (
        MemoryError,
        "Reading used more memory than allowed. Raise IMPORTER_MEMORY, as the setup guide explains.",
    ),
    (
        TimeoutError,
        "Reading took too long. A pattern in the profile is probably too slow. Simplify it and upload again.",
    ),
)


def _store(upload: BinaryIO, target: Path) -> None:
    size = 0
    with target.open("wb") as out:
        while chunk := upload.read(_CHUNK):
            if size == 0 and not chunk.startswith(_PDF_MAGIC):
                break
            size += len(chunk)
            if size > MAX_UPLOAD:
                raise UploadError(413, "The file is larger than 150 MB.")
            out.write(chunk)
    if size == 0:
        raise UploadError(415, "The file is not a PDF.")


def _progress(directory: Path, name: str) -> None:
    state = directory / "job.json"
    if not state.is_file():
        return
    job = Job.model_validate_json(_read(state))
    for step in job.steps:
        if step.state == JobStatus.running:
            step.state = JobStatus.done
        if step.id == name:
            step.state = JobStatus.running
    _write(state, job.model_dump_json())


def _parse(directory: Path, profile_name: str) -> None:
    """Runs in a child process: reads the book and writes the draft and the player edition."""
    uploaded = directory / UPLOADED_PROFILE
    profile = load_profile(uploaded if uploaded.is_file() else profile_name)
    draft = build_draft(directory / "source.pdf", profile, partial(_progress, directory), pictures=directory)
    player_edition.build(directory / "source.pdf", profile, directory / EDITION)
    if any(chapter.setting for chapter in profile.chapters):
        target = directory / EDITION_WITHOUT_SETTING
        player_edition.build(directory / "source.pdf", profile, target, setting=False)
    _write(directory / "draft.json", draft.model_dump_json())


class Jobs:
    def __init__(self, root: Path) -> None:
        self.root = root
        root.mkdir(parents=True, exist_ok=True)
        # PyMuPDF is not thread safe, so books are read one at a time.
        self.worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix="import")
        # Set to end the reading of a job that was deleted.
        self._stops: dict[str, threading.Event] = {}
        self._fail_interrupted()

    def _fail_interrupted(self) -> None:
        for path in self.root.iterdir():
            job = self.get(path.name)
            if job and job.status in _UNFINISHED:
                self._finish(job, "The importer restarted during this import.")

    def _state(self, job_id: str) -> Path:
        return self.root / job_id / "job.json"

    def _save(self, job: Job) -> None:
        _write(self._state(job.id), job.model_dump_json())

    def get(self, job_id: str) -> Job | None:
        if not _ID.match(job_id) or not self._state(job_id).is_file():
            return None
        return Job.model_validate_json(_read(self._state(job_id)))

    def draft(self, job_id: str) -> Draft | None:
        job = self.get(job_id)
        if job is None or job.status != JobStatus.done:
            return None
        return Draft.model_validate_json((self.root / job_id / "draft.json").read_text(encoding="utf-8"))

    def edition(self, job_id: str, name: str = EDITION) -> Path | None:
        job = self.get(job_id)
        path = self.root / job_id / name
        return path if job and job.status == JobStatus.done and path.is_file() else None

    def picture(self, job_id: str, number: int) -> Path | None:
        job = self.get(job_id)
        path = self.root / job_id / picture_name(number)
        return path if job and job.status == JobStatus.done and path.is_file() else None

    def create(self, upload: BinaryIO, profile: str, uploaded: bytes | None = None) -> Job:
        job_id = uuid.uuid4().hex
        directory = self.root / job_id
        directory.mkdir()
        try:
            _store(upload, directory / "source.pdf")
            if uploaded is not None:
                (directory / UPLOADED_PROFILE).write_bytes(uploaded)
        except BaseException:
            shutil.rmtree(directory, ignore_errors=True)
            raise
        steps = [Step(id=name, label=label, state=JobStatus.queued) for name, label in STEPS]
        job = Job(id=job_id, profile=profile, status=JobStatus.queued, steps=steps)
        self._save(job)
        self._stops[job_id] = threading.Event()
        self.worker.submit(self._run, job_id)
        return job

    def delete(self, job_id: str) -> bool:
        if self.get(job_id) is None:
            return False
        # Without its state the job is gone, even while the worker still holds the upload open.
        self._state(job_id).unlink()
        shutil.rmtree(self.root / job_id, ignore_errors=True)
        if stop := self._stops.get(job_id):
            stop.set()
        return True

    def _finish(self, job: Job, error: str | None) -> None:
        job.status = JobStatus.failed if error else JobStatus.done
        job.error = error
        for step in job.steps:
            if step.state == JobStatus.running:
                step.state = job.status
        if error and not any(step.state == JobStatus.failed for step in job.steps):
            # It failed before a step began: the first one still waiting is the one that could not.
            waiting = next((step for step in job.steps if step.state == JobStatus.queued), None)
            if waiting:
                waiting.state = JobStatus.failed
        self._save(job)

    def _run(self, job_id: str) -> None:
        directory = self.root / job_id
        job = self.get(job_id)
        if job is None:
            shutil.rmtree(directory, ignore_errors=True)
            return

        try:
            job.status = JobStatus.running
            self._save(job)
            run_isolated(_parse, directory, job.profile, stop=self._stops.get(job_id))
            error = None
        except Exception as failure:  # Any parser failure, or the death of its process, ends the job.
            # The message of a parser error can quote the book, so only its type is kept.
            log.error("import %s failed: %s", job_id, type(failure).__name__)
            reason = next((text for kind, text in _REASONS if isinstance(failure, kind)), "")
            error = f"The book could not be read with this profile. {reason}".strip()
        self._stops.pop(job_id, None)
        # The child recorded how far it got.
        job = self.get(job_id) or job
        if self.get(job_id):
            self._finish(job, error)
        else:
            shutil.rmtree(directory, ignore_errors=True)
