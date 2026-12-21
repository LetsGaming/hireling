# Rule reader

## Intent

An extracted rule reads as one block of text, related entries are an unordered pile, the books' art is lost, and several screens group things under the wrong heading. Make rules pleasant and quick to read, in campaigns and in the library.

Measured on one core book of 385 pages: 1,334 entries, 878 with line breaks that the reader ignores; 513 entries with more than five connections, one with 333; about 121 real pictures.

## Goals

- An entry shows its paragraphs, lists, subheadings and tables as such.
- The related entry a reader most likely wants is near the top, and any of them can be found by typing.
- Entries show the book's pictures where that is allowed.
- Every screen groups things under the heading they belong to.

## Non-goals

- AI or any model, and learning from what people open.
- A generic PDF-to-Markdown converter. The importer's own extraction stays.

## Text as Markdown

- The importer writes each entry's text as Markdown: paragraphs, lists, subheadings, tables, and a bold label where a line starts with "Label:".
- The reader renders Markdown with raw HTML off. No remote images or scripts can come from text.
- Edits by a person use the same Markdown. Text without any marks, such as from an earlier import, still shows its lines.
- Search and summaries work on the words, not the marks.
- A book has to be imported again to get the structure.

Checked before choosing: the library converter turns every printed line into a paragraph and loses tables.

## Connected entries

- Up to five: all shown.
- More: a filter box, the five best first, and "Show all".
- Order, from the book alone and naming no game: kind of link (requires, changes, triggers above a plain mention), mentions in both directions, how often and how early the entry names the other, same section, and a penalty for entries that nearly everything links to. Ties by title.

## Pictures

- The importer extracts pictures, drops ornaments, icons, full-page backgrounds and box art behind text, and attaches each to an entry by its place on the page.
- The import review shows them; the admin can remove a wrong one.
- A book profile states whether its licence allows public display. Default: no.
  - Allowed: shown everywhere, the library included.
  - Otherwise: only to a phone in a campaign that uses the book, and to the admin.
- A picture attached to a game-master or setting entry follows that entry's visibility.
- Pictures are files of the instance, never in the repository, and are removed with the book.

## Grouping

The start screen is fixed. Also fix: skills under no heading in the guided entry; "Saved names" under the join code; "Free the GM seat" under the character list; "Leave" under the PIN heading; setup steps under "Your campaigns"; "Open book page" under "Connected"; "Invite someone" inside "The characters"; the pre-made preview's name and PIN under "Items".

## Approaches

| Approach | Trade-off |
| --- | --- |
| Importer writes Markdown, reader renders it (chosen) | Standard renderer, editable text, keeps the profile-driven extraction. Needs a re-import. |
| Structured blocks in the definition | Most precise; changes the data format and the editor. |
| Reader guesses structure from today's text | No re-import; guesses tables and headings. |
