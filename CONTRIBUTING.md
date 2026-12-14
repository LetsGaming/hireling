# Contributing

## Scope test

Before adding a feature, ask: **could the game now be played inside the tool?** If yes, it is out of scope.

In: tracking state, reminding, looking up, sharing what a character knows.
Out: rolling dice, resolving mechanics, tactical maps, combat math, AI-generated content.

The table is the source of truth. No action at the table may depend on the tool, and a dead phone costs nothing.

## Interaction budget

A tap during play must be faster than pencil and paper.

| Action | Budget |
| --- | --- |
| Change one of your pools | 1 tap |
| Declare a test | 2 taps |
| Answer a reminder | 1 tap |
| Undo your last change | 1 tap |
| Join a table by QR code | scan, name, pick |

A glance of about one second must answer: how hurt am I, what can I spend, what applies now.

## Rules for code

- Nothing specific to one game lives in code. Labels, pools, tests and card fields come from the system definition. `pnpm check:repo` enforces this.
- No LLM and no machine-learning model in the product.
- No publisher content: no rulebook PDFs, page text, extracted definitions, screenshots or names from published books. Extraction profiles may hold the short names and headings they need to find things in a book, such as the book's title, section headings, field labels and the names of its pools; never its rules text. The other exception is content under an open licence, with its attribution in the file and in `NOTICE`, such as `apps/api/definitions/`. Tests use `fixtures/`.
- Each colour means one kind of thing and never carries meaning alone. See the design system.
- Commits follow Conventional Commits without scope: `type: lowercase imperative summary`.
