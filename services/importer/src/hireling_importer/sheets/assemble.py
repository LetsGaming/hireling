"""Turns a sheet as printed into character data under the ids of a system definition."""

import base64

from pydantic import BaseModel

from ..contract import (
    BackgroundBlock,
    CharacterAbility,
    CharacterData,
    CharacterItem,
    Choice,
    FieldWarning,
    NameMatch,
    PoolValue,
    SheetCharacter,
)
from ..found import Ids
from .base import ParsedSheet
from .names import match, normalise


class Record(BaseModel):
    id: str
    label: str


class Attribute(Record):
    short: str | None = None


class Pool(Record):
    scope: str
    role: str
    max: int | None = None
    start: str | None = None


class Derived(Record):
    pool: str | None = None


class Definition(BaseModel):
    """The parts of a system definition a sheet is read against."""

    attributes: list[Attribute]
    skills: list[Record]
    pools: list[Pool]
    abilities: list[Record]
    items: list[Record]
    cardFields: list[Record]
    derived: list[Derived] = []


def _values(
    printed: dict[str, int],
    records: list[Record],
    list_name: str,
    warnings: list[FieldWarning],
    optional: frozenset[str] = frozenset(),
) -> dict[str, int]:
    spare = {normalise(name) for name in optional}
    by_name = {normalise(name): value for name, value in printed.items()}
    values = {}
    used = set()
    for record in records:
        names = [normalise(name) for name in (getattr(record, "short", None), record.label) if name]
        found = next((name for name in names if name in by_name), None)
        if found is None:
            if spare.isdisjoint(names):
                warnings.append(
                    FieldWarning(field=f"{list_name}.{record.id}", message="Not found on the sheet.")
                )
        else:
            values[record.id] = by_name[found]
            used.add(found)
    if unknown := len(by_name.keys() - used):
        message = f"{unknown} values on the sheet have no entry in the definition."
        warnings.append(FieldWarning(field=list_name, message=message))
    return values


def _block(heading: str, text: str, parsed: ParsedSheet) -> BackgroundBlock:
    choices = parsed.choices
    hidden = True if heading in parsed.gm_hidden else None
    lines = [line.strip() for line in text.split("\n") if line.strip()]
    options = [line.removeprefix("• ").strip() for line in lines if line.startswith("• ")]
    if heading not in choices or not options:
        return BackgroundBlock(heading=heading, text=text, gmHidden=hidden)
    least, most = choices[heading]
    return BackgroundBlock(
        heading=heading,
        text="",
        choices=[Choice(text=option, kept=False) for option in options],
        choose=min(least, len(options)),
        most=most,
        # What stands before and between the options is the instruction, not one of them.
        note="\n".join(line for line in lines if not line.startswith("• ")) or None,
        gmHidden=hidden,
    )


def _pools(parsed: ParsedSheet, pools: list[Pool], warnings: list[FieldWarning]) -> dict[str, PoolValue]:
    own = [pool for pool in pools if pool.scope == "entity"]
    values = {}
    for pool in own:
        maximum = parsed.pools.get(pool.id, pool.max)
        if maximum is not None:
            start = pool.start or ("empty" if pool.role == "harm" else "full")
            values[pool.id] = PoolValue(value=0 if start == "empty" else maximum, max=maximum)
        elif pool.id not in parsed.optional_pools:
            warnings.append(FieldWarning(field=f"pools.{pool.id}", message="No maximum on the sheet."))
    for key in sorted(parsed.pools.keys() - {pool.id for pool in own}):
        warnings.append(FieldWarning(field=f"pools.{key}", message="Not a character pool of the definition."))
    return values


def _derived(parsed: ParsedSheet, records: list[Derived], warnings: list[FieldWarning]) -> dict[str, int]:
    values = {r.id: parsed.derived[r.id] for r in records if r.pool is None and r.id in parsed.derived}
    if unknown := len(parsed.derived) - len(values):
        message = f"{unknown} values on the sheet have no entry in the definition."
        warnings.append(FieldWarning(field="derived", message=message))
    return values


def _link(kind: str, names: list[str], records: list[Record], prefixes: tuple[str, ...]) -> list[NameMatch]:
    known = [(record.id, record.label) for record in records]
    matches = []
    for index, name in enumerate(names):
        found = match(name, known, prefixes)
        matches.append(
            NameMatch(
                kind=kind,
                index=index,
                label=name,
                id=found.id,
                confidence=found.confidence,
                suggestions=found.suggestions,
            )
        )
    return matches


def character(parsed: ParsedSheet, definition: Definition) -> SheetCharacter:
    warnings: list[FieldWarning] = []
    names = [name for name, _ in parsed.abilities]
    abilities = _link("ability", names, definition.abilities, parsed.name_prefixes)
    items = _link("item", parsed.items, definition.items, parsed.name_prefixes)
    card_fields = {record.id for record in definition.cardFields}
    for key in sorted(parsed.fields.keys() - card_fields):
        warnings.append(FieldWarning(field=f"fields.{key}", message="The definition has no such card field."))
    for name, value in (
        ("portrait", parsed.portrait),
        ("intro", parsed.intro),
        ("background", parsed.background),
    ):
        if not value:
            warnings.append(FieldWarning(field=name, message="Not found on the sheet."))
    portrait = None
    if parsed.portrait:
        portrait = "data:image/png;base64," + base64.b64encode(parsed.portrait).decode()
    free = Ids()
    data = CharacterData(
        name=parsed.name,
        fields=parsed.fields,
        portrait=portrait,
        intro=parsed.intro,
        attributes=_values(parsed.attributes, definition.attributes, "attributes", warnings),
        derived=_derived(parsed, definition.derived, warnings) or None,
        abilities=[
            CharacterAbility(
                id=found.id or f"sheet-{free.take(found.label)}", label=found.label, text=text or None
            )
            for found, (_, text) in zip(abilities, parsed.abilities, strict=True)
        ],
        items=[CharacterItem(id=found.id, label=found.label) for found in items],
        background=[_block(heading, text, parsed) for heading, text in parsed.background],
        pools=_pools(parsed, definition.pools, warnings),
    )
    return SheetCharacter(
        pages=parsed.pages,
        data=data,
        skills=_values(parsed.skills, definition.skills, "skills", warnings, parsed.optional_skills),
        matches=[*abilities, *items],
        warnings=warnings,
    )
