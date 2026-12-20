# Goals and sheet choices

## Intent

Some games give each character a personal goal that pays a reward when achieved. Today a goal exists only as tickable text on an imported pre-made sheet. A self-made character can never have one, nothing is paid, and the play screen does not show it.

Third of four parts of the gameplay rework. It builds on the campaign and joining design and the character design.

## Goals

- Pre-made and self-made characters can both hold a goal and be rewarded for it.
- A player reads their goal on the play screen.
- Everything is data of the system definition. Engine, API and interface name no game and no game term.

## Non-goals

- Rolling dice. The player rolls at the table and enters the number.
- Recording agreements between characters (connections and similar). Those stay text and options.
- Party goals, experience points, advancement.
- Visual redesign.

## Rules

The system definition may declare a goal kind: its name, the sheet block it belongs to, the pool and amount it pays, and for drawing one: the die and the tables, each chosen by the value of a card field. A definition that declares none shows nothing of this.

Example in the invented system: the goal is called "Vow", pays 1 Spark, is drawn with a d6 from the table of the character's Calling.

| Character | How the goal is set | How long it lasts |
| --- | --- | --- |
| Pre-made | Pick from the options of its sheet, once | Until achieved |
| Self-made | At the start of each session: roll, tap the number | Until achieved or the next session start |

- "Achieved" adds the reward to the pool at once and is logged in the journal. Undo takes back both.
- The GM taps "Achieved". Where no GM holds the seat, the owner does.
- A pre-made character with an achieved goal picks another only after the GM allows it for that character. Without a GM the owner may allow it.
- A self-made player may type the goal instead of tapping a number: when the definition has no table for their card value, or they prefer to.
- A character imported from a sheet is pre-made. One entered through the guided steps, by a player or the password holder, is self-made. This origin is stored.
- A pre-made pick is locked once confirmed. "Allow a new one" also serves to fix a wrong tap. Achieved options cannot be picked again. An existing tick on an imported character counts as its current goal.
- A self-made character has one goal per session. The number can be changed until the goal is achieved, not after.
- The card field that chooses the table is named by the definition. The player picks its value from the table names or types their own. If the definition lacks that field today, it is added.
- Without a number entered, the character simply has no goal this session. Nothing is blocked.
- A goal is seen by its owner and the GM. Other players see it when the owner shares that part of the sheet, as for any picked option.

## Sheet choices

- A self-made character can add blocks with options: heading, options, how many to pick. Offered in step 5 of entry and in the editor. This replaces "plain headings and text" in the character design.
- Only the owner changes picks, as today.
- After "Done", or after taking a pre-made, open choices come first and can be skipped.
- The play screen shows the picked options of the goal block and the current goal.
- The Choices screen drops the separate "Picked" list, which repeats the ticked options.

## Tables from the rulebook

- The importer extracts goal tables, described by the book profile like other tables, and they are checked in review.
- The book profile and definition schema stay free of game terms; a game's own words live in its profile data.
- Re-import keeps manual edits, as for other entries.
- Review shows which values of the card field have no table, so a table the importer missed or merged is noticed.
- Table text is publisher content: it stays in the instance and never enters the repository. Tests use synthetic pages.

## Approaches

| Approach | Trade-off |
| --- | --- |
| Goal kind declared in data, with tables read by the importer (chosen) | Follows both rules of the book and stays game-neutral. Most work. |
| Goal typed as free text each session | No importer work, more typing, no table. |
| One-time tickable options only | Smallest, but self-made characters do not follow the rules. |

## Left to the builder

- Schema shape in the definition and book profile.
- How a goal and the "allow another" state are stored.
- Where on the play screen and GM screen the goal appears.
- Exact wording.
