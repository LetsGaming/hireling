"""Walks the pages of an adventure and splits them into scenes."""

import re
from collections.abc import Sequence
from dataclasses import dataclass, field, replace

from ..contract import Adventure, AdventureFact, AdventureNpc, AdventureScene, AdventureTest
from ..found import display_name
from ..layout import Block, Box, content_lines, matches, page_flow
from ..pdf import Document, Line, PageContent, read_lines, read_page
from ..segment import Prose, Words, continues_heading
from ..tables import table_text
from .profile import NAMES, AdventureProfile, BookProfile, Tests

_NUMBER_WORDS = [
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "eleven",
    "twelve",
]
_NUMBERS = {word: value for value, word in enumerate(_NUMBER_WORDS, start=1)}
_NUMBER = rf"(?:\d{{1,2}}|{'|'.join(_NUMBERS)})"
# At most one word may stand between the number and the name, as in "three armed guards".
_COUNT_BEFORE = re.compile(rf"(?<![\w-])({_NUMBER})\s+(?:(?!of\b)[^\W\d_][\w'’-]*\s+)?$", re.IGNORECASE)
_COUNT_AFTER = re.compile(r"^\s*[x×]\s?(\d{1,2})\b")
_REMARK = re.compile(r"\s*\([^)]*\)")


class AdventureError(ValueError):
    """The file does not look like the book the profile describes."""


@dataclass
class _Part:
    title: str
    paragraphs: list[str] = field(default_factory=list)
    page: int = 1
    level: int = 1

    @property
    def text(self) -> str:
        return "\n".join(self.paragraphs)


@dataclass
class _Scene(_Part):
    parts: list[_Part] = field(default_factory=list)
    cards: list[str] = field(default_factory=list)
    """Names on the statblocks printed inside the scene."""


def _is_name(line: Line, profile: BookProfile) -> bool:
    return profile.npcs is not None and any(matches(line, style) for style in profile.npcs.name_styles)


def _is_title(line: Line, profile: BookProfile) -> bool:
    return any(matches(line, style) for style in profile.title_styles)


def _clean_name(text: str) -> str:
    return display_name(_REMARK.sub("", text).strip())


class Walker:
    def __init__(self, profile: BookProfile, words: Words) -> None:
        self.profile = profile
        self.words = words
        self.scenes: list[_Scene] = []
        self.prelude = _Scene("")
        self.part: _Part = self.prelude
        self.heading: tuple[Line, int] | None = None
        self.prose = self._new_prose()

    def _new_prose(self) -> Prose:
        return Prose(self.profile.layout.bullet_fonts, self.words)

    @property
    def scene(self) -> _Scene:
        return self.scenes[-1] if self.scenes else self.prelude

    def level(self, line: Line) -> int:
        return next((h.level for h in self.profile.headings if matches(line, h)), 0)

    def page(self, page: PageContent, blocks: Sequence[Block] = ()) -> None:
        card_styles = self.profile.npcs.card_styles if self.profile.npcs else []
        has_card = any(_is_name(line, self.profile) for line in page.lines)
        # A shape behind a scene heading is artwork, not a sidebar.
        openings = [line.bbox for line in page.lines if 0 < self.level(line) <= self.profile.scene_level]
        frames = tuple(
            frame
            for frame in page.frames
            if not any(
                frame[0] <= (x0 + x1) / 2 <= frame[2] and frame[1] <= (y0 + y1) / 2 <= frame[3]
                for x0, y0, x1, y1 in openings
            )
        )
        for item in page_flow(replace(page, frames=frames), self.profile.layout, blocks):
            if isinstance(item, Block):
                self.heading = None
                self.prose.previous = None
                self.part.paragraphs.append(table_text(item.payload))
                continue
            lines = item.items if isinstance(item, Box) else (item,)
            if page.number == 1:
                lines = tuple(line for line in lines if not _is_title(line, self.profile))
            kept = []
            for line in lines:
                if _is_name(line, self.profile):
                    self.scene.cards.append(line.text)
                elif not (has_card and any(matches(line, style) for style in card_styles)):
                    kept.append(line)
            if isinstance(item, Box):
                self._box(kept)
            elif kept:
                self._line(kept[0])

    def _line(self, line: Line) -> None:
        level = self.level(line)
        if not level:
            self.heading = None
            self.prose.add(self.part.paragraphs, line)
            return
        if self.heading and continues_heading(self.heading, line, level):
            self.part.title = self.words.join(self.part.title, line.text)
        else:
            if level <= self.profile.scene_level:
                self.part = _Scene(line.text, page=line.spans[0].page, level=level)
                self.scenes.append(self.part)
            else:
                self.part = _Part(line.text, page=line.spans[0].page, level=level)
                self.scene.parts.append(self.part)
            self.prose.previous = None
        self.heading = (line, level)

    def _box(self, lines: list[Line]) -> None:
        self.heading = None
        titles = [line for line in lines if any(matches(line, s) for s in self.profile.box_headings)]
        prose, paragraphs = self._new_prose(), []
        for line in lines:
            if line not in titles:
                prose.add(paragraphs, line)
        if not titles:
            self.part.paragraphs += paragraphs
            return
        title = titles[0].text
        for line in titles[1:]:
            title = self.words.join(title, line.text)
        self.scene.parts.append(_Part(title, paragraphs, titles[0].spans[0].page, self.part.level + 1))


class _Roster:
    """Finds the statblock names of the book in running text."""

    def __init__(self, names: list[str]) -> None:
        unique = {name.casefold(): name for name in names if name}
        # The longest first, so a name that contains another one wins.
        self.names = sorted(unique.values(), key=len, reverse=True)
        self.patterns = [
            re.compile(
                r"(?<!\w)" + r"\s+".join(re.escape(w) + r"(?:e?s)?" for w in name.split()) + r"(?!\w)",
                re.IGNORECASE,
            )
            for name in self.names
        ]

    def find(self, text: str, cards: list[str]) -> list[AdventureNpc]:
        found: dict[str, int | None] = {}
        first: dict[str, int] = {}
        for name, pattern in zip(self.names, self.patterns, strict=True):
            for match in pattern.finditer(text):
                before = _COUNT_BEFORE.search(text[: match.start()][-60:])
                after = _COUNT_AFTER.match(text[match.end() :])
                number = after[1] if after else before[1] if before else None
                count = None if number is None else _NUMBERS.get(number.casefold()) or int(number)
                found[name] = max(filter(None, (found.get(name), count)), default=None)
                first.setdefault(name, match.start())
            # A shorter name must not be found again inside this one.
            text = pattern.sub(lambda m: "_" * len(m[0]), text)
        for card in cards:
            name = next((n for n in self.names if n.casefold() == _clean_name(card).casefold()), None)
            if name:
                found.setdefault(name, None)
        return [
            AdventureNpc(audience="gm", name=name, count=found[name])
            for name in sorted(found, key=lambda n: first.get(n, len(text)))
        ]


class _Tests:
    def __init__(self, rules: Tests) -> None:
        self.rules = rules
        known = sorted([*rules.skills, *rules.others], key=len, reverse=True)
        names = "(?:" + "|".join(re.escape(name).replace(r"\ ", r"\s+") for name in known) + ")"
        self.patterns = [re.compile(p.replace(NAMES, names)) for p in rules.patterns]
        self.name = re.compile(rf"(?<!\w){names}(?!\w)") if known else None
        self.skills = {name.casefold(): name for name in rules.skills}

    def _test(self, name: str, difficulty: int | None) -> AdventureTest:
        name = " ".join(name.split())
        skill = self.skills.get(name.casefold())
        category = self.rules.skill_category if skill else self.rules.other_category.replace("{name}", name)
        return AdventureTest(audience="gm", category=category, skill=skill, difficulty=difficulty)

    def find(self, text: str) -> list[AdventureTest]:
        found: dict[tuple[str, str | None, int | None], AdventureTest] = {}
        for pattern in self.patterns:
            for match in pattern.finditer(text):
                groups = match.groupdict()
                number = groups.get("difficulty") or groups.get("difficulty_after")
                named = _REMARK.sub(" ", match["name"])
                for name in self.name.findall(named) if self.name else [named]:
                    test = self._test(name, int(number) if number else None)
                    found.setdefault((test.category, test.skill, test.difficulty), test)
        # A later mention without a number is the same test as one that has it.
        numbered = {(c, s) for c, s, d in found if d is not None}
        return [t for (c, s, d), t in found.items() if d is not None or (c, s) not in numbered]


def _title(document: Document, profile: AdventureProfile) -> str:
    lines = [line.text for line in read_lines(document, 1) if _is_title(line, profile)]
    return display_name(" ".join(lines))


def parse(document: Document, profile: AdventureProfile) -> Adventure:
    first, last = profile.pages
    if first > document.page_count:
        raise AdventureError("the file ends before the first scene page")
    words = Words()
    names: list[str] = []
    for number in range(1, document.page_count + 1):
        for line in read_lines(document, number):
            if _is_name(line, profile):
                names.append(_clean_name(line.text))
    pages = [read_page(document, n) for n in range(first, min(last, document.page_count) + 1)]
    for page in pages:
        for line in content_lines(page, profile.layout):
            words.learn(line.text)

    walker = Walker(profile, words)
    for page in pages:
        walker.page(page)
    if not walker.scenes:
        raise AdventureError("no scene heading was found")
    # Text above the first heading has no scene of its own.
    opening, start = walker.prelude, walker.scenes[0]
    start.paragraphs[:0] = opening.paragraphs
    start.parts[:0] = opening.parts
    start.cards[:0] = opening.cards

    roster, tests = _Roster(names), _Tests(profile.tests)
    scenes = []
    for scene in walker.scenes:
        everything = "\n".join(
            [scene.title, scene.text, *(f"{part.title}\n{part.text}" for part in scene.parts)]
        )
        entry = AdventureScene(
            audience="gm",
            title=display_name(scene.title),
            page=scene.page,
            text=scene.text,
            npcs=roster.find(everything, scene.cards),
            tests=tests.find(everything),
            facts=[
                AdventureFact(audience="gm", title=display_name(part.title), text=part.text)
                for part in scene.parts
                if part.text
            ],
        )
        # The title page of an act has a heading and nothing to run.
        if entry.text or entry.facts or entry.npcs or entry.tests:
            scenes.append(entry)
    return Adventure(audience="gm", title=_title(document, profile) or profile.name, scenes=scenes)
