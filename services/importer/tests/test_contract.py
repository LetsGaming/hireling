import json
from pathlib import Path

from jsonschema import Draft202012Validator

from hireling_importer.export_openapi import TARGET, render

ROOT = Path(__file__).resolve().parents[3]
SCHEMA = ROOT / "services/importer/src/hireling_importer/definition.schema.json"


def test_committed_contract_is_current() -> None:
    assert TARGET.read_text(encoding="utf-8") == render()


def test_definition_schema_accepts_the_second_system() -> None:
    schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
    fragment = json.loads((ROOT / "fixtures/systems/d20-fragment.json").read_text(encoding="utf-8"))
    Draft202012Validator.check_schema(schema)
    assert list(Draft202012Validator(schema).iter_errors(fragment)) == []
