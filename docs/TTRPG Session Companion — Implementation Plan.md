# TTRPG Session Companion: Implementation Plan

Dec 13, 2026 · @Dom

Seven phases take the companion from an empty repo to v1.0, and each phase ends at a gate that must pass before the next one starts. This plan implements the [Technical Spec](TTRPG%20Session%20Companion%20%E2%80%94%20Technical%20Spec.md), with the [design system](design-system/README.md) and the [mockups](mockups/README.md).

## How to read this plan

Tasks are numbered phase.task, and a task starts only when every task in its Prerequisites column is done.

- **P0** blocks the phase gate.
- **P1** is required for v1.0 but can finish after the gate while the next phase starts.
- **P2** can slip past v1.0.

A gate is a concrete check at the table or in CI. Time targets are proposed starting values.

"Local" means on the owner's machine with the owner's own PDFs. Nothing from those books is committed.

## Phase 0: Foundations

| ID | Task | Priority | Prerequisites | Done when |
| --- | --- | --- | --- | --- |
| 0.1 | GitHub repo and pnpm monorepo: apps/web (Vue 3), apps/api (Fastify), services/importer (Python), packages/shared | P0 | none | All three apps build empty |
| 0.2 | Docker Compose dev stack: web, api, importer, postgres | P0 | 0.1 | One command starts all four |
| 0.3 | GitHub Actions CI: lint, typecheck, unit tests for TypeScript and Python | P0 | 0.1 | CI runs on every push |
| 0.4 | System-definition schema v0 as JSON Schema plus shared TS types: attributes, pools (scope level, role, mark, thresholds), conditions, test categories with outcomes, keywords, abilities with trigger-rules, items, entity schema, character card fields, rule entries with typed edges | P0 | 0.1 | The d20 fragment validates in CI and the private W&G fragment validates locally |
| 0.5 | Trigger-condition vocabulary v0: event, outcome, scope, range, keyword filter, numeric comparison, type (informational or CTA) | P0 | 0.4 | A passive ally aura and a resource-spend ability are expressible as data |
| 0.6 | Postgres schema: systems, definitions (JSONB, versioned), campaigns, seats, devices, sessions, events (append-only), snapshots, assets, files | P0 | 0.2, 0.4 | Migrations run clean |
| 0.7 | Event store: append, read, snapshot, undo by compensating event, idempotent command ids, permanent removal of deleted content | P0 | 0.6 | Unit tests cover every operation |
| 0.8 | Importer contract (OpenAPI): upload PDF, job status, draft definition with per-entry confidence, player edition | P0 | 0.4 | Both sides generate types from it |
| 0.9 | Scope litmus and interaction budget in CONTRIBUTING | P2 | none | Present in repo |
| 0.15 | Design system in the web app: tokens, self-hosted fonts, base components (pool row, dock, reminder slip, choice list, ruled list), both themes, forced colours | P0 | 0.1 | The components match the mockups and pass the layout checks of 2.20 |

**Gate:** both fragments validate against the schema and round-trip through Postgres unchanged.

## Phase 1 (MVP): Rulebook importer

| ID | Task | Priority | Prerequisites | Done when |
| --- | --- | --- | --- | --- |
| 1.1 | Text and layout extraction with PyMuPDF, layout model off, version pinned: spans with font, size, box, page | P0 | 0.8 | Any page dumps as positioned spans and no model is loaded |
| 1.2 | Column and reading-order detection, boxed sidebars kept apart | P0 | 1.1 | Sample pages from the rules, combat and bestiary chapters read in the right order |
| 1.3 | Extraction profile format (YAML): heading styles, chapter page ranges, format templates, term convention, vocabulary anchors | P0 | 1.1 | Profile schema validates |
| 1.4 | Wrath & Glory profile | P0 | 1.3 | Covers chapters 2 to 14 |
| 1.5 | Section segmenter from bookmarks and heading fonts: headings to rule entries (title, prose, page range) | P0 | 1.2, 1.4 | The golden sections on p196 and p286 come out as single entries |
| 1.6 | Index and keyword-list parser to glossary (term to pages) | P0 | 1.2 | Glossary built from the index and keyword list |
| 1.7 | Table extractor for weapons, armour, gear | P0 | 1.2 | The ranged weapon table matches the book row for row |
| 1.8 | Template parsers: statblocks, talents, archetypes | P0 | 1.4, 1.5 | The statblocks on p337 and p338 parse into the entity schema |
| 1.9 | Vocabulary extraction: attributes, skills, conditions, pools, test categories | P0 | 1.5 | Lists match the book's own lists |
| 1.10 | Edge builder: glossary terms mentioned in prose become reference edges; phrase patterns type them where possible | P0 | 1.5, 1.6 | The golden entry on p196 links to the terms it mentions |
| 1.11 | Summary fallback: first paragraph, plus quick reference text | P1 | 1.5 | Every entry has a summary |
| 1.12 | Draft assembly: confidence per entry, schema validation | P0 | 1.7, 1.8, 1.9, 1.10 | Draft validates against schema v0 |
| 1.13 | Golden-page regression tests on p185, p196, p286 and p337, run locally | P0 | 1.12 | Golden pages pass locally |
| 1.14 | Review interface: browse by type, filter low confidence, edit, accept, bulk accept, jump to the page | P0 | 1.12, 0.6, 0.15 | A reviewer can accept or fix any entry, and accept all high-confidence entries at once |
| 1.15 | Seed: accepted draft becomes a versioned system definition | P0 | 1.14 | The definition is queryable through the API |
| 1.16 | Profile sets audience per chapter range; W&G marks the Gamemaster and Bestiary chapters GM only | P0 | 1.4, 0.10 | Every bestiary entry in the draft is GM only |
| 1.17 | Synthetic fixture PDFs that mimic rulebook layouts, for CI | P0 | 1.1, 0.3 | Importer tests run in CI with no publisher content |
| 1.18 | Review interface folds GM-only parts behind a warning; import and review need the admin role | P0 | 1.14, 1.16, 0.14 | A player-admin finishes review without opening a statblock |
| 1.19 | Player edition: copy of the PDF without GM-only ranges, printed page numbers kept; rule entries link into the edition the viewer may open | P0 | 1.16, 1.15 | A player opens a rule's page and no GM-only page exists in the file served |
| 1.20 | Rulebook upload and progress screen | P0 | 1.14, 0.14 | An admin imports a book without a command line |
| 1.21 | Re-import keeps manual edits | P1 | 1.15 | A second import leaves edited entries unchanged |

**Gate:** the W&G definition is seeded, golden tests pass, the player edition holds no GM-only page, and reviewing the draft takes one sitting (proposed: under 2 hours).

Ability trigger-rules are not extracted. They are authored by hand in task 4.7.

## Phase 2: Runtime, per-player sync, visibility

| ID | Task | Priority | Prerequisites | Done when |
| --- | --- | --- | --- | --- |
| 2.1 | Campaign and session model: create, list, resume | P0 | 0.7, 1.15 | A session persists across server restarts |
| 2.2 | Join: room code or QR, name, claim a character, optional PIN, one device per character, rate limits, GM seat, admin password | P0 | 2.1 | A phone joins by scanning, naming and picking |
| 2.3 | WebSocket channel with reconnect and full projection snapshot | P0 | 2.1 | A client that drops for a minute catches up on its own |
| 2.4 | Projection engine: per-viewer state and revision, only changes a viewer may see are sent | P0 | 2.1 | Hidden fields never appear in a player payload |
| 2.5 | Leak test suite: every scope, side channels, and random hidden-only commands that must send a player nothing | P0 | 2.4 | Suite runs in CI |
| 2.6 | GM view: roster, add entity as free text (single or group), reveal a fact to chosen players | P0 | 2.4, 0.15 | GM adds 6 enemies and 1 leader in one line |
| 2.7 | Player view: own character, facts revealed to them | P0 | 2.2, 2.4, 0.15 | A reveal shows only on its target's phone |
| 2.8 | Pause and resume from snapshot | P0 | 2.3 | Resumed state equals paused state |
| 2.9 | Undo and correct: GM any event, player own events, undo line after every change | P1 | 2.4 | A mis-logged value is fixed in two taps |
| 2.10 | PWA shell with offline view of the last projection | P1 | 2.7 | Player view opens without network |
| 2.11 | Access behind a TLS reverse proxy or VPN, with documentation | P1 | 0.2 | A phone on mobile data can join over HTTPS |
| 2.15 | Sharing controls and Party view: card public, introduction optionally private, everything else owner only until shared | P0 | 2.4, 2.7 | A shared section shows to the chosen people only |
| 2.17 | Join, character card and settings screens | P0 | 2.2, 0.15 | Screens match the mockups; every card field except the name can be absent |
| 2.18 | Offline queue for own pools, own notes and own spends, with Retry and Discard for failures | P1 | 2.3, 2.10 | A change made offline arrives once after reconnect; conditions, party pools and declaring are disabled offline |
| 2.19 | Campaign creation rights: admin, or one-time invite code | P0 | 0.14, 2.1 | A stranger cannot create a campaign |
| 2.20 | Layout and accessibility checks in CI: 320px width, 200% text, hidden focus, target sizes, pool position stability | P1 | 2.7 | CI fails on a regression |

**Gate:** two phones and a GM laptop share a session, a reveal reaches only its target, pause and resume restores everything, and the leak suite is green.

## Phase 3: Character import and tracking

| ID | Task | Priority | Prerequisites | Done when |
| --- | --- | --- | --- | --- |
| 3.1 | Sheet importer interface, pluggable per format | P0 | 0.8 | A second format can be added without touching the first |
| 3.2 | Premade-sheet parser: layout profile reads labelled blocks by position; the cover fills the public card; background, connections, secrets and objectives import owner only | P0 | 3.1, 1.1, 1.2 | Attributes, skills, pools and card fields read from a real sheet, locally |
| 3.3 | Name matching of talents and wargear, fuzzy, with a resolve screen that shows names only | P0 | 3.2, 1.15 | Every item is linked or left as free text |
| 3.4 | Character from archetype plus manual edit form | P1 | 1.15 | A character can be built with no PDF |
| 3.5 | Pool tracking: players their own pools, GM the shared ones; on resume the start-of-session resets are offered and a person confirms them | P0 | 2.7 | Any pool changes in one tap |
| 3.6 | Conditions: apply and remove, including free-text modifiers | P0 | 2.6 | A modifier sits on every affected sheet |
| 3.7 | NPC pool on demand per individual, player damage log with own hits only, one-step logging against several group members | P0 | 2.6, 2.5 | GM sees the pool, players never see the total |
| 3.8 | GM overview of tracked pools with quick correction; a full pool suggests "Down" and the GM confirms | P1 | 3.7 | One screen shows every tracked NPC, and nothing marks itself |
| 3.9 | Timed setup test with the real party sheets | P0 | 3.3 | Whole party imported in under 30 minutes (proposed) |
| 3.13 | Portrait extraction for the character card | P1 | 3.2 | The card shows the sheet's picture, or none |

**Gate:** the party is imported inside the time target and one real encounter is tracked next to paper without slowing the table.

## Phase 4: Triggers and reminders

| ID | Task | Priority | Prerequisites | Done when |
| --- | --- | --- | --- | --- |
| 4.1 | Test declaration: a player or the GM declares a test by category, showing conditions that apply | P0 | 3.5, 0.5 | Declaring takes two taps |
| 4.2 | Trigger evaluator: match the event against abilities of characters in the session | P0 | 4.1 | The right rules fire for a test category |
| 4.3 | Informational notes on the ability owner's phone, dismissible, never blocking | P0 | 4.2 | The note lands on the owner's phone and pools do not move |
| 4.4 | CTA notes with resource deduction on confirm | P0 | 4.2, 3.5 | Confirming lowers the pool |
| 4.5 | Range question, answered by a person | P0 | 4.3 | The aura applies only to confirmed characters |
| 4.6 | Group tests: GM sends one test to all or selected players and sees who declared, passed or failed | P1 | 4.1, 4.12 | A test reaches every phone at once |
| 4.7 | Trigger-rule authoring form, usable mid-session | P0 | 0.5, 1.15 | A new reminder is added in about a minute |
| 4.8 | Author trigger-rules for the party's abilities (local data) | P0 | 4.7, 3.3 | Every forgettable ability in the party has a rule |
| 4.9 | Per-ability note setting: always, quiet, off | P2 | 4.3 | Setting persists per character |
| 4.12 | Test outcome: Passed, Failed or Skip after declaring; rules may react to an outcome | P0 | 4.1, 4.2 | A failure rule fires only after "Failed" |
| 4.14 | "Keep the screen on" setting and a list of reminders missed while asleep | P0 | 4.3 | A reminder sent to a locked phone is shown on wake |

**Gate:** a test is declared by one player and a passive aura appears on its owner's phone with the range question.

## Phase 5: Lookup, accretion, Assets, zones

| ID | Task | Priority | Prerequisites | Done when |
| --- | --- | --- | --- | --- |
| 5.1 | Rules full-text search and entry view: summary, stored text, page link | P0 | 1.19 | A weapon trait is found in one search |
| 5.2 | Connected-rules view: an entry's edges grouped by type | P0 | 5.1 | An entry shows its chain to the next rule |
| 5.3 | Rule overrides in one layer: turn off (dependent rules grey out), edit, or apply a variant; lookups show the campaign's version first | P1 | 5.2 | Turning a rule off greys what depends on it |
| 5.4 | Stub entries with inline editing; edit rights by scope | P1 | 5.1 | A missing rule is added without leaving the session |
| 5.5 | Promote an instance to an Asset in the current session | P0 | 3.7 | An enemy becomes reusable in two taps |
| 5.6 | Retroactive promotion, copy-on-promote, Asset versions | P1 | 5.5 | Past sessions are unchanged |
| 5.7 | Asset picker in the GM add-entity flow, including imported statblocks | P1 | 5.5 | Typing part of a name offers the Asset |
| 5.8 | Opt-in zones: define, set membership, resolve auras | P1 | 4.5 | The range question disappears in a zoned room |
| 5.9 | Links from a note or condition to its rule entry | P2 | 5.1, 4.3 | One tap from note to rule |
| 5.19 | Setting-chapter audience switch per campaign | P1 | 1.16, 2.1 | Changing it changes what players can search and open |
| 5.21 | Permanent deletion of campaigns, characters and books by the admin, and of own notes by users | P1 | 2.1, 5.10 | Deleted content is gone from the database and the event log |

**Gate:** a full session is played with the tool, and no lookup takes longer than finding the page in the PDF.

## Phase 6: Agnostic validation and v1.0

| ID | Task | Priority | Prerequisites | Done when |
| --- | --- | --- | --- | --- |
| 6.1 | Playable definition for the D&D System Reference Document 5.2.1, with its attribution | P0 | Phases 0 to 5 | A session runs on it with zero engine code changes |
| 6.2 | Second extraction profile, on the SRD 5.2.1 PDF | P0 | 1.3 | Vocabulary and index extract with profile changes only |
| 6.3 | Fix every abstraction leak found in 6.1 and 6.2 | P0 | 6.1, 6.2 | No W&G term remains in engine code |
| 6.4 | Database backup and restore | P1 | 0.6 | A restore is tested once |
| 6.5 | Phone pass against the interaction budget, on real phones in a dim room | P1 | Phase 5 | Every in-play action meets its tap budget |
| 6.6 | Docs: setup with HTTPS, adding a system, writing a profile | P0 | 6.2 | A new system can be added from the docs alone |
| 6.7 | v1.0 release: tagged images and a compose file | P0 | 6.3 | Fresh install works from the README |

**Gate:** the second system runs with data only, and a fresh install from the README works.

## GM-optional operation: tasks across phases

The tool must work with no GM connected, including for a single player.

| ID | Task | Priority | Prerequisites | Done when |
| --- | --- | --- | --- | --- |
| 0.10 | Schema: audience field on rule entries, entity definitions and Assets; GM seat optional in the session model | P0 | 0.4 | Both fragments validate with a GM-only entity |
| 2.12 | GM-less session: party state is editable by every member with attribution | P0 | 2.1, 2.2 | Two phones run a session with no GM device |
| 2.13 | Audience enforcement in the projection engine, added to the leak suite | P0 | 2.4, 2.5, 0.10 | No GM-only content reaches a player while the GM seat is empty |
| 2.14 | GM seat assignment by the campaign creator; a GM can join later | P1 | 2.12 | A campaign gains a GM without losing player records |
| 3.10 | Party damage tally for GM-less sessions: hits against a free-text label, no total pool | P0 | 3.7, 2.12 | The party sees what it dealt and nothing else |
| 4.10 | Declare a test for another character or the whole table | P0 | 4.1 | A lone user gets the aura reminder when an ally tests |
| 5.10 | Session journal: event timeline plus notes, private or shared, private by default | P0 | 2.7 | Last session's events and notes are readable |
| 5.11 | Player-side Assets from the party's own notes, separate from GM-only Assets | P1 | 5.5, 5.10 | A noted enemy is reusable without exposing its statblock |
| 6.8 | Solo run: one player uses the tool for a full session with no other device | P0 | 4.10, 5.10 | Tracking, reminders, lookup and journal all work |

Phase 2 also passes with no GM device in the session. Phase 4 also passes with only one player's phone connected.

## Open-source release, admin, scenes and adventure import: tasks across phases

| ID | Task | Priority | Prerequisites | Done when |
| --- | --- | --- | --- | --- |
| 0.11 | AGPL-3.0 licence, README, source link in the app, and a repo rule that no rulebook PDF or extracted text is committed | P0 | 0.1 | CI fails when an unlisted PDF is committed |
| 0.14 | Instance admin: one-time setup code, argon2id password, manages systems, imports, campaigns and invites | P0 | 0.6 | A second person cannot claim the instance or start an import |
| 3.11 | Edit a character mid-session: gear, talents, notes | P1 | 3.4 | A picked-up item is on the sheet in under a minute |
| 3.12 | Scenes: a room or encounter groups the entities present; created as free text | P0 | 2.6, 2.12 | A scene with seven NPCs exists |
| 5.12 | Adventure extraction profile and parser, with its import screen: scenes and branches, NPCs, threat profiles, page references, all GM only | P0 | 1.3, 1.8, 3.12 | The synthetic adventure imports in CI and the group's adventure imports locally |
| 5.13 | GM scene list: activating a scene puts its NPCs on the roster and reveals nothing | P0 | 5.12, 5.5 | The GM opens the next room without typing |
| 5.14 | End-to-end test: scripted replay of an invented encounter with a GM and two players | P1 | 4.3, 5.5 | The replay runs in CI |
| 5.15 | Scene test list: tests named in a scene's text are offered as one-tap group tests | P1 | 5.12, 4.6 | Activating a scene shows its tests |
| 5.16 | A passage of an adventure scene becomes a prepared fact when the GM makes one, and may be meant for a character | P2 | 5.12, 2.6 | A prepared fact reaches one player in one tap |
| 5.17 | Setting entries: people, places and vessels as GM-only lookup entries linked from scenes | P2 | 5.12 | A named NPC opens its entry in one tap |
| 5.18 | Variant import: a short rules document is parsed into a named rule variant | P1 | 5.3, 1.5 | A replaced table shows in lookups |
| 6.9 | Fresh-instance test by someone outside the group, using only the docs | P0 | 6.6, 6.7 | They import a book they own and run a session |
| 6.10 | Migrations and definition-schema version checks run on a new image | P1 | 0.6, 6.7 | An instance upgrades without losing a campaign |

**After v1.0:** a turn tracker, push notifications, campaign export.

## System-agnostic guard, from Phase 0

| ID | Task | Priority | Prerequisites | Done when |
| --- | --- | --- | --- | --- |
| 0.12 | Hand-written fragment of an invented d20 system: hit points, a saving throw, spell slots, a condition, an ability | P0 | 0.4 | It validates against schema v0 with no field added only for it |
| 0.13 | CI check that engine, API and interface code contain no system-specific terms | P0 | 0.3 | CI fails on a system term in code |
| 2.16 | Interface renders sheets, pools, cards and test categories from the system definition | P0 | 2.7 | The player view shows the d20 fragment with no code change |
| 4.11 | Trigger evaluator test on the d20 fragment | P0 | 4.2, 0.12 | A d20 ability fires on its saving throw |

Every phase gate from Phase 2 on is run twice: once on Wrath & Glory and once on the second system.

## Critical path and parallel work

The longest prerequisite chain to the first reminder at the table runs through these tasks:

0.1 → 0.4 → 0.8 → 1.1 → 1.3 → 1.4 → 1.5 → 1.8 → 1.12 → 1.14 → 1.15 → 2.1 → 2.2 → 2.7 → 3.5 → 4.1 → 4.2 → 4.3 (18 tasks)

Work that can run beside it:

- 0.5, 0.7 and 0.15 run beside Phase 1.
- Phase 2 needs 1.15 only for real data. With the fragments it can start during Phase 1 if importer work stalls.
- 4.7 needs only 0.5 and 1.15.
- 5.2 needs only 5.1 and can be pulled forward.

## Friction zones and the tasks that cover them

| Friction zone | Covered by |
| --- | --- |
| Getting the trigger signal | 4.1, 4.6, 4.10 |
| Interaction cost in combat | 0.9, 3.5, 4.1, 6.5 |
| Drift and the hidden-stat trap | 2.9, 3.8 |
| Projection leaks | 2.4, 2.5, 2.13, 1.19 |
| Trigger-condition vocabulary | 0.5, 4.7, 6.1 |
| Importer tables and profiles | 1.2, 1.3, 1.7, 1.13, 6.2 |
| Sync, connectivity, offline, sleeping phones | 2.3, 2.10, 2.18, 4.14 |
| Table join and identity | 2.2, 2.17, 2.19 |
| Asset promotion semantics | 5.5, 5.6 |
| Exotic subsystems | 0.4, 6.1, 6.3 |
| Scope creep | 0.9 |

## Status on 2026-12-16

Of the 112 tasks, 103 are done, 2 are done in part and 7 wait for people or hardware. A task counts as done when an automated test or a walk in a browser against a running instance shows its acceptance criterion.

| Task | State | What is left |
| --- | --- | --- |
| 1.9 | In part | The pool names follow the profile. The first book holds no list of pools to check them against. |
| 2.9 | In part | The journal offers undo for its lines, sheet edits and added enemies included. Reveals, scenes, notes and a fact that was not revealed can be undone only right after. |
| 2.11 | Waiting | Join over HTTPS from mobile data on the target server. |
| 3.9 | Waiting | Timed setup with the party's real sheets. |
| 4.8 | Waiting | Reminder rules for the party's abilities, written by each player on their own sheet. |
| 6.5 | Waiting | Pass on real phones in a dim room. |
| 6.7 | Waiting | No version is tagged or published. |
| 6.8 | Waiting | A full solo session on one device. |
| 6.9 | Waiting | A trial by someone outside the group, with the docs alone. |

## Change log

**2026-12-16.** Task 5.16 is done: a fact is revealed in one tap and may be meant for a character. Facts have no tier. The GM makes facts from adventure passages; the import makes none.

**2026-12-13.** Aligned with the updated spec after audit, research and owner decisions.

- Added tasks 0.15, 1.19 to 1.21, 2.15, 2.17 to 2.20, 3.13, 4.12, 4.14, 5.19 and 5.21 for features that had no task.
- Fixed P0 tasks that depended on P1 tasks: 0.3 and 6.2 are P0; 5.13 needs 5.5 instead of 5.7.
- Recalculated the critical path, which was one task short and missed the profile tasks.
- Changed the reminder gate to the ability owner's phone, and the join criterion to what the screens can do.
- Named the SRD 5.2.1 as the second system.
- Replaced examples from published books with page numbers and invented ones, because the repository is public.
