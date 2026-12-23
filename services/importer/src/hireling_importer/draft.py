"""Puts everything extracted from one book into a draft system definition."""

import re
from collections.abc import Callable, Iterator
from dataclasses import replace
from pathlib import Path

import pymupdf
from pymupdf import Document

from .contract import Confidence, Draft, EntryReport, Picture
from .found import Found, Ids, display_name, doubts, slug
from .glossary import Term, build_glossary
from .goals import goal_tables
from .graph import Mentions, Node, link, summaries
from .markdown import entry_markdown, plain_markdown
from .pdf import image_file, open_pdf
from .pictures import find_pictures
from .profile import Chapter, Profile
from .segment import Entry, Words, segment
from .tables import table_text
from .templates import Terms, abilities, described_items, presets, statblocks
from .validate import LISTS, validate_definition
from .vocabulary import vocabulary

STEPS = (
    ("sections", "Reading the chapters"),
    ("glossary", "Reading the index and keyword list"),
    ("templates", "Reading abilities, character cards and statblocks"),
    ("links", "Linking the rules"),
    ("check", "Checking the draft"),
)

Progress = Callable[[str], None]


def _entry_text(entry: Entry) -> str:
    return "\n".join([*entry.paragraphs, *map(table_text, entry.tables), *entry.sidebars])


def _restricted(glossary: list[Term], nodes: list[Node], profile: Profile) -> tuple[set[str], set[str]]:
    """Terms of the Gamemaster chapters alone, and terms that no player chapter but the setting one holds."""
    mentions = Mentions(glossary)
    seen: dict[str, set[str]] = {}
    for node in nodes:
        for mention in mentions.find(f"{node.title}\n{node.text}"):
            seen.setdefault(mention[1].casefold(), set()).add("setting" if node.setting else node.audience)
    for term in glossary:
        for page in term.pages:
            for chapter in profile.chapters:
                if chapter.pages[0] <= page <= chapter.pages[1]:
                    where = "setting" if chapter.setting else chapter.audience
                    seen.setdefault(term.term.casefold(), set()).add(where)
    gm = {name for name, where in seen.items() if where == {"gm"}}
    setting = {name for name, where in seen.items() if "setting" in where and "player" not in where}
    return gm, setting


def _rule_nodes(
    entries: list[Entry], glossary: list[Term], gm_only: set[str], setting_only: set[str]
) -> list[Node]:
    nodes = [
        Node(e.id, e.title, e.audience, _entry_text(e), (e.page, e.page_end), e.bookmarked, setting=e.setting)
        for e in entries
    ]
    # A chapter with no words of its own explains no term.
    titles = {slug(node.title) for node in nodes if node.text or not node.id.startswith("chapter-")}
    ids = Ids()
    for term in glossary:
        # A term explained only in the index or keyword list needs an entry of its own.
        if term.definition and slug(term.term) not in titles:
            prefix = "keyword" if term.keyword else "term"
            audience = "gm" if term.term.casefold() in gm_only else "player"
            node = Node(ids.take(f"{prefix} {term.term}"), term.term, audience, term.definition)
            node.setting = audience == "player" and term.term.casefold() in setting_only
            nodes.append(node)
    return nodes


def _explain(records: list[Found], nodes: list[Node]) -> None:
    """Points keywords, items and abilities at the section of their name, where the book has one."""
    by_title: dict[str, str] = {}
    # A section of a name explains it better than the chapter of that name.
    for node in sorted(nodes, key=lambda n: (n.setting, n.id.startswith("chapter-"))):
        if node.audience == "player":
            by_title.setdefault(slug(node.title), node.id)
    for item in records:
        if item.list_name in ("keywords", "items", "abilities") and (
            target := by_title.get(slug(item.record["label"]))
        ):
            item.record["ruleEntry"] = target


def _cuts(text: str) -> tuple[str | None, str | None]:
    """Signs that a text is a piece of another: it starts or stops inside a sentence."""
    text = text.strip()
    if not text:
        return None, None
    last = text.rsplit("\n", 1)[-1]
    # A list item or a table row, or a figure or a name, may end without a full stop.
    # So may the author under a quote.
    open_end = (
        "|" in last or last.lstrip().startswith(("•", "-", "*", "\u2014", "\u2013")) or last[-1].isdigit()
    )
    return (
        "the text starts in the middle of a sentence" if text[0].islower() else None,
        None if open_end or last[-1] in '.!?:;)]”"’…' else "the text stops in the middle of a sentence",
    )


def _rule_entries(entries: list[Entry], nodes: list[Node], profile: Profile, words: Words) -> Iterator[Found]:
    # Only what is stored: matching and templates go on reading the titles as printed.
    titles = {e.id: words.titled(e.title) for e in entries}
    summary = summaries([replace(e, title=titles[e.id]) for e in entries], profile)
    marked = {e.id: entry_markdown(e) for e in entries}
    parents = {e.id: e.parent for e in entries if e.parent}
    sectioned = set(parents.values())

    def printed(page: int) -> int | None:
        return page - profile.page_offset if page > profile.page_offset else None

    for node in nodes:
        record = {
            "id": node.id,
            "title": titles.get(node.id, node.title),
            "audience": node.audience,
            "summary": summary.get(node.id, node.text),
        }
        if parent := parents.get(node.id):
            record["parent"] = parent
        if node.setting:
            record["setting"] = True
        if node.text:
            # A term of the index alone has no entry, only its words.
            record["text"] = marked.get(node.id) or plain_markdown(node.text)
        if node.pages:
            for key, page in zip(("page", "pageEnd"), node.pages, strict=True):
                if number := printed(page):
                    record[key] = number
        record["edges"] = [{"type": kind, "to": target} for target, kind in node.edges.items()]
        # A heading the book's bookmarks do not list is doubtful only where its text looks cut.
        unlisted = not node.bookmarked and bool(node.pages)
        confidence, reason = doubts(*(_cuts(node.text) if unlisted else ()))
        if not node.text and node.id not in sectioned:
            confidence, reason = Confidence.low, "a heading with no text under it"
        yield Found("ruleEntries", record, node.pages[0] if node.pages else None, confidence, reason)


def _keywords(glossary: list[Term], gm_only: set[str]) -> list[Found]:
    ids = Ids()
    # The keyword list has no audience, so a keyword of the Gamemaster alone stays out of it.
    return [
        Found("keywords", {"id": ids.take(term.term), "label": term.term})
        for term in glossary
        if term.keyword and term.term.casefold() not in gm_only
    ]


def _items(
    entries: list[Entry], profile: Profile, keywords: dict[str, str], skills: dict[str, str]
) -> list[Found]:
    """Rows of the weapon, armour and gear tables of player chapters."""
    named = ((table.kind, slug(table.skill)) for table in profile.tables if table.skill)
    used = {kind: skills[name] for kind, name in named if name in skills}
    traits = {column.casefold() for column in profile.item_trait_columns}
    found: list[Found] = []
    ids = Ids()
    seen: set[tuple] = set()
    for entry in entries:
        if entry.audience != "player":
            continue
        for table in (t for t in entry.tables if t.kind):
            for row in table.rows:
                name = row.get(table.columns[0], "")
                key = (table.kind, name, *row.values())
                if not name or key in seen:
                    continue
                seen.add(key)
                known = [
                    keywords[slug(part)]
                    for column, value in row.items()
                    if column.casefold() in traits
                    for part in value.split(",")
                    if slug(part) in keywords
                ]
                label = display_name(name)
                record = {
                    "id": ids.take(label),
                    "label": label,
                    "kind": table.kind,
                    "traits": list(dict.fromkeys(known)),
                    "stats": {column: value for column, value in row.items() if column != table.columns[0]},
                }
                if table.kind in used:
                    record["skill"] = used[table.kind]
                found.append(Found("items", record, table.page))
    return found


def _described(
    entries: list[Entry], profile: Profile, keywords: dict[str, str], items: list[Found]
) -> list[Found]:
    """Described gear that no table row already names."""
    ids = Ids()
    for item in items:
        ids.taken.add(item.id)
    named = {slug(item.record["label"]) for item in items}
    found = [item for item in described_items(entries, profile, keywords) if item.id not in named]
    for item in found:
        item.record["id"] = ids.take(item.record["label"])
    return found


def _entity_types(entities: list[Found], profile: Profile) -> list[Found]:
    rules = [profile.templates.preset, profile.templates.statblock]
    found = []
    for kind in (rule.entity_type for rule in rules if rule):
        of_kind = [e.record for e in entities if e.record["type"] == kind.id]
        if of_kind:
            record = {
                "id": kind.id,
                "label": kind.label,
                "attributes": list(dict.fromkeys(a for e in of_kind for a in e.get("attributes", {}))),
                "pools": list(dict.fromkeys(p for e in of_kind for p in e.get("pools", {}))),
            }
            found.append(Found("entityTypes", record))
    return found


def _drop_unknown_pools(entities: list[Found], pools: set[str]) -> None:
    for entity in entities:
        maxima = entity.record.get("pools", {})
        for name in set(maxima) - pools:
            del maxima[name]
            entity.confidence, entity.reason = (
                Confidence.check,
                "the card names a pool that was not found in the book",
            )


def _derived(profile: Profile, found: list[Found]) -> list[Found]:
    """The formulas of the profile whose every reference the book yielded."""
    known = {(f.list_name, f.id) for f in found}
    wanted = []
    for rule in profile.derived:
        record = rule.model_dump(exclude_defaults=True)
        needs = [("pools", rule.pool)] if rule.pool is not None else []
        for term in rule.formula.terms if rule.formula else []:
            needs += [("attributes", term.attribute), ("skills", term.skill), ("cardFields", term.field)]
        if all(value is None or (name, value) in known for name, value in needs):
            wanted.append(Found("derived", record))
    return wanted


def _mark_setting(records: list[Found], profile: Profile, setting_only: set[str]) -> None:
    """Carries the setting chapter's mark to what was read from it, so that it closes with it."""
    spans = [chapter.pages for chapter in profile.chapters if chapter.setting]
    for found in records:
        if found.list_name == "keywords":
            marked = found.record["label"].casefold() in setting_only
        else:
            marked = found.list_name in ("abilities", "items", "entities") and any(
                first <= (found.page or 0) <= last for first, last in spans
            )
        if marked:
            found.record["setting"] = True


class WrongBook(Exception):
    """The file is not the book the profile describes."""


def _check_book(document: Document, profile: Profile) -> None:
    """A wrong profile would still read something, and give players pages meant for the Gamemaster.

    A chapter names itself where it opens, in a heading, a running header or a margin tab.
    """

    def plain(text: str) -> str:
        return re.sub(r"[\W_]", "", text.casefold())

    def opens(chapter: Chapter) -> bool:
        first, last = chapter.pages
        pages = range(first, min(last, first + 1, document.page_count) + 1)
        return any(plain(chapter.title) in plain(document[number - 1].get_text()) for number in pages)

    if profile.chapters_named and 2 * sum(map(opens, profile.chapters)) <= len(profile.chapters):
        raise WrongBook


class LockedBook(Exception):
    """The file asks for a password."""


class NoText(Exception):
    """The pages are pictures, or the file lost them."""


# A page of a rulebook holds far more; fewer on average means there is no text to read.
_MIN_CHARACTERS_PER_PAGE = 20


def _check_readable(document: Document) -> None:
    if document.needs_pass:
        raise LockedBook
    enough = _MIN_CHARACTERS_PER_PAGE * max(document.page_count, 1)
    found = 0
    for page in document:
        found += len(page.get_text().strip())
        if found >= enough:
            return
    raise NoText


# A side that stays sharp across a phone or a reading column, and a size that keeps a book's pictures
# at a few megabytes together.
_PICTURE_SIDE = 900
_PICTURE_BYTES = 200_000


def picture_name(number: int) -> str:
    return f"picture-{number}.jpg"


def _write_pictures(document: Document, entries: list[Entry], directory: Path) -> list[Picture]:
    found: list[Picture] = []
    for entry in entries:
        for page, image in entry.pictures:
            try:
                data, width, height = image_file(document, image.xref, _PICTURE_SIDE, _PICTURE_BYTES)
            except (ValueError, RuntimeError, pymupdf.mupdf.FzErrorBase):
                # One picture that cannot be read costs that picture, not the book.
                continue
            number = len(found) + 1
            (directory / picture_name(number)).write_bytes(data)
            found.append(Picture(number=number, entry=entry.id, page=page, width=width, height=height))
    return found


def build_draft(
    path: Path | str,
    profile: Profile,
    progress: Progress = lambda step: None,
    pictures: Path | None = None,
) -> Draft:
    """With `pictures`, a directory, the book's pictures are written there and listed in the draft."""
    document = open_pdf(path)
    _check_readable(document)
    _check_book(document, profile)
    progress("sections")
    placed = find_pictures(document, profile) if pictures else None
    words = Words()
    entries = segment(document, profile, pictures=placed, words=words)
    progress("glossary")
    glossary = build_glossary(document, profile, words)
    gm_only, setting_only = _restricted(glossary, _rule_nodes(entries, [], set(), set()), profile)
    nodes = _rule_nodes(entries, glossary, gm_only, setting_only)

    progress("templates")
    found = vocabulary(document, entries, profile)
    keywords = _keywords(glossary, gm_only)
    found += keywords
    known = {slug(f.record["label"]): f.id for f in keywords}
    terms = Terms([f.record for f in found if f.list_name == "attributes"], known)
    templated = [
        *abilities(entries, profile),
        *presets(entries, profile, terms),
        *statblocks(document, entries, profile, terms),
    ]
    # Each template numbers its own records; two templates may still produce the same name.
    ids: dict[str, Ids] = {}
    for item in templated:
        item.record["id"] = ids.setdefault(item.list_name, Ids()).take(item.id)
    for item in templated:
        if "abilities" in item.record:
            item.record["abilities"] = [ability["id"] for ability in item.record["abilities"]]
    entities = [f for f in templated if f.list_name == "entities"]
    _drop_unknown_pools(entities, {f.id for f in found if f.list_name == "pools"})
    skills = {slug(f.record["label"]): f.id for f in found if f.list_name == "skills"}
    items = _items(entries, profile, known, skills)
    found += [
        *templated,
        *_entity_types(entities, profile),
        *items,
        *_described(entries, profile, known, items),
    ]

    progress("links")
    names = [f.record["label"] for f in found if f.list_name in ("conditions", "pools", "testCategories")]
    link(nodes, Mentions(glossary, names, nodes), profile)
    found += _rule_entries(entries, nodes, profile, words)
    _explain(found, nodes)
    _mark_setting(found, profile, setting_only)

    found += [Found("cardFields", dict(field)) for field in profile.card_fields]
    found += _derived(profile, found)
    goals = goal_tables(
        entries,
        profile,
        {f.id for f in found if f.list_name == "pools"},
        {f.id for f in found if f.list_name == "cardFields"},
    )
    found += goals.tables

    progress("check")
    system = {"id": profile.id, "name": profile.name, "schemaVersion": "0"}
    if profile.attribution:
        system["attribution"] = profile.attribution
    definition = {
        "system": system,
        **{name: [f.record for f in found if f.list_name == name] for name in LISTS},
    }
    if goals.goal:
        definition["goal"] = goals.goal
    for name in ("derived", "goalTables"):
        if not definition[name]:
            del definition[name]
    if errors := validate_definition(definition):
        raise ValueError(f"the draft is not a valid definition ({len(errors)} errors)")
    reports = [
        EntryReport(list_name=f.list_name, id=f.id, confidence=f.confidence, reason=f.reason, page=f.page)
        for f in found
    ]
    return Draft(
        definition=definition,
        entries=reports,
        missing_goal_values=goals.missing,
        pictures=_write_pictures(document, entries, pictures) if pictures else [],
        public_images=profile.public_images,
    )
