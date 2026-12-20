"""What every sheet format shares: its profile, what it reads and how it fails."""

from dataclasses import dataclass, field

from pydantic import BaseModel, ConfigDict, Field


class SheetError(Exception):
    """The file is not a sheet of this profile. The message never quotes the file."""


class SheetProfile(BaseModel):
    """What every profile names. A format adds its own settings."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    id: str = Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")
    name: str
    format: str
    test: bool = Field(False, description="For the test suite; not offered for import.")


@dataclass
class ParsedSheet:
    """One character as printed, before anything is looked up in a system definition."""

    pages: list[int]
    name: str
    fields: dict[str, str | list[str]] = field(default_factory=dict)
    """Card field id to value."""
    intro: str | None = None
    portrait: bytes | None = None
    """PNG."""
    attributes: dict[str, int] = field(default_factory=dict)
    """Column header as printed to value."""
    skills: dict[str, int] = field(default_factory=dict)
    """Label as printed to value."""
    pools: dict[str, int] = field(default_factory=dict)
    """Pool id to maximum."""
    derived: dict[str, int] = field(default_factory=dict)
    """Derived value id to the number printed."""
    optional_skills: frozenset[str] = frozenset()
    """Skills, as printed, that only some characters have."""
    optional_pools: frozenset[str] = frozenset()
    """Pools only some characters have."""
    abilities: list[tuple[str, str]] = field(default_factory=list)
    """Name and text."""
    items: list[str] = field(default_factory=list)
    background: list[tuple[str, str]] = field(default_factory=list)
    """Owner-only heading and text."""
    choices: dict[str, tuple[int, int | None]] = field(default_factory=dict)
    """Background headings whose bulleted paragraphs are options, to the least and most that are kept."""
    name_prefixes: tuple[str, ...] = ()
    """Words printed before a name that are not part of it."""
    gm_hidden: set[str] = field(default_factory=set)
    """Background headings the GM may not read."""
