# Stand-in book set: design

Date: 2026-12-23

## Intent

Development, demos and tests need books that behave like the real ones in the importer and the app. The real
books are publisher content and stay in `docs/private/`. The five small files in `fixtures/synthetic/` are
committable, but they are 1 to 10 pages long and do not show how the app behaves with a real-size book.

This work adds a second, full-size set of invented books. Anyone can commit, share and import it without a
licence question.

## Goals

1. Five PDFs in `fixtures/standin/`, one per real PDF, with the same shape:

   | File | Stands in for | Pages | Page size | Bookmarks | Words (about) | Pictures (about) |
   |---|---|---|---|---|---|---|
   | `core-book.pdf` | core rulebook | 385 | 609 x 765 | about 750, six levels | 180,000 | 2,000 placements |
   | `adventure.pdf` | adventure | 48 | 609 x 794 | none | 28,000 | 225 |
   | `guide.pdf` | setting guide | 65 | 609 x 794 | about 80, three levels | 30,000 | 355 |
   | `premade-characters.pdf` | premade characters | 12 | 1219 x 794 | none | 7,000 | 264 |
   | `handouts.pdf` | handouts | 4 | 609 x 794 | none | 2,200 | 28 |

   Page counts are exact. Bookmark, word and picture figures are targets within 15 percent.
2. Each PDF imports through the existing importer with its own bundled profile and no failed step. The core
   book import produces a system definition that can be seeded, and a campaign on it can be played.
3. The set contains every layout case that the importer handles in the real books (list below).
4. The parts that play touches are written by hand and read like a real game. The rest is generated.
5. A developer can load the whole set into a running local stack with one command.

## Non-goals

- The five files in `fixtures/synthetic/` and their tests stay as they are.
- No committed twins of the private single-page samples and no accuracy expectations at the level of the
  private golden tests. Tests on the stand-in set check counts and named entries only.
- The set does not import under the real book's profiles.
- No change to importer behaviour. If the set exposes an importer defect, record it as an issue.

## Anti-goals

The work has failed, even if every test passes, when any of these holds:

- A stand-in PDF, its content files or its profiles hold publisher text, names, setting terms, rule names,
  values copied as a set, fonts, art or a page design that imitates the publisher's look.
- A run of 7 or more words is shared with any local publisher book (the measure of `docs/private/tools/leak_check.py`).
- The generator needs the private PDFs, a network connection or a language model to run.

## Constraints

- Content: an invented game. It extends the game of the small fixtures (terms such as Vigour, Daze, Dread,
  Lamp Warden). Structure may match the real books: chapter kinds, entry formats, table kinds, pool scopes.
  Names, wording and numbers are our own. The SRD is not used.
- Fonts: the 14 standard PDF fonts only, as in `fixtures/synthetic/generate.py`. No embedded font files.
- Pictures: drawn by program (shapes, gradients, silhouettes), stored as compressed raster images so the
  picture extraction path runs. Repeated furniture is one image placed many times.
- Deterministic: a fixed seed. Two runs give the same text, structure and picture bytes.
- Tooling: Python with `pymupdf==2.2.0` from the importer environment. No new dependency unless the plan
  justifies it.
- Size: the five PDFs together stay under 30 MB. The builder measures early and reduces picture resolution first.
- `scripts/check-pdfs.mjs` must allow `fixtures/standin/`. `scripts/system-terms.json` gets any new game term.
- Git: work on branch `feat/standin-fixtures` in its own worktree. Another session works in the main checkout.

## Layout cases the set must contain

Core book:

- Two-column prose; a section that runs across a column break; a boxout beside flowing text.
- Seven heading styles on five levels; bookmarks that agree with the headings.
- Printed page number = PDF page minus 1; page furniture and thumb tabs that must not reach the text.
- The same section title on two different pages.
- Chapters for players, chapters for the GM only, one setting chapter, and player pages outside chapters.
- Entry formats: talent, power, gear item, calling card (the preset format), threat stat block.
- Tables: ranged weapons with 12 columns, melee weapons, armour, gear; ruled and banded; a two-row header.
- Vocabulary pages: attributes, skills, conditions, test categories, pools with entity, party and GM scope,
  a pool with a maximum that starts empty.
- A goals table per group, rolled with a die.
- Keyword list (5 pages), index with italic notes (4 pages), quick reference page.
- Text patterns for edges: prerequisites, "when you" triggers, modifiers, page references.

Other books:

- Adventure: scenes at heading level 2, a branch, tests with and without a difficulty, NPC cards with a
  white name banner, sidebars, full-page background shapes.
- Guide: setting entries, seven chapter title sizes, stat blocks inside sidebars.
- Premade characters: six characters, each a landscape cover and a sheet; attributes, skills, pools (one
  optional), derived values with labels, abilities, items, and choose blocks (connections, secrets, objectives).
- Handouts: a rule variant with tables.

## Approaches

1. **Written core plus generated bulk (chosen).** About 300 hand-written entries for what play touches; a
   seeded generator fills each chapter to the real length. Reads well where it matters and is fully our own.
2. **SRD text in the stand-in layout.** Readable throughout under CC BY, but a d20 game: it does not exercise
   the pools, tiers, keywords and talent shapes of the app, and the repository already imports the SRD.
3. **Everything generated.** Least work, but every entry is filler; weak for demos and for judging the reader.
4. **Replace the text inside the real PDFs (rejected).** Keeps the publisher's page design and art.

The owner chose approach 1 and the real page counts on 2026-12-23.

## How it is built

Decided by the owner:

- Purpose: a full-size stand-in set, one book per real PDF.
- Content: written core plus generated bulk.
- Length: the real page counts.

My calls (the owner may change them):

- Location `fixtures/standin/`, with the generator and the PDFs both committed, as `fixtures/synthetic/` does.
- Written content lives as data files under `fixtures/standin/content/`, apart from the layout code.
- Written core, about 300 entries: 8 attributes, 18 skills, 8 conditions, 7 pools, 60 talents, 30 powers,
  60 weapons and armour pieces, 30 gear items, 12 callings, 40 threats, the core rules sections, one
  adventure of 12 scenes, 30 setting entries, 6 premade characters, 1 rule variant.
- Bulk comes from a seeded generator that uses the invented game's own word lists. It produces prose and
  also importable entries in every entry format and table kind, with unique names and valid references
  between them. Target for the core book import: about 1,250 rule entries, 720 glossary terms and 90
  keywords, within 15 percent. These are the totals the real core book gives today.
- Profiles: `standin.yaml`, `adventures/standin-adventure.yaml`, `references/standin-setting.yaml`,
  `references/standin-variant.yaml`, `sheets/standin.yaml`, bundled beside the synthetic ones and marked
  `test: true` the same way.
- Loader: `scripts/seed-standin.mjs`, modelled on `scripts/smoke.mjs`, imports the five PDFs into a running
  stack and creates one demo campaign on the seeded system. The campaign has the adventure, the guide and the
  rule variant attached and the six premade characters imported. It claims no seat and starts no session.
  `docs/setup.md` describes it.
- When a layout case does not import cleanly because of an importer limit: a clean import wins. Change the
  page as little as possible until it imports, open an issue for the importer, and list the weakened case in
  `fixtures/standin/README.md`.
- Tests: importer tests that import each stand-in PDF and check counts and a list of named entries from the
  written core. If the core book test takes more than 60 seconds, it runs as its own CI job and not in the
  default test run.
- The leak check learns to scan `fixtures/standin/` (PDFs and content files). It stays a local tool because
  it needs the private books.

## What the builder may look at

- Freely: the committed profiles (also the real books' profiles), the importer code and its tests.
- The private PDFs in the main checkout under `docs/private/`: for measuring only. A measuring step may print
  numbers and geometry (font sizes, column positions, counts per page, table shapes). It must not print or
  copy prose, names or table values, and whoever writes content does not read the books for it.
- The builder runs and extends the local leak check. Beside the 7-word measure it adds a name check: no
  distinctive term from the real books' keyword lists and indexes appears in the stand-in content, profiles
  or PDFs. Common English words are exempt.

## Left to the builder

- Module layout of the generator, and whether it shares helpers with `fixtures/synthetic/generate.py`.
- The names and details of the invented game beyond the terms that exist.
- The exact look of pages and pictures, inside the anti-goals.
- The order of work and how the writing is split.

## Done when

- The five PDFs exist with the figures in the goals table.
- Each imports through a running stack with no failed step; the seeded definition opens in a campaign, and
  the reader, search and a character sheet work in a browser at phone and desktop width.
- Every named entry of the written core is found by the import with the right kind.
- The leak check reports 0 overlaps and the name check reports 0 hits. `check-pdfs`, `check-terms`, lint and the importer tests pass.
- Running the generator twice gives the same text and structure.
- `fixtures/standin/README.md` says what each file is for, how to rebuild it and that the content is invented.
