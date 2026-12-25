# Changelog

All notable changes to this project are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- A text form for triggers and for the formulas of derived values, in `packages/shared/src/rules/`. Every trigger and formula of a sound definition reads back from its text as itself. A checker finds a trigger that can never fire, a cost nobody can pay, and two triggers that spend one pool at one happening. `docs/rules-language.md` describes the language. Nothing in the app uses it yet.
- `scripts/rule-coverage.mjs` drafts a trigger for each ability of the stand-in core book, or names what the ability would need, and writes `docs/rule-coverage.md`.
- Five invented books of real size in `fixtures/standin/` (a rulebook of 385 pages, an adventure, a setting guide, premade characters and handouts) with their import profiles, for development, demos and tests without a publisher's book. `scripts/seed-standin.mjs` loads them into a running server.

### Changed

- The table screens use raised panels at every size, on a phone as on a laptop.
- The journal combines changes. One person's changes within a minute of each other make one line per thing, and what cancels out leaves none. A test and its result are one line, and so are a character's first choices. A combined line opens to its steps.
- On a laptop the sections stand in a rail at the window's left edge, and a wide window uses its whole width.
- The game master's table puts the scene first, with its places and the party as cards.
- The character sheet puts what a turn needs in front, as a paper sheet does: pools, weapons, skills and abilities. With room the pools are large, the skills a narrow column beside them, the weapons a table below, and abilities and gear at the bottom. On a phone pools and skills stand on the tab Play, the rest behind Kit and Story.
- Abilities and items show their name and one line. A press opens the whole of it over the sheet.
- Card, introduction and background stand behind "Story".
- Weapons show their numbers from the book and the dice rolled with them. Read the book again to get the dice.
- The rulebook's chapters stay in place, and the chosen chapter's sections stand beside them. On a phone a chapter is a page of its own.
- The header stays in view while a page scrolls.
- The party's cards on the game master's table start closed.
- "Invite players" opens a card over the whole screen with the code to scan, so that nothing of the table shows.
- The game master sees which players are connected.
