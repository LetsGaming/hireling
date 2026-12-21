"""Request and response models. `openapi.json` is generated from them and both sides build on it."""

from enum import StrEnum
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.json_schema import SkipJsonSchema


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


class Picture(Contract):
    """A picture of the book, fetched as a JPEG by its number from the job."""

    number: int
    entry: str = Field(description="The rule entry it stands in.")
    page: int = Field(description="1-based PDF page.")
    width: int
    height: int


class Draft(Contract):
    definition: dict[str, Any] = Field(description="A system definition, see definition.schema.json.")
    entries: list[EntryReport]
    missing_goal_values: list[str] = Field(
        [], description="Values of the goal's card field that the book has a table for and none was found."
    )
    pictures: list[Picture] = []
    public_images: bool = Field(
        False, description="Whether the licence lets the pictures be shown outside a campaign."
    )


class Profile(Contract):
    id: str
    name: str


# A value that may be left out. It is never sent as null.
Omitted = SkipJsonSchema[None]


class PoolValue(Contract):
    value: int
    max: int


class CharacterAbility(Contract):
    id: str = Field(description="An ability of the definition, or `sheet-...` for one that is free text.")
    label: str
    text: str | Omitted = None


class CharacterItem(Contract):
    id: str | Omitted = None
    label: str


class Choice(Contract):
    text: str
    kept: bool


class BackgroundBlock(Contract):
    heading: str
    text: str
    choices: list[Choice] | None = None
    """Options to choose from. `text` holds the kept ones."""
    choose: int | None = None
    """How many of the options have to be kept at least."""
    most: int | None = None
    """How many of the options may be kept, without a limit when absent."""
    note: str | None = None
    """What the sheet says about choosing."""
    gmHidden: bool | None = None
    """Set for a block the GM may not read, not even what is picked of it."""


class CharacterData(Contract):
    """The same shape as `CharacterData` of the shared session types."""

    name: str
    fields: dict[str, str | list[str]]
    portrait: str | Omitted = Field(None, description="A PNG data URI.")
    intro: str | Omitted = None
    attributes: dict[str, int]
    derived: dict[str, int] | Omitted = Field(None, description="Derived values the sheet prints.")
    abilities: list[CharacterAbility]
    items: list[CharacterItem]
    background: list[BackgroundBlock] = Field(description="Owner only.")
    pools: dict[str, PoolValue]


class Suggestion(Contract):
    id: str
    label: str
    confidence: float


class NameMatch(Contract):
    """One ability or item name of a sheet. Holds names only, so it can be shown to whoever imports."""

    kind: Literal["ability", "item"]
    index: int = Field(description="Position in `data.abilities` or `data.items`.")
    label: str
    id: str | Omitted = Field(None, description="Left out when the name stays free text.")
    confidence: float
    suggestions: list[Suggestion]


class FieldWarning(Contract):
    field: str
    message: str


class SheetCharacter(Contract):
    pages: list[int] = Field(description="1-based PDF pages this character was read from.")
    data: CharacterData
    skills: dict[str, int] = Field(description="Skill id to the total printed on the sheet.")
    matches: list[NameMatch]
    warnings: list[FieldWarning]


class SheetImport(Contract):
    characters: list[SheetCharacter]


# The only audience of an adventure. Every part carries it, so no part can be passed on without it.
GmOnly = Literal["gm"]


class AdventureNpc(Contract):
    audience: GmOnly
    name: str
    count: int | Omitted = Field(None, description="Left out when the text gives no number.")


class AdventureTest(Contract):
    audience: GmOnly
    category: str = Field(description="A test category of the system, by its label.")
    skill: str | Omitted = None
    difficulty: int | Omitted = None


class AdventureFact(Contract):
    """A titled part of a scene: a subsection or a boxed sidebar."""

    audience: GmOnly
    title: str
    text: str


class AdventureScene(Contract):
    audience: GmOnly
    title: str
    page: int = Field(description="1-based PDF page of the heading.")
    text: str
    npcs: list[AdventureNpc]
    tests: list[AdventureTest]
    facts: list[AdventureFact]


class Adventure(Contract):
    audience: GmOnly
    title: str
    scenes: list[AdventureScene]


ReferenceKind = Literal["setting", "variant"]


class ReferenceProfileSummary(Contract):
    id: str
    name: str
    kind: ReferenceKind


class ReferenceSection(Contract):
    title: str
    text: str
    page: int = Field(description="1-based PDF page of the heading.")
    level: int = Field(description="A section belongs to the one before it with a lower level.")


class Reference(Contract):
    kind: ReferenceKind
    sections: list[ReferenceSection]
