# Write an extraction profile

A profile is a YAML file that describes how one book is printed. The importer has no other knowledge of a book.

## Use your profile

On the admin page, open **Add a rulebook**. Under **A book that is not listed**, add the file. It appears in the list at once, and a file with the same `id` replaces it, so you can correct it and try again. The page says which fields are missing or wrong. A profile is at most 64 KB and uses no YAML aliases. A book that takes longer than 15 minutes to read is given up.

The profiles that come with Hireling lie in [`services/importer/src/hireling_importer/profiles`](../services/importer/src/hireling_importer/profiles). To add one there, name the file after its `id` with `.yaml`.

Do not commit prose or table text from a published book, in a profile or anywhere else, unless its licence allows it. A profile may hold short names of game things as data, such as a column header or the name of a group of characters.

## Look at the book

A profile names fonts, sizes and positions. Print them for one page. `12` is the PDF page, counted from 1. Replace the folder with the absolute path of the folder that holds your book:

```sh
docker compose run --rm --no-deps -v /home/me/books:/in:ro importer python -c "from hireling_importer.pdf import open_pdf, read_lines; [print(l.spans[0].font, round(l.spans[0].size, 1), l.spans[0].color, [round(v) for v in l.bbox], l.text[:40]) for l in read_lines(open_pdf('/in/book.pdf'), 12)]"
```

Each line shows font, size, colour, position (left, top, right, bottom in points from the top left corner) and text.

## A first profile

```yaml
id: my-book            # file name: my-book.yaml
name: My Book          # shown in the upload form
layout:
  bottom: 730          # lines below this are page furniture
  right: 570           # lines that start right of this are ignored
  furniture:           # running headers in the page body
    - { font: Helvetica-Bold, size: 14 }
headings:
  - { font: Helvetica-Bold, size: 22, level: 2 }
  - { font: Helvetica-Bold, size: 19, level: 3 }
  - { font: Times-Bold, size: 12, level: 4 }
bookmark_min_size: 10.5
chapters:
  - { number: 1, title: Rules, pages: [1, 2], audience: player }
  - { number: 2, title: Threats, pages: [5, 5], audience: gm }
terms:
  capitalized: true
  page_reference: '\(p\.\s?(\d+)\)'
```

This reads the sections of the two chapters as rule entries. Add the parts below one at a time and check the result after each.

## Check a profile

This runs the whole import and prints the number of entries in each list. An error in the profile is printed with its field.

```sh
docker compose run --rm --no-deps -v /home/me/books:/in:ro importer python -c "from hireling_importer.profile import load_profile; from hireling_importer.draft import build_draft; d = build_draft('/in/book.pdf', load_profile('/in/my-book.yaml')); print({k: len(v) for k, v in d.definition.items() if k != 'system'})"
```

## Install a profile

From source: put the file into the `profiles` folder and run `docker compose up -d --build importer`.

With released images: mount the file. Put this into `compose.override.yaml` next to `compose.yaml`, then run `docker compose up -d`:

```yaml
services:
  importer:
    volumes:
      - ./my-book.yaml:/usr/local/lib/python3.12/site-packages/hireling_importer/profiles/my-book.yaml:ro
```

A faulty file in this folder stops the upload form from listing any profile. Check the profile first.

## Reference

The exact model is [profile.py](../services/importer/src/hireling_importer/profile.py). Unknown keys are refused. Pages are PDF pages unless stated. [synthetic.yaml](../services/importer/src/hireling_importer/profiles/synthetic.yaml) uses most parts and reads [rules-book.pdf](../fixtures/synthetic/rules-book.pdf). [srd-5-2-1.yaml](../services/importer/src/hireling_importer/profiles/srd-5-2-1.yaml) is a profile of a real, open book.

A **style** is `{ font, size, color }`. `color` is optional. The size may differ by 0.4 points.

### The book

| Key | Meaning |
| --- | --- |
| `id`, `name` | Required. |
| `test` | `true` hides the profile from the upload form. |
| `attribution` | Licence notice that goes into the definition. |
| `public_images` | `true` only when the book's licence allows its pictures to be shown to anyone. Without it, they are shown inside a campaign that uses the book, and to the admin. |
| `page_offset` | PDF page minus printed page. |
| `player_pages` | Page ranges outside the chapters that the player edition may show. |

### Layout and structure

- `layout`: `bottom` and `right` (required), `top`, `left`, `min_gutter` (smallest space between columns), `furniture` (styles to drop), `bullet_fonts`, `field_fonts` (fonts of a field name that starts a line of its own, as on a statblock), `boxes` (`min_width`, `min_height`, `max_width_ratio` of a sidebar frame).
- `headings`: styles with a `level`. A heading that the PDF bookmarks name, of at least `bookmark_min_size`, is also a heading.
- `box_headings`: styles of a sidebar title.
- `chapters`: `number`, `title`, `pages`, `audience` (`player` or `gm`), optional `setting: true`. Only these pages are read. Ranges are in order and do not overlap. The player edition shows only `player` chapters and `player_pages`.
- `chapters_named: true`: each chapter's title is printed on its first or second page. The importer accepts a file only when it finds more than half of these titles there, so the profile cannot read the wrong book.
- `terms`: `capitalized` (`true`: only capitalised words link to a rule), `page_reference` (required, not used at present). `keyword` is accepted and not used.
- `formats`: entry templates of the book: `kind` and `labels`, the words that start a field. A label starts a new paragraph. A `title` pattern is accepted and not used.

### Vocabulary

`vocabulary` says where the book defines each list. An anchor has a `list` (`attributes`, `skills`, `conditions`, `pools`, `testCategories`), `pages`, and one or more of:

- `title`: a regular expression over heading titles. Group `label` is the name. An attribute takes a group `short`. A skill needs a group `attribute` that matches an attribute's label or short form, else it is dropped.
- `heading` and `level`: every section below that heading.
- `names`: the names themselves.
- `columns`: `{ label: Skill, attribute: Ability }`, the column headers of a table with one member per row.
- `exclude`: titles to leave out.

Only `player` chapters are used. Keywords come from the glossary, not from an anchor.

- `pool_rules`: required for every pool, by its name. `scope`, `role`, `value_word`, `reset`, and optional `mark`, `min`, `max`, `start`. Without `max`, each character sheet carries the maximum. Name pools with `names`, so that each has a rule.
- `test_rules`: by test name: `attribute` (an attribute id), `picks_skill`, `outcomes`.
- `card_fields`: the public fields of a character: `id`, `label`, `kind`.
- `derived`: numbers of a character sheet that follow from others: `id`, `label`, optional `formula` and `pool`. A `formula` has `terms`, each one of `attribute`, `skill` or `field` (a card field, counted where it holds a number) with an optional `factor`, then optional `plus`, `halve` (halves round up) and `min`. Without a formula the value is only printed or typed. With `pool`, it is the maximum of that pool. A rule that names something the book does not yield is left out.

### Items, keywords, abilities and threats

- `tables`: `kind` and `columns`. A table that has all these headers is of this kind. Its rows become items.
- A table goes to the section of its chapter that its title names. Without one such section, it stays where it is printed.
- `item_trait_columns`: columns whose values are keywords of an item.
- `quick_reference`: header of a table column that holds a name and a short explanation.
- `glossary.index`: `pages`, `note_font` (font of an explanation under a term). `glossary.keyword_list`: `pages`, `term` (style of the keyword).
- `edge_patterns`: `type` (`triggers`, `prerequisite`, `modifies`) and `before`, a pattern for the text before a mention.
- `templates.ability`: an entry is an ability when its paragraphs start with all of `requires` and none of `unless`. `skip_titles`. `templates.power` (powers read as abilities) and `templates.item` (described gear read as items) take the same keys.
- `templates.preset` (ready-made characters): `format` (a `formats` kind), `entity_type` (`id`, `label`), and the labels `ability`, `attributes`, `keywords`. `skip_titles`.
- `templates.statblock`: `entity_type`, `keywords` (label), `pools` (column header to pool id), `name_banner` (style of the name above the card). A card needs at least three attribute short names as column headers.

## Other profiles

Each kind has its own folder. Install them like a book profile, in that folder. Copy the synthetic file of the kind.

| Folder | For | Model | Example |
| --- | --- | --- | --- |
| `adventures` | Scenes, their threats and tests | [adventures/profile.py](../services/importer/src/hireling_importer/adventures/profile.py) | [synthetic-adventure.yaml](../services/importer/src/hireling_importer/profiles/adventures/synthetic-adventure.yaml) |
| `references` | Setting books and rule variants | [references/profile.py](../services/importer/src/hireling_importer/references/profile.py) | [synthetic-setting.yaml](../services/importer/src/hireling_importer/profiles/references/synthetic-setting.yaml) |
| `sheets` | Premade character PDFs | [sheets/premade.py](../services/importer/src/hireling_importer/sheets/premade.py) | [synthetic.yaml](../services/importer/src/hireling_importer/profiles/sheets/synthetic.yaml) |

- An adventure profile has `layout`, `headings`, `title_styles` (the title on page 1), `pages`, `scene_level` (a heading of this level or above starts a scene), `npcs.name_styles` (the name on a statblock) and `tests` (`patterns` with a group `name`, `skills`, `others`, `skill_category`, `other_category`).
- A reference profile has `layout`, `headings`, `kind` (`setting` or `variant`), `pages` (a list of ranges), and `max_pages` for a variant.
- A sheet profile has `format: premade-pdf` and reads two pages per character: a cover, then a sheet. Every block is a box `[left, top, right, bottom]`. It reads only this format. Another sheet format needs code.
- Everything on the sheet page that is not an ability is owner only. The GM may read it too, except blocks whose heading is listed in `sheet.gm_hidden`. Of a block with options (`sheet.choose`) the GM reads the picked ones only.
- `sheet.name_prefixes`: words the sheet prints before an ability or item name that the book does not print. They are passed over when names are matched.
- `sheet.values`: derived values the sheet prints, by their id in the system. Each is read like a pool: a `box`, and optionally `label` with `label_box`. A printed value wins over the calculated one.
