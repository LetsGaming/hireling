"""Glossary from the index (term to pages) and the keyword list (term to explanation)."""

import re
from collections.abc import Iterator
from dataclasses import dataclass, field

from .layout import Box, Item, Quote, matches, page_flow
from .pdf import Document, Line, read_page
from .profile import PageRange, Profile
from .segment import Words

# A page list may wrap after a comma or a dash, so it has to end in a digit.
_ENTRY = re.compile(
    r"^(?P<term>.*?[^\s.…,0-9–-])[\s.…]+(?P<pages>\d(?:[\d\s,.–-]*\d)?)(?:[,;.]?\s*See (?P<see>.+?)|\.)?$"
)
_SEE = re.compile(r"^(?P<term>.*?[^\s.…])[\s.…]+See (?P<see>.+?)$")
_MORE_PAGES = re.compile(r"^\d[\d\s,.–-]*$")
_PAGES = re.compile(r"(\d+)(?:\s*[–-]\s*(\d+))?")
_LONGEST_RANGE = 40


@dataclass
class Term:
    term: str
    pages: list[int] = field(default_factory=list)
    """1-based PDF pages."""
    definition: str = ""
    keyword: bool = False
    see: str | None = None


def _page_numbers(text: str, offset: int) -> list[int]:
    pages = []
    for first, last in _PAGES.findall(text):
        start, end = int(first), int(last or first)
        if not start <= end <= start + _LONGEST_RANGE:
            end = start
        pages += [page + offset for page in range(start, end + 1)]
    return pages


def _within(item: Item) -> tuple[Line, ...]:
    if isinstance(item, Box):
        return item.items
    return (*item.lines, *item.authors) if isinstance(item, Quote) else (item,)


def _lines(document: Document, profile: Profile, pages: PageRange) -> Iterator[Line]:
    for number in range(pages[0], min(pages[1], document.page_count) + 1):
        for item in page_flow(read_page(document, number), profile.layout):
            for line in _within(item):
                if not any(matches(line, heading) for heading in profile.headings):
                    yield line


def parse_index(document: Document, profile: Profile, words: Words | None = None) -> list[Term]:
    config = profile.glossary.index
    if config is None:
        return []
    words = words or Words()
    terms: list[Term] = []
    pending = ""
    for line in _lines(document, profile, config.pages):
        if config.note_font and config.note_font in line.spans[0].font:
            # A term may be explained without any page.
            if pending:
                terms.append(Term(pending.strip(" .…")))
                pending = ""
            if terms:
                terms[-1].definition = words.join(terms[-1].definition, line.text).strip()
            continue
        # Single characters are the letter headings; a lone digit ends a wrapped page list.
        if len(line.text) <= 1 and not line.text.isdigit():
            continue
        # A page list may go on after what looked like its end.
        if not pending and terms and _MORE_PAGES.match(line.text):
            terms[-1].pages += _page_numbers(line.text, profile.page_offset)
            continue
        pending = f"{pending} {line.text}".strip()
        if found := _ENTRY.match(pending):
            pages = _page_numbers(found["pages"], profile.page_offset)
            terms.append(Term(found["term"], pages, see=found["see"]))
            pending = ""
        elif found := _SEE.match(pending):
            terms.append(Term(found["term"], see=found["see"]))
            pending = ""
    return terms


def parse_keyword_list(document: Document, profile: Profile, words: Words | None = None) -> list[Term]:
    config = profile.glossary.keyword_list
    if config is None:
        return []
    words = words or Words()
    terms: list[Term] = []
    open_term: Term | None = None
    head = ""
    for line in _lines(document, profile, config.pages):
        count = 0
        for span in line.spans:
            if span.font != config.term.font or config.term.color not in (None, span.color):
                break
            count += 1
        leading = "".join(span.text for span in line.spans[:count]).strip()
        rest = "".join(span.text for span in line.spans[count:]).strip()
        # A long name in justified text arrives as several fragments before its colon.
        if leading and (leading.isupper() or head):
            head = f"{head} {leading}"
        elif head and rest.startswith(":"):
            head, rest = f"{head}:", rest[1:].strip()
        else:
            head = ""
        if head:
            if ":" not in head and rest.startswith(":"):
                head, rest = f"{head}:", rest[1:].strip()
            if ":" in head:
                name, _, after = head.partition(":")
                open_term = Term(
                    name.strip(), keyword=True, definition=words.join(after.strip(), rest).strip()
                )
                terms.append(open_term)
                head = ""
                continue
            if not rest:
                continue
            head = ""
        if open_term:
            open_term.definition = words.join(open_term.definition, line.text).strip()
    return terms


def build_glossary(document: Document, profile: Profile, words: Words | None = None) -> list[Term]:
    """One term per name, ignoring case; the keyword list adds its explanation to the index pages."""
    merged: dict[str, Term] = {}
    for term in [*parse_index(document, profile, words), *parse_keyword_list(document, profile, words)]:
        known = merged.setdefault(term.term.casefold(), term)
        if known is term:
            continue
        known.pages = sorted({*known.pages, *term.pages})
        known.keyword |= term.keyword
        known.definition = known.definition or term.definition
        known.see = known.see or term.see
    return list(merged.values())
