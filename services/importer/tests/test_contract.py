import copy
import json
from pathlib import Path

from jsonschema import Draft202012Validator

from hireling_importer.export_openapi import TARGET, render
from hireling_importer.validate import validate_definition

ROOT = Path(__file__).resolve().parents[3]
SCHEMA = ROOT / "services/importer/src/hireling_importer/definition.schema.json"


def test_committed_contract_is_current() -> None:
    assert TARGET.read_text(encoding="utf-8") == render()


def test_definition_schema_accepts_the_second_system() -> None:
    schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
    fragment = json.loads((ROOT / "fixtures/systems/d20-fragment.json").read_text(encoding="utf-8"))
    Draft202012Validator.check_schema(schema)
    assert list(Draft202012Validator(schema).iter_errors(fragment)) == []


def test_goal_references_are_checked() -> None:
    fragment = json.loads((ROOT / "fixtures/systems/d20-fragment.json").read_text(encoding="utf-8"))
    assert validate_definition(fragment) == []
    for change, message in (
        (lambda d: d["goal"].update(pool="nothing"), "goal: unknown pools id"),
        (lambda d: d["goal"].update(field="nothing"), "goal: unknown cardFields id"),
        (lambda d: d["pools"][1].update(scope="gm"), "goal: pool spell-slots is the GM's"),
        (lambda d: d["goalTables"][0]["rows"][1].update(roll=1), "goal table warden-vows: number 1 twice"),
        (
            lambda d: d["goalTables"][0]["rows"][1].update(roll=7),
            "goal table warden-vows: number 7 is above the die",
        ),
        (
            lambda d: d["goalTables"].append({**d["goalTables"][0], "id": "more-vows", "value": " warden"}),
            "goal table more-vows: same card value as warden-vows",
        ),
    ):
        broken = copy.deepcopy(fragment)
        change(broken)
        assert validate_definition(broken) == [message]
