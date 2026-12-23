"""Invented text by the yard: sentences, titles and names drawn from the game's own word lists."""

import random

PLACES = (
    "Tollgate",
    "Saltmarsh Quay",
    "the Long Causeway",
    "Reedholm",
    "the Cinder Stair",
    "Fenwick Landing",
    "the Black Piles",
    "Gullmoot",
    "the Low Chandlery",
    "Saltern Row",
    "the Seven Beacons",
    "the Drowned Bell",
    "Eelwater",
    "the Heron Gate",
    "Mudlark Reach",
    "the Old Sluice",
    "Tarry Wharf",
    "the Withy Beds",
    "Lantern Cross",
    "the Grey Staithe",
    "Oyster Hythe",
    "the Sunken Mile",
    "Curlew Bank",
    "the Wick Market",
)
ROLES = (
    "warden",
    "ferrier",
    "cutter",
    "ringer",
    "factor",
    "chandler",
    "pilot",
    "lamplighter",
    "tallyman",
    "eel catcher",
    "pile driver",
    "wherry hand",
    "salt boiler",
    "wick trimmer",
    "toll clerk",
    "fog watcher",
    "rope walker",
    "net mender",
    "peat carrier",
    "bell founder",
    "quay master",
    "stilt walker",
)
THINGS = (
    "lamp",
    "causeway",
    "punt",
    "rope",
    "bell",
    "tide",
    "channel",
    "sluice",
    "wick",
    "ledger",
    "toll",
    "pile",
    "lantern",
    "ferry",
    "reed bed",
    "salt pan",
    "beacon",
    "landing",
    "net",
    "oar",
    "fog horn",
    "tally stick",
    "oil flask",
    "mooring",
    "plank walk",
    "eel trap",
    "sounding line",
    "storm shutter",
)
ADJECTIVES = (
    "old",
    "drowned",
    "low",
    "grey",
    "salt",
    "quiet",
    "broken",
    "tarred",
    "long",
    "hollow",
    "cold",
    "black",
    "sunken",
    "patient",
    "last",
    "narrow",
    "weathered",
    "pale",
    "slow",
    "crooked",
    "tallow",
    "iron",
    "wet",
    "leaning",
    "brackish",
    "faint",
    "outer",
    "upper",
    "blind",
    "mended",
    "spare",
    "borrowed",
    "second",
)
NOUNS = (
    "Lamp",
    "Tide",
    "Bell",
    "Reed",
    "Wick",
    "Channel",
    "Causeway",
    "Ferry",
    "Marsh",
    "Beacon",
    "Pile",
    "Quay",
    "Fog",
    "Ember",
    "Watch",
    "Toll",
    "Sluice",
    "Rope",
    "Net",
    "Oar",
    "Heron",
    "Eel",
    "Gull",
    "Curlew",
    "Lantern",
    "Ledger",
    "Mooring",
    "Staithe",
    "Hythe",
    "Saltern",
    "Withy",
    "Mudflat",
    "Spring Tide",
    "Neap",
    "Ebb",
    "Flood",
    "Landing",
    "Crossing",
    "Vigil",
    "Tally",
    "Charter",
    "Oath",
    "Debt",
    "Fare",
)
GERUNDS = (
    "Keeping",
    "Crossing",
    "Reading",
    "Mending",
    "Counting",
    "Warning",
    "Lighting",
    "Poling",
    "Hauling",
    "Trimming",
    "Sounding",
    "Watching",
    "Paying",
    "Carrying",
    "Finding",
    "Leaving",
    "Holding",
    "Calling",
)
TIMES = (
    "at dusk",
    "before the tide turns",
    "on a moonless night",
    "in fog",
    "at slack water",
    "after a flood",
    "in the cold months",
    "when the bell rings",
    "at first light",
    "on the ebb",
    "during a spring tide",
    "while the lamps are being trimmed",
    "between landings",
    "in the last hour of a watch",
)
ACTS = (
    "cross open water",
    "relight a lamp",
    "carry a message",
    "follow a trail through reeds",
    "pole against the tide",
    "stand a watch alone",
    "bargain at a toll",
    "climb wet piles",
    "search a flooded cellar",
    "wake a sleeper",
    "leave the causeway",
    "mend a rope under strain",
    "read old tally marks",
    "calm a frightened crowd",
    "find dry ground",
    "carry someone who is down",
    "listen at a sluice gate",
    "hide from a patrol",
)
BENEFITS = (
    "roll the test again",
    "ignore 1 Daze",
    "move an ally 2 metres",
    "add 1 die to Tide",
    "act first in the round",
    "keep a lamp alight for the scene",
    "remove the Shaken condition",
    "treat the Mark as 1 lower",
    "stay on your feet",
    "learn one true thing about the place",
    "pass unseen once",
)
CUSTOMS = (
    "nobody whistles on a causeway",
    "a fare is paid before the crossing and never after",
    "the first lamp of the evening is lit by the youngest hand",
    "a debt is forgiven if the debtor drowns",
    "a stranger is given oil but not a bed",
    "the dead are carried feet first toward the sea",
    "no one counts the lamps aloud",
    "a bell rope is never cut, only untied",
    "salt is thrown over wet rope",
    "the last fish of a catch goes back",
    "a ledger is closed with a knot, not a clasp",
)
DANGERS = (
    "the planks are slick",
    "the channel has moved",
    "something follows below the walkway",
    "the oil runs short",
    "fog comes in from the sea",
    "the tide is early",
    "a lamp ahead has gone dark",
    "the reeds have closed the path",
    "the piles are rotten",
    "a bell rings where there is no bell",
    "the wind takes the flame",
)

LORE = (
    "The {role}s of {place} say that {custom}.",
    "In {place}, {custom}, and visitors learn it quickly.",
    "Every {thing} between {place} and {place2} is counted once a year and found one short.",
    "A {adjective} {thing} is thought to bring a safe crossing, and most companies carry one.",
    "People in {place} remember the year the {thing} failed, though nobody agrees on which year it was.",
    "The {adjective} {thing} at {place} is older than the guild that keeps it.",
    "No {role} will work {time} unless a second lamp is lit.",
    "{place} trades in {thing}s and news, and the news is the dearer of the two.",
    "It takes a {role} three winters to learn the {thing}s of {place} and a lifetime to trust them.",
    "When {danger}, the {role}s of {place} tie themselves to the rail and wait.",
    "Travellers are warned that {danger} near {place}, most often {time}.",
    "The {role}s keep a {adjective} {thing} for luck and a {adjective2} one for use.",
    "Between {place} and {place2} the walkway is a single plank wide, and {custom}.",
    "Old charters give the {thing} of {place} to whoever keeps it lit, and to no one else.",
)
RULES = (
    "When you {act} {time}, make a Mark {mark} {skill} Test.",
    "If you fail, you take {small} Daze and the Keeper adds 1 to Gloom.",
    "A {role} may spend 1 Spark to {benefit}.",
    "Whenever you {act}, you may draw 1 from Tide to {benefit}.",
    "If {danger}, the Mark rises by 1 and anyone who fails becomes {condition}.",
    "When you {act}, gain +1 die on {skill} for each ally who helps, to a limit of {small}.",
    "On {lights} or more lights you also {benefit}.",
    "A character who is {condition} cannot {act} until the condition ends.",
    "The Keeper may spend {small} Gloom so that {danger}.",
    "Each attempt after the first takes an hour, and {danger}.",
    "If you {act} without a light, make a Dread Test first.",
    "A company that chooses to {act} together rolls once, using the lowest {skill} among them.",
    "When you {act}, lose 1 Vigour unless you pass a Grit Test.",
)
ADVICE = (
    "Let the company decide whether to {act} before you say what it costs.",
    "Describe how {danger} before you ask for a roll.",
    "If the table is quiet, have a {role} arrive from {place} with bad news.",
    "Never make the company roll to {act} twice in the same scene.",
    "A night in which nobody has to {act} is a night to spend Gloom.",
    "Give the {role} a name, a debt and a reason to be {time} on the wrong side of {place}.",
    "When in doubt, {danger}.",
)


class Writer:
    """One seeded stream of text. The same seed writes the same book."""

    def __init__(self, seed: int, skills: list[str], conditions: list[str]) -> None:
        self.rng = random.Random(seed)
        self.skills, self.conditions = skills, conditions
        self.taken: set[str] = set()

    def reserve(self, names) -> None:
        self.taken.update(name.casefold() for name in names)

    def _slots(self) -> dict[str, str]:
        pick = self.rng.choice
        place = pick(PLACES)
        return {
            "place": place,
            "place2": pick([other for other in PLACES if other != place]),
            "role": pick(ROLES),
            "thing": pick(THINGS),
            "adjective": pick(ADJECTIVES),
            "adjective2": pick(ADJECTIVES),
            "time": pick(TIMES),
            "act": pick(ACTS),
            "benefit": pick(BENEFITS),
            "custom": pick(CUSTOMS),
            "danger": pick(DANGERS),
            "skill": pick(self.skills),
            "condition": pick(self.conditions),
            "mark": str(self.rng.randint(1, 5)),
            "small": str(self.rng.randint(1, 3)),
            "lights": str(self.rng.randint(3, 6)),
        }

    def sentence(self, kind: tuple[str, ...]) -> str:
        text = self.rng.choice(kind).format(**self._slots())
        return text[0].upper() + text[1:]

    def sentence_of(self, voice: str) -> str:
        """Rules chapters mix rules into the lore; the Keeper's chapters mix in advice."""
        mix = {
            "lore": (LORE,),
            "rules": (RULES, RULES, LORE),
            "advice": (ADVICE, LORE, RULES),
            "story": (ADVICE, LORE),
        }[voice]
        return self.sentence(self.rng.choice(mix))

    def paragraph(self, words: int, voice: str = "lore") -> str:
        """About so many words."""
        sentences: list[str] = []
        while sum(len(sentence.split()) for sentence in sentences) < words:
            sentences.append(self.sentence_of(voice))
        return " ".join(sentences)

    def unique(self, make) -> str:
        for _ in range(200):
            name = make()
            if name.casefold() not in self.taken:
                self.taken.add(name.casefold())
                return name
        raise RuntimeError("the word lists are used up")

    def title(self) -> str:
        pick = self.rng.choice
        patterns = (
            lambda: f"The {pick(ADJECTIVES).title()} {pick(NOUNS)}",
            lambda: f"{pick(GERUNDS)} the {pick(NOUNS)}",
            lambda: f"{pick(NOUNS)} and {pick(NOUNS)}",
            lambda: f"The {pick(NOUNS)} at {pick(PLACES).removeprefix('the ')}",
            lambda: f"{pick(ADJECTIVES).title()} {pick(NOUNS)} {pick(NOUNS)}s",
            lambda: f"{pick(GERUNDS)} {pick(ADJECTIVES).title()} {pick(NOUNS)}s",
            lambda: f"{pick(ROLES).title()}s of {pick(PLACES).removeprefix('the ')}",
        )
        return self.unique(lambda: pick(patterns)())

    def name(self, heads: tuple[str, ...], tails: tuple[str, ...]) -> str:
        return self.unique(lambda: f"{self.rng.choice(heads)} {self.rng.choice(tails)}")
