"""Goal tables: one table of goals for each value of a card field, drawn by a die result."""

import re
from dataclasses import dataclass

from .found import Found, Ids, display_name, doubts
from .profile import Goal, Profile
from .segment import Entry
from .tables import Table

_ROLL = re.compile(r"^(\d+)(?:\s*[-\u2013\u2212]\s*(\d+))?$")
_MAX_TEXT = 1000


@dataclass
class GoalResult:
    goal: dict | None
    tables: list[Found]
    missing: list[str]
    """Values the profile expects that no table was found for."""


def _column(table: Table, name: str) -> str | None:
    return next((column for column in table.columns if column.casefold() == name.casefold()), None)


def _value(goal: Goal, entry: Entry, table: Table) -> str | None:
    if goal.tables.value_from == "heading":
        return display_name(entry.title)
    found = re.search(goal.tables.title or "", table.title or "")
    return display_name(found["value"].strip()) if found else None


def _rows(goal: Goal, table: Table, roll: str, text: str) -> tuple[dict[int, str], list[str]]:
    """Rows by die result, and what was wrong with the rest."""
    rows: dict[int, str] = {}
    faults: list[str] = []
    for row in table.rows:
        parsed = _ROLL.match(" ".join(row.get(roll, "").split()))
        words = row.get(text, "").strip()
        if not parsed or not words:
            faults.append("a row could not be read")
            continue
        low, high = int(parsed[1]), int(parsed[2] or parsed[1])
        if not 1 <= low <= high <= goal.die:
            faults.append("a row has a number outside the die")
            continue
        if len(words) > _MAX_TEXT:
            words = words[:_MAX_TEXT].rstrip()
            faults.append("a row was cut to fit")
        for number in range(low, high + 1):
            if number in rows:
                faults.append(f"number {number} appears twice")
            else:
                rows[number] = words
    return rows, faults


def goal_tables(entries: list[Entry], profile: Profile, pools: set[str], fields: set[str]) -> GoalResult:
    """The goal kind and its tables. Nothing when the profile has none or the book lacks its pool."""
    goal = profile.goal
    if goal is None or goal.pool not in pools or goal.field not in fields:
        return GoalResult(None, [], [])
    ids = Ids()
    found: list[Found] = []
    seen: dict[str, Found] = {}
    for entry in entries:
        # A table of the GM's chapters or the setting chapter would reach players through the definition.
        if entry.audience != "player" or entry.setting:
            continue
        for table in entry.tables:
            roll, text = _column(table, goal.tables.roll), _column(table, goal.tables.text)
            value = _value(goal, entry, table) if roll and text else None
            if not (roll and text and value):
                continue
            rows, faults = _rows(goal, table, roll, text)
            if not rows:
                continue
            if (first := seen.get(value.casefold())) is not None:
                first.confidence, first.reason = doubts(
                    first.reason, "a second table was found for this value"
                )
                continue
            lost = [str(n) for n in range(1, goal.die + 1) if n not in rows]
            confidence, reason = doubts(
                *dict.fromkeys(faults), f"no row for {', '.join(lost)}" if lost else None
            )
            record = {
                "id": ids.take(value),
                "value": value,
                "rows": [{"roll": n, "text": rows[n]} for n in sorted(rows)],
            }
            made = Found("goalTables", record, table.page, confidence, reason)
            seen[value.casefold()] = made
            found.append(made)
    held = {f.record["value"].casefold() for f in found}
    missing = [value for value in goal.values if value.casefold() not in held]
    kind = {key: getattr(goal, key) for key in ("label", "block", "pool", "amount", "die", "field")}
    return GoalResult(kind, found, missing)
