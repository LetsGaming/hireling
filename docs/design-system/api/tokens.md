# Tokens

Generated from `tokens.json`. Use the variables from `tokens.css`; themes switch with `data-theme`.

## Colour

| token | dark | light | usage |
| --- | --- | --- | --- |
| `--paper` | #1d1512 | #f3e6d0 | Page ground. Night: dark walnut table. Day: warm parchment. |
| `--paper-raised` | #2a1f1a | #fbf3e4 | Sheets on the ground: panels, cards, popovers, the bottom bar. |
| `--paper-sunken` | #140e0c | #e6d5b8 | Wells: inputs, search fields. Put ink or soot text on it, not role colours. |
| `--ink` | #f6ead8 | #2a1a12 | Primary text and icons on paper, paper-raised and paper-sunken. |
| `--soot` | #c2ad97 | #5f4a3a | Secondary text on paper and paper-raised: labels, page references, hints. |
| `--rule` | #5e483b | #bfa57e | Hairline dividers and the double rule under a header. Never a control's only edge. |
| `--rule-strong` | #8b6f5c | #8f7558 | Control borders and empty pool boxes. 3:1 on paper and paper-raised. |
| `--lantern` | #fe9601 | #fe9601 | Lantern light: the fill of the primary action and the selected card. Only things you can do next. |
| `--on-lantern` | #1d1512 | #2a1a12 | Text and icons on a lantern fill. |
| `--lantern-ink` | #fe9601 | #8a4a00 | Lantern as text or stroke on paper: links and focus rings. |
| `--harm` | #f34f4f | #8e2c13 | Harm only: damage taken, the stroke through a damage box, destructive actions. A failed test is not harm. |
| `--resource` | #41b6b1 | #047070 | A character's own spendable pools and the prompt to spend one. |
| `--party` | #a1c6ff | #1a49e5 | Pewter blue. Anything the whole party shares: shared pools, shared notes, the party tally. |
| `--gm` | #b662fe | #6b329a | Wax-seal plum. GM-only content and hidden values, wherever they appear, and the GM's own pool. |
| `--ok` | #cffe8c | #2b7437 | Confirmed and synced states: connected, saved, accepted, in range. |
| `--note` | #fff3d1 | #fff3d1 | The reminder slip, the same cream in both themes, always with an on-note border. Reminders only. |
| `--on-note` | #2a1a12 | #2a1a12 | Text and icons on a note. |
| `--lantern-pool` | rgba(254,150,1,0.07) | rgba(255,255,255,0) | Faint lantern light rising from the bottom of a phone screen. Never behind a number only; off by day. |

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
| `--radius-sheet` | 2px | Sheets, panels, pool boxes. Paper has nearly square corners. |
| `--radius-control` | 6px | Buttons, inputs, chips. |
| `--radius-pill` | 999px | Status dots and count badges only. |
| `--touch-min` | 48px | Minimum height and width of anything tapped during play. |
| `--pool-box` | 24px | Side of one pool box. |

## Shadow

| token | dark | light | usage |
| --- | --- | --- | --- |
| `--shadow-lift` | 0 -4px 16px rgba(8,4,2,0.55) | 0 -4px 16px rgba(60,35,15,0.22) | Things that float above the table: the reminder slip and popovers. Sheets in flow use a rule border and no shadow. |
