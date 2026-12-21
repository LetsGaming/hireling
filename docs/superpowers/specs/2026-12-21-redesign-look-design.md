# Redesign, step 2: the new default look ("Ledger")

## Intent

The app looks generic and its colours are not a clear code. Step 2 gives it one look of its own: a ruled ledger in ink on white paper, where colour always means something. Layout and behaviour from step 1 stay.

## Goals

- White paper and black hairlines by day, neutral near-black by night. No beige, cream, brown or amber ground.
- Ruled rows instead of boxed cards. Dense, quiet, nearly square corners, no shadows or textures.
- A colour code by kind, in which unrelated things share no colour, each with its shape and word.
- Every screen: players, game master, admin, shared.

## Non-goals

- Layout or behaviour changes, apart from putting the game master's two phone buttons side by side.
- A new logo or app icon. The installed app's background and theme colours follow the new ground.

## Colour code

| Meaning | Shape or mark | Day | Night |
| --- | --- | --- | --- |
| You can do this: buttons, links, focus | filled button, underline | `#1a52d6` | `#4f94f8` |
| Harm, first and second pool | square with slash, with cross | `#8a0c1c` / `#c4162c` | `#ff5c61` / `#ffa6a0` |
| Your own pools, first and second | filled square | `#54209c` / `#8a35bd` | `#c9a0ff` / `#eadcff` |
| Shared by the party, first and second | round pip | `#00565c` / `#00777a` | `#2bbfbb` / `#9eeae4` |
| Game master only | diamond | `#a5106e` | `#ff74c4` |
| Confirmed, saved, synced | check mark | `#3a6b0c` | `#96d656` |
| A condition on someone | triangle | `#8c5000` | `#ffa443` |
| A reminder | paper slip, yellow | `#fff36b` | `#f2e35c` |

Ground: day `#ffffff`, ink `#111312`, secondary `#4a4e4c`, lines in ink. Night `#101112`, ink `#eceeed`, secondary `#a7abaa`, lines `#6c7173`, control edges `#969c9e`.

- Red means harm only. Destructive actions use it too, as harm to data, with their word.
- Several pools of one kind take that kind's shades in the order the system definition lists them; a third repeats the first, and shape and word still tell them apart. Nothing names a game.
- Text in any of these colours meets 4.5:1 on its ground, shapes and control edges 3:1. A value that fails is corrected, keeping its hue.
- Conditions, confirmed and the second harm shade are close for some colour-blind readers, as are game master and party. Shape and word carry the meaning there.

## Type and shape

- Source Serif 4 for names, headings, rule text and numbers; Source Sans 3 for the interface. Both SIL OFL, served by the instance.
- No text on a phone below today's sizes; touch targets stay at least 48 px.
- Pool rows: name, value and boxes at the left, the two step buttons as full-height columns at the right, a hairline between rows.
- Headers end in a double rule. Current tab: a bar in ink.

## Records

- The design system (`docs/design-system`: tokens and README) describes this look and colour code and replaces the lantern-light one.
- The drop-in design folder keeps working; `docs/designs.md` names the new tokens.

## Approaches

Three paper directions were mocked up (ruled ledger, printed form, pencil). The ledger was chosen for calm scanning and the game master screen, then moved from parchment to white, and its colours were redone at the user's request.
