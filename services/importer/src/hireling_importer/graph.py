"""Edges between rule entries, and their summaries."""

import re
from collections.abc import Iterable
from dataclasses import dataclass, field

from .glossary import Term
from .profile import Profile
from .segment import Entry, normalise

_TAG = re.compile(r"\s*\[[^\]]*\]$")


@dataclass
class Node:
    """A rule entry while its edges are worked out."""

    id: str
    title: str
    audience: str
    text: str
    pages: tuple[int, int] | None = None
    bookmarked: bool = False
    edges: dict[str, str] = field(default_factory=dict)
    """Target id to edge type."""
    setting: bool = False


class Mentions:
    """Finds terms in prose and knows where a mention leads."""

    def __init__(self, terms: Iterable[Term], names: Iterable[str] = (), nodes: Iterable[Node] = ()) -> None:
        self.terms = {term.term.casefold(): term for term in terms}
        for name in names:
            self.terms.setdefault(name.casefold(), Term(name))
        self.titles: dict[str, list[Node]] = {}
        for node in nodes:
            # A heading may carry the family it belongs to in square brackets; text mentions the name alone.
            for title in {node.title, _TAG.sub("", node.title)}:
                if normalise(title):
                    self.titles.setdefault(normalise(title), []).append(node)
        # Longest first, so that a term inside a longer one does not win.
        alternatives = "|".join(
            re.escape(term) for term in sorted(self.terms, key=len, reverse=True) if len(term) > 1
        )
        self.pattern = (
            re.compile(rf"(?<!\w)({alternatives})s?(?!\w)", re.IGNORECASE) if alternatives else None
        )

    def find(self, text: str) -> Iterable[re.Match]:
        return self.pattern.finditer(text) if self.pattern else ()

    def target(self, name: str, source: Node) -> Node | None:
        term = self.terms[name]
        if term.see and term.see.casefold() in self.terms:
            term = self.terms[term.see.casefold()]
        key = normalise(term.term)
        found = self.titles.get(key) or self.titles.get(f"{key}s") or []
        # A player cannot open an entry of the Gamemaster, so a player entry never points at one.
        found = [n for n in found if source.audience == "gm" or n.audience == "player"]
        if not found:
            return None
        pages = set(term.pages)
        return max(
            found,
            # A campaign may close the setting chapter, so a link from outside it leads elsewhere if it can.
            key=lambda n: (
                source.setting or not n.setting,
                n.pages is not None and n.pages[0] in pages,
                n.bookmarked,
                bool(n.text),
            ),
        )


def link(nodes: list[Node], mentions: Mentions, profile: Profile) -> None:
    for node in nodes:
        for paragraph in node.text.split("\n"):
            for mention in mentions.find(paragraph):
                if profile.terms.capitalized and not mention[1][0].isupper():
                    continue
                target = mentions.target(mention[1].casefold(), node)
                if target is None or target.id == node.id:
                    continue
                before = paragraph[: mention.start()]
                kind = next(
                    (p.type for p in profile.edge_patterns if re.search(p.before, before)), "reference"
                )
                if node.edges.get(target.id, "reference") == "reference":
                    node.edges[target.id] = kind


def _quick_reference(entries: Iterable[Entry], profile: Profile, setting: bool) -> list[str]:
    """The rows of the book's quick reference, each a name followed by a short explanation."""
    if profile.quick_reference is None:
        return []
    return [
        row[column]
        for entry in entries
        if entry.audience == "player" and entry.setting == setting
        for table in entry.tables
        for column in table.columns
        if column.casefold() == profile.quick_reference.casefold()
        for row in table.rows
        if column in row
    ]


def _first_paragraph(entry: Entry, labels: tuple[str, ...]) -> str:
    """The first paragraph of prose; an entry that is all labelled fields gives its longest one."""
    prose = [
        p
        for p in entry.paragraphs
        if not (p in entry.quotes | entry.headings | entry.rows or (labels and p.startswith(labels)))
    ]
    if prose:
        return prose[0]
    if entry.paragraphs:
        return max(entry.paragraphs, key=len)
    if entry.sidebars:
        return entry.sidebars[0].partition("\n")[0]
    for table in entry.tables:
        if table.rows:
            return ", ".join(value for value in table.rows[0].values() if value)
    return ""


def summaries(entries: list[Entry], profile: Profile) -> dict[str, str]:
    labels = tuple(label for f in profile.formats for label in f.labels)
    # A row of the setting chapter never adds to an entry outside it, which stays readable without it.
    outside = _quick_reference(entries, profile, setting=False)
    inside = _quick_reference(entries, profile, setting=True)
    result: dict[str, str] = {}
    sections: dict[str, list[str]] = {}
    for entry in entries:
        if entry.parent:
            sections.setdefault(entry.parent, []).append(entry.title)
    for entry in entries:
        # A heading with nothing of its own says what is below it, not what one of those says.
        text = _first_paragraph(entry, labels) or ", ".join(sections.get(entry.id, []))
        title = entry.title.casefold() + " "
        rows = [*inside, *outside] if entry.setting else outside
        short = next((row[len(title) :] for row in rows if row.casefold().startswith(title)), None)
        if short and entry.audience == "player":
            text = f"{text}\n{short}".strip()
        result[entry.id] = text or entry.title
    return result
