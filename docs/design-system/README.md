# Hireling

Hireling is a companion for tabletop roleplaying sessions. It keeps track, reminds and looks things up, and it never plays the game for you. The interface is a tavern table by lantern light: dark wood, warm paper, and the colours of the things that lie on it.

This is a small system: colours in two themes, a type scale, spacing, radii, one shadow and the logo files. The patterns below describe how to build components. `docs/mockups/` shows them.

## The one-second rule

Mid-encounter a player glances at the phone for about a second. That glance must give the answer. When a choice is between atmosphere and reading speed, reading speed wins.

## Voice

Hireling talks like a good helper at the table: brief, plain, never in the way.

- Say what happened or what applies, then stop. "+2 dice for Osk's saving throw if Osk is within 10 m of you."
- Use the game's own words for game things and plain words for everything else.
- A button names its action: "Declare test", "Hurt", "Reveal", "Share". Never "OK" or "Submit".
- An error names the problem and the way out: "Spark −1 not sent. Retry".
- No exclamation marks, no jokes in controls, no praise for routine actions.

## Colour is a code

Every colour means one kind of thing, in both themes. A colour is never used outside its meaning and never carries meaning alone: a word and a shape stand beside it.

| Token | Means | Shape or mark | Seen as |
| --- | --- | --- | --- |
| `lantern`, `lantern-ink` | What you can do next | Filled button, underlined link | Primary action, links, focus ring |
| `harm` | Harm | Square with a slash or a cross | Damage boxes, destructive actions |
| `resource` | Your own spendable pools | Filled square | Own pool boxes, the spend prompt |
| `party` | Shared by the party | Round pip | Party pools, shared notes, the party tally |
| `gm` | GM only | Diamond | Seal on hidden values and GM-only content, the GM's pool |
| `ok` | Confirmed | Check mark | Synced, saved, accepted, in range |
| `note` | A reminder | Paper slip | The slip that says an ability applies |

Statuses that are none of these (waiting, down, unhurt, passed, failed, a warning) use `ink` or `soot` with their own icon. The current tab is `ink` with a bar above it, not `lantern`.

A pool's role and mark come from the system definition. Two harm pools on one sheet use different marks, a slash and a cross.

## Visual foundations

**Table and paper.** The ground is `paper`: dark walnut in "Tavern night", warm parchment in "Tavern day". Both themes are equal. The app follows the phone's setting and each device can override it. Sheets of `paper-raised` lie on the ground with a 1px `rule` border and no shadow. Wells of `paper-sunken` hold inputs. `lantern-pool` is a faint light at the bottom of a phone screen by night.

**Ink and soot.** Text is `ink`; secondary text is `soot`. Do not put role colours on `paper-sunken`.

**The note.** A reminder is a cream slip with an `on-note` border, the same in both themes. Nothing else uses `note`.

**Type.** Alegreya carries names, headings, rule text and numbers. Alegreya Sans carries the interface. Both are under the SIL Open Font License and are served by the instance itself, never from a font CDN. All numbers use lining tabular digits (`font-variant-numeric: lining-nums tabular-nums`). Nothing on a phone screen is smaller than 16px. Type sizes in `tokens.css` are in `rem` (the tables give the value at the default 16px), so the browser's text size setting works.

**Ink touches.** Ornament is sparse and drawn in `rule` or `soot`: a double rule under a screen header and a seal for GM only. No textures, no drop caps, no illustrations in the interface. Character portraits from a group's own sheets are content, not ornament.

**Shape.** Sheets and pool boxes use `radius-sheet`. Controls use `radius-control`.

**Space.** Related rows sit `space-3` apart, groups `space-4`, sections `space-6`.

## Patterns

**Pool row.** Name with role shape, then the value in `numeral` with its maximum and a word ("2/8 lost", "1/2 held"), then the step buttons beside them, then the boxes (`pool-box` each) underneath. Harm pools say "Hurt" and "Heal"; other pools say "Spend" and "Gain". Tapping the boxes sets the value. A threshold is a heavier mark between two boxes and is named in the word: "limit 4: spent" while it lies ahead, a note under the row once it is crossed. Above 30 boxes a row draws none and the number stands alone. The boxes are for pointing; the step buttons are the keyboard way. Disable a step button at its bound.

On a short screen the boxes share a line with the step buttons, so that every pool fits above the dock. On the sheet the steps stand beside name and boxes where the width allows it.

**Conditions on the sheet.** A block of fixed height above the pools: one line of chips that scrolls sideways, "All" with the count once the line cuts something off, Add, and "What you know" once something was revealed. Nothing added to it moves a pool. With enlarged text the controls take a second row of their own, also of fixed height.

**Sheet lines.** Under the pools, one line each: the goal (two lines of text at most), choices still open, and the place in the scene. A line opens a screen or a panel with all of it.

**Dock.** The bottom of a phone screen holds one status line and the primary action, at a height that never changes. Panels (a reminder, a test result) lie over the dock and grow upward. Pools never move because a message arrived.

**Change and undo.** Every change shows one line in the dock with Undo, and marks the changed row. Priority of that line: a failed send, then a waiting reminder, then a confirmation.

**Reminder note.** A `note` slip that rises from the bottom, where the thumb is. Title, what applies, two answers, "Later", and a count when more than one waits. It never blocks the screen. It stays on screen at every height and text size. Ignore taps on a new panel for 400 ms.

**Declare.** A list of large choices anchored at the bottom. One tap on a choice declares it. Conditions that apply are named on the choice. Afterwards a panel offers Passed, Failed, Skip and Undo.

**Character card.** Portrait, name, short facts and an introduction. Every field except the name is optional, so a system without portraits or introductions works. The owner can hide the introduction.

**Ruled list.** Lists are rows separated by `rule` hairlines. A row is at least `touch-min` high.

**Sharing.** Every note, fact and sheet section shows who can see it: "Only you", named players, or "Party" in `party`. New notes start as "Only you".

**GM only.** Hidden values and GM-only content carry a `gm` seal and the words "GM only". A player never sees a blurred or masked number; the value is simply not there.

**Switched-off rules.** A rule turned off for the campaign is shown in `soot` with a struck-through title and the caption "Turned off by the group".

**Motion.** One signature: the reminder slip rises, 180ms, ease-out. Everything else changes instantly. With reduced motion the slip simply appears.

## Iconography

Single-weight line icons, 2px stroke, round caps, with a text label wherever space allows. One icon has one meaning. No emoji.

The logo is a lantern. Files and rules are in `assets/Logos/README.md`.

## Accessibility

- Text and role colours meet 4.5:1 on `paper` and `paper-raised` in both themes. `rule-strong` and box fills meet 3:1.
- Under simulated deuteranopia and protanopia (Machado 2009, severity 1.0, CIELAB distance) every pair of role colours in the dark theme is at least 25 apart. The light theme is closer: link text against harm is 9 to 15 and link text against confirmed is 14, so links are always underlined. Shape and word carry the meaning in every case.
- Targets are at least `touch-min` in both directions. Pool name links are at least 44px.
- Layouts hold at 320px width and at 200% text size. Focused controls are never hidden behind fixed bars.
- Forced-colours mode keeps filled, checked, pressed and current states visible.

## Change log

**2026-12-13, version 3.** After the design review, research and owner decisions.

- New colour values with clearly different lightness, because party and GM were indistinguishable to protanopes and harm and confirmed nearly so to deuteranopes.
- Added a fixed shape per role, so colour is never the only cue.
- The reminder slip is one cream in both themes, so its colour keeps one meaning.
- Lantern no longer marks statuses, warnings or ornament; confirmed no longer marks "unhurt" or "free".
- Both themes are equal, following research that dark is not automatically more readable.
- Larger numbers, 16px minimum, lining tabular digits, self-hosted fonts.
- New patterns: dock with fixed height, undo line, declare list, character card. The reminder rises from the bottom instead of dropping from the top, for thumb reach and so that pools never move.
- Removed the lantern glow under the primary button and the drop cap.
