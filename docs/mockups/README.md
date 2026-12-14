# Mockups

Static HTML screens with invented content. Build them with `python build.py`; styles are in `base.css` and use the token names of `../design-system/tokens.css`.

Open `index.html` for the journeys, or `preview.html`: one self-contained file with the same screens, linked by hash. `build.py` holds the shared parts and sheet states, `flows.py` the journeys, `preview.py` the single file.

## Drawn

| Area | Screens |
| --- | --- |
| Start and join | `start`, `start-empty`, `join`, `claim`, `claim-pin`, `new-campaign`, `campaign-ready`, `room-code` |
| Admin | `admin-first`, `admin`, `admin-upload`, `invite`, `admin-campaign`, `admin-pin`, `admin-delete`, `admin-import` |
| Import review | `review`, `review-section`, `review-entry`, `review-edit`, `review-page`, `review-gm`, `review-finish`, `review-done` |
| Sheet | `play`, `character`, `gear-note`, `add-condition`, `play-light`, `changed`, `states`, `offline`, `resynced`, `send-failed` |
| Character creation | `create`, `create-archetype`, `create-card` to `create-pools`, `create-done` |
| Reminders and declare | `reminder`, `answered`, `later`, `declare` and its variants, `declared` |
| Rules | `rules`, `rules-results`, `rules-empty`, `rule-*`, `page`; GM: `gm-rules`, `gm-rule-*`, `gm-rule-add`, `gm-rule-edit` |
| Party and journal | `party`, `share`, `journal`, `session-past`, and the `gm-` versions |
| Session | `session`, `paused`, `session-end`, `ended`, `resume`, `gm-session`, `gm-paused` |
| Leave and settings | `settings`, `leave`, `leave-confirm`, `gm-leave`, `gm-handover` |
| GM | `gm`, `scenes`, `scene-new`, `enemy-add` |

## Not drawn

These are designed during implementation with the patterns in the design system.

| Screen | Must hold |
| --- | --- |
| Admin sign-in, first-run setup, PIN lock-out | Setup code, password, error and lock-out states |
| Player damage log with a GM | Target, amount, the player's own hits only, never a total |
| Incoming group test and incoming reveal | What it is, from whom, one action |
| GM: assets, zones, full view of a sheet | Save as asset, named zones, membership in one tap |
| Admin: adventure, setting and variant import | Same pattern as the rulebook review |
| Admin: writing a reminder | Event, outcome, who, range, kind, text, preview |

## Change log

**2026-12-13.** Replaces the first 24-screen mockups.

- The first mockups used names and rule wordings from published books, which may not be in a public repository. All content here is invented.
- New direction after design review: value plus word on every pool, Hurt and Heal, pools that never move, the reminder rising from the bottom on the ability owner's phone, two-tap declare, Passed or Failed or Skip, offline and failed-send states, public character card, settings, and a suggested Down that the GM confirms.
- Admin and most GM screens are listed above and not drawn.

States left to implementation: PIN set with change and remove, wrong PIN, nothing picked, no free character, and "Keep the screen on" unavailable on an insecure connection.

**2026-12-14.** Navigation and main flows redrawn after the first real use. Player bar Sheet, Rules, Party, Journal; GM bar Table, Rules, Party, Journal; Search and Menu in every header; admin checklist; import review with search and sections; character creation; sessions.
