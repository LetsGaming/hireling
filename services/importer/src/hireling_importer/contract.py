"""Request and response models. `openapi.json` is generated from them and both sides build on it."""

from enum import StrEnum
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid")


class JobStatus(StrEnum):
    queued = "queued"
    running = "running"
    done = "done"
    failed = "failed"


class Step(Contract):
    id: str
    label: str
    state: JobStatus


class Job(Contract):
    id: str
    profile: str
    status: JobStatus
    steps: list[Step]
    error: str | None = None


class Confidence(StrEnum):
    high = "high"
    check = "check"
    low = "low"


class EntryReport(Contract):
    """How much a reviewer should trust one entry of the draft."""

    list_name: str = Field(description="The definition list the entry is in.")
    id: str
    confidence: Confidence
    reason: str | None = None
    page: int | None = Field(
        None, description="1-based PDF page, for opening the file. Entry bodies carry the printed page."
    )


class Draft(Contract):
    definition: dict[str, Any] = Field(description="A system definition, see definition.schema.json.")
    entries: list[EntryReport]


class Profile(Contract):
    id: str
    name: str
