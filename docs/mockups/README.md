# Mockups

Static HTML screens with invented content. Build them with `python build.py`; styles are in `base.css` and use the token names of `../design-system/tokens.css`.

## Drawn

| Area | Screens |
| --- | --- |
| Join | `claim` (public character card), `claim-pin`, `leave`, `settings` (keep screen on, introduction visibility, theme, PIN) |
| Sheet | `play`, `play-light`, `changed`, `states` (limits, empty, long name), `offline`, `resynced`, `send-failed` |
| Reminders | `reminder`, `answered`, `later` |
| Declare | `declare`, `declare-other`, `declare-table`, `declare-skill`, `declare-attack`, `declared` |
| Party | `party` |
| Rules | `rules`, `rules-empty`, `rule`, `rule-light` |
| Journal | `journal` |
| GM | `gm` (running a scene, also at phone width) |

## Not drawn

These are designed during implementation with the patterns in the design system. Each gets a design critique and audit.

| Screen | Must hold |
| --- | --- |
| Join with room code | Code or QR, name at the table, start a campaign with an invite code |
| PIN lock-out and admin sign-in | Error and lock-out states |
| First-run setup | One-time setup code from the server log, admin password |
| Player damage log with a GM | Target, amount, the player's own hits only, never a total |
| Incoming group test and incoming reveal | What it is, from whom, one action |
| Add a condition | System conditions and free text |
| Change what I share | Per section, with who sees it now |
| Resume a session | Start-of-session pool resets, confirmed by a person |
| GM: scenes, assets, rule overrides, full view of a sheet | Scene list and branches, save as asset, core or variant or edited or off |
| GM: zones | Named zones, adjacency, membership in one tap |
| Admin: campaign setup, invite codes | System, rule variant, GM seat, room code, setting-chapter visibility |
| Admin: rulebook upload and progress | Steps, errors, cancel |
| Admin: review of the draft | Filter by confidence, bulk accept, edit, open the page, GM-only parts folded behind a warning |
| Admin: character import | Items to resolve, never another player's secret blocks |
| Admin: adventure, setting and variant import | Same pattern as the rulebook import |
| Admin: writing a reminder | Event, outcome, who, range, kind, text, preview |
| Delete campaign, character, book | Names what is lost, confirmation by typing the name |

## Change log

**2026-12-13.** Replaces the first 24-screen mockups.

- The first mockups used names and rule wordings from published books, which may not be in a public repository. All content here is invented.
- New direction after design review: value plus word on every pool, Hurt and Heal, pools that never move, the reminder rising from the bottom on the ability owner's phone, two-tap declare, Passed or Failed or Skip, offline and failed-send states, public character card, settings, and a suggested Down that the GM confirms.
- Admin and most GM screens are listed above and not drawn.

States left to implementation: PIN set with change and remove, wrong PIN, nothing picked, no free character, and "Keep the screen on" unavailable on an insecure connection.
