"""The shape of the written content files, checked before anything is drawn."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Name = Annotated[str, StringConstraints(min_length=2, max_length=40, pattern=r"^[A-Z][A-Za-z' -]*$")]
Text = Annotated[str, StringConstraints(min_length=20, max_length=1400)]
Line = Annotated[str, StringConstraints(min_length=3, max_length=200)]


class Part(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Talent(Part):
    name: Name
    cost: int = Field(ge=10, le=60, multiple_of=5)
    needs: Line | None = None
    effect: Text


class Rite(Part):
    name: Name
    cost: int = Field(ge=10, le=60, multiple_of=5)
    mark: int = Field(ge=1, le=6)
    kindling: Literal["Action", "Full round", "One minute", "One hour"]
    lasts: Line
    reach: Line
    keywords: list[str] = Field(min_length=1, max_length=4)
    effect: Text
    fed: Line | None = None


class Gear(Part):
    name: Name
    text: Line
    effect: Line | None = None
    price: int = Field(ge=1, le=20)
    scarcity: str
    keywords: list[str] = Field(min_length=1, max_length=3)


class Ability(Part):
    name: Name
    text: Line


class Calling(Part):
    name: Name
    tier: int = Field(ge=1, le=4)
    keywords: list[str] = Field(min_length=1, max_length=3)
    attributes: dict[str, int] = Field(min_length=2, max_length=4)
    skills: dict[str, int] = Field(min_length=2, max_length=4)
    ability: Ability
    kit: list[str] = Field(min_length=2, max_length=4)
    text: list[Text] = Field(min_length=1, max_length=3)


class Foe(Part):
    name: Name
    text: list[Text] = Field(min_length=1, max_length=2)
    tier: int = Field(ge=1, le=4)
    keywords: list[str] = Field(min_length=1, max_length=3)
    attributes: dict[str, int] = Field(min_length=8, max_length=8)
    guard: int = Field(ge=1, le=9)
    poise: int = Field(ge=1, le=20)
    vigour: int = Field(ge=1, le=40)
    daze: int = Field(ge=1, le=20)
    attacks: list[Line] = Field(min_length=1, max_length=3)
    abilities: list[Line] = Field(min_length=1, max_length=3)


class Box(Part):
    title: Name
    text: list[Text] = Field(min_length=1, max_length=3)


class Table(Part):
    heading: Name
    title: Name | None = None
    ruled: bool = False
    columns: list[str] = Field(min_length=2, max_length=12)
    rows: list[list[str | int]] = Field(min_length=2, max_length=30)


class Block(Part):
    """One of the keys, never two."""

    h2: Name | None = None
    h3: Name | None = None
    h4: Name | None = None
    p: Text | None = None
    bullets: list[Line] | None = None
    box: Box | None = None
    table: Table | None = None


class Group[T](Part):
    title: Name
    intro: list[Text] = Field(min_length=1, max_length=3)
    entries: list[T] = Field(min_length=1)


class Guild(Part):
    name: Name
    text: list[Text] = Field(min_length=3, max_length=5)
    vows: list[Line] = Field(min_length=6, max_length=6)
    sections: list[Block] = Field(min_length=2)


class WeaponTables(Part):
    """Rows follow the columns the kit chapter prints."""

    ranged: list[list[str | int]] = Field(min_length=16)
    close: list[list[str | int]] = Field(min_length=16)
    thrown: list[list[str | int]] = Field(min_length=5)
    armour: list[list[str | int]] = Field(min_length=8)
    stores: list[list[str | int]] = Field(min_length=16)


class Entry(Part):
    title: Name
    text: list[Text] = Field(min_length=1, max_length=4)


class GuideChapter(Part):
    title: Name
    intro: list[Text] = Field(min_length=1, max_length=2)
    entries: list[Entry] = Field(min_length=3)


class Pools(Part):
    spark: int = Field(ge=1, le=6)
    vigour: int = Field(ge=4, le=20)
    daze: int = Field(ge=2, le=12)
    ember: int | None = Field(None, ge=1, le=6)


class Values(Part):
    guard: int = Field(ge=1, le=9)
    poise: int = Field(ge=2, le=12)
    pace: int = Field(ge=4, le=10)


class Character(Part):
    name: Name
    calling: Name
    guild: Name
    home: Name
    tier: int = Field(ge=1, le=4)
    keywords: list[str] = Field(min_length=1, max_length=3)
    heading: Name
    intro: Text
    quote: Line
    attributes: dict[str, int] = Field(min_length=8, max_length=8)
    skills: dict[str, int] = Field(min_length=5, max_length=9)
    pools: Pools
    values: Values
    talents: list[Name] = Field(min_length=2, max_length=4)
    rites: list[Name] = Field(max_length=2)
    weapons: list[str] = Field(min_length=1, max_length=3)
    gear: list[str] = Field(min_length=2, max_length=4)
    background: Text
    connections: list[Line] = Field(min_length=2, max_length=3)
    secrets: list[Line] = Field(min_length=1, max_length=2)
    vows: list[Line] = Field(min_length=2, max_length=3)
    keepsake: Box


class Characters(Part):
    characters: list[Character] = Field(min_length=6, max_length=6)


class Scene(Part):
    title: Name
    read_aloud: Text
    text: list[Text] = Field(min_length=2, max_length=5)
    tests: list[Line] = Field(min_length=1, max_length=3)
    foes: list[Line] = Field(max_length=3)
    box: Box | None = None
    next: Line


class Adventure(Part):
    title: Name
    intro: list[Text] = Field(min_length=3, max_length=5)
    background: list[Block] = Field(min_length=4)
    scenes: list[Scene] = Field(min_length=12, max_length=12)
    people: list[Foe] = Field(min_length=4, max_length=6)
    aftermath: list[Block] = Field(min_length=2)


class Rules(Part):
    chapters: dict[int, list[Block]]


class Talents(Part):
    groups: list[Group[Talent]]


class Rites(Part):
    groups: list[Group[Rite]]


class Kit(Part):
    intro: list[Block]
    tables: WeaponTables
    gear: list[Group[Gear]]


class Guilds(Part):
    guilds: list[Guild] = Field(min_length=6, max_length=6)


class Callings(Part):
    intro: list[Text]
    callings: list[Calling] = Field(min_length=12)


class Foes(Part):
    groups: list[Group[Foe]]


class Keeper(Part):
    sections: list[Block]


class Setting(Part):
    core: list[Block]
    guide: list[GuideChapter] = Field(min_length=5)


class Variant(Part):
    title: Name
    blocks: list[Block]


FILES: dict[str, type[Part]] = {
    "rules": Rules,
    "talents": Talents,
    "rites": Rites,
    "kit": Kit,
    "guilds": Guilds,
    "callings": Callings,
    "foes": Foes,
    "keeper": Keeper,
    "setting": Setting,
    "variant": Variant,
    "characters": Characters,
    "adventure": Adventure,
}
