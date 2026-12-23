# Stand-in books

Five PDFs of an invented game, Emberdeep, at the size and shape of a real rulebook set. They exist so that the
importer and the app can be developed, shown and tested without a publisher's book.

**Everything here is invented for this repository.** No text, name, term, number set, font or picture comes
from a published game. The books stand under the licence of the repository.

| File | Pages | What it is | Import profile |
|---|---|---|---|
| `core-book.pdf` | 385 | Rulebook: 13 chapters, forms, keyword roll, index | `standin` |
| `adventure.pdf` | 48 | "The Watered Oil", twelve scenes with a branch | `standin-adventure` |
| `guide.pdf` | 65 | Setting guide in six chapters | `standin-setting` |
| `premade-characters.pdf` | 12 | Six characters, a cover and a sheet each | `standin` (sheets) |
| `handouts.pdf` | 4 | An optional rule set with tables | `standin-variant` |

The five small files in `fixtures/synthetic/` stay the quick fixtures of the unit tests. These books are for
work that needs real size: import time, the reader, search, a full character sheet, a demo.

## Load them into a running stack

```sh
docker compose up --build --detach --wait
ADMIN_PASSWORD=... CAMPAIGN_PASSWORD=... node scripts/seed-standin.mjs http://localhost:8080
```

`CAMPAIGN_PASSWORD` becomes the GM password of the campaign and must differ from the admin password. A stack
that was never set up also needs `SETUP_CODE`, which `docker compose logs api` shows. The script
imports the core book as a system and creates the campaign "The Watered Oil" with the adventure, the guide,
the handouts and the six characters. It prints the room code. It claims no seat and starts no session.

The profiles are marked as test profiles, so the admin pages do not list them. Use the script.

## What is in them

- **Written by hand** (`content/*.yaml`): the rules, 60 talents, 30 rites, the kit tables and 30 gear
  entries, 6 guilds, 12 callings, 40 foes, the Keeper's chapter, the setting, the adventure, the six characters
  and the rule variant. `content/GAME.md` describes the game and the rules for writing more.
- **Generated** (`gen/words.py`, `gen/bulk.py`): the rest of each chapter, from the game's own word lists and
  a fixed seed. It reads strangely on purpose: it is there for size, not for sense.
- **Pictures** are drawn by `gen/pictures.py`. Fonts are the 14 standard PDF fonts.

The core book holds every layout case the importer knows: two columns with sections that run across column
and page breaks, boxes, seven heading styles, six levels of bookmarks, printed page numbers one behind the
PDF pages, a title that stands in two chapters ("Dread Tests"), chapters for the Keeper only, a setting
chapter, talents, rites, gear, calling cards, statblocks, ruled and banded tables, a table with 12 columns,
a table with a two-row header, goal tables, a keyword roll and an index in three columns.

One case is left out on purpose. The importer takes a column for one only when it holds three lines or
more. Text that runs on for a line or two into the second column, right before a table as wide as the page,
is therefore read out of order. The generator starts a new page in that place (`hold` in `gen/page.py`).

## Rebuild

```sh
services/importer/.venv/bin/python fixtures/standin/generate.py            # all five, about two minutes
services/importer/.venv/bin/python fixtures/standin/generate.py guide.pdf  # one
services/importer/.venv/bin/python fixtures/standin/check_content.py fixtures/standin/content/talents.yaml
```

The generator needs only the importer's Python environment. The same content gives the same books.
Page ranges of the chapters are fixed in `gen/plan.py` and repeated in the profile
`services/importer/src/hireling_importer/profiles/standin.yaml`: change both together.
`services/importer/tests/test_standin.py` reads all five books and compares them with the content files.

Before you commit new content, make sure that it is your own: no names, terms or wording of a published game.
