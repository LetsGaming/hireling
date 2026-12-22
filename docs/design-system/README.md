# Hireling

Hireling is a companion for tabletop roleplaying sessions. It keeps track, reminds and looks things up, and it never plays the game for you. The interface is quiet panels on a plain ground: pale by day, near-black by night, and colour only where it means something.

This is a small system: colours in two themes, a type scale, spacing, radii and the logo files. The patterns below describe how to build components. `docs/mockups/` shows them.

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

Every colour means one kind of thing, in both themes. A colour is never used outside its meaning and never carries meaning alone: a word and a shape or mark stand beside it. Unrelated things share no colour.

| Token | Means | Shape or mark | Day | Night |
| --- | --- | --- | --- | --- |
| `lantern`, `lantern-ink` | What you can do | Filled button, underlined link, focus ring | `#1a52d6` | `#4f94f8` |
| `harm`, `harm-2` | Harm: the first and second harm pool | Square with a slash, with a cross | `#8a0c1c`, `#c4162c` | `#ff5c61`, `#ffa6a0` |
| `resource`, `resource-2` | Your own spendable pools | Filled square | `#54209c`, `#8a35bd` | `#c9a0ff`, `#eadcff` |
| `party`, `party-2` | Shared by the party | Round pip | `#00565c`, `#00777a` | `#2bbfbb`, `#9eeae4` |
| `gm` | Game master only | Diamond | `#a5106e` | `#ff74c4` |
| `ok` | Confirmed, saved, synced | Check mark | `#3a6b0c` | `#96d656` |
| `condition` | A condition on someone | Triangle | `#8c5000` | `#ffa443` |
| `note`, `on-note` | A reminder | Yellow paper slip | `#fff36b` | `#f2e35c` |

Harm means harm only. Destructive actions use `harm` too, as harm to data, with their word. A failed test is not harm.

A pool's role and mark come from the system definition. Several pools of one kind take that kind's two shades in the order the definition lists them. A third takes the first shade again, and shape and word tell it apart. Nothing here depends on a particular game.

Statuses that are none of these (waiting, down, unhurt, passed, failed, a warning) use `ink` or `soot` with their own icon. The current tab is `ink` with a bar above it, not the action colour.

## Visual foundations

**Ground and ink.** The ground is `paper`: a pale cool grey in "Day", near-black with a cool cast in "Night". There is no beige, cream, brown or amber ground. Both themes are equal. The app follows the phone's setting and each device can override it. `paper-raised` is one step lighter and carries panels, bars and what lies over a screen. `paper-sunken` is one step darker and carries disabled controls and banners. Text is `ink`; secondary text is `soot`.

**Panels and lines.** A group of a screen is a panel: `paper-raised`, `radius-panel`, and `shadow-lift`. A panel has a shadow and no border. Inside a panel a `rule` hairline separates rows, a double rule ends a screen header, and `rule-strong` edges controls and empty boxes. Not everything is a panel: a phone list runs on the ground, and a panel never lies in a panel. There are no glows or textures (`lantern-pool` is empty; a drop-in design may set it).

**Action colour.** Only things you can do are blue. The primary button is filled. In a list of choices, the one to take carries a blue bar at its left and blue words. A hovered or pressed outline control takes a light wash of `ink`.

**The note.** A reminder is a yellow slip with an `on-note` border. Nothing else uses `note`.

**Type.** Source Serif 4 carries names, headings, rule text and numbers. Source Sans 3 carries the interface. Both are under the SIL Open Font License and are served by the instance itself, never from a font CDN. All numbers use lining tabular digits (`font-variant-numeric: lining-nums tabular-nums`). Text on a phone screen is 16px or more. Titles are set slightly tight (-0.01em). Type sizes in `tokens.css` are in `rem` (the tables give the value at the default 16px), so the browser's text size setting works.

**Ornament.** Only the double rule and the GM seal. No textures, no drop caps, no illustrations in the interface. Character portraits from a group's own sheets are content, not ornament.

**Shape.** Pool boxes use `radius-sheet` (square), so that they stay countable. Panels use `radius-panel`. Controls use `radius-control`.

**Space.** Related rows sit `space-3` apart, groups `space-4`, sections `space-6`.

## Patterns

**Pool row.** A ruled row. At the left: the name with its role shape, then the value with its maximum and a word ("2/8 lost", "1/2 held"), and below them the boxes (`pool-box` each, smaller on short screens), edged in the pool's colour. At the right: the two step buttons as columns as tall as the row, each set off by a hairline. Name, value and boxes take the pool's colour or shade. Harm pools say "Hurt" and "Heal"; other pools say "Spend" and "Gain". Tapping the boxes sets the value. A threshold is a heavier mark between two boxes and is named in the word: "limit 4: spent" while it lies ahead, a note under the row once it is crossed. Above 30 boxes a row draws none and the number stands alone. The boxes are for pointing; the step buttons are the keyboard way. Disable a step button at its bound. The row that just changed has an `ink` bar in the margin.

On a short screen the boxes share a line with the step buttons, so that every pool fits above the dock. On the sheet the columns run beside name and boxes where the width allows it. On the game master's character cards the steps may go below the boxes.

**Condition.** A triangle and the word, in `condition`, wherever a condition is on someone.

**Conditions on the sheet.** A block of fixed height above the pools: one line of chips that scrolls sideways, "All" with the count once the line cuts something off, Add, and "What you know" once something was revealed. Nothing added to it moves a pool. With enlarged text the controls take a second row of their own, also of fixed height.

**Sheet lines.** Under the pools, one line each: the goal (two lines of text at most), choices still open, and the place in the scene. A line opens a screen or a panel with all of it.

**Dock.** The bottom of a phone screen holds one status line and the primary action, at a height that never changes. Panels (a reminder, a test result) lie over the dock and grow upward. Pools never move because a message arrived.

**Change and undo.** Every change shows one line in the dock with Undo, and marks the changed row. Priority of that line: a failed send, then a waiting reminder, then a confirmation.

**Reminder note.** A `note` slip that rises from the bottom, where the thumb is. Title, what applies, two answers, "Later", and a count when more than one waits. It never blocks the screen. It stays on screen at every height and text size. Ignore taps on a new panel for 400 ms.

**Declare.** A list of large choices anchored at the bottom. One tap on a choice declares it. Conditions that apply are named on the choice. Afterwards a panel offers Passed, Failed, Skip and Undo.

**Character card.** Portrait, name, short facts and an introduction. Every field except the name is optional, so a system without portraits or introductions works. The owner can hide the introduction.

**Ruled list.** Lists, choices and character cards are rows separated by `rule` hairlines, not boxes. A row is at least `touch-min` high.

**Game master table.** On a wide screen the scene is a panel on top, with its actions and the open tests. Below it the enemies stand beside one rail that holds the party and the tools. The sections of the app are a rail at the left. On a phone, "Add enemies" and "Declare a test" stand side by side.

**Invitation.** "Invite players" covers the whole screen with `paper`: the code to scan, the room code and who has a seat. Nothing of the table shows behind it, so the screen can be turned to the players.

**Sharing.** Every note, fact and sheet section shows who can see it: "Only you", named players, or "Party" in `party`. New notes start as "Only you".

**GM only.** Hidden values and GM-only content carry a `gm` seal and the words "GM only". A player never sees a blurred or masked number; the value is simply not there.

**Switched-off rules.** A rule turned off for the campaign is shown in `soot` with a struck-through title and the caption "Turned off by the group".

**Rule page.** A rule is read like a page of the book. Above the text: the path from the book down to its section. In the text: the first place it names another rule is a link. Below it: its own sections, printed in full when they fit one page, then "See also" with the six likeliest rules, then the previous and the next section. A run of "Label: value" lines is one block under a heavy rule, label beside value. A bold line above a table is its caption.

**Contents.** A book's contents are its chapters, each of which opens to its sections. On a phone they open over the page. From 64em they stand beside it with the place being read marked in `ink`, and from 82em the page's own sections are listed on the other side.

**Plate.** A picture from a book is content. It has a hairline edge and stands on white in both themes, as it was printed. A tall first picture stands beside the text where the page is wide enough. A tap shows it larger.

**Motion.** One signature: the reminder slip rises, 180ms, ease-out. Everything else changes instantly. With reduced motion the slip simply appears.

## Iconography

Single-weight line icons, 2px stroke, round caps, with a text label wherever space allows. One icon has one meaning. No emoji.

The logo is a lantern. Files and rules are in `assets/Logos/README.md`.

## Accessibility

- Text in any colour of the code meets 4.5:1 on `paper` in both themes. `rule-strong`, shapes and box edges meet 3:1.
- For some colour-blind readers, conditions, confirmed and the second harm shade are close, as are game master and party. Shape and word carry the meaning there, and links are underlined.
- Targets are at least `touch-min` in both directions. Pool name links are at least 44px.
- Layouts hold at 320px width and at 200% text size. Focused controls are never hidden behind fixed bars.
- Forced-colours mode keeps filled, checked, pressed and current states visible.

## Change log

**2026-12-22, version 5.** Panels.

- Raised, rounded panels with a shadow replace the ruled ledger. The colour code, the fonts and the countable pool boxes stay.
- A cool ground in both themes, with `paper-raised` and `paper-sunken` as real steps.
- New token `radius-panel`. Controls are rounder.
- The game master table shows the scene first. The join code moved into an invitation that covers the screen.

**2026-12-21, version 4.** A new default look.

- A ruled ledger in ink on white and near-black replaces the lantern-light look.
- A new colour code: blue for actions, two shades per kind of pool, its own colour for conditions.
- Source Serif 4 and Source Sans 3 replace Alegreya and Alegreya Sans.

**2026-12-13, version 3.** After the design review, research and owner decisions.

- New colour values with clearly different lightness, because party and GM were indistinguishable to protanopes and harm and confirmed nearly so to deuteranopes.
- Added a fixed shape per role, so colour is never the only cue.
- The reminder slip is one cream in both themes, so its colour keeps one meaning.
- Lantern no longer marks statuses, warnings or ornament; confirmed no longer marks "unhurt" or "free".
- Both themes are equal, following research that dark is not automatically more readable.
- Larger numbers, 16px minimum, lining tabular digits, self-hosted fonts.
- New patterns: dock with fixed height, undo line, declare list, character card. The reminder rises from the bottom instead of dropping from the top, for thumb reach and so that pools never move.
- Removed the lantern glow under the primary button and the drop cap.
