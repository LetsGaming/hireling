"""Generated blocks that fill a chapter to its length: sections, entries, table rows and pictures."""

from collections.abc import Iterator

from .words import ADJECTIVES, NOUNS, ROLES, Writer

TALENT_HEADS = tuple(word.title() for word in ADJECTIVES)
TALENT_TAILS = (
    "Fingers",
    "Eye",
    "Footing",
    "Breath",
    "Oath",
    "Watch",
    "Grip",
    "Ear",
    "Stride",
    "Patience",
    "Knot",
    "Call",
    "Reckoning",
    "Resolve",
    "Habit",
    "Luck",
    "Temper",
    "Memory",
    "Balance",
)
RITE_HEADS = (
    "Flame of the",
    "Wick of the",
    "Bell of the",
    "Salt of the",
    "Light on the",
    "Tide of the",
    "Ward against the",
    "Ember of the",
    "Vigil of the",
    "Hush of the",
)
RITE_TAILS = tuple(f"{adjective.title()} {noun}" for adjective in ADJECTIVES[:12] for noun in NOUNS[:10])
GEAR_HEADS = (
    "Tarred",
    "Oak",
    "Horn",
    "Tin",
    "Brass",
    "Waxed",
    "Reed",
    "Iron",
    "Hemp",
    "Leather",
    "Tallow",
    "Ash",
    "Willow",
    "Copper",
    "Canvas",
    "Bone",
    "Salted",
    "Pitch",
)
GEAR_TAILS = (
    "Bucket",
    "Ladder",
    "Hook",
    "Mallet",
    "Sack",
    "Whistle",
    "Chest",
    "Sledge",
    "Float",
    "Awl",
    "Needle",
    "Stove",
    "Kettle",
    "Shutter",
    "Grapnel",
    "Marker",
    "Cloak",
    "Boots",
    "Gloves",
    "Basket",
    "Trap",
    "Line",
    "Wedge",
    "Lamp Stand",
    "Oil Can",
    "Skiff",
    "Raft",
    "Paddle",
    "Sail",
    "Anchor",
)
FOE_HEADS = (
    "Drowned",
    "Hollow",
    "Pale",
    "Sunken",
    "Grey",
    "Blind",
    "Starved",
    "Patient",
    "Salt",
    "Mud",
    "Fog",
    "Tide",
    "Reed",
    "Black",
    "Cold",
    "Silent",
    "Lantern",
    "Bell",
)
FOE_TAILS = (
    "Pilot",
    "Heron",
    "Eel",
    "Watchman",
    "Hound",
    "Ferrier",
    "Crab",
    "Gull",
    "Cutter",
    "Toad",
    "Otter",
    "Shade",
    "Leech",
    "Pike",
    "Ringer",
    "Smuggler",
    "Poacher",
    "Walker",
    "Moth",
    "Rat",
)
WEAPON_HEADS = ("Short", "Long", "Heavy", "Light", "Hooked", "Barbed", "Weighted", "Tarred", "Iron", "Bone")
RANGED_TAILS = ("Sling", "Crossbow", "Bow", "Blowpipe", "Dart", "Stone Bow", "Fowler", "Harpoon Gun")
CLOSE_TAILS = ("Hook", "Staff", "Maul", "Sickle", "Gaff", "Hatchet", "Spade", "Paddle", "Flail", "Pike")
ARMOUR_TAILS = ("Jerkin", "Coat", "Vest", "Hood", "Apron", "Shield", "Greaves", "Cap")
FOE_ABILITIES = (
    "a creature it hits takes 1 Daze.",
    "it will not enter lamplight unless hurt.",
    "it cannot be seen until it moves.",
    "it ignores Daze from cold and fear.",
    "a creature it hits is Snared.",
    "it acts first in the first round.",
    "it flees at half Vigour.",
    "those who see it make a Dread Test.",
)
TRAITS = ("Quiet", "Loud", "Reach", "Rewind", "Parry", "Slow", "Snare", "Spread", "Fire", "Heavy")
SCARCITIES = ("Common", "Common", "Common", "Uncommon", "Uncommon", "Rare", "Singular")
KINDLINGS = ("Action", "Full round", "One minute", "One hour")
SPANS = ("Instant", "One round", "One scene", "One hour", "Until dawn")
REACHES = ("Touch", "5 metres", "10 metres", "Sight", "The light of the lamp")


class Bulk:
    def __init__(self, writer: Writer, game: dict, first_picture: int = 1000) -> None:
        self.w, self.rng = writer, writer.rng
        self.attributes = [a["label"] for a in game["attributes"]]
        self.shorts = [a["short"] for a in game["attributes"]]
        self.skills = [s["label"] for s in game["skills"]]
        self.keywords = [k for k in game["keywords"] if k != "GUILD"]
        self.pictures = first_picture

    def picture(self, height: int | None = None) -> dict:
        self.pictures += 1
        return {
            "picture": {"seed": self.pictures, "height": height or self.rng.choice((120, 150, 180, 210, 240))}
        }

    def section(self, words: int, voice: str, level: int = 3, plain: bool = False) -> Iterator[dict]:
        """A heading with its paragraphs, and unless it is plain now and then a list, a box or a picture."""
        yield {f"h{level}": self.w.title()}
        left = words
        while left > 0:
            size = min(left, self.rng.randint(35, 80))
            yield {"p": self.w.paragraph(size, voice)}
            left -= size
        if plain:
            return
        roll = self.rng.random()
        if roll < 0.06:
            yield {"bullets": [self.w.sentence_of(voice) for _ in range(self.rng.randint(2, 4))]}
        elif roll < 0.11:
            yield {"box": {"title": self.w.title(), "text": [self.w.paragraph(45, voice)]}}
        elif roll < 0.76:
            yield self.picture()

    def talent(self) -> dict:
        need = self.rng.choice(
            (
                None,
                f"{self.rng.choice(self.attributes)} {self.rng.randint(2, 5)}",
                f"{self.rng.choice(self.skills)} {self.rng.randint(1, 3)}",
                f"Keyword {self.rng.choice(self.keywords)}",
            )
        )
        talent = {
            "name": self.w.name(TALENT_HEADS, TALENT_TAILS),
            "cost": 5 * self.rng.randint(2, 12),
            "effect": self.w.paragraph(18, "rules"),
        }
        return {"talent": talent | ({"needs": need} if need else {})}

    def rite(self) -> dict:
        return {
            "rite": {
                "name": self.w.name(RITE_HEADS, RITE_TAILS),
                "cost": 5 * self.rng.randint(2, 12),
                "mark": self.rng.randint(1, 6),
                "kindling": self.rng.choice(KINDLINGS),
                "lasts": self.rng.choice(SPANS),
                "reach": self.rng.choice(REACHES),
                "keywords": ["LAMP", self.rng.choice(self.keywords)],
                "effect": self.w.paragraph(22, "rules"),
            }
        }

    def gear(self) -> dict:
        role = self.rng.choice(ROLES)
        return {
            "gear": {
                "name": self.w.name(GEAR_HEADS, GEAR_TAILS),
                "text": f"The kind a {role} keeps within reach.",
                "effect": self.w.sentence_of("rules"),
                "price": self.rng.randint(1, 20),
                "scarcity": self.rng.choice(SCARCITIES),
                "keywords": [self.rng.choice(self.keywords)],
            }
        }

    def foe(self) -> dict:
        tier = self.rng.randint(1, 4)
        number = lambda: self.rng.randint(1, 3) + tier  # noqa: E731
        return {
            "threat": {
                "name": self.w.name(FOE_HEADS, FOE_TAILS),
                "text": [self.w.paragraph(40, "lore")],
                "tier": tier,
                "keywords": self.rng.sample(self.keywords, 2),
                "attributes": {short: number() for short in self.shorts},
                "guard": number(),
                "poise": number() + 4,
                "vigour": 4 * tier + self.rng.randint(2, 8),
                "daze": number() + 1,
                "attacks": [f"{self.rng.choice(CLOSE_TAILS)}: {number() + 1}+{self.rng.randint(1, 3)}d"],
                "abilities": [f"{self.w.name(TALENT_HEADS, TALENT_TAILS)}: {self.rng.choice(FOE_ABILITIES)}"],
            }
        }

    def weapons(self, kind: str, rows: int) -> list[list[str]]:
        harm = lambda: f"{self.rng.randint(2, 9)}+{self.rng.randint(1, 3)}d"  # noqa: E731
        price = lambda: [str(self.rng.randint(1, 20)), self.rng.choice(SCARCITIES)]  # noqa: E731
        trait = lambda: self.rng.choice(TRAITS)  # noqa: E731
        made = []
        for _ in range(rows):
            if kind == "ranged":
                short = self.rng.randint(4, 14)
                made.append(
                    [
                        self.w.name(WEAPON_HEADS, RANGED_TAILS),
                        harm(),
                        str(-self.rng.randint(0, 2)),
                        str(self.rng.randint(1, 3)),
                        str(short),
                        str(2 * short),
                        str(3 * short),
                        str(self.rng.randint(1, 2)),
                        str(self.rng.randint(1, 3)),
                        *price(),
                        trait(),
                    ]
                )
            elif kind == "close":
                made.append(
                    [
                        self.w.name(WEAPON_HEADS, CLOSE_TAILS),
                        harm(),
                        str(-self.rng.randint(0, 2)),
                        str(self.rng.randint(1, 3)),
                        trait(),
                    ]
                )
            else:
                made.append([self.w.name(GEAR_HEADS, ARMOUR_TAILS), str(self.rng.randint(1, 5)), trait()])
        return made
