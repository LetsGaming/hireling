# Campaign setup and joining

## Intent

Preparing a campaign and getting people into it is confusing today. Rights hang on three things that do not line up: the admin password, the one browser that created the campaign, and the GM seat. Setup steps are scattered between the admin area and the table app, and joining has avoidable dead ends.

This is the first of four parts of a gameplay rework. The others are character selection and creation, objectives and similar session choices, and a layout redesign with layout shift and usability fixes. Each gets its own design.

## Goals

- One clear answer to "who may prepare and run this campaign": whoever has its GM password.
- Preparation happens in one place, in a useful order.
- A player joins with a link, gives a name once and reaches the character list.
- No state that only an admin can repair after ordinary events (new phone, changed browser, second campaign).

## Non-goals

- The character editor, preset behaviour and choices such as objectives.
- Visual redesign. New screens use the existing components.
- User accounts, email, or any sign-in beyond the passwords described here.

## Anti-goals

- A player seeing content meant for the GM by accident. Only the GM seat, or a password holder who accepts the warning, sees it. Server-side projection stays as the technical spec describes it for everyone else.
- Making a table without a GM second class.

## Roles

| Who | Proves it with | May do |
| --- | --- | --- |
| Admin | Instance password | Server, rulebooks, invite codes, deleting campaigns, resetting a GM password, everything a campaign GM may do |
| Campaign GM | The campaign's GM password | Open campaign management on any phone, take the GM seat, adventures, setting books, rule variants, rulebook update for the campaign, pre-made character import, invite link, rename, free seats, reset PINs, delete characters |
| Player | The room code (in the invite link) | Join, hold one character per campaign, make and edit it |

Campaign management and the GM seat are separate states. The password grants management. From management, the holder may take the GM seat or leave it empty. A table without a GM is therefore managed by whoever has the password, while that person plays a character.

Management rights belong to the phone that entered the password, and end when the password changes.

A password holder without the GM seat can open and edit GM-only material (hidden rules, adventure scenes) from campaign management, each time behind an explicit warning, as the admin does today. It never appears on the play screens of that phone.

The GM seat is taken only through management, and holding it includes management. There is no separate GM PIN.

## Creating a campaign

1. An admin, or a person with a one-time invite code, gives a name, a rulebook and a GM password. The invite code arrives as a link that fills the code in.
2. The campaign page opens. It is a checklist that can be left and reopened:

```
Campaign: <name>
[ ] Adventure             optional
[ ] Pre-made characters   optional
[ ] Invite players        link and QR
    Take the GM seat / Play a character
    Settings: rename, password, rule variants, setting books, seats
```

"How will you play?" is removed. Today it only reorders two buttons.

The campaign page is one screen family, reached from the table app by a password holder and from the admin area by the admin. It is not built twice.

## Joining

```
Link or QR  ->  your name  ->  pick or build a character  ->  play
```

- The name is asked once. Later screens use it and offer to change it.
- A phone remembers every campaign it joined. The start screen lists them. Joining a second campaign leaves the first seat intact and reachable.
- A remembered campaign can be removed from the phone, which frees its seat.
- Staying in use keeps a phone signed in. Today the sign-in expires 180 days after joining even with regular play.
- The GM password is entered from the character list ("I run this game").
- Taking the GM seat while another phone holds it asks first, then moves it.
- A seated player can get back to the character list and switch character from the menu.

## Handover and recovery

- Handover: the old GM tells the new one the password. Handover codes and the handover screen are removed.
- A GM password can be changed from campaign settings. Changing it ends management rights and the GM seat on every other phone.
- A forgotten GM password is reset by the admin.
- Player PINs stay optional. A password holder resets them from the campaign page.

## Existing campaigns

Campaigns made before this change have no GM password. The admin sets one from the campaign page.

- Until then, seated phones keep working, including a seated GM with today's rights. Only the admin can manage the campaign, and nobody can newly take an empty GM seat.
- Setting the first password ends nothing. A seated GM keeps the seat and enters the password later to manage. Only a later change of password ends rights and the GM seat on other phones.
- The right of the creating browser and existing GM PINs are removed.

## Removing a campaign from a phone

It behaves like leaving today: the seat is freed, the character and its PIN stay, and management rights on that phone end. It needs a connection.

## Security

- The GM password follows the rules of the admin password and player PINs: argon2id, counted failures with growing delays, never logged.
- Password holders can now upload PDFs. The existing size limits and the importer's isolation from the database stay, and upload routes check campaign management rights for that campaign only.
- A password holder of one campaign gets nothing on another.
- Opening GM-only content keeps its explicit warning for the admin.

## Approaches

| Approach | Trade-off |
| --- | --- |
| Campaign GM password (chosen) | One place to prepare, works on any device. Largest change, and non-admins can upload PDFs. |
| Admin prepares everything | Simplest, but a GM who is not the admin cannot prepare. |
| Keep today's three rights and smooth them | Cheapest, but the confusion stays. |

Chosen because the complaints were about ownership, setup order and joining, and only the first approach removes the cause of all three. A separate organizer password was also rejected in favour of one password.

## Left to the builder

- How a phone holds several campaigns (several tokens or one token over several seats).
- Route names, database migration shape, component split.
- Exact wording of screens.
- Minimum password length, following the existing admin password rule.
- The technical spec is updated to match (roles, GM seat, sharing of rights, security).
