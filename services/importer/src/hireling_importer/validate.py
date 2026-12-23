"""The checks of `packages/shared/src/validate.ts`: shape, duplicate ids and references.

Messages name lists and ids, never other values: a definition holds the text of a book.
"""

import json
from collections.abc import Iterator
from functools import cache
from pathlib import Path

from jsonschema import Draft202012Validator

_SCHEMA = Path(__file__).parent / "definition.schema.json"
LISTS = (
    "attributes",
    "skills",
    "pools",
    "conditions",
    "testCategories",
    "keywords",
    "abilities",
    "items",
    "entityTypes",
    "entities",
    "cardFields",
    "ruleEntries",
    "derived",
    "goalTables",
)
_TERM_LISTS = {"attribute": "attributes", "skill": "skills", "field": "cardFields"}


@cache
def _validator() -> Draft202012Validator:
    return Draft202012Validator(json.loads(_SCHEMA.read_text(encoding="utf-8")))


def _predicate_references(predicate: dict) -> Iterator[tuple[str, str]]:
    for key, value in predicate.items():
        if key in ("all", "any"):
            for part in value:
                yield from _predicate_references(part)
        elif key == "not":
            yield from _predicate_references(value)
        elif key == "keyword":
            yield "keywords", value["has"]
        else:
            yield "pools" if key == "pool" else "attributes", value["id"]


def _references(definition: dict) -> Iterator[tuple[str, str, str]]:
    """Every (place, list, id) that has to exist."""
    if goal := definition.get("goal"):
        yield "goal", "pools", goal["pool"]
        yield "goal", "cardFields", goal["field"]
    for value in definition.get("derived", []):
        where = f"derived {value['id']}"
        if "pool" in value:
            yield where, "pools", value["pool"]
        for term in value.get("formula", {}).get("terms", []):
            for key, name in _TERM_LISTS.items():
                if key in term:
                    yield where, name, term[key]
    for name in ("attributes", "skills", "pools", "testCategories", "keywords", "items", "abilities"):
        for record in definition[name]:
            if "ruleEntry" in record:
                yield f"{name} {record['id']}", "ruleEntries", record["ruleEntry"]
    for entry in definition["ruleEntries"]:
        if "parent" in entry:
            yield f"rule {entry['id']}", "ruleEntries", entry["parent"]
    for skill in definition["skills"]:
        yield f"skill {skill['id']}", "attributes", skill["attribute"]
    for pool in definition["pools"]:
        for threshold in pool.get("thresholds", []):
            if "ruleEntry" in threshold:
                yield f"pool {pool['id']}", "ruleEntries", threshold["ruleEntry"]
    for condition in definition["conditions"]:
        if "ruleEntry" in condition:
            yield f"condition {condition['id']}", "ruleEntries", condition["ruleEntry"]
    for test in definition["testCategories"]:
        if "attribute" in test:
            yield f"test {test['id']}", "attributes", test["attribute"]
    for ability in definition["abilities"]:
        where = f"ability {ability['id']}"
        for trigger in ability["triggers"]:
            event = trigger["event"]
            if "test" in event:
                yield where, "testCategories", event["test"]
            else:
                yield where, "pools", event["threshold"]
            if "cost" in trigger:
                yield where, "pools", trigger["cost"]["pool"]
            if trigger["condition"]:
                for name, value in _predicate_references(trigger["condition"]):
                    yield where, name, value
    for item in definition["items"]:
        for trait in item["traits"]:
            yield f"item {item['id']}", "keywords", trait
        if "skill" in item:
            yield f"item {item['id']}", "skills", item["skill"]
    for kind in definition["entityTypes"]:
        for name in ("attributes", "pools"):
            for value in kind[name]:
                yield f"entity type {kind['id']}", name, value
    for entity in definition["entities"]:
        where = f"entity {entity['id']}"
        yield where, "entityTypes", entity["type"]
        for name in ("attributes", "pools", "keywords"):
            for value in entity.get(name, ()):
                yield where, name, value


def _goal_faults(definition: dict) -> Iterator[str]:
    goal = definition.get("goal")
    if goal and any(p["id"] == goal["pool"] and p["scope"] == "gm" for p in definition["pools"]):
        yield f"goal: pool {goal['pool']} is the GM's"
    values: dict[str, str] = {}
    for table in definition.get("goalTables", []):
        where = f"goal table {table['id']}"
        first = values.setdefault(table["value"].strip().lower(), table["id"])
        if first != table["id"]:
            yield f"{where}: same card value as {first}"
        rolls: set[int] = set()
        for row in table["rows"]:
            roll = row["roll"]
            if roll in rolls:
                yield f"{where}: number {roll} twice"
            elif goal and roll > goal["die"]:
                yield f"{where}: number {roll} is above the die"
            rolls.add(roll)


def validate_definition(definition: dict) -> list[str]:
    errors = [
        f"/{'/'.join(map(str, error.absolute_path))} fails {error.validator}"
        for error in _validator().iter_errors(definition)
    ]
    if errors:
        return errors
    ids: dict[str, set[str]] = {name: set() for name in LISTS}
    for name in LISTS:
        for record in definition.get(name, []):
            if record["id"] in ids[name]:
                errors.append(f"{name}: duplicate id {record['id']}")
            ids[name].add(record["id"])
    errors += [
        f"{where}: unknown {name} id"
        for where, name, value in _references(definition)
        if value not in ids[name]
    ]
    errors += _goal_faults(definition)
    errors += [
        f"pool {pool['id']}: no maximum"
        for pool in definition["pools"]
        if "max" not in pool and "maxFrom" not in pool
    ]
    modifiable = ids["attributes"] | ids["skills"] | ids["testCategories"]
    for condition in definition["conditions"]:
        if any(m["target"] not in modifiable for m in condition.get("modifiers", [])):
            errors.append(f"condition {condition['id']}: unknown modifier target")
    outcomes = {test["id"]: test["outcomes"] for test in definition["testCategories"]}
    for ability in definition["abilities"]:
        for trigger in ability["triggers"]:
            test, on = trigger["event"].get("test"), trigger["event"].get("on", "declared")
            if on != "declared" and test in outcomes and on not in outcomes[test]:
                errors.append(f"ability {ability['id']}: test has no outcome {on}")
            if "cost" in trigger and trigger["type"] != "cta":
                errors.append(f"ability {ability['id']}: only a cta trigger can have a cost")
    targets = ids["ruleEntries"] | ids["testCategories"] | ids["conditions"]
    for entry in definition["ruleEntries"]:
        if any(edge["to"] not in targets for edge in entry["edges"]):
            errors.append(f"rule {entry['id']}: unknown edge target")
    return errors
