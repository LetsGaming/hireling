# Emberdeep: notes for writers

Emberdeep is a game invented for this repository. Its books are test data. Nothing in it may come from a
published game: no names, no terms, no rules text, no setting. Write everything in your own words.

## The setting

A low country flooded generations ago. What is left is saltmarsh, tidal channels and causeways on piles.
People live in towns on stilts and travel between them along causeways lit by lamps. The lamps keep the
dark things of the marsh away. Six guilds do the work: Lamp Wardens, Ferry Guild, Reed Cutters, Bell Ringers,
Salt Factors and Tallow Chandlers. The mood is quiet, damp and wary: working people, small dangers that
become large ones, no kings, no gods on stage, no gunpowder armies, no elves or dwarves.

One player is the Keeper, who runs the game. The others play lampfolk, and their group is the company.

## The rules in brief

- **Tests.** Roll as many six-sided dice as attribute plus skill. Each die showing 4 or more is a *light*.
  A test names a *Mark* from 1 to 6: you need that many lights. Write tests as "Mark 3 Listen Test" or
  "a Skill Test to Row". Beside the Skill Test there are the Nerve Test, the Grit Test and the Dread Test.
- **Attributes** run from 1 to 8, **skills** from 0 to 5. Use only the names in game.yaml.
- **Tier** from 1 to 4 says how seasoned a company or a foe is.
- **Pools.** Vigour (bodily strength; lost when hurt; back after a night's rest). Daze (fog of blows, cold
  and fear; taken; gone after a Breather). Spark (luck and will; held and spent; back each session).
  Ember (what a lamp gives to those with a rite; held and spent). Tide (the company's shared pool, at most 6).
  Gloom (the Keeper's pool). Dread (gained, never lost on its own; at 20 the marsh has you).
- **Rest.** A Steady Breath removes 1 Daze. A Breather is an hour by a fire and removes all Daze. A night of
  rest restores Vigour.
- **Harm.** A weapon reads like "5+2d": 5 harm, plus 1 for each light on 2 extra dice. Subtract the target's
  Ward (armour). The rest is lost Vigour. Pierce lowers the Ward. At 0 Vigour a character is down.
- **Guard** is how hard you are to hit (the Mark of an attack against you). **Poise** is how much Daze you
  bear before you are Spent. **Pace** is metres moved in a round.
- **Conditions:** Spent, Drenched, Snared, Shaken, Blinded, Burning, Lost, Hushed.
- **Talents** cost 10 to 60 XP. **Rites** are asked of a lamp, cost Ember, and have a Mark.
- **Prices** are plain numbers from 1 to 20. **Scarcity** is Common, Uncommon, Rare or Singular.
- Distances are in metres. Time is in rounds, scenes, hours and nights.

## Writing rules

- Plain, concrete English. Short sentences. British spelling (armour, metres).
- No em dashes. No brand names, no real places, no real people.
- Use only keywords, skills, attributes, pools, conditions, guilds and core items from game.yaml, spelled
  exactly so. Keywords are written in capitals.
- Rule effects use these phrasings where they fit, because the importer links them: "When you ...",
  "Whenever you ...", "gain +1 die on Listen", "add 2 dice to Dread Tests", "Needs: Grit 3".
- Names of entries are unique across the whole game and two to four words at most.
- Do not write page numbers or "see page".
- Each file has a schema in gen/schema.py. Run the checker until it passes:
  python fixtures/standin/check_content.py fixtures/standin/content/NAME.yaml

## The files

Sizes are minimums. A section is a heading (h2, h3 or h4) followed by one to three paragraphs (p) of 60 to
200 words in total. Paragraphs are at most 1,400 characters.

| File | Holds |
|---|---|
| rules.yaml | Chapters 1, 6, 7 and 8 as lists of blocks, about 45 sections in all, with 5 boxes and 2 ruled tables. |
| talents.yaml | 60 talents in 6 groups of 10. Keeps Lamplight Vow, Second Wind, Sure Footing and Tide Sense. |
| rites.yaml | 30 rites in 5 groups of 6. Keeps Ward of the Wick, Far Flame and Quiet Light. |
| kit.yaml | The five kit tables and 30 gear entries in 3 groups of 10. Defines every core item of game.yaml. |
| guilds.yaml | The 6 guilds: 3 to 5 paragraphs, 6 vows and 4 sections each. |
| callings.yaml | 12 callings, 2 for each guild. Keeps Lamp Keeper and Channel Pilot. |
| foes.yaml | 40 foes in 5 groups of 8. Keeps Marsh Wight and Reed Stalker. |
| keeper.yaml | 12 sections of advice for the Keeper, with 2 boxes. |
| setting.yaml | core: 12 sections on the Saltmarsh. guide: 6 chapters of 5 entries each. |
| variant.yaml | One optional rule set of about 900 words with 2 ruled tables. |

### rules.yaml

- Chapter 1, Making a Character, 10 sections: the steps from an idea to a finished sheet. The derived numbers
  are: Guard = Nimbleness minus 1. Poise = Nerve plus tier. Maximum Vigour = Grit plus twice the tier.
  Maximum Daze = Nerve plus tier. Pace is 6 metres unless a calling says otherwise.
- Chapter 6, Growth, 6 sections: earning XP, buying talents, raising skills and attributes, rising a tier.
- Chapter 7, Rules, 20 sections. It must hold a level 2 heading for each pool, named exactly Vigour, Daze,
  Spark, Ember, Tide, Gloom and Dread. It must hold level 3 headings named exactly Skill Tests, Nerve Tests,
  Grit Tests and Dread Tests. It must hold a level 2 heading Conditions that is followed by one level 3
  heading for each of the eight conditions, named exactly, and by no other level 3 heading before the next
  level 2 heading. It also covers Marks (with a ruled table of the six Marks), help, Steady Breath, Breather,
  a night's rest, travel, light and dark, and what happens when a lamp goes out.
- Chapter 8, Conflict, 14 sections: rounds, order, actions, attacks, harm, Ward and Pierce, reach, cover,
  being down, fleeing and fighting on water.

### kit.yaml

Table rows hold exactly these cells, in this order. Cells are short: a name has at most 16 characters, any
other cell at most 14. Traits are one or two words of your own, such as Quiet, Rewind, Reach or Slow.

- ranged: NAME, HARM, PIERCE, VOLLEY, SHORT, MEDIUM, LONG, HANDS, LOAD, PRICE, SCARCITY, TRAITS
- close: NAME, HARM, PIERCE, REACH, TRAITS
- thrown: NAME, HARM, SHORT, LONG, TRAITS
- armour: NAME, WARD, TRAITS
- stores: STORES, PRICE, SCARCITY

### callings.yaml and foes.yaml

- A calling names its attributes by their full label and gives two to four of them, each from 2 to 4.
  Its kit lists items that kit.yaml defines.
- A foe gives all eight attributes by short name. An attack reads like "Rusted halberd: 5+2d, Reach".
  An ability reads like "Cold Grip: a creature it hits takes 1 Daze."

### characters.yaml

Six premade characters, one for each guild. Each uses a calling of callings.yaml and its guild, a home from
the places of game.yaml, all eight attributes by full label (1 to 5), five to nine skills, talents and rites
by the names in talents.yaml and rites.yaml, weapons and gear by the names in kit.yaml, and two or three of
the guild's vows from guilds.yaml. Only a character with a rite has Ember. The numbers follow chapter 1 of
rules.yaml. The keepsake is one personal thing with a title and a short story.

### adventure.yaml

One adventure for a tier 1 company, in twelve scenes with at least one branch that joins again. A scene has
a title, a paragraph to read aloud, two to five paragraphs for the Keeper, one to three tests written like
"Mark 3 Listen Test to hear the oars", foes by the names in foes.yaml (such as "Marsh Wight x3"), an optional
box, and one line that says which scene follows, naming it by its title. The people are four to six named
characters of the adventure with the same numbers as a foe.
