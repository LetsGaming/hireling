"""One extracted record and how much a reviewer should trust it."""

import re
import unicodedata
from dataclasses import dataclass
from typing import Any

from .contract import Confidence


@dataclass
class Found:
    list_name: str
    record: dict[str, Any]
    page: int | None = None
    """1-based PDF page."""
    confidence: Confidence = Confidence.high
    reason: str | None = None

    @property
    def id(self) -> str:
        return self.record["id"]


def slug(label: str) -> str:
    plain = unicodedata.normalize("NFKD", label).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", plain.casefold().replace("'", "")).strip("-")


class Ids:
    """Hands out ids that are unique within one definition list."""

    def __init__(self) -> None:
        self.taken: set[str] = set()

    def take(self, label: str) -> str:
        base = slug(label) or "entry"
        value, number = base, 1
        while value in self.taken:
            number += 1
            value = f"{base}-{number}"
        self.taken.add(value)
        return value


def doubts(*reasons: str | None) -> tuple[Confidence, str | None]:
    """Any reason lowers the record to `check`."""
    text = "; ".join(reason for reason in reasons if reason)
    return (Confidence.check, text) if text else (Confidence.high, None)


def display_name(title: str) -> str:
    """Headings set in capitals read as names."""
    if not title.isupper():
        return title
    return re.sub(r"[^\W\d_]+(?:['’][^\W\d_]+)?", lambda m: m[0].capitalize(), title)
