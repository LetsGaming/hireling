"""Attributes, skills, conditions, pools and test categories, from the profile's anchors."""

import re

from .contract import Confidence
from .found import Found, Ids, display_name, doubts, slug
from .profile import Anchor, PoolRule, Profile, TestRule
from .segment import Entry, normalise

_LISTS = ("attributes", "skills", "pools", "conditions", "testCategories")


def _in_pages(entry: Entry, anchor: Anchor) -> bool:
    return anchor.pages[0] <= entry.page <= anchor.pages[1] and entry.audience == "player"


def _below(entries: list[Entry], anchor: Anchor) -> list[Entry]:
    start = next(
        (
            index
            for index, entry in enumerate(entries)
            if _in_pages(entry, anchor) and normalise(entry.title) == normalise(anchor.heading)
        ),
        None,
    )
    if start is None:
        return []
    members = []
    for entry in entries[start + 1 :]:
        if entry.level <= entries[start].level or not _in_pages(entry, anchor):
            break
        if anchor.level is None or entry.level == anchor.level:
            members.append(entry)
    return members


def _named(entries: list[Entry], anchor: Anchor, name: str) -> Entry | None:
    """The section about a name: its own heading, preferably inside the anchor's pages."""
    wanted = {normalise(name), normalise(f"{name}s")}
    found = [e for e in entries if e.audience == "player" and normalise(e.title) in wanted]
    return next((e for e in found if _in_pages(e, anchor)), found[0] if found else None)


def _members(entries: list[Entry], anchor: Anchor) -> list[tuple[str, dict[str, str], Entry | None]]:
    """Label, pattern groups and defining section of every member of one anchor."""
    members: list[tuple[str, dict[str, str], Entry | None]] = []
    excluded = {normalise(title) for title in anchor.exclude}
    if anchor.title:
        for entry in entries:
            found = re.match(anchor.title, entry.title)
            if found and _in_pages(entry, anchor) and normalise(entry.title) not in excluded:
                groups = found.groupdict()
                members.append((display_name(groups.get("label") or entry.title), groups, entry))
    elif anchor.heading:
        members += [
            (display_name(entry.title), {}, entry)
            for entry in _below(entries, anchor)
            if normalise(entry.title) not in excluded
        ]
    members += [(name, {}, _named(entries, anchor, name)) for name in anchor.names]
    return members


def _pool(rule: PoolRule) -> dict:
    record = {"scope": rule.scope, "role": rule.role, "valueWord": rule.value_word, "min": rule.min}
    if rule.mark:
        record["mark"] = rule.mark
    record |= {"maxFrom": "sheet"} if rule.max is None else {"max": rule.max}
    if rule.start:
        record["start"] = rule.start
    return record | {"reset": rule.reset}


def vocabulary(entries: list[Entry], profile: Profile) -> list[Found]:
    """Every list except keywords, which come from the glossary."""
    found: list[Found] = []
    ids = {name: Ids() for name in _LISTS}
    seen: set[tuple[str, str]] = set()
    shorts: dict[str, str] = {}
    anchors = sorted((a for a in profile.vocabulary if a.list in _LISTS), key=lambda a: _LISTS.index(a.list))
    for anchor in anchors:
        for label, groups, entry in _members(entries, anchor):
            key = (anchor.list, slug(label))
            if key in seen:
                continue
            seen.add(key)
            record: dict = {"label": label}
            reasons = [None if entry else "named in the profile; no section has this name"]
            if anchor.list == "attributes":
                if short := groups.get("short"):
                    record["short"] = short
            elif anchor.list == "skills":
                attribute = shorts.get((groups.get("attribute") or "").casefold())
                if attribute is None:
                    continue
                record["attribute"] = attribute
            elif anchor.list == "pools":
                record |= _pool(profile.pool_rules[label])
                reasons.append("pool settings come from the profile")
                if "maxFrom" in record:
                    reasons.append("check where the maximum comes from")
            elif anchor.list == "testCategories":
                rule = profile.test_rules.get(label, TestRule())
                record["outcomes"] = list(rule.outcomes)
                if rule.picks_skill:
                    record["picksSkill"] = True
                if rule.attribute:
                    record["attribute"] = rule.attribute
            if entry:
                record["ruleEntry"] = entry.id
            record = {"id": ids[anchor.list].take(label), **record}
            if anchor.list == "attributes" and "short" in record:
                shorts[record["short"].casefold()] = record["id"]
            confidence, reason = doubts(*reasons)
            if anchor.list == "testCategories":
                confidence, reason = Confidence.check, reason or "check the outcomes and the attribute"
            found.append(Found(anchor.list, record, entry.page if entry else None, confidence, reason))
    return found
