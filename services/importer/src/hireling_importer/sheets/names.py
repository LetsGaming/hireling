"""Links a name printed on a sheet to a record of the system definition."""

import re
from collections.abc import Sequence
from dataclasses import dataclass
from difflib import SequenceMatcher

from ..contract import Suggestion

_LINK = 0.88
_SUGGEST = 0.75
_SAME = 0.8
_MAX_SUGGESTIONS = 3
_NOTE = re.compile(r"\([^)]*\)")
_QUANTITY = re.compile(r"(?<![a-z])[x×]\s*\d+\b|\b\d+\s*[x×](?![a-z])")
_COUNT = re.compile(r"^\s*\d+\s+(?=[^\W\d_])")
_MARK = re.compile(r"\d|^[ivx]+$")


@dataclass
class Match:
    id: str | None
    confidence: float
    suggestions: list[Suggestion]


def normalise(name: str) -> str:
    """Case, punctuation, quantities and notes in brackets do not tell names apart."""
    plain = _NOTE.sub(" ", name.casefold().replace("’", "").replace("'", ""))
    return " ".join(re.findall(r"[^\W_]+", _COUNT.sub("", _QUANTITY.sub(" ", plain))))


def _ratio(first: str, second: str) -> float:
    return SequenceMatcher(None, first, second, autojunk=False).ratio()


def _score(first: str, second: str) -> float:
    a, b = normalise(first), normalise(second)
    if a == b:
        return 1.0
    score = max(_ratio(a, b), _ratio(" ".join(sorted(a.split())), " ".join(sorted(b.split()))))
    marks = [{word for word in text.split() if _MARK.search(word)} for text in (a, b)]
    # Another mark or calibre is another thing, however alike the rest reads.
    return score if marks[0] == marks[1] else min(score, _LINK - 0.01)


def _close(first: str, second: str) -> bool:
    """Alike enough to offer as a link: nearly the same, or one name of two words or more within the other."""
    a, b = (set(normalise(name).split()) for name in (first, second))
    return _score(first, second) >= _SUGGEST or (min(len(a), len(b)) > 1 and (a <= b or b <= a))


def same_name(first: str, second: str) -> bool:
    return _score(first, second) >= _SAME


def _without(name: str, prefixes: Sequence[str]) -> str:
    for prefix in prefixes:
        if name.casefold().startswith(prefix.casefold()) and (rest := name[len(prefix) :].strip()):
            return rest
    return name


def match(name: str, known: Sequence[tuple[str, str]], prefixes: Sequence[str] = ()) -> Match:
    """`known` holds id and label. A doubtful or ambiguous name is not linked.

    `prefixes` are words a sheet prints before a name that are not part of it.
    """
    name = _without(name, prefixes)
    scored = sorted(((_score(name, label), key, label) for key, label in known), key=lambda s: -s[0])
    best = scored[0][0] if scored else 0.0
    linked = best >= _LINK and (len(scored) == 1 or best == 1.0 or scored[1][0] < best)
    suggestions = [
        Suggestion(id=key, label=label, confidence=round(score, 2))
        for score, key, label in scored[:_MAX_SUGGESTIONS]
        if _close(name, label)
    ]
    return Match(scored[0][1] if linked else None, round(best, 2), [] if linked else suggestions)
