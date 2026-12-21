# Redesign, step 1: layout and play usability

## Intent

Screens move while they load and while people use them, and there is too little room during play. Common actions already take one or two taps, so the work is stability, space and clarity, not tap count.

This is the first of two steps. Step 2 gives the app one new default look ("paper at the table": ink on paper, thin rules, dense, quiet). The colour code of the design system ("Colour is a code") stays in full: every role keeps its colour, shape and word. Step 1 changes behaviour and placement only and uses the existing styling.

## Goals

- Nothing a person is about to tap moves because something else loaded, saved, failed or arrived.
- A player's sheet, with conditions, up to four pools, goal and the two main actions, fits a 390 x 750 view without scrolling (a phone with its bars). More pools may scroll.
- The game master has a wide layout on a laptop and sees more enemies on a phone.
- Every screen still works on any device from 320 px wide, with enlarged text. The assumed use is players on phones and the game master on a laptop.

## Non-goals

- New colours, type or decoration (step 2).
- New features or changed rules of play.

## Anti-goals

- Shrinking touch targets below 44 px or text below the current sizes to gain room.
- Hiding something needed in play behind more than one tap.

## Evidence

Measured with mocked data on 2026-12-21, default look and the slate design.

- Loading pushes content down by about 500 px on the start screen with campaigns, 350 px on admin import, 90 px on a rule entry; play and game master screens also shift (layout shift score 0.12 to 0.16). Late header subtitles move content 15 to 44 px on many screens.
- Selecting an enemy inserts the damage bar into the list (+171 px) and in slate covers the next two enemies.
- Going offline grows the page by 47 px. A condition added by someone else moves the remove buttons sideways by up to 49 px.
- "Name already taken" pushes the form by 96 px; a wrong PIN moves the field just typed in.
- The player sheet does not fit 390 x 844. About three enemies show on a phone. On a laptop the player screens are a narrow column.
- Holding steady today, keep it: on the player sheet, damage, send errors and the declare, reminder and condition panels move no pool or dock button.

## Stability

- Content that arrives late has its space reserved before it arrives, in its final size. This includes header subtitles, lists on the start screen, rule entries and admin import.
- Sync and offline state use one place of fixed height in the header. The change line with Undo, unsent and failed changes stays at the bottom by the thumb, in space that is already reserved.
- Conditions sit in one line of fixed height that scrolls sideways.
- A field problem appears where it does not move the field or the button just used.
- The browser checks measure this: each main screen has a layout-shift limit while loading and no movement of named controls during the listed interactions.

## Player sheet

```
Name                       sync state
conditions (one line)
pool rows:  name  boxes  - +
goal
[ Skills and gear ]   [ Declare a test ]
Sheet | Rules | Party | Journal
```

- Pool rows are tighter. Spend and gain buttons carry words, as Heal and Hurt do.
- The place picker and other items not needed every turn move one tap away.
- Anything still open (an unmade sheet choice, no place picked, no goal this session) shows as one line that opens it. The die buttons and the text field of a goal open from that line.
- A long goal shows at most two lines and opens in full on tap.
- On a short phone, a reminder never covers a pool.

## Game master

- Laptop: three columns, each scrolling on its own: enemies (one line each), characters with their pools, scene and tools.
- The damage bar has a fixed place at the foot of the enemy column. It never pushes or covers the list.
- Phone: tabs as today; the damage bar is fixed at the bottom and the list keeps scrolling above it. Enemy rows are one line.
- One word for doing damage everywhere: "Hurt".

## Player screens on a laptop

They may use the width where that shows more at once (sheet beside skills and gear). Step 1 must not make them worse.

## Also in this step

- With the importer service stopped, the campaign page says the service cannot be reached, not that a document could not be read.
- The header on Choices no longer wraps its buttons onto a second row at 320 px.
- The bundled designs (slate, ledger, instrument, counters) are removed. The ability to drop in a design stays. An instance that names a removed design starts in the default look, as it does today for any unknown name; the release notes say so.

## Approaches

| Approach | Trade-off |
| --- | --- |
| Layout first, then the new look (chosen) | Every screen is stable before it is styled. Two rounds of screenshots. |
| New look and layout together | One round, but layout faults and taste get mixed up in review. |
| Restyle only | Cheapest; the jumping and the lack of room stay. |

## Left to the builder

- How space is reserved, component split, breakpoints.
- Where exactly secondary items go, as long as each is one tap away.
- The limits in the browser checks.
