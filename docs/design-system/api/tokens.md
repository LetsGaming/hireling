# Tokens

Generated from `tokens.json`. Use the variables from `tokens.css`; themes switch with `data-theme`.

## Colour

| token | dark | light | usage |
| --- | --- | --- | --- |
| `--paper` | #101112 | #ffffff | Page ground. Neutral near-black at night, white by day. |
| `--paper-raised` | #101112 | #ffffff | Same as paper: sheets are ruled off with lines, not lifted. |
| `--paper-sunken` | #101112 | #ffffff | Same as paper: fields are marked by their edge. |
| `--ink` | #eceeed | #111312 | Primary text and icons on paper. |
| `--soot` | #a7abaa | #4a4e4c | Secondary text on paper: labels, page references, hints. |
| `--rule` | #6c7173 | #111312 | Hairlines between rows and the double rule under a header. |
| `--rule-strong` | #969c9e | #111312 | Control borders and empty pool boxes. 3:1 on paper. |
| `--lantern` | #4f94f8 | #1a52d6 | The action blue: the fill of the primary action and the edge of the picked choice. Only things you can do. |
| `--on-lantern` | #0b1020 | #ffffff | Text and icons on an action fill. |
| `--lantern-ink` | #4f94f8 | #1a52d6 | Action blue as text or stroke on paper: links and focus rings. |
| `--harm` | #ff5c61 | #8a0c1c | Harm only: the first harm pool, damage taken, destructive actions. A failed test is not harm. |
| `--harm-2` | #ffa6a0 | #c4162c | The second harm pool of a system. |
| `--resource` | #c9a0ff | #54209c | A character's own first spendable pool. |
| `--resource-2` | #eadcff | #8a35bd | A character's own second spendable pool. |
| `--party` | #2bbfbb | #00565c | Anything the whole party shares: the first shared pool, shared notes, the party tally. |
| `--party-2` | #9eeae4 | #00777a | The second shared pool. |
| `--gm` | #ff74c4 | #a5106e | Game master only: GM content, hidden values and the GM's own pool. |
| `--ok` | #96d656 | #3a6b0c | Confirmed, saved and synced. |
| `--condition` | #ffa443 | #8c5000 | A condition on someone, with its triangle. Never a ground. |
| `--note` | #f2e35c | #fff36b | The yellow reminder slip, with an on-note border. Reminders only. |
| `--on-note` | #111312 | #111312 | Text and icons on a note. |
| `--lantern-pool` | transparent | transparent | Unused by the default look: no glow. A design may set it. |

## Type

| style | size / line | weight | family | usage |
| --- | --- | --- | --- | --- |
| `display` | 40px / 44px | 700 | `serif` | Screen titles on wide layouts and the wordmark's companion text. |
| `title` | 26px / 30px | 700 | `serif` | Character names, rule entry titles, scene names. |
| `heading` | 20px / 26px | 700 | `serif` | Section headings inside a sheet. |
| `rule-text` | 19px / 30px | 400 | `serif` | Rule summaries and stored rule text: anything read like a book. |
| `numeral` | 40px / 40px | 700 | `serif` | Pool values. Lining tabular digits. |
| `body` | 17px / 26px | 400 | `sans` | Interface text, list rows, notes. |
| `control` | 17px / 24px | 700 | `sans` | Button and tab labels. |
| `label` | 16px / 22px | 500 | `sans` | Field and pool labels. |
| `caption` | 16px / 22px | 400 | `sans` | Page references, timestamps, attribution. |

## Spacing, radius and size

| token | value | usage |
| --- | --- | --- |
| `--space-1` | 4px | Gap between pool boxes, icon to label. |
| `--space-2` | 8px | Inside chips and compact rows. |
| `--space-3` | 12px | Between related rows. |
| `--space-4` | 16px | Sheet padding on phones, gap between groups. |
| `--space-6` | 24px | Sheet padding on wide layouts, gap between sections. |
| `--space-8` | 32px | Space above a section heading. |
| `--radius-sheet` | 0px | Sheets, panels, pool boxes: square, as ruled. |
| `--radius-control` | 2px | Buttons, inputs, chips: nearly square. |
| `--radius-pill` | 999px | Status dots and count badges only. |
| `--touch-min` | 48px | Minimum height and width of anything tapped during play. |
| `--pool-box` | 24px | Side of one pool box. |

## Shadow

| token | dark | light | usage |
| --- | --- | --- | --- |
| `--shadow-lift` | none | none | Unused by the default look: things that float have a rule border and no shadow. A design may set it. |
