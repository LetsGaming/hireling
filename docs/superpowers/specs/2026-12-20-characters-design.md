# Choosing and adding a character

## Intent

Getting a character into play is confusing today. "Create a character" saves at once and opens six editor tabs in free order with no sense of what is missing, and backing out leaves an almost empty character in the party. A pre-made card says little before it is taken.

The paper sheet is the source. A player who adds their own character is copying a finished sheet, once. This is the second of four parts of the gameplay rework. It builds on the campaign and joining design.

## Goals

- Copying a paper sheet on a phone is quick, ordered and shows what is left.
- Nothing half-made appears at the table.
- A player can tell what a pre-made character is before taking it.

## Non-goals

- Character creation rules. The app does not build a character from the rulebook.
- Reading a player's own sheet PDF. It may be added later.
- Choices a self-built character cannot have today, such as objectives. That is the next part.
- Visual redesign.

## Choosing a pre-made

```
pre-made card  ->  preview  ->  "Play"  ->  open choices (skippable)  ->  play
```

- The preview shows the card with its introduction, numbers, abilities and gear.
- It shows no background block at all, because any of them may hold secrets. Those appear once the character is yours.
- The preview is for a character nobody has held yet. A character that has been held shows its card only, as today.
- This widens the technical spec's sharing default for never-held characters; update the spec to say so.

## Adding your own

```
1 name + preset, card fields, portrait, introduction
2 numbers            preset values filled in
3 abilities, gear
4 pool maximums      calculated where the definition says how
5 background text
check  ->  Done
```

- Each step shows where you are and lets you go back. Every step can be skipped.
- Only the name is required. The check screen lists what is still empty and links to it.
- Steps the system definition has nothing for are left out.
- The character is a private draft until "Done". It is stored on the server, so a reload or a locked phone loses nothing. The party, the GM and the character lists of others do not see it.
- A phone has at most one draft per campaign. Coming back offers to continue or discard it.
- "Done" puts the character into the campaign, held by this phone.
- A name already used in the campaign gets a warning, not a block.
- Adding needs a connection.
- A phone that already holds a character in this campaign gives it up only at "Done", after the existing warning.
- Step 5 takes plain headings and text. Blocks with options come with the next part.
- The campaign and joining part is built first.

## Added by the password holder

Whoever has campaign management can add a character the same way from the campaign page. "Done" leaves it unclaimed for a player to pick. It counts as never held.

## Editing later

The existing free-order editor stays for a finished character.

## Approaches

| Approach | Trade-off |
| --- | --- |
| Guided steps in sheet order (chosen) | Clear progress and gaps. Works for any sheet, also handwritten. More taps for an expert. |
| One long page like the sheet | Fast for experts, long scrolling on a phone, gaps easy to miss. |
| Upload a sheet PDF | Least typing, but only typed PDFs in a known layout. |

## Left to the builder

- How a draft is stored and how it stays out of projections, events and the journal.
- Whether steps reuse the existing editor components.
- Exact wording.
