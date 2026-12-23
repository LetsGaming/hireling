"""The extraction profile: everything that is specific to one book, loaded from YAML."""

import re
from pathlib import Path
from typing import Annotated, Literal

import yaml
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, ValidationError, model_validator

from .contract import Profile as ProfileSummary

PROFILE_DIR = Path(__file__).parent / "profiles"


def _compiles(pattern: str) -> str:
    try:
        re.compile(pattern)
    except (re.error, OverflowError, ValueError) as error:
        raise ValueError(f"not a regular expression: {error}") from error
    return pattern


Regex = Annotated[str, AfterValidator(_compiles)]
_Page = Annotated[int, Field(ge=1, le=10_000)]
PageRange = tuple[_Page, _Page]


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
    field_fonts: list[str] = Field([], description="Fonts of a field name that starts a line of its own.")


class Chapter(Section):
    number: int
    title: str
    pages: PageRange
    audience: Literal["player", "gm"]
    setting: bool = Field(False, description="The setting chapter, which a campaign may close to players.")

    @model_validator(mode="after")
    def _the_setting_is_for_players(self) -> "Chapter":
        if self.setting and self.audience != "player":
            raise ValueError(f"chapter {self.number}: a setting chapter must have the player audience")
        return self


class Format(Section):
    """A self-defined entry template: how its title reads and which labels start its fields."""

    kind: str
    title: Regex | None = None
    labels: list[str] = []


class Terms(Section):
    capitalized: bool
    keyword: Style | None = None
    page_reference: Regex


class Columns(Section):
    """A table that lists members, one in each row, named by the text of its column headers."""

    label: str
    attribute: str | None = Field(None, description="Column that names the attribute of a skill.")


class Anchor(Section):
    """Where the book defines one vocabulary list: by name, by title pattern, by a parent heading
    or by the columns of a table."""

    list: Literal["attributes", "skills", "conditions", "pools", "testCategories", "keywords"]
    pages: PageRange
    heading: str | None = Field(None, description="Members are the sections below this heading.")
    level: int | None = Field(None, description="Heading level of a member below `heading`.")
    title: Regex | None = Field(
        None, description="Pattern of a member title, with groups label and short or attribute."
    )
    exclude: list[str] = []
    names: list[str] = []
    columns: Columns | None = None


class PoolRule(Section):
    """What the book says about a pool that its name alone does not."""

    scope: Literal["entity", "party", "gm"]
    role: Literal["harm", "own", "party", "gm"]
    mark: Literal["slash", "cross"] | None = None
    value_word: str
    min: int = 0
    max: int | None = Field(None, description="Left out when each character sheet carries the maximum.")
    start: Literal["full", "empty"] | None = None
    reset: Literal["none", "session-start", "rest"]


class TestRule(Section):
    attribute: str | None = None
    picks_skill: bool = False
    outcomes: list[Literal["passed", "failed"]] = ["passed", "failed"]


class DerivedTerm(Section):
    """One number a formula reads, times its factor. A card field counts where it holds a number."""

    attribute: str | None = None
    skill: str | None = None
    field: str | None = None
    factor: int = 1

    @model_validator(mode="after")
    def _names_one_source(self) -> "DerivedTerm":
        if sum(source is not None for source in (self.attribute, self.skill, self.field)) != 1:
            raise ValueError("a term names one of attribute, skill or field")
        return self


class DerivedFormula(Section):
    """The terms summed and added to `plus`, then halved rounding up, then raised to `min`."""

    terms: list[DerivedTerm] = Field(min_length=1)
    plus: int = 0
    halve: bool = False
    min: int | None = None


class DerivedRule(Section):
    """A number of a character sheet that follows from others, or with no formula is only written."""

    id: str = Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", max_length=80)
    label: str = Field(min_length=1, max_length=500)
    pool: str | None = Field(None, description="The value is the maximum of this pool.")
    formula: DerivedFormula | None = None


class EntityKind(Section):
    id: str = Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")
    label: str


class Ability(Section):
    """An entry is an ability when its paragraphs start with all of `requires` and none of `unless`."""

    requires: list[str] = Field(min_length=1)
    unless: list[str] = []
    skip_titles: list[str] = []


class Preset(Section):
    """Field labels of a card that describes a ready-made character."""

    format: str = Field(description="The kind of the format that lists every label ending a field.")
    entity_type: EntityKind
    ability: str
    attributes: str
    keywords: str
    skip_titles: list[str] = []


class Statblock(Section):
    """A card with attribute short names as column headers over their values."""

    entity_type: EntityKind
    keywords: str
    pools: dict[str, str] = Field(min_length=1, description="Column header to pool id.")
    name_banner: Style | None = Field(None, description="Style of the name printed above the card.")


class Templates(Section):
    ability: Ability | None = None
    power: Ability | None = Field(
        None, description="Entries of powers a character can use, read as abilities."
    )
    item: Ability | None = Field(None, description="Entries of described gear, read as items.")
    preset: Preset | None = None
    statblock: Statblock | None = None


class EdgePattern(Section):
    """A mention is of this type when the text before it in the same paragraph matches this."""

    type: Literal["triggers", "prerequisite", "modifies"]
    before: Regex


class TableKind(Section):
    """A table is of this kind when its header has all of these columns, ignoring case."""

    kind: str
    columns: list[str] = Field(min_length=1)
    skill: str | None = Field(None, description="The skill a test with an item of such a table uses.")


class GoalTables(Section):
    """How a table of goals is recognised and which card value it belongs to."""

    roll: str = Field(description="Column header of the die results.")
    text: str = Field(description="Column header of the goals.")
    value_from: Literal["heading", "title"] = Field(
        "heading",
        description="The card value is the heading of the section the table sits in, or read from its title.",
    )
    title: Regex | None = Field(
        None, description="With value_from title: the pattern of the title, with group value."
    )

    @model_validator(mode="after")
    def _title_names_the_value(self) -> "GoalTables":
        if self.value_from == "title" and not (self.title and "(?P<value>" in self.title):
            raise ValueError("value_from title needs a title pattern with a group named value")
        return self


class Goal(Section):
    """A goal a character holds, paid from a pool, drawn on a table chosen by a card field."""

    label: str = Field(min_length=1, max_length=100)
    block: str = Field(
        min_length=1, max_length=100, description="Heading of the sheet block that lists goals."
    )
    pool: str = Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", max_length=80)
    amount: int = Field(ge=1, le=999)
    die: int = Field(ge=2, le=100)
    field: str = Field(
        pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", max_length=80, description="The card field that picks the table."
    )
    tables: GoalTables
    values: list[str] = Field(
        [],
        description="The values of the card field the book has a table for. One without a table is reported.",
    )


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
    # Both go into addresses, lists and buttons.
    id: str = Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", max_length=100)
    name: str = Field(max_length=100, pattern=r"\S")
    test: bool = Field(False, description="For the test suite; not offered for import.")
    attribution: str | None = Field(
        None,
        max_length=2000,
        description="Notice the book's licence asks to be shown with its content.",
    )
    public_images: bool = Field(
        False,
        description="The book's licence lets its pictures be shown to anyone. Otherwise they are shown "
        "only inside a campaign and to the admin.",
    )
    page_offset: int = Field(0, description="PDF page minus printed page.")
    layout: Layout
    headings: list[Heading] = Field(min_length=1)
    box_headings: list[Style] = []
    bookmark_min_size: float
    chapters: list[Chapter] = Field(min_length=1)
    chapters_named: bool = Field(
        False,
        description="Each chapter's title is printed where it opens. A file where most are not is refused.",
    )
    player_pages: list[tuple[int, int]] = Field(
        [], description="PDF page ranges outside the chapters that the player edition may show."
    )
    formats: list[Format] = []
    terms: Terms
    vocabulary: list[Anchor] = []
    tables: list[TableKind] = []
    glossary: Glossary = Glossary()
    templates: Templates = Templates()
    pool_rules: dict[str, PoolRule] = {}
    test_rules: dict[str, TestRule] = {}
    edge_patterns: list[EdgePattern] = []
    item_trait_columns: list[str] = []
    card_fields: list[dict[str, str]] = Field(
        [], description="The publicly visible fields of a character of this system: id, label, kind."
    )
    derived: list[DerivedRule] = Field(
        [],
        description="Numbers of a character sheet calculated from others. One that names something "
        "the book does not yield is left out of the system.",
    )
    goal: Goal | None = None
    quick_reference: str | None = Field(
        None, description="Column header of the tables whose rows read: name, then a short explanation."
    )

    @model_validator(mode="after")
    def _every_pool_has_a_rule(self) -> "Profile":
        for anchor in self.vocabulary:
            missing = [name for name in anchor.names if name not in self.pool_rules]
            if anchor.list == "pools" and missing:
                raise ValueError(f"pools without a rule: {', '.join(missing)}")
        return self

    @model_validator(mode="after")
    def _presets_have_a_format(self) -> "Profile":
        preset = self.templates.preset
        if preset and not any(f.kind == preset.format for f in self.formats):
            raise ValueError(f"the preset template needs a {preset.format} format")
        return self

    @model_validator(mode="after")
    def _player_pages_stay_out_of_gm_chapters(self) -> "Profile":
        for first, last in self.player_pages:
            if last < first:
                raise ValueError(f"player_pages: {first} to {last} is backwards")
            for chapter in self.chapters:
                if chapter.audience == "gm" and first <= chapter.pages[1] and chapter.pages[0] <= last:
                    raise ValueError(f"player_pages: {first} to {last} overlaps GM chapter {chapter.number}")
        return self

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


MAX_PROFILE = 64 * 1024
_MAX_PROBLEMS = 20


class ProfileError(Exception):
    """Why an uploaded profile cannot be used, one line for each fault."""

    def __init__(self, problems: list[str]) -> None:
        super().__init__("; ".join(problems))
        self.problems = problems


class _NoAliases(yaml.SafeLoader):
    """An alias lets a few lines stand for billions of values."""

    def compose_node(self, parent, index):
        if self.check_event(yaml.events.AliasEvent):
            raise yaml.YAMLError("aliases are not supported")
        return super().compose_node(parent, index)


def parse_profile(content: bytes) -> Profile:
    """A profile somebody uploaded: the same model as a shipped one, read with care."""
    if len(content) > MAX_PROFILE:
        raise ProfileError([f"The profile is larger than {MAX_PROFILE // 1024} KB."])
    try:
        data = yaml.load(content.decode("utf-8"), Loader=_NoAliases)
        profile = Profile.model_validate(data)
    except UnicodeDecodeError:
        raise ProfileError(["The file is not UTF-8 text."]) from None
    except yaml.MarkedYAMLError as error:
        line = f" in line {error.problem_mark.line + 1}" if error.problem_mark else ""
        raise ProfileError([f"Not valid YAML{line}: {error.problem}."]) from None
    except ValidationError as error:
        problems = [
            f"{'.'.join(str(part) for part in fault['loc']) or 'profile'}: {fault['msg']}"[:200]
            for fault in error.errors()[:_MAX_PROBLEMS]
        ]
        raise ProfileError(problems) from None
    except (yaml.YAMLError, RecursionError, ValueError, OverflowError) as error:
        reason = "it is nested too deeply" if isinstance(error, RecursionError) else str(error)
        raise ProfileError([f"Not valid YAML: {reason}."]) from None
    if any(known.id == profile.id for known in shipped_profiles(include_tests=True)):
        raise ProfileError([f"id: {profile.id} is the id of a built-in profile. Choose another."])
    return profile


def shipped_profiles(include_tests: bool = False) -> list[ProfileSummary]:
    loaded = [load_profile(path) for path in sorted(PROFILE_DIR.glob("*.yaml"))]
    return [ProfileSummary(id=p.id, name=p.name) for p in loaded if include_tests or not p.test]
