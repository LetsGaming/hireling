"""The adventure profile: everything that is specific to one adventure book, loaded from YAML."""

import re

from pydantic import Field, field_validator, model_validator

from ..profile import Heading, Layout, PageRange, Regex, Section, Style

NAMES = "{names}"


class Tests(Section):
    """How the book writes the tests a scene calls for.

    A pattern has the group `name` and may have `difficulty` or `difficulty_after`. `{names}` in it
    stands for any of the skills and other tests. `name` may hold several of them, each a test of its
    own; text in brackets inside it is ignored.
    """

    patterns: list[Regex] = Field(min_length=1)
    skills: list[str] = []
    skill_category: str = Field(description="Category of a test of one of the skills.")
    others: list[str] = []
    other_category: str = Field(description="Category of any other test; `{name}` is its name.")

    @field_validator("patterns")
    @classmethod
    def _patterns_capture_the_name(cls, patterns: list[str]) -> list[str]:
        for pattern in patterns:
            if "name" not in re.compile(pattern.replace(NAMES, "x")).groupindex:
                raise ValueError("a test pattern needs the group `name`")
        return patterns


class Npcs(Section):
    """Who is in a scene. The names come from the statblocks of the book."""

    name_styles: list[Style] = Field(min_length=1, description="Style of the name printed on a statblock.")
    card_styles: list[Style] = Field(
        [], description="Styles of statblock text, left out of scenes on a page that holds a statblock."
    )


class BookProfile(Section):
    """How a book's headings, boxes and columns are read."""

    id: str = Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")
    name: str
    test: bool = Field(False, description="For the test suite; not offered for import.")
    title_styles: list[Style] = Field([], description="Styles of the title on page 1.")
    layout: Layout
    headings: list[Heading] = Field(min_length=1)
    scene_level: int = Field(
        1, ge=1, description="A heading of this level or above starts a scene; a shape behind it is artwork."
    )
    box_headings: list[Style] = []
    npcs: Npcs | None = None


class AdventureProfile(BookProfile):
    pages: PageRange = Field(description="PDF pages that hold the scenes.")
    title_styles: list[Style] = Field(min_length=1, description="Styles of the title on page 1.")
    scene_level: int = Field(ge=1, description="A heading of this level or above starts a scene.")
    npcs: Npcs
    tests: Tests

    @model_validator(mode="after")
    def _pages_are_in_order(self) -> "AdventureProfile":
        if self.pages[1] < self.pages[0]:
            raise ValueError("pages: the range is backwards")
        return self
