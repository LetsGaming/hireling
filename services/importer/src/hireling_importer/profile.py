"""The extraction profile: everything that is specific to one book, loaded from YAML."""

import re
from pathlib import Path
from typing import Annotated, Literal

import yaml
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator

from .contract import Profile as ProfileSummary

PROFILE_DIR = Path(__file__).parent / "profiles"


def _compiles(pattern: str) -> str:
    try:
        re.compile(pattern)
    except re.error as error:
        raise ValueError(f"not a regular expression: {error}") from error
    return pattern


Regex = Annotated[str, AfterValidator(_compiles)]
PageRange = tuple[Annotated[int, Field(ge=1)], Annotated[int, Field(ge=1)]]


class Section(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Style(Section):
    font: str
    size: float = Field(gt=0)
    color: int | None = None


class Heading(Style):
    level: int = Field(ge=1)


class Boxes(Section):
    """Size limits of a boxed sidebar."""

    min_width: float = 150
    min_height: float = 50
    max_width_ratio: float = 0.85


class Layout(Section):
    """Positions are PDF points from the top left corner of the page."""

    top: float = 0
    bottom: float
    left: float = 0
    right: float
    min_gutter: float = 8
    boxes: Boxes = Boxes()
    furniture: list[Style] = []
    bullet_fonts: list[str] = []


class Chapter(Section):
    number: int
    title: str
    pages: PageRange
    audience: Literal["player", "gm"]


class Format(Section):
    """A self-defined entry template: how its title reads and which labels start its fields."""

    kind: str
    title: Regex | None = None
    labels: list[str] = []


class Terms(Section):
    capitalized: bool
    keyword: Style | None = None
    page_reference: Regex


class Anchor(Section):
    """Where the book defines one vocabulary list."""

    list: Literal["attributes", "skills", "conditions", "pools", "testCategories", "keywords"]
    pages: PageRange
    heading: str | None = None
    names: list[str] = []


class TableKind(Section):
    """A table is of this kind when its header has all of these columns, ignoring case."""

    kind: str
    columns: list[str] = Field(min_length=1)


class Index(Section):
    pages: PageRange
    note_font: str | None = Field(None, description="Font name part that marks an explanation under a term.")


class KeywordList(Section):
    pages: PageRange
    term: Style


class Glossary(Section):
    index: Index | None = None
    keyword_list: KeywordList | None = None


class Profile(Section):
    id: str = Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")
    name: str
    page_offset: int = Field(0, description="PDF page minus printed page.")
    layout: Layout
    headings: list[Heading] = Field(min_length=1)
    box_headings: list[Style] = []
    bookmark_min_size: float
    chapters: list[Chapter] = Field(min_length=1)
    formats: list[Format] = []
    terms: Terms
    vocabulary: list[Anchor] = []
    tables: list[TableKind] = []
    glossary: Glossary = Glossary()

    @model_validator(mode="after")
    def _chapters_do_not_overlap(self) -> "Profile":
        last = 0
        for chapter in self.chapters:
            start, end = chapter.pages
            if start <= last or end < start:
                raise ValueError(f"chapter {chapter.number}: page range is out of order or overlaps")
            last = end
        return self


def load_profile(source: str | Path) -> Profile:
    """`source` is the id of a shipped profile or a path to a YAML file."""
    path = Path(source)
    if path.suffix not in {".yaml", ".yml"}:
        path = PROFILE_DIR / f"{source}.yaml"
    return Profile.model_validate(yaml.safe_load(path.read_text(encoding="utf-8")))


def shipped_profiles() -> list[ProfileSummary]:
    loaded = [load_profile(path) for path in sorted(PROFILE_DIR.glob("*.yaml"))]
    return [ProfileSummary(id=profile.id, name=profile.name) for profile in loaded]
